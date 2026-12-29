import type { ControlResistConfig, ControlTierProfile } from '../../data/schema';
import { defaultControlState, type EnemyControlState, type RuntimeEnemy } from '../types';

/** 硬控类型：冻结反应与绊缚/禁锢共享同一递减与免控窗。 */
export type HardControlKind = 'freeze' | 'bind';

/** 嗔雷蛰霆参数：基础 8 层触发、禁锢 0.5s、无命中 10s 后层数清零。 */
const THUNDER_BIND_BASE_STACKS = 8;
const THUNDER_BIND_MIN_STACKS = 2;
const THUNDER_BIND_DURATION = 0.5;
const ELECTRO_STACK_WINDOW_SEC = 10;

/** 按固定步长递减计时器并消除浮点尾巴，避免多停一帧或「+0」空特效。 */
function decayTimer(v: number, dt: number): number {
  if (v <= 0) return 0;
  const next = v - dt;
  return next <= 1e-9 ? 0 : next;
}

/**
 * 按首领档位与波次构建控制抗性状态。
 * 普通敌人返回 defaultControlState()，不启用递减；mini 档固定，major 档随波次增强并封顶。
 */
export function buildControlState(
  tier: 'mini' | 'major' | null,
  wave: number,
  cfg: ControlResistConfig,
): EnemyControlState {
  if (!tier) return defaultControlState();
  const base: ControlTierProfile = cfg.tiers[tier];
  let hardDurationMul = base.hardDurationMul;
  let immuneSec = base.immuneSec;
  let minSpeedFactor = base.minSpeedFactor;
  if (tier === 'major') {
    const tierCfg = cfg.majorWaveTiers
      .filter((item) => wave >= item.fromWave)
      .at(-1);
    if (tierCfg) {
      hardDurationMul = tierCfg.hardDurationMul;
      immuneSec = tierCfg.immuneSec;
      minSpeedFactor = tierCfg.minSpeedFactor;
    }
  }
  const hardDurationCap = Math.max(
    cfg.diminishing.minHardDuration,
    base.hardDurationCap * (hardDurationMul / base.hardDurationMul),
  );
  return {
    tier,
    hardDurationMul,
    hardDurationCap,
    immuneSec,
    immuneTimer: 0,
    minSpeedFactor,
    knockbackMul: base.knockbackMul,
    ccStreak: 0,
    ccDecayTimer: 0,
    slowSources: new Map(),
    knockStreak: 0,
    knockDecayTimer: 0,
    electroStacks: 0,
    electroStackTimer: 0,
  };
}

/**
 * 施加冻结/禁锢并按连续受控次数递减，返回实际生效时长（0 表示处于免控窗或被免疫）。
 * 硬控结束后由 tickControl() 开启免控窗：普通敌人 0.3s、mini/major 按档位配置，
 * 且已受控期间禁止冻结与禁锢叠加，避免多来源零间隔续杯形成永控。
 */
export function applyHardControl(
  e: RuntimeEnemy, kind: HardControlKind, baseDuration: number, cfg: ControlResistConfig,
): number {
  const c = e.control;
  if (c.immuneTimer > 0 || e.frozenTimer > 0 || e.bindTimer > 0) return 0;
  if (c.tier === null) {
    if (kind === 'freeze') e.frozenTimer = baseDuration;
    else e.bindTimer = baseDuration;
    return baseDuration;
  }
  const steps = cfg.diminishing.hardSteps;
  const step = steps[Math.min(c.ccStreak, steps.length - 1)] ?? 1;
  const raw = baseDuration * c.hardDurationMul * step;
  const duration = Math.max(cfg.diminishing.minHardDuration, Math.min(c.hardDurationCap, raw));
  if (kind === 'freeze') e.frozenTimer = Math.max(e.frozenTimer, duration);
  else e.bindTimer = Math.max(e.bindTimer, duration);
  c.ccStreak = Math.min(c.ccStreak + 1, steps.length - 1);
  c.ccDecayTimer = cfg.diminishing.decaySec;
  return duration;
}

/**
 * 按减速来源类型幂等登记并结算首领减速：多源取最强后按来源数边际递减，且有最低移速下限。
 * 普通敌人沿用取最强减速叠加的原逻辑，避免改变杂兵手感。
 */
export function applySlow(
  e: RuntimeEnemy, slowAmount: number, kind: string, duration: number, cfg: ControlResistConfig,
): number {
  const c = e.control;
  if (c.tier === null) {
    e.slowFactor = Math.min(e.slowFactor, Math.max(0.1, 1 - slowAmount));
    e.slowTimer = Math.max(e.slowTimer, duration);
    return e.slowFactor;
  }
  c.slowSources.set(kind, { slow: Math.max(0, Math.min(1, slowAmount)), timer: duration });
  return recomputeSlow(e, cfg);
}

/** 重算首领减速系数与兼容字段 slowTimer。 */
export function recomputeSlow(e: RuntimeEnemy, cfg: ControlResistConfig): number {
  const c = e.control;
  const sources = [...c.slowSources.values()].sort((a, b) => b.slow - a.slow);
  if (sources.length === 0) {
    e.slowFactor = 1;
    e.slowTimer = 0;
    return 1;
  }
  const effective = sources[0].slow
    * Math.pow(cfg.diminishing.slowRepeatFactor, sources.length - 1);
  e.slowFactor = Math.max(c.minSpeedFactor, Math.min(1, 1 - effective));
  e.slowTimer = Math.max(...sources.map((s) => s.timer));
  return e.slowFactor;
}

