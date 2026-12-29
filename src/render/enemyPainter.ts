import { Container, Graphics, Texture } from 'pixi.js';
import type { RuntimeEnemy } from '../core/types';
import type { RenderContext, TextOptions } from './boardPainter';
import { ELEMENT_COLOR, ELEMENT_GLYPH, ELEMENT_ICON_ID } from './palette';

/** 敌人绘制所需的渲染上下文；由 PixiRenderer 实现。 */
export interface EnemyRenderContext extends RenderContext {
  readonly enemyLayer: Container;
  readonly showHp: boolean;
  /** 战斗特效透明度（0~100），用于光环等临时战斗表现。 */
  readonly fxAlpha?: number;
  text(str: string, x: number, y: number, opts?: TextOptions): void;
  sprite(
    tex: Texture | undefined, x: number, y: number, size: number,
    alpha?: number, layer?: Container, tint?: number, flipX?: boolean, rotation?: number,
  ): void;
  elementTexture(id: string): Texture | undefined;
  /** 绘制敌人矢量身体（按原型/步态/朝向缓存纹理，避免每帧重绘指令）。 */
  enemyBodySprite(
    e: RuntimeEnemy, frame: number, flipX: boolean, radius: number, bob: number,
  ): void;
}

/** 悬浮/飞行原型：三姿态循环呈现漂浮与振翼，而非地面迈步。 */
export const FLYING_ENEMIES = new Set(['ruinHunter', 'miniRuinHunter', 'abyssMage', 'miniAbyssMage']);

/**
 * 按官方全身设计图体型设定各敌人的视觉尺寸系数。
 * 只作用于渲染层，逻辑 radius 保持不变，不影响命中判定与战斗数值。
 */
export const ENEMY_SIZE_SCALE: Record<string, number> = {
  hillichurl: 1.00,
  archer: 0.88,
  shaman: 0.94,
  brute: 1.32,
  abyssMage: 1.20,
  ruinGuard: 1.52,
  ruinHunter: 1.34,
  bossCryo: 1.44,
  bossGeo: 1.48,
  bossElectro: 1.44,
  miniBrute: 1.32,
  miniAbyssMage: 1.20,
  miniRuinGuard: 1.52,
  miniRuinHunter: 1.34,
};

/** 无限模式精英槽位与小/大首领的额外体型倍率。 */
const ELITE_SIZE_SCALE = 1.15;
const BOSS_SIZE_SCALE: Record<'mini' | 'major', number> = { mini: 1.10, major: 1.24 };

/** 渲染用视觉半径：种类基准 × 精英 × 首领档位。 */
export function enemyVisualRadius(e: RuntimeEnemy): number {
  const base = ENEMY_SIZE_SCALE[e.defId] ?? 1;
  const elite = e.elite ? ELITE_SIZE_SCALE : 1;
  const boss = e.bossTier ? BOSS_SIZE_SCALE[e.bossTier] : 1;
  return e.radius * base * elite * boss;
}

export interface EnemyPose {
  /** 五帧序列索引：0 站立、1/2 走路左右手脚交替、3/4 跑步左右手脚交替。 */
  frame: number;
  /** 上下起伏像素（脚底贴地的同时呈现步态微弹或悬浮）。 */
  bob: number;
  /** 轻微摆动弧度。 */
  tilt: number;
}

/**
 * 按敌人速度、路径方向与受控状态计算动画姿态。逻辑核心不参与，纯渲染层按渲染时钟驱动。
 * 0 站立为受控/待命帧；1/2、3/4 为同方向、手脚交替的走路/跑步两帧，
 * 由 `enemyShapes.ts` 矢量骨骼参数化驱动（形象、朝向与武器保持不变）。
 * 垂直路径播放走路交替帧，水平路径播放跑步交替帧，飞行原型循环三姿态悬浮。
 */
export function enemyPose(e: RuntimeEnemy, elapsed: number, vertical = false): EnemyPose {
  const idle = e.frozenTimer > 0 || e.bindTimer > 0 || e.speed <= 0 || e.slowFactor <= 0;
  if (idle) return { frame: 0, bob: 0, tilt: 0 };
  if (FLYING_ENEMIES.has(e.defId)) {
    const phase = elapsed * (e.speed >= 60 ? 4.5 : 3.1) + e.id * 0.37;
    const frames = [0, 1, 2, 1];
    return {
      frame: frames[Math.floor(phase * 1.5) % frames.length],
      bob: Math.sin(phase * 2.4) * 2.6,
      tilt: 0,
    };
  }
  const rate = vertical ? 2.2 + e.speed / 20 : 3.6 + e.speed / 12;
  const step = elapsed * rate + e.id * 0.37;
  const frames = vertical ? [1, 2] : [3, 4];
  return {
    frame: frames[Math.floor(step) % frames.length],
    bob: Math.abs(Math.sin(step * Math.PI)) * 1.8,
    tilt: Math.sin(step * Math.PI * 2) * 0.02,
  };
}

/**
 * 按行进方向返回是否水平镜像：矢量步态默认面朝左，
 * 因此水平向右行进时镜像，向左行进时保留原朝向；垂直路径的正面/悬浮帧不镜像。
 */
export function enemyFlipX(_e: RuntimeEnemy, facing: number, vertical = false): boolean {
  return !vertical && facing > 0;
}

