import { Graphics } from 'pixi.js';
import type { RuntimeEffect, RuntimeProjectile, RuntimeTower } from '../core/types';
import type { TowerEntry } from '../data/schema';

/** 沿运动方向取单位向量，弹道拖尾与朝向特效共用。 */
function dirOf(p: RuntimeProjectile): [number, number] {
  const len = Math.hypot(p.vx, p.vy) || 1;
  return [p.vx / len, p.vy / len];
}

/** 渲染专用确定性伪随机 [0,1)，不进入核心逻辑帧。 */
function noise(seed: number): number {
  const s = Math.sin(seed * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}

/** 带缺口的地面透视波纹弧（保留缺口，避免同心靶心圆；省略 ry 时为正圆）。 */
function waveArc(
  g: Graphics, cx: number, cy: number, rx: number,
  a0: number, sweep: number, width: number, color: number, alpha: number,
  ry?: number,
): void {
  const yr = ry ?? rx;
  g.moveTo(cx + Math.cos(a0) * rx, cy + Math.sin(a0) * yr);
  if (Math.abs(yr - rx) < 1e-6) {
    g.arc(cx, cy, rx, a0, a0 + sweep);
  } else {
    const seg = 12;
    for (let i = 1; i <= seg; i++) {
      const a = a0 + sweep * (i / seg);
      g.lineTo(cx + Math.cos(a) * rx, cy + Math.sin(a) * yr);
    }
  }
  g.stroke({ width, color, alpha });
}

/** 按机关类型绘制差异化弹道：火舌 / 霜棱 / 弩箭 / 绿色风刃 / 水泡 / 混沌能量团。 */
export function drawProjectile(g: Graphics, p: RuntimeProjectile, col: number, elapsed: number): void {
  const [dx, dy] = dirOf(p);
  const px = -dy;
  const py = dx;
  const nx = p.x - dx * 10;
  const ny = p.y - dy * 10;

  switch (p.kind) {
    case 'arrow': {
      // 震弩：粗弩箭 + 金属箭头 + 尾羽，不画额外破空线段
      g.moveTo(p.x - dx * 18, p.y - dy * 18)
        .lineTo(p.x + dx * 9, p.y + dy * 9)
        .stroke({ width: 3.2, color: 0x8c5a2b, alpha: 0.98 });
      g.poly([
        p.x + dx * 14, p.y + dy * 14,
        p.x - dx * 3 + px * 5, p.y - dy * 3 + py * 5,
        p.x - dx * 3 - px * 5, p.y - dy * 3 - py * 5,
      ]).fill(0xf4f8ff).stroke({ width: 2, color: 0x6e8199 });
      g.moveTo(p.x - dx * 13, p.y - dy * 13)
        .lineTo(p.x - dx * 18 + px * 5.5, p.y - dy * 18 + py * 5.5)
        .moveTo(p.x - dx * 13, p.y - dy * 13)
        .lineTo(p.x - dx * 18 - px * 5.5, p.y - dy * 18 - py * 5.5)
        .stroke({ width: 2.2, color: 0xd8dee9, alpha: 0.98 });
      break;
    }
    case 'ice': {
      // 鲛冰万华：六棱霜晶 + 冰雾尾迹
      for (let i = 1; i <= 4; i++) {
        const bx = p.x - dx * (8 + i * 6);
        const by = p.y - dy * (8 + i * 6);
        g.circle(bx, by, 6.5 - i * 0.8)
          .fill({ color: 0xc9f4ff, alpha: 0.65 - i * 0.09 });
      }
      g.poly([
        p.x + dx * 14, p.y + dy * 14,
        p.x + px * 7, p.y + py * 7,
        p.x - dx * 10, p.y - dy * 10,
        p.x - px * 7, p.y - py * 7,
      ]).fill(0xe8fcff).stroke({ width: 2.4, color: 0x3aa6cc });
      g.moveTo(p.x - dx * 5, p.y - dy * 5)
        .lineTo(p.x + dx * 10, p.y + dy * 10)
        .stroke({ width: 1.8, color: 0xffffff, alpha: 1 });
      break;
    }
    case 'fan': {
      // 风住尘香：绿色弧形风刃 + 双旋流线（弧前显式 moveTo，杜绝原点连线）
      const ang = Math.atan2(dy, dx);
      const cx1 = p.x - dx * 4;
      const cy1 = p.y - dy * 4;
      g.moveTo(cx1 + Math.cos(ang - 0.95) * 16, cy1 + Math.sin(ang - 0.95) * 16)
        .arc(cx1, cy1, 16, ang - 0.95, ang + 0.95)
        .stroke({ width: 5, color: 0x2ecb8c, alpha: 0.98 });
      const cx2 = p.x - dx * 11;
      const cy2 = p.y - dy * 11;
      g.moveTo(cx2 + Math.cos(ang - 0.75) * 11, cy2 + Math.sin(ang - 0.75) * 11)
        .arc(cx2, cy2, 11, ang - 0.75, ang + 0.75)
        .stroke({ width: 3, color: 0xd8fff0, alpha: 0.95 });
      g.moveTo(nx - px * 5, ny - py * 5)
        .quadraticCurveTo(p.x - dx * 5 + px * 9, p.y - dy * 5 + py * 9, p.x + dx * 5, p.y + dy * 5)
        .stroke({ width: 2.8, color: 0xffffff, alpha: 0.85 });
      break;
    }
    case 'bubble': {
      // 兴波：半透明追踪水泡 + 水滴尾迹
      g.circle(nx, ny, 5).fill({ color: col, alpha: 0.65 });
      g.circle(nx - dx * 7, ny - dy * 7, 3).fill({ color: col, alpha: 0.45 });
      g.circle(p.x, p.y, 9).fill({ color: 0x8fd4ff, alpha: 0.65 })
        .stroke({ width: 2.6, color: 0xffffff, alpha: 1 });
      g.circle(p.x - 2.8, p.y - 2.8, 3).fill({ color: 0xffffff, alpha: 0.98 });
      break;
    }
    case 'blade': {
      // 细裁春风：大型弯月风刃沿朝向扫过，比基础风住尘香更大更亮
      const ang = Math.atan2(dy, dx);
      const r = 24;
      g.moveTo(p.x + Math.cos(ang - 1.1) * r, p.y + Math.sin(ang - 1.1) * r)
        .arc(p.x, p.y, r, ang - 1.1, ang + 1.1)
        .quadraticCurveTo(p.x + Math.cos(ang) * r * 0.15, p.y + Math.sin(ang) * r * 0.15,
          p.x + Math.cos(ang - 1.1) * r, p.y + Math.sin(ang - 1.1) * r)
        .fill({ color: 0x2ecb8c, alpha: 0.85 })
        .stroke({ width: 3, color: 0xd8fff0, alpha: 1 });
      g.moveTo(p.x + Math.cos(ang - 0.85) * (r + 7), p.y + Math.sin(ang - 0.85) * (r + 7))
        .arc(p.x, p.y, r + 7, ang - 0.85, ang + 0.85)
        .stroke({ width: 3, color: 0x8affd0, alpha: 0.95 });
      break;
    }
    case 'orb': {
      // 滚雷机关：混沌能量团随超新星层数增大体积与雷弧，金色内核（弧前显式 moveTo）
      const supernova = Math.min(12, Math.floor(p.age / 0.5));
      const growth = 1 + supernova * 0.1;
      const body = 12 * growth;
      const arcR = 16 * growth;
      const a = elapsed * 9;
      g.circle(p.x, p.y, body).fill({ color: 0x56307a, alpha: 0.65 })
        .stroke({ width: 3, color: 0xc79bff, alpha: 0.98 });
      g.moveTo(p.x + Math.cos(a) * arcR, p.y + Math.sin(a) * arcR)
        .arc(p.x, p.y, arcR, a, a + 2.1)
        .stroke({ width: 3.5, color: 0xffd166, alpha: 1 });
      g.moveTo(p.x + Math.cos(a + Math.PI) * arcR, p.y + Math.sin(a + Math.PI) * arcR)
        .arc(p.x, p.y, arcR, a + Math.PI, a + Math.PI + 1.8)
        .stroke({ width: 3.5, color: 0xb07bff, alpha: 0.98 });
      g.circle(p.x, p.y, 5.5 * growth).fill(0xfff4c4);
      break;
    }
    default: {
      // 万里焰焰：跳动火舌 + 火星尾穗
      const wobble = Math.sin(elapsed * 18 + p.id) * 2.5;
      for (let i = 1; i <= 4; i++) {
        const bx = p.x - dx * (8 + i * 6) + px * wobble * (i / 4);
        const by = p.y - dy * (8 + i * 6) + py * wobble * (i / 4);
        g.circle(bx, by, 6.4 - i * 0.9).fill({ color: i % 2 ? 0xff9a3c : 0xff5a2b, alpha: 0.8 - i * 0.1 });
      }
      g.moveTo(p.x - dx * 11 + px * 7, p.y - dy * 11 + py * 7)
        .quadraticCurveTo(p.x + dx * 2 + px * wobble, p.y + dy * 2 + py * wobble, p.x + dx * 14, p.y + dy * 14)
        .quadraticCurveTo(p.x + dx * 2 - px * wobble, p.y + dy * 2 - py * wobble, p.x - dx * 11 - px * 7, p.y - dy * 11 - py * 7)
        .fill({ color: 0xff6b3d, alpha: 1 });
      g.circle(p.x - dx * 1, p.y - dy * 1, 4.5).fill(0xfff2b0);
      break;
    }
  }
}

/** 锯齿电弧：有终点时从机关连到目标，无终点时自天而降劈落。 */
function drawElectricArc(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const x2 = fx.x2 ?? fx.x;
  const y2 = fx.y2 ?? fx.y;
  const linked = Math.hypot(x2 - fx.x, y2 - fx.y) > 4;
  const sx = linked ? fx.x : fx.x + Math.cos(elapsed * 3 + fx.id) * fx.radius * 0.4;
  const sy = linked ? fx.y : fx.y - 52 * alpha - fx.radius * 0.3;
  const ex = linked ? x2 : fx.x;
  const ey = linked ? y2 : fx.y;
  const dx = ex - sx;
  const dy = ey - sy;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  const segs = 8;

  const boltPath = (amp: number, seed: number): Array<[number, number]> => {
    const pts: Array<[number, number]> = [[sx, sy]];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const j = Math.sin(elapsed * 48 + i * 3.1 + fx.id + seed) * amp;
      pts.push([sx + dx * t + px * j, sy + dy * t + py * j]);
    }
    pts.push([ex, ey]);
    return pts;
  };
  const strokePts = (pts: Array<[number, number]>, width: number, color: number, a: number): void => {
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.stroke({ width, color, alpha: a });
  };
  const main = boltPath(9, 0);
  strokePts(main, 16, 0x8a4dff, alpha * 0.5);
  strokePts(main, 6.5, 0xd9b8ff, alpha);
  strokePts(main, 3, 0xffffff, alpha);
  // 分叉电弧
  for (let k = 0; k < 4; k++) {
    const i = 1 + k * 2;
    const [bx, by] = main[Math.min(i, main.length - 1)];
    const fork = Math.sin(elapsed * 36 + k * 5 + fx.id) * 14;
    const ang = Math.atan2(dy, dx) + (k % 2 ? 0.85 : -0.85);
    g.moveTo(bx, by)
      .lineTo(bx + Math.cos(ang) * 14 + px * fork * 0.4, by + Math.sin(ang) * 14 + py * fork * 0.4)
      .lineTo(bx + Math.cos(ang) * 24, by + Math.sin(ang) * 24)
      .stroke({ width: 2.4, color: 0xe6d0ff, alpha: alpha * 0.95 });
  }
  // 落点电光碎屑
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI * 2 / 6 + elapsed * 2;
    const d = 6 + (1 - alpha) * 16;
    g.moveTo(ex + Math.cos(a) * d, ey + Math.sin(a) * d)
      .lineTo(ex + Math.cos(a) * (d + 7), ey + Math.sin(a) * (d + 7))
      .stroke({ width: 2.4, color: 0xf4e6ff, alpha: alpha });
  }
}

