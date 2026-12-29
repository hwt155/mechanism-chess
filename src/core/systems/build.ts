import type { Catalog } from '../../data/schema';
import type { Registry } from '../registry';
import type { AggregateStats, GameEvent, RuntimeTower } from '../types';
import { computeTowerRange } from './combat';

/** 建造操作所需的最小对局状态契约；由 GameCore 实现。 */
export interface TowerState {
  catalog: Catalog;
  registry: Registry;
  compilerStats: AggregateStats;
  towers: RuntimeTower[];
  points: number;
  level: number;
  debugUnlocked: boolean;
  maxTowers: number;
  pads: Array<{ x: number; y: number }>;
  nextId(): number;
  addSpent(cost: number): void;
  emit(e: GameEvent): void;
}

/** 吸附到最近基座中心；超出吸附半径返回 null。 */
export function snapToPad(
  ctx: TowerState, x: number, y: number, radius = 20,
): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestD = radius;
  for (const pad of ctx.pads) {
    const d = Math.hypot(x - pad.x, y - pad.y);
    if (d <= bestD) { best = pad; bestD = d; }
  }
  return best;
}

/** 检查指定位置是否存在空闲基座且未达机关数量上限。 */
export function canBuildAt(ctx: TowerState, x: number, y: number): boolean {
  if (ctx.towers.length >= ctx.maxTowers) return false;
  return snapToPad(ctx, x, y) !== null;
}

/** 在空余基座上吸附建造机关，扣除造价并派发 build 事件。 */
export function buildTower(
  ctx: TowerState, defId: string, x: number, y: number,
): RuntimeTower | null {
  const def = ctx.registry.towerById.get(defId);
  if (!def || (!ctx.debugUnlocked && def.unlockLv > ctx.level) || ctx.points < def.cost) return null;
  if (ctx.towers.length >= ctx.maxTowers) return null;
  const pad = snapToPad(ctx, x, y);
  if (!pad) return null;
  if (ctx.towers.some((t) => Math.hypot(t.x - pad.x, t.y - pad.y) < 18)) return null;
  ctx.points -= def.cost;
  ctx.addSpent(def.cost);
  const tower: RuntimeTower = {
    id: ctx.nextId(), defId, x: pad.x, y: pad.y,
    rotation: 0, cooldown: 0, cooldownMax: 0, facing: 0, pulseTimer: 0,
    chargeStacks: 0, chargeTimer: 0, idleChargeStacks: 0, idleChargeTimer: 0, orbCharge: 0,
    thunderMasteryStacks: 0, thunderMasteryTimer: 0,
  };
  ctx.towers.push(tower);
  ctx.emit({ type: 'build', text: def.name, x: pad.x, y: pad.y });
  return tower;
}

/** 铲除机关并返还 80% 造价。 */
export function removeTower(ctx: TowerState, id: number): boolean {
  const idx = ctx.towers.findIndex((t) => t.id === id);
  if (idx < 0) return false;
  const def = ctx.registry.towerById.get(ctx.towers[idx].defId)!;
  const refund = Math.round(def.cost * 0.8);
  ctx.points += refund;
  ctx.towers.splice(idx, 1);
  ctx.emit({ type: 'remove', text: `返还 ${refund}`, value: refund });
  return true;
}

/** 原位改建机关，按新旧造价差额结算。 */
export function replaceTower(ctx: TowerState, id: number, defId: string): boolean {
  const t = ctx.towers.find((x) => x.id === id);
  const def = ctx.registry.towerById.get(defId);
  if (!t || !def || (!ctx.debugUnlocked && def.unlockLv > ctx.level)) return false;
  const old = ctx.registry.towerById.get(t.defId)!;
  const diff = def.cost - Math.round(old.cost * 0.8);
  if (ctx.points < diff) return false;
  ctx.points -= diff;
  t.defId = defId;
  t.cooldown = 0;
  ctx.emit({ type: 'replace', text: def.name, x: t.x, y: t.y });
  return true;
}

/** 旋转可旋转机关（风住尘香 / 驱斥）90°：dir=1 顺时针、-1 逆时针。 */
export function rotateTower(ctx: TowerState, id: number, dir: 1 | -1 = 1): boolean {
  const t = ctx.towers.find((x) => x.id === id);
  if (!t) return false;
  const def = ctx.registry.towerById.get(t.defId);
  if (!def?.rotatable) return false;
  const step = (Math.PI / 2) * dir;
  t.rotation = ((t.rotation + step) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  return true;
}

/** 计算指定机关在当前灵签加成下的有效射程。 */
export function towerRange(ctx: TowerState, defId: string): number {
  const def = ctx.registry.towerById.get(defId);
  return def ? computeTowerRange(def, ctx.compilerStats) : 0;
}