/** 敌人：原型外形 + 数值血条/护盾条 + 图标化元素附着 + 状态徽记。 */
export function drawEnemy(
  ctx: EnemyRenderContext, e: RuntimeEnemy, views: Map<number, Graphics>, facing = 1, vertical = false,
): void {
  const g = ctx.acquire();
  const r = enemyVisualRadius(e);

  // 萨满治疗光环：高对比单层绿色柔光正圆 + 沿圆周上升「+」治疗光点，跟随萨满并随剩余时长淡入淡出
  if (e.healAuraTimer > 0 && e.healDuration > 0 && e.healRadius > 0) {
    const remain = Math.min(1, e.healAuraTimer / e.healDuration);
    const fade = Math.min(1, (1 - remain) * 6, remain * 6);
    const alpha = Math.max(0, fade * ((ctx.fxAlpha ?? 100) / 100));
    const pulse = 0.5 + 0.5 * Math.sin(ctx.elapsed * 3.2);
    const rr = e.healRadius;
    // 深色衬边保证草地背景下的可读性，亮青绿主边提供治疗语义（同半径描边，仍为单层正圆）
    g.circle(e.x, e.y, rr)
      .fill({ color: 0x3fd97a, alpha: 0.16 * alpha })
      .stroke({ width: 5, color: 0x11512f, alpha: 0.8 * alpha });
    g.circle(e.x, e.y, rr)
      .stroke({ width: 2.6 + pulse * 0.6, color: 0x5cff9e, alpha: 0.98 * alpha });
    for (let k = 0; k < 8; k++) {
      const phase = (ctx.elapsed * 0.65 + k / 8) % 1;
      const ang = k * (Math.PI / 4) + ctx.elapsed * 0.4;
      const px = e.x + Math.cos(ang) * rr;
      const py = e.y + Math.sin(ang) * rr - phase * 18;
      const pa = Math.sin(phase * Math.PI) * alpha;
      g.rect(px - 4.2, py - 1.3, 8.4, 2.6).fill({ color: 0x11512f, alpha: 0.8 * pa });
      g.rect(px - 1.3, py - 4.2, 2.6, 8.4).fill({ color: 0x11512f, alpha: 0.8 * pa });
      g.rect(px - 3.4, py - 0.9, 6.8, 1.8).fill({ color: 0xf4ffe0, alpha: 0.98 * pa });
      g.rect(px - 0.9, py - 3.4, 1.8, 6.8).fill({ color: 0xf4ffe0, alpha: 0.98 * pa });
    }
  }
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
      g.moveTo(e.x + Math.cos(a) * (r + 7), e.y + Math.sin(a) * (r + 7))
        .arc(e.x, e.y, r + 7, a, a + 0.45)
        .stroke({ width: 2, color: 0x6ee5b8, alpha: 0.85 });
    }
  }
  for (const dot of e.fieldDots) {
    const col = ELEMENT_COLOR[dot.element] ?? 0xffffff;
    g.circle(e.x, e.y, r + 4).stroke({ width: 1.6, color: col, alpha: 0.7 });
    g.circle(e.x - r - 3, e.y + 3, 2.6).fill({ color: col, alpha: 0.85 });
    g.circle(e.x + r + 3, e.y - 3, 2.6).fill({ color: col, alpha: 0.85 });
  }
  // 官方设计图风格 Q 版矢量：0 站立 / 1-2 走路交替 / 3-4 跑步交替，按行进方向镜像
  const pose = enemyPose(e, ctx.elapsed, vertical);
  const flipX = enemyFlipX(e, facing, vertical);
  ctx.enemyBodySprite(e, pose.frame, flipX, r, pose.bob);

  if (e.bossTier) {
    const major = e.bossTier === 'major';
    g.circle(e.x, e.y, r + (major ? 11 : 8))
      .stroke({ width: major ? 3 : 2, color: major ? 0xffb347 : 0xffd166, alpha: 0.92 });
  }
  // 免控窗：琥珀色韧性弧随剩余时长收窄，提示首领正在抵抗连续控制
  if (e.control.immuneTimer > 0 && e.control.immuneSec > 0) {
    const ratio = Math.min(1, e.control.immuneTimer / e.control.immuneSec);
    const rr = r + (e.bossTier === 'major' ? 15 : 12);
    const a = -Math.PI / 2;
    g.moveTo(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr)
      .arc(e.x, e.y, rr, a, a + Math.PI * 2 * ratio)
      .stroke({ width: 2.4, color: 0xffb74d, alpha: 0.9 });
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
  const barY = e.y - r * 2.0 - (e.shield ? 12 : 2);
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
  if (e.control.immuneTimer > 0) {
    ctx.text('韧性', e.x, barY - (tier ? 32 : 14), {
      size: 9, fill: 0xffc861, stroke: 0x4a3119, strokeWidth: 2,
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
  if (e.control.tier && e.control.ccStreak > 0 && (e.frozenTimer > 0 || e.bindTimer > 0)) {
    const dots = Math.min(4, e.control.ccStreak);
    const cg = ctx.acquire();
    for (let k = 0; k < dots; k++) {
      const ax = e.x + (k - (dots - 1) / 2) * 7;
      cg.circle(ax, e.y + r + 18, 2.4).fill({ color: 0xffd166, alpha: 0.95 });
    }
    ctx.enemyLayer.addChild(cg);
  }
  views.set(e.id, g);
}
