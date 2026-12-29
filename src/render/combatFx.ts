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

/** 压扁的地面透视波纹弧（保留缺口，避免同心靶心圆）。 */
function waveArc(
  g: Graphics, cx: number, cy: number, rx: number, ry: number,
  a0: number, sweep: number, width: number, color: number, alpha: number,
): void {
  const seg = 12;
  g.moveTo(cx + Math.cos(a0) * rx, cy + Math.sin(a0) * ry);
  for (let i = 1; i <= seg; i++) {
    const a = a0 + sweep * (i / seg);
    g.lineTo(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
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
      // 震弩：细长弩箭 + 金属箭头 + 尾羽 + 破空线
      g.moveTo(p.x - dx * 16, p.y - dy * 16)
        .lineTo(p.x + dx * 8, p.y + dy * 8)
        .stroke({ width: 2, color: 0x8c5a2b, alpha: 0.9 });
      g.poly([
        p.x + dx * 12, p.y + dy * 12,
        p.x - dx * 3 + px * 3.5, p.y - dy * 3 + py * 3.5,
        p.x - dx * 3 - px * 3.5, p.y - dy * 3 - py * 3.5,
      ]).fill(0xeef3f8).stroke({ width: 1.2, color: 0x8a9bb0 });
      g.moveTo(p.x - dx * 12, p.y - dy * 12)
        .lineTo(p.x - dx * 16 + px * 4, p.y - dy * 16 + py * 4)
        .moveTo(p.x - dx * 12, p.y - dy * 12)
        .lineTo(p.x - dx * 16 - px * 4, p.y - dy * 16 - py * 4)
        .stroke({ width: 1.4, color: 0xd8dee9, alpha: 0.9 });
      g.moveTo(p.x - dx * 22, p.y - dy * 22)
        .lineTo(p.x - dx * 8, p.y - dy * 8)
        .stroke({ width: 1, color: 0xffffff, alpha: 0.45 });
      break;
    }
    case 'ice': {
      // 鲛冰万华：六棱霜晶 + 冰雾尾迹
      for (let i = 1; i <= 4; i++) {
        const bx = p.x - dx * (7 + i * 5);
        const by = p.y - dy * (7 + i * 5);
        g.ellipse(bx, by, 5 - i * 0.7, 3 - i * 0.4)
          .fill({ color: 0xc9f4ff, alpha: 0.42 - i * 0.07 });
      }
      g.poly([
        p.x + dx * 11, p.y + dy * 11,
        p.x + px * 5, p.y + py * 5,
        p.x - dx * 8, p.y - dy * 8,
        p.x - px * 5, p.y - py * 5,
      ]).fill(0xdcfaff).stroke({ width: 1.6, color: 0x56b6d8 });
      g.moveTo(p.x - dx * 4, p.y - dy * 4)
        .lineTo(p.x + dx * 8, p.y + dy * 8)
        .stroke({ width: 1.2, color: 0xffffff, alpha: 0.95 });
      break;
    }
    case 'fan': {
      // 风住尘香：绿色弧形风刃 + 双旋流线
      const ang = Math.atan2(dy, dx);
      g.arc(p.x - dx * 4, p.y - dy * 4, 13, ang - 0.9, ang + 0.9)
        .stroke({ width: 3.4, color: 0x45d99c, alpha: 0.92 });
      g.arc(p.x - dx * 10, p.y - dy * 10, 9, ang - 0.7, ang + 0.7)
        .stroke({ width: 2, color: 0xd8fff0, alpha: 0.8 });
      g.moveTo(nx - px * 4, ny - py * 4)
        .quadraticCurveTo(p.x - dx * 5 + px * 8, p.y - dy * 5 + py * 8, p.x + dx * 4, p.y + dy * 4)
        .stroke({ width: 1.8, color: 0xffffff, alpha: 0.7 });
      break;
    }
    case 'bubble': {
      // 兴波：半透明追踪水泡 + 水滴尾迹
      g.circle(nx, ny, 3.5).fill({ color: col, alpha: 0.45 });
      g.circle(nx - dx * 6, ny - dy * 6, 2).fill({ color: col, alpha: 0.3 });
      g.circle(p.x, p.y, 6.5).fill({ color: 0x8fd4ff, alpha: 0.45 })
        .stroke({ width: 1.6, color: 0xffffff, alpha: 0.95 });
      g.circle(p.x - 2, p.y - 2, 2).fill({ color: 0xffffff, alpha: 0.9 });
      break;
    }
    case 'orb': {
      // 滚雷机关：旋转能量团 + 雷弧与金色内核
      const a = elapsed * 9;
      g.circle(p.x, p.y, 9).fill({ color: 0x56307a, alpha: 0.45 })
        .stroke({ width: 2, color: 0xc79bff, alpha: 0.9 });
      g.arc(p.x, p.y, 12, a, a + 2.1).stroke({ width: 2.2, color: 0xffd166, alpha: 0.95 });
      g.arc(p.x, p.y, 12, a + Math.PI, a + Math.PI + 1.8).stroke({ width: 2.2, color: 0xb07bff, alpha: 0.9 });
      g.circle(p.x, p.y, 4).fill(0xfff4c4);
      break;
    }
    default: {
      // 万里焰焰：跳动火舌 + 火星尾穗
      const wobble = Math.sin(elapsed * 18 + p.id) * 2;
      for (let i = 1; i <= 4; i++) {
        const bx = p.x - dx * (7 + i * 5) + px * wobble * (i / 4);
        const by = p.y - dy * (7 + i * 5) + py * wobble * (i / 4);
        g.circle(bx, by, 4.6 - i * 0.7).fill({ color: i % 2 ? 0xff9a3c : 0xff5a2b, alpha: 0.6 - i * 0.09 });
      }
      g.moveTo(p.x - dx * 9 + px * 5, p.y - dy * 9 + py * 5)
        .quadraticCurveTo(p.x + dx * 2 + px * wobble, p.y + dy * 2 + py * wobble, p.x + dx * 10, p.y + dy * 10)
        .quadraticCurveTo(p.x + dx * 2 - px * wobble, p.y + dy * 2 - py * wobble, p.x - dx * 9 - px * 5, p.y - dy * 9 - py * 5)
        .fill({ color: 0xff6b3d, alpha: 0.92 });
      g.circle(p.x - dx * 1, p.y - dy * 1, 3).fill(0xfff2b0);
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
  const main = boltPath(7, 0);
  strokePts(main, 10, 0x8a4dff, alpha * 0.34);
  strokePts(main, 4.6, 0xd9b8ff, alpha * 0.98);
  strokePts(main, 2.2, 0xffffff, alpha);
  // 分叉电弧
  for (let k = 0; k < 3; k++) {
    const i = 2 + k * 2;
    const [bx, by] = main[Math.min(i, main.length - 1)];
    const fork = Math.sin(elapsed * 36 + k * 5 + fx.id) * 12;
    const ang = Math.atan2(dy, dx) + (k % 2 ? 0.85 : -0.85);
    g.moveTo(bx, by)
      .lineTo(bx + Math.cos(ang) * 12 + px * fork * 0.4, by + Math.sin(ang) * 12 + py * fork * 0.4)
      .lineTo(bx + Math.cos(ang) * 20, by + Math.sin(ang) * 20)
      .stroke({ width: 1.5, color: 0xe6d0ff, alpha: alpha * 0.85 });
  }
  // 落点电光碎屑
  for (let k = 0; k < 5; k++) {
    const a = k * Math.PI * 2 / 5 + elapsed * 2;
    const d = 5 + (1 - alpha) * 14;
    g.moveTo(ex + Math.cos(a) * d, ey + Math.sin(a) * d)
      .lineTo(ex + Math.cos(a) * (d + 5), ey + Math.sin(a) * (d + 5))
      .stroke({ width: 1.5, color: 0xf4e6ff, alpha: alpha * 0.9 });
  }
}

/** 火焰灼烧：跳动的火舌、热浪与飞散火星（无任何靶环）。 */
function drawFlame(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const p = 1 - alpha;
  const r = fx.radius * (0.72 + p * 0.4);
  const count = fx.upgraded ? 8 : 6;
  g.ellipse(fx.x, fx.y + 5, r * 0.9, r * 0.4)
    .fill({ color: 0xff6b2b, alpha: alpha * 0.35 });
  for (let k = 0; k < count; k++) {
    const ang = k * Math.PI * 2 / count + elapsed * 1.1 + fx.id * 0.37;
    const bx = fx.x + Math.cos(ang) * r * 0.42;
    const by = fx.y + Math.sin(ang) * r * 0.24;
    const h = (12 + r * 0.85) * (0.72 + 0.28 * Math.sin(elapsed * 15 + k * 1.9 + fx.id));
    const sway = Math.sin(elapsed * 13 + k * 2.3) * 4;
    g.moveTo(bx - 6, by + 3)
      .quadraticCurveTo(bx + sway, by - h * 0.55, bx + sway * 0.4, by - h)
      .quadraticCurveTo(bx + 7, by - h * 0.45, bx + 6, by + 3)
      .fill({ color: k % 2 ? 0xd93b18 : 0xff6f2b, alpha: alpha * 0.96 });
    g.moveTo(bx - 3, by + 2)
      .quadraticCurveTo(bx + sway * 0.35, by - h * 0.46, bx + sway * 0.2, by - h * 0.72)
      .quadraticCurveTo(bx + 3.6, by - h * 0.32, bx + 3, by + 2)
      .fill({ color: 0xffe488, alpha: alpha * 0.98 });
  }
  for (let k = 0; k < 8; k++) {
    const seed = k * 7.3 + fx.id;
    const ex = fx.x + (noise(seed) - 0.5) * r * 1.6 + Math.sin(elapsed * 6 + k) * 3;
    const ey = fx.y - p * (14 + noise(seed + 1) * 22) + (noise(seed + 2) - 0.5) * r * 0.6;
    g.circle(ex, ey, 1.2 + noise(seed + 3) * 1.6)
      .fill({ color: k % 2 ? 0xffd166 : 0xff7a3d, alpha: alpha * 0.95 });
  }
}

/** 冰雾：飘散的寒雾团与冰晶棱片。 */
function drawFrost(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const p = 1 - alpha;
  const r = fx.radius * (0.65 + p * 0.55);
  g.ellipse(fx.x, fx.y + 4, r * 0.92, r * 0.38)
    .fill({ color: 0x9befff, alpha: alpha * 0.16 });
  for (let k = 0; k < 7; k++) {
    const ang = k * Math.PI * 2 / 7 + elapsed * 0.35 + fx.id * 0.4;
    const d = r * (0.25 + p * 0.5);
    const mx = fx.x + Math.cos(ang) * d;
    const my = fx.y + Math.sin(ang) * d * 0.62 - p * 5;
    g.ellipse(mx, my, 7 + r * 0.24, 4 + r * 0.12)
      .fill({ color: k % 2 ? 0xdff8ff : 0x9fe6ff, alpha: alpha * 0.34 });
  }
  for (let k = 0; k < 5; k++) {
    const a = k * Math.PI * 2 / 5 + elapsed * 0.5;
    const d = r * (0.3 + noise(fx.id + k) * 0.45);
    const cx = fx.x + Math.cos(a) * d;
    const cy = fx.y + Math.sin(a) * d * 0.6 - p * 8;
    const s = 3.5 + (1 - p) * 2.5;
    g.poly([cx, cy - s * 1.5, cx + s * 0.7, cy, cx, cy + s * 1.5, cx - s * 0.7, cy])
      .fill({ color: 0xe8fbff, alpha: alpha * 0.9 })
      .stroke({ width: 1, color: 0x56b6d8, alpha: alpha * 0.8 });
  }
}

/** 水波纹：带缺口的地面透视涟漪 + 水花飞溅。 */
function drawRipple(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const p = 1 - alpha;
  const r = fx.radius * (0.55 + p * 0.7);
  for (let k = 0; k < 3; k++) {
    const rx = r * (1 - k * 0.24);
    const ry = rx * 0.42;
    const a0 = elapsed * 1.4 + k * 2.1 + fx.id * 0.2;
    waveArc(g, fx.x, fx.y + 3, rx, ry, a0, 4.6, 2.6 - k * 0.5, 0x49b6ff, alpha * (0.9 - k * 0.18));
    waveArc(g, fx.x, fx.y + 3, rx * 0.86, ry * 0.86, a0 + 4.9, 1.1, 1.4, 0xd8f6ff, alpha * 0.7);
  }
  g.ellipse(fx.x, fx.y + 2, r * 0.28, r * 0.12)
    .fill({ color: 0xd8f6ff, alpha: alpha * 0.42 });
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI * 2 / 6 + elapsed * 1.2;
    const d = r * (0.35 + p * 0.35);
    const dx = fx.x + Math.cos(a) * d;
    const dy = fx.y + Math.sin(a) * d * 0.4 - Math.sin(p * Math.PI) * (8 + noise(fx.id + k) * 8);
    g.ellipse(dx, dy, 2.4, 3.2).fill({ color: 0x9ce0ff, alpha: alpha * 0.9 });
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
      .stroke({ width: 3.2 - k * 0.3, color: k % 2 ? 0x45d99c : 0x8affd0, alpha: alpha * 0.9 });
    g.arc(ex, ey, 4 + (k % 3), angle - 1.7, angle + 1.1)
      .stroke({ width: 1.6, color: 0xe0fff2, alpha: alpha * 0.8 });
  }
  for (let k = 0; k < 4; k++) {
    const t = (p + k * 0.25) % 1;
    const off = (noise(fx.id + k * 3) - 0.5) * r * 1.1;
    const lx = fx.x - dx * r * 0.5 + dx * r * t + px * off;
    const ly = fx.y - dy * r * 0.5 + dy * r * t + py * off;
    g.ellipse(lx, ly, 3.2, 1.6).fill({ color: 0xcfffe8, alpha: alpha * 0.85 });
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
      .stroke({ width: 5, color: 0x5e3415, alpha: alpha * 0.95 });
    g.moveTo(fx.x2, fx.y2).quadraticCurveTo(mx, my - 1, tx, ty)
      .stroke({ width: 2, color: 0xf0d28a, alpha: alpha * 0.95 });
  }
  const twist = Math.sin(elapsed * 12 + fx.id) * 1.5;
  for (let k = -1; k <= 1; k++) {
    const off = k * 5 + twist;
    g.moveTo(tx - r, ty - r * 0.55 + off)
      .quadraticCurveTo(tx, ty + off * 0.3, tx + r, ty + r * 0.55 + off)
      .stroke({ width: 4.6, color: 0x5e3415, alpha: alpha });
    g.moveTo(tx - r, ty + r * 0.55 + off)
      .quadraticCurveTo(tx, ty - off * 0.3, tx + r, ty - r * 0.55 + off)
      .stroke({ width: 4.6, color: 0x7a4620, alpha: alpha });
    g.moveTo(tx - r, ty - r * 0.55 + off)
      .quadraticCurveTo(tx, ty + off * 0.3, tx + r, ty + r * 0.55 + off)
      .stroke({ width: 1.4, color: 0xf0d28a, alpha: alpha * 0.95 });
  }
  g.poly([tx, ty - 5, tx + 5, ty, tx, ty + 5, tx - 5, ty])
    .fill({ color: 0xf0d28a, alpha: alpha })
    .stroke({ width: 1.5, color: 0x5e3415, alpha: alpha });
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
  g.arc(cx, cy, r * 0.95, a0, a1).stroke({ width: 11, color: 0x45d99c, alpha: alpha * 0.22 });
  g.arc(cx, cy, r * 0.95, a0, a1).stroke({ width: 6, color: 0x8affd0, alpha: alpha * 0.55 });
  g.arc(cx, cy, r * 0.95, a0, a1).stroke({ width: 2, color: 0xf2fff8, alpha: alpha * 0.95 });
  // 竖向光柱符纹
  for (let k = 0; k < 5; k++) {
    const a = a0 + (a1 - a0) * (k / 4);
    const wx = cx + Math.cos(a) * r * 0.95;
    const wy = cy + Math.sin(a) * r * 0.95;
    const h = 14 + Math.sin(elapsed * 8 + k) * 3 + p * 6;
    g.moveTo(wx, wy + 4).lineTo(wx, wy - h)
      .stroke({ width: 2, color: 0xd8fff0, alpha: alpha * 0.8 });
    g.poly([wx, wy - h - 4, wx + 3, wy - h, wx, wy - h + 4, wx - 3, wy - h])
      .fill({ color: 0xfff4c4, alpha: alpha * 0.9 });
  }
  // 向外推出的风压箭头
  for (let k = -1; k <= 1; k++) {
    const ox = cx + px * k * r * 0.4 + dx * (6 + p * 14);
    const oy = cy + py * k * r * 0.4 + dy * (6 + p * 14);
    g.moveTo(ox - dx * 7 + px * 5, oy - dy * 7 + py * 5)
      .lineTo(ox + dx * 4, oy + dy * 4)
      .lineTo(ox - dx * 7 - px * 5, oy - dy * 7 - py * 5)
      .stroke({ width: 2.2, color: 0xcfffe8, alpha: alpha * 0.9 });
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
      pts.push(fx.x + Math.cos(ang) * rr, fx.y + Math.sin(ang) * rr * 0.82);
    }
    g.poly(pts).fill({ color, alpha: a });
  };
  star(1.05, 0xff5a2b, alpha * 0.48);
  star(0.72, 0xffa63d, alpha * 0.72);
  star(0.42, 0xfff0a8, alpha * 0.92);
  // 黑烟团
  for (let k = 0; k < 5; k++) {
    const a = k * Math.PI * 2 / 5 + elapsed * 0.4;
    const d = r * (0.5 + p * 0.45);
    g.ellipse(fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d * 0.7 - p * 8,
      6 + p * 5, 4 + p * 3).fill({ color: 0x50443a, alpha: alpha * 0.42 });
  }
  // 弹片与火星
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4 + noise(fx.id + k) * 0.5;
    const d = r * (0.6 + p * 0.8);
    const sx = fx.x + Math.cos(a) * d;
    const sy = fx.y + Math.sin(a) * d * 0.8 - p * 10;
    g.moveTo(sx - Math.cos(a) * 6, sy - Math.sin(a) * 6)
      .lineTo(sx + Math.cos(a) * 4, sy + Math.sin(a) * 4)
      .stroke({ width: k % 2 ? 2.6 : 1.6, color: k % 2 ? 0x3b322c : 0xffe08a, alpha: alpha * 0.95 });
  }
}

