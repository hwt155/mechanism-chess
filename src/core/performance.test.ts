import { describe, expect, it } from 'vitest';
import { catalog } from '../data/catalog';
import { GameCore } from './game';
import { ModifierCompiler } from './modifiers/compiler';
import { signToModifiers } from './systems/signEffects';

function rng(seed = 7): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('无限叠加与性能压测', () => {
  it('同一签叠 60 层后受收益递减约束，且缓存命中不重复编译', () => {
    const compiler = new ModifierCompiler();
    const sign = catalog.signs.signs.find((s) => s.id === 'ling_1')!;
    const signs = Array.from({ length: 60 }, () => sign);
    const ctx = {
      towerIds: catalog.towers.towers.map((t) => t.id),
      guiCount: 0, yongCount: 0, signKinds: 1, currentPoints: 0,
      diminishAfter: 10, diminishFactor: 0.8,
    };
    compiler.setContext(signs, ctx);
    const first = compiler.stats;
    const rev = first.revision;
    const a = compiler.stats;
    expect(a).toBe(first);
    expect(a.revision).toBe(rev);
    // 未递减线性值应为 60，递减后严格更小
    expect(a.towers.water.atkLevel).toBeLessThan(60);
    expect(a.towers.water.atkLevel).toBeGreaterThan(10);
    // 修改上下文才会触发一次编译
    compiler.setContext(signs, { ...ctx, currentPoints: 1000 });
    expect(compiler.stats.revision).toBe(rev + 1);
    expect(signToModifiers(sign).length).toBeGreaterThan(0);
  });

  it('无限模式可连续推进多波且实体与核心状态稳定', () => {
    const game = new GameCore(catalog, rng());
    game.startStage(1, true);
    const map = game.registry.mapById.get(game.registry.stageByNo.get(game.stage)!.map)!;
    const pads = map.pads;
    const cell = catalog.maps.meta.grid!.cellPx;
    for (let i = 0; i < Math.min(14, pads.length); i++) {
      const [c, r] = pads[i];
      game.buildTower(['water', 'fire', 'thunder', 'ice'][i % 4], c * cell + cell / 2, r * cell + cell / 2);
    }
    let steps = 0;
    while (game.wave < 3 && steps < 60000) {
      if (game.phase === 'prep') game.startRound();
      else if (game.phase === 'sign' && !game.pickSign(0)) game.skipSignPhase();
      else game.step(1 / 60);
      steps++;
    }
    expect(game.wave).toBeGreaterThanOrEqual(3);
    expect(game.enemies.length).toBeLessThanOrEqual(catalog.progression['endlessMode预留'].softCaps.maxEntities.enemies);
    expect(game.towers.length).toBeLessThanOrEqual(catalog.progression['endlessMode预留'].softCaps.maxTowers);
    expect(Number.isFinite(game.points)).toBe(true);
  });

  it('高负载 200 敌人 + 14 机关模拟 600 步不抛异常且耗时可控', () => {
    const game = new GameCore(catalog, rng());
    game.startStage(1, true);
    const map = game.registry.mapById.get(game.registry.stageByNo.get(game.stage)!.map)!;
    const pads = map.pads;
    const cell = catalog.maps.meta.grid!.cellPx;
    for (let i = 0; i < 14; i++) {
      const [c, r] = pads[i];
      game.buildTower(['water', 'fire', 'thunder', 'ice'][i % 4], c * cell + cell / 2, r * cell + cell / 2);
    }
    game.startRound();
    for (let i = 0; i < 200; i++) {
      game.spawnEnemy({ enemyId: 'hillichurl', pathIndex: 0, hpMul: 1, talents: [] });
    }
    const t0 = performance.now();
    for (let i = 0; i < 600; i++) game.step(1 / 60);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(8000);
  });
});
