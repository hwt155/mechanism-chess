import { Application, Container, Graphics, Text } from 'pixi.js';
import type { MapsCatalog } from '../data/schema';

/** 表现层适配器：仅依赖 data/catalog 与 IRenderer 契约，核心逻辑不反向依赖。 */
export class PixiRenderer {
  private app = new Application();
  private board = new Container();
  private bgLayer = new Container();
  private pathLayer = new Container();
  private padLayer = new Container();
  private markerLayer = new Container();
  private backend = 'unknown';
  private lastRenderMs = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly maps: MapsCatalog,
  ) {}

  async init(): Promise<void> {
    await this.app.init({
      preference: 'webgl',
      resizeTo: this.host,
      background: 0x151a28,
      antialias: true,
      autoStart: false,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });
    this.host.appendChild(this.app.canvas);
    this.backend = String(this.app.renderer.type);

    this.board.addChild(this.bgLayer, this.pathLayer, this.padLayer, this.markerLayer);
    this.app.stage.addChild(this.board);
    this.drawStage(this.maps.stages[0].map);

    window.addEventListener('resize', this.fit);
    this.fit();
  }

  getBackend(): string {
    return this.backend;
  }

  getLastRenderMs(): number {
    return this.lastRenderMs;
  }

  renderFrame(): number {
    const t0 = performance.now();
    this.app.renderer.render(this.app.stage);
    this.lastRenderMs = performance.now() - t0;
    return this.lastRenderMs;
  }

  private fit = (): void => {
    const { cols, rows, cellPx } = this.maps.meta.grid!;
    const w = cols * cellPx;
    const h = rows * cellPx;
    const sx = this.host.clientWidth / w;
    const sy = this.host.clientHeight / h;
    const scale = Math.min(sx, sy, 1.2);
    this.board.scale.set(scale);
    this.board.x = (this.host.clientWidth - w * scale) / 2;
    this.board.y = (this.host.clientHeight - h * scale) / 2;
  };

  private drawStage(mapId: string): void {
    const map = this.maps.maps.find((m) => m.id === mapId);
    if (!map) throw new Error(`地图不存在：${mapId}`);
    const { cols, rows, cellPx } = this.maps.meta.grid!;

    const bg = new Graphics();
    bg.rect(0, 0, cols * cellPx, rows * cellPx).fill(0x1b2234);
    for (let c = 0; c <= cols; c++) {
      bg.moveTo(c * cellPx, 0).lineTo(c * cellPx, rows * cellPx).stroke({ width: 1, color: 0x28324a, alpha: 0.7 });
    }
    for (let r = 0; r <= rows; r++) {
      bg.moveTo(0, r * cellPx).lineTo(cols * cellPx, r * cellPx).stroke({ width: 1, color: 0x28324a, alpha: 0.7 });
    }
    this.bgLayer.addChild(bg);

    const path = new Graphics();
    for (const line of map.paths) {
      const pts = line.map(([c, r]) => [c * cellPx + cellPx / 2, r * cellPx + cellPx / 2] as const);
      path.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) path.lineTo(pts[i][0], pts[i][1]);
      path.stroke({ width: 30, color: 0x3a4668, alpha: 0.55, cap: 'round', join: 'round' });
      path.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) path.lineTo(pts[i][0], pts[i][1]);
      path.stroke({ width: 3, color: 0x7aa2f7, alpha: 0.55, cap: 'round', join: 'round' });
    }
    this.pathLayer.addChild(path);

    const pads = new Graphics();
    for (const [c, r] of map.pads) {
      const x = c * cellPx + cellPx / 2;
      const y = r * cellPx + cellPx / 2;
      pads.circle(x, y, 12).fill(0x2a3550).stroke({ width: 1.5, color: 0x6b82b8 });
      pads.circle(x, y, 4).fill(0x8fa9e8);
    }
    this.padLayer.addChild(pads);

    for (const line of map.paths) {
      const start = line[0];
      const end = line[line.length - 1];
      const sx = start[0] * cellPx + cellPx / 2;
      const sy = start[1] * cellPx + cellPx / 2;
      const ex = end[0] * cellPx + cellPx / 2;
      const ey = end[1] * cellPx + cellPx / 2;
      const entrance = new Graphics();
      entrance.circle(sx, sy, 14).fill(0x9d6cf0).stroke({ width: 2, color: 0xd4b6ff });
      this.markerLayer.addChild(entrance);
      const core = new Graphics();
      core.rect(ex - 14, ey - 14, 28, 28).fill(0x3b82f6).stroke({ width: 2, color: 0xa8d4ff });
      this.markerLayer.addChild(core);
    }

    const title = new Text({
      text: `${map.name} · 空棋盘（M1）`,
      style: { fontSize: 14, fill: 0xe8ecf6, fontFamily: 'sans-serif' },
    });
    title.position.set(12, 10);
    this.markerLayer.addChild(title);
  }
}
