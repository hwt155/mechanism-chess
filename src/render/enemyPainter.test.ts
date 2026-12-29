import { describe, expect, it } from 'vitest';
import { Container, Graphics } from 'pixi.js';
import { defaultControlState, type RuntimeEnemy } from '../core/types';
import type { Catalog } from '../data/schema';
import { catalog } from '../data/catalog';
import {
  drawEnemy, enemyFlipX, enemyPose, enemyVisualRadius, ENEMY_SIZE_SCALE,
} from './enemyPainter';
import { drawEnemyBody } from './enemyShapes';

function enemy(overrides: Partial<RuntimeEnemy> = {}): RuntimeEnemy {
  return {
    id: 1, defId: 'hillichurl', name: '丘丘人', hp: 100, maxHp: 100,
    speed: 42, radius: 14, shield: null, points: 25, signExp: 10, boss: false, bossTier: null, elite: false,
    pathIndex: 0, segT: 0, progress: 0, x: 200, y: 150,
    auras: new Map(), frozenTimer: 0, bindTimer: 0, slowFactor: 1, slowTimer: 0,
    control: defaultControlState(),
    allResDown: 0, allResTimer: 0, anemoResStacks: 0, anemoResTimer: 0, fieldDots: [],
    physResistDown: 0, physResistTimer: 0, dotTimer: 0, dotInterval: 0.5,
    dotDps: 0, dotElement: '', healTimer: 0, healRatio: 0, healInterval: 15, healDuration: 5, healRadius: 120, healAuraTimer: 0, healFloatTimer: 0, healFloatAccum: 0, regenPerSec: 0,
    defAdd: 0, markTimer: 0, markBonus: 0, defDownTimer: 0, defDown: 0,
    coreDamageAdd: 0, shieldMul: 1, talents: [], alive: true, reachedCore: false,
    ...overrides,
  };
}

