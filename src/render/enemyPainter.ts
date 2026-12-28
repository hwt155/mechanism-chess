import { Container, Graphics, Texture } from 'pixi.js';
import type { RuntimeEnemy } from '../core/types';
import type { RenderContext, TextOptions } from './boardPainter';
import { drawEnemyBody } from './enemyShapes';
import { ELEMENT_COLOR, ELEMENT_GLYPH, ELEMENT_ICON_ID } from './palette';

/** 敌人绘制所需的渲染上下文；由 PixiRenderer 实现。 */
export interface EnemyRenderContext extends RenderContext {
  readonly enemyLayer: Container;
  readonly showHp: boolean;
  text(str: string, x: number, y: number, opts?: TextOptions): void;
  sprite(tex: Texture | undefined, x: number, y: number, size: number, alpha?: number, layer?: Container): void;
  elementTexture(id: string): Texture | undefined;
}

/** 敌人：原型外形 + 数值血条/护盾条 + 图标化元素附着 + 状态徽记。 */
export function drawEnemy(ctx: EnemyRenderContext, e: RuntimeEnemy, views: Map<number, Graphics>): void {
  const g = ctx.acquire();
  const r = e.radius;

  if (e.slowFactor < 0.95) g.circle(e.x, e.y, r + 5).stroke({ width: 1.4, color: 0x6fb3d9, alpha: 0.65 });
  if (e.markTimer > 0) {
    g.circle(e.x, e.y, r + 9).stroke({ width: 1.5, color: 0xff8a65, alpha: 0.8 });
    g.moveTo(e.x - r - 11, e.y).lineTo(e.x - r - 6, e.y)
      .moveTo(e.x + r + 6, e.y).lineTo(e.x + r + 11, e.y)
      .stroke({ width: 1.5, color: 0xff8a65, alpha: 0.8 });
  }
  if (e.dotTimer > 0) {
    g.circle(e.x, e.y, r + 3).stroke({ width: 2, color: ELEMENT_COLOR[e.dotElement] ?? 0xff9a4d, alpha: 0.55 });
  }
  if (e.allResDown > 0) {
    g.circle(e.x, e.y, r + 6).stroke({ width: 1.6, color: 0x9befff, alpha: 0.75 });
  }
  if (e.anemoResStacks > 0) {
    for (let k = 0; k < e.anemoResStacks; k++) {
      const a = -Math.PI / 2 + k * 0.7;
      g.arc(e.x, e.y, r + 7, a, a + 0.45).stroke({ width: 2, color: 0x6ee5b8, alpha: 0.85 });
    }
  }
  for (const dot of e.fieldDots) {
    const col = ELEMENT_COLOR[dot.element] ?? 0xffffff;
    g.circle(e.x, e.y, r + 4).stroke({ width: 1.6, color: col, alpha: 0.7 });
    g.circle(e.x - r - 3, e.y + 3, 2.6).fill({ color: col, alpha: 0.85 });
    g.circle(e.x + r + 3, e.y - 3, 2.6).fill({ color: col, alpha: 0.85 });
  }
  drawEnemyBody(g, e);

  if (e.bossTier) {
    const major = e.bossTier === 'major';
    g.circle(e.x, e.y, r + (major ? 11 : 8))
      .stroke({ width: major ? 3 : 2, color: major ? 0xffb347 : 0xffd166, alpha: 0.92 });
  }
  if (e.shield && e.shield.hp > 0) {
    const sc = ELEMENT_COLOR[e.shield.element] ?? 0xffd166;
    const ratio = Math.max(0, e.shield.hp / e.shield.maxHp);
    g.circle(e.x, e.y, r + 5).stroke({ width: 2.4, color: sc, alpha: 0.95 });
    if (ratio < 1) {
      g.moveTo(e.x, e.y - (r + 7.5));
      g.arc(e.x, e.y, r + 7.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
        .stroke({ width: 2.6, color: sc, alpha: 0.95 });
    }
    g.circle(e.x + r + 5, e.y - r - 4, 6).fill(0x141a29).stroke({ width: 1.2, color: sc });
  }
  ctx.enemyLayer.addChild(g);

  const tier = e.bossTier;
  const w = tier ? Math.max(54, r * 3.4) : Math.max(28, r * 2.7);
  const barY = e.y - r - (e.shield ? 24 : 14);
  const hpRatio = Math.max(0, e.hp / e.maxHp);

  const hb = ctx.acquire();
  hb.roundRect(e.x - w / 2 - 1, barY - 1, w + 2, tier ? 9 : 6, 3)
    .fill(0x4a3119)
    .stroke({ width: tier ? 1.6 : 1, color: tier === 'major' ? 0xffb347 : 0xfff6dc, alpha: 0.95 });
  hb.roundRect(e.x - w / 2, barY, w * hpRatio, tier ? 7 : 4, 2).fill(hpRatio > 0.4 ? 0x79cc4b : 0xef6b62);
  if (e.shield && e.shield.hp > 0) {
    const sc = ELEMENT_COLOR[e.shield.element] ?? 0xffd166;
    const sr = Math.max(0, e.shield.hp / e.shield.maxHp);
    hb.roundRect(e.x - w / 2 - 1, barY + 5, w + 2, 5, 2.5).fill(0x4a3119).stroke({ width: 0.9, color: sc, alpha: 0.85 });
    hb.roundRect(e.x - w / 2, barY + 6, w * sr, 3, 1.5).fill(sc);
  }
  ctx.enemyLayer.addChild(hb);

  if (tier) {
    ctx.text(tier === 'major' ? '大首领' : '小首领', e.x, barY - 20, {
      size: 10, fill: tier === 'major' ? 0xffd166 : 0xfff0c4, stroke: 0x4a3119, strokeWidth: 2,
    });
  }

  if (ctx.showHp) {
    ctx.text(`${Math.ceil(Math.max(0, e.hp))}`, e.x, barY - 7, { size: 9, fill: 0xffffff, stroke: 0x4a3119, strokeWidth: 2 });
    if (e.shield && e.shield.hp > 0) {
      ctx.text(`${ELEMENT_GLYPH[e.shield.element] ?? '盾'} ${Math.ceil(e.shield.hp)}`, e.x, barY + 15, {
        size: 9, fill: ELEMENT_COLOR[e.shield.element] ?? 0xffd166, stroke: 0x4a3119, strokeWidth: 2,
      });
    }
  }
  if (e.shield && e.shield.hp > 0) {
    ctx.sprite(ctx.elementTexture(ELEMENT_ICON_ID[e.shield.element] ?? ''),
      e.x + r + 5, e.y - r - 4, 12, 1, ctx.enemyLayer);
  }

  // 元素附着图标（官方元素徽记）
  const auras = [...e.auras.keys()];
  auras.forEach((el, idx) => {
    const col = ELEMENT_COLOR[el] ?? 0xffffff;
    const ax = e.x + (idx - (auras.length - 1) / 2) * 13;
    const ay = e.y + r + 10;
    const ag = ctx.acquire();
    ag.circle(ax, ay, 6).fill(0x111726).stroke({ width: 1.4, color: col, alpha: 0.95 });
    ctx.enemyLayer.addChild(ag);
    ctx.sprite(ctx.elementTexture(ELEMENT_ICON_ID[el] ?? ''), ax, ay, 11, 1, ctx.enemyLayer);
  });

  if (e.frozenTimer > 0) {
    const fg = ctx.acquire();
    fg.circle(e.x, e.y, r + 6).fill({ color: 0x7fe3ff, alpha: 0.28 })
      .stroke({ width: 2, color: 0xbef4ff, alpha: 0.95 });
    for (let k = 0; k < 4; k++) {
      const ang = k * Math.PI / 2 + Math.PI / 4;
      fg.moveTo(e.x + Math.cos(ang) * (r + 3), e.y + Math.sin(ang) * (r + 3))
        .lineTo(e.x + Math.cos(ang) * (r + 11), e.y + Math.sin(ang) * (r + 11))
        .stroke({ width: 2, color: 0xe4fbff, alpha: 0.9 });
    }
    ctx.enemyLayer.addChild(fg);
  }
  if (e.bindTimer > 0) {
    const bg = ctx.acquire();
    bg.circle(e.x, e.y, r + 9).stroke({ width: 2.2, color: 0xc4a2ff, alpha: 0.95 });
    bg.moveTo(e.x - r - 9, e.y - r - 4).lineTo(e.x + r + 9, e.y + r + 4)
      .stroke({ width: 1.5, color: 0xc4a2ff, alpha: 0.8 });
    ctx.enemyLayer.addChild(bg);
  }
  views.set(e.id, g);
}