/** 玄名场地增益：地面八棱符阵与上升的金色灵光。 */
function drawFieldBuff(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const r = fx.radius;
  const rot = elapsed * 0.9 + fx.id * 0.2;
  const poly = (sides: number, rad: number, offset: number, width: number, color: number, a: number): void => {
    const pts: number[] = [];
    for (let k = 0; k < sides; k++) {
      const ang = offset + k * Math.PI * 2 / sides;
      pts.push(fx.x + Math.cos(ang) * rad, fx.y + Math.sin(ang) * rad * 0.72);
    }
    g.poly(pts).stroke({ width, color, alpha: a });
  };
  g.ellipse(fx.x, fx.y + 3, r, r * 0.55).fill({ color: 0xe6b84c, alpha: alpha * 0.16 });
  poly(8, r, rot, 2.8, 0xf2b729, alpha * 0.9);
  poly(4, r * 0.72, -rot * 1.3, 2.4, 0xa86bff, alpha * 0.88);
  for (let k = 0; k < 4; k++) {
    const a = rot + k * Math.PI / 2;
    const px = fx.x + Math.cos(a) * r * 0.88;
    const py = fx.y + Math.sin(a) * r * 0.63;
    g.poly([px, py - 4, px + 4, py, px, py + 4, px - 4, py])
      .fill({ color: 0xfff4c4, alpha: alpha * 0.9 });
  }
  for (let k = 0; k < 5; k++) {
    const seed = fx.id * 5 + k;
    const a = noise(seed) * Math.PI * 2 + elapsed * 0.6;
    const d = r * (0.2 + noise(seed + 1) * 0.55);
    const lift = ((elapsed * 18 + k * 11 + fx.id * 3) % 26);
    g.circle(fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d * 0.6 - lift, 2.4)
      .fill({ color: k % 2 ? 0xffe9a8 : 0xd8b6ff, alpha: alpha * (1 - lift / 30) });
  }
}

