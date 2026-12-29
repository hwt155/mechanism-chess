import type { Catalog, SignEntry } from '../data/schema';
import { AUTO_START_DELAY, AUTO_START_DELAY_MAX, AUTO_START_DELAY_MIN } from './constants';
import { DEFAULT_VARIANT_RULES, type VariantRules } from './variant';
import { Registry } from './registry';
import { ModifierCompiler } from './modifiers/compiler';
import { CombatSystem, type TerrainBlock } from './systems/combat';
import { createCombatContext } from './systems/context';
import { castSkill, selectSkill, skillRadius, tickCooldowns } from './systems/skill';
import { createSnapshot } from './snapshot';
import { finishGame, returnToMenu, startStage } from './lifecycle';
import { ReactionSystem } from './systems/reactions';
import { SignSystem } from './systems/signs';
import { WaveSystem } from './systems/wave';
import { getStagePads, resolveStagePaths } from './systems/mapGeometry';
import { buildRuntimeEnemy, type SpawnRequest } from './systems/spawn';
import {
  buildTower, canBuildAt, removeTower, replaceTower,
  rotateTower, snapToPad, towerRange, type TowerState,
} from './systems/build';
import { pickEnemyAt } from './systems/targeting';
import { clearControlState } from './systems/control';
import { ProgressionStore, type SaveStore } from './progression';
import { SignFlow, type SignFlowState } from './signFlow';
import { DebugActions, type DebugHost } from './debug';
import type {
  AggregateStats, GameEvent, GamePhase, GameSnapshot, GameStats,
  RuntimeEffect, RuntimeEnemy, RuntimeProjectile, RuntimeTower, RuntimeZone, SignChoice,
} from './types';

export {
  SKILL_RADIUS, AUTO_START_DELAY, AUTO_START_DELAY_MIN, AUTO_START_DELAY_MAX,
  URGENT_COUNTDOWN_SECONDS,
} from './constants';
export type { SaveData, SaveStore } from './progression';

/** 对局状态机与对外门面：编排波次、建造、抽签、技能和成长存档。 */
export class GameCore implements TowerState, SignFlowState, DebugHost {
  readonly registry: Registry;
  readonly compiler: ModifierCompiler;
  readonly combat: CombatSystem;
  readonly reaction: ReactionSystem;
  readonly signs: SignSystem;
  readonly waves: WaveSystem;
  /** 当前生效的变体规则（纯伤害 / 完整玩法）；与战斗、刷怪、抽签子系统共享同一可变引用。 */
  readonly rules: VariantRules;
  private readonly progression: ProgressionStore;
  private readonly signFlow: SignFlow;
  private readonly debugActions: DebugActions;

  phase: GamePhase = 'menu';
  stage = 1;
  endless = false;
  round = 1;
  wave = 1;
  totalRounds = 4;
  coreHp = 20;
  maxCoreHp = 20;
  points = 3500;
  level = 1;
  exp = 0;
  unlockedStage = 1;
  endlessBest = 0;

  towers: RuntimeTower[] = [];
  enemies: RuntimeEnemy[] = [];
  projectiles: RuntimeProjectile[] = [];
  effects: RuntimeEffect[] = [];
  zones: RuntimeZone[] = [];
  /** 圆形地形阻挡体（由地图/扩展注入，仅阻挡 towers.json 标记 blockedByTerrain 的实体弹道）。 */
  terrainBlocks: TerrainBlock[] = [];
  selectedSigns: SignEntry[] = [];
  signChoices: SignChoice[] = [];
  bannedElements: string[] = [];
  freeRerolls = 1;
  rerollCost = 25;
  paidRerollCount = 0;
  /** 局内灵签经验：与弈棋术经验完全独立，不写入存档。 */
  signXp = 0;
  signXpPicks = 0;
  signXpThreshold = 120;
  pendingSignPicks = 0;
  signPickSource: 'wave' | 'xp' | null = null;
  /** 经验触发选签前的阶段，关闭弹窗后恢复（battle 时不自动开下一波）。 */
  signReturnPhase: 'prep' | 'battle' = 'prep';
  activeSkill: string | null = null;
  skillCooldowns: Record<string, number> = {};
  /** 玩家手动锁定的集火目标；射程内存在时所有机关优先攻击之。 */
  focusEnemyId: number | null = null;
  /** 准备阶段自动开下一波倒计时（>0 时显示倒计时并自动 startRound）。 */
  autoStartTimer = 0;
  /** 选签后自动开下一波的等待秒数（设置可配置，3~30 秒，默认 5 秒）。 */
  autoStartDelay = AUTO_START_DELAY;
  result?: 'win' | 'lose';
  stats: GameStats = this.emptyStats();

