import { describe, expect, it } from 'vitest';
import { catalog } from '../data/catalog';
import { GameCore, type SaveStore } from './game';
import { FULL_RULES } from './variant';
import { signToModifiers } from './systems/signEffects';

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

describe('GameCore 核心循环', () => {
  it('启动棋阵后进入准备阶段并正确初始化经济与完整值', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    game.startStage(1);
    expect(game.phase).toBe('prep');
    expect(game.coreHp).toBe(20);
    expect(game.points).toBe(3500);
    expect(game.bannedElements).toEqual([]);
  });

  it('建造、旋转、改建与拆除（返还 80%）', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    game.startStage(1);
    const [cx, cy] = catalog.maps.maps[0].pads[0];
    const cell = catalog.maps.meta.grid!.cellPx;
    const x = cx * cell + cell / 2;
    const y = cy * cell + cell / 2;
    const tower = game.buildTower('water', x, y);
    expect(tower).not.toBeNull();
    expect(game.points).toBe(3500 - 500);
    expect(game.buildTower('fire', x, y)).toBeNull();
    expect(game.rotateTower(tower!.id)).toBe(false);
    game.level = 2;
    expect(game.replaceTower(tower!.id, 'wind')).toBe(true);
    expect(game.rotateTower(tower!.id)).toBe(true);
    expect(tower!.defId).toBe('wind');
    const before = game.points;
    expect(game.removeTower(tower!.id)).toBe(true);
    expect(game.points).toBe(before + 400);
  });

  it('打完一轮后进入抽签阶段，选签后更新编译缓存', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    game.startStage(1);
    game.startRound();
    let guard = 0;
    while (game.phase === 'battle' && guard++ < 20000) game.step(1 / 60);
    expect(game.phase).toBe('sign');
    expect(game.signChoices.length).toBeGreaterThan(0);
    const rev = game.compiler.stats.revision;
    expect(game.pickSign(0)).toBe(true);
    expect(game.compiler.stats.revision).toBeGreaterThan(rev);
    expect(game.phase).toBe('prep');
    expect(game.selectedSigns.length).toBeGreaterThanOrEqual(1);
  });

  it('玩家主动元素技能可对敌人附着元素并触发反应（完整玩法开关开启）', () => {
    const game = new GameCore(catalog, rng(), memoryStore(), FULL_RULES);
    game.startStage(1);
    game.startRound();
    for (let i = 0; i < 120; i++) game.step(1 / 60);
    expect(game.enemies.length).toBeGreaterThan(0);
    const e = game.enemies[0];
    game.selectSkill('hydro');
    expect(game.castSkill(e.x, e.y)).toBe(true);
    expect(e.auras.has('hydro')).toBe(true);
    game.skillCooldowns.pyro = 0;
    game.selectSkill('pyro');
    expect(game.castSkill(e.x, e.y)).toBe(true);
    expect(e.auras.has('hydro')).toBe(false);
  });

  it('存档读写弈棋术等级与解锁关卡', () => {
    const store = memoryStore();
    const game = new GameCore(catalog, rng(), store);
    game.addExp(1000);
    expect(game.level).toBe(2);
    const reloaded = new GameCore(catalog, rng(), store);
    expect(reloaded.level).toBe(2);
  });
});

describe('无限模式最高波次统计', () => {
  it('失败结算时记录到达波次并写入存档', () => {
    const store = memoryStore();
    const game = new GameCore(catalog, rng(), store);
    game.startStage(1, true);
    game.wave = 7;
    game.startRound();
    game.coreHp = 0;
    game.step(1 / 60);
    expect(game.phase).toBe('result');
    expect(game.result).toBe('lose');
    expect(game.endlessBest).toBe(7);
    const reloaded = new GameCore(catalog, rng(), store);
    expect(reloaded.endlessBest).toBe(7);
  });

  it('中途退出与重新开始均记录最高波次且只增不减', () => {
    const store = memoryStore();
    const game = new GameCore(catalog, rng(), store);
    game.startStage(1, true);
    game.wave = 5;
    game.returnToMenu();
    expect(game.endlessBest).toBe(5);
    game.startStage(1, true);
    game.wave = 3;
    game.startStage(1, true);
    expect(game.endlessBest).toBe(5);
    game.wave = 9;
    game.startStage(1, true);
    expect(game.endlessBest).toBe(9);
    expect(new GameCore(catalog, rng(), store).endlessBest).toBe(9);
  });

  it('剧情模式失败不改动无限模式最高波次', () => {
    const store = memoryStore();
    const game = new GameCore(catalog, rng(), store);
    game.endlessBest = 12;
    game.save();
    game.startStage(1);
    game.wave = 4;
    game.startRound();
    game.coreHp = 0;
    game.step(1 / 60);
    expect(game.phase).toBe('result');
    expect(game.endlessBest).toBe(12);
  });
});

describe('无限模式随机换图', () => {
  it('进入与重新开始都会换图，剧情模式仍固定按指定棋阵', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    const mapOf = () => game.registry.stageByNo.get(game.stage)!.map;
    game.startStage(1, true);
    const seen = new Set<string>([mapOf()]);
    for (let i = 0; i < 12; i++) {
      const prev = mapOf();
      game.startStage(game.stage, true);
      expect(mapOf()).not.toBe(prev);
      seen.add(mapOf());
    }
    expect(seen.size).toBeGreaterThan(1);
    game.unlockedStage = 3;
    game.startStage(3);
    expect(game.stage).toBe(3);
    expect(mapOf()).toBe('chunjihui');
  });
});

describe('剧情首领漏怪伤害', () => {
  it('按 enemies.json 的 leakDamage 扣完整值', () => {
    const game = new GameCore(catalog, rng(), memoryStore());
    game.startStage(2);
    const bossId = catalog.maps.stages.find((s) => s.stage === 2)!.boss;
    expect(catalog.enemies.enemies.find((e) => e.id === bossId)?.leakDamage).toBe(2);
    game.spawnEnemy({ enemyId: bossId, pathIndex: 0, hpMul: 1, talents: [], controlTier: 'major' });
    const boss = game.enemies[0];
    expect(boss.coreDamageAdd).toBe(2);
    const before = game.coreHp;
    game.onLeak(boss);
    expect(before - game.coreHp).toBe(3);

    game.spawnEnemy({ enemyId: 'miniBrute', pathIndex: 0, hpMul: 1, talents: [] });
    const mini = game.enemies[1];
    expect(mini.coreDamageAdd).toBe(1);
    const afterBoss = game.coreHp;
    game.onLeak(mini);
    expect(afterBoss - game.coreHp).toBe(2);
  });
});

describe('102 枚灵妙签声明式映射', () => {
  it('每枚签都映射到至少一条 Modifier', () => {
    for (const sign of catalog.signs.signs) {
      const mods = signToModifiers(sign);
      expect(mods.length, `${sign.id} ${sign.name}`).toBeGreaterThan(0);
      for (const mod of mods) expect(mod.signId).toBe(sign.id);
    }
  });
});
