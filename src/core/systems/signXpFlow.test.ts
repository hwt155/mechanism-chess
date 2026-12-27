import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { GameCore, type SaveStore } from '../game';
import { SAVE_KEY } from '../progression';

function rng(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function memoryStore(): SaveStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

function killEnemy(game: GameCore, enemyId: string): void {
  game.spawnEnemy({ enemyId, pathIndex: 0, hpMul: 1, talents: [] });
  const e = game.enemies[game.enemies.length - 1];
  game.killEnemy(e);
  game.enemies = game.enemies.filter((x) => x !== e);
}

describe('灵签经验机制（R5）', () => {
  it('目录为 10 类敌人配置分档 signExp，BOSS 经验显著高于杂兵', () => {
    const byId = new Map(catalog.enemies.enemies.map((e) => [e.id, e.signExp ?? 0]));
    expect(byId.get('hillichurl')).toBe(10);
    expect(byId.get('archer')).toBe(10);
    expect(byId.get('shaman')).toBe(15);
    expect(byId.get('brute')).toBe(30);
    expect(byId.get('abyssMage')).toBe(30);
    expect(byId.get('ruinGuard')).toBe(50);
    expect(byId.get('ruinHunter')).toBe(50);
    expect(byId.get('bossCryo')).toBe(150);
    expect(byId.get('bossGeo')).toBe(150);
    expect(byId.get('bossElectro')).toBe(150);
  });

  it('击杀按敌人类型累计经验，阈值曲线 120/195/300 且溢出结转', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    game.startStage(1);
    expect(game.signXpThresholdFor(1)).toBe(120);
    expect(game.signXpThresholdFor(2)).toBe(195);
    expect(game.signXpThresholdFor(3)).toBe(300);
    expect(game.signXpThreshold).toBe(120);

    killEnemy(game, 'hillichurl');
    killEnemy(game, 'shaman');
    expect(game.signXp).toBe(25);
    killEnemy(game, 'bossCryo');
    // 25 + 150 = 175 ≥ 120，溢出 55 结转至下一条 195，并立即弹出经验选签
    expect(game.signXp).toBe(55);
    expect(game.signXpThreshold).toBe(195);
    expect(game.pendingSignPicks).toBe(0);
    expect(game.phase).toBe('sign');
    expect(game.signPickSource).toBe('xp');

    game.addSignXp(140);
    // 55 + 140 = 195，恰好触发第 2 次选签（选签弹窗期间累积待领）
    expect(game.signXp).toBe(0);
    expect(game.signXpThreshold).toBe(300);
    expect(game.pendingSignPicks).toBe(1);
    expect(game.skipSignPhase()).toBe(true);
    expect(game.phase).toBe('sign');
    expect(game.pendingSignPicks).toBe(0);
  });

  it('经验满即刻弹出选签，战斗中暂停逻辑帧，关闭后恢复战斗而非自动开下一波', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    game.startStage(1);
    game.startRound();
    game.debugAddSignXp(120);
    expect(game.phase).toBe('sign');
    expect(game.signPickSource).toBe('xp');
    expect(game.pendingSignPicks).toBe(0);
    expect(game.signXp).toBe(0);

    expect(game.skipSignPhase()).toBe(true);
    expect(game.phase).toBe('battle');
    expect(game.autoStartTimer).toBe(0);
    expect(game.signPickSource).toBeNull();
  });

  it('准备阶段经验选签保留原倒计时，波次固定选签来源为 wave', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    game.startStage(1);
    game.autoStartTimer = 3.5;
    game.debugAddSignXp(120);
    expect(game.phase).toBe('sign');
    expect(game.signPickSource).toBe('xp');
    expect(game.pickSign(0)).toBe(true);
    expect(game.phase).toBe('prep');
    expect(game.autoStartTimer).toBe(3.5);

    game.enterSignPhase();
    expect(game.signPickSource).toBe('wave');
    expect(game.skipSignPhase()).toBe(true);
    expect(game.phase).toBe('prep');
    expect(game.autoStartTimer).toBeGreaterThan(0);
  });

  it('一次经验跨多个阈值时，关闭当前弹窗自动接续下一轮经验选签', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    game.startStage(1);
    game.debugAddSignXp(360); // 120 + 195 = 315，溢出 45
    expect(game.phase).toBe('sign');
    expect(game.signPickSource).toBe('xp');
    expect(game.pendingSignPicks).toBe(1);
    expect(game.signXp).toBe(45);
    expect(game.signXpThreshold).toBe(300);

    expect(game.skipSignPhase()).toBe(true);
    expect(game.phase).toBe('sign');
    expect(game.signPickSource).toBe('xp');
    expect(game.pendingSignPicks).toBe(0);
    expect(game.skipSignPhase()).toBe(true);
    expect(game.phase).toBe('prep');
  });

  it('战斗帧内经验满不打断本帧波次结算，波次选签结束后接续经验选签', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    game.startStage(1);
    game.startRound();
    game.clearPendingSpawns();
    const origCombatStep = game.combat.step.bind(game.combat);
    // 模拟本帧最后一击（战斗步内）同时触发经验满与清波
    game.combat.step = (dt, ctx) => {
      origCombatStep(dt, ctx);
      game.addSignXp(120);
      game.enemies = [];
    };
    game.step(1 / 60);

    expect(game.stats.roundsCleared).toBe(1);
    expect(game.round).toBe(2);
    expect(game.phase).toBe('sign');
    expect(game.signPickSource).toBe('wave');
    expect(game.pendingSignPicks).toBe(1);

    expect(game.skipSignPhase()).toBe(true);
    expect(game.phase).toBe('sign');
    expect(game.signPickSource).toBe('xp');
    expect(game.pendingSignPicks).toBe(0);
    expect(game.skipSignPhase()).toBe(true);
    expect(game.phase).toBe('prep');
    expect(game.autoStartTimer).toBeGreaterThan(0);
  });

  it('灵签经验为局内资源，不写入存档且切关重置', () => {
    const store = memoryStore();
    const game = new GameCore(catalog, rng(), store);
    game.startStage(1);
    game.debugAddSignXp(360);
    expect(game.phase).toBe('sign');
    expect(game.pendingSignPicks).toBe(1);
    expect(game.signXp).toBe(45);
    game.save();
    const raw = JSON.parse(store.getItem(SAVE_KEY)!);
    expect(raw.signXp).toBeUndefined();
    expect(raw.pendingSignPicks).toBeUndefined();

    const reloaded = new GameCore(catalog, rng(), store);
    expect(reloaded.signXp).toBe(0);
    expect(reloaded.pendingSignPicks).toBe(0);
    game.unlockedStage = 2;
    game.startStage(2);
    expect(game.signXp).toBe(0);
    expect(game.signXpThreshold).toBe(120);
    expect(game.pendingSignPicks).toBe(0);
  });

  it('快照输出灵签经验与选签来源字段', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    game.startStage(1);
    game.debugAddSignXp(120);
    const snap = game.getSnapshot();
    expect(snap.signXp).toBe(0);
    expect(snap.signXpThreshold).toBe(195);
    expect(snap.pendingSignPicks).toBe(0);
    expect(snap.paidRerollCount).toBe(0);
    expect(snap.signPickSource).toBe('xp');
    expect(game.getSnapshot().phase).toBe('sign');
  });
});

