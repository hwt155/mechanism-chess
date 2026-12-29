import { Graphics } from 'pixi.js';
import type { RuntimeZone } from '../core/types';

/** 渲染专用确定性伪随机 [0,1)，不进入核心逻辑帧。 */
function noise(seed: number): number {
  const s = Math.sin(seed * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}

/** 带缺口的地面透视弧（弧前显式 moveTo，避免同心靶心圆环与原点连线）。 */
function waveArc(
  g: Graphics, cx: number, cy: number, r: number,
  a0: number, sweep: number, width: number, color: number, alpha: number,
): void {
  g.moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
  g.arc(cx, cy, r, a0, a0 + sweep).stroke({ width, color, alpha });
}

/** 瞳瞳如火：地面持续燃烧的液态火池（熔岩轮廓 + 跳动火舌 + 熔岩气泡）。 */
function drawLiquidFire(g: Graphics, z: RuntimeZone, elapsed: number, alpha: number): void {
  const r = z.radius;
  g.circle(z.x, z.y, r).fill({ color: 0x9e2b0e, alpha: alpha * 0.30 });
  const pts: number[] = [];
  const sides = 14;
  for (let k = 0; k < sides; k++) {
    const a = k * Math.PI * 2 / sides;
    const wobble = 0.82 + 0.12 * Math.sin(elapsed * 3.4 + k * 1.7 + z.id)
      + 0.09 * noise(z.id * 11 + k);
    pts.push(z.x + Math.cos(a) * r * wobble, z.y + Math.sin(a) * r * wobble);
  }
  g.poly(pts)
    .fill({ color: 0xff5a1f, alpha: alpha * 0.58 })
    .stroke({ width: 2.6, color: 0xffc85c, alpha: alpha * 0.78 });
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI * 2 / 8 + elapsed * 0.45 + z.id * 0.3;
    const d = r * (0.28 + noise(z.id * 5 + k) * 0.48);
    const bx = z.x + Math.cos(a) * d;
    const by = z.y + Math.sin(a) * d;
    const h = (12 + r * 0.45) * (0.7 + 0.3 * Math.sin(elapsed * 13 + k * 2.1 + z.id));
    const sway = Math.sin(elapsed * 11 + k * 1.9) * 4;
    g.moveTo(bx - 5, by + 3)
      .quadraticCurveTo(bx + sway, by - h * 0.55, bx + sway * 0.4, by - h)
      .quadraticCurveTo(bx + 6, by - h * 0.4, bx + 5, by + 3)
      .fill({ color: k % 2 ? 0xff8b2c : 0xe63e12, alpha: alpha * 0.92 });
    g.moveTo(bx - 2.6, by + 2)
      .quadraticCurveTo(bx + sway * 0.35, by - h * 0.48, bx + sway * 0.2, by - h * 0.76)
      .quadraticCurveTo(bx + 3, by - h * 0.3, bx + 2.6, by + 2)
      .fill({ color: 0xffe998, alpha: alpha * 0.95 });
  }
  for (let k = 0; k < 5; k++) {
    const seed = z.id * 13 + k;
    const a = noise(seed) * Math.PI * 2 + elapsed * 0.3;
    const d = r * (0.15 + noise(seed + 1) * 0.55);
    const bubble = 2.6 + noise(seed + 2) * 2.2;
    g.circle(z.x + Math.cos(a) * d, z.y + Math.sin(a) * d, bubble)
      .fill({ color: 0xffe07a, alpha: alpha * 0.75 });
  }
  for (let k = 0; k < 2; k++) {
    const a = elapsed * 1.1 + k * Math.PI + z.id * 0.2;
    waveArc(g, z.x, z.y, r * (0.85 + k * 0.1), a, 1.6, 2.6, 0xffd166, alpha * 0.55);
  }
}

