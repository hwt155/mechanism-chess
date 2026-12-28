import { Graphics } from 'pixi.js';
import { ELEMENT_COLOR } from './palette';

/** 显式起笔的弧线，避免 PixiJS 8 把上一段终点（或坐标原点）连到新弧起点。 */
function arcStroke(
  g: Graphics, cx: number, cy: number, r: number, a0: number, a1: number,
  width: number, color: number, alpha: number,
): void {
  g.moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r)
    .arc(cx, cy, r, a0, a1)
    .stroke({ width, color, alpha });
}

/** 带缺口的透视水波弧。 */
function waveArc(
  g: Graphics, cx: number, cy: number, rx: number, ry: number,
  a0: number, span: number, width: number, color: number, alpha: number,
): void {
  const steps = 12;
  g.moveTo(cx + Math.cos(a0) * rx, cy + Math.sin(a0) * ry);
  for (let i = 1; i <= steps; i++) {
    const a = a0 + (span * i) / steps;
    g.lineTo(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
  }
  g.stroke({ width, color, alpha, cap: 'round' });
}

/** 水元素战技：向外扩散的透视水波纹、环绕水流与飞溅水花。 */
function drawHydroSkill(
  g: Graphics, x: number, y: number, r: number, alpha: number, elapsed: number,
): void {
  for (let k = 0; k < 3; k++) {
    const phase = (elapsed * 0.8 + k / 3) % 1;
    const rx = r * (0.28 + phase * 0.72);
    const ry = rx * 0.42;
    const a0 = elapsed * 1.2 + k * 2.1;
    waveArc(g, x, y + 3, rx, ry, a0, 4.5, 3.4 - k * 0.5, 0x49b6ff, alpha * (1 - phase * 0.55));
    waveArc(g, x, y + 3, rx * 0.86, ry * 0.86, a0 + 3.6, 1.3, 1.8, 0xd8f6ff, alpha * (1 - phase * 0.4));
  }
  for (let k = 0; k < 6; k++) {
    const a = elapsed * 1.1 + k * Math.PI / 3;
    arcStroke(g, x, y, r * 0.78, a, a + 0.55, 3, 0x3898ff, alpha * 0.9);
    const sx = x + Math.cos(a + 0.28) * r * (0.5 + 0.2 * Math.sin(elapsed * 5 + k));
    const sy = y + Math.sin(a + 0.28) * r * 0.34 - (elapsed * 24 + k * 7) % 22;
    g.ellipse(sx, sy, 3.4, 2.2).fill({ color: 0x9ce0ff, alpha: alpha * 0.9 });
  }
  g.ellipse(x, y + 3, r * 0.22, r * 0.1).fill({ color: 0xd8f6ff, alpha: alpha * 0.55 });
}

/** 火元素战技：跳动的火柱、环绕火舌与升腾火星。 */
function drawPyroSkill(
  g: Graphics, x: number, y: number, r: number, alpha: number, elapsed: number,
): void {
  g.ellipse(x, y + 5, r * 0.72, r * 0.3).fill({ color: 0xff6b2b, alpha: alpha * 0.28 });
  // 中心火柱
  const flame = (cx: number, cy: number, h: number, w: number, a: number): void => {
    const sway = Math.sin(elapsed * 12 + cx) * 4;
    g.moveTo(cx - w, cy + 3)
      .quadraticCurveTo(cx + sway, cy - h * 0.55, cx + sway * 0.4, cy - h)
      .quadraticCurveTo(cx + w, cy - h * 0.4, cx + w, cy + 3)
      .fill({ color: 0xff6f2b, alpha: a });
    g.moveTo(cx - w * 0.55, cy + 2)
      .quadraticCurveTo(cx + sway * 0.25, cy - h * 0.48, cx + sway * 0.2, cy - h * 0.72)
      .quadraticCurveTo(cx + w * 0.55, cy - h * 0.3, cx + w * 0.55, cy + 2)
      .fill({ color: 0xffe488, alpha: a });
  };
  flame(x, y + 4, r * 0.95, 12, alpha * 0.9);
  for (let k = 0; k < 10; k++) {
    const ang = elapsed * 0.7 + k * Math.PI / 5;
    const bx = x + Math.cos(ang) * r * 0.68;
    const by = y + Math.sin(ang) * r * 0.4;
    flame(bx, by, 17 + Math.sin(elapsed * 14 + k * 1.7) * 5, 6, alpha * 0.85);
  }
  for (let k = 0; k < 10; k++) {
    const seed = k * 3.7;
    const a = seed + elapsed * 1.4;
    const lift = (elapsed * 30 + k * 9) % 36;
    g.circle(x + Math.cos(a) * r * (0.35 + (k % 3) * 0.2), y + Math.sin(a) * r * 0.25 - lift, 2.2)
      .fill({ color: k % 2 ? 0xffd166 : 0xff7a3d, alpha: alpha * (1 - lift / 40) });
  }
}

/** 雷元素战技：中心落雷、六道分叉电弧与电光碎屑。 */
function drawElectroSkill(
  g: Graphics, x: number, y: number, r: number, alpha: number, elapsed: number,
): void {
  g.ellipse(x, y + 3, r * 0.55, r * 0.24).fill({ color: 0xb07bff, alpha: alpha * 0.2 });
  for (let k = 0; k < 6; k++) {
    const ang = elapsed * 0.6 + k * Math.PI / 3;
    const ex = x + Math.cos(ang) * r * 0.98;
    const ey = y + Math.sin(ang) * r * 0.68;
    const px = -Math.sin(ang);
    const py = Math.cos(ang);
    const pts: number[] = [x, y];
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      const j = Math.sin(elapsed * 40 + i * 2.7 + k * 3.1) * 6;
      pts.push(x + (ex - x) * t + px * j, y + (ey - y) * t + py * j);
    }
    pts.push(ex, ey);
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.stroke({ width: 4.5, color: 0x8a4dff, alpha: alpha * 0.35 });
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.stroke({ width: 2, color: 0xe6d0ff, alpha: alpha * 0.95 });
    // 电弧分叉
    const fork = Math.sin(elapsed * 30 + k) * 8;
    g.moveTo(ex - px * 8, ey - py * 8)
      .lineTo(ex + px * (10 + fork), ey + py * (10 + fork))
      .stroke({ width: 1.5, color: 0xffffff, alpha: alpha * 0.85 });
    g.poly([ex, ey - 4, ex + 4, ey, ex, ey + 4, ex - 4, ey])
      .fill({ color: 0xfff4d6, alpha: alpha * 0.9 });
  }
  // 中心电芒
  g.poly([x, y - 16, x + 5, y - 3, x + 14, y, x + 5, y + 3, x, y + 16, x - 5, y + 3, x - 14, y, x - 5, y - 3])
    .fill({ color: 0xf4e6ff, alpha: alpha * 0.92 });
}