/**
 * 统一清空敌人的瞬时控制态（冻结/禁锢/减速/免控窗/递减与蛰霆层数）。
 * 保留 tier 与按波次计算的免疫档参数，供关闭元素玩法或切关时复位。
 * 写操作全部经本模块集中管理，避免外部直接改写控制字段。
 */
export function clearControlState(e: RuntimeEnemy): void {
  e.frozenTimer = 0;
  e.bindTimer = 0;
  e.slowFactor = 1;
  e.slowTimer = 0;
  const c = e.control;
  c.immuneTimer = 0;
  c.ccStreak = 0;
  c.ccDecayTimer = 0;
  c.slowSources.clear();
  c.knockStreak = 0;
  c.knockDecayTimer = 0;
  c.electroStacks = 0;
  c.electroStackTimer = 0;
}

/** 结算击退距离（不含路径推进）；首领档按免疫档与连续击退次数衰减。 */
export function applyKnockback(e: RuntimeEnemy, dist: number, cfg: ControlResistConfig): number {
  const c = e.control;
  if (c.tier === null) return e.boss ? dist * 0.5 : dist;
  const decay = Math.pow(cfg.diminishing.knockbackRepeatFactor, c.knockStreak);
  c.knockStreak += 1;
  c.knockDecayTimer = cfg.diminishing.knockbackRepeatSec;
  return dist * c.knockbackMul * decay;
}

/**
 * 嗔雷：雷使巡行每次命中叠加 1 层蛰霆，满层数禁锢 0.5s 并清层；
 * 重复选签降低所需层数（最低 2 层），并返回是否实际生效（被免控窗挡下时为 false）。
 */
export function applyThunderBind(
  e: RuntimeEnemy, signStacks: number, cfg: ControlResistConfig,
): boolean {
  const c = e.control;
  const threshold = Math.max(THUNDER_BIND_MIN_STACKS, THUNDER_BIND_BASE_STACKS - Math.max(0, signStacks - 1));
  c.electroStacks = Math.min(threshold, c.electroStacks + 1);
  c.electroStackTimer = ELECTRO_STACK_WINDOW_SEC;
  if (c.electroStacks < threshold) return false;
  c.electroStacks = 0;
  c.electroStackTimer = 0;
  return applyHardControl(e, 'bind', THUNDER_BIND_DURATION, cfg) > 0;
}

/** 蛰霆层数在无雷使巡行命中超过窗口后清零，避免跨波或长期挂空层数。 */
function tickElectroStacks(c: EnemyControlState, dt: number): void {
  if (c.electroStacks <= 0) return;
  c.electroStackTimer = decayTimer(c.electroStackTimer, dt);
  if (c.electroStackTimer <= 0) c.electroStacks = 0;
}

/**
 * 每帧推进控制状态：免控窗、硬控递减逐层恢复、减速源到期与击退衰减。
 * 由 motion.ts 在移动判定前调用，保证冻结/禁锢结束瞬间立即开启免控窗。
 */
export function tickControl(e: RuntimeEnemy, dt: number, cfg: ControlResistConfig): void {
  const c = e.control;
  tickElectroStacks(c, dt);
  const wasHardControlled = e.frozenTimer > 0 || e.bindTimer > 0;
  e.frozenTimer = decayTimer(e.frozenTimer, dt);
  e.bindTimer = decayTimer(e.bindTimer, dt);
  c.immuneTimer = decayTimer(c.immuneTimer, dt);
  if (c.tier === null) {
    // 普通敌人硬控结束进入短免控窗，避免冻结/禁锢/绊缚零间隔续杯
    if (wasHardControlled && e.frozenTimer <= 0 && e.bindTimer <= 0) {
      c.immuneTimer = cfg.normalImmuneSec;
    }
    if (e.slowTimer > 0) {
      e.slowTimer = decayTimer(e.slowTimer, dt);
      if (e.slowTimer <= 0) e.slowFactor = 1;
    }
    return;
  }

  if (wasHardControlled && e.frozenTimer <= 0 && e.bindTimer <= 0) {
    // 硬控刚结束：进入免控窗，禁止立即续杯；递减层数保留至逐步回落。
    c.immuneTimer = c.immuneSec;
    c.ccDecayTimer = cfg.diminishing.decaySec;
  } else if (c.ccStreak > 0 && c.immuneTimer <= 0 && e.frozenTimer <= 0 && e.bindTimer <= 0) {
    c.ccDecayTimer -= dt;
    if (c.ccDecayTimer <= 0) {
      c.ccStreak = Math.max(0, c.ccStreak - 1);
      c.ccDecayTimer = cfg.diminishing.decaySec;
    }
  }
  let changed = false;
  for (const [kind, src] of c.slowSources) {
    src.timer -= dt;
    if (src.timer <= 0) {
      c.slowSources.delete(kind);
      changed = true;
    }
  }
  if (changed) recomputeSlow(e, cfg);
  if (c.knockStreak > 0) {
    c.knockDecayTimer -= dt;
    if (c.knockDecayTimer <= 0) {
      c.knockStreak = 0;
      c.knockDecayTimer = 0;
    }
  }
}
