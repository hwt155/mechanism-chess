import { describe, expect, it } from 'vitest';
import { Graphics } from 'pixi.js';
import type { RuntimeEffect, RuntimeProjectile, RuntimeTower } from '../core/types';
import { catalog } from '../data/catalog';
import { drawEffect, drawProjectile, drawTowerAura, drawTowerSilence } from './combatFx';

interface PathCommand {
  action: string;
  data: unknown[];
}

/** 收集一次绘制产生的全部路径指令。 */
function pathCommands(g: Graphics): PathCommand[] {
  const out: PathCommand[] = [];
  for (const ins of g.context.instructions) {
    if (ins.action !== 'stroke' && ins.action !== 'fill') continue;
    const path = (ins.data as { path?: { instructions: PathCommand[] } }).path;
    if (path) out.push(...path.instructions);
  }
  return out;
}

/** 向上箭头：7 点闭合多边形，首点为最高尖端且位于左右肩之间。 */
function isUpArrow(cmd: PathCommand): boolean {
  if (cmd.action !== 'poly') return false;
  const pts = cmd.data[0] as number[];
  if (!Array.isArray(pts) || pts.length !== 14) return false;
  const tipX = pts[0];
  const tipY = pts[1];
  if (!(tipX > pts[12] && tipX < pts[2])) return false;
  for (let k = 1; k < 7; k++) {
    if (pts[k * 2 + 1] <= tipY) return false;
  }
  return true;
}

const defOf = (id: string) => catalog.towers.towers.find((d) => d.id === id)!;
const tower = (id: string): RuntimeTower => ({
  id: 1, defId: id, x: 200, y: 150, rotation: 0, cooldown: 0, cooldownMax: 0,
  facing: 0, pulseTimer: 0, chargeStacks: 0, chargeTimer: 0,
  idleChargeStacks: 0, idleChargeTimer: 0, orbCharge: 0,
  thunderMasteryStacks: 0, thunderMasteryTimer: 0,
});
const baseFx: RuntimeEffect = {
  id: 1, kind: 'collect', x: 200, y: 150, radius: 90,
  ttl: 0.4, maxTtl: 0.75, element: 'collect',
};

describe('善利货币特效与玄名增益箭头', () => {
  it('善利常驻法阵为旋转金币与正圆范围，无向上箭头', () => {
    const g = new Graphics();
    drawTowerAura(g, tower('collect'), defOf('collect'), 0.5, 90);
    const cmds = pathCommands(g);
    // 常驻法阵粒子减半：范围底圆 + 3 枚回吸金币 + 3 段弧 + 4 枚菱形金币（fill/stroke 各记一次路径）
    expect(cmds.filter((c) => c.action === 'circle').length).toBe(8);
    expect(cmds.filter((c) => c.action === 'arc').length).toBe(3);
    expect(cmds.filter((c) => c.action === 'poly').length).toBe(8);
    expect(cmds.some((c) => c.action === 'ellipse')).toBe(false);
    expect(cmds.some(isUpArrow)).toBe(false);
  });

  it('善利光环与击杀回点特效均为金币回吸与旋转弧段', () => {
    for (const fx of [baseFx, { ...baseFx, x: 260, y: 180, x2: 200, y2: 150, radius: 18, upgraded: true }]) {
      const g = new Graphics();
      drawEffect(g, fx, 0x8affb0, 0.6, 0.5);
      const cmds = pathCommands(g);
      // 命中特效粒子减半：1 个柔光底圆 + 3/4 枚金币（fill/stroke 各记一次）+ 2 段弧 + 4 枚花瓣
      expect(cmds.filter((c) => c.action === 'circle').length).toBe(fx.upgraded ? 9 : 7);
      expect(cmds.filter((c) => c.action === 'arc').length).toBe(2);
      expect(cmds.filter((c) => c.action === 'ellipse').length).toBe(4);
      expect(cmds.some(isUpArrow)).toBe(false);
    }
  });

  it('玄名常驻法阵与场地增益特效为旋转符阵加向上箭头', () => {
    const g = new Graphics();
    drawTowerAura(g, tower('amplify'), defOf('amplify'), 0.5, 100);
    const aura = pathCommands(g);
    expect(aura.filter(isUpArrow).length).toBeGreaterThanOrEqual(8);
    expect(aura.filter((c) => c.action === 'arc').length).toBeGreaterThanOrEqual(2);
    expect(aura.some((c) => c.action === 'ellipse')).toBe(false);

    const fx = new Graphics();
    drawEffect(fx, { ...baseFx, kind: 'fieldBuff', radius: 100, element: 'amplify' }, 0xffd166, 0.6, 0.5);
    const cmds = pathCommands(fx);
    expect(cmds.filter(isUpArrow).length).toBeGreaterThanOrEqual(8);
    expect(cmds.filter((c) => c.action === 'arc').length).toBeGreaterThanOrEqual(4);
    expect(cmds.some((c) => c.action === 'ellipse')).toBe(false);
  });
});

