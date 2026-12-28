import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { GameCore, type SaveStore } from '../game';
import { ModifierCompiler } from '../modifiers/compiler';
import { Registry } from '../registry';
import type { SignEntry } from '../../data/schema';
import { SignSystem } from './signs';

function store(): SaveStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

function rng(): () => number {
  let seed = 20261228;
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
}

const GUI_ELEMENT: Record<string, string> = {
  水: 'water', 火: 'fire', 冰: 'ice', 风: 'wind', 雷: 'thunder',
};

/** 把主签/附带诡签解析到实际作用的机关 ID，涵盖分组签与融解诡签。 */
function resolvedTower(sign: SignEntry): string {
  const group = /（组(\d+)）/.exec(sign.name);
  if (group) return catalog.signs.meta.groupTowers?.[group[1]] ?? '';
  const guiEl = /融解·(水|火|冰|风|雷)/.exec(sign.name)?.[1];
  if (guiEl) return GUI_ELEMENT[guiEl];
  return sign.target ?? '';
}

describe('禁用元素与参数强制生效', () => {
  it('禁用风/雷时，分组签与融解诡签在内的对应灵妙签均不入候选池', () => {
    const registry = new Registry(catalog);
    const signs = new SignSystem(registry);
    const random = rng();
    const params = {
      level: 10,
      signCount: 4,
      bannedElements: ['anemo', 'electro'],
      qualityBonus: 0,
      guiAll: false,
      freePremium: false,
      ownedIds: new Set<string>(),
      rng: random,
    };
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      for (const c of signs.generateChoices(params)) {
        expect(['wind', 'thunder']).not.toContain(resolvedTower(c.sign));
        seen.add(c.sign.id);
        if (c.gui) {
          expect(['wind', 'thunder']).not.toContain(resolvedTower(c.gui));
          seen.add(c.gui.id);
        }
      }
    }
    // 对照：未禁用时确实能抽到风/雷签，确保过滤不是误杀全部候选
    const openSeen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      for (const c of signs.generateChoices({ ...params, bannedElements: [], rng: random })) {
        openSeen.add(resolvedTower(c.sign));
      }
    }
    expect(openSeen.has('wind') && openSeen.has('thunder')).toBe(true);
    // 分组签（组3=雷 / 组4=风）与融解诡签均曾出现在对照池中
    expect(seen.size).toBeGreaterThan(20);
  });

  it('机关数量达到 14 座上限后无法继续建造', () => {
    const g = new GameCore(catalog, rng(), store());
    g.setDebugUnlocked(true);
    g.startStage(1);
    g.debugAddPoints(100000);
    const pads = g.getPads();
    expect(pads.length).toBeGreaterThan(g.maxTowers);
    for (let i = 0; i < g.maxTowers; i++) {
      expect(g.buildTower('water', pads[i].x, pads[i].y)).not.toBeNull();
    }
    expect(g.towers.length).toBe(g.maxTowers);
    expect(g.buildTower('fire', pads[g.maxTowers].x, pads[g.maxTowers].y)).toBeNull();
    expect(g.canBuildAt(pads[g.maxTowers].x, pads[g.maxTowers].y)).toBe(false);
    expect(g.towers.length).toBe(g.maxTowers);
  });

  it('挑战经验按 progression.json 的 challenges 表读取，而非硬编码', () => {
    const g = new GameCore(catalog, rng(), store());
    g.startStage(1);
    g.result = 'win';
    g.stats.coreLoss = 0;
    g.stats.roundsCleared = 4;
    g.stats.pointsEarned = 20000;
    const expected = catalog.progression.challenges.reduce((sum, c) => {
      if (c.id === 'gui5' || c.id === 'yong5') return sum;
      return sum + c.exp;
    }, 0);
    expect(g.evaluateChallenges()).toBe(expected);

    const tweaked = {
      ...catalog,
      progression: {
        ...catalog.progression,
        challenges: catalog.progression.challenges.map((c) =>
          c.id === 'loss5' ? { ...c, exp: 99 } : c),
      },
    };
    const g2 = new GameCore(tweaked, rng(), store());
    g2.startStage(1);
    g2.result = 'win';
    g2.stats = { ...g.stats };
    expect(g2.evaluateChallenges() - g.evaluateChallenges()).toBe(39);
  });

  it('攻击等级软上限按 towerAtkLevel 配置折算超出部分', () => {
    const ctx = {
      towerIds: ['water'], guiCount: 0, yongCount: 0, signKinds: 1, currentPoints: 0,
      diminishAfter: 100, diminishFactor: 1,
      atkDiminishAfter: catalog.progression['endlessMode预留'].softCaps.towerAtkLevel.diminishAfter,
      atkDiminishFactor: catalog.progression['endlessMode预留'].softCaps.towerAtkLevel.diminishFactor,
      groupTowers: catalog.signs.meta.groupTowers,
    };
    const miao1 = catalog.signs.signs.find((s) => s.id === 'miao_1')!; // 全局攻击等级 +2
    const low = new ModifierCompiler();
    low.setContext([miao1, miao1, miao1, miao1, miao1], ctx); // 10 级 ≤ 20
    expect(low.stats.towers.water.atkLevel).toBe(10);

    const high = new ModifierCompiler();
    high.setContext(Array.from({ length: 30 }, () => miao1), ctx); // 60 级 → 20 + 40*0.85
    expect(high.stats.towers.water.atkLevel).toBeCloseTo(54, 6);
  });
});
