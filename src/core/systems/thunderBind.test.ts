import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { Registry } from '../registry';
import type { AggregateStats } from '../types';
import { FULL_RULES } from '../variant';
import { applyHardControl, applyThunderBind, tickControl } from './control';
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
});