describe('敌人行走/奔跑动画姿态', () => {
  it('冻结、束缚或原地待命时回到正面站立帧且不起伏', () => {
    for (const e of [
      enemy({ speed: 0 }),
      enemy({ frozenTimer: 1 }),
      enemy({ bindTimer: 1 }),
    ]) {
      expect(enemyPose(e, 1.23)).toEqual({ frame: 0, bob: 0, tilt: 0 });
    }
  });

  it('水平路径交替跑步左右手脚帧并伴随步态起伏', () => {
    const frames = new Set<number>();
    let maxBob = 0;
    for (let t = 0; t < 3; t += 0.01) {
      const pose = enemyPose(enemy(), t, false);
      expect([3, 4]).toContain(pose.frame);
      frames.add(pose.frame);
      expect(pose.bob).toBeGreaterThanOrEqual(0);
      maxBob = Math.max(maxBob, pose.bob);
    }
    expect(frames).toEqual(new Set([3, 4]));
    expect(maxBob).toBeGreaterThan(1.5);
  });

  it('垂直路径交替走路左右手脚帧，不出现受控站立帧与侧身跑步帧', () => {
    const frames = new Set<number>();
    for (let t = 0; t < 3; t += 0.01) {
      frames.add(enemyPose(enemy(), t, true).frame);
    }
    expect(frames).toEqual(new Set([1, 2]));
  });

  it('移速越高步频越快', () => {
    const switches = (speed: number) => {
      let last = -1, count = 0;
      for (let t = 0; t < 2; t += 0.01) {
        const frame = enemyPose(enemy({ speed }), t, false).frame;
        if (last >= 0 && frame !== last) count++;
        last = frame;
      }
      return count;
    };
    expect(switches(70)).toBeGreaterThan(switches(28));
  });

  it('飞行单位循环三姿态并呈现上下悬浮', () => {
    const frames = new Set<number>();
    let minBob = Infinity, maxBob = -Infinity;
    for (let t = 0; t < 6; t += 0.02) {
      const pose = enemyPose(enemy({ defId: 'ruinHunter', speed: 70 }), t);
      frames.add(pose.frame);
      expect(pose.tilt).toBe(0);
      minBob = Math.min(minBob, pose.bob);
      maxBob = Math.max(maxBob, pose.bob);
    }
    expect(frames).toEqual(new Set([0, 1, 2]));
    expect(minBob).toBeLessThan(-1);
    expect(maxBob).toBeGreaterThan(1);
  });

  it('设定图姿态朝左：水平右行镜像、左行保留原画，垂直正面帧不镜像', () => {
    expect(enemyFlipX(enemy({ defId: 'hillichurl' }), 1, false)).toBe(true);
    expect(enemyFlipX(enemy({ defId: 'hillichurl' }), -1, false)).toBe(false);
    expect(enemyFlipX(enemy({ defId: 'hillichurl' }), 1, true)).toBe(false);
    expect(enemyFlipX(enemy({ defId: 'ruinHunter' }), 1, false)).toBe(true);
    expect(enemyFlipX(enemy({ defId: 'ruinHunter' }), -1, false)).toBe(false);
    expect(enemyFlipX(enemy({ defId: 'abyssMage' }), 1, false)).toBe(true);
    expect(enemyFlipX(enemy({ defId: 'abyssMage' }), -1, false)).toBe(false);
    expect(enemyFlipX(enemy({ defId: 'miniAbyssMage' }), 1, false)).toBe(true);
  });

  it('萨满治疗光环激活时绘制半径 120 的单层绿色正圆，并受战斗特效透明度控制', () => {
    const base = {
      elapsed: 0.12,
      catalog: {} as Catalog,
      showEndHp: false,
      showHp: false,
      staticLayer: new Container(),
      dynamicBoardLayer: new Container(),
      focusLayer: new Container(),
      overlayLayer: new Container(),
      enemyLayer: new Container(),
      releaseAll: () => {},
      text: () => {},
      elementTexture: () => undefined,
      sprite: () => {},
      enemyBodySprite(e: RuntimeEnemy, frame: number, flipX: boolean, radius: number) {
        drawEnemyBody((this as unknown as { acquire: () => Graphics }).acquire(), e, frame, flipX, radius);
      },
    };
    const draw = (fxAlpha: number, healAuraTimer: number) => {
      const g = new Graphics();
      drawEnemy(
        { ...base, fxAlpha, acquire: () => g },
        enemy({ defId: 'shaman', healAuraTimer, healDuration: 5, healRadius: 120 }),
        new Map(), 1, false,
      );
      const cmds: Array<{ action: string; data: unknown[] }> = [];
      for (const ins of g.context.instructions) {
        if (ins.action !== 'stroke' && ins.action !== 'fill') continue;
        const d = ins.data as { path?: { instructions: Array<{ action: string; data: unknown[] }> }; style?: { alpha?: number; color?: number } };
        if (d.path) cmds.push(...d.path.instructions);
        if (d.style?.alpha === 0) cmds.push({ action: 'zeroAlpha', data: [] });
        if (d.style?.color === 0x5cff9e) cmds.push({ action: 'brightStroke', data: [] });
      }
      return cmds;
    };
    const active = draw(100, 2.5);
    const auraCircle = active.filter((c) => c.action === 'circle' && Math.abs((c.data[2] as number) - 120) < 1e-6);
    expect(auraCircle.length).toBeGreaterThanOrEqual(1);
    expect(active.some((c) => c.action === 'brightStroke')).toBe(true);
    expect(active.filter((c) => c.action === 'rect').length).toBeGreaterThanOrEqual(16);
    const idle = draw(100, 0);
    expect(idle.some((c) => c.action === 'circle' && Math.abs((c.data[2] as number) - 120) < 1e-6)).toBe(false);
    expect(draw(0, 2.5).some((c) => c.action === 'zeroAlpha')).toBe(true);
  });

  it('drawEnemy 以矢量步态绘制，站立与移动、左右镜像的指令均不同', () => {
    const base = {
      elapsed: 0.12,
      catalog: {} as Catalog,
      showEndHp: false,
      showHp: false,
      staticLayer: new Container(),
      dynamicBoardLayer: new Container(),
      focusLayer: new Container(),
      overlayLayer: new Container(),
      enemyLayer: new Container(),
      releaseAll: () => {},
      text: () => {},
      elementTexture: () => undefined,
      sprite: () => {},
      enemyBodySprite(e: RuntimeEnemy, frame: number, flipX: boolean, radius: number) {
        drawEnemyBody((this as unknown as { acquire: () => Graphics }).acquire(), e, frame, flipX, radius);
      },
    };
    const draw = (e: RuntimeEnemy, facing: number) => {
      const g = new Graphics();
      drawEnemy({ ...base, acquire: () => g }, e, new Map(), facing, false);
      return g.context.instructions.map((ins: { action: string; data?: unknown }) => {
        const d = ins.data as { path?: { instructions: unknown[] }; style?: { color?: unknown } };
        return `${ins.action}:${JSON.stringify(d?.path?.instructions ?? d?.style?.color ?? '')}`;
      }).join('|');
    };
    const idle = draw(enemy({ speed: 0 }), 1);
    const moving = draw(enemy(), 1);
    const mirrored = draw(enemy(), -1);
    expect(idle).not.toEqual(moving);
    expect(moving).not.toEqual(mirrored);
  });
});

