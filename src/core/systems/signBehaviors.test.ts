import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { signToModifiers } from './signEffects';

describe('102 枚灵妙签 Modifier 覆盖', () => {
  it('除无效果诡签 gui_8 外不出现 describedEffect 兜底，且每签有可计算效果', () => {
    const fallback: string[] = [];
    const empty: string[] = [];
    for (const sign of catalog.signs.signs) {
      const mods = signToModifiers(sign, catalog.signs.meta.groupTowers);
      if (mods.some((m) => m.stat === 'describedEffect')) fallback.push(sign.id);
      if (sign.id !== 'gui_8' && mods.length === 0) empty.push(sign.id);
    }
    expect(fallback, `仍走兜底的签：${fallback.join(', ')}`).toEqual([]);
    expect(empty).toEqual([]);
  });

  it('6 枚分组攻击速度签正确解析为 attackSpeedMul +0.20', () => {
    for (const id of ['ling_3', 'ling_6', 'ling_10', 'ling_14', 'ling_17', 'ling_20']) {
      const sign = catalog.signs.signs.find((s) => s.id === id)!;
      const mods = signToModifiers(sign, catalog.signs.meta.groupTowers);
      expect(mods.some((m) => m.stat === 'attackSpeedMul' && m.value === 0.20), id).toBe(true);
    }
  });

  it('R1 八枚描述型灵签各自映射到独立行为 Modifier', () => {
    const expected: Record<string, string> = {
      ling_32: 'fireVsGeo', ling_36: 'frostBurst', ling_37: 'chillSlow', ling_39: 'allResDown',
      ling_40: 'pullWind', ling_42: 'anemoResDown', ling_48: 'thunderCharge', ling_49: 'arrowBlast',
    };
    for (const [id, behavior] of Object.entries(expected)) {
      const sign = catalog.signs.signs.find((s) => s.id === id)!;
      const mods = signToModifiers(sign, catalog.signs.meta.groupTowers);
      expect(mods.some((m) => m.kind === 'behavior' && m.data?.behavior === behavior), id).toBe(true);
    }
  });
});
