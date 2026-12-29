import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { defaultControlState, type AggregateStats, type RuntimeEnemy } from '../types';
import { DEFAULT_VARIANT_RULES, FULL_RULES } from '../variant';
import { ReactionSystem } from './reactions';
import { CombatSystem, type CombatContext } from './combat';
import { updateEnemies } from './motion';

function emptyStats(): AggregateStats {
  return {
    revision: 1,
    global: {
      atkLevel: 0, masteryLevel: 0, attackSpeedMul: 1, rangeAdd: 0, atkMul: 1,
      killPointsMul: 1, roundEndPoints: 0, startPointsAdd: 0, coreHpAdd: 0, coreRestore: 0,
      coreDamageReduce: 0, signCountAdd: 0, freeRerollsAdd: 0, rerollCostMul: 1,
      qualityBonus: 0, guiAll: false, guiCostHalf: false, enemyHpMul: 1,
      enemyDefAdd: 0, leakDamageAdd: 0, collectBonus: 0, collectSlowAdd: 0, amplifyBonus: 0,
      skillCooldownMul: 1, skillRadiusAdd: 0,
    },
    towers: {}, reactions: {}, activeTriggers: [],
  };
}

function enemy(aura?: string, shield?: string): RuntimeEnemy {
  return {
    id: 1, defId: 'hillichurl', name: '丘丘人', hp: 10000, maxHp: 10000,
    speed: 40, radius: 11, shield: shield ? { element: shield, hp: 5000, maxHp: 5000 } : null,
    points: 25, signExp: 10, boss: false, bossTier: null, elite: false, pathIndex: 0, segT: 0, progress: 0, x: 100, y: 100,
    auras: new Map(aura ? [[aura, 8]] : []), frozenTimer: 0, bindTimer: 0, slowFactor: 1, slowTimer: 0,
    control: defaultControlState(),
    allResDown: 0, allResTimer: 0, anemoResStacks: 0, anemoResTimer: 0, fieldDots: [],
    physResistDown: 0, physResistTimer: 0, dotTimer: 0, dotInterval: 0.5, dotDps: 0,
    dotElement: '', healTimer: 0, healRatio: 0, healInterval: 15, healDuration: 5, healRadius: 120, healAuraTimer: 0, healFloatTimer: 0, healFloatAccum: 0, regenPerSec: 0, defAdd: 0,
    markTimer: 0, markBonus: 0, defDownTimer: 0, defDown: 0,
    coreDamageAdd: 0, shieldMul: 1, talents: [], alive: true, reachedCore: false,
  };
}

describe('元素反应注册表（完整玩法开关开启）', () => {
  const reactions = new ReactionSystem(catalog, FULL_RULES);

  it('水+火触发蒸发倍率，且签增幅生效', () => {
    const stats = emptyStats();
    stats.reactions.vaporize = { multiplierAdd: 0.5, ratioAdd: 0, bonusDamage: 0 };
    const e = enemy('hydro');
    const out = reactions.resolve(e, 'pyro', stats, 1000);
    expect(out.reactionId).toBe('vaporize');
    expect(out.multiplier).toBeCloseTo(2.5);
    expect(e.auras.has('hydro')).toBe(false);
  });

  it('水+冰触发冻结控制', () => {
    const e = enemy('hydro');
    const out = reactions.resolve(e, 'cryo', emptyStats(), 1000);
    expect(out.reactionId).toBe('freeze');
    expect(e.frozenTimer).toBeGreaterThan(0);
  });

  it('冰+雷触发超导降低物理抗性', () => {
    const e = enemy('cryo');
    reactions.resolve(e, 'electro', emptyStats(), 1000);
    expect(e.physResistDown).toBeCloseTo(0.4);
  });

  it('无匹配时附着新元素', () => {
    const e = enemy();
    reactions.resolve(e, 'pyro', emptyStats(), 1000);
    expect(e.auras.get('pyro')).toBe(8);
  });

  it('感电到期清零 DOT 状态，零伤害重触发不继承过期 DPS', () => {
    const e = enemy('hydro');
    const out = reactions.resolve(e, 'electro', emptyStats(), 1000);
    expect(out.reactionId).toBe('electroCharged');
    expect(e.dotTimer).toBe(4);
    expect(e.dotTick).toBe(0.5);
    expect(e.dotDps).toBeGreaterThan(0);
    const oldDps = e.dotDps;
    let ticks = 0;
    let dotDamage = 0;
    const ctx = {
      zones: [], enemies: [e], paths: [[[0, 5], [19, 5]]], cellPx: 40,
      control: catalog.progression['endlessMode预留'].controlResist,
      effects: [], nextId: () => 1,
      damage: (target: RuntimeEnemy, raw: number) => {
        ticks++;
        dotDamage += raw;
        target.hp -= raw;
      },
    } as unknown as CombatContext;
    for (let i = 0; i < 240; i++) updateEnemies(1 / 60, ctx);
    expect(ticks).toBe(8); // 4s / 0.5s 恰好 8 跳，不受固定步长浮点尾巴影响
    expect(dotDamage).toBeCloseTo(300); // 1000 × 0.30
    expect(e.dotTimer).toBe(0);
    expect(e.dotDps).toBe(0);
    expect(e.dotElement).toBe('');
    expect(e.dotTick).toBeUndefined();
    e.auras.set('hydro', 8);
    reactions.resolve(e, 'electro', emptyStats(), 0);
    expect(e.dotTimer).toBe(4);
    expect(e.dotDps).toBe(0); // 不继承已过期的 oldDps
    expect(oldDps).toBeGreaterThan(0);
  });
});