  private pendingSpawns: Array<SpawnRequest & { at: number }> = [];
  private roundTime = 0;
  private idSeq = 1;
  /** 标记当前处于 step() 内，避免战斗帧中途切阶段打断本帧波次结算。 */
  private inStep = false;
  private listeners = new Set<(e: GameEvent) => void>();
  readonly rng: () => number;
  disableNextRoundPoints = false;
  rerollCount = 0;
  freeSignPending = 0;

  /** 调试开关：解锁全部机关与关卡，不写入存档。 */
  debugUnlocked = false;

  constructor(
    readonly catalog: Catalog,
    rng: () => number = Math.random,
    store?: SaveStore,
    rules: VariantRules = DEFAULT_VARIANT_RULES,
  ) {
    this.rules = { ...rules };
    this.registry = new Registry(catalog);
    this.compiler = new ModifierCompiler();
    this.combat = new CombatSystem(catalog, this.rules);
    this.reaction = this.combat.reaction;
    this.signs = new SignSystem(this.registry, this.rules);
    this.waves = new WaveSystem(this.registry);
    this.progression = new ProgressionStore(catalog, store);
    this.signFlow = new SignFlow(this);
    this.debugActions = new DebugActions(this);
    this.rng = rng;
    this.signXpThreshold = this.signXpThresholdFor(1);
    this.rerollCost = catalog.progression.rerollCost;
    this.load();
  }

  /** 运行时切换变体规则（元素玩法总开关），并清理已失效的元素状态，使各子系统即时生效。 */
  setRules(rules: VariantRules): void {
    Object.assign(this.rules, rules);
    if (!this.rules.enableElementSkills) this.activeSkill = null;
    if (!this.rules.enableReactions) {
      for (const e of this.enemies) {
        e.auras.clear();
        clearControlState(e);
        e.dotTimer = 0;
        e.dotDps = 0;
        e.dotElement = '';
        e.dotTick = undefined;
        e.physResistDown = 0;
        e.physResistTimer = 0;
      }
    }
    if (!this.rules.enableElementShields) {
      for (const e of this.enemies) e.shield = null;
    }
    this.effects = this.effects.filter((f) => f.kind !== 'reaction');
    this.zones = [];
    this.emit({ type: 'message', text: this.rules.enableReactions ? '已启用元素玩法' : '已关闭元素玩法（纯伤害）' });
  }

  /** 当前编译后的灵签聚合加成（供建造与抽签子系统读取）。 */
  get compilerStats(): AggregateStats { return this.compiler.stats; }

  /** 当前棋阵机关基座中心（像素坐标）。 */
  get pads(): Array<{ x: number; y: number }> {
    return getStagePads(this.catalog, this.registry, this.stage, this.endless);
  }

  /** 当前弈棋术等级对应的成长参数。 */
  get prog() {
    return this.catalog.progression.progression[Math.min(this.level, 10) - 1];
  }

  /** 无限模式软上限参数。 */
  private get softCaps() {
    return this.catalog.progression['endlessMode预留'].softCaps;
  }

  /** 机关数量软上限。 */
  get maxTowers(): number { return this.softCaps.maxTowers; }