/** 善利金币回吸：金色钱币沿弧线汇入善利机关，配合绿金花瓣光环。 */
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

  // 花瓣状光晕（非同心靶环）
  for (let k = 0; k < 8; k++) {
    const a = elapsed * 1.1 + k * Math.PI / 4 + fx.id;
    const cx = toX + Math.cos(a) * r * 0.62;
    const cy = toY + Math.sin(a) * r * 0.62 * 0.75;
    g.ellipse(cx, cy, 7, 3.5).fill({ color: 0x8affb0, alpha: alpha * 0.42 });
  }
  // 金币回吸粒子
  const count = fx.upgraded ? 8 : 6;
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
      cy = toY + Math.sin(a) * r * (1 - t) * 0.6;
    }
    g.circle(cx, cy, 4.6 - t * 1.2)
      .fill({ color: 0xffc436, alpha: alpha })
      .stroke({ width: 1.4, color: 0xfff8d6, alpha: alpha * 0.98 });
  }
}

/** 物理弩箭命中：金属火星与尘土，不使用圆环。 */
function drawSpark(g: Graphics, fx: RuntimeEffect, alpha: number, elapsed: number): void {
  const r = fx.radius;
  for (let k = 0; k < 7; k++) {
    const a = k * Math.PI * 2 / 7 + noise(fx.id + k) + elapsed * 0.6;
    const d0 = r * 0.2;
    const d1 = r * (0.65 + (1 - alpha) * 0.6);
    g.moveTo(fx.x + Math.cos(a) * d0, fx.y + Math.sin(a) * d0)
      .lineTo(fx.x + Math.cos(a) * d1, fx.y + Math.sin(a) * d1)
      .stroke({ width: k % 2 ? 2.2 : 1.3, color: k % 2 ? 0xfff4c4 : 0xd8dee9, alpha: alpha * 0.95 });
  }
  g.ellipse(fx.x, fx.y + 2, r * 0.42, r * 0.2).fill({ color: 0xc7ad84, alpha: alpha * 0.35 });
}