/** 冰元素战技：六角冰花、放射冰棱与飘散霜雾。 */
function drawCryoSkill(
  g: Graphics, x: number, y: number, r: number, alpha: number, elapsed: number,
): void {
  g.ellipse(x, y + 4, r * 0.72, r * 0.34).fill({ color: 0x9befff, alpha: alpha * 0.24 });
  const crystal = (cx: number, cy: number, s: number, a: number): void => {
    g.poly([cx, cy - s * 1.6, cx + s * 0.7, cy, cx, cy + s * 1.6, cx - s * 0.7, cy])
      .fill({ color: 0xe8fbff, alpha: a * 0.92 })
      .stroke({ width: 1.2, color: 0x56b6d8, alpha: a * 0.85 });
    g.moveTo(cx - s * 0.5, cy).lineTo(cx + s * 0.5, cy)
      .stroke({ width: 1, color: 0x9fe6ff, alpha: a * 0.9 });
  };
  crystal(x, y, 12, alpha);
  for (let k = 0; k < 6; k++) {
    const a = elapsed * 0.35 + k * Math.PI / 3;
    const d = r * (0.52 + 0.12 * Math.sin(elapsed * 3 + k));
    const cx = x + Math.cos(a) * d;
    const cy = y + Math.sin(a) * d * 0.62;
    crystal(cx, cy, 7, alpha * 0.92);
    arcStroke(g, x, y, r * 0.9, a - 0.18, a + 0.18, 2.6, 0x7fe3ff, alpha * 0.8);
  }
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4 + elapsed * 0.5;
    const d = r * (0.3 + (k % 3) * 0.18);
    g.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.5 - (elapsed * 12 + k * 5) % 18,
      6 + r * 0.1, 3.5).fill({ color: 0xdff8ff, alpha: alpha * 0.35 });
  }
}

