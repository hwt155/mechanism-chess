import { Graphics } from 'pixi.js';
import type { EnemyEntry } from '../data/schema';
import { defaultControlState, type RuntimeEnemy } from '../core/types';
import { ELEMENT_COLOR } from './palette';

/**
 * 敌人矢量素材：参考《原神》官方全身设计图提炼 Q 版特征，纯 Pixi Graphics 绘制，不依赖位图。
 * 帧 0 为正面站立（受控/待命）；帧 1/2 为走路左右交替、帧 3/4 为跑步左右交替，
 * 统一默认面朝左，`flipX` 为真时整体镜像朝右；头、面具、武器与配色在步进中保持稳定。
 */
export interface EnemyGait {
  frame: number;
  flipX: boolean;
}

const INK = 0x33241d;
const BONE = 0xf3ead9;
const SKIN = 0x2c2624;
const CLAW = 0xf7f1e4;

/** 步态幅度：站立双脚并拢，走/跑前后交替，跑步幅度更大并抬脚。 */
const GAIT = [
  { stride: 0, lift: 0, swing: 0, lean: 0 },
  { stride: 0.32, lift: 0.09, swing: 0.26, lean: 0.02 },
  { stride: -0.32, lift: 0.09, swing: -0.26, lean: 0.02 },
  { stride: 0.54, lift: 0.18, swing: 0.46, lean: 0.05 },
  { stride: -0.54, lift: 0.18, swing: -0.46, lean: 0.05 },
] as const;

type Side = -1 | 1;

interface Rig {
  g: Graphics;
  x: number;
  y: number;
  r: number;
  dir: number;
  lw: number;
  gait: (typeof GAIT)[number];
  moving: boolean;
  foot: (side: Side) => { x: number; y: number };
  hand: (side: Side) => { x: number; y: number };
}

function makeRig(g: Graphics, e: RuntimeEnemy, frame = 0, flipX = false, radius = e.radius): Rig {
  const x = e.x, y = e.y, r = radius;
  const gait = GAIT[frame] ?? GAIT[0];
  const dir = flipX ? 1 : -1;
  const moving = gait.stride !== 0;
  return {
    g, x, y, r, dir, lw: Math.max(0.9, r * 0.075), gait, moving,
    foot: (side) => ({
      x: x + (moving ? dir * side * gait.stride : side * 0.30) * r,
      y: y + (0.90 - (side > 0 ? gait.lift : 0)) * r,
    }),
    hand: (side) => ({
      x: x + (moving ? -dir * side * (0.86 + gait.swing * 0.34) : side * 0.92) * r,
      y: y + (-0.04 - (side < 0 ? gait.lift * 0.6 : 0)) * r,
    }),
  };
}

/** 显式 moveTo 的描边弧，避免 PixiJS 8 从原点连线。 */
function arcStroke(
  g: Graphics, cx: number, cy: number, r: number,
  a0: number, a1: number, width: number, color: number, alpha = 1,
): void {
  g.moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r)
    .arc(cx, cy, r, a0, a1)
    .stroke({ width, color, alpha });
}

/** 双描边线段：先描深色轮廓，再画主色，形成统一矢量粗描边。 */
function limb(g: Graphics, x0: number, y0: number, x1: number, y1: number, w: number, color: number, lw: number): void {
  g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: w + lw * 2, color: INK, cap: 'round' });
  g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: w, color, cap: 'round' });
}

/** 三条白爪脚掌。 */
function drawFoot(g: Graphics, fx: number, fy: number, r: number, color: number, lw: number): void {
  g.ellipse(fx, fy - r * 0.05, r * 0.21, r * 0.14).fill(color).stroke({ width: lw, color: INK });
  for (let k = -1; k <= 1; k++) {
    g.ellipse(fx + k * r * 0.11, fy + r * 0.08, r * 0.055, r * 0.085)
      .fill(CLAW).stroke({ width: lw * 0.6, color: INK });
  }
}

/** 通用双腿（含护胫与脚爪），按步态前后交替。 */
function drawLegs(rig: Rig, skin: number, boot: number, bandColor?: number): void {
  const { g, x, y, r, lw, foot } = rig;
  for (const side of [-1, 1] as Side[]) {
    const f = foot(side);
    const hipX = x + side * r * 0.22, hipY = y + r * 0.28;
    const kneeX = (hipX + f.x) / 2, kneeY = (hipY + f.y) / 2 - r * 0.04;
    limb(g, hipX, hipY, kneeX, kneeY, r * 0.28, skin, lw);
    limb(g, kneeX, kneeY, f.x, f.y - r * 0.08, r * 0.22, boot, lw);
    if (bandColor) {
      g.roundRect(kneeX - r * 0.14, kneeY - r * 0.02, r * 0.28, r * 0.09, r * 0.04)
        .fill(bandColor).stroke({ width: lw * 0.8, color: INK });
    }
    drawFoot(g, f.x, f.y, r, skin, lw);
  }
}