describe('敌人体型分级', () => {
  const make = (id: string, extra: Partial<RuntimeEnemy> = {}): RuntimeEnemy => {
    const def = catalog.enemies.enemies.find((d) => d.id === id)!;
    return enemy({ defId: id, radius: def.radius, ...extra });
  };

  it('不同怪物按官方体型分层', () => {
    const size = (id: string) => enemyVisualRadius(make(id));
    expect(size('archer')).toBeLessThan(size('hillichurl'));
    expect(size('hillichurl')).toBeLessThan(size('abyssMage'));
    expect(size('abyssMage')).toBeLessThan(size('brute'));
    expect(size('brute')).toBeLessThan(size('ruinGuard'));
    expect(size('ruinGuard')).toBeLessThan(size('bossGeo'));
    expect(size('bossGeo') / size('hillichurl')).toBeGreaterThan(2.5);
  });

  it('精英、小首领、大首领逐级放大，且不改动逻辑半径', () => {
    const base = make('hillichurl');
    const elite = make('hillichurl', { elite: true });
    const mini = make('hillichurl', { bossTier: 'mini' });
    const major = make('hillichurl', { bossTier: 'major' });
    expect(enemyVisualRadius(base)).toBeCloseTo(base.radius * ENEMY_SIZE_SCALE.hillichurl);
    expect(enemyVisualRadius(elite)).toBeGreaterThan(enemyVisualRadius(base) * 1.1);
    expect(enemyVisualRadius(mini)).toBeGreaterThan(enemyVisualRadius(base));
    expect(enemyVisualRadius(major)).toBeGreaterThan(enemyVisualRadius(mini));
    expect(base.radius).toBe(elite.radius);
  });

  it('drawEnemy 按视觉半径绘制矢量本体，精英与普通怪体型不同', () => {
    const base = {
      elapsed: 0.12, catalog: {} as Catalog, showEndHp: false, showHp: false,
      staticLayer: new Container(), dynamicBoardLayer: new Container(),
      focusLayer: new Container(), overlayLayer: new Container(), enemyLayer: new Container(),
      releaseAll: () => {}, text: () => {}, elementTexture: () => undefined, sprite: () => {},
      enemyBodySprite(e: RuntimeEnemy, frame: number, flipX: boolean, radius: number) {
        drawEnemyBody((this as unknown as { acquire: () => Graphics }).acquire(), e, frame, flipX, radius);
      },
    };
    const sig = (e: RuntimeEnemy) => {
      const g = new Graphics();
      drawEnemy({ ...base, acquire: () => g }, e, new Map(), 1, false);
      return g.context.instructions.map((ins: { action: string; data?: unknown }) => {
        const d = ins.data as { path?: { instructions: unknown[] }; style?: { color?: unknown } };
        return `${ins.action}:${JSON.stringify(d?.path?.instructions ?? d?.style?.color ?? '')}`;
      }).join('|');
    };
    expect(sig(make('hillichurl'))).not.toEqual(sig(make('hillichurl', { elite: true })));
    expect(sig(make('bossGeo', { bossTier: 'major' }))).not.toEqual(sig(make('bossGeo')));
  });

  it('风抗削减弧线显式 moveTo 到弧起点，不从原点连出长线', () => {
    const g = new Graphics();
    const base = {
      elapsed: 0.12, catalog: {} as Catalog, showEndHp: false, showHp: false,
      staticLayer: new Container(), dynamicBoardLayer: new Container(),
      focusLayer: new Container(), overlayLayer: new Container(), enemyLayer: new Container(),
      releaseAll: () => {}, text: () => {}, elementTexture: () => undefined, sprite: () => {},
      enemyBodySprite(e: RuntimeEnemy, frame: number, flipX: boolean, radius: number) {
        drawEnemyBody((this as unknown as { acquire: () => Graphics }).acquire(), e, frame, flipX, radius);
      },
    };
    drawEnemy({ ...base, acquire: () => g }, enemy({ anemoResStacks: 1 }), new Map(), 1, false);
    const cmds: Array<{ action: string; data: unknown[] }> = [];
    for (const ins of g.context.instructions) {
      if (ins.action !== 'stroke' && ins.action !== 'fill') continue;
      const path = (ins.data as { path?: { instructions: Array<{ action: string; data: unknown[] }> } }).path;
      if (path) cmds.push(...path.instructions);
    }
    const arcs = cmds.filter((c) => c.action === 'arc');
    expect(arcs.length).toBeGreaterThanOrEqual(1);
    for (const arc of arcs) {
      const [cx, cy, r, a0] = arc.data as number[];
      const idx = cmds.indexOf(arc);
      expect(cmds[idx - 1].action).toBe('moveTo');
      const [mx, my] = cmds[idx - 1].data as number[];
      expect(mx).toBeCloseTo(cx + Math.cos(a0) * r);
      expect(my).toBeCloseTo(cy + Math.sin(a0) * r);
    }
  });
});
