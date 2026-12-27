import { Graphics } from 'pixi.js';
import type { GameSnapshot } from '../core/types';

type Effect = GameSnapshot['effects'][number];

/** 7 种元素反应的差异化视觉造型（与官方反应配色一致）。 */
export function drawReactionShape(
  g: Graphics, fx: Effect, col: number, alpha: number, r: number, elapsed: number,
): void {
  const { x, y } = fx;
  switch (fx.element) {
    case 'vaporize': {
      g.circle(x, y, r * 0.6).fill({ color: col, alpha: alpha * 0.24 }).stroke({ width: 2, color: 0xffd1a6, alpha });
      for (let k = 0; k < 3; k++) {
        const ox = (k - 1) * r * 0.42;
        g.moveTo(x + ox, y + r * 0.25);
        g.arc(x + ox, y - r * 0.1, r * 0.28, 0.2, Math.PI * 1.25)
          .stroke({ width: 2, color: 0xfff0d8, alpha: alpha * 0.9 });
      }
      break;
    }
    case 'melt': {
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3;
        const px = x + Math.cos(a) * r * 0.75, py = y + Math.sin(a) * r * 0.75;
        g.poly([px, py - 5, px + 5, py, px, py + 5, px - 5, py])
          .fill({ color: col, alpha: alpha * 0.85 }).stroke({ width: 1, color: 0xfff4d0, alpha });
      }
      break;
    }
    case 'overload': {
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4 + 0.2;
        g.moveTo(x + Math.cos(a) * r * 0.35, y + Math.sin(a) * r * 0.35)
          .lineTo(x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r * 1.25)
          .stroke({ width: 2.6, color: k % 2 ? 0xffd166 : col, alpha });
      }
      g.circle(x, y, r * 0.45).fill({ color: 0xfff2cf, alpha: alpha * 0.8 });
      break;
    }
    case 'electroCharged': {
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + 0.3;
        const sx = x + Math.cos(a) * r * 0.2, sy = y + Math.sin(a) * r * 0.2;
        const ex = x + Math.cos(a) * r * 1.2, ey = y + Math.sin(a) * r * 1.2;
        g.moveTo(sx, sy)
          .lineTo((sx + ex) / 2 + 5, (sy + ey) / 2 - 6)
          .lineTo((sx + ex) / 2 - 4, (sy + ey) / 2 + 5)
          .lineTo(ex, ey).stroke({ width: 2.2, color: 0xb9e8ff, alpha });
      }
      break;
    }
    case 'superconduct': {
      g.poly([x, y - r * 0.85, x + r * 0.7, y, x, y + r * 0.85, x - r * 0.7, y])
        .fill({ color: col, alpha: alpha * 0.3 }).stroke({ width: 2, color: 0xe3d4ff, alpha });
      g.moveTo(x - r, y).lineTo(x + r, y).moveTo(x, y - r).lineTo(x, y + r)
        .stroke({ width: 1.6, color: 0xffffff, alpha: alpha * 0.8 });
      break;
    }
    case 'freeze': {
      g.poly([x, y - r * 0.9, x + r * 0.78, y - r * 0.45, x + r * 0.78, y + r * 0.45,
        x, y + r * 0.9, x - r * 0.78, y + r * 0.45, x - r * 0.78, y - r * 0.45])
        .fill({ color: 0x8ee8ff, alpha: alpha * 0.32 }).stroke({ width: 2, color: 0xe4fbff, alpha });
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3;
        g.moveTo(x + Math.cos(a) * r * 0.35, y + Math.sin(a) * r * 0.35)
          .lineTo(x + Math.cos(a) * r * 1.05, y + Math.sin(a) * r * 1.05)
          .stroke({ width: 1.6, color: 0xffffff, alpha: alpha * 0.8 });
      }
      break;
    }
    case 'swirl': {
      for (let k = 0; k < 3; k++) {
        const a = k * Math.PI * 2 / 3 + elapsed;
        g.moveTo(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25);
        g.arc(x, y, r * 0.75, a, a + 1.5).stroke({ width: 2.4, color: col, alpha });
      }
      break;
    }
    default: {
      g.circle(x, y, r).stroke({ width: 2, color: col, alpha });
    }
  }
}