/** 通用双臂（含绑带与手掌），自由臂随步态摆动。 */
function drawArms(rig: Rig, skin: number, bandColor: number, claw = true): void {
  const { g, x, y, r, lw, hand } = rig;
  for (const side of [-1, 1] as Side[]) {
    const h = hand(side);
    const shX = x + side * r * 0.56, shY = y - r * 0.14;
    const elX = (shX + h.x) / 2 + side * r * 0.08, elY = (shY + h.y) / 2;
    limb(g, shX, shY, elX, elY, r * 0.20, skin, lw);
    limb(g, elX, elY, h.x, h.y, r * 0.18, bandColor, lw);
    g.ellipse(h.x, h.y + r * 0.02, r * 0.16, r * 0.14)
      .fill(skin).stroke({ width: lw, color: INK });
    if (claw) {
      for (let k = -1; k <= 1; k++) {
        g.ellipse(h.x + k * r * 0.08, h.y + r * 0.13, r * 0.04, r * 0.065)
          .fill(CLAW).stroke({ width: lw * 0.6, color: INK });
      }
    }
  }
}

/** 尖刺蓬松鬃毛（丘丘人 / 弓手 / 萨满 / 暴徒 / 三王共用轮廓，按配色与尖角数区分）。 */
function drawMane(
  g: Graphics, x: number, y: number, r: number, color: number, lw: number,
  spikes = 11, top = 1.18, width = 0.86,
): void {
  const pts: number[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = -Math.PI + (i / (spikes * 2)) * Math.PI * 2;
    const rad = i % 2 === 0 ? r * width : r * width * 0.74;
    const py = y - r * 0.44 + Math.sin(a) * rad * (Math.sin(a) < 0 ? top / width : 0.72);
    const px = x + Math.cos(a) * rad;
    pts.push(px, py);
  }
  g.poly(pts).fill(color).stroke({ width: lw, color: INK, join: 'round' });
}

/** 丘丘人双角（深色或红棕色，向外上弯）。 */
function drawHorns(g: Graphics, x: number, y: number, r: number, color: number, lw: number, spread = 1, height = 1.24): void {
  for (const s of [-1, 1]) {
    g.poly([
      x + s * r * 0.34, y - r * 0.74,
      x + s * r * 0.86 * spread, y - r * height,
      x + s * r * 0.80 * spread, y - r * (height - 0.28),
      x + s * r * 0.46, y - r * 0.56,
    ]).fill(color).stroke({ width: lw, color: INK, join: 'round' });
  }
}

/** 官方丘丘人白面具：橙色菱形印记 + 下方火焰纹（无眼洞）。 */
function drawHiliMask(g: Graphics, x: number, y: number, r: number, lw: number, eye = 0xdf8a3c): void {
  g.ellipse(x, y - r * 0.48, r * 0.42, r * 0.36)
    .fill(BONE).stroke({ width: lw, color: INK });
  for (const s of [-1, 1]) {
    g.poly([
      x + s * r * 0.28, y - r * 0.68,
      x + s * r * 0.48, y - r * 0.86,
      x + s * r * 0.44, y - r * 0.60,
    ]).fill(BONE).stroke({ width: lw * 0.8, color: INK });
  }
  g.poly([
    x, y - r * 0.70, x + r * 0.19, y - r * 0.50,
    x, y - r * 0.32, x - r * 0.19, y - r * 0.50,
  ]).fill(eye);
  g.poly([
    x - r * 0.16, y - r * 0.24, x, y - r * 0.34,
    x + r * 0.16, y - r * 0.24, x, y - r * 0.14,
  ]).fill(eye);
}

/** 元素流光弧：1-2 条简洁弧线，不堆叠繁杂特效。 */
function drawAuraArc(g: Graphics, x: number, y: number, r: number, color: number, lw: number, alpha = 0.85): void {
  arcStroke(g, x, y, r * 1.02, -Math.PI * 0.82, -Math.PI * 0.18, lw * 1.4, color, alpha);
  arcStroke(g, x, y, r * 1.12, Math.PI * 0.14, Math.PI * 0.56, lw * 1.1, color, alpha * 0.75);
}