/** 火焰灼烧：跳动的火舌、热浪与飞散火星（无任何靶环）。 */
function drawFlame(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const p = 1 - alpha;
  const r = fx.radius * (0.72 + p * 0.4);
  const count = fx.upgraded ? 9 : 7;
  g.circle(fx.x, fx.y, r * 0.9)
    .fill({ color: 0xff6b2b, alpha: alpha * 0.5 });
  for (let k = 0; k < count; k++) {
    const ang = k * Math.PI * 2 / count + elapsed * 1.1 + fx.id * 0.37;
    const bx = fx.x + Math.cos(ang) * r * 0.45;
    const by = fx.y + Math.sin(ang) * r * 0.45;
    const h = (16 + r * 1.05) * (0.72 + 0.28 * Math.sin(elapsed * 15 + k * 1.9 + fx.id));
    const sway = Math.sin(elapsed * 13 + k * 2.3) * 5;
    g.moveTo(bx - 8, by + 4)
      .quadraticCurveTo(bx + sway, by - h * 0.55, bx + sway * 0.4, by - h)
      .quadraticCurveTo(bx + 9, by - h * 0.45, bx + 8, by + 4)
      .fill({ color: k % 2 ? 0xd93b18 : 0xff6f2b, alpha: alpha });
    g.moveTo(bx - 4.5, by + 3)
      .quadraticCurveTo(bx + sway * 0.35, by - h * 0.46, bx + sway * 0.2, by - h * 0.76)
      .quadraticCurveTo(bx + 5, by - h * 0.32, bx + 4.5, by + 3)
      .fill({ color: 0xffe488, alpha });
  }
  for (let k = 0; k < 10; k++) {
    const seed = k * 7.3 + fx.id;
    const ex = fx.x + (noise(seed) - 0.5) * r * 1.7 + Math.sin(elapsed * 6 + k) * 3;
    const ey = fx.y - p * (16 + noise(seed + 1) * 24) + (noise(seed + 2) - 0.5) * r * 0.7;
    g.circle(ex, ey, 2 + noise(seed + 3) * 2)
      .fill({ color: k % 2 ? 0xffd166 : 0xff7a3d, alpha: alpha });
  }
}

/** 冰雾：飘散的寒雾团与冰晶棱片。 */
function drawFrost(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const p = 1 - alpha;
  const r = fx.radius * (0.72 + p * 0.55);
  g.circle(fx.x, fx.y, r * 0.9)
    .fill({ color: 0x9befff, alpha: alpha * 0.32 });
  for (let k = 0; k < 8; k++) {
    const ang = k * Math.PI * 2 / 8 + elapsed * 0.35 + fx.id * 0.4;
    const d = r * (0.25 + p * 0.5);
    const mx = fx.x + Math.cos(ang) * d;
    const my = fx.y + Math.sin(ang) * d;
    g.circle(mx, my, 9 + r * 0.28)
      .fill({ color: k % 2 ? 0xdff8ff : 0x9fe6ff, alpha: alpha * 0.55 });
  }
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI * 2 / 6 + elapsed * 0.5;
    const d = r * (0.3 + noise(fx.id + k) * 0.45);
    const cx = fx.x + Math.cos(a) * d;
    const cy = fx.y + Math.sin(a) * d;
    const s = 5 + (1 - p) * 3.5;
    g.poly([cx, cy - s * 1.5, cx + s * 0.7, cy, cx, cy + s * 1.5, cx - s * 0.7, cy])
      .fill({ color: 0xf2fdff, alpha })
      .stroke({ width: 1.8, color: 0x3aa6cc, alpha: alpha * 0.95 });
  }
}