describe('护盾克制（完整玩法开关开启）', () => {
  it('岩盾对克制元素（物理/火）受伤显著高于非克制元素（水）', () => {
    const combat = new CombatSystem(catalog, FULL_RULES);
    const weak = enemy(undefined, 'geo');
    const strong = enemy(undefined, 'geo');
    let kills = 0;
    const ctx = {
      zones: [], enemies: [weak, strong], towers: [], projectiles: [], effects: [],
      stats: emptyStats(), paths: [[[0, 5], [19, 5]]], cellPx: 40, focusEnemyId: null,
      rules: FULL_RULES, control: catalog.progression['endlessMode预留'].controlResist,
      emit: () => {}, onKill: () => { kills++; }, onLeak: () => {}, nextId: (() => { let i = 1; return () => i++; })(),
    };
    combat.damage(strong, 1000, 'physical', ctx);
    combat.damage(weak, 1000, 'hydro', ctx);
    expect(strong.shield!.hp).toBeLessThan(weak.shield!.hp);
    expect(kills).toBe(0);
  });
});

describe('纯伤害变体开关关闭', () => {
  it('元素命中不触发反应、不写入元素附着', () => {
    const reactions = new ReactionSystem(catalog, DEFAULT_VARIANT_RULES);
    const e = enemy('hydro');
    const out = reactions.resolve(e, 'pyro', emptyStats(), 1000);
    expect(out).toEqual({ multiplier: 1, bonusDamage: 0 });
    expect(e.auras.has('hydro')).toBe(true);
    expect(e.frozenTimer).toBe(0);
    expect(e.physResistDown).toBe(0);
    const fresh = enemy();
    reactions.resolve(fresh, 'pyro', emptyStats(), 1000);
    expect(fresh.auras.size).toBe(0);
  });

  it('护盾开关关闭时跳过盾量结算，伤害直接扣减生命', () => {
    const combat = new CombatSystem(catalog, DEFAULT_VARIANT_RULES);
    const e = enemy(undefined, 'geo');
    const ctx = {
      zones: [], enemies: [e], towers: [], projectiles: [], effects: [],
      stats: emptyStats(), paths: [[[0, 5], [19, 5]]], cellPx: 40, focusEnemyId: null,
      rules: DEFAULT_VARIANT_RULES, control: catalog.progression['endlessMode预留'].controlResist,
      emit: () => {}, onKill: () => {}, onLeak: () => {}, nextId: (() => { let i = 1; return () => i++; })(),
    };
    combat.damage(e, 1000, 'hydro', ctx);
    expect(e.hp).toBe(9000);
    expect(e.shield!.hp).toBe(5000);
  });

  it('主动元素战技开关关闭时施放直接返回 false', () => {
    const combat = new CombatSystem(catalog, DEFAULT_VARIANT_RULES);
    const ctx = {
      zones: [], enemies: [enemy()], towers: [], projectiles: [], effects: [],
      stats: emptyStats(), paths: [[[0, 5], [19, 5]]], cellPx: 40, focusEnemyId: null,
      rules: DEFAULT_VARIANT_RULES, control: catalog.progression['endlessMode预留'].controlResist,
      emit: () => {}, onKill: () => {}, onLeak: () => {}, nextId: (() => { let i = 1; return () => i++; })(),
    };
    expect(combat.castSkill('hydro', 100, 100, 100, ctx)).toBe(-1);
    expect(ctx.effects.length).toBe(0);
  });
});
