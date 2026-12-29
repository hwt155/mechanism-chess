import { describe, expect, it } from 'vitest';
import { signXpAppearance } from './constants';

const parseRgb = (s: string): number[] => s.match(/\d+/g)!.map(Number);
const parseAlpha = (s: string): number => Number(s.match(/,\s*([\d.]+)\)$/)![1]);

describe('灵签经验条充能配色与光环', () => {
  it('经验越高填充越偏黄、光环越强，且比例边界被夹紧', () => {
    const low = signXpAppearance(0);
    const mid = signXpAppearance(0.5);
    const high = signXpAppearance(1);
    expect(signXpAppearance(-1)).toEqual(low);
    expect(signXpAppearance(2)).toEqual(high);

    const [lr, lg, lb] = parseRgb(low.fillTop);
    const [hr, hg, hb] = parseRgb(high.fillTop);
    expect(hr).toBeGreaterThan(lr);
    expect(hg).toBeGreaterThan(lg);
    expect(hb).toBeLessThan(lb);
    expect(hg - hb).toBeGreaterThan(lg - lb);

    expect(parseAlpha(high.halo)).toBeGreaterThan(parseAlpha(mid.halo));
    expect(parseAlpha(mid.halo)).toBeGreaterThan(parseAlpha(low.halo));
    expect(high.glowSize).toBeGreaterThan(mid.glowSize);
    expect(mid.glowSize).toBeGreaterThan(low.glowSize);
    expect([low.tier, signXpAppearance(0.4).tier, signXpAppearance(0.7).tier, high.tier])
      .toEqual([0, 1, 2, 3]);
  });
});
