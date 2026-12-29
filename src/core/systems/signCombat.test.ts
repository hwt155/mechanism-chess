import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { GameCore, type SaveStore } from '../game';
import { DEFAULT_VARIANT_RULES, FULL_RULES, type VariantRules } from '../variant';
import type { RuntimeEnemy, RuntimeTower } from '../types';
import { createCombatContext } from './context';

function store(): SaveStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

function newGame(rules: VariantRules = DEFAULT_VARIANT_RULES): GameCore {
  const g = new GameCore(catalog, () => 0.5, store(), rules);
  g.setDebugUnlocked(true);
  g.startStage(1);
  g.debugAddPoints(9000);
  g.startRound();
  g.clearPendingSpawns();
  g.debugSpawn('hillichurl', 1);
  g.step(2.0);
  return g;
}

/** 在敌人附近建造指定机关，返回机关与敌人。 */
function setup(defId: string, signId?: string, rules: VariantRules = DEFAULT_VARIANT_RULES) {
  const g = newGame(rules);
  const e = g.enemies[0];
  e.hp = e.maxHp = 1e9; // 避免测试期间击杀触发选签弹窗中断战斗帧
  const pad = g.getPads().reduce((best, p) =>
    Math.hypot(p.x - e.x, p.y - e.y) < Math.hypot(best.x - e.x, best.y - e.y) ? p : best);
  const t = g.buildTower(defId, pad.x, pad.y)!;
  expect(t).not.toBeNull();
  if (signId) g.debugGrantSign(signId);
  t.cooldown = 0;
  if (defId === 'wind') t.rotation = Math.atan2(e.y - t.y, e.x - t.x);
  return { g, t: t as RuntimeTower, e: e as RuntimeEnemy };
}

describe('灵签战斗行为落地（R1 补齐）', () => {
  it('熔岩：火伤对岩盾克制倍率由 2.0 提至 3.0（完整玩法开关开启）', () => {
    const plain = newGame(FULL_RULES);
    const e1 = plain.enemies[0];
    e1.shield = { element: 'geo', hp: 10000, maxHp: 10000 };
    plain.combat.damage(e1, 1000, 'pyro', createCombatContext(plain));
    const baseDmg = 10000 - e1.shield!.hp;

    const { g, e } = setup('fire', 'ling_32', FULL_RULES);
    e.shield = { element: 'geo', hp: 10000, maxHp: 10000 };
    g.combat.damage(e, 1000, 'pyro', createCombatContext(g));
    expect(baseDmg).toBeCloseTo(2000, 0);
    expect(10000 - e.shield!.hp).toBeCloseTo(3000, 0);
  });

  it('飞雪与清净：冰命中施加减速与全抗降低，到期恢复', () => {
    const { g, e } = setup('ice', 'ling_37');
    g.debugGrantSign('ling_39');
    const hp0 = e.hp;
    g.step(1 / 60);
    // 霜棱弹道需飞行若干帧命中
    for (let i = 0; i < 40 && e.slowTimer <= 0; i++) g.step(1 / 60);
    expect(e.slowTimer).toBeGreaterThan(0);
    expect(e.slowFactor).toBeLessThanOrEqual(0.75);
    expect(e.allResDown).toBeCloseTo(0.25);
    expect(e.hp).toBeLessThan(hp0);
    g.towers = []; // 停止继续命中刷新计时
    e.frozenTimer = 999;
    for (let i = 0; i < 60 * 9; i++) g.step(1 / 60);
    expect(e.allResTimer).toBeLessThanOrEqual(0);
    expect(e.allResDown).toBe(0);
  });

  it('遣霰与爆弹：命中产生二次范围爆裂', () => {
    const frost = setup('ice', 'ling_36');
    const hp0 = frost.e.hp;
    let sawFrost = false;
    for (let i = 0; i < 40 && !sawFrost; i++) {
      frost.g.step(1 / 60);
      sawFrost = frost.g.effects.some((f) => f.kind === 'frost' && f.element === 'cryo');
    }
    expect(hp0 - frost.e.hp).toBeGreaterThan(0);
    expect(sawFrost).toBe(true);

    const blast = setup('bow', 'ling_49');
    let sawBlast = false;
    for (let i = 0; i < 40 && !sawBlast; i++) {
      blast.g.step(1 / 60);
      sawBlast = blast.g.effects.some((f) => f.kind === 'bomb');
    }
    expect(sawBlast).toBe(true);
  });

  it('尘住与风啸：风机关牵引并叠加风抗降低（≤3 层）', () => {
    const { g, e, t } = setup('wind', 'ling_42');
    g.debugGrantSign('ling_40');
    const before = e.progress;
    let sawDebuff = false;
    for (let i = 0; i < 20 && !sawDebuff; i++) {
      g.step(1 / 60);
      sawDebuff = e.anemoResStacks >= 1;
    }
    expect(before - e.progress).toBeGreaterThan(15); // 击退 18 + 牵引 6，扣除期间正常前进
    expect(sawDebuff).toBe(true);
    for (let i = 0; i < 3; i++) { t.cooldown = 0; g.step(1 / 60); }
    expect(e.anemoResStacks).toBeLessThanOrEqual(3);
  });

  it('蓄雷：雷使巡行命中后自身攻击加成叠层并到期清零', () => {
    const { g, t } = setup('thunder', 'ling_48');
    g.step(1 / 60);
    expect(t.chargeStacks).toBeGreaterThanOrEqual(1);
    expect(t.chargeTimer).toBeGreaterThan(0);
    for (let i = 0; i < 5; i++) { t.cooldown = 0; g.step(1 / 60); }
    expect(t.chargeStacks).toBeLessThanOrEqual(5);
    t.chargeTimer = 0.01;
    t.cooldown = 99;
    g.step(1 / 60);
    expect(t.chargeStacks).toBe(0);
  });

  it('水似侬愁与瞳瞳如火：命中生成内在浪潮 / 液态火区域场', () => {
    const tide = setup('water', 'ling_64');
    const h0 = tide.e.hp;
    tide.g.step(1 / 60);
    expect(tide.g.zones.some((z) => z.kind === 'innerTide' && z.followEnemyId === tide.e.id)).toBe(true);
    for (let i = 0; i < 60 * 2; i++) tide.g.step(1 / 60);
    expect(tide.e.hp).toBeLessThan(h0);

    const fire = setup('fire', 'ling_66');
    fire.g.step(1 / 60);
    for (let i = 0; i < 40 && fire.g.zones.length === 0; i++) fire.g.step(1 / 60);
    expect(fire.g.zones.some((z) => z.kind === 'liquidFire')).toBe(true);
  });

  it('歌扇萦风与滚雷机关：待机蓄力与追踪能量团', () => {
    const charge = setup('wind', 'ling_70');
    // 敌人冻结在射程外令风塔待机蓄力，再移回并开火
    charge.e.frozenTimer = 999;
    charge.e.x = 780;
    charge.e.y = 460;
    for (let i = 0; i < 60 * 6; i++) charge.g.step(1 / 60);
    expect(charge.t.idleChargeStacks).toBeGreaterThanOrEqual(1);
    charge.e.x = charge.t.x + 10;
    charge.e.y = charge.t.y;
    charge.t.rotation = 0; // 与敌人同向，进入扇形攻击区域
    charge.t.cooldown = 0;
    charge.g.step(1 / 60);
    expect(charge.t.idleChargeStacks).toBe(0);

    const orb = setup('bow', 'ling_74');
    orb.g.step(1 / 60);
    expect(orb.g.projectiles.some((p) => p.kind === 'orb' && p.targetId === orb.e.id)).toBe(true);
  });
});
