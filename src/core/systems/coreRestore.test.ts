import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { GameCore, type SaveStore } from '../game';
import { FULL_RULES } from '../variant';
import { createCombatContext } from './context';
import { updateEnemies } from './motion';
import { buildRuntimeEnemy } from './spawn';
import { signToModifiers } from './signEffects';

function memoryStore(): SaveStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

function rng(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function newGame(): GameCore {
  const g = new GameCore(catalog, rng(), memoryStore(), FULL_RULES);
  g.startStage(1);
  return g;
}

describe('阵枢恢复与萨满区域回血', () => {
  it('妙签·修缮机关编译为 coreRestore，选签即时恢复且不溢出上限', () => {
    const sign = catalog.signs.signs.find((s) => s.id === 'miao_3')!;
    const mods = signToModifiers(sign);
    expect(mods).toEqual([expect.objectContaining({ kind: 'core', stat: 'coreRestore', value: 5 })]);
    expect(mods.some((m) => m.stat === 'coreHpAdd')).toBe(false);

    const g = newGame();
    g.coreHp = 12;
    g.effects = [];
    g.phase = 'sign';
    g.signChoices = [{ sign, cost: sign.cost, banned: false }];
    expect(g.maxCoreHp).toBe(20);
    expect(g.pickSign(0)).toBe(true);
    expect(g.coreHp).toBe(17);
    expect(g.maxCoreHp).toBe(20);
    expect(g.compiler.stats.global.coreRestore).toBe(5);
    expect(g.effects.some((f) => f.kind === 'coreRestore' && f.element === 'recovery')).toBe(true);
    expect(g.effects.some((f) => f.kind === 'text' && f.label === '阵枢恢复 +5')).toBe(true);

    g.coreHp = g.maxCoreHp;
    g.effects = [];
    g.phase = 'sign';
    g.signChoices = [{ sign, cost: sign.cost, banned: false }];
    expect(g.pickSign(0)).toBe(true);
    expect(g.coreHp).toBe(g.maxCoreHp);
    expect(g.effects).toHaveLength(0);
  });

  it('叠签衰减后阵枢恢复取整显示且不随重编译重复结算', () => {
    const g = newGame();
    const sign = catalog.signs.signs.find((s) => s.id === 'miao_3')!;
    for (let i = 0; i < 12; i++) g.selectedSigns.push(sign);
    g.recompile();
    expect(g.compiler.stats.global.coreRestore).toBeCloseTo(50 + 4 + 3.2, 5);
    g.coreHp = 1;
    g.effects = [];
    g.restoreCoreHp(g.compiler.stats.global.coreRestore);
    expect(Number.isInteger(g.coreHp)).toBe(true);
    expect(g.effects.find((f) => f.kind === 'text')?.label).toMatch(/^阵枢恢复 \+\d+$/);
    const hp = g.coreHp;
    g.recompile();
    expect(g.coreHp).toBe(hp);

    // 衰减增量不足 0.5 时不产生「阵枢恢复 +0」空特效
    g.effects = [];
    expect(g.restoreCoreHp(0.3)).toBe(0);
    expect(g.effects).toHaveLength(0);
  });

  it('调试发签修缮机关同样结算即时阵枢恢复', () => {
    const g = newGame();
    g.coreHp = 10;
    g.effects = [];
    expect(g.debugGrantSign('miao_3')).not.toBeNull();
    expect(g.coreHp).toBe(15);
    expect(g.maxCoreHp).toBe(20);
    expect(g.effects.some((f) => f.kind === 'text' && f.label === '阵枢恢复 +5')).toBe(true);
  });

  it('萨满每 15s 为半径 120px 内敌军（含自身）恢复 20% 生命，不溢出且不复活', () => {
    const g = newGame();
    const paths = [
      [[5, 5], [6, 5]],   // 萨满 (220, 220)
      [[7, 5], [8, 5]],   // 近邻 (300, 220)，距离 80
      [[10, 5], [11, 5]], // 远敌 (420, 220)，距离 200
      [[5, 5], [6, 5]],   // 已死敌人
    ];
    const mk = (enemyId: string, pathIndex: number) => buildRuntimeEnemy(
      { enemyId, pathIndex, hpMul: 1, talents: [] },
      {
        catalog, registry: g.registry, stats: g.compiler.stats, paths,
        rng: g.rng, nextId: g.nextId, rules: FULL_RULES, wave: 1,
      },
    )!;
    const shaman = mk('shaman', 0);
    const near = mk('hillichurl', 1);
    const far = mk('hillichurl', 2);
    const dead = mk('hillichurl', 3);
    shaman.healTimer = 14.99;
    shaman.hp = 50;
    near.hp = 50;
    far.hp = 50;
    dead.hp = 0;
    dead.alive = false;
    g.enemies = [shaman, near, far, dead];

    const ctx = createCombatContext(g);
    ctx.paths = paths;
    updateEnemies(1 / 60, ctx);
    expect(shaman.healTimer).toBe(0);
    expect(shaman.hp).toBeCloseTo(50 + shaman.maxHp * 0.2);
    expect(near.hp).toBeCloseTo(50 + near.maxHp * 0.2);
    expect(far.hp).toBe(50);
    expect(dead.hp).toBe(0);
    expect(dead.alive).toBe(false);

    shaman.hp = shaman.maxHp - 1;
    near.hp = near.maxHp - 1;
    shaman.healTimer = 14.99;
    updateEnemies(1 / 60, ctx);
    expect(shaman.hp).toBe(shaman.maxHp);
    expect(near.hp).toBe(near.maxHp);
  });
});