describe('选签刷新规则（R5）', () => {
  it('每次弹窗 1 次免费刷新，之后按 25 / 50 / 75 奇术点递增', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    game.startStage(1);
    game.enterSignPhase();
    const step = catalog.progression.rerollStep;
    expect(game.freeRerolls).toBe(1);
    expect(game.rerollCost).toBe(step);
    expect(game.paidRerollCount).toBe(0);

    expect(game.rerollSigns()).toBe(true);
    expect(game.freeRerolls).toBe(0);
    expect(game.paidRerollCount).toBe(0);
    expect(game.points).toBe(3500);
    expect(game.rerollCost).toBe(step);

    game.points = 100;
    expect(game.rerollSigns()).toBe(true);
    expect(game.points).toBe(100 - step);
    expect(game.paidRerollCount).toBe(1);
    expect(game.rerollCost).toBe(step * 2);

    expect(game.rerollSigns()).toBe(true);
    expect(game.points).toBe(100 - step * 3);
    expect(game.paidRerollCount).toBe(2);
    expect(game.rerollCost).toBe(step * 3);

    expect(game.rerollSigns()).toBe(false);
    expect(game.paidRerollCount).toBe(2);
    expect(game.freeRerolls).toBe(0);

    // 下一次打开选签弹窗重新赠送 1 次免费刷新
    game.enterSignPhase();
    expect(game.freeRerolls).toBe(1);
    expect(game.paidRerollCount).toBe(0);
    expect(game.rerollCost).toBe(step);
    expect(game.rerollSigns()).toBe(true);
    expect(game.freeRerolls).toBe(0);
  });

  it('miao_8 折扣作用于付费刷新并四舍五入，miao_13 每 3 次刷新送免费签', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    game.startStage(1);
    game.debugGrantSign('miao_8');
    game.debugGrantSign('miao_13');
    game.enterSignPhase();
    const step = catalog.progression.rerollStep;
    expect(game.rerollCost).toBe(Math.round(step * 0.5));

    expect(game.rerollSigns()).toBe(true); // 免费，累计第 1 次
    const before = game.points;
    expect(game.rerollSigns()).toBe(true); // 付费 13，累计第 2 次
    expect(game.points).toBe(before - Math.round(step * 0.5));
    expect(game.rerollSigns()).toBe(true); // 付费 25，累计第 3 次 → 赠送免费签
    expect(game.freeSignPending).toBe(1);
    expect(game.pickSign(0)).toBe(true);
    expect(game.points).toBe(before - Math.round(step * 0.5) - Math.round(step)); // 免费签 0 费用
  });
});
