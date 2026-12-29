import type { SignEntry } from '../../data/schema';
import type { AggregateStats, Modifier, TowerAggregate } from '../types';
import { signToModifiers } from '../systems/signEffects';

/** 构造单机关零加成聚合初值。 */
function emptyTower(): TowerAggregate {
  return {
    atkLevel: 0,
    masteryLevel: 0,
    attackSpeedMul: 1,
    rangeAdd: 0,
    atkMul: 1,
    auraBonus: 0,
  };
}

/** 构造全局零加成聚合初值。 */
function emptyStats(): AggregateStats {
  return {
    revision: 0,
    global: {
      atkLevel: 0,
      masteryLevel: 0,
      attackSpeedMul: 1,
      rangeAdd: 0,
      atkMul: 1,
      killPointsMul: 1,
      roundEndPoints: 0,
      startPointsAdd: 0,
    coreHpAdd: 0,
    coreRestore: 0,
    coreDamageReduce: 0,
      signCountAdd: 0,
      freeRerollsAdd: 0,
      rerollCostMul: 1,
      qualityBonus: 0,
      guiAll: false,
      guiCostHalf: false,
      enemyHpMul: 1,
      enemyDefAdd: 0,
      leakDamageAdd: 0,
      collectBonus: 0,
      collectSlowAdd: 0,
      amplifyBonus: 0,
      skillCooldownMul: 1,
      skillRadiusAdd: 0,
    },
    towers: {},
    reactions: {},
    activeTriggers: [],
  };
}

export interface CompileContext {
  towerIds: string[];
  guiCount: number;
  yongCount: number;
  signKinds: number;
  currentPoints: number;
  diminishAfter: number;
  diminishFactor: number;
  /** 机关攻击等级软上限阈值（超出部分按系数折算）。 */
  atkDiminishAfter?: number;
  atkDiminishFactor?: number;
  groupTowers?: Record<string, string>;
}

/**
 * Modifier 编译缓存：只在签列表或上下文变化时重算，战斗帧 O(1) 读取 AggregateStats。
 * 对同一签的重复叠层按 progression.json 的软上限应用收益递减。
 */
export class ModifierCompiler {
  private cache: AggregateStats = emptyStats();
  private dirty = true;
  private lastSigns: SignEntry[] = [];
  private lastContext: CompileContext | null = null;
  private compiledModifiers: Modifier[] = [];

  /** 标记缓存失效，下次读取时重新编译。 */
  markDirty(): void {
    this.dirty = true;
  }

  /** 惰性编译并返回当前聚合数值缓存。 */
  get stats(): AggregateStats {
    if (this.dirty) this.recompile();
    return this.cache;
  }

  /** 惰性编译并返回展开后的 Modifier 列表（含触发类）。 */
  get modifiers(): Modifier[] {
    if (this.dirty) this.recompile();
    return this.compiledModifiers;
  }

  /** 更新签列表与编译上下文；内容未变化时不触发重编译。 */
  setContext(signs: SignEntry[], ctx: CompileContext): void {
    if (this.lastSigns.length === signs.length && this.lastContext &&
      JSON.stringify(this.lastContext) === JSON.stringify(ctx) &&
      this.lastSigns.every((s, i) => s.id === signs[i]?.id)) {
      return;
    }
    this.lastSigns = [...signs];
    this.lastContext = { ...ctx };
    this.dirty = true;
  }

  private recompile(): void {
    const ctx = this.lastContext ?? {
      towerIds: [], guiCount: 0, yongCount: 0, signKinds: 0,
      currentPoints: 0, diminishAfter: 10, diminishFactor: 0.8,
    };
    const out = emptyStats();
    out.revision = this.cache.revision + 1;
    const mods: Modifier[] = [];
    const seenCount = new Map<string, number>();

    for (const sign of this.lastSigns) {
      const n = (seenCount.get(sign.id) ?? 0) + 1;
      seenCount.set(sign.id, n);
      const decay = n > ctx.diminishAfter
        ? Math.pow(ctx.diminishFactor, n - ctx.diminishAfter)
        : 1;
      for (const m of signToModifiers(sign, ctx.groupTowers)) {
        const eff = { ...m, value: m.value === undefined ? undefined : m.value * decay };
        mods.push(eff);
        applyModifier(out, eff, ctx);
      }
    }

    // 动态条件签：依赖已选签数量、诡签次数、当前奇术点
    if (this.lastSigns.some((s) => s.id === 'miao_9')) {
      const bonus = Math.min(5, Math.floor(ctx.signKinds / 3));
      out.global.atkLevel += bonus;
    }
    if (this.lastSigns.some((s) => s.id === 'miao_10')) {
      const bonus = Math.min(5, Math.floor(ctx.signKinds / 3));
      out.global.masteryLevel += bonus;
    }
    if (this.lastSigns.some((s) => s.id === 'miao_11')) out.global.atkLevel += ctx.guiCount;
    if (this.lastSigns.some((s) => s.id === 'miao_12')) out.global.masteryLevel += ctx.guiCount;
    if (this.lastSigns.some((s) => s.id === 'miao_14') && ctx.signKinds < 6) {
      out.global.atkMul += 2.5;
    }
    if (this.lastSigns.some((s) => s.id === 'miao_16')) {
      out.global.atkLevel += Math.floor(ctx.currentPoints / 1000);
    }

    // 全局加成广播到所有机关
    for (const id of ctx.towerIds) {
      const t = out.towers[id] ?? emptyTower();
      t.atkLevel += out.global.atkLevel;
      t.masteryLevel += out.global.masteryLevel;
      t.attackSpeedMul *= out.global.attackSpeedMul;
      t.rangeAdd += out.global.rangeAdd;
      t.atkMul *= out.global.atkMul;
      out.towers[id] = t;
    }

    // 攻击等级软上限：超过阈值的部分按配置系数折算，避免无限模式线性膨胀
    const atkCap = ctx.atkDiminishAfter ?? 20;
    const atkFactor = ctx.atkDiminishFactor ?? 0.85;
    for (const t of Object.values(out.towers)) {
      if (t.atkLevel > atkCap) t.atkLevel = atkCap + (t.atkLevel - atkCap) * atkFactor;
    }

    out.activeTriggers = mods.filter((m) => m.kind === 'trigger' || m.kind === 'custom');
    this.cache = out;
    this.compiledModifiers = mods;
    this.dirty = false;
  }
}