/** 草裙 / 腰布。 */
function drawSkirt(g: Graphics, x: number, y: number, r: number, color: number, lw: number): void {
  g.poly([
    x - r * 0.52, y + r * 0.16, x + r * 0.52, y + r * 0.16,
    x + r * 0.46, y + r * 0.54, x + r * 0.20, y + r * 0.38,
    x, y + r * 0.58, x - r * 0.20, y + r * 0.38,
    x - r * 0.46, y + r * 0.54,
  ]).fill(color).stroke({ width: lw, color: INK, join: 'round' });
}

/** 通用 Q 版躯干。 */
function drawTorso(g: Graphics, x: number, y: number, r: number, color: number, lw: number): void {
  g.roundRect(x - r * 0.54, y - r * 0.22, r * 1.08, r * 0.78, r * 0.30)
    .fill(color).stroke({ width: lw, color: INK });
}

/** 丘丘人（官方：尖刺浅棕鬃毛、深棕长角、白面具橙印、黑褐身体、草裙与金边护胫）。 */
function drawHillichurl(rig: Rig): void {
  const { g, x, y, r, lw } = rig;
  drawLegs(rig, SKIN, 0x3b332f, 0xc79a4b);
  drawTorso(g, x, y + r * 0.05, r * 0.92, SKIN, lw);
  drawSkirt(g, x, y + r * 0.06, r, 0x7b5b3d, lw);
  drawArms(rig, SKIN, 0x9a7550);
  drawHorns(g, x, y, r, 0x4d372c, lw);
  drawMane(g, x, y, r, 0xe6bfa0, lw);
  drawHiliMask(g, x, y, r, lw);
}

/** 丘丘弓手（官方：浅棕鬃毛、白面具橙印、大型棕木弓与金色箭矢）。 */
function drawArcher(rig: Rig): void {
  const { g, x, y, r, lw, dir, gait } = rig;
  drawLegs(rig, SKIN, 0x3b332f, 0xc79a4b);
  drawTorso(g, x, y + r * 0.06, r * 0.90, SKIN, lw);
  drawSkirt(g, x, y + r * 0.06, r * 0.94, 0x8d6b47, lw);
  drawArms(rig, SKIN, 0x9a7550);
  drawHorns(g, x, y, r, 0x4d372c, lw, 0.92, 1.28);
  drawMane(g, x, y, r, 0xd9b18e, lw, 12, 1.14, 0.84);
  drawHiliMask(g, x, y, r, lw);
  const bx = x + dir * (r * 0.62 + gait.lean * r);
  const by = y - r * 0.02;
  arcStroke(g, bx, by, r * 0.72, -Math.PI * 0.48, Math.PI * 0.48, r * 0.13, 0x8b5a34, lw);
  g.moveTo(bx + dir * r * 0.16, by - r * 0.70)
    .lineTo(bx + dir * r * 0.16, by + r * 0.70)
    .stroke({ width: lw * 0.9, color: 0xf6e8c2 });
  g.moveTo(bx - dir * r * 0.55, by).lineTo(bx + dir * r * 0.95, by)
    .stroke({ width: lw * 1.1, color: 0xf3d27a });
  g.poly([
    bx + dir * r * 0.95, by, bx + dir * r * 0.72, by - r * 0.11,
    bx + dir * r * 0.72, by + r * 0.11,
  ]).fill(0xffe8a3).stroke({ width: lw * 0.7, color: INK });
}

/** 丘丘萨满（官方：深青羽冠、白色骨面具青眼、白色缠布法杖、青绿风带）。 */
function drawShaman(rig: Rig, tint: number): void {
  const { g, x, y, r, lw, dir } = rig;
  drawLegs(rig, 0x273d3e, 0x1f3436, 0xa9c6c2);
  drawTorso(g, x, y + r * 0.05, r * 0.90, 0x233738, lw);
  drawSkirt(g, x, y + r * 0.05, r * 0.94, 0x35595a, lw);
  drawArms(rig, 0x2a484a, 0xd8e6df, false);
  drawMane(g, x, y, r, 0x214243, lw, 13, 1.16, 0.88);
  g.poly([
    x - r * 0.42, y - r * 0.74, x + r * 0.42, y - r * 0.74,
    x + r * 0.36, y - r * 0.26, x, y - r * 0.10,
    x - r * 0.36, y - r * 0.26,
  ]).fill(BONE).stroke({ width: lw, color: INK, join: 'round' });
  for (const s of [-1, 1]) {
    g.ellipse(x + s * r * 0.19, y - r * 0.54, r * 0.10, r * 0.14).fill(tint);
  }
  g.poly([x, y - r * 0.76, x + r * 0.09, y - r * 0.66, x, y - r * 0.56, x - r * 0.09, y - r * 0.66]).fill(tint);
  const sx = x + dir * r * 0.86, sy = y - r * 0.06;
  limb(g, sx, sy + r * 0.72, sx + dir * r * 0.12, sy - r * 0.76, r * 0.10, 0xe9e4d4, lw);
  g.circle(sx + dir * r * 0.12, sy - r * 0.84, r * 0.17).fill(tint).stroke({ width: lw, color: INK });
  drawAuraArc(g, x, y, r * 1.02, tint, lw, 0.72);
}