  /** 注册事件监听，返回取消订阅函数。 */
  onEvent(cb: (e: GameEvent) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** 向所有监听者派发事件。 */
  emit(e: GameEvent): void {
    for (const cb of this.listeners) cb(e);
  }

  /** 构造归零的本局统计。 */
  emptyStats(): GameStats {
    return {
      kills: 0, pointsEarned: 0, pointsSpent: 0, guiPicked: 0,
      yongPicked: 0, premiumPicked: 0, coreLoss: 0, roundsCleared: 0, elapsed: 0,
    };
  }

  /** 分配运行时实体唯一 ID。 */
  nextId = (): number => this.idSeq++;

  /** 累加本局累计花费统计。 */
  addSpent(cost: number): void { this.stats.pointsSpent += cost; }

  /** 按当前灵签加成刷新完整值上限，避免升级灵签后上限滞后。 */
  refreshCoreHp(): void {
    this.maxCoreHp = this.prog.coreHp + this.compiler.stats.global.coreHpAdd;
  }

  /** 阵枢恢复：一次性回复完整值（不溢出），在阵枢处播放绿色光环与「阵枢恢复 +N」浮字。 */
  restoreCoreHp(amount: number): number {
    const heal = Math.round(amount);
    if (heal <= 0 || this.coreHp >= this.maxCoreHp) return 0;
    const healed = Math.min(heal, this.maxCoreHp - this.coreHp);
    this.coreHp = Math.round(this.coreHp + healed);
    const paths = resolveStagePaths(this.registry, this.stage, this.endless);
    const [ec, er] = paths[0]?.[paths[0].length - 1] ?? [19, 5];
    const cell = this.catalog.maps.meta.grid?.cellPx ?? 40;
    const cx = ec * cell + cell / 2;
    const cy = er * cell + cell / 2;
    this.effects.push({
      id: this.nextId(), kind: 'coreRestore', x: cx, y: cy, radius: 36,
      ttl: 1.0, maxTtl: 1.0, element: 'recovery',
    });
    this.effects.push({
      id: this.nextId(), kind: 'text', x: cx, y: cy - 36, radius: 0,
      ttl: 1.0, maxTtl: 1.0, element: 'recovery', label: `阵枢恢复 +${healed}`,
    });
    return healed;
  }

  /** 设置选签后自动开波等待时间，限制在 3~30 秒。 */
  setAutoStartDelay(seconds: number): void {
    const n = Math.round(seconds);
    if (!Number.isFinite(n)) return;
    this.autoStartDelay = Math.min(AUTO_START_DELAY_MAX, Math.max(AUTO_START_DELAY_MIN, n));
  }

  /** 从存档恢复成长进度。 */
  load(): void { this.progression.load(this); }

  /** 保存成长进度。 */
  save(): void { this.progression.save(this); }

  /** 累加弈棋术经验，升级时派发提示。 */
  addExp(amount: number): void {
    this.progression.addExp(this, amount, (lv) => {
      this.emit({ type: 'message', text: `弈棋术升至 Lv.${lv}` });
    });
  }

  /** 按 progression.json 的 challenges 表结算本局挑战经验。 */
  evaluateChallenges(): number {
    return this.progression.evaluateChallenges(this.stats, this.result === 'win');
  }

  /** 计算第 n 次经验选签所需阈值（n 从 1 起，公式见 progression.json.signXpCurve）。 */
  signXpThresholdFor(n: number): number {
    const c = this.catalog.progression.signXpCurve;
    const k = Math.max(0, n - 1);
    return Math.round(c.base + c.linear * k + c.quadratic * k * k);
  }

  /** 累加局内灵签经验，溢出结转至下一条，满阈值时立即弹出选签（战斗帧内延至本帧结算后）。 */
  addSignXp(amount: number): void {
    if (amount <= 0) return;
    this.signXp += amount;
    while (this.signXp >= this.signXpThreshold) {
      this.signXp -= this.signXpThreshold;
      this.signXpPicks++;
      this.pendingSignPicks++;
      this.signXpThreshold = this.signXpThresholdFor(this.signXpPicks + 1);
      this.emit({ type: 'message', text: '灵签经验已满，获得一次选签机会' });
    }
    // 战斗帧内不打断本帧结算，统一由 step() 末尾弹出；其他调用（如调试）即时弹出
    if (!this.inStep) this.autoClaimXpPick();
  }

  /** 有待领经验选签且处于对局阶段时，立即弹出下一次选签弹窗。 */
  autoClaimXpPick(): void {
    if (this.pendingSignPicks <= 0) return;
    if (this.phase !== 'prep' && this.phase !== 'battle') return;
    this.claimXpSignPick();
  }

  /** 领取一次经验选签机会：暂停逻辑帧并打开选签弹窗，关闭后恢复原阶段。 */
  claimXpSignPick(): boolean {
    if (this.pendingSignPicks <= 0) return false;
    if (this.phase !== 'prep' && this.phase !== 'battle') return false;
    this.signReturnPhase = this.phase;
    this.pendingSignPicks--;
    this.signFlow.enter('xp');
    return true;
  }

  /** 退出当前对局回到关卡选择界面（保留成长存档）。 */
  returnToMenu(): void { returnToMenu(this); }

  /** 开启指定棋阵，重置局内状态、禁用元素与灵签编译缓存。 */
  startStage(stageNo: number, endless = false): void { startStage(this, stageNo, endless); }

  /** 重新编译灵签 Modifier 聚合缓存。 */
  recompile(): void {
    const guiCount = this.selectedSigns.filter((s) => s.type === 'gui').length;
    const yongCount = this.selectedSigns.filter((s) => s.type === 'yong').length;
    this.compiler.setContext(this.selectedSigns, {
      towerIds: this.catalog.towers.towers.map((t) => t.id),
      guiCount,
      yongCount,
      signKinds: new Set(this.selectedSigns.map((s) => s.id)).size,
      currentPoints: this.points,
      diminishAfter: this.softCaps.signStacks.diminishAfter,
      diminishFactor: this.softCaps.signStacks.diminishFactor,
      atkDiminishAfter: this.softCaps.towerAtkLevel.diminishAfter,
      atkDiminishFactor: this.softCaps.towerAtkLevel.diminishFactor,
      groupTowers: this.catalog.signs.meta.groupTowers,
    });
  }

  /** 由准备阶段转入战斗，生成本轮刷怪时间表。 */
  startRound(): void {
    if (this.phase !== 'prep') return;
    this.autoStartTimer = 0;
    const stage = this.registry.stageByNo.get(this.stage)!;
    this.pendingSpawns = this.waves.generate({
      stage, round: this.round, level: this.level,
      endless: this.endless, endlessWave: this.wave, rng: this.rng,
    });
    this.roundTime = 0;
    this.phase = 'battle';
    this.emit({ type: 'phase', text: 'battle' });
    const bossSpawn = this.pendingSpawns.find((s) => s.bossTier);
    if (bossSpawn) {
      const name = this.registry.enemyById.get(bossSpawn.enemyId)?.name ?? bossSpawn.enemyId;
      const label = bossSpawn.bossTier === 'major' ? '大首领' : '小首领';
      this.emit({ type: 'message', text: `第 ${this.wave} 波 · ${label}：${name}` });
    }
  }

  /** 当前波次待刷怪时间表（只读，供调试与强度模拟读取）。 */
  get roundSpawns(): readonly (SpawnRequest & { at: number })[] { return this.pendingSpawns; }

  /** 清理波次结束后的残留特效、弹道与集火锁定。 */
  clearTransient(): void {
    this.effects = [];
    this.zones = [];
    this.projectiles = [];
    this.activeSkill = null;
    this.focusEnemyId = null;
  }

  /** 推进一个固定步长：先完成本帧战斗与波次结算，再自动弹出经验满的选签弹窗。 */
  step(dt: number): void {
    this.inStep = true;
    try {
      this.stepLogic(dt);
    } finally {
      this.inStep = false;
    }
    this.autoClaimXpPick();
  }

  /** 按真实时间推进自动开波倒计时，不受倍速影响（由主循环每帧调用）。 */
  tickAutoStart(realDt: number): void {
    if (this.phase !== 'prep' || this.autoStartTimer <= 0) return;
    this.autoStartTimer = Math.max(0, this.autoStartTimer - realDt);
    if (this.autoStartTimer === 0) this.startRound();
  }

  /** 单步逻辑：刷怪、战斗结算与轮次切换。 */
  private stepLogic(dt: number): void {
    if (this.phase !== 'battle') {
      // 非战斗阶段继续衰减残留特效，保证波次结束后字样自然消失
      for (let i = this.effects.length - 1; i >= 0; i--) {
        this.effects[i].ttl -= dt;
        if (this.effects[i].ttl <= 0) this.effects.splice(i, 1);
      }
      return;
    }
    this.stats.elapsed += dt;
    this.roundTime += dt;
    this.recompile();

    const coreCap = this.softCaps.maxEntities.enemies;
    while (this.pendingSpawns.length > 0 && this.pendingSpawns[0].at <= this.roundTime) {
      if (this.enemies.length >= coreCap) {
        this.pendingSpawns.shift();
        continue;
      }
      this.spawnEnemy(this.pendingSpawns.shift()!);
    }

    this.combat.step(dt, createCombatContext(this));

    if (this.coreHp <= 0) {
      this.finish('lose');
      return;
    }
    if (this.pendingSpawns.length === 0 && this.enemies.length === 0) {
      this.clearTransient();
      this.stats.roundsCleared++;
      this.points += Math.round(this.compiler.stats.global.roundEndPoints);
      if (this.endless) {
        this.wave++;
        this.round++;
      } else if (this.round >= this.totalRounds) {
        this.finish('win');
        return;
      } else {
        this.round++;
      }
      this.recompile();
      this.enterSignPhase();
    }
  }

  /** 按刷怪请求构造敌人并加入战场，同时派发 spawn 事件。 */
  spawnEnemy(spawn: SpawnRequest): void {
    const paths = resolveStagePaths(this.registry, this.stage, this.endless);
    const enemy = buildRuntimeEnemy(spawn, {
      catalog: this.catalog, registry: this.registry,
      stats: this.compiler.stats, paths, rng: this.rng, nextId: this.nextId,
      rules: this.rules, wave: this.wave,
    });
    if (!enemy) return;
    this.enemies.push(enemy);
    this.emit({ type: 'spawn', x: enemy.x, y: enemy.y });
  }

  /** 供调试清场调用，按击杀规则结算指定敌人。 */
  killEnemy(e: RuntimeEnemy): void { this.onKill(e); }

  /** 供调试清场调用，清空待刷怪队列。 */
  clearPendingSpawns(): void { this.pendingSpawns = []; }

  /** 善利击杀回点：死亡瞬间坐标落在任意存活善利光环内即发放一次，多座不叠加。 */
  private collectKillAward(e: RuntimeEnemy): number {
    const def = this.registry.towerById.get('collect');
    const base = def?.pointsOnKill ?? def?.auraPoints ?? 0;
    if (!def || !base) return 0;
    const range = towerRange(this, 'collect');
    const covered = this.towers.some((t) => t.defId === 'collect'
      && Math.hypot(t.x - e.x, t.y - e.y) <= range);
    return covered ? base + this.compiler.stats.global.collectBonus : 0;
  }

  /** 击杀结算：累计击杀数、发放奇术点（含善利回点）与灵签经验。 */
  onKill(e: RuntimeEnemy): void {
    this.stats.kills++;
    if (!this.disableNextRoundPoints) {
      const collectAward = this.collectKillAward(e);
      // 集中机关：被标记敌人击杀额外 +25 点
      const markAward = e.markTimer > 0 && this.compiler.stats.towers.bow?.behaviors?.has('markTarget') ? 25 : 0;
      const gain = Math.round(e.points * this.compiler.stats.global.killPointsMul) + collectAward + markAward;
      this.points += gain;
      this.stats.pointsEarned += gain;
      if (collectAward > 0) {
        const collector = this.towers
          .filter((t) => t.defId === 'collect' && Math.hypot(t.x - e.x, t.y - e.y) <= towerRange(this, 'collect'))
          .sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0];
        this.effects.push({
          id: this.nextId(), kind: 'collect', x: e.x, y: e.y,
          x2: collector?.x, y2: collector?.y, radius: 18,
          ttl: 0.7, maxTtl: 0.7, element: 'collect', upgraded: true,
        });
        this.effects.push({
          id: this.nextId(), kind: 'text', x: e.x, y: e.y - 26, radius: 0,
          ttl: 0.9, maxTtl: 0.9, element: 'points', label: `+${collectAward}`,
        });
      }
    }
    this.emit({ type: 'kill', x: e.x, y: e.y, value: e.points, bossTier: e.bossTier ?? undefined, elite: e.boss });
    if (this.endless && e.bossTier) {
      const recovery = this.catalog.progression['endlessMode预留'].boss.killRecovery[e.bossTier];
      this.restoreCoreHp(recovery);
    }
    this.addSignXp(e.signExp);
    if (this.focusEnemyId === e.id) this.setFocusEnemy(null);
  }

