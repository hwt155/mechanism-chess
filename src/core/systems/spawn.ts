import type { Catalog } from '../../data/schema';
import type { Registry } from '../registry';
import type { VariantRules } from '../variant';
import type { AggregateStats, RuntimeEnemy } from '../types';
import { buildControlState } from './control';

export interface SpawnRequest {
  enemyId: string;
  pathIndex: number;
  hpMul: number;
  talents: string[];
  /** 首领档位；普通敌人省略。 */
  bossTier?: 'mini' | 'major';
  /** 控制免疫档位；剧情最终波 BOSS 用此字段标记，不影响体型与结算。 */
  controlTier?: 'mini' | 'major';
  /** 精英槽位标记；普通敌人省略。 */
  elite?: boolean;
  /** 覆盖默认护盾比例（maxHp × 0.5）。 */
  shieldRatio?: number;
  /** 漏怪时额外扣除的完整值。 */
  leakDamage?: number;
}

export interface SpawnContext {
  catalog: Catalog;
  registry: Registry;
  stats: AggregateStats;
  paths: number[][][];
  rng: () => number;
  nextId: () => number;
  rules: VariantRules;
  /** 当前波次，用于推导首领控制免疫档。 */
  wave: number;
}

/** 汇总敌人天赋修正（生命、移速、防御、护盾、回复与漏怪伤害）。 */
function accumulateTalents(registry: Registry, talents: string[]) {
  const mod = { hpMul: 1, speedMul: 1, defAdd: 0, coreDamageAdd: 0, shieldMul: 1, regenPerSec: 0 };
  for (const id of talents) {
    const t = registry.talentById.get(id);
    if (!t) continue;
    mod.hpMul *= t.mod.hpMul ?? 1;
    mod.speedMul *= t.mod.speedMul ?? 1;
    mod.defAdd += t.mod.defAdd ?? 0;
    mod.coreDamageAdd += t.mod.coreDamageAdd ?? 0;
    mod.shieldMul *= t.mod.shieldMul ?? 1;
    mod.regenPerSec += t.mod.regenPerSec ?? 0;
  }
  return mod;
}

/**
 * 根据刷怪请求、天赋与灵签全局修正构造运行时敌人。
 * 返回 null 表示 enemyId 未在目录中注册。
 */
export function buildRuntimeEnemy(spawn: SpawnRequest, ctx: SpawnContext): RuntimeEnemy | null {
  const def = ctx.registry.enemyById.get(spawn.enemyId);
  if (!def) return null;
  const stats = ctx.stats.global;
  const hp = Math.round(def.hp * spawn.hpMul * stats.enemyHpMul);
  const paths = ctx.paths;
  const pathIndex = spawn.pathIndex % paths.length;
  const [c, r] = paths[pathIndex][0];
  const cell = ctx.catalog.maps.meta.grid!.cellPx;
  const talents = [...spawn.talents];
  const mod = accumulateTalents(ctx.registry, talents);
  const maxHp = Math.round(hp * mod.hpMul);
  const shieldEl = !ctx.rules.enableElementShields ? undefined
    : def.shield === 'random'
      ? ['pyro', 'hydro', 'cryo', 'electro'][Math.floor(ctx.rng() * 4)]
      : def.shield;
  const shieldHp = shieldEl ? maxHp * (spawn.shieldRatio ?? 0.5) * mod.shieldMul : 0;
  const shield = shieldEl ? { element: shieldEl, hp: shieldHp, maxHp: shieldHp } : null;

  return {
    id: ctx.nextId(), defId: def.id, name: def.name, hp: maxHp, maxHp,
    speed: def.speed * mod.speedMul, radius: def.radius, shield, points: def.points,
    signExp: def.signExp ?? 10, boss: !!def.boss, bossTier: spawn.bossTier ?? null,
    elite: !!spawn.elite,
    visualOf: def.visualOf, pathIndex, segT: 0, progress: 0,
    x: c * cell + cell / 2, y: r * cell + cell / 2,
    auras: new Map(), frozenTimer: 0, bindTimer: 0, slowFactor: 1, slowTimer: 0,
    control: buildControlState(
      spawn.controlTier ?? spawn.bossTier ?? null,
      ctx.wave,
      ctx.catalog.progression['endlessMode预留'].controlResist,
    ),
    allResDown: 0, allResTimer: 0, anemoResStacks: 0, anemoResTimer: 0, fieldDots: [],
    physResistDown: 0, physResistTimer: 0, dotTimer: 0, dotInterval: 0.5,
    dotDps: 0, dotElement: '',
    // 萨满出生即技能就绪（CD 满值），缺血时立即触发，无需等待首个 15s
    healTimer: def.talent === 'healAura' ? (def.healInterval ?? 15) : 0,
    healRatio: def.talent === 'healAura' ? (def.healRatio ?? 0.2) : 0,
    healInterval: def.healInterval ?? 15, healDuration: def.healDuration ?? 5,
    healRadius: def.healRadius ?? 120, healAuraTimer: 0, healFloatTimer: 0, healFloatAccum: 0,
    regenPerSec: mod.regenPerSec, defAdd: mod.defAdd + stats.enemyDefAdd,
    markTimer: 0, markBonus: 0, floatTimer: 0, floatAccum: 0, floatElement: '',
    defDownTimer: 0, defDown: 0,
    coreDamageAdd: mod.coreDamageAdd + (spawn.leakDamage ?? def.leakDamage ?? 0) + stats.leakDamageAdd, shieldMul: mod.shieldMul,
    talents, alive: true, reachedCore: false,
  };
}