/** 丘丘暴徒（官方：黑鬃毛、红棕弯角、白火纹面具、巨型火斧、火焰环绕）。 */
function drawBrute(rig: Rig, elementCol: number, variant: 'normal' | 'geo'): void {
  const { g, x, y, r, lw, dir, gait } = rig;
  const accent = variant === 'geo' ? 0xe0a13b : (elementCol || 0xff7b36);
  drawLegs(rig, 0x36302f, 0x2d2726, 0x9b5a3c);
  drawTorso(g, x, y + r * 0.05, r * 1.02, 0x302b2a, lw);
  drawSkirt(g, x, y + r * 0.04, r * 1.02, 0x5a4436, lw);
  drawArms(rig, 0x3d3634, 0x89523c);
  drawMane(g, x, y, r, 0x262322, lw, 12, 1.20, 0.92);
  drawHorns(g, x, y, r, 0x9a4530, lw, 1.12, 1.30);
  g.ellipse(x, y - r * 0.50, r * 0.38, r * 0.34)
    .fill(BONE).stroke({ width: lw, color: INK });
  for (const s of [-1, 1]) {
    g.ellipse(x + s * r * 0.17, y - r * 0.52, r * 0.075, r * 0.11).fill(0x2b1c16);
  }
  g.poly([
    x - r * 0.16, y - r * 0.28, x, y - r * 0.38,
    x + r * 0.16, y - r * 0.28, x, y - r * 0.18,
  ]).fill(accent);
  const ax = x + dir * (r * 0.72 + gait.lean * r);
  limb(g, ax - dir * r * 0.18, y + r * 0.52, ax + dir * r * 0.20, y - r * 0.94, r * 0.10, 0x6b432b, lw);
  g.poly([
    ax + dir * r * 0.14, y - r * 0.96,
    ax + dir * r * 0.72, y - r * 1.34,
    ax + dir * r * 0.84, y - r * 0.84,
    ax + dir * r * 0.62, y - r * 0.44,
    ax + dir * r * 0.14, y - r * 0.58,
  ]).fill(variant === 'geo' ? 0xd99b42 : 0xe85d2a).stroke({ width: lw, color: INK, join: 'round' });
  arcStroke(g, ax + dir * r * 0.48, y - r * 0.88, r * 0.16, -Math.PI * 0.7, Math.PI * 0.5, lw * 0.9, 0xffcf82);
  drawAuraArc(g, x, y, r * 1.08, accent, lw, 0.80);
}

