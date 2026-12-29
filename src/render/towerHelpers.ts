import type { AggregateStats } from '../core/types';

/** 把「（组N）」灵签映射到具体机关 ID，用于棋子增益角标。 */
export function resolveSignTower(signName: string, target?: string): string {
  const group = /（组(\d+)）/.exec(signName);
  if (group) {
    const map: Record<string, string> = {
      '1': 'water', '2': 'fire', '3': 'thunder', '4': 'wind',
      '5': 'ice', '6': 'bow', '7': 'mine',
    };
    return map[group[1]] ?? '';
  }
  return target ?? '';
}

/** 渲染首帧尚未收到编译缓存时的零加成兜底统计。 */
export function emptyCompilerStats(): AggregateStats {
  return {
    revision: 0, global: {
      atkLevel: 0, masteryLevel: 0, attackSpeedMul: 1, rangeAdd: 0, atkMul: 1,
      killPointsMul: 1, roundEndPoints: 0, startPointsAdd: 0, coreHpAdd: 0, coreRestore: 0,
      coreDamageReduce: 0, signCountAdd: 0, freeRerollsAdd: 0, rerollCostMul: 1,
      qualityBonus: 0, guiAll: false, guiCostHalf: false, enemyHpMul: 1,
      enemyDefAdd: 0, leakDamageAdd: 0, collectBonus: 0, collectSlowAdd: 0, amplifyBonus: 0,
      skillCooldownMul: 1, skillRadiusAdd: 0,
    },
    towers: {}, reactions: {}, activeTriggers: [],
  };
}
