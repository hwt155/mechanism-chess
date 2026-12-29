import { describe, expect, it } from 'vitest';
import { catalog, validateCatalog } from './catalog';
import { computeTowerAttack } from '../core/systems/combat';

describe('catalog 数据完整性', () => {
  it('通过全量校验且无断链引用', () => {
    const result = validateCatalog(catalog);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('灵妙签四类合计 102 枚', () => {
    const counts = catalog.signs.signs.reduce<Record<string, number>>((acc, s) => {
      acc[s.type] = (acc[s.type] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts).toEqual({ yong: 3, miao: 17, gui: 8, ling: 74 });
  });

  it('棋局引用的地图与 BOSS 均存在', () => {
    const mapIds = new Set(catalog.maps.maps.map((m) => m.id));
    const enemyIds = new Set(catalog.enemies.enemies.map((e) => e.id));
    for (const stage of catalog.maps.stages) {
      expect(mapIds.has(stage.map)).toBe(true);
      expect(enemyIds.has(stage.boss)).toBe(true);
    }
  });

  it('零加成常规机关单发伤害在 15~50，诡雷爆发倍率为 15，前期基础敌人血量在 100~200', () => {
    const stats = {
      revision: 0,
      global: { atkLevel: 0, masteryLevel: 0, attackSpeedMul: 1, rangeAdd: 0, atkMul: 1 },
      towers: {},
    } as Parameters<typeof computeTowerAttack>[1];
    const baseAttack = (catalog.towers.meta.baseAttack ?? 10000) * (catalog.towers.meta.combatDamageScale ?? 1);
    for (const def of catalog.towers.towers.filter((t) => t.damageRatio && t.category !== 'burst')) {
      const atk = computeTowerAttack(def, stats, baseAttack);
      expect(atk).toBeGreaterThanOrEqual(15);
      expect(atk).toBeLessThanOrEqual(50);
    }
    const mine = catalog.towers.towers.find((t) => t.id === 'mine')!;
    expect(mine.damageRatio).toBe(15);
    expect(computeTowerAttack(mine, stats, baseAttack)).toBe(450);
    const basic = ['hillichurl', 'archer', 'shaman']
      .map((id) => catalog.enemies.enemies.find((e) => e.id === id)!.hp);
    for (const hp of basic) {
      expect(hp).toBeGreaterThanOrEqual(100);
      expect(hp).toBeLessThanOrEqual(200);
    }
  });
});