/** 水波纹：带缺口的地面透视涟漪 + 水花飞溅。 */
function drawRipple(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const p = 1 - alpha;
  const r = fx.radius * (0.55 + p * 0.7);
  for (let k = 0; k < 3; k++) {
    const rx = r * (1 - k * 0.24);
    const a0 = elapsed * 1.4 + k * 2.1 + fx.id * 0.2;
    waveArc(g, fx.x, fx.y, rx, a0, 4.9, 4.4 - k * 0.7, 0x2ea6ff, alpha * (1 - k * 0.14), rx);
    waveArc(g, fx.x, fx.y, rx * 0.86, a0 + 4.9, 1.1, 2.4, 0xd8f6ff, alpha * 0.85, rx * 0.86);
  }
  g.circle(fx.x, fx.y, r * 0.3)
    .fill({ color: 0xd8f6ff, alpha: alpha * 0.65 });
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI * 2 / 8 + elapsed * 1.2;
    const d = r * (0.35 + p * 0.35);
    const dx = fx.x + Math.cos(a) * d;
    const dy = fx.y + Math.sin(a) * d;
    g.circle(dx, dy, 3.6).fill({ color: 0x9ce0ff, alpha: alpha });
  }
}

/** 绿色风吹：沿朝向扫出的流线与旋卷风尾。 */
function drawGust(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const angle = Number(fx.label ?? 0);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const px = -dy;
  const py = dx;
  const p = 1 - alpha;
  const r = fx.radius;
  for (let k = 0; k < 5; k++) {
    const off = (k - 2) * r * 0.24;
    const len = r * (0.85 + p * 0.65);
    const sx = fx.x - dx * len * 0.45 + px * off;
    const sy = fx.y - dy * len * 0.45 + py * off;
    const curl = Math.sin(elapsed * 9 + k * 1.4 + fx.id) * 5;
    const ex = fx.x + dx * len * 0.55 + px * (off + curl);
    const ey = fx.y + dy * len * 0.55 + py * (off + curl);
    const mx = (sx + ex) / 2 + px * (curl * 0.8);
    const my = (sy + ey) / 2 + py * (curl * 0.8);
    g.moveTo(sx, sy).quadraticCurveTo(mx, my, ex, ey)
      .stroke({ width: 5.2 - k * 0.45, color: k % 2 ? 0x2ecb8c : 0x8affd0, alpha });
    const tailR = 5 + (k % 3);
    g.moveTo(ex + Math.cos(angle - 1.7) * tailR, ey + Math.sin(angle - 1.7) * tailR)
      .arc(ex, ey, tailR, angle - 1.7, angle + 1.1)
      .stroke({ width: 2.8, color: 0xe0fff2, alpha: alpha * 0.95 });
  }
  for (let k = 0; k < 5; k++) {
    const t = (p + k * 0.2) % 1;
    const off = (noise(fx.id + k * 3) - 0.5) * r * 1.1;
    const lx = fx.x - dx * r * 0.5 + dx * r * t + px * off;
    const ly = fx.y - dy * r * 0.5 + dy * r * t + py * off;
    g.circle(lx, ly, 3.8).fill({ color: 0xcfffe8, alpha: alpha * 0.95 });
  }
}

/** 绳索捆住：从绊缚机关甩出的麻绳与缠绕敌人身体的交叉绳结。 */
function drawRope(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const tx = fx.x;
  const ty = fx.y;
  const r = Math.max(9, fx.radius);
  if (fx.x2 !== undefined && fx.y2 !== undefined) {
    const mx = (tx + fx.x2) / 2;
    const my = (ty + fx.y2) / 2 - 10;
    g.moveTo(fx.x2, fx.y2).quadraticCurveTo(mx, my, tx, ty)
      .stroke({ width: 7.5, color: 0x5e3415, alpha });
    g.moveTo(fx.x2, fx.y2).quadraticCurveTo(mx, my - 1, tx, ty)
      .stroke({ width: 3, color: 0xf0d28a, alpha });
  }
  const twist = Math.sin(elapsed * 12 + fx.id) * 1.5;
  for (let k = -1; k <= 1; k++) {
    const off = k * 6 + twist;
    g.moveTo(tx - r, ty - r * 0.55 + off)
      .quadraticCurveTo(tx, ty + off * 0.3, tx + r, ty + r * 0.55 + off)
      .stroke({ width: 6.5, color: 0x5e3415, alpha });
    g.moveTo(tx - r, ty + r * 0.55 + off)
      .quadraticCurveTo(tx, ty - off * 0.3, tx + r, ty - r * 0.55 + off)
      .stroke({ width: 6.5, color: 0x7a4620, alpha });
    g.moveTo(tx - r, ty - r * 0.55 + off)
      .quadraticCurveTo(tx, ty + off * 0.3, tx + r, ty + r * 0.55 + off)
      .stroke({ width: 2.2, color: 0xf0d28a, alpha });
  }
  g.poly([tx, ty - 7, tx + 7, ty, tx, ty + 7, tx - 7, ty])
    .fill({ color: 0xf0d28a, alpha })
    .stroke({ width: 2, color: 0x5e3415, alpha });
}

/** 驱斥光幕：朝向正前方的发光屏障与外推气浪。 */
function drawBarrier(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const angle = Number(fx.label ?? 0);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const px = -dy;
  const py = dx;
  const r = fx.radius;
  const p = 1 - alpha;
  const cx = fx.x + dx * r * (0.6 + p * 0.2);
  const cy = fx.y + dy * r * (0.6 + p * 0.2);
  const a0 = angle - 0.95;
  const a1 = angle + 0.95;
  // 三层光幕：外圈柔光、中层青绿屏障、内层亮边
  const arcR = r * 0.95;
  g.moveTo(cx + Math.cos(a0) * arcR, cy + Math.sin(a0) * arcR)
    .arc(cx, cy, arcR, a0, a1).stroke({ width: 18, color: 0x45d99c, alpha: alpha * 0.38 });
  g.moveTo(cx + Math.cos(a0) * arcR, cy + Math.sin(a0) * arcR)
    .arc(cx, cy, arcR, a0, a1).stroke({ width: 10, color: 0x8affd0, alpha: alpha * 0.72 });
  g.moveTo(cx + Math.cos(a0) * arcR, cy + Math.sin(a0) * arcR)
    .arc(cx, cy, arcR, a0, a1).stroke({ width: 3.2, color: 0xf2fff8, alpha });
  // 竖向光柱符纹
  for (let k = 0; k < 6; k++) {
    const a = a0 + (a1 - a0) * (k / 5);
    const wx = cx + Math.cos(a) * arcR;
    const wy = cy + Math.sin(a) * arcR;
    const h = 18 + Math.sin(elapsed * 8 + k) * 4 + p * 8;
    g.moveTo(wx, wy + 5).lineTo(wx, wy - h)
      .stroke({ width: 3, color: 0xd8fff0, alpha: alpha * 0.95 });
    g.poly([wx, wy - h - 5, wx + 4, wy - h, wx, wy - h + 5, wx - 4, wy - h])
      .fill({ color: 0xfff4c4, alpha });
  }
  // 向外推出的风压箭头
  for (let k = -1; k <= 1; k++) {
    const ox = cx + px * k * r * 0.4 + dx * (8 + p * 16);
    const oy = cy + py * k * r * 0.4 + dy * (8 + p * 16);
    g.moveTo(ox - dx * 9 + px * 6.5, oy - dy * 9 + py * 6.5)
      .lineTo(ox + dx * 5, oy + dy * 5)
      .lineTo(ox - dx * 9 - px * 6.5, oy - dy * 9 - py * 6.5)
      .stroke({ width: 3.2, color: 0xcfffe8, alpha });
  }
}