describe('长 CD 机关静默状态', () => {
  it('静默倒计时为半透明黑色逆时针递减扇形，无额外底圆与文字', () => {
    const g = new Graphics();
    drawTowerSilence(g, { ...tower('repel'), cooldown: 3, cooldownMax: 6 });
    const cmds = pathCommands(g);
    expect(cmds.some((c) => c.action === 'circle' || c.action === 'ellipse' || c.action === 'roundRect')).toBe(false);
    const arcs = cmds.filter((c) => c.action === 'arc');
    expect(arcs.length).toBe(1);
    const arcData = arcs[0].data as number[];
    expect(arcData[0]).toBe(200);
    expect(arcData[1]).toBe(150);
    expect(arcData[2]).toBe(15);
    expect(arcData[3]).toBeCloseTo(-Math.PI / 2);
    expect(arcData[4] - arcData[3]).toBeCloseTo(-Math.PI); // 逆时针半圆
    expect(arcData[5]).toBe(true);
    const idx = cmds.indexOf(arcs[0]);
    expect(cmds[idx - 1].action).toBe('lineTo');
    expect(cmds[idx - 1].data).toEqual([200, 135]);
    const fills = g.context.instructions.filter((ins) => ins.action === 'fill');
    expect(fills.length).toBe(1);
    const style = (fills[0].data as { style?: { color?: number; alpha?: number } }).style;
    expect(style?.color).toBe(0x000000);
    expect(style?.alpha).toBeCloseTo(0.55);
  });
});

describe('弹道弧线不连回棋盘原点', () => {
  it('滚雷能量团与风刃的每段弧前均显式 moveTo 到弧起点', () => {
    for (const kind of ['orb', 'fan'] as const) {
      const g = new Graphics();
      const p: RuntimeProjectile = {
        id: 1, towerId: 1, element: kind === 'orb' ? 'electro' : 'anemo',
        damage: 30, mastery: 0, x: 280, y: 190, vx: 60, vy: 40, speed: 100,
        splash: 0, rotatable: false, fanAngle: 0.9, life: 1, kind, targetId: 0,
        atk: 30, age: 0, alive: true,
      };
      drawProjectile(g, p, 0xc79bff, 0.5);
      const cmds = pathCommands(g);
      const arcs = cmds.filter((c) => c.action === 'arc');
      expect(arcs.length).toBeGreaterThanOrEqual(2);
      for (const arc of arcs) {
        const [cx, cy, r, a0] = arc.data as number[];
        const idx = cmds.indexOf(arc);
        expect(cmds[idx - 1].action).toBe('moveTo');
        const [mx, my] = cmds[idx - 1].data as number[];
        expect(mx).toBeCloseTo(cx + Math.cos(a0) * r);
        expect(my).toBeCloseTo(cy + Math.sin(a0) * r);
      }
    }
  });
});
