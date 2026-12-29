import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { Registry } from '../registry';
import type { AggregateStats } from '../types';
import { FULL_RULES } from '../variant';
import { applyHardControl, applyThunderBind, tickControl } from './control';
import { GameCore } from '../game';
import { buildRuntimeEnemy } from './spawn';
import { signToModifiers } from './signEffects';

const cfg = catalog.progression['endlessMode预留'].controlResist;
const stats = { global: { enemyHpMul: 1, enemyDefAdd: 0 } } as AggregateStats;

function makeEnemy(tier: 'mini' | 'major' | null = null) {
  return buildRuntimeEnemy(
    { enemyId: 'hillichurl', pathIndex: 0, hpMul: 1, talents: [], controlTier: tier ?? undefined },
    {
      catalog, registry: new Registry(catalog), stats,
      paths: [[[0, 5], [19, 5]]], rng: () => 0.5, nextId: () => 1,
      rules: FULL_RULES, wave: 40,
    },
  )!;
}

describe('灵签·嗔雷蛰霆禁锢', () => {
  it('嗔雷与兴波编译为专属行为，不再误编译为全局 bindOnHit', () => {
    const chenlei = catalog.signs.signs.find((s) => s.id === 'ling_45')!;
    const mods = signToModifiers(chenlei);
    expect(mods).toEqual([expect.objectContaining({
      kind: 'behavior', scope: 'tower', target: 'thunder',
      data: expect.objectContaining({ behavior: 'thunderBind' }),
    })]);

    const xingbo = catalog.signs.signs.find((s) => s.id === 'ling_27')!;
    expect(signToModifiers(xingbo).some((m) => m.stat === 'bindOnHit')).toBe(false);
    expect(catalog.signs.signs.filter((s) => signToModifiers(s).some((m) => m.stat === 'bindOnHit'))).toEqual([]);
  });

  it('雷使巡行命中叠蛰霆，满 8 层禁锢 0.5s 并清层', () => {
    const e = makeEnemy();
    for (let i = 0; i < 7; i++) {
      expect(applyThunderBind(e, 1, cfg)).toBe(false);
      expect(e.bindTimer).toBe(0);
    }
    expect(e.control.electroStacks).toBe(7);
    expect(applyThunderBind(e, 1, cfg)).toBe(true);
    expect(e.bindTimer).toBe(0.5);
    expect(e.control.electroStacks).toBe(0);
    expect(e.control.electroStackTimer).toBe(0);
  });

  it('重复选签降低所需层数，最低 2 层', () => {
    const e = makeEnemy();
    for (let i = 0; i < 6; i++) expect(applyThunderBind(e, 2, cfg)).toBe(false);
    expect(e.control.electroStacks).toBe(6);
    expect(applyThunderBind(e, 2, cfg)).toBe(true); // 第 7 层触发（8 - 1）
    expect(e.bindTimer).toBe(0.5);

    const stacked = makeEnemy();
    for (let i = 0; i < 20; i++) applyThunderBind(stacked, 10, cfg);
    expect(stacked.control.electroStacks).toBeLessThanOrEqual(2);
  });

  it('10s 无雷使巡行命中后蛰霆层数清零', () => {
    const e = makeEnemy();
    for (let i = 0; i < 3; i++) applyThunderBind(e, 1, cfg);
    expect(e.control.electroStacks).toBe(3);
    for (let i = 0; i < Math.round(10 * 60); i++) tickControl(e, 1 / 60, cfg);
    expect(e.control.electroStacks).toBe(0);
  });

  it('首领免控窗内满层也不续杯，仍消耗蛰霆层数', () => {
    const e = makeEnemy('major');
    const freezeDur = applyHardControl(e, 'freeze', 2, cfg);
    for (let i = 0; i < Math.round(freezeDur * 60); i++) tickControl(e, 1 / 60, cfg);
    expect(e.control.immuneTimer).toBeGreaterThan(0);
    for (let i = 0; i < 8; i++) expect(applyThunderBind(e, 1, cfg)).toBe(false);
    expect(e.bindTimer).toBe(0);
    expect(e.control.electroStacks).toBe(0);
  });

  it('无雷使巡行机关时，仅选嗔雷签不会让敌人产生禁锢或蛰霆层数', () => {
    const g = new GameCore(catalog, () => 0.5, undefined, FULL_RULES);
    g.startStage(1);
    g.points = 999999;
    g.debugUnlocked = true;
    g.debugGrantSign('ling_45');
    g.spawnEnemy({ enemyId: 'hillichurl', pathIndex: 0, hpMul: 100, talents: [] });
    const e = g.enemies[0];
    g.buildTower('water', g.pads[0].x, g.pads[0].y);
    g.buildTower('ice', g.pads[1].x, g.pads[1].y);
    g.startRound();
    for (let i = 0; i < 60 * 15; i++) {
      e.hp = e.maxHp;
      g.step(1 / 60);
    }
    expect(e.bindTimer).toBe(0);
    expect(e.control.electroStacks).toBe(0);
  });

  it('普通敌人硬控后 0.3s 免控窗阻止冻结与禁锢零间隔续杯', () => {
    const e = makeEnemy();
    expect(applyHardControl(e, 'bind', 1.5, cfg)).toBe(1.5);
    expect(applyHardControl(e, 'freeze', 2, cfg)).toBe(0);
    for (let i = 0; i < Math.round(1.5 * 60); i++) tickControl(e, 1 / 60, cfg);
    expect(e.bindTimer).toBe(0);
    expect(e.control.immuneTimer).toBeCloseTo(cfg.normalImmuneSec);
    expect(applyHardControl(e, 'bind', 1.5, cfg)).toBe(0);
    expect(applyHardControl(e, 'freeze', 2, cfg)).toBe(0);
    for (let i = 0; i < Math.round(cfg.normalImmuneSec * 60) + 2; i++) tickControl(e, 1 / 60, cfg);
    expect(applyHardControl(e, 'freeze', 2, cfg)).toBe(2);
  });
});
