import type { GameSnapshot } from './types';
import type { GameCore } from './game';

/** 生成供渲染层与 UI 读取的只读快照。 */
export function createSnapshot(game: GameCore): GameSnapshot {
  return {
    phase: game.phase, stage: game.stage, endless: game.endless, wave: game.wave,
    totalRounds: game.totalRounds, coreHp: game.coreHp, maxCoreHp: game.maxCoreHp,
    points: game.points, level: game.level, towers: game.towers, enemies: game.enemies,
    projectiles: game.projectiles, effects: game.effects, zones: game.zones,
    selectedSigns: game.selectedSigns,
    signChoices: game.signChoices, bannedElements: game.bannedElements,
    freeRerolls: game.freeRerolls, rerollCost: game.rerollCost,
    paidRerollCount: game.paidRerollCount,
    signXp: game.signXp, signXpThreshold: game.signXpThreshold,
    pendingSignPicks: game.pendingSignPicks, signPickSource: game.signPickSource,
    activeSkill: game.activeSkill, skillCooldowns: { ...game.skillCooldowns },
    focusEnemyId: game.focusEnemyId, targetPriority: 'lowestHp',
    autoStartTimer: game.autoStartTimer,
    stats: { ...game.stats }, result: game.result,
  };
}