/** 诡雷炸弹爆炸：不规则爆焰、黑烟、弹片与冲击波。 */
function drawBomb(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const p = 1 - alpha;
  const r = fx.radius * (0.55 + p * 0.55);
  const star = (scale: number, color: number, a: number): void => {
    const pts: number[] = [];
    for (let k = 0; k < 20; k++) {
      const ang = k * Math.PI / 10 + elapsed * 0.35 + fx.id;
      const rr = r * scale * (k % 2 ? 0.55 : 1) * (0.88 + 0.12 * Math.sin(k * 2.7 + elapsed * 18));
      pts.push(fx.x + Math.cos(ang) * rr, fx.y + Math.sin(ang) * rr);
    }
    g.poly(pts).fill({ color, alpha: a });
  };
  star(1.15, 0xff5a2b, alpha * 0.65);
  star(0.78, 0xffa63d, alpha * 0.85);
  star(0.46, 0xfff0a8, alpha);
  // 黑烟团
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI * 2 / 6 + elapsed * 0.4;
    const d = r * (0.5 + p * 0.45);
    g.circle(fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d,
      7 + p * 6).fill({ color: 0x50443a, alpha: alpha * 0.55 });
  }
  // 弹片与火星
  for (let k = 0; k < 10; k++) {
    const a = k * Math.PI * 2 / 10 + noise(fx.id + k) * 0.5;
    const d = r * (0.6 + p * 0.85);
    const sx = fx.x + Math.cos(a) * d;
    const sy = fx.y + Math.sin(a) * d;
    g.moveTo(sx - Math.cos(a) * 8, sy - Math.sin(a) * 8)
      .lineTo(sx + Math.cos(a) * 5, sy + Math.sin(a) * 5)
      .stroke({ width: k % 2 ? 3.8 : 2.4, color: k % 2 ? 0x3b322c : 0xffe08a, alpha });
  }
}

/** 玄名场地增益：俯视角正圆八棱旋转符阵 + 向上增益箭头（代表区域攻击增益）。 */
function drawFieldBuff(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const r = fx.radius;
  const rot = elapsed * 0.9 + fx.id * 0.2;
  const poly = (sides: number, rad: number, offset: number, width: number, color: number, a: number): void => {
    const pts: number[] = [];
    for (let k = 0; k < sides; k++) {
      const ang = offset + k * Math.PI * 2 / sides;
      pts.push(fx.x + Math.cos(ang) * rad, fx.y + Math.sin(ang) * rad);
    }
    g.poly(pts).stroke({ width, color, alpha: a });
  };
  g.circle(fx.x, fx.y, r).fill({ color: 0xe6b84c, alpha: alpha * 0.15 });
  poly(8, r, rot, 3.4, 0xf2b729, alpha * 0.95);
  poly(4, r * 0.72, -rot * 1.3, 2.8, 0xa86bff, alpha * 0.9);
  for (let k = 0; k < 4; k++) {
    const a = rot + k * Math.PI / 2;
    g.moveTo(fx.x + Math.cos(a) * r * 0.78, fx.y + Math.sin(a) * r * 0.78)
      .arc(fx.x, fx.y, r * 0.78, a, a + 0.55)
      .stroke({ width: 3, color: k % 2 ? 0xffd166 : 0xc79bff, alpha: alpha * 0.92 });
  }
  // 向上箭头：区域攻击 buff 增益
  const count = 7;
  for (let k = 0; k < count; k++) {
    const a = k * Math.PI * 2 / count + 0.35;
    const d = r * (0.4 + (k % 3) * 0.2);
    const phase = (elapsed * 0.7 + k / count) % 1;
    const aAlpha = alpha * (0.35 + 0.6 * Math.sin(phase * Math.PI));
    drawUpArrow(g, fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d - phase * 24,
      9 + (k % 2), 17 + (k % 2) * 2,
      k % 2 ? 0xffe07a : 0x8affb0, aAlpha, 0xfff8d6);
  }
  drawUpArrow(g, fx.x, fx.y - 24 - Math.sin(elapsed * 2.5) * 3, 12, 22,
    0x8affb0, alpha * 0.95, 0xfff8d6);
  for (let k = 0; k < 5; k++) {
    const seed = fx.id * 5 + k;
    const a = noise(seed) * Math.PI * 2 + elapsed * 0.6;
    const d = r * (0.2 + noise(seed + 1) * 0.55);
    const lift = ((elapsed * 18 + k * 11 + fx.id * 3) % 26);
    g.circle(fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d - lift, 2.8)
      .fill({ color: k % 2 ? 0xffe9a8 : 0xd8b6ff, alpha: alpha * (1 - lift / 30) });
  }
}

/** 绘制实心向上箭头：尖端朝上，代表区域增益 / 数值上升。 */
function drawUpArrow(
  g: Graphics, cx: number, baseY: number, width: number, height: number,
  color: number, alpha: number, outline: number,
): void {
  const halfW = width / 2;
  const stemW = width * 0.38;
  const headH = height * 0.48;
  g.poly([
    cx, baseY - height,
    cx + halfW, baseY - height + headH,
    cx + stemW, baseY - height + headH,
    cx + stemW, baseY,
    cx - stemW, baseY,
    cx - stemW, baseY - height + headH,
    cx - halfW, baseY - height + headH,
  ]).fill({ color, alpha }).stroke({ width: 1, color: outline, alpha: alpha * 0.9 });
}

/** 善利货币特效：金币沿弧线汇入机关，配合绿金旋转花瓣光环。 */
function drawCollect(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const fromX = fx.x;
  const fromY = fx.y;
  const toX = fx.x2 ?? fx.x;
  const toY = fx.y2 ?? fx.y;
  const linked = Math.hypot(toX - fromX, toY - fromY) > 4;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  const p = 1 - alpha;
  const r = fx.radius;

  // 俯视角正圆柔光 + 旋转花瓣光环与弧段（粒子数量减半）
  g.circle(toX, toY, Math.max(18, r)).fill({ color: 0x8affb0, alpha: alpha * 0.12 });
  for (let k = 0; k < 4; k++) {
    const a = elapsed * 1.1 + k * Math.PI / 2 + fx.id;
    const cx = toX + Math.cos(a) * r * 0.62;
    const cy = toY + Math.sin(a) * r * 0.62;
    g.ellipse(cx, cy, 7, 3.5).fill({ color: 0x8affb0, alpha: alpha * 0.42 });
  }
  for (let k = 0; k < 2; k++) {
    const a = -elapsed * 1.4 + k * Math.PI;
    g.moveTo(toX + Math.cos(a) * r * 0.72, toY + Math.sin(a) * r * 0.72)
      .arc(toX, toY, r * 0.72, a, a + 0.5)
      .stroke({ width: 3, color: 0xffe9a8, alpha: alpha * 0.9 });
  }
  // 金币回吸粒子
  const count = fx.upgraded ? 4 : 3;
  for (let k = 0; k < count; k++) {
    const t = (p + k / count) % 1;
    const swirl = Math.sin(t * Math.PI) * (linked ? 10 : 5);
    const side = k % 2 ? 1 : -1;
    let cx: number;
    let cy: number;
    if (linked) {
      cx = fromX + dx * t + px * swirl * side;
      cy = fromY + dy * t + py * swirl * side - Math.sin(t * Math.PI) * 10;
    } else {
      const a = elapsed * 2 + k * Math.PI * 2 / count;
      cx = toX + Math.cos(a) * r * (1 - t) * 0.85;
      cy = toY + Math.sin(a) * r * (1 - t) * 0.85;
    }
    g.circle(cx, cy, 5.4 - t * 1.2)
      .fill({ color: 0xffc436, alpha: alpha })
      .stroke({ width: 1.6, color: 0xfff8d6, alpha: alpha * 0.98 });
  }
}