/** 深渊法师（官方火深渊法师：亮红羽披、米白金衣襟、橙金火焰与小巧黑鸟嘴面具）。 */
function drawAbyssMage(rig: Rig, elementCol: number, variant: 'normal' | 'cryo'): void {
  const { g, x, y, r, lw, dir, gait } = rig;
  const cryo = variant === 'cryo';
  const feather = cryo ? 0x62bce8 : 0xe85a2a;
  const featherLight = cryo ? 0x9ce2ff : 0xf5923d;
  const glow = elementCol || (cryo ? 0x9ce8ff : 0xffb347);
  const sway = dir * gait.stride * r;
  const flick = dir * gait.swing * r;
  const gold = 0xe8b85c;

  drawAuraArc(g, x, y, r * 1.14, glow, lw, 0.88);

  // 紫褐短袍下摆（仅底部小面积深色，随悬浮摆动）
  g.poly([
    x - r * 0.40, y + r * 0.06, x + r * 0.40, y + r * 0.06,
    x + r * 0.54 + sway * 0.28, y + r * 0.80, x - r * 0.54 + sway * 0.28, y + r * 0.80,
  ]).fill(0x4b3c5a).stroke({ width: lw, color: INK, join: 'round' });

  // 大面积米白/金边法袍前襟
  g.poly([
    x - r * 0.34, y - r * 0.14, x + r * 0.34, y - r * 0.14,
    x + r * 0.28 + sway * 0.16, y + r * 0.56,
    x + sway * 0.18, y + r * 0.72,
    x - r * 0.28 + sway * 0.16, y + r * 0.56,
  ]).fill(0xf6e8ca).stroke({ width: lw, color: gold, join: 'round' });
  g.moveTo(x, y - r * 0.10).lineTo(x + sway * 0.14, y + r * 0.64)
    .stroke({ width: lw * 1.1, color: gold });
  g.poly([
    x - r * 0.10, y + r * 0.14, x + r * 0.10, y + r * 0.14,
    x + r * 0.07, y + r * 0.40, x, y + r * 0.48, x - r * 0.07, y + r * 0.40,
  ]).fill(glow).stroke({ width: lw * 0.7, color: gold });

  // 层次红羽披肩：占据上半身主体，两翼外展并随步态飘摆
  for (const s of [-1, 1]) {
    g.poly([
      x + s * r * 0.06, y - r * 0.52,
      x + s * (r * 0.92 + Math.abs(sway) * 0.25), y - r * 0.36 + s * sway * 0.18,
      x + s * (r * 0.80 + Math.abs(sway) * 0.25), y - r * 0.02 + s * sway * 0.18,
      x + s * (r * 0.96 + Math.abs(sway) * 0.25), y + r * 0.16 + s * sway * 0.18,
      x + s * r * 0.24, y + r * 0.10,
    ]).fill(feather).stroke({ width: lw, color: INK, join: 'round' });
    g.poly([
      x + s * r * 0.10, y - r * 0.48,
      x + s * r * 0.62, y - r * 0.34,
      x + s * r * 0.50, y - r * 0.08,
      x + s * r * 0.18, y - r * 0.12,
    ]).fill(featherLight);
  }
  // 胸前中央羽领
  g.poly([
    x - r * 0.30, y - r * 0.52, x + r * 0.30, y - r * 0.52,
    x + r * 0.18, y - r * 0.14, x, y + r * 0.02, x - r * 0.18, y - r * 0.14,
  ]).fill(featherLight).stroke({ width: lw * 0.8, color: INK, join: 'round' });

  // 头顶橙金火焰冠（冰变体为冰晶冠）
  for (const [dx, h] of [[-0.34, 1.14], [0, 1.42], [0.34, 1.14]]) {
    g.poly([
      x + (dx - 0.14) * r, y - r * 0.80,
      x + dx * r, y - r * h,
      x + (dx + 0.14) * r, y - r * 0.80,
    ]).fill(cryo ? 0x9ce2ff : 0xffb347).stroke({ width: lw * 0.7, color: INK });
  }

  // 小巧黑色鸟嘴面具 + 金色双眼
  g.poly([
    x - r * 0.26, y - r * 0.92, x + r * 0.26, y - r * 0.92,
    x + r * 0.22, y - r * 0.58, x, y - r * 0.36,
    x - r * 0.22, y - r * 0.58,
  ]).fill(0x26202e).stroke({ width: lw * 0.9, color: gold, join: 'round' });
  g.circle(x - r * 0.11, y - r * 0.74, r * 0.065).fill(0xffd166);
  g.circle(x + r * 0.11, y - r * 0.74, r * 0.065).fill(0xffd166);

  // 金色法杖与元素火球
  const sx = x + dir * r * 0.86;
  limb(g, sx, y + r * 0.72, sx - dir * r * 0.10 + flick * 0.35, y - r * 0.90, r * 0.08, gold, lw);
  g.circle(sx - dir * r * 0.10 + flick * 0.35, y - r * 0.96, r * 0.22).fill(glow).stroke({ width: lw, color: INK });
  g.circle(sx - dir * r * 0.10 + flick * 0.35 - r * 0.06, y - r * 1.02, r * 0.07).fill(0xfff4d0);
}