/** 记录机关行为并累加同名行为的叠层次数。 */
function addBehavior(target: TowerAggregate & { behaviors?: Set<string> }, name: string): void {
  target.behaviors ??= new Set<string>();
  target.behaviors.add(name);
  target.behaviorStacks ??= {};
  target.behaviorStacks[name] = (target.behaviorStacks[name] ?? 0) + 1;
}

/** 将单条 Modifier 应用到聚合统计（response/经济/抽签/行为等分类）。 */
function applyModifier(stats: AggregateStats, m: Modifier, ctx: CompileContext): void {
  const v = m.value ?? 0;
  const op = m.op ?? 'add';

  if (m.kind === 'reaction' && m.target) {
    const r = stats.reactions[m.target] ?? { multiplierAdd: 0, ratioAdd: 0, bonusDamage: 0 };
    if (m.stat === 'multiplierAdd') r.multiplierAdd += v;
    else if (m.stat === 'ratioAdd') r.ratioAdd += v;
    else r.bonusDamage += v;
    stats.reactions[m.target] = r;
    return;
  }

  if (m.kind === 'trigger' || m.kind === 'custom') return;

  const targetObj = m.scope === 'tower' && m.target
    ? (stats.towers[m.target] ?? (stats.towers[m.target] = emptyTower()))
    : stats.global;

  const g = stats.global;
  if (m.kind === 'economy') {
    if (m.stat === 'killPointsMul') g.killPointsMul *= 1 + v;
    else if (m.stat === 'roundEndPoints') g.roundEndPoints += v;
    else if (m.stat === 'startPointsAdd') g.startPointsAdd += v;
    return;
  }
  if (m.kind === 'core') {
    if (m.stat === 'coreHpAdd') g.coreHpAdd += v;
    else if (m.stat === 'coreRestore') g.coreRestore += v;
    else if (m.stat === 'coreDamageReduce') g.coreDamageReduce += v;
    return;
  }
  if (m.kind === 'draw') {
    if (m.stat === 'signCountAdd') g.signCountAdd += v;
    else if (m.stat === 'freeRerollsAdd') g.freeRerollsAdd += v;
    else if (m.stat === 'rerollCostMul') g.rerollCostMul *= 1 + v;
    else if (m.stat === 'qualityBonus') g.qualityBonus += v;
    else if (m.stat === 'guiAll') g.guiAll = true;
    else if (m.stat === 'guiCostHalf') g.guiCostHalf = true;
    else if (m.stat === 'enemyHpMul') g.enemyHpMul *= 1 + v;
    else if (m.stat === 'enemyDefAdd') g.enemyDefAdd += v;
    else if (m.stat === 'leakDamageAdd') g.leakDamageAdd += v;
    return;
  }
  if (m.kind === 'behavior') {
    const behaviors = targetObj as TowerAggregate & { behaviors?: Set<string> };
    if (m.data?.behavior) addBehavior(behaviors, String(m.data.behavior));
    else if (m.stat?.startsWith('behavior:')) addBehavior(behaviors, m.stat.slice(9));
    return;
  }

  // stat 类
  switch (m.stat) {
    case 'atkLevel': targetObj.atkLevel += v; break;
    case 'masteryLevel': targetObj.masteryLevel += v; break;
    case 'attackSpeedMul': targetObj.attackSpeedMul *= 1 + v; break;
    case 'rangeAdd': targetObj.rangeAdd += v; break;
    case 'atkMul': targetObj.atkMul += v; break;
    case 'collectBonus': g.collectBonus += v; break;
    case 'collectSlowAdd': g.collectSlowAdd += v; break;
    case 'amplifyBonus': g.amplifyBonus += v; break;
    case 'skillCooldownMul': g.skillCooldownMul *= 1 + v; break;
    case 'skillRadiusAdd': g.skillRadiusAdd += v; break;
    default:
      if (m.stat?.startsWith('behavior:')) {
        const id = m.target ?? 'all';
        const t = stats.towers[id] ?? (stats.towers[id] = emptyTower());
        addBehavior(t as TowerAggregate & { behaviors?: Set<string> }, m.stat.slice(9));
      }
      break;
  }
  void op;
  void ctx;
}