/** 物理弩箭命中：金属火星与尘土，不使用圆环。 */
function drawSpark(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const r = fx.radius;
  for (let k = 0; k < 9; k++) {
    const a = k * Math.PI * 2 / 9 + noise(fx.id + k) + elapsed * 0.6;
    const d0 = r * 0.18;
    const d1 = r * (0.72 + (1 - alpha) * 0.65);
    g.moveTo(fx.x + Math.cos(a) * d0, fx.y + Math.sin(a) * d0)
      .lineTo(fx.x + Math.cos(a) * d1, fx.y + Math.sin(a) * d1)
      .stroke({ width: k % 2 ? 3.6 : 2.2, color: k % 2 ? 0xfff4c4 : 0xd8dee9, alpha });
  }
  g.circle(fx.x, fx.y, r * 0.42).fill({ color: 0xc7ad84, alpha: alpha * 0.5 });
}

/** 阵枢恢复：绿色扩散光环与上升光点（单层描边，避免同心靶心圆环）。 */
function drawCoreRestore(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const progress = 1 - alpha;
  const r = fx.radius * (0.55 + progress * 0.75);
  g.circle(fx.x, fx.y, r).fill({ color: 0x79cc4b, alpha: alpha * 0.14 });
  g.circle(fx.x, fx.y, r).stroke({ width: 3.2, color: 0x9dff7a, alpha: alpha * 0.85 });
  for (let k = 0; k < 4; k++) {
    const a = elapsed * 1.4 + k * Math.PI / 2 + fx.id;
    const lift = progress * (18 + (k % 2) * 6);
    g.circle(
      fx.x + Math.cos(a) * r * 0.62,
      fx.y + Math.sin(a) * r * 0.62 - lift,
      3.2 - progress * 1.2,
    ).fill({ color: k % 2 ? 0xeaffd0 : 0x8affb0, alpha: alpha * 0.9 });
  }
}

/** 飞火乱星：热焰弹自天而降，约 0.04s 极短坠落即触地（与即时伤害对齐），随后星形爆裂。 */
function drawMeteorFire(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const p = 1 - alpha;
  const fall = Math.min(1, p / 0.14);
  const bx = fx.x + 26 * (1 - fall);
  const by = fx.y - 130 * (1 - fall);
  if (fall < 1) {
    for (let k = 1; k <= 6; k++) {
      const t = Math.max(0, fall - k * 0.065);
      const tx = fx.x + 26 * (1 - t);
      const ty = fx.y - 130 * (1 - t);
      g.circle(tx, ty, 9 - k * 1.1)
        .fill({ color: k % 2 ? 0xff9a3c : 0xff4e1f, alpha: alpha * 0.8 * (1 - k / 7) });
    }
    g.circle(bx, by, 12).fill({ color: 0xff6b2b, alpha: 0.95 })
      .stroke({ width: 2.6, color: 0xffd166, alpha });
    g.circle(bx - 2, by - 2, 6).fill({ color: 0xfff4c4, alpha });
    g.circle(fx.x, fx.y, fx.radius * 0.5).fill({ color: 0xff6b2b, alpha: 0.18 * fall });
  }
  if (p >= 0.12) {
    const burst = Math.min(1, (p - 0.12) / 0.88);
    const r = fx.radius * (0.35 + burst * 0.85);
    const star = (scale: number, color: number, a: number): void => {
      const pts: number[] = [];
      for (let k = 0; k < 18; k++) {
        const ang = k * Math.PI / 9 + elapsed * 0.6 + fx.id;
        const rr = r * scale * (k % 2 ? 0.55 : 1) * (0.88 + 0.12 * noise(fx.id + k));
        pts.push(fx.x + Math.cos(ang) * rr, fx.y + Math.sin(ang) * rr);
      }
      g.poly(pts).fill({ color, alpha: a });
    };
    star(1.05, 0xff5a1f, alpha * 0.72);
    star(0.62, 0xffd166, alpha * 0.92);
    for (let k = 0; k < 2; k++) {
      const a = elapsed * 1.5 + k * Math.PI + fx.id * 0.2;
      waveArc(g, fx.x, fx.y, r * 1.06, a, 2.0, 3.4, 0xffd166, alpha * 0.78);
    }
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI * 2 / 8 + noise(fx.id + k) * 0.4;
      const d = r * (0.6 + burst * 0.7);
      g.circle(fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d, 2.6 + noise(fx.id + k + 3) * 2)
        .fill({ color: k % 2 ? 0xffe07a : 0xff7a3d, alpha });
    }
  }
}

/** 瞳瞳如火：液态火命中铺开的不规则熔岩涟漪与窜起火舌。 */
function drawLiquidFireSpread(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const p = 1 - alpha;
  const r = fx.radius * (0.4 + p * 0.7);
  const pts: number[] = [];
  for (let k = 0; k < 14; k++) {
    const a = k * Math.PI * 2 / 14 + fx.id * 0.2;
    const rr = r * (0.82 + 0.14 * Math.sin(elapsed * 4 + k + fx.id) + 0.08 * noise(fx.id + k));
    pts.push(fx.x + Math.cos(a) * rr, fx.y + Math.sin(a) * rr);
  }
  g.poly(pts).fill({ color: 0xff5a1f, alpha: alpha * 0.55 })
    .stroke({ width: 3, color: 0xffd166, alpha: alpha * 0.85 });
  for (let k = 0; k < 7; k++) {
    const a = k * Math.PI * 2 / 7 + elapsed * 0.6 + fx.id;
    const d = r * (0.25 + noise(fx.id + k) * 0.48);
    const bx = fx.x + Math.cos(a) * d;
    const by = fx.y + Math.sin(a) * d;
    const h = 14 + r * 0.5 + Math.sin(elapsed * 16 + k * 2) * 4;
    g.moveTo(bx - 5, by + 3)
      .quadraticCurveTo(bx + Math.sin(elapsed * 10 + k) * 4, by - h * 0.55, bx, by - h)
      .quadraticCurveTo(bx + 6, by - h * 0.4, bx + 5, by + 3)
      .fill({ color: k % 2 ? 0xff8b2c : 0xff5a1f, alpha });
  }
}

