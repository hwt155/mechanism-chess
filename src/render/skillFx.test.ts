import { describe, expect, it } from 'vitest';
import { Graphics } from 'pixi.js';
import { drawSkillField } from './skillFx';

interface PathCommand {
  action: string;
  data: unknown[];
}

/** 收集一次 drawSkillField 产生的全部路径指令。 */
function commands(element: string): PathCommand[] {
  const g = new Graphics();
  drawSkillField(g, element, 200, 150, 70, 1, 0.5);
  const out: PathCommand[] = [];
  for (const ins of g.context.instructions) {
    if (ins.action !== 'stroke' && ins.action !== 'fill') continue;
    const path = (ins.data as { path?: { instructions: PathCommand[] } }).path;
    if (path) out.push(...path.instructions);
  }
  return out;
}

describe('元素主动战技专属法阵', () => {
  it('水、火、雷、冰各自绘制不同的专属路径指令', () => {
    const hydro = JSON.stringify(commands('hydro'));
    const pyro = JSON.stringify(commands('pyro'));
    const electro = JSON.stringify(commands('electro'));
    const cryo = JSON.stringify(commands('cryo'));
    const all = [hydro, pyro, electro, cryo];
    expect(new Set(all).size).toBe(4);
    for (const text of all) expect(text.length).toBeGreaterThan(400);
  });

  it('每段弧线均显式 moveTo 到弧起点，不从坐标原点连出直线', () => {
    for (const element of ['hydro', 'pyro', 'cryo', 'electro', 'anemo', 'geo']) {
      const cmds = commands(element);
      for (let i = 0; i < cmds.length; i++) {
        if (cmds[i].action !== 'arc') continue;
        const [cx, cy, r, a0] = cmds[i].data as number[];
        const prev = cmds[i - 1];
        expect(prev?.action, `${element} 弧线前必须显式 moveTo`).toBe('moveTo');
        const [mx, my] = prev.data as number[];
        expect(mx).toBeCloseTo(cx + Math.cos(a0) * r, 5);
        expect(my).toBeCloseTo(cy + Math.sin(a0) * r, 5);
      }
    }
  });
});
