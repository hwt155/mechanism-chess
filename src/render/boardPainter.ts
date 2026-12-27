import { Container, Graphics } from 'pixi.js';
import type { Catalog } from '../data/schema';
import type { GameSnapshot } from '../core/types';

export interface TextOptions {
  size?: number;
  fill?: number;
  stroke?: number;
  strokeWidth?: number;
  alpha?: number;
  shadow?: number;
  layer?: Container;
}

/** 棋盘绘图所需的渲染上下文；由 PixiRenderer 实现。 */
export interface RenderContext {
  readonly catalog: Catalog;
  readonly elapsed: number;
  readonly showEndHp: boolean;
  readonly staticLayer: Container;
  readonly dynamicBoardLayer: Container;
  readonly focusLayer: Container;
  readonly overlayLayer: Container;
  acquire(): Graphics;
  releaseAll(layer: Container, map?: Map<number, Graphics>): void;
  text(str: string, x: number, y: number, opts?: TextOptions): void;
}

/** 静态棋盘、动态出入口与终点完整值血条绘制。 */
export class BoardPainter {
  /** 当前棋阵的机关基座像素中心。 */
  pads: Array<{ x: number; y: number }> = [];
  private stageKey = '';

  constructor(private readonly ctx: RenderContext) {}

  /** 石板庭院 + 鎏金纹饰 + 石砌路径 + 八角基座 + 出怪漩涡 / 阵枢。 */
  syncStage(stage: number, endless: boolean): void {
    const { catalog } = this.ctx;
    const mapId = catalog.maps.stages[stage - 1]?.map ?? 'zhenxianqiao';
    const mirror = !endless && !!catalog.maps.stages[stage - 1]?.mirrorX;
    const key = `${mapId}:${mirror}`;
    if (key === this.stageKey) return;
    this.stageKey = key;
    this.ctx.releaseAll(this.ctx.staticLayer);

    const map = catalog.maps.maps.find((m) => m.id === mapId)!;
    const { cols, rows, cellPx } = catalog.maps.meta.grid!;
    const paths = mirror ? map.paths.map((p) => p.map(([c, r]) => [19 - c, r] as [number, number])) : map.paths;
    const pads = mirror ? map.pads.map(([c, r]) => [19 - c, r] as [number, number]) : map.pads;
    this.pads = pads.map(([c, r]) => ({ x: c * cellPx + cellPx / 2, y: r * cellPx + cellPx / 2 }));
    const boardW = cols * cellPx;
    const boardH = rows * cellPx;

    // 明亮草地棋盘：柔和交替草格 + 草丛与小花点缀
    const bg = new Graphics();
    bg.rect(0, 0, boardW, boardH).fill(0x9fd969);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cellPx, y = r * cellPx;
        const fill = (c + r) % 2 === 0 ? 0xb6e87c : 0xa9df6e;
        bg.roundRect(x + 1, y + 1, cellPx - 2, cellPx - 2, 6).fill(fill);
        bg.roundRect(x + 3, y + 3, cellPx - 6, 2, 1).fill({ color: 0xd9f7aa, alpha: 0.55 });
        if ((c * 3 + r * 5) % 7 === 0) {
          bg.poly([x + 9, y + 22, x + 12, y + 15, x + 14, y + 22, x + 17, y + 17, x + 19, y + 22])
            .fill({ color: 0x7bc247, alpha: 0.65 });
        } else if ((c * 5 + r * 2) % 11 === 0) {
          bg.circle(x + 20, y + 20, 2.4).fill(0xfff4c2);
          bg.circle(x + 20, y + 20, 1).fill(0xffc94d);
        }
      }
    }
    bg.roundRect(3, 3, boardW - 6, boardH - 6, 14).stroke({ width: 4, color: 0x8c5a2b, alpha: 0.95 });
    bg.roundRect(9, 9, boardW - 18, boardH - 18, 10).stroke({ width: 1.6, color: 0xfff3d0, alpha: 0.75 });
    for (const [nx, ny] of [[14, 14], [boardW - 14, 14], [14, boardH - 14], [boardW - 14, boardH - 14]]) {
      bg.circle(nx, ny, 3.6).fill(0xe5b26e).stroke({ width: 1.4, color: 0x8c5a2b });
    }

    // 暖色石子行进路径
    const path = new Graphics();
    for (const line of paths) {
      const pts = line.map(([c, r]) => [c * cellPx + cellPx / 2, r * cellPx + cellPx / 2] as const);
      const stroke = (width: number, color: number, alpha: number) => {
        path.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) path.lineTo(pts[i][0], pts[i][1]);
        path.stroke({ width, color, alpha, cap: 'round', join: 'round' });
      };
      stroke(42, 0x8c5a2b, 0.95);
      stroke(36, 0xe8c68b, 0.98);
      stroke(30, 0xf5dfb0, 0.98);
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        const len = Math.hypot(x1 - x0, y1 - y0);
        const steps = Math.max(1, Math.floor(len / 22));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t;
          path.circle(px, py, 1.8).fill({ color: 0xd9ae72, alpha: 0.6 });
        }
      }
    }

    // 圆润木石安置台
    const padsG = new Graphics();
    for (const [c, r] of pads) {
      const x = c * cellPx + cellPx / 2;
      const y = r * cellPx + cellPx / 2;
      padsG.circle(x, y + 2, 20).fill({ color: 0x4b8a2c, alpha: 0.35 });
      padsG.circle(x, y, 20).fill(0xe8b977).stroke({ width: 2.6, color: 0x8c5a2b });
      padsG.circle(x, y, 15.5).fill(0xfff6dc).stroke({ width: 1.4, color: 0xc78a48 });
      padsG.circle(x, y, 6).stroke({ width: 1.2, color: 0xc78a48, alpha: 0.85 });
      padsG.circle(x, y, 2.4).fill(0xe88418);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + Math.PI / 4;
        padsG.circle(x + Math.cos(a) * 17.5, y + Math.sin(a) * 17.5, 1.3).fill(0x8c5a2b);
      }
    }
    this.ctx.staticLayer.addChild(bg, path, padsG);
  }

  /** 动态出入口：紫色漩涡与蓝色棋阵阵枢，带呼吸光效。 */
  drawPortals(snap: GameSnapshot): void {
    this.ctx.releaseAll(this.ctx.dynamicBoardLayer);
    const { catalog, elapsed } = this.ctx;
    const stage = catalog.maps.stages[snap.stage - 1];
    const map = catalog.maps.maps.find((m) => m.id === (stage?.map ?? 'zhenxianqiao'))!;
    const mirror = !snap.endless && !!stage?.mirrorX;
    const { cellPx } = catalog.maps.meta.grid!;
    const paths = mirror ? map.paths.map((p) => p.map(([c, r]) => [19 - c, r] as [number, number])) : map.paths;
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.4);
    for (const line of paths) {
      const [sc, sr] = line[0];
      const [ec, er] = line[line.length - 1];
      const sx = sc * cellPx + cellPx / 2, sy = sr * cellPx + cellPx / 2;
      const ex = ec * cellPx + cellPx / 2, ey = er * cellPx + cellPx / 2;
      const g = this.ctx.acquire();
      g.circle(sx, sy, 23 + pulse * 2).fill({ color: 0xb794f6, alpha: 0.32 });
      g.circle(sx, sy, 18).fill(0x7c4bc4).stroke({ width: 3, color: 0x4a287c });
      g.circle(sx, sy, 13).fill(0xa77be8).stroke({ width: 1.6, color: 0xe7d6ff });
      for (let k = 0; k < 3; k++) {
        const ang = elapsed * 1.3 + k * Math.PI * 2 / 3;
        g.moveTo(sx + Math.cos(ang) * 10, sy + Math.sin(ang) * 10);
        g.arc(sx, sy, 10, ang, ang + 1.4).stroke({ width: 2, color: 0xf2e6ff, alpha: 0.9 });
      }
      g.circle(sx - 4, sy - 5, 3).fill({ color: 0xffffff, alpha: 0.65 });
      g.circle(ex, ey, 24 + pulse * 2).fill({ color: 0x7fd0ff, alpha: 0.3 });
      g.roundRect(ex - 17, ey - 17, 34, 34, 9).fill(0x4d9fe6).stroke({ width: 3, color: 0x275993 });
      g.roundRect(ex - 12, ey - 12, 24, 24, 6).fill(0xdbf3ff).stroke({ width: 1.5, color: 0xffffff });
      g.circle(ex, ey, 6 + pulse * 1.2).fill(0x4db8f0).stroke({ width: 1.2, color: 0xfff6d8 });
      this.ctx.dynamicBoardLayer.addChild(g);
    }
  }

  /** 地图终点完整值血条与数值（挂在阵枢下方/上方，替代顶部血量显示）。 */
  drawEndHp(snap: GameSnapshot): void {
    if (!this.ctx.showEndHp || snap.phase === 'menu') return;
    const { catalog } = this.ctx;
    const stage = catalog.maps.stages[snap.stage - 1];
    const map = catalog.maps.maps.find((m) => m.id === (stage?.map ?? 'zhenxianqiao'));
    if (!map) return;
    const mirror = !snap.endless && !!stage?.mirrorX;
    const { cellPx, rows } = catalog.maps.meta.grid!;
    const ratio = Math.max(0, Math.min(1, snap.coreHp / Math.max(1, snap.maxCoreHp)));
    const locs = new Set<string>();
    for (const line of map.paths) {
      const [ec, er] = line[line.length - 1];
      const ex = (mirror ? 19 - ec : ec) * cellPx + cellPx / 2;
      const ey = er * cellPx + cellPx / 2;
      const key = `${Math.round(ex)},${Math.round(ey)}`;
      if (locs.has(key)) continue;
      locs.add(key);
      const y = ey > (rows - 2) * cellPx ? ey - 34 : ey + 30;
      const w = 52;
      const g = this.ctx.acquire();
      g.roundRect(ex - w / 2 - 2, y - 2, w + 4, 11, 6)
        .fill({ color: 0x5b3e23, alpha: 0.9 }).stroke({ width: 1.2, color: 0xfff6d8 });
      g.roundRect(ex - w / 2, y, Math.max(1, w * ratio), 7, 4)
        .fill(ratio > 0.35 ? 0x6ed35a : 0xef6b62);
      g.circle(ex - w / 2 - 9, y + 4, 3).fill(0xf06272);
      g.circle(ex - w / 2 - 6, y + 4, 3).fill(0xf06272);
      g.poly([ex - w / 2 - 11, y + 5, ex - w / 2 - 4, y + 5, ex - w / 2 - 7.5, y + 10])
        .fill(0xf06272);
      this.ctx.overlayLayer.addChild(g);
      this.ctx.text(`${snap.coreHp}/${snap.maxCoreHp}`, ex, y + 19, {
        size: 9, fill: 0xfffdf6, stroke: 0x5b3e23, strokeWidth: 2.6, layer: this.ctx.overlayLayer,
      });
    }
  }
}