/** 初听珠雹：霜灭矢双矢齐发、冰晶尾迹与命中六角冰花。 */
function drawFrostBolt(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const x2 = fx.x2 ?? fx.x + 40;
  const y2 = fx.y2 ?? fx.y;
  const dx = x2 - fx.x;
  const dy = y2 - fx.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const p = 1 - alpha;
  const t = Math.min(1, p * 1.35);
  for (const side of [-1, 1]) {
    const off = side * 7;
    const hx = fx.x + dx * t + px * off;
    const hy = fx.y + dy * t + py * off;
    const tx = hx - ux * 34;
    const ty = hy - uy * 34;
    g.poly([
      hx + ux * 15, hy + uy * 15,
      hx + px * 6.5, hy + py * 6.5,
      tx, ty,
      hx - px * 6.5, hy - py * 6.5,
    ]).fill({ color: 0xe8fcff, alpha })
      .stroke({ width: 2.2, color: 0x3aa6cc, alpha });
    for (let s = 1; s <= 3; s++) {
      const cx = hx - ux * (18 + s * 12);
      const cy = hy - uy * (18 + s * 12);
      const sz = 5 - s * 0.8;
      g.poly([cx, cy - sz * 1.5, cx + sz, cy, cx, cy + sz * 1.5, cx - sz, cy])
        .fill({ color: 0x9befff, alpha: alpha * (0.8 - s * 0.15) });
    }
  }
  if (p > 0.5) {
    const s = 7 + (p - 0.5) * 18;
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3 + elapsed * 0.5 + fx.id;
      g.moveTo(x2, y2)
        .lineTo(x2 + Math.cos(a) * s, y2 + Math.sin(a) * s)
        .stroke({ width: 2.6, color: 0xdff8ff, alpha: alpha * 0.9 });
    }
  }
}

/** 寒雾隐楼：冰雾释放瞬间向外翻涌的青白雾团与冰晶棱片。 */
function drawFrostMist(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const p = 1 - alpha;
  const r = fx.radius * (0.45 + p * 0.65);
  g.circle(fx.x, fx.y, r).fill({ color: 0x9befff, alpha: alpha * 0.18 });
  for (let k = 0; k < 9; k++) {
    const a = k * Math.PI * 2 / 9 + elapsed * 0.4 + fx.id * 0.3;
    const d = r * (0.25 + noise(fx.id + k) * 0.52);
    g.circle(fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d, r * 0.25)
      .fill({ color: k % 2 ? 0xdff8ff : 0x9be8ff, alpha: alpha * 0.34 });
  }
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI * 2 / 6 + elapsed * 0.8;
    const d = r * (0.4 + p * 0.4);
    const cx = fx.x + Math.cos(a) * d;
    const cy = fx.y + Math.sin(a) * d;
    const s = 5 + p * 3;
    g.poly([cx, cy - s * 1.5, cx + s * 0.7, cy, cx, cy + s * 1.5, cx - s * 0.7, cy])
      .fill({ color: 0xf2fdff, alpha })
      .stroke({ width: 1.6, color: 0x3aa6cc, alpha: alpha * 0.9 });
  }
}

/** 细裁春风：大风刃弯月刀光与扫出的强风弧线（明显大于基础风住尘香）。 */
function drawWindBlade(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const ang = Number(fx.label ?? 0);
  const p = 1 - alpha;
  const reach = fx.radius * (0.3 + p * 0.75);
  const cx = fx.x + Math.cos(ang) * reach * 0.55;
  const cy = fx.y + Math.sin(ang) * reach * 0.55;
  const r = Math.max(28, fx.radius * 0.42);
  const a0 = ang - 1.05;
  const a1 = ang + 1.05;
  g.moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r)
    .arc(cx, cy, r, a0, a1)
    .quadraticCurveTo(
      cx + Math.cos(ang) * r * 0.2, cy + Math.sin(ang) * r * 0.2,
      cx + Math.cos(a0) * r, cy + Math.sin(a0) * r,
    )
    .fill({ color: 0x2ecb8c, alpha: alpha * 0.82 })
    .stroke({ width: 3.2, color: 0xd8fff0, alpha });
  for (let k = 0; k < 3; k++) {
    const a = ang - 0.85 + k * 0.18 + elapsed * 0.6;
    waveArc(g, cx, cy, r * (1.16 + k * 0.2), a, 1.7, 4.4 - k * 0.7,
      k === 1 ? 0xffffff : 0x8affd0, alpha * (0.9 - k * 0.16));
  }
}

/** 潜潮漩洑：敌人位置水爆喷发（水柱、放射水刺与带缺口水浪弧）。 */
function drawWaterBurst(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const p = 1 - alpha;
  const r = fx.radius * (0.42 + p * 0.72);
  const peak = 22 + r * 0.62;
  g.poly([
    fx.x - r * 0.36, fx.y,
    fx.x - r * 0.12, fx.y - peak * 0.75,
    fx.x, fx.y - peak,
    fx.x + r * 0.15, fx.y - peak * 0.62,
    fx.x + r * 0.36, fx.y,
  ]).fill({ color: 0x5cc2ff, alpha: alpha * 0.92 })
    .stroke({ width: 2.4, color: 0xd8f6ff, alpha });
  for (let k = 0; k < 7; k++) {
    const a = k * Math.PI * 2 / 7 + elapsed * 0.6 + fx.id;
    const d = r * (0.72 + noise(fx.id + k) * 0.36);
    const ex = fx.x + Math.cos(a) * d;
    const ey = fx.y + Math.sin(a) * d;
    g.moveTo(fx.x + Math.cos(a) * r * 0.18, fx.y + Math.sin(a) * r * 0.18)
      .lineTo(ex, ey)
      .stroke({ width: k % 2 ? 3.2 : 4.4, color: k % 2 ? 0xd8f6ff : 0x2ea6ff, alpha });
    g.circle(ex, ey, 3.6).fill({ color: 0xd8f6ff, alpha });
  }
  for (let k = 0; k < 2; k++) {
    const a = elapsed * 1.6 + k * Math.PI + fx.id * 0.25;
    waveArc(g, fx.x, fx.y, r * 0.95, a, 2.1, 3.8, 0x2ea6ff, alpha * 0.82);
  }
}

/** 天旋雷动 / 云雷布泽：自天而降的紫白神霄雷柱与落点电光碎屑。 */
function drawDivineThunder(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const sx = fx.x + Math.sin(elapsed * 2 + fx.id) * 6;
  const sy = fx.y - 130;
  const pts: Array<[number, number]> = [[sx, sy]];
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    const j = Math.sin(elapsed * 52 + i * 3.7 + fx.id) * 10;
    pts.push([sx + (fx.x - sx) * t + j, sy + (fx.y - sy) * t]);
  }
  pts.push([fx.x, fx.y]);
  const strokePts = (width: number, color: number, a: number): void => {
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.stroke({ width, color, alpha: a });
  };
  strokePts(20, 0x7b3fff, alpha * 0.45);
  strokePts(8, 0xd9b8ff, alpha);
  strokePts(3.5, 0xffffff, alpha);
  for (let k = 0; k < 4; k++) {
    const i = 1 + k * 2;
    const [bx, by] = pts[Math.min(i, pts.length - 1)];
    const ang = (k % 2 ? 0.85 : -0.85) + Math.PI / 2;
    const fork = Math.sin(elapsed * 38 + k * 4 + fx.id) * 9;
    g.moveTo(bx, by)
      .lineTo(bx + Math.cos(ang) * 16 + fork * 0.4, by + Math.sin(ang) * 12)
      .lineTo(bx + Math.cos(ang) * 28, by + Math.sin(ang) * 22)
      .stroke({ width: 2.6, color: 0xe6d0ff, alpha: alpha * 0.95 });
  }
  for (let k = 0; k < 7; k++) {
    const a = k * Math.PI * 2 / 7 + elapsed * 2;
    const d = 8 + (1 - alpha) * 24;
    g.moveTo(fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d)
      .lineTo(fx.x + Math.cos(a) * (d + 8), fx.y + Math.sin(a) * (d + 8))
      .stroke({ width: 2.6, color: 0xf4e6ff, alpha });
  }
}