/** 遗迹守卫（官方：古铜圆头、十字星独眼、橙色符文肩块、蓝花枝与粗机械四肢）。 */
function drawRuinGuard(rig: Rig, frame: number, accent: number): void {
  const { g, x, y, r, lw, foot, moving } = rig;
  for (const side of [-1, 1] as Side[]) {
    const f = foot(side);
    limb(g, x + side * r * 0.40, y + r * 0.28, f.x, f.y, r * 0.30, 0x6d5a48, lw);
    g.roundRect(f.x - r * 0.24, f.y - r * 0.10, r * 0.48, r * 0.20, r * 0.06)
      .fill(0x8b765f).stroke({ width: lw, color: INK });
  }
  for (const s of [-1, 1]) {
    g.roundRect(x + s * r * 0.82, y - r * 0.52, r * 0.38, r * 0.46, r * 0.08)
      .fill(accent).stroke({ width: lw, color: INK });
  }
  g.circle(x, y - r * 0.28, r * 0.78).fill(0x8a7560).stroke({ width: lw, color: INK });
  g.circle(x, y - r * 0.28, r * 0.52).fill(0x3a302a).stroke({ width: lw, color: 0xc0a98c });
  g.poly([
    x, y - r * 0.72, x + r * 0.10, y - r * 0.40, x + r * 0.40, y - r * 0.28,
    x + r * 0.10, y - r * 0.16, x, y + r * 0.16, x - r * 0.10, y - r * 0.16,
    x - r * 0.40, y - r * 0.28, x - r * 0.10, y - r * 0.40,
  ]).fill(0xd9c5a4).stroke({ width: lw * 0.8, color: INK });
  for (const s of [-1, 1]) {
    g.roundRect(x + s * r * 0.48, y + r * 0.14, r * 0.22, r * 0.08, r * 0.04).fill(accent);
  }
  for (const s of [-1, 1]) {
    const bx = x + s * r * 0.72, by = y - r * 0.82;
    g.moveTo(bx - s * r * 0.14, by + r * 0.14).lineTo(bx + s * r * 0.24, by - r * 0.22)
      .stroke({ width: lw * 0.8, color: 0x5b6e58 });
    g.circle(bx + s * r * 0.24, by - r * 0.22, r * 0.07).fill(0x4aa8d8);
  }
  if (!moving && frame === 0) {
    g.circle(x, y - r * 0.28, r * 0.09).fill(0xf3d27a);
  }
}

/** 遗迹猎者（官方：星形核心、上下铜色尖翼刃与旋翼，空中悬浮振翼）。 */
function drawRuinHunter(rig: Rig, frame: number, blade: number): void {
  const { g, x, y, r, lw, dir } = rig;
  const flap = frame === 0 ? 0 : frame === 1 ? -0.16 : 0.16;
  for (const s of [-1, 1]) {
    const tipY = y + s * r * (1.18 + flap);
    const tipX = x + dir * r * (s < 0 ? 1.32 : 0.95);
    g.poly([
      x + dir * r * 0.10, y - r * 0.18,
      tipX, tipY,
      x + dir * r * 0.32, y + s * r * 0.12,
    ]).fill(blade).stroke({ width: lw, color: INK, join: 'round' });
    g.moveTo(x + dir * r * 0.22, y - r * 0.10)
      .lineTo(tipX - dir * r * 0.18, tipY + s * r * 0.10)
      .stroke({ width: lw * 0.8, color: 0xffd28a, alpha: 0.85 });
  }
  g.ellipse(x, y - r * 0.02, r * 0.62, r * 0.48).fill(0x8c7b67).stroke({ width: lw, color: INK });
  g.circle(x + dir * r * 0.10, y - r * 0.02, r * 0.30).fill(0x2e2622).stroke({ width: lw, color: 0xc8b08e });
  g.poly([
    x + dir * r * 0.10, y - r * 0.26, x + dir * r * 0.16, y - r * 0.08,
    x + dir * r * 0.34, y - r * 0.02, x + dir * r * 0.16, y + r * 0.04,
    x + dir * r * 0.10, y + r * 0.22, x + dir * r * 0.04, y + r * 0.04,
    x - dir * r * 0.14, y - r * 0.02, x + dir * r * 0.04, y - r * 0.08,
  ]).fill(0xf2c465).stroke({ width: lw * 0.7, color: INK });
  g.roundRect(x - dir * r * 0.72, y - r * 0.34, r * 0.28, r * 0.68, r * 0.08)
    .fill(blade).stroke({ width: lw, color: INK });
}