  /** 敌人漏怪结算：扣减完整值并派发漏怪提示。 */
  onLeak(e: RuntimeEnemy): void {
    const loss = 1 + e.coreDamageAdd;
    this.coreHp = Math.max(0, this.coreHp - loss);
    this.stats.coreLoss += loss;
    this.emit({ type: 'leak', text: `漏怪 -${loss}`, x: e.x, y: e.y });
    if (this.focusEnemyId === e.id) this.setFocusEnemy(null);
  }

  /** 结束对局并结算解锁、经验与最高波次记录。 */
  private finish(result: 'win' | 'lose'): void { finishGame(this, result); }

  // ── 建造与经济（委托 systems/build.ts） ──

  /** 当前棋阵的机关基座中心（像素坐标）。 */
  getPads(): Array<{ x: number; y: number }> { return this.pads; }

  /** 吸附到最近基座中心；超出吸附半径返回 null。 */
  snapToPad(x: number, y: number, radius = 20): { x: number; y: number } | null {
    return snapToPad(this, x, y, radius);
  }

  /** 检查指定位置是否可建造。 */
  canBuildAt(x: number, y: number): boolean { return canBuildAt(this, x, y); }

  /** 在空余基座上建造机关。 */
  buildTower(defId: string, x: number, y: number): RuntimeTower | null {
    return buildTower(this, defId, x, y);
  }