/** 水似侬愁：内在浪潮每 2s 内爆，水环向内收缩并伴上涌水花。 */
function drawInnerTideBurst(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const p = 1 - alpha;
  const r = fx.radius * (1.15 - p * 0.72);
  for (let k = 0; k < 3; k++) {
    const a = elapsed * 2 + k * 2.1 + fx.id * 0.25;
    waveArc(g, fx.x, fx.y, r * (1 - k * 0.17), a, 1.85, 3.6 - k * 0.6,
      k === 1 ? 0xd8f6ff : 0x2ea6ff, alpha * (0.92 - k * 0.15));
  }
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI * 2 / 6 + elapsed * 1.5;
    const d = (1 - p) * fx.radius * 0.72;
    g.circle(fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d - p * 14, 3.4)
      .fill({ color: k % 2 ? 0xd8f6ff : 0x62c6ff, alpha });
  }
}

/** 战斗反馈特效：定向枪口、水流喷射、电弧、各元素命中、绳缚、光幕、爆炸与场地增益。 */
export function drawEffect(
  g: Graphics, fx: RuntimeEffect, col: number, alpha: number, elapsed: number,
): void {
  switch (fx.kind) {
    case 'coreRestore': drawCoreRestore(g, fx, alpha, elapsed); return;
    case 'flame': drawFlame(g, fx, alpha, elapsed); return;
    case 'arc': drawElectricArc(g, fx, alpha, elapsed); return;
    case 'frost': drawFrost(g, fx, alpha, elapsed); return;
    case 'ripple': drawRipple(g, fx, alpha, elapsed); return;
    case 'gust': drawGust(g, fx, alpha, elapsed); return;
    case 'rope': drawRope(g, fx, alpha, elapsed); return;
    case 'barrier': drawBarrier(g, fx, alpha, elapsed); return;
    case 'bomb': drawBomb(g, fx, alpha, elapsed); return;
    case 'fieldBuff': drawFieldBuff(g, fx, alpha, elapsed); return;
    case 'collect': drawCollect(g, fx, alpha, elapsed); return;
    case 'spark': drawSpark(g, fx, alpha, elapsed); return;
    case 'meteorFire': drawMeteorFire(g, fx, alpha, elapsed); return;
    case 'liquidFire': drawLiquidFireSpread(g, fx, alpha, elapsed); return;
    case 'frostBolt': drawFrostBolt(g, fx, alpha, elapsed); return;
    case 'frostMist': drawFrostMist(g, fx, alpha, elapsed); return;
    case 'windBlade': drawWindBlade(g, fx, alpha, elapsed); return;
    case 'waterBurst': drawWaterBurst(g, fx, alpha, elapsed); return;
    case 'divineThunder': drawDivineThunder(g, fx, alpha, elapsed); return;
    case 'innerTideBurst': drawInnerTideBurst(g, fx, alpha, elapsed); return;
    case 'jet': {
      // 镜水自波：喷射水流带 + 沿途水花
      const x2 = fx.x2 ?? fx.x;
      const y2 = fx.y2 ?? fx.y;
      const dx = x2 - fx.x;
      const dy = y2 - fx.y;
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len;
      const py = dx / len;
      const w = Math.max(4, fx.radius);
      for (let k = 0; k < 3; k++) {
        const off = (k - 1) * w * 0.55;
        const sway = Math.sin(elapsed * 20 + k * 2 + fx.id) * 4;
        g.moveTo(fx.x + px * off * 0.35, fx.y + py * off * 0.35)
          .quadraticCurveTo((fx.x + x2) / 2 + px * (off + sway), (fx.y + y2) / 2 + py * (off + sway), x2 + px * off, y2 + py * off)
          .stroke({ width: 5.4 - k * 1, color: k === 1 ? 0xd8f6ff : 0x2ea6ff, alpha });
      }
      for (let k = 0; k < 4; k++) {
        const t = (k + 0.5) / 4;
        g.circle(fx.x + dx * t + px * Math.sin(elapsed * 14 + k) * 5,
          fx.y + dy * t + py * Math.sin(elapsed * 14 + k) * 5, 3.2)
          .fill({ color: 0xd8f6ff, alpha: alpha * 0.95 });
      }
      return;
    }
    case 'rune': {
      // 集中标记：旋转菱形符印（非靶环）
      const rot = elapsed * 2 + fx.id;
      const r = fx.radius * (0.85 + (1 - alpha) * 0.3);
      const pts: number[] = [];
      for (let k = 0; k < 4; k++) {
        const a = rot + k * Math.PI / 2;
        pts.push(fx.x + Math.cos(a) * r, fx.y + Math.sin(a) * r);
      }
      g.poly(pts).stroke({ width: 3.4, color: 0xffd166, alpha });
      return;
    }
    case 'muzzle': {
      // 枪口定向焰光/电芒，不再画圆形准星
      const ang = Number(fx.label ?? 0);
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const px = -dy;
      const py = dx;
      const len = fx.radius * (0.95 + (1 - alpha) * 0.65) * (fx.upgraded ? 1.3 : 1);
      g.circle(fx.x + dx * 6, fx.y + dy * 6, 11)
        .fill({ color: col, alpha: alpha * 0.5 });
      for (let k = -1; k <= 1; k++) {
        const off = k * 6;
        g.moveTo(fx.x + dx * 7 + px * off * 0.5, fx.y + dy * 7 + py * off * 0.5)
          .quadraticCurveTo(fx.x + dx * len * 0.6 + px * off, fx.y + dy * len * 0.6 + py * off,
            fx.x + dx * len + px * off * 0.6, fx.y + dy * len + py * off * 0.6)
          .stroke({ width: k === 0 ? 4.5 : 2.8, color: k === 0 ? 0xfff4d6 : col, alpha });
      }
      return;
    }
    case 'beam': {
      // 兼容旧调用：粗能量束（无准星环）
      drawElectricArc(g, { ...fx, kind: 'arc' }, alpha, elapsed);
      return;
    }
    case 'link': {
      // 玄名增益到达受强化机关：仅绘制汇聚光点，不画跨屏连线
      const x2 = fx.x2 ?? fx.x;
      const y2 = fx.y2 ?? fx.y;
      const rot = elapsed * 2.4 + fx.id;
      for (let k = 0; k < 3; k++) {
        const a = rot + k * Math.PI * 2 / 3;
        const d = 14 + (1 - alpha) * 10;
        g.circle(x2 + Math.cos(a) * d, y2 + Math.sin(a) * d, 3.6)
          .fill({ color: k % 2 ? 0xffe07a : 0xfff4c4, alpha });
      }
      return;
    }
    case 'ringPulse':
    case 'hit':
    case 'burst':
    case 'vortex':
    case 'lightning':
    case 'eruption':
    case 'vine':
    case 'wave':
    case 'aura':
    case 'explosion': {
      // 旧效果兜底统一映射到对应元素专属表现，避免残留靶心圆环
      const map: Partial<Record<typeof fx.kind, RuntimeEffect['kind']>> = {
        hit: 'spark', burst: 'spark', vortex: 'gust', lightning: 'arc',
        eruption: fx.element === 'cryo' ? 'frost' : 'flame',
        vine: 'rope', wave: 'barrier', explosion: 'bomb',
        aura: fx.element === 'pyro' ? 'flame' : fx.element === 'hydro' ? 'ripple'
          : fx.element === 'cryo' ? 'frost' : fx.element === 'electro' ? 'arc'
            : fx.element === 'anemo' ? 'gust' : 'fieldBuff',
      };
      drawEffect(g, { ...fx, kind: map[fx.kind] ?? 'spark' }, col, alpha, elapsed);
      return;
    }
    default: return;
  }
}