/** 三位丘丘王（官方：霜铠王冰角冰甲、岩盔王岩甲金晶、雷兜王紫鬃雷晶）。 */
function drawHilichurlKing(rig: Rig, kind: 'cryo' | 'geo' | 'electro'): void {
  const { g, x, y, r, lw, dir } = rig;
  const conf = {
    cryo: { skin: 0x20283c, mane: 0xdfeaf5, accent: 0x74c7f0, horn: 0x8fd8ff, dark: 0x3d5b8a },
    geo: { skin: 0x2f2b29, mane: 0x9a9388, accent: 0xe8a33b, horn: 0xf3c05b, dark: 0x6d5c44 },
    electro: { skin: 0x453858, mane: 0x3d2a5c, accent: 0xb06cf0, horn: 0xdad2e4, dark: 0x2b1e40 },
  }[kind];
  drawLegs(rig, conf.skin, conf.skin, conf.accent);
  drawTorso(g, x, y + r * 0.04, r * 1.08, conf.skin, lw);
  drawSkirt(g, x, y + r * 0.04, r * 1.08, conf.dark, lw);
  drawArms(rig, conf.skin, conf.mane, false);
  for (const s of [-1, 1]) {
    if (kind === 'geo') {
      // 岩盔王：厚重岩块肩甲
      g.poly([
        x + s * r * 0.44, y - r * 0.40, x + s * r * 0.94, y - r * 0.32,
        x + s * r * 1.00, y + r * 0.16, x + s * r * 0.76, y + r * 0.34,
        x + s * r * 0.40, y + r * 0.12,
      ]).fill(conf.mane).stroke({ width: lw, color: INK, join: 'round' });
    } else if (kind === 'cryo') {
      // 霜铠王：尖刺冰甲肩
      g.poly([
        x + s * r * 0.44, y - r * 0.34, x + s * r * 0.84, y - r * 0.56,
        x + s * r * 1.02, y - r * 0.20, x + s * r * 0.78, y + r * 0.24,
        x + s * r * 0.38, y + r * 0.08,
      ]).fill(conf.accent).stroke({ width: lw, color: INK, join: 'round' });
    } else {
      g.poly([
        x + s * r * 0.44, y - r * 0.34, x + s * r * 0.92, y - r * 0.20,
        x + s * r * 0.78, y + r * 0.24, x + s * r * 0.38, y + r * 0.08,
      ]).fill(conf.accent).stroke({ width: lw, color: INK, join: 'round' });
    }
  }
  drawMane(g, x, y, r, conf.mane, lw, 12, 1.18, 0.94);
  if (kind === 'electro') {
    for (const s of [-1, 1]) {
      g.poly([
        x + s * r * 0.30, y - r * 0.72,
        x + s * r * 0.76, y - r * 1.06,
        x + s * r * 0.86, y - r * 0.74,
        x + s * r * 0.46, y - r * 0.50,
      ]).fill(conf.horn).stroke({ width: lw, color: INK });
    }
    for (const [ox, oy] of [[-0.72, -0.92], [0.70, -0.92], [-0.82, -0.10], [0.82, -0.10]]) {
      g.poly([
        x + ox * r, y + (oy - 0.16) * r, x + (ox + 0.12) * r, y + oy * r,
        x + ox * r, y + (oy + 0.16) * r, x + (ox - 0.12) * r, y + oy * r,
      ]).fill(conf.accent).stroke({ width: lw * 0.8, color: INK });
    }
  } else if (kind === 'geo') {
    // 岩盔王：厚重岩角与岩冠
    for (const s of [-1, 1]) {
      g.poly([
        x + s * r * 0.36, y - r * 0.70, x + s * r * 0.74, y - r * 1.36,
        x + s * r * 0.96, y - r * 1.08, x + s * r * 0.88, y - r * 0.52,
        x + s * r * 0.48, y - r * 0.48,
      ]).fill(conf.horn).stroke({ width: lw, color: INK, join: 'round' });
    }
    g.poly([
      x - r * 0.42, y - r * 0.72, x - r * 0.22, y - r * 1.06,
      x, y - r * 0.86, x + r * 0.22, y - r * 1.06, x + r * 0.42, y - r * 0.72,
    ]).fill(conf.horn).stroke({ width: lw * 0.8, color: INK });
  } else {
    // 霜铠王：高耸冰晶长角 + 冰冠
    drawHorns(g, x, y, r, conf.horn, lw, 1.12, 1.46);
    g.poly([
      x - r * 0.36, y - r * 0.76, x - r * 0.14, y - r * 1.24,
      x, y - r * 0.84, x + r * 0.14, y - r * 1.24, x + r * 0.36, y - r * 0.76,
    ]).fill(conf.horn).stroke({ width: lw * 0.8, color: INK });
  }
  g.poly([
    x - r * 0.40, y - r * 0.80, x + r * 0.40, y - r * 0.80,
    x + r * 0.34, y - r * 0.30, x, y - r * 0.14,
    x - r * 0.34, y - r * 0.30,
  ]).fill(kind === 'cryo' ? 0xc8d8ec : BONE).stroke({ width: lw, color: INK, join: 'round' });
  for (const s of [-1, 1]) {
    g.ellipse(x + s * r * 0.17, y - r * 0.56, r * 0.09, r * 0.11).fill(conf.accent);
  }
  if (kind === 'electro') {
    g.poly([
      x - r * 0.18, y - r * 0.78, x, y - r * 0.64,
      x + r * 0.18, y - r * 0.78, x + r * 0.10, y - r * 0.62,
      x, y - r * 0.68, x - r * 0.10, y - r * 0.62,
    ]).fill(0xe3913c);
  } else {
    g.poly([
      x, y - r * 0.78, x + r * 0.10, y - r * 0.66,
      x, y - r * 0.54, x - r * 0.10, y - r * 0.66,
    ]).fill(conf.accent);
  }
  for (let k = -2; k <= 2; k++) {
    g.circle(x + k * r * 0.16, y - r * 0.08 + Math.abs(k) * r * 0.05, r * 0.065)
      .fill(BONE).stroke({ width: lw * 0.6, color: INK });
  }
  drawAuraArc(g, x + dir * r * 0.18, y, r * 1.06, conf.accent, lw, 0.78);
}