/** 寒雾隐楼：机关周围 5s 冰雾（青白雾团缓慢翻涌 + 悬浮冰晶棱片）。 */
function drawIceMist(g: Graphics, z: RuntimeZone, elapsed: number, alpha: number): void {
  const r = z.radius;
  g.circle(z.x, z.y, r).fill({ color: 0x9befff, alpha: alpha * 0.14 });
  for (let k = 0; k < 10; k++) {
    const a = k * Math.PI * 2 / 10 + elapsed * 0.22 + z.id * 0.4;
    const d = r * (0.18 + noise(z.id * 7 + k) * 0.56);
    const breathe = 0.85 + 0.15 * Math.sin(elapsed * 1.8 + k * 1.4);
    const mr = (r * 0.24 + noise(z.id * 3 + k) * r * 0.12) * breathe;
    g.circle(z.x + Math.cos(a) * d, z.y + Math.sin(a) * d, mr)
      .fill({ color: k % 2 ? 0xdff8ff : 0x9be8ff, alpha: alpha * 0.22 });
  }
  for (let k = 0; k < 8; k++) {
    const seed = z.id * 17 + k;
    const a = noise(seed) * Math.PI * 2 + elapsed * 0.4;
    const d = r * (0.24 + noise(seed + 1) * 0.58);
    const cx = z.x + Math.cos(a) * d;
    const cy = z.y + Math.sin(a) * d - Math.sin(elapsed * 2 + k) * 3;
    const s = 4 + noise(seed + 2) * 3.5;
    g.poly([cx, cy - s * 1.5, cx + s * 0.68, cy, cx, cy + s * 1.5, cx - s * 0.68, cy])
      .fill({ color: 0xf2fdff, alpha: alpha * 0.85 })
      .stroke({ width: 1.4, color: 0x3aa6cc, alpha: alpha * 0.8 });
  }
  for (let k = 0; k < 2; k++) {
    const a = -elapsed * 0.7 + k * Math.PI + z.id * 0.15;
    waveArc(g, z.x, z.y, r * (0.82 + k * 0.12), a, 1.9, 2.8, 0xbff3ff, alpha * 0.55);
  }
}

/** 水似侬愁：附着敌人的内在浪潮，水波弧段随蓄势向外扩张并伴上涌水花，内爆时达到最大。 */
function drawInnerTide(g: Graphics, z: RuntimeZone, elapsed: number, alpha: number): void {
  const r = z.radius;
  const charge = Math.max(0, Math.min(1, 1 - z.tickTimer / z.tick));
  g.circle(z.x, z.y, r * 0.72).fill({ color: 0x2ea6ff, alpha: alpha * 0.12 });
  for (let k = 0; k < 3; k++) {
    const a = elapsed * 1.9 + k * 2.1 + z.id * 0.25;
    const rad = r * (0.48 + charge * 0.42) * (1 - k * 0.1);
    waveArc(g, z.x, z.y, rad, a, 2.0, 3.4 - k * 0.5,
      k === 1 ? 0xd8f6ff : 0x2ea6ff, alpha * (0.9 - k * 0.15));
  }
  for (let k = 0; k < 6; k++) {
    const seed = z.id * 19 + k;
    const a = noise(seed) * Math.PI * 2 + elapsed * 1.6;
    const d = r * (0.35 + noise(seed + 1) * 0.42);
    const lift = ((elapsed * 22 + k * 9 + z.id * 5) % 20);
    g.circle(z.x + Math.cos(a) * d, z.y + Math.sin(a) * d - lift, 2.8 + noise(seed + 2) * 1.4)
      .fill({ color: k % 2 ? 0xd8f6ff : 0x62c6ff, alpha: alpha * (1 - lift / 24) });
  }
}

/** 绘制地面/附着区域场；alpha 随剩余时长淡入淡出，与 fxLayer 透明度联动。 */
export function drawZone(g: Graphics, z: RuntimeZone, elapsed: number): void {
  const life = z.maxTimer > 0 ? Math.max(0, Math.min(1, z.timer / z.maxTimer)) : 1;
  const alpha = Math.min(1, life * 4) * Math.min(1, (1 - life) * 5 + 0.25);
  switch (z.kind) {
    case 'liquidFire': drawLiquidFire(g, z, elapsed, alpha); return;
    case 'iceMist': drawIceMist(g, z, elapsed, alpha); return;
    case 'innerTide': drawInnerTide(g, z, elapsed, alpha); return;
  }
}
