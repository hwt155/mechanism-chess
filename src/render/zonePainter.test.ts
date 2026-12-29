import { describe, expect, it } from 'vitest';
import { Graphics } from 'pixi.js';
import type { RuntimeEffect, RuntimeProjectile, RuntimeZone } from '../core/types';
import { drawEffect, drawProjectile } from './combatFx';
import { drawZone } from './zonePainter';

interface PathCommand { action: string; data: unknown[] }

function pathCommands(g: Graphics): PathCommand[] {
  const out: PathCommand[] = [];
  for (const ins of g.context.instructions) {
    if (ins.action !== 'stroke' && ins.action !== 'fill') continue;
    const path = (ins.data as { path?: { instructions: PathCommand[] } }).path;
    if (path) out.push(...path.instructions);
  }
  return out;
}

/** 校验所有弧段前显式 moveTo 到弧起点，杜绝从原点连出的斜线。 */
function expectArcsAnchored(cmds: PathCommand[], requireArc = false, label = ''): void {
  const arcs = cmds.filter((c) => c.action === 'arc');
  if (requireArc) expect(arcs.length, label).toBeGreaterThanOrEqual(1);
  for (const arc of arcs) {
    const [cx, cy, r, a0] = arc.data as number[];
    const idx = cmds.indexOf(arc);
    expect(cmds[idx - 1].action).toBe('moveTo');
    const [mx, my] = cmds[idx - 1].data as number[];
    expect(mx).toBeCloseTo(cx + Math.cos(a0) * r);
    expect(my).toBeCloseTo(cy + Math.sin(a0) * r);
  }
}

const NEW_FX_KINDS: RuntimeEffect['kind'][] = [
  'meteorFire', 'liquidFire', 'frostBolt', 'frostMist', 'windBlade',
  'waterBurst', 'divineThunder', 'innerTideBurst',
];

describe('灵签强化态专属特效', () => {
  it('8 种强化态特效均有实绘内容且弧前显式 moveTo', () => {
    for (const kind of NEW_FX_KINDS) {
      const g = new Graphics();
      const fx: RuntimeEffect = {
        id: 7, kind, x: 260, y: 180, x2: 300, y2: 200,
        radius: 48, ttl: 0.25, maxTtl: 0.5, element: 'pyro',
        label: '0.4', upgraded: true,
      };
      drawEffect(g, fx, 0xff6b2b, 0.5, 0.7);
      const cmds = pathCommands(g);
      expect(cmds.length, kind).toBeGreaterThan(3);
      const arcKinds: RuntimeEffect['kind'][] = ['meteorFire', 'windBlade', 'waterBurst', 'innerTideBurst'];
      expectArcsAnchored(cmds, arcKinds.includes(kind), kind);
    }
  });

  it('大风刃弹道与滚雷成长能量团均遵守弧段锚点规范', () => {
    for (const kind of ['blade', 'orb'] as const) {
      const g = new Graphics();
      const p: RuntimeProjectile = {
        id: 3, towerId: 1, element: kind === 'orb' ? 'electro' : 'anemo',
        damage: 30, mastery: 0, x: 280, y: 190, vx: 60, vy: 40, speed: 100,
        splash: 0, rotatable: false, fanAngle: 0.9, life: 1, kind, targetId: 0,
        atk: 30, age: 2.5, alive: true,
      };
      drawProjectile(g, p, 0x8affd0, 0.5);
      expectArcsAnchored(pathCommands(g));
    }
  });
});

describe('地面与附着区域场绘制', () => {
  it('液态火 / 冰雾 / 内在浪潮均有实绘内容且弧前显式 moveTo', () => {
    for (const kind of ['liquidFire', 'iceMist', 'innerTide'] as const) {
      const g = new Graphics();
      const z: RuntimeZone = {
        id: 5, kind, x: 240, y: 160, radius: 60,
        element: kind === 'liquidFire' ? 'pyro' : kind === 'innerTide' ? 'hydro' : 'cryo',
        tickDamage: 100, timer: 4, maxTimer: 5, tickTimer: 0.5, tick: 1, upgraded: true,
      };
      drawZone(g, z, 0.6);
      const cmds = pathCommands(g);
      expect(cmds.length, kind).toBeGreaterThan(6);
      expectArcsAnchored(cmds);
    }
  });

  it('区域场临近到期时透明度明显衰减', () => {
    const alphaOf = (timer: number): number => {
      const g = new Graphics();
      const z: RuntimeZone = {
        id: 5, kind: 'liquidFire', x: 240, y: 160, radius: 60,
        element: 'pyro', tickDamage: 100, timer, maxTimer: 5,
        tickTimer: 0.5, tick: 1, upgraded: true,
      };
      drawZone(g, z, 0.6);
      const ins = g.context.instructions.find((x) => x.action === 'fill');
      return ((ins?.data as { style?: { alpha?: number } }).style?.alpha) ?? 1;
    };
    expect(alphaOf(0.1)).toBeLessThan(alphaOf(2.5));
    expect(alphaOf(2.5)).toBeGreaterThan(0);
  });
});