/** 主入口：按敌人配置绘制官方设计图风格的 Q 版矢量造型与步态。 */
export function drawEnemyBody(
  g: Graphics, e: RuntimeEnemy, frame = 0, flipX = false, radius = e.radius,
): void {
  const x = e.x, y = e.y, r = radius;
  const rig = makeRig(g, e, frame, flipX, r);
  g.ellipse(x, y + r * 0.92, r * 0.98, r * 0.30).fill({ color: 0x080c16, alpha: 0.34 });
  const shieldCol = e.shield ? (ELEMENT_COLOR[e.shield.element] ?? 0xffd166) : 0;
  const visual = e.visualOf ?? e.defId;

  switch (visual) {
    case 'hillichurl': drawHillichurl(rig); break;
    case 'archer': drawArcher(rig); break;
    case 'shaman': drawShaman(rig, shieldCol || 0x5fe3c0); break;
    case 'brute': drawBrute(rig, shieldCol, e.defId === 'miniBrute' ? 'geo' : 'normal'); break;
    case 'abyssMage': drawAbyssMage(rig, shieldCol, e.defId === 'miniAbyssMage' ? 'cryo' : 'normal'); break;
    case 'ruinGuard': drawRuinGuard(rig, frame, e.defId === 'miniRuinGuard' ? 0xd99b42 : 0xc96b2c); break;
    case 'ruinHunter': drawRuinHunter(rig, frame, e.defId === 'miniRuinHunter' ? 0x5aa9c4 : 0xb56b33); break;
    case 'bossCryo': drawHilichurlKing(rig, 'cryo'); break;
    case 'bossGeo': drawHilichurlKing(rig, 'geo'); break;
    case 'bossElectro': drawHilichurlKing(rig, 'electro'); break;
    default: {
      g.circle(x, y, r).fill(0xe06c75).stroke({ width: 1.6, color: 0xf4f6ff, alpha: 0.85 });
      g.circle(x - r * 0.3, y - r * 0.32, r * 0.32).fill({ color: 0xffffff, alpha: 0.25 });
    }
  }
}

/** 图鉴预览：以目录敌人为原型构造站立帧，复用棋盘完全一致的矢量绘制。 */
export function drawEnemyPreview(g: Graphics, def: EnemyEntry, radius = 36, frame = 0): void {
  const preview: RuntimeEnemy = {
    id: 0, defId: def.id, name: def.name, hp: def.hp, maxHp: def.hp,
    speed: def.speed, radius: def.radius, shield: null,
    points: def.points, signExp: def.signExp ?? 10, boss: !!def.boss,
    bossTier: def.bossTier ?? null, elite: false, visualOf: def.visualOf,
    pathIndex: 0, segT: 0, progress: 0, x: 60, y: 60,
    auras: new Map(), frozenTimer: 0, bindTimer: 0, slowFactor: 1, slowTimer: 0,
    control: defaultControlState(),
    allResDown: 0, allResTimer: 0, anemoResStacks: 0, anemoResTimer: 0,
    fieldDots: [], physResistDown: 0, physResistTimer: 0,
    dotTimer: 0, dotInterval: 0.5, dotDps: 0, dotElement: '',
    healTimer: 0, healRatio: 0, healInterval: 15, healDuration: 5, healRadius: 120, healAuraTimer: 0, healFloatTimer: 0, healFloatAccum: 0, regenPerSec: 0,
    defAdd: 0, markTimer: 0, markBonus: 0, defDownTimer: 0, defDown: 0,
    coreDamageAdd: 0, shieldMul: 1, talents: [], alive: true, reachedCore: false,
  };
  drawEnemyBody(g, preview, frame, false, radius);
}
