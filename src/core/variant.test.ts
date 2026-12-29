import { describe, expect, it } from 'vitest';
import { catalog } from '../data/catalog';
import { GameCore, type SaveStore } from './game';
import { DEFAULT_VARIANT_RULES, FULL_RULES, rulesForElements } from './variant';
import { SignSystem } from './systems/signs';
import { Registry } from './registry';

function store(): SaveStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

function rng(seed = 11): () => number {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function newGame(rules = DEFAULT_VARIANT_RULES): GameCore {
  const g = new GameCore(catalog, rng(), store(), rules);
  g.setDebugUnlocked(true);
  g.startStage(1);
  g.debugAddPoints(20000);
  g.startRound();
  g.clearPendingSpawns();
  return g;
}

describe('纯伤害玩法变体（开关式关闭）', () => {
  it('默认规则关闭反应、护盾、主动战技并过滤反应签', () => {
    expect(DEFAULT_VARIANT_RULES.enableReactions).toBe(false);
    expect(DEFAULT_VARIANT_RULES.enableElementShields).toBe(false);
    expect(DEFAULT_VARIANT_RULES.enableElementSkills).toBe(false);
    expect(DEFAULT_VARIANT_RULES.filterReactionSigns).toBe(true);
    expect(FULL_RULES).toEqual({
      enableReactions: true, enableElementShields: true,
      enableElementSkills: true, filterReactionSigns: false,
    });
  });

  it('4 枚反应签从抽签池过滤，目录与图鉴数据仍保留 102 签', () => {
    const registry = new Registry(catalog);
    const pure = new SignSystem(registry, DEFAULT_VARIANT_RULES);
    const full = new SignSystem(registry, FULL_RULES);
    const params = {
      level: 10, signCount: 10, bannedElements: [], qualityBonus: 0,
      guiAll: false, freePremium: false, ownedIds: new Set<string>(), rng: rng(),
    };
    const pureIds = new Set<string>();
    for (let i = 0; i < 200; i++) {
      for (const c of pure.generateChoices(params)) pureIds.add(c.sign.id);
    }
    expect(catalog.signs.signs.length).toBe(102);
    expect([...pureIds].some((id) => catalog.signs.signs.find((s) => s.id === id)?.target === 'reaction')).toBe(false);
    expect(pureIds.size).toBeGreaterThan(20);
    const reactionSigns = catalog.signs.signs.filter((s) => s.target === 'reaction');
    expect(reactionSigns.length).toBe(4);
    expect(full.generateChoices({ ...params, rng: rng(3) }).length).toBeGreaterThan(0);
  });

  it('带盾敌人刷出无护盾，元素命中不触发反应与附着但保留机关专属特效', () => {
    const g = newGame();
    g.spawnEnemy({ enemyId: 'bossGeo', pathIndex: 0, hpMul: 1, talents: [] });
    const e = g.enemies[0];
    expect(e.shield).toBeNull();
    e.hp = e.maxHp = 1e9;
    const pad = g.getPads().reduce((best, p) =>
      Math.hypot(p.x - e.x, p.y - e.y) < Math.hypot(best.x - e.x, best.y - e.y) ? p : best);
    const t = g.buildTower('fire', pad.x, pad.y)!;
    t.cooldown = 0;
    const kinds = new Set<string>();
    for (let i = 0; i < 120; i++) {
      e.x = t.x + 20; e.y = t.y; // 保持在火塔射程内
      g.step(1 / 60);
      for (const f of g.effects) kinds.add(f.kind);
    }
    expect(e.auras.size).toBe(0);
    expect(kinds.has('reaction')).toBe(false);
    expect(kinds.has('flame')).toBe(true);
  });

  it('主动元素战技不可用', () => {
    const g = newGame();
    g.debugSpawn('hillichurl', 1);
    const e = g.enemies[0];
    g.selectSkill('hydro');
    expect(g.activeSkill).toBeNull();
    expect(g.castSkill(e.x, e.y)).toBe(false);
    expect(g.effects.some((f) => f.kind === 'skill')).toBe(false);
    expect(e.auras.size).toBe(0);
  });

  it('切到完整玩法开关后反应、护盾与主动战技骨架仍可用', () => {
    const g = newGame(FULL_RULES);
    g.spawnEnemy({ enemyId: 'bossGeo', pathIndex: 0, hpMul: 1, talents: [] });
    expect(g.enemies[0].shield?.element).toBe('geo');
    g.debugSpawn('hillichurl', 1);
    const e = g.enemies[0];
    g.selectSkill('pyro');
    expect(g.castSkill(e.x, e.y)).toBe(true);
    expect(e.auras.has('pyro')).toBe(true);
  });

  it('运行时切换元素总开关即时作用于战斗、刷怪、抽签与技能，并清理残留元素状态', () => {
    const g = newGame();
    const rulesRef = g.rules;
    g.setRules(rulesForElements(true));
    expect(g.rules).toBe(rulesRef);
    // 共享引用使反应与刷怪子系统无需重建即可读到新规则
    g.debugSpawn('hillichurl', 1);
    const e = g.enemies[0];
    g.spawnEnemy({ enemyId: 'bossGeo', pathIndex: 0, hpMul: 1, talents: [] });
    expect(g.enemies[1].shield?.element).toBe('geo');
    g.reaction.resolve(e, 'pyro', g.compiler.stats, 100);
    expect(e.auras.has('pyro')).toBe(true);
    e.auras.clear();
    g.selectSkill('pyro');
    expect(g.activeSkill).toBe('pyro');
    expect(g.castSkill(e.x, e.y)).toBe(true);
    expect(e.auras.has('pyro')).toBe(true);
    e.frozenTimer = 3;
    e.bindTimer = 3;
    e.slowFactor = 0.5;
    e.slowTimer = 5;
    e.control.immuneTimer = 2;
    e.control.ccStreak = 2;
    e.control.slowSources.set('collect', { slow: 0.5, timer: 5 });
    e.dotTimer = 4;
    e.dotDps = 100;

    g.setRules(rulesForElements(false));
    expect(g.activeSkill).toBeNull();
    expect(g.enemies[1].shield).toBeNull();
    expect(e.auras.size).toBe(0);
    expect(e.frozenTimer).toBe(0);
    expect(e.bindTimer).toBe(0);
    expect(e.slowFactor).toBe(1);
    expect(e.slowTimer).toBe(0);
    expect(e.control.immuneTimer).toBe(0);
    expect(e.control.ccStreak).toBe(0);
    expect(e.control.slowSources.size).toBe(0);
    expect(e.dotTimer).toBe(0);
    expect(g.effects.some((f) => f.kind === 'reaction')).toBe(false);
    g.selectSkill('hydro');
    expect(g.activeSkill).toBeNull();

    // 反应签重新过滤出池，规则常量不被运行时修改污染
    const params = {
      level: 10, signCount: 10, bannedElements: [], qualityBonus: 0,
      guiAll: false, freePremium: false, ownedIds: new Set<string>(), rng: rng(5),
    };
    for (let i = 0; i < 40; i++) {
      for (const c of g.signs.generateChoices(params)) {
        expect(c.sign.target === 'reaction').toBe(false);
      }
    }
    expect(FULL_RULES.enableReactions).toBe(true);
    expect(DEFAULT_VARIANT_RULES.enableReactions).toBe(false);
  });

  it('SignFlow 抽签随元素总开关即时纳入/过滤反应签', () => {
    const g = newGame();
    g.level = 10;
    const reactionIds = new Set(catalog.signs.signs
      .filter((s) => s.target === 'reaction').map((s) => s.id));
    const draw = () => {
      const seen = new Set<string>();
      for (let i = 0; i < 300; i++) {
        g.enterSignPhase();
        for (const c of g.signChoices) seen.add(c.sign.id);
      }
      return seen;
    };
    expect([...draw()].filter((id) => reactionIds.has(id))).toEqual([]);
    g.setRules(rulesForElements(true));
    expect([...draw()].filter((id) => reactionIds.has(id)).length).toBeGreaterThan(0);
    g.setRules(rulesForElements(false));
    expect([...draw()].filter((id) => reactionIds.has(id))).toEqual([]);
  });
});