/** 善利/玄名常驻法阵、可旋转朝向扇面与蓄力气泡。 */
export function drawTowerAura(
  g: Graphics, t: RuntimeTower, def: TowerEntry, elapsed: number, range: number,
): void {
  const rot = elapsed * 0.8;
  if (def.id === 'collect') {
    // 善利：俯视角正圆货币范围 + 旋转金币与绿金弧段
    g.circle(t.x, t.y, range)
      .fill({ color: 0x6fe6a8, alpha: 0.1 })
      .stroke({ width: 2, color: 0xb8ffbe, alpha: 0.72 });
    for (let k = 0; k < 4; k++) {
      const a = rot + k * Math.PI / 2;
      const px = t.x + Math.cos(a) * range * 0.82;
      const py = t.y + Math.sin(a) * range * 0.82;
      g.poly([px, py - 5, px + 5, py, px, py + 5, px - 5, py])
        .fill({ color: 0xffc436, alpha: 0.95 })
        .stroke({ width: 1, color: 0xfff8d6, alpha: 0.92 });
    }
    for (let k = 0; k < 3; k++) {
      const a = -rot * 1.4 + k * Math.PI * 2 / 3;
      g.moveTo(t.x + Math.cos(a) * range * 0.65, t.y + Math.sin(a) * range * 0.65)
        .arc(t.x, t.y, range * 0.65, a, a + 0.42)
        .stroke({ width: 3.2, color: 0xffe9a8, alpha: 0.9 });
    }
    for (let k = 0; k < 3; k++) {
      const phase = (elapsed * 0.75 + k / 3) % 1;
      const a = rot + k * Math.PI * 2 / 3;
      const d = range * (0.85 - phase * 0.7);
      g.circle(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, 4.2)
        .fill({ color: 0xffc436, alpha: 0.95 })
        .stroke({ width: 1.1, color: 0xfff8d6, alpha: 0.98 });
    }
  } else if (def.id === 'amplify') {
    // 玄名：当前八棱旋转符阵 + 向上箭头（区域攻击增益）
    const pts: number[] = [];
    for (let k = 0; k < 8; k++) {
      const a = rot * 0.5 + k * Math.PI / 4;
      pts.push(t.x + Math.cos(a) * range, t.y + Math.sin(a) * range);
    }
    g.poly(pts).fill({ color: 0xe6b84c, alpha: 0.07 })
      .stroke({ width: 2, color: 0xffd166, alpha: 0.72 });
    g.moveTo(t.x + Math.cos(rot) * range * 0.78, t.y + Math.sin(rot) * range * 0.78)
      .arc(t.x, t.y, range * 0.78, rot, rot + 1.3)
      .stroke({ width: 2.8, color: 0xffd166, alpha: 0.85 });
    g.moveTo(t.x + Math.cos(rot + Math.PI) * range * 0.78, t.y + Math.sin(rot + Math.PI) * range * 0.78)
      .arc(t.x, t.y, range * 0.78, rot + Math.PI, rot + Math.PI + 1.3)
      .stroke({ width: 2.8, color: 0xc79bff, alpha: 0.8 });
    const count = 7;
    for (let k = 0; k < count; k++) {
      const a = k * Math.PI * 2 / count + 0.35;
      const d = range * (0.4 + (k % 3) * 0.2);
      const ax = t.x + Math.cos(a) * d + Math.sin(elapsed * 2 + k) * 1.5;
      const ay = t.y + Math.sin(a) * d;
      const phase = (elapsed * 0.7 + k / count) % 1;
      const aAlpha = 0.35 + 0.6 * Math.sin(phase * Math.PI);
      drawUpArrow(g, ax, ay - phase * 24, 9 + (k % 2), 17 + (k % 2) * 2,
        k % 2 ? 0xffe07a : 0x8affb0, aAlpha, 0xfff8d6);
    }
    // 机关上方一枚主箭头，强调区域 buff 增益
    drawUpArrow(g, t.x, t.y - 24 - Math.sin(elapsed * 2.5) * 3, 12, 22,
      0x8affb0, 0.95, 0xfff8d6);
    for (let k = 0; k < 6; k++) {
      const a = rot + k * Math.PI / 3;
      const lift = (elapsed * 18 + k * 9) % 28;
      g.circle(t.x + Math.cos(a) * range * 0.55, t.y + Math.sin(a) * range * 0.55 - lift, 2.8)
        .fill({ color: k % 2 ? 0xffe9a8 : 0xd8b6ff, alpha: 0.9 * (1 - lift / 32) });
    }
  } else if (def.rotatable) {
    // 风住尘香 / 驱斥：朝向扇面预览，与击退/驱斥角度一致
    const half = def.id === 'wind' ? 0.45 : 0.95;
    const reach = Math.min(range, def.id === 'wind' ? 70 : 58);
    g.moveTo(t.x, t.y).arc(t.x, t.y, reach, t.rotation - half, t.rotation + half)
      .fill({ color: 0x5fe0b0, alpha: 0.2 });
    g.moveTo(t.x + Math.cos(t.rotation - half) * reach, t.y + Math.sin(t.rotation - half) * reach)
      .arc(t.x, t.y, reach, t.rotation - half, t.rotation + half)
      .stroke({ width: 2.6, color: 0xcfffe8, alpha: 0.9 });
    if (def.id === 'repel') {
      // 驱斥前方光幕预览
      const cx = t.x + Math.cos(t.rotation) * reach * 0.7;
      const cy = t.y + Math.sin(t.rotation) * reach * 0.7;
      g.moveTo(cx + Math.cos(t.rotation - 0.9) * reach * 0.9, cy + Math.sin(t.rotation - 0.9) * reach * 0.9)
        .arc(cx, cy, reach * 0.9, t.rotation - 0.9, t.rotation + 0.9)
        .stroke({ width: 3.6, color: 0x8affd0, alpha: 0.78 });
    }
  }
  // 蓄力状态可视化：雷使巡行蓄雷 / 风住尘香待机蓄力
  if (t.chargeStacks > 0) {
    for (let k = 0; k < Math.min(5, t.chargeStacks); k++) {
      const a = -Math.PI / 2 + k * 0.5;
      g.circle(t.x + Math.cos(a) * 21, t.y + Math.sin(a) * 21, 2.4)
        .fill({ color: 0xe6c6ff, alpha: 0.9 });
    }
  }
  if (t.idleChargeStacks > 0) {
    for (let k = 0; k < Math.min(3, t.idleChargeStacks); k++) {
      const a = rot + k * Math.PI * 2 / 3;
      g.circle(t.x + Math.cos(a) * 22, t.y + Math.sin(a) * 22, 4)
        .fill({ color: 0xd8fff0, alpha: 0.85 })
        .stroke({ width: 1.2, color: 0x5fe0b0 });
    }
  }
}

/** 长 CD 机关静默状态：半透明黑色扇形（满冷却时为整圆）逆时针递减表示剩余冷却。 */
export function drawTowerSilence(g: Graphics, t: RuntimeTower): void {
  const ratio = t.cooldownMax > 0
    ? Math.max(0, Math.min(1, t.cooldown / t.cooldownMax)) : 0;
  if (ratio <= 0) return;
  const r = 15;
  // 从 12 点方向逆时针展开，随剩余冷却减少而逆时针收窄
  const start = -Math.PI / 2;
  const end = start - Math.PI * 2 * ratio;
  g.moveTo(t.x, t.y)
    .lineTo(t.x + Math.cos(start) * r, t.y + Math.sin(start) * r)
    .arc(t.x, t.y, r, start, end, true)
    .closePath()
    .fill({ color: 0x000000, alpha: 0.55 });
}
