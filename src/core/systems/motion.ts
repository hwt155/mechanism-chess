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

/** 判断萨满自身或半径内是否存在存活缺血敌军（含自身），复用平方距离避免开方。 */
function hasWoundedAlly(e: RuntimeEnemy, enemies: RuntimeEnemy[]): boolean {
  const radiusSq = e.healRadius * e.healRadius;
  return enemies.some((ally) => {
    if (!ally.alive || ally.hp >= ally.maxHp - 1e-6) return false;
    const dx = ally.x - e.x;
    const dy = ally.y - e.y;
    return dx * dx + dy * dy <= radiusSq;
  });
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
    // 液态火/冰雾/内在浪潮的场地跳伤已统一由 CombatSystem.updateZones() 按 RuntimeZone 结算；
    // e.fieldDots 仅保留类型与渲染兼容，不再在敌人步进中重复 tick。
    if (!e.alive) continue;
    if (e.physResistTimer > 0) {
      e.physResistTimer -= dt;
      if (e.physResistTimer <= 0) e.physResistDown = 0;
    }
    if (e.markSources && e.markSources.length > 0) {
      for (let i = e.markSources.length - 1; i >= 0; i--) {
        e.markSources[i].timer -= dt;
        if (e.markSources[i].timer <= 0) e.markSources.splice(i, 1);
      }
      e.markBonus = e.markSources.reduce((sum, s) => sum + s.bonus, 0);
      e.markTimer = e.markSources.reduce((max, s) => Math.max(max, s.timer), 0);
    } else if (e.markTimer > 0) {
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
      const tick = e.dotTick ?? 0.5;
      if (e.dotInterval <= 1e-9) { // 容忍固定步长浮点尾巴，保证 4s / 0.5s 恰好 8 跳
        e.dotInterval = tick;
        ctx.damage?.(e, e.dotDps * tick, e.dotElement, false);
      }
      if (e.dotTimer <= 1e-9) {
        e.dotTimer = 0;
        e.dotDps = 0;
        e.dotElement = '';
        e.dotInterval = 0.5;
        e.dotTick = undefined;
      }
    }
    if (e.regenPerSec > 0 && e.hp > 0) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * e.regenPerSec * dt);
    if (e.healRatio > 0 && e.healDuration > 0 && e.hp > 0) {
      // 萨满：出生即就绪，就绪且自身/半径内存在缺血敌军时开启持续 healDuration 秒的治疗光环
      if (e.healTimer < e.healInterval) e.healTimer += dt;
      if (e.healTimer >= e.healInterval - 1e-9 && e.healAuraTimer <= 0
        && hasWoundedAlly(e, ctx.enemies)) {
        e.healTimer = 0; // 从触发时刻起算 15s CD
        e.healAuraTimer = e.healDuration;
        e.healFloatTimer = 0;
      }
      if (e.healAuraTimer > 0) {
        const step = Math.min(dt, e.healAuraTimer);
        const ratio = e.healRatio * step / e.healDuration;
        const radiusSq = e.healRadius * e.healRadius;
        const healedAllies: RuntimeEnemy[] = [];
        for (const ally of ctx.enemies) {
          if (!ally.alive || ally.hp <= 0) continue;
          const dx = ally.x - e.x;
          const dy = ally.y - e.y;
          if (dx * dx + dy * dy > radiusSq) continue;
          const before = ally.hp;
          ally.hp = Math.min(ally.maxHp, before + ally.maxHp * ratio);
          ally.healFloatAccum += ally.hp - before;
          healedAllies.push(ally);
        }
        e.healAuraTimer -= dt;
        if (e.healAuraTimer <= 1e-9) e.healAuraTimer = 0;
        e.healFloatTimer += step;
        // 每秒弹出绿色 +N 浮字（按实际回复累计，封顶不溢出，0 不弹）
        if (e.healFloatTimer >= 1 - 1e-9 || e.healAuraTimer <= 0) {
          e.healFloatTimer = 0;
          for (const ally of healedAllies) {
            const healed = Math.round(ally.healFloatAccum);
            if (healed >= 1) {
              ctx.effects.push({
                id: ctx.nextId(), kind: 'text', x: ally.x, y: ally.y - ally.radius - 16,
                radius: 0, ttl: 0.9, maxTtl: 0.9, element: 'recovery', label: `+${healed}`,
              });
            }
            ally.healFloatAccum = 0;
          }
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
