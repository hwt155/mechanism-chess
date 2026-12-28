import { Graphics } from 'pixi.js';
import type { RuntimeEnemy } from '../core/types';
import { ELEMENT_COLOR } from './palette';

/** 按原作 10 种敌人原型绘制差异化卡通外形。 */
export function drawEnemyBody(g: Graphics, e: RuntimeEnemy): void {
  const x = e.x, y = e.y, r = e.radius;
  g.ellipse(x, y + r * 0.82, r * 1.02, r * 0.38).fill({ color: 0x080c16, alpha: 0.45 });
  const shieldCol = e.shield ? (ELEMENT_COLOR[e.shield.element] ?? 0xffd166) : 0;

  switch (e.visualOf ?? e.defId) {
    case 'hillichurl': {
      g.poly([x - r * 0.75, y - r * 0.3, x - r * 1.05, y - r * 1.15, x - r * 0.3, y - r * 0.7])
        .fill(0xe7dfd2).stroke({ width: 1, color: 0x6d5b48 });
      g.poly([x + r * 0.75, y - r * 0.3, x + r * 1.05, y - r * 1.15, x + r * 0.3, y - r * 0.7])
        .fill(0xe7dfd2).stroke({ width: 1, color: 0x6d5b48 });
      g.circle(x, y, r * 0.88).fill(0x8f5e46).stroke({ width: 1.4, color: 0x3e2c24 });
      g.roundRect(x - r * 0.52, y - r * 0.36, r * 1.04, r * 0.62, 2)
        .fill(0xf0e6d6).stroke({ width: 1, color: 0x5c4b3b });
      g.circle(x - r * 0.24, y - r * 0.08, 1.6).fill(0xd34b3a);
      g.circle(x + r * 0.24, y - r * 0.08, 1.6).fill(0xd34b3a);
      break;
    }
    case 'archer': {
      g.circle(x, y, r * 0.78).fill(0xa17454).stroke({ width: 1.3, color: 0x413029 });
      g.poly([x - r * 0.5, y - r * 0.4, x - r * 0.9, y - r * 1.2, x + r * 0.1, y - r * 0.75])
        .fill(0xefe4d2).stroke({ width: 1, color: 0x685341 });
      g.moveTo(x - r * 1.1, y - r * 0.9).arc(x - r * 0.4, y, r * 1.05, Math.PI * 0.65, Math.PI * 1.35)
        .stroke({ width: 2, color: 0xd7b57a });
      g.moveTo(x - r * 1.1, y - r * 0.9).lineTo(x - r * 1.1, y + r * 0.9).stroke({ width: 0.8, color: 0xf0e0c2 });
      break;
    }
    case 'shaman': {
      g.poly([x, y - r * 1.3, x + r * 0.9, y + r * 0.85, x - r * 0.9, y + r * 0.85])
        .fill(0x355a6e).stroke({ width: 1.3, color: 0x91c4b4 });
      g.circle(x, y - r * 0.45, r * 0.48).fill(0xe8dcc8).stroke({ width: 1, color: 0x6b5541 });
      g.moveTo(x + r * 0.85, y - r * 1.3).lineTo(x + r * 0.85, y + r * 0.9).stroke({ width: 1.8, color: 0x8c6d42 });
      g.circle(x + r * 0.85, y - r * 1.3, 3.6).fill(0x7ce0b0).stroke({ width: 1, color: 0xffffff });
      break;
    }
    case 'brute': {
      g.circle(x - r * 0.95, y + r * 0.1, r * 0.42).fill(0x7b5140).stroke({ width: 1.2, color: 0x3a2922 });
      g.circle(x + r * 0.95, y + r * 0.1, r * 0.42).fill(0x7b5140).stroke({ width: 1.2, color: 0x3a2922 });
      g.roundRect(x - r * 0.78, y - r * 0.72, r * 1.56, r * 1.42, 4)
        .fill(0x8c4c3c).stroke({ width: 1.5, color: 0x3e2721 });
      g.poly([x - r * 0.5, y - r * 0.65, x - r * 0.95, y - r * 1.2, x - r * 0.1, y - r * 0.85]).fill(0xeee2d2);
      g.poly([x + r * 0.5, y - r * 0.65, x + r * 0.95, y - r * 1.2, x + r * 0.1, y - r * 0.85]).fill(0xeee2d2);
      g.circle(x - r * 0.25, y - r * 0.2, 1.7).fill(0xffcf6b);
      g.circle(x + r * 0.25, y - r * 0.2, 1.7).fill(0xffcf6b);
      break;
    }
    case 'abyssMage': {
      g.poly([x, y - r * 1.45, x + r * 0.88, y + r * 0.85, x - r * 0.88, y + r * 0.85])
        .fill(0x2a3252).stroke({ width: 1.3, color: shieldCol || 0x9bb4e8 });
      g.poly([x, y - r * 1.45, x + r * 0.35, y - r * 0.85, x - r * 0.35, y - r * 0.85])
        .fill(shieldCol || 0x8d6fd8).stroke({ width: 1, color: 0xffffff });
      g.circle(x, y - r * 0.35, r * 0.28).fill(shieldCol || 0x9ad8ff).stroke({ width: 1.2, color: 0xffffff });
      g.circle(x, y + r * 0.35, r * 0.45).fill({ color: shieldCol || 0x6d7fc4, alpha: 0.5 });
      break;
    }
    case 'ruinGuard': {
      g.roundRect(x - r * 0.9, y + r * 0.45, r * 0.5, r * 0.65, 2).fill(0x6b7280).stroke({ width: 1, color: 0x2b313d });
      g.roundRect(x + r * 0.4, y + r * 0.45, r * 0.5, r * 0.65, 2).fill(0x6b7280).stroke({ width: 1, color: 0x2b313d });
      g.circle(x, y, r * 0.92).fill(0x8e96a3).stroke({ width: 1.6, color: 0xd3dae4 });
      g.roundRect(x - r * 0.45, y - r * 0.24, r * 0.9, r * 0.46, 3)
        .fill(0x2d3542).stroke({ width: 1, color: 0xe0bd74 });
      g.circle(x, y - r * 0.02, 3.2).fill(0xffb347).stroke({ width: 1, color: 0xfff0c4 });
      break;
    }
    case 'ruinHunter': {
      g.poly([x - r * 1.3, y - r * 0.3, x - r * 0.4, y + r * 0.25, x - r * 0.6, y - r * 0.85])
        .fill(0x788394).stroke({ width: 1, color: 0xd9e3ee });
      g.poly([x + r * 1.3, y - r * 0.3, x + r * 0.4, y + r * 0.25, x + r * 0.6, y - r * 0.85])
        .fill(0x788394).stroke({ width: 1, color: 0xd9e3ee });
      g.ellipse(x, y, r * 0.65, r * 0.95).fill(0x4a5568).stroke({ width: 1.5, color: 0xd9e3ee });
      g.circle(x, y - r * 0.1, 3.5).fill(0x7fe3ff).stroke({ width: 1, color: 0xffffff });
      g.moveTo(x - r, y - r * 1.15).lineTo(x + r, y - r * 1.15).stroke({ width: 1.6, color: 0xe0bd74 });
      break;
    }
    case 'bossCryo':
    case 'bossGeo':
    case 'bossElectro': {
      const main = e.defId === 'bossCryo' ? 0x4a9fc9 : e.defId === 'bossGeo' ? 0xb08a4c : 0x8753c9;
      const accent = e.defId === 'bossCryo' ? 0xbef4ff : e.defId === 'bossGeo' ? 0xf0d79b : 0xe0c4ff;
      // 巨角 + 肩甲 + 王冠
      g.poly([x - r * 0.65, y - r * 0.55, x - r * 1.25, y - r * 1.35, x - r * 0.2, y - r * 0.9]).fill(accent);
      g.poly([x + r * 0.65, y - r * 0.55, x + r * 1.25, y - r * 1.35, x + r * 0.2, y - r * 0.9]).fill(accent);
      g.circle(x - r * 0.9, y + r * 0.1, r * 0.45).fill(main).stroke({ width: 1.2, color: accent });
      g.circle(x + r * 0.9, y + r * 0.1, r * 0.45).fill(main).stroke({ width: 1.2, color: accent });
      g.roundRect(x - r * 0.72, y - r * 0.72, r * 1.44, r * 1.5, 4)
        .fill(main).stroke({ width: 2, color: accent });
      g.poly([x - r * 0.48, y - r * 0.72, x - r * 0.3, y - r * 1.18, x, y - r * 0.82,
        x + r * 0.3, y - r * 1.18, x + r * 0.48, y - r * 0.72]).fill(accent);
      g.circle(x - r * 0.26, y - r * 0.2, 2.2).fill(0xffdf7a);
      g.circle(x + r * 0.26, y - r * 0.2, 2.2).fill(0xffdf7a);
      g.circle(x, y + r * 0.35, r * 0.22).fill({ color: accent, alpha: 0.75 });
      break;
    }
    default: {
      g.circle(x, y, r).fill(0xe06c75).stroke({ width: 1.6, color: 0xf4f6ff, alpha: 0.85 });
      g.circle(x - r * 0.3, y - r * 0.32, r * 0.32).fill({ color: 0xffffff, alpha: 0.25 });
    }
  }
}