  /** 铲除机关并返还 80% 造价。 */
  removeTower(id: number): boolean { return removeTower(this, id); }

  /** 原位改建机关。 */
  replaceTower(id: number, defId: string): boolean { return replaceTower(this, id, defId); }

  /** 旋转可旋转机关 90°（dir=1 顺时针、-1 逆时针）。 */
  rotateTower(id: number, dir: 1 | -1 = 1): boolean { return rotateTower(this, id, dir); }

  /** 计算指定机关的有效射程。 */
  towerRange(defId: string): number { return towerRange(this, defId); }

  // ── 灵妙签（委托 signFlow.ts） ──

  /** 进入波次固定抽签阶段并生成候选签。 */
  enterSignPhase(): void { this.signFlow.enter('wave'); }

  /** 重抽候选签。 */
  rerollSigns(): boolean { return this.signFlow.reroll(); }

  /** 选择指定候选签。 */
  pickSign(index: number): boolean { return this.signFlow.pick(index); }

  /** 跳过选签并启动自动开波倒计时。 */
  skipSignPhase(): boolean { return this.signFlow.skip(); }

  // ── 调试接口（委托 debug.ts，不写存档） ──

  setDebugUnlocked(v: boolean): void { this.debugActions.setUnlocked(v); }
  debugAddPoints(amount: number): void { this.debugActions.addPoints(amount); }
  debugSetLevel(lv: number): void { this.debugActions.setLevel(lv); }
  debugGrantSign(signId: string): SignEntry | null { return this.debugActions.grantSign(signId); }
  debugClearBans(): void { this.debugActions.clearBans(); }
  debugRerollChoices(): void { this.debugActions.rerollChoices(); }
  debugAddSignXp(amount: number): void { this.debugActions.addSignXp(amount); }
  debugSpawn(enemyId: string, count = 1): void { this.debugActions.spawn(enemyId, count); }
  debugClearWave(): void { this.debugActions.clearWave(); }

