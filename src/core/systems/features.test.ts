import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { AUTO_START_DELAY, GameCore, type SaveStore } from '../game';
import { FULL_RULES } from '../variant';
import { ModifierCompiler } from '../modifiers/compiler';
import { formatBannedElements, resolveSignTarget } from './labels';
import { expandBanned } from './signs';

function store(): SaveStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

describe('安置点吸附与跳过选签', () => {
  it('建造坐标精确吸附到基座中心', () => {
    const g = new GameCore(catalog, Math.random, store());
    g.startStage(1);
    const pad = g.getPads()[0];
    const tower = g.buildTower('water', pad.x + 12, pad.y - 9);
    expect(tower).not.toBeNull();
    expect(tower!.x).toBe(pad.x);
    expect(tower!.y).toBe(pad.y);
    expect(g.buildTower('fire', pad.x + 35, pad.y + 35)).toBeNull();
  });

  it('不选择灵妙签也能跳过并进入准备阶段', () => {
    const g = new GameCore(catalog, Math.random, store());
    g.startStage(1);
    g.enterSignPhase();
    expect(g.phase).toBe('sign');
    expect(g.skipSignPhase()).toBe(true);
    expect(g.phase).toBe('prep');
    expect(g.signChoices.length).toBe(0);
    expect(g.skipSignPhase()).toBe(false);
  });
});

describe('灵签作用对象与禁用元素显示', () => {
  it('分组灵签明确映射到具体机关，禁用元素显示中文', () => {
    const group1 = catalog.signs.signs.find((s) => s.id === 'ling_1')!;
    const info = resolveSignTarget(group1, catalog);
    expect(info.kind).toBe('group');
    expect(info.label).toContain('镜水自波');
    expect(info.towerIds).toEqual(['water']);

    expect(formatBannedElements(['hydro', 'electro'])).toBe('水、雷（对应元素灵妙签本局不会出现）');
    expect(expandBanned(['hydro'])).toEqual(new Set(['hydro', 'water']));
  });

  it('质变签编译后产生 behaviors 且可被战斗系统读取', () => {
    const sign = catalog.signs.signs.find((s) => s.id === 'ling_63')!;
    const compiler = new ModifierCompiler();
    compiler.setContext([sign], {
      towerIds: catalog.towers.towers.map((t) => t.id),
      guiCount: 0, yongCount: 0, signKinds: 1, currentPoints: 0,
      diminishAfter: 10, diminishFactor: 0.8,
      groupTowers: catalog.signs.meta.groupTowers,
    });
    expect(compiler.stats.towers.water.behaviors?.has('waterBurst')).toBe(true);
  });
});

describe('调试接口', () => {
  it('可解锁全部机关与关卡、直接选签并加点', () => {
    const g = new GameCore(catalog, Math.random, store());
    g.setDebugUnlocked(true);
    g.startStage(10);
    expect(g.phase).toBe('prep');
    g.debugSetLevel(10);
    const tower = g.buildTower('amplify', g.getPads()[0].x, g.getPads()[0].y);
    expect(tower).not.toBeNull();
    const before = g.points;
    g.debugAddPoints(5000);
    expect(g.points).toBe(before + 5000);
    const sign = g.debugGrantSign('ling_65');
    expect(sign?.name).toContain('飞火乱星');
    expect(g.compiler.stats.towers.fire.behaviors?.has('fireRain')).toBe(true);
    expect(g.unlockedStage).toBe(1); // 调试不写存档进度
  });
});

describe('反应特效与界面返回（完整玩法开关开启）', () => {
  it('技能附着与元素反应产生对应战斗特效', () => {
    const g = new GameCore(catalog, Math.random, store(), FULL_RULES);
    g.startStage(1);
    g.debugSpawn('hillichurl', 1);
    const e = g.enemies[0];
    g.selectSkill('hydro');
    expect(g.castSkill(e.x, e.y)).toBe(true);
    expect(g.effects.some((f) => f.kind === 'skill' && f.element === 'hydro')).toBe(true);

    g.skillCooldowns.pyro = 0;
    g.selectSkill('pyro');
    g.castSkill(e.x, e.y);
    expect(g.effects.some((f) => f.kind === 'reaction' && f.label === '蒸发')).toBe(true);
  });

  it('返回菜单清空对局实体并保留成长进度', () => {
    const g = new GameCore(catalog, Math.random, store());
    g.startStage(1);
    g.debugSpawn('hillichurl', 2);
    g.debugSetLevel(5);
    g.returnToMenu();
    expect(g.phase).toBe('menu');
    expect(g.enemies.length).toBe(0);
    expect(g.towers.length).toBe(0);
    expect(g.level).toBe(5);
  });

  it('技能法阵半径与预览半径共用 skillRadius', () => {
    const g = new GameCore(catalog, Math.random, store(), FULL_RULES);
    g.startStage(1);
    g.debugSpawn('hillichurl', 1);
    g.selectSkill('hydro');
    g.castSkill(g.enemies[0].x, g.enemies[0].y);
    const fx = g.effects.find((f) => f.kind === 'skill');
    expect(fx?.radius).toBe(g.skillRadius());
  });

  it('选签或跳过后倒计时自动开启下一波', () => {
    const g = new GameCore(catalog, Math.random, store());
    g.startStage(1);
    g.enterSignPhase();
    expect(g.skipSignPhase()).toBe(true);
    expect(g.autoStartTimer).toBe(AUTO_START_DELAY);
    // 逻辑步进（含倍速多步）不会改变真实倒计时
    for (let i = 0; i < 60; i++) g.step(1 / 60);
    expect(g.phase).toBe('prep');
    expect(g.autoStartTimer).toBe(AUTO_START_DELAY);
    g.tickAutoStart(1);
    expect(g.autoStartTimer).toBeCloseTo(AUTO_START_DELAY - 1, 5);
    g.tickAutoStart(AUTO_START_DELAY);
    expect(g.phase).toBe('battle');
    expect(g.autoStartTimer).toBe(0);
  });

  it('自动开波时间可配置，限制在 3~30 秒且选签后按新时长倒计时', () => {
    const g = new GameCore(catalog, Math.random, store());
    g.startStage(1);
    g.setAutoStartDelay(1);
    expect(g.autoStartDelay).toBe(3);
    g.setAutoStartDelay(60);
    expect(g.autoStartDelay).toBe(30);
    g.setAutoStartDelay(12);
    expect(g.autoStartDelay).toBe(12);
    g.enterSignPhase();
    expect(g.skipSignPhase()).toBe(true);
    expect(g.autoStartTimer).toBe(12);
  });

  it('波次结束清空残留特效与飘字，非战斗帧不再滞留', () => {
    const g = new GameCore(catalog, Math.random, store(), FULL_RULES);
    g.startStage(1);
    g.debugSpawn('hillichurl', 1);
    g.selectSkill('hydro');
    g.castSkill(g.enemies[0].x, g.enemies[0].y);
    expect(g.effects.length).toBeGreaterThan(0);
    g.startRound();
    g.debugClearWave();
    g.step(1 / 60);
    expect(g.phase).toBe('sign');
    expect(g.effects.length).toBe(0);
  });
});
