import type { RuntimeEnemy } from '../types';
import type { CombatContext } from './combat';
import { tickControl } from './control';

/** 缓存像素化路径点，避免每帧重复按格坐标换算。 */
const pixelPathCache = new WeakMap<number[][][], Array<Array<readonly [number, number]>>>();

export function pixelPaths(ctx: CombatContext): Array<Array<readonly [number, number]>> {
  let cached = pixelPathCache.get(ctx.paths);
  if (!cached) {
    cached = ctx.paths.map((path) => path.map(
      ([c, r]) => [c * ctx.cellPx + ctx.cellPx / 2, r * ctx.cellPx + ctx.cellPx / 2] as const,
    ));
    pixelPathCache.set(ctx.paths, cached);
  }
  return cached;
}

/**
 * 沿路径推进或回退敌人。
 * segT 为「路径段索引 + 段内比例」，支持正向推进与驱斥回退。
 */
export function advanceAlongPath(e: RuntimeEnemy, move: number, ctx: CombatContext): void {
  const paths = pixelPaths(ctx);
  const pts = paths[e.pathIndex % paths.length];
  if (!pts || pts.length < 2) return;
  let remain = move;
  while (remain > 0 && e.segT < pts.length - 1) {
    const i = Math.floor(e.segT);
    const frac = e.segT - i;
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const segLen = Math.hypot(x2 - x1, y2 - y1) || 1;
    const left = segLen * (1 - frac);
    if (remain >= left) {
      remain -= left;
      e.segT = i + 1;
      e.x = x2;
      e.y = y2;
    } else {
      const nextFrac = frac + remain / segLen;
      e.segT = i + nextFrac;
      e.x = x1 + (x2 - x1) * nextFrac;
      e.y = y1 + (y2 - y1) * nextFrac;
      remain = 0;
    }
  }
  while (remain < 0 && e.segT > 0) {
    const i = Math.min(pts.length - 2, Math.max(0, Math.ceil(e.segT) - 1));
    const frac = e.segT - i;
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const segLen = Math.hypot(x2 - x1, y2 - y1) || 1;
    const back = segLen * frac;
    if (-remain >= back) {
      remain += back;
      e.segT = i;
      e.x = x1;
      e.y = y1;
    } else {
      const nextFrac = frac + remain / segLen;
      e.segT = Math.max(0, i + nextFrac);
      e.x = x1 + (x2 - x1) * nextFrac;
      e.y = y1 + (y2 - y1) * nextFrac;
      remain = 0;
    }
  }
  e.reachedCore = e.segT >= pts.length - 1;
}

/** 更新敌人附着、持续伤害、回复、冻结/禁锢状态与路径移动，并清理死亡实体。 */
export function updateEnemies(dt: number, ctx: CombatContext): void {
  for (const e of ctx.enemies) {
    if (!e.alive) continue;
    for (const [el, remain] of e.auras) {
      if (remain - dt <= 0) e.auras.delete(el);
      else e.auras.set(el, remain - dt);
    }
    tickControl(e, dt, ctx.control);
    if (e.allResTimer > 0) {
      e.allResTimer -= dt;
      if (e.allResTimer <= 0) e.allResDown = 0;
    }
    if (e.anemoResTimer > 0) {
      e.anemoResTimer -= dt;
      if (e.anemoResTimer <= 0) e.anemoResStacks = 0;
    }
    for (let i = e.fieldDots.length - 1; i >= 0; i--) {
      const dot = e.fieldDots[i];
      dot.timer -= dt;
      dot.tick -= dt;
      if (dot.tick <= 0) {
        dot.tick = 0.5;
        ctx.damage?.(e, dot.dps * 0.5, dot.element, false);
      }
      if (dot.timer <= 0 || !e.alive) e.fieldDots.splice(i, 1);
    }
    if (!e.alive) continue;
    if (e.physResistTimer > 0) {
      e.physResistTimer -= dt;
      if (e.physResistTimer <= 0) e.physResistDown = 0;
    }
    if (e.markTimer > 0) {
      e.markTimer -= dt;
      if (e.markTimer <= 0) e.markBonus = 0;
    }
    if (e.defDownTimer > 0) {
      e.defDownTimer -= dt;
      if (e.defDownTimer <= 0) e.defDown = 0;
    }
    if (e.dotTimer > 0) {
      e.dotTimer -= dt;
      e.dotInterval -= dt;
      if (e.dotInterval <= 0) {
        e.dotInterval = 0.5;
        ctx.damage?.(e, e.dotDps * 0.5, e.dotElement, false);
      }
    }
    if (e.regenPerSec > 0 && e.hp > 0) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * e.regenPerSec * dt);
    if (e.healRatio > 0 && e.hp > 0) {
      e.healTimer += dt;
      if (e.healTimer >= e.healInterval) {
        e.healTimer = 0;
        // 萨满：每 healInterval 秒为半径内友军（含自身）恢复 healRatio 比例生命，不溢出
        for (const ally of ctx.enemies) {
          if (!ally.alive || ally.hp <= 0) continue;
          if (Math.hypot(ally.x - e.x, ally.y - e.y) > e.healRadius) continue;
          ally.hp = Math.min(ally.maxHp, ally.hp + ally.maxHp * e.healRatio);
        }
      }
    }
    if (!e.alive) continue;

    if (e.frozenTimer > 0 || e.bindTimer > 0) continue;

    const speed = e.speed * Math.max(0.1, e.slowFactor);
    const move = speed * dt;
    e.progress += move;
    advanceAlongPath(e, move, ctx);
    if (e.reachedCore) {
      e.alive = false;
      ctx.onLeak(e);
    }
  }
  for (let i = ctx.enemies.length - 1; i >= 0; i--) {
    if (!ctx.enemies[i].alive) ctx.enemies.splice(i, 1);
  }
}