  // ── 手动集火索敌 ──

  /** 设置或取消集火目标；目标不存在或已死亡时自动取消并派发 focus 事件。 */
  setFocusEnemy(id: number | null): void {
    const next = id !== null && this.enemies.some((e) => e.alive && e.id === id) ? id : null;
    if (next === this.focusEnemyId) return;
    this.focusEnemyId = next;
    const target = next === null ? undefined : this.enemies.find((e) => e.id === next);
    this.emit({ type: 'focus', text: target ? '集火' : undefined, x: target?.x, y: target?.y });
  }

  /** 点击世界坐标命中敌人时切换集火；点空地取消集火，返回是否命中敌人。 */
  toggleFocusAt(x: number, y: number, extraRadius = 8): boolean {
    const enemy = pickEnemyAt(this.enemies, x, y, extraRadius);
    if (!enemy) {
      this.setFocusEnemy(null);
      return false;
    }
    this.setFocusEnemy(this.focusEnemyId === enemy.id ? null : enemy.id);
    return true;
  }

  // ── 玩家主动元素技能 ──

  /** 选中或取消选中主动元素战技。 */
  selectSkill(element: string | null): void { selectSkill(this, element); }

  /** 主动元素战技的实际生效半径，预览与特效必须调用此方法保持一致。 */
  skillRadius(): number { return skillRadius(this); }

  /** 在指定坐标施放已选元素战技，为范围内敌人附着元素并触发反应。 */
  castSkill(x: number, y: number): boolean { return castSkill(this, x, y); }

  /** 递减所有元素战技冷却时间。 */
  tickCooldowns(dt: number): void { tickCooldowns(this, dt); }

  /** 生成供渲染层与 UI 读取的只读快照。 */
  getSnapshot(): GameSnapshot { return createSnapshot(this); }
}