/** 风元素战技：旋转风痕与卷风尾流。 */
function drawAnemoSkill(
  g: Graphics, x: number, y: number, r: number, alpha: number, elapsed: number,
): void {
  for (let k = 0; k < 6; k++) {
    const a = elapsed * 1.6 + k * Math.PI / 3;
    const sx = x + Math.cos(a) * r * 0.3;
    const sy = y + Math.sin(a) * r * 0.22;
    const ex = x + Math.cos(a + 1.1) * r * 0.92;
    const ey = y + Math.sin(a + 1.1) * r * 0.62;
    g.moveTo(sx, sy)
      .quadraticCurveTo(x + Math.cos(a + 0.5) * r * 0.75, y + Math.sin(a + 0.5) * r * 0.45 - 8, ex, ey)
      .stroke({ width: 3.4 - k * 0.2, color: k % 2 ? 0x45d99c : 0x8affd0, alpha: alpha * 0.9 });
    arcStroke(g, ex, ey, 4.5, a, a + 2.4, 1.6, 0xe0fff2, alpha * 0.8);
  }
}

/** 岩元素战技（兜底）：八棱符阵与上升岩晶。 */
function drawGeoSkill(
  g: Graphics, x: number, y: number, r: number, alpha: number, elapsed: number,
): void {
  const rot = elapsed * 0.6;
  for (const [sides, scale, col] of [[8, 0.92, 0xe6b84c], [4, 0.62, 0xffd166]] as const) {
    const pts: number[] = [];
    for (let k = 0; k < sides; k++) {
      const a = rot + (k * Math.PI * 2) / sides;
      pts.push(x + Math.cos(a) * r * scale, y + Math.sin(a) * r * scale * 0.66);
    }
    g.poly(pts).stroke({ width: 2.6, color: col, alpha: alpha * 0.9 });
  }
  for (let k = 0; k < 5; k++) {
    const a = rot + k * Math.PI * 2 / 5;
    const lift = (elapsed * 16 + k * 11) % 28;
    g.poly([x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.4 - lift - 6,
      x + Math.cos(a) * r * 0.55 + 4, y + Math.sin(a) * r * 0.4 - lift,
      x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.4 - lift + 6,
      x + Math.cos(a) * r * 0.55 - 4, y + Math.sin(a) * r * 0.4 - lift])
      .fill({ color: 0xffd166, alpha: alpha * (1 - lift / 32) });
  }
}

/**
 * 元素主动战技的预览与生效法阵：半径严格取 GameCore.skillRadius()，
 * 按元素绘制水波/火焰/电弧/冰雪等专属表现，而非通用圆环。
 */
export function drawSkillField(
  g: Graphics, element: string, x: number, y: number, radius: number,
  alpha: number, elapsed: number,
): void {
  const a = Math.max(0, Math.min(1, alpha));
  const col = ELEMENT_COLOR[element] ?? 0xffffff;
  // 元素化的范围脉带：分段弧前显式 moveTo，杜绝从坐标原点连出的直线
  for (let k = 0; k < 8; k++) {
    const ang = elapsed * 0.75 + k * Math.PI / 4;
    arcStroke(g, x, y, radius, ang, ang + 0.38, 2.6, col, a * 0.85);
    const gx = x + Math.cos(ang) * radius;
    const gy = y + Math.sin(ang) * radius;
    g.poly([gx, gy - 4, gx + 4, gy, gx, gy + 4, gx - 4, gy])
      .fill({ color: 0xfff4d6, alpha: a * 0.88 });
  }
  switch (element) {
    case 'hydro': drawHydroSkill(g, x, y, radius, a, elapsed); break;
    case 'pyro': drawPyroSkill(g, x, y, radius, a, elapsed); break;
    case 'electro': drawElectroSkill(g, x, y, radius, a, elapsed); break;
    case 'cryo': drawCryoSkill(g, x, y, radius, a, elapsed); break;
    case 'anemo': drawAnemoSkill(g, x, y, radius, a, elapsed); break;
    default: drawGeoSkill(g, x, y, radius, a, elapsed); break;
  }
}
