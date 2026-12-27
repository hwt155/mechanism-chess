import { describe, expect, it } from 'vitest';
import { catalog, validateCatalog } from './catalog';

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
});
