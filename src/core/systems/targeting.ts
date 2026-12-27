import type { RuntimeEnemy } from '../types';

/** 血量相同时按推进进度打破平局，保证索敌结果确定。 */
function isBetter(a: RuntimeEnemy, b: RuntimeEnemy): boolean {
  return a.hp < b.hp || (a.hp === b.hp && a.progress > b.progress);
}

/**
 * 统一索敌策略：若手动集火目标在候选列表中则必选它；
 * 否则选择当前剩余血量最少者（平局取最接近阵枢者）。
 * @param near 已由空间哈希筛出的射程内敌人
 * @param focusId 玩家点击设定的集火目标 ID，null 表示无集火
 */
export function selectTarget(near: RuntimeEnemy[], focusId: number | null): RuntimeEnemy | null {
  let best: RuntimeEnemy | null = null;
  for (const e of near) {
    if (!e.alive) continue;
    if (focusId !== null && e.id === focusId) return e;
    if (!best || isBetter(e, best)) best = e;
  }
  return best;
}

/** 选择除主目标外的次优目标，供「额外攻击 1 个目标」灵签使用。 */
export function selectSecondaryTarget(
  near: RuntimeEnemy[], excludeId: number | null,
): RuntimeEnemy | null {
  let best: RuntimeEnemy | null = null;
  for (const e of near) {
    if (!e.alive || e.id === excludeId) continue;
    if (!best || isBetter(e, best)) best = e;
  }
  return best;
}

/** 点击命中判定：半径 enemy.radius + extraRadius，重叠时取距点击点最近者。 */
export function pickEnemyAt(
  enemies: RuntimeEnemy[], x: number, y: number, extraRadius = 8,
): RuntimeEnemy | null {
  let best: RuntimeEnemy | null = null;
  let bestDist = Infinity;
  for (const e of enemies) {
    if (!e.alive) continue;
    const dist = Math.hypot(e.x - x, e.y - y);
    if (dist <= e.radius + extraRadius && dist < bestDist) {
      best = e;
      bestDist = dist;
    }
  }
  return best;
}
