import { describe, expect, it } from 'vitest';
import { Graphics } from 'pixi.js';
import type { RuntimeTower } from '../core/types';
import { catalog } from '../data/catalog';
import { drawTowerRange, TOWER_FAN_HALF_ANGLE, TOWER_REPEL_HALF_ANGLE } from './rangePainter';

interface PathCommand {
  action: string;
  data: unknown[];
}

function pathCommands(g: Graphics): PathCommand[] {
  const out: PathCommand[] = [];
  for (const ins of g.context.instructions) {
    if (ins.action !== 'stroke' && ins.action !== 'fill') continue;
    const path = (ins.data as { path?: { instructions: PathCommand[] } }).path;
    if (path) out.push(...path.instructions);
  }
  return out;
}

const defOf = (id: string) => catalog.towers.towers.find((d) => d.id === id)!;
const tower = (id: string, rotation = 0): RuntimeTower => ({
  id: 1, defId: id, x: 200, y: 150, rotation, cooldown: 0, cooldownMax: 0,
  facing: 0, pulseTimer: 0, chargeStacks: 0, chargeTimer: 0,
  idleChargeStacks: 0, idleChargeTimer: 0, orbCharge: 0,
  thunderMasteryStacks: 0, thunderMasteryTimer: 0,
});

describe('选中机关攻击范围', () => {
  it('按机关实际射程绘制单层正圆高亮边界，不出现靶心同心圆', () => {
    const def = defOf('thunder');
    const g = new Graphics();
    drawTowerRange(g, tower('thunder'), def, def.range, 0.5);
    const cmds = pathCommands(g);
    const circles = cmds.filter((c) => c.action === 'circle');
    const radii = circles.map((c) => (c.data as number[])[2]);
    expect(radii).toEqual([def.range, def.range, def.range, def.range]);
    expect(cmds.some((c) => c.action === 'ellipse')).toBe(false);
    // 4 段边界高亮弧
    expect(cmds.filter((c) => c.action === 'arc').length).toBe(4);
  });

  it('所有弧线均显式 moveTo 到弧起点，不从坐标原点连出斜线', () => {
    for (const id of ['thunder', 'wind', 'repel']) {
      const g = new Graphics();
      drawTowerRange(g, tower(id, Math.PI / 3), defOf(id), defOf(id).range, 0.5);
      const cmds = pathCommands(g);
      for (let i = 0; i < cmds.length; i++) {
        if (cmds[i].action !== 'arc') continue;
        const [cx, cy, r, a0] = cmds[i].data as number[];
        expect(cmds[i - 1]?.action, `${id} 弧线前必须显式 moveTo`).toBe('moveTo');
        const [mx, my] = cmds[i - 1].data as number[];
        expect(mx).toBeCloseTo(cx + Math.cos(a0) * r, 5);
        expect(my).toBeCloseTo(cy + Math.sin(a0) * r, 5);
      }
    }
  });

  it('扇形与驱斥机关额外高亮实际生效扇面', () => {
    const wind = new Graphics();
    drawTowerRange(wind, tower('wind', 0), defOf('wind'), defOf('wind').range, 0.5);
    const windCmds = pathCommands(wind);
    const windSector = windCmds.filter((c) => c.action === 'arc').at(-1)!.data as number[];
    expect(windSector[3]).toBeCloseTo(-TOWER_FAN_HALF_ANGLE, 5);
    expect(windSector[4]).toBeCloseTo(TOWER_FAN_HALF_ANGLE, 5);

    const repel = new Graphics();
    drawTowerRange(repel, tower('repel', Math.PI / 2), defOf('repel'), defOf('repel').range, 0.5);
    const repelCmds = pathCommands(repel);
    const repelSector = repelCmds.filter((c) => c.action === 'arc').at(-1)!.data as number[];
    expect(repelSector[3]).toBeCloseTo(Math.PI / 2 - TOWER_REPEL_HALF_ANGLE, 5);
    expect(repelSector[4]).toBeCloseTo(Math.PI / 2 + TOWER_REPEL_HALF_ANGLE, 5);
  });
});
