import type { Catalog, SignEntry } from '../data/schema';
import { Registry } from './registry';
import { ModifierCompiler } from './modifiers/compiler';
import { CombatSystem } from './systems/combat';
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
import { ProgressionStore, type SaveStore } from './progression';
import { SignFlow, type SignFlowState } from './signFlow';
import { DebugActions, type DebugHost } from './debug';
import type {
  AggregateStats, GameEvent, GamePhase, GameSnapshot, GameStats,
  RuntimeEffect, RuntimeEnemy, RuntimeProjectile, RuntimeTower, SignChoice,
} from './types';

export { SKILL_RADIUS, AUTO_START_DELAY } from './constants';
export type { SaveData, SaveStore } from './progression';

/** 对局状态机与对外门面：编排波次、建造、抽签、技能和成长存档。 */
export class GameCore implements TowerState, SignFlowState, DebugHost {
  readonly registry: Registry;
  readonly compiler: ModifierCompiler;
  readonly combat: CombatSystem;
  readonly reaction: ReactionSystem;
  readonly signs: SignSystem;
  readonly waves: WaveSystem;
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
  selectedSigns: SignEntry[] = [];
  signChoices: SignChoice[] = [];
  bannedElements: string[] = [];
  freeRerolls = 3;
  rerollCost = 50;
  activeSkill: string | null = null;
  skillCooldowns: Record<string, number> = {};
  /** 准备阶段自动开下一波倒计时（>0 时显示倒计时并自动 startRound）。 */
  autoStartTimer = 0;
  result?: 'win' | 'lose';
  stats: GameStats = this.emptyStats();

  private pendingSpawns: Array<SpawnRequest & { at: number }> = [];
  private roundTime = 0;
  private idSeq = 1;
  private listeners = new Set<(e: GameEvent) => void>();
  readonly rng: () => number;
  disableNextRoundPoints = false;
  rerollCount = 0;
  freeSignPending = 0;

  /** 调试开关：解锁全部机关与关卡，不写入存档。 */
  debugUnlocked = false;

  constructor(readonly catalog: Catalog, rng: () => number = Math.random, store?: SaveStore) {
    this.registry = new Registry(catalog);
    this.compiler = new ModifierCompiler();
    this.combat = new CombatSystem(catalog);
    this.reaction = this.combat.reaction;
    this.signs = new SignSystem(this.registry);
    this.waves = new WaveSystem(this.registry);
    this.progression = new ProgressionStore(catalog, store);
    this.signFlow = new SignFlow(this);
    this.debugActions = new DebugActions(this);
    this.rng = rng;
    this.load();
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
  }

  /** 清理波次结束后的残留特效与弹道，避免「超载」等飘字滞留在选签弹窗背后。 */
  /** 清理波次结束后的残留特效与弹道。 */
  clearTransient(): void {
    this.effects = [];
    this.projectiles = [];
    this.activeSkill = null;
  }

  /** 推进一个固定步长：处理自动开波、刷怪、战斗结算与轮次切换。 */
  step(dt: number): void {
    if (this.phase === 'prep' && this.autoStartTimer > 0) {
      this.autoStartTimer = Math.max(0, this.autoStartTimer - dt);
      if (this.autoStartTimer === 0) {
        this.startRound();
        return;
      }
    }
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
    });
    if (!enemy) return;
    this.enemies.push(enemy);
    this.emit({ type: 'spawn', x: enemy.x, y: enemy.y });
  }

  /** 供调试清场调用，按击杀规则结算指定敌人。 */
  killEnemy(e: RuntimeEnemy): void { this.onKill(e); }

  /** 供调试清场调用，清空待刷怪队列。 */
  clearPendingSpawns(): void { this.pendingSpawns = []; }

  /** 击杀结算：累计击杀数并按杀敌倍率发放奇术点。 */
  onKill(e: RuntimeEnemy): void {
    this.stats.kills++;
    if (!this.disableNextRoundPoints) {
      const gain = Math.round(e.points * this.compiler.stats.global.killPointsMul);
      this.points += gain;
      this.stats.pointsEarned += gain;
    }
    this.emit({ type: 'kill', x: e.x, y: e.y, value: e.points });
  }

  /** 敌人漏怪结算：扣减完整值并派发漏怪提示。 */
  onLeak(e: RuntimeEnemy): void {
    const loss = 1 + e.coreDamageAdd;
    this.coreHp = Math.max(0, this.coreHp - loss);
    this.stats.coreLoss += loss;
    this.emit({ type: 'leak', text: `漏怪 -${loss}`, x: e.x, y: e.y });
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

  /** 旋转可旋转机关。 */
  rotateTower(id: number): boolean { return rotateTower(this, id); }

  /** 计算指定机关的有效射程。 */
  towerRange(defId: string): number { return towerRange(this, defId); }

  // ── 灵妙签（委托 signFlow.ts） ──

  /** 进入抽签阶段并生成候选签。 */
  enterSignPhase(): void { this.signFlow.enter(); }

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
  debugSpawn(enemyId: string, count = 1): void { this.debugActions.spawn(enemyId, count); }
  debugClearWave(): void { this.debugActions.clearWave(); }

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
