import { Application, Assets, Container, Graphics, Rectangle, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import type { Catalog } from '../data/schema';
import type { AggregateStats, GameSnapshot, RuntimeEnemy, RuntimeTower } from '../core/types';
import { computeTowerRange } from '../core/systems/combat';
import { SKILL_RADIUS } from '../core/game';
import { assetUrl } from '../shared/assetUrl';
import { BoardPainter, type RenderContext, type TextOptions } from './boardPainter';
import { drawEnemy, enemyVisualRadius } from './enemyPainter';
import { drawEnemyBody } from './enemyShapes';
import { drawEnemyPreview } from './enemyShapes';
import { drawFocusLock } from './focusPainter';
import { drawTowerRange } from './rangePainter';
import { drawReactionShape } from './reactionShapes';
import {
  drawEffect as drawCombatEffect, drawProjectile as drawCombatProjectile,
  drawTowerAura, drawTowerSilence,
} from './combatFx';
import { drawSkillField } from './skillFx';
import { drawZone } from './zonePainter';
import { emptyCompilerStats, resolveSignTower } from './towerHelpers';
import {
  ELEMENT_COLOR, ELEMENT_ICON_ID,
  REACTION_COLOR, REACTION_ELEMENT_ICON, TOWER_ICON,
} from './palette';

/** 高/低画质同帧允许绘制的战斗浮字上限，避免数百个独立文字纹理拖慢渲染提交。 */
const MAX_FX_TEXT_HIGH = 90;
const MAX_FX_TEXT_LOW = 35;

/** 敌人矢量身体纹理缓存上限（原型 × 步态 × 朝向 × 体型/护盾色），LRU 淘汰。 */
const MAX_BODY_TEXTURES = 512;

/** Pixi 8 RendererType 数值到可读名称的映射，避免调试面板显示裸枚举值 1/2。 */
const BACKEND_NAME: Record<number, string> = { 1: 'WebGL', 2: 'WebGPU', 4: 'Canvas' };

/** 将 RendererType 数值转为可读后端名称（未知类型回退原值）。 */
export function backendLabel(type: number): string {
  return BACKEND_NAME[type] ?? String(type);
}

/** PixiJS 8 表现层：实体视图复用池，保持战斗帧低分配。 */
export class PixiRenderer implements RenderContext {
  private app = new Application();
  private board = new Container();
  readonly staticLayer = new Container();
  readonly dynamicBoardLayer = new Container();
  private zoneLayer = new Container();
  private towerLayer = new Container();
  readonly enemyLayer = new Container();
  readonly focusLayer = new Container();
  private fxLayer = new Container();
  readonly overlayLayer = new Container();
  private backend = 'unknown';
  private lastRenderMs = 0;
  private lastRebuildMs = 0;
  private quality: 'high' | 'low' = 'high';
  private towerViews = new Map<number, Graphics>();
  private enemyViews = new Map<number, Graphics>();
  private pool: Graphics[] = [];
  private spritePool: Sprite[] = [];
  private textPool: Text[] = [];
  private textStyles = new Map<string, TextStyle>();
  private enemyBodyCache = new Map<string, Texture>();
  private bodyScratch = new Graphics();
  private effectTextCount = 0;
  private frameIndex = 0;
  private towerTextures = new Map<string, Texture>();
  private elementTextures = new Map<string, Texture>();
  private enemyPreviewCache = new Map<string, string>();
  private enemyMotion = new Map<number, { x: number; y: number; facing: number; vertical: boolean }>();
  private readonly boardPainter: BoardPainter;
  private hover: { x: number; y: number; defId?: string; skill?: string; snapped?: boolean; pad?: boolean } | null = null;
  private selectedTowerId: number | null = null;
  elapsed = 0;
  private cachedStats: AggregateStats | null = null;
  showHp = true;
  showEndHp = true;
  /** 战斗特效透明度（0~100），仅作用于弹道与命中/反应特效层。 */
  fxAlpha = 100;
  private safeTop = 0;
  private safeBottom = 0;
  private safeLeft = 0;

  constructor(
    private readonly host: HTMLElement,
    readonly catalog: Catalog,
  ) {
    this.boardPainter = new BoardPainter(this);
  }

  /** 初始化 Pixi 应用、加载官方精灵/元素图标并挂载画布。 */
  async init(): Promise<void> {
    await this.app.init({
      preference: 'webgl',
      width: Math.max(800, this.host.clientWidth),
      height: Math.max(600, this.host.clientHeight),
      background: 0x9fd969,
      antialias: true,
      autoStart: false,
      resolution: Math.min(window.devicePixelRatio || 1, 1.5),
      autoDensity: true,
    });
    await Promise.all([
      ...Object.entries(TOWER_ICON).map(async ([id, no]) => {
        try { this.towerTextures.set(id, await Assets.load(assetUrl(`/assets/official/sprites/tower-${no}.png`))); } catch { /* 回退矢量光圈 */ }
      }),
      ...Object.values(ELEMENT_ICON_ID).map(async (id) => {
        try { this.elementTextures.set(id, await Assets.load(assetUrl(`/assets/official/sprites/element-${id}.png`))); } catch { /* 回退文字 */ }
      }),
    ]);
    this.host.appendChild(this.app.canvas);
    this.backend = backendLabel(this.app.renderer.type);
    this.board.addChild(
      this.staticLayer, this.dynamicBoardLayer, this.zoneLayer, this.towerLayer,
      this.enemyLayer, this.focusLayer, this.fxLayer, this.overlayLayer,
    );
    this.app.stage.addChild(this.board);
    window.addEventListener('resize', this.fit);
    this.fit();
  }

  /** 生成敌人矢量形象预览图（图鉴复用，与棋盘造型完全一致，首次生成后缓存）。 */
  enemyPreviewDataUrl(defId: string): string {
    const cached = this.enemyPreviewCache.get(defId);
    if (cached) return cached;
    const def = this.catalog.enemies.enemies.find((d) => d.id === defId);
    if (!def) return '';
    const g = new Graphics();
    drawEnemyPreview(g, def);
    const canvas = this.app.renderer.extract.canvas({
      target: g,
      frame: new Rectangle(0, 0, 120, 120),
      resolution: 2,
      antialias: true,
    });
    const url = (canvas as unknown as HTMLCanvasElement).toDataURL('image/png');
    g.destroy();
    this.enemyPreviewCache.set(defId, url);
    return url;
  }

  getBackend(): string { return this.backend; }
  getLastRenderMs(): number { return this.lastRenderMs; }
  /** 当前自适应画质档位（连续低帧率自动降档，恢复后回升）。 */
  getQuality(): 'high' | 'low' { return this.quality; }
  /** 细分性能埋点：重建与 GPU 提交耗时、同帧浮字数、活跃文字纹理数。 */
  getPerfDetail(): {
    quality: 'high' | 'low'; rebuildMs: number; submitMs: number;
    fxTexts: number; activeTextures: number;
  } {
    const textSystem = this.app.renderer.canvasText as unknown as {
      _activeTextures?: Record<string, unknown>;
    };
    const activeTextures = Object.values(textSystem._activeTextures ?? {}).filter(Boolean).length;
    return {
      quality: this.quality,
      rebuildMs: Number(this.lastRebuildMs.toFixed(2)),
      submitMs: Number(this.lastRenderMs.toFixed(2)),
      fxTexts: this.effectTextCount,
      activeTextures,
    };
  }
  /** 切换画质档位：低档降低 DPR、浮字上限并隔帧跳过非关键特效，不改核心战斗结算。 */
  setQuality(v: 'high' | 'low'): void {
    if (this.quality === v) return;
    this.quality = v;
    this.app.renderer.resolution = v === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.fit();
  }
  resize(): void { this.fit(); }
  setShowHp(v: boolean): void { this.showHp = v; }
  setShowEndHp(v: boolean): void { this.showEndHp = v; }
  /** 设置战斗特效透明度（0~100），同步作用于弹道与命中特效层。 */
  setFxAlpha(v: number): void {
    this.fxAlpha = Math.max(0, Math.min(100, Math.round(v)));
    this.fxLayer.alpha = this.fxAlpha / 100;
    this.zoneLayer.alpha = this.fxAlpha / 100;
  }

  /** 预留顶部状态栏与左侧灵签经验条安全区，避免 HUD 遮挡棋盘安置点。 */
  setSafeInsets(top: number, bottom: number, left = 0): void {
    this.safeTop = top;
    this.safeBottom = bottom;
    this.safeLeft = left;
    this.fit();
  }

  /** 设置当前悬停状态（安置点/建造预览/技能预览）。 */
  setHover(v: { x: number; y: number; defId?: string; skill?: string; snapped?: boolean; pad?: boolean } | null): void {
    this.hover = v;
  }

  /** 高亮指定棋子并显示其射程圈。 */
  setSelectedTower(id: number | null): void { this.selectedTowerId = id; }

  /** 视口像素坐标 → 棋盘世界坐标。 */
  screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.board.x) / this.board.scale.x,
      y: (clientY - rect.top - this.board.y) / this.board.scale.y,
    };
  }

  /** 棋盘世界坐标 → 视口像素坐标，用于把机关操作气泡锚定在机关上方。 */
  worldToScreen(x: number, y: number): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect();
    return {
      x: rect.left + this.board.x + x * this.board.scale.x,
      y: rect.top + this.board.y + y * this.board.scale.y,
    };
  }

  private fit = (): void => {
    const hostW = this.host.clientWidth;
    const hostH = this.host.clientHeight;
    if (!hostW || !hostH) return;
    if (this.app.renderer) this.app.renderer.resize(hostW, hostH);
    const { cols, rows, cellPx } = this.catalog.maps.meta.grid!;
    const w = cols * cellPx;
    const h = rows * cellPx;
    const availW = Math.max(200, hostW - this.safeLeft);
    const availH = Math.max(200, hostH - this.safeTop - this.safeBottom);
    // 全屏对局页：棋盘铺满安全区，不再设置 1.45 上限
    const scale = Math.min(availW / w, availH / h, 2.2);
    this.board.scale.set(scale);
    this.board.x = this.safeLeft + (availW - w * scale) / 2;
    this.board.y = this.safeTop + (availH - h * scale) / 2;
  };

  /** 从对象池取出并清空一个 Graphics。 */
  acquire(): Graphics {
    const g = this.pool.pop() ?? new Graphics();
    g.clear();
    return g;
  }

  /** 按参数缓存 TextStyle 实例，避免每帧每个跳字都 new TextStyle 与重建引用计数。 */
  private getTextStyle(opts: TextOptions): TextStyle {
    const size = opts.size ?? 10;
    const fill = opts.fill ?? 0xffffff;
    const stroke = opts.stroke;
    const strokeWidth = opts.strokeWidth ?? 2;
    const key = `${size}|${fill}|${stroke ?? ''}|${strokeWidth}`;
    let style = this.textStyles.get(key);
    if (!style) {
      // 以深色描边替代 dropShadow：Pixi 8 的文字阴影会走两遍 canvas + shadowBlur，
      // 在数百个伤害跳字同屏时成为主要渲染提交瓶颈。
      style = new TextStyle({
        fontSize: size,
        fill,
        fontFamily: 'sans-serif',
        fontWeight: 'bold',
        stroke: stroke !== undefined ? { color: stroke, width: strokeWidth } : undefined,
      });
      this.textStyles.set(key, style);
    }
    return style;
  }

  /** 从对象池取出一个 Text 并按样式重置（样式与文本仅在变化时赋值）。 */
  text(str: string, x: number, y: number, opts: TextOptions = {}): void {
    const t = this.textPool.pop() ?? new Text();
    const style = this.getTextStyle(opts);
    if (t.style !== style) t.style = style;
    if (t.text !== str) t.text = str;
    t.anchor.set(0.5);
    t.position.set(x, y);
    t.alpha = opts.alpha ?? 1;
    (opts.layer ?? this.fxLayer).addChild(t);
  }

  /** 敌人矢量身体按「原型/步态/朝向/体型/护盾色」缓存为纹理，避免每帧重绘 80 条指令。 */
  enemyBodySprite(
    e: RuntimeEnemy, frame: number, flipX: boolean, radius: number, bob: number,
  ): void {
    const shieldEl = e.shield?.element ?? '';
    const key = `${e.defId}|${e.visualOf ?? ''}|${frame}|${flipX ? 1 : 0}|${radius.toFixed(1)}|${e.elite ? 1 : 0}|${e.bossTier ?? ''}|${shieldEl}`;
    const pad = Math.ceil(radius * 1.5);
    const size = pad * 2;
    let tex = this.enemyBodyCache.get(key);
    if (tex) {
      // 命中后移到末尾，使 Map 头部始终是最久未使用的纹理（LRU）
      this.enemyBodyCache.delete(key);
      this.enemyBodyCache.set(key, tex);
    } else {
      if (this.enemyBodyCache.size >= MAX_BODY_TEXTURES) {
        const oldest = this.enemyBodyCache.keys().next().value;
        if (oldest !== undefined) {
          this.enemyBodyCache.get(oldest)?.destroy(true);
          this.enemyBodyCache.delete(oldest);
        }
      }
      this.bodyScratch.clear();
      drawEnemyBody(this.bodyScratch, { ...e, x: pad, y: pad }, frame, flipX, radius);
      tex = this.app.renderer.extract.texture({
        target: this.bodyScratch,
        frame: new Rectangle(0, 0, size, size),
        resolution: 1,
      });
      this.enemyBodyCache.set(key, tex);
      this.bodyScratch.clear();
    }
    this.sprite(tex, e.x, e.y - bob, size, 1, this.enemyLayer);
  }

  /** 获取已加载的官方元素图标纹理。 */
  elementTexture(id: string): Texture | undefined { return this.elementTextures.get(id); }

  /** 从对象池取出一个官方精灵图标。 */
  sprite(
    tex: Texture | undefined, x: number, y: number, size: number,
    alpha = 1, layer: Container = this.fxLayer, tint = 0xffffff,
    flipX = false, rotation = 0,
  ): void {
    if (!tex) return;
    const s = this.spritePool.pop() ?? new Sprite();
    s.texture = tex;
    s.anchor.set(0.5);
    s.width = size;
    s.height = size;
    if (flipX) s.scale.x = -Math.abs(s.scale.x);
    s.position.set(x, y);
    s.rotation = rotation;
    s.alpha = alpha;
    s.tint = tint;
    layer.addChild(s);
  }

  /** 回收一层的所有显示对象，避免战斗帧频繁创建销毁。 */
  releaseAll(layer: Container, map?: Map<number, Graphics>): void {
    for (const child of layer.removeChildren()) {
      if (child instanceof Graphics && this.pool.length < 1800) this.pool.push(child);
      else if (child instanceof Sprite && this.spritePool.length < 240) {
        child.scale.x = Math.abs(child.scale.x);
        child.rotation = 0;
        this.spritePool.push(child);
      }
      else if (child instanceof Text && this.textPool.length < 240) this.textPool.push(child);
      else child.destroy();
    }
    map?.clear();
  }

  /** 渲染一帧：静态棋盘 + 出入口 + 实体 + 特效 + 覆盖层。 */
  render(snap: GameSnapshot, stats?: AggregateStats, dt = 1 / 60): void {
    const frameStart = performance.now();
    this.elapsed += dt;
    this.frameIndex++;
    this.effectTextCount = 0;
    if (stats) this.cachedStats = stats;
    this.boardPainter.syncStage(snap.stage, snap.endless);
    this.boardPainter.drawPortals(snap);
    this.releaseAll(this.zoneLayer);
    this.releaseAll(this.towerLayer, this.towerViews);
    this.releaseAll(this.enemyLayer, this.enemyViews);
    this.releaseAll(this.focusLayer);
    this.releaseAll(this.fxLayer);
    this.releaseAll(this.overlayLayer);

    for (const z of snap.zones) this.drawZone(z);
    for (const t of snap.towers) this.drawTower(t, snap);
    const alive = new Set<number>();
    for (const e of snap.enemies) {
      alive.add(e.id);
      this.drawEnemy(e);
    }
    if (this.enemyMotion.size > alive.size) {
      for (const id of this.enemyMotion.keys()) if (!alive.has(id)) this.enemyMotion.delete(id);
    }
    if (snap.focusEnemyId !== null) {
      const focus = snap.enemies.find((e) => e.id === snap.focusEnemyId);
      if (focus) drawFocusLock(this, focus);
    }
    for (const p of snap.projectiles) this.drawProjectile(p);
    for (const fx of snap.effects) {
      // 低画质档按帧奇偶跳过非关键特效，保留浮字、反应与技能表现，战斗数值不受影响
      const critical = fx.kind === 'text' || fx.kind === 'reaction' || fx.kind === 'skill';
      if (this.quality === 'low' && !critical && this.frameIndex % 2 === 1) continue;
      this.drawEffect(fx);
    }
    this.drawOverlay(snap);

    const t0 = performance.now();
    this.app.renderer.render(this.app.stage);
    this.lastRenderMs = performance.now() - t0;
    this.lastRebuildMs = Math.max(0, performance.now() - frameStart - this.lastRenderMs);
  }

  private drawTower(t: RuntimeTower, snap: GameSnapshot): void {
    const def = this.catalog.towers.towers.find((d) => d.id === t.defId);
    if (!def) return;
    const color = ELEMENT_COLOR[def.element] ?? 0x8fa9e8;
    const silent = t.cooldown > 0 && t.cooldownMax > 0;
    const g = this.acquire();
    g.circle(t.x, t.y + 2, 19).fill({ color: 0x4b8a2c, alpha: silent ? 0.08 : 0.22 });
    g.circle(t.x, t.y, 18).fill(silent ? 0xc9c3ba : 0xfff6dc)
      .stroke({ width: 2.6, color: silent ? 0x8d8d8d : 0x8c5a2b });
    g.circle(t.x, t.y, 14).stroke({ width: 1.2, color: silent ? 0x9a9a9a : color, alpha: 0.65 });
    if (def.rotatable) {
      const dx = Math.cos(t.rotation);
      const dy = Math.sin(t.rotation);
      const px = -dy;
      const py = dx;
      g.moveTo(t.x + dx * 13, t.y + dy * 13)
        .lineTo(t.x + dx * 24, t.y + dy * 24)
        .stroke({ width: 2.8, color: silent ? 0x9e9e9e : 0xf2d06b, alpha: 0.98 });
      g.poly([
        t.x + dx * 27, t.y + dy * 27,
        t.x + dx * 19 + px * 4.5, t.y + dy * 19 + py * 4.5,
        t.x + dx * 19 - px * 4.5, t.y + dy * 19 - py * 4.5,
      ]).fill({ color: silent ? 0xd4d4d4 : 0xfff4c4, alpha: 0.95 })
        .stroke({ width: 1.2, color: silent ? 0x8d8d8d : 0x8c5a2b });
    }
    // 善利/玄名常驻法阵、可旋转机关朝向扇面与蓄力状态；静默期间收起生效预览
    if (!silent) drawTowerAura(g, t, def, this.elapsed, computeTowerRange(def, this.compilerStats()));
    this.towerLayer.addChild(g);
    this.sprite(this.towerTextures.get(t.defId), t.x, t.y, 36,
      silent ? 0.9 : 1, this.towerLayer, silent ? 0x8a8a8a : 0xffffff);
    if (silent) {
      const sil = this.acquire();
      drawTowerSilence(sil, t);
      this.towerLayer.addChild(sil);
    }
    const buffCount = snap.selectedSigns.filter((s) => {
      const tid = resolveSignTower(s.name, s.target);
      return tid === t.defId;
    }).length;
    if (buffCount > 0) {
      const badge = this.acquire();
      badge.circle(t.x + 15, t.y - 15, 7).fill(0x71c444).stroke({ width: 1.6, color: 0xfffdf6 });
      this.towerLayer.addChild(badge);
      this.text(String(Math.min(9, buffCount)), t.x + 15, t.y - 15, { size: 9, fill: 0xffffff, stroke: 0x438a22, strokeWidth: 1.5 });
    }
    this.towerViews.set(t.id, g);
    if (t.id === this.selectedTowerId) {
      const range = computeTowerRange(def, this.compilerStats());
      const r = this.acquire();
      drawTowerRange(r, t, def, range, this.elapsed);
      this.overlayLayer.addChild(r);
    }
  }

  /** 缓存的灵签聚合加成，缺失时提供零加成兜底。 */
  private compilerStats(): AggregateStats {
    return this.cachedStats ?? emptyCompilerStats();
  }

  /** 敌人：原型外形 + 数值血条/护盾条 + 图标化元素附着 + 状态徽记。 */
  private drawEnemy(e: RuntimeEnemy): void {
    const prev = this.enemyMotion.get(e.id);
    let facing = prev?.facing ?? 1;
    let vertical = prev?.vertical ?? false;
    if (prev) {
      const dx = e.x - prev.x;
      const dy = e.y - prev.y;
      if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) {
        vertical = Math.abs(dy) > Math.abs(dx) * 1.2;
        if (!vertical && Math.abs(dx) > 0.05) facing = dx > 0 ? 1 : -1;
      }
    }
    this.enemyMotion.set(e.id, { x: e.x, y: e.y, facing, vertical });
    drawEnemy(this, e, this.enemyViews, facing, vertical);
  }

  /** 地面/附着区域场：液态火、冰雾、内在浪潮，绘制在敌人下方且随特效透明度联动。 */
  private drawZone(z: GameSnapshot['zones'][number]): void {
    const g = this.acquire();
    drawZone(g, z, this.elapsed);
    this.zoneLayer.addChild(g);
  }

  private drawProjectile(p: GameSnapshot['projectiles'][number]): void {
    const g = this.acquire();
    drawCombatProjectile(g, p, ELEMENT_COLOR[p.element] ?? 0xffffff, this.elapsed);
    this.fxLayer.addChild(g);
  }

  /** 命中、元素反应、技能大范围符阵等战斗特效。 */
  private drawEffect(fx: GameSnapshot['effects'][number]): void {
    const alpha = Math.max(0, fx.ttl / fx.maxTtl);
    const col = fx.element === 'shield' ? 0xffd166
      : (REACTION_COLOR[fx.element] ?? ELEMENT_COLOR[fx.element] ?? 0xffffff);

    if (fx.kind === 'skill') {
      // 生效边界严格等于 fx.radius（与实际命中半径、选中预览共用同一数值），并按元素绘制专属法阵
      const g = this.acquire();
      drawSkillField(g, fx.element, fx.x, fx.y, fx.radius, alpha, this.elapsed);
      this.fxLayer.addChild(g);
      return;
    }

    if (fx.kind === 'reaction') {
      const g = this.acquire();
      const r = fx.radius;
      g.circle(fx.x, fx.y, r).stroke({ width: 1.5, color: col, alpha: alpha * 0.55 });
      drawReactionShape(g, fx, col, alpha, r * (0.85 + (1 - alpha) * 0.45), this.elapsed);
      this.fxLayer.addChild(g);
      if (fx.label) {
        const ly = fx.y - 40 - (1 - alpha) * 16;
        this.sprite(this.elementTextures.get(REACTION_ELEMENT_ICON[fx.element] ?? ''),
          fx.x - 22, ly, 14, alpha * 0.95);
        this.text(fx.label, fx.x + 6, ly, {
          size: 13, fill: 0xffffff, stroke: 0x141a29, strokeWidth: 3,
          shadow: col, alpha: Math.min(1, alpha * 1.6),
        });
      }
      return;
    }

    if (fx.kind === 'text') {
      const limit = this.quality === 'low' ? MAX_FX_TEXT_LOW : MAX_FX_TEXT_HIGH;
      if (this.effectTextCount >= limit) return;
      this.effectTextCount++;
      const isPoints = fx.element === 'points';
      this.text(fx.label ?? '', fx.x, fx.y - (1 - alpha) * 20, {
        size: isPoints ? 14 : 12,
        fill: isPoints ? 0xfff4c4 : col,
        stroke: isPoints ? 0x8a5a16 : 0x141a29,
        strokeWidth: isPoints ? 3 : 2,
        shadow: isPoints ? 0xffd166 : undefined,
        alpha,
      });
      return;
    }

    // 纯文字特效不申请 Graphics：未入层的 Graphics 不会随 releaseAll 回收，逐帧泄漏上下文与显存
    const g = this.acquire();
    drawCombatEffect(g, fx, col, alpha, this.elapsed);
    this.fxLayer.addChild(g);
  }

  /** 空闲安置点光环、悬停预览与终点完整值血条。 */
  private drawOverlay(snap: GameSnapshot): void {
    this.boardPainter.drawEndHp(snap);
    const g = this.acquire();
    const occupied = new Set(snap.towers.map((t) => `${Math.round(t.x)},${Math.round(t.y)}`));
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 3);
    for (const pad of this.boardPainter.pads) {
      if (occupied.has(`${Math.round(pad.x)},${Math.round(pad.y)}`)) continue;
      const isActive = !!this.hover?.pad
        && Math.hypot(this.hover.x - pad.x, this.hover.y - pad.y) < 1;
      if (isActive) {
        g.circle(pad.x, pad.y, 20 + pulse * 2).fill({ color: 0xfff5b8, alpha: 0.55 })
          .stroke({ width: 2.8, color: 0xe88418, alpha: 0.98 });
      } else {
        g.circle(pad.x, pad.y, 18).stroke({ width: 1.5, color: 0xfff9c4, alpha: 0.52 + pulse * 0.22 });
        g.circle(pad.x, pad.y, 3.2).fill({ color: 0xfff9c4, alpha: 0.7 });
      }
    }
    if (this.hover?.defId) {
      const def = this.catalog.towers.towers.find((d) => d.id === this.hover!.defId);
      const range = def ? computeTowerRange(def, this.compilerStats()) : 40;
      const isOccupied = snap.towers.some((t) => Math.hypot(t.x - this.hover!.x, t.y - this.hover!.y) < 18);
      const ok = !!this.hover.snapped && !isOccupied && snap.points >= (def?.cost ?? Infinity);
      const col = ok ? 0x4b9829 : 0xd94b42;
      g.circle(this.hover.x, this.hover.y, 16).fill({ color: col, alpha: 0.28 })
        .stroke({ width: 1.8, color: col, alpha: 0.9 });
      if (ok) {
        g.circle(this.hover.x, this.hover.y, range).stroke({ width: 1.6, color: col, alpha: 0.7 });
        g.circle(this.hover.x, this.hover.y, range).fill({ color: col, alpha: 0.06 });
      }
    } else if (this.hover?.skill) {
      // 选中预览半径严格等于 GameCore.skillRadius()，且与生效法阵共用元素专属绘制
      const radius = SKILL_RADIUS + this.compilerStats().global.skillRadiusAdd;
      drawSkillField(g, this.hover.skill, this.hover.x, this.hover.y, radius, 0.72, this.elapsed);
      for (const e of snap.enemies) {
        if (Math.hypot(e.x - this.hover.x, e.y - this.hover.y) <= radius) {
          g.circle(e.x, e.y, enemyVisualRadius(e) + 5).stroke({ width: 2, color: 0xffe9a8, alpha: 0.95 });
        }
      }
      this.overlayLayer.addChild(g);
      return;
    }
    this.overlayLayer.addChild(g);
  }
}