/** 战斗反馈特效：定向枪口、水流喷射、电弧、各元素命中、绳缚、光幕、爆炸与场地增益。 */
export function drawEffect(
  g: Graphics, fx: RuntimeEffect, col: number, alpha: number, elapsed: number,
): void {
  switch (fx.kind) {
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
    case 'jet': {
      // 镜水自波：喷射水流带 + 沿途水花
      const x2 = fx.x2 ?? fx.x;
      const y2 = fx.y2 ?? fx.y;
      const dx = x2 - fx.x;
      const dy = y2 - fx.y;
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len;
      const py = dx / len;
      const w = Math.max(3, fx.radius);
      for (let k = 0; k < 3; k++) {
        const off = (k - 1) * w * 0.5;
        const sway = Math.sin(elapsed * 20 + k * 2 + fx.id) * 3;
        g.moveTo(fx.x + px * off * 0.35, fx.y + py * off * 0.35)
          .quadraticCurveTo((fx.x + x2) / 2 + px * (off + sway), (fx.y + y2) / 2 + py * (off + sway), x2 + px * off, y2 + py * off)
          .stroke({ width: 3.2 - k * 0.6, color: k === 1 ? 0xd8f6ff : 0x49b6ff, alpha: alpha * 0.85 });
      }
      return;
    }
    case 'rune': {
      // 集中标记：旋转菱形符印（非靶环）
      const rot = elapsed * 2 + fx.id;
      const r = fx.radius * (0.7 + (1 - alpha) * 0.3);
      const pts: number[] = [];
      for (let k = 0; k < 4; k++) {
        const a = rot + k * Math.PI / 2;
        pts.push(fx.x + Math.cos(a) * r, fx.y + Math.sin(a) * r);
      }
      g.poly(pts).stroke({ width: 2, color: 0xffd166, alpha: alpha * 0.9 });
      return;
    }
    case 'muzzle': {
      // 枪口定向焰光/电芒，不再画圆形准星
      const ang = Number(fx.label ?? 0);
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const px = -dy;
      const py = dx;
      const len = fx.radius * (0.8 + (1 - alpha) * 0.6) * (fx.upgraded ? 1.3 : 1);
      g.ellipse(fx.x + dx * 5, fx.y + dy * 5, 8, 5)
        .fill({ color: col, alpha: alpha * 0.32 });
      for (let k = -1; k <= 1; k++) {
        const off = k * 5;
        g.moveTo(fx.x + dx * 6 + px * off * 0.5, fx.y + dy * 6 + py * off * 0.5)
          .quadraticCurveTo(fx.x + dx * len * 0.6 + px * off, fx.y + dy * len * 0.6 + py * off,
            fx.x + dx * len + px * off * 0.6, fx.y + dy * len + py * off * 0.6)
          .stroke({ width: k === 0 ? 3 : 1.8, color: k === 0 ? 0xfff4d6 : col, alpha: alpha * 0.92 });
      }
      return;
    }
    case 'beam': {
      // 兼容旧调用：粗能量束（无准星环）
      drawElectricArc(g, { ...fx, kind: 'arc' }, alpha, elapsed);
      return;
    }
    case 'link': {
      // 玄名强化连线：金色灵力流带 + 流动光点
      const x2 = fx.x2 ?? fx.x;
      const y2 = fx.y2 ?? fx.y;
      const t = 1 - alpha;
      const mx = (fx.x + x2) / 2 + Math.sin(elapsed * 5) * 8;
      const my = (fx.y + y2) / 2 + Math.cos(elapsed * 5) * 8;
      g.moveTo(fx.x, fx.y).quadraticCurveTo(mx, my, x2, y2)
        .stroke({ width: 5, color: 0xc79bff, alpha: alpha * 0.3 });
      g.moveTo(fx.x, fx.y).quadraticCurveTo(mx, my, x2, y2)
        .stroke({ width: 2, color: 0xffd166, alpha: alpha * 0.9 });
      for (let k = 0; k < 2; k++) {
        const s = (t + k * 0.5) % 1;
        const bx = (1 - s) * (1 - s) * fx.x + 2 * (1 - s) * s * mx + s * s * x2;
        const by = (1 - s) * (1 - s) * fx.y + 2 * (1 - s) * s * my + s * s * y2;
        g.circle(bx, by, 3.5).fill({ color: 0xfff4c4, alpha: alpha * 0.95 });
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
    // 善利：绿金双色回点法阵 + 向内旋转汇入的金币
    g.circle(t.x, t.y, range).fill({ color: 0x6fe6a8, alpha: 0.12 })
      .stroke({ width: 2.4, color: 0xb8ffbe, alpha: 0.85 });
    for (let k = 0; k < 8; k++) {
      const a = rot + k * Math.PI / 4;
      const px = t.x + Math.cos(a) * range * 0.82;
      const py = t.y + Math.sin(a) * range * 0.82 * 0.72;
      g.poly([px, py - 4.5, px + 4.5, py, px, py + 4.5, px - 4.5, py])
        .fill({ color: 0xffc436, alpha: 0.92 })
        .stroke({ width: 0.8, color: 0xfff8d6, alpha: 0.9 });
    }
    for (let k = 0; k < 6; k++) {
      const a = -rot * 1.4 + k * Math.PI / 3;
      const d = range * 0.65;
      g.arc(t.x, t.y, d, a, a + 0.42)
        .stroke({ width: 3, color: 0xffe9a8, alpha: 0.85 });
    }
    for (let k = 0; k < 6; k++) {
      const phase = (elapsed * 0.75 + k / 6) % 1;
      const a = rot + k * Math.PI / 3;
      const d = range * (0.85 - phase * 0.7);
      g.circle(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d * 0.7, 3.8)
        .fill({ color: 0xffc436, alpha: 0.95 })
        .stroke({ width: 1, color: 0xfff8d6, alpha: 0.98 });
    }
  } else if (def.id === 'amplify') {
    // 玄名：强化场地八棱符阵 + 上升灵光
    const pts: number[] = [];
    for (let k = 0; k < 8; k++) {
      const a = rot * 0.5 + k * Math.PI / 4;
      pts.push(t.x + Math.cos(a) * range, t.y + Math.sin(a) * range * 0.72);
    }
    g.poly(pts).fill({ color: 0xe6b84c, alpha: 0.07 })
      .stroke({ width: 1.8, color: 0xffd166, alpha: 0.65 });
    g.arc(t.x, t.y, range * 0.78, rot, rot + 1.3).stroke({ width: 2.4, color: 0xffd166, alpha: 0.8 });
    g.arc(t.x, t.y, range * 0.78, rot + Math.PI, rot + Math.PI + 1.3)
      .stroke({ width: 2.4, color: 0xc79bff, alpha: 0.75 });
    for (let k = 0; k < 6; k++) {
      const a = rot + k * Math.PI / 3;
      const lift = (elapsed * 18 + k * 9) % 28;
      g.circle(t.x + Math.cos(a) * range * 0.55, t.y + Math.sin(a) * range * 0.4 - lift, 2.6)
        .fill({ color: k % 2 ? 0xffe9a8 : 0xd8b6ff, alpha: 0.9 * (1 - lift / 32) });
    }
  } else if (def.rotatable) {
    // 风住尘香 / 驱斥：朝向扇面预览，与击退/驱斥角度一致
    const half = def.id === 'wind' ? 0.45 : 0.95;
    const reach = Math.min(range, def.id === 'wind' ? 70 : 58);
    g.moveTo(t.x, t.y).arc(t.x, t.y, reach, t.rotation - half, t.rotation + half)
      .fill({ color: 0x5fe0b0, alpha: 0.14 });
    g.arc(t.x, t.y, reach, t.rotation - half, t.rotation + half)
      .stroke({ width: 2, color: 0xcfffe8, alpha: 0.75 });
    if (def.id === 'repel') {
      // 驱斥前方光幕预览
      const cx = t.x + Math.cos(t.rotation) * reach * 0.7;
      const cy = t.y + Math.sin(t.rotation) * reach * 0.7;
      g.arc(cx, cy, reach * 0.9, t.rotation - 0.9, t.rotation + 0.9)
        .stroke({ width: 3, color: 0x8affd0, alpha: 0.6 });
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
