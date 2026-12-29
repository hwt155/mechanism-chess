import type { GameCore } from './game';

/** 记录无限模式本局到达波次并持久化最高记录（结算、退出与重开共用）。 */
function recordEndlessBest(game: GameCore): void {
  if (!game.endless || game.endlessBest >= game.wave) return;
  game.endlessBest = game.wave;
  game.save();
}

/** 退出当前对局回到关卡选择界面（保留成长存档）。 */
export function returnToMenu(game: GameCore): void {
  recordEndlessBest(game);
  game.phase = 'menu';
  game.towers = [];
  game.enemies = [];
  game.projectiles = [];
  game.effects = [];
  game.zones = [];
  game.terrainBlocks = [];
  game.signChoices = [];
  game.activeSkill = null;
  game.focusEnemyId = null;
  game.autoStartTimer = 0;
  game.signXp = 0;
  game.signXpPicks = 0;
  game.signXpThreshold = game.signXpThresholdFor(1);
  game.pendingSignPicks = 0;
  game.signPickSource = null;
  game.freeRerolls = 0;
  game.paidRerollCount = 0;
  game.result = undefined;
  game.emit({ type: 'phase', text: 'menu' });
}

/**
 * 无限模式随机挑选棋阵地图：以基准棋阵为候选，优先避开上一局地图，
 * 使进入游戏与重新开始都会换图。返回对应 stage 编号（仅用于地图索引）。
 */
function pickEndlessStage(game: GameCore): number {
  const candidates = game.catalog.maps.stages.filter((s) => !s.mirrorX);
  if (candidates.length === 0) return 1;
  const prevMap = game.endless ? game.registry.stageByNo.get(game.stage)?.map : undefined;
  const pool = prevMap ? candidates.filter((s) => s.map !== prevMap) : candidates;
  const list = pool.length > 0 ? pool : candidates;
  return list[Math.floor(game.rng() * list.length)].stage;
}

/** 开启指定棋阵，重置局内状态、禁用元素与灵签编译缓存。 */
export function startStage(game: GameCore, stageNo: number, endless = false): void {
  recordEndlessBest(game);
  if (!endless && !game.debugUnlocked && stageNo > game.unlockedStage) {
    game.emit({ type: 'message', text: '该棋阵尚未解锁' });
    return;
  }
  game.stage = endless ? pickEndlessStage(game) : Math.max(1, Math.min(10, stageNo));
  game.endless = endless;
  game.round = 1;
  game.wave = 1;
  game.totalRounds = endless ? Number.MAX_SAFE_INTEGER : (game.registry.stageByNo.get(game.stage)?.rounds ?? 4);
  game.towers = [];
  game.enemies = [];
  game.projectiles = [];
  game.effects = [];
  game.zones = [];
  game.terrainBlocks = [];
  game.selectedSigns = [];
  game.signChoices = [];
  game.skillCooldowns = {};
  game.activeSkill = null;
  game.focusEnemyId = null;
  game.autoStartTimer = 0;
  game.stats = game.emptyStats();
  game.result = undefined;
  game.disableNextRoundPoints = false;
  game.rerollCount = 0;
  game.freeSignPending = 0;
  game.freeRerolls = 0;
  game.paidRerollCount = 0;
  game.rerollCost = game.catalog.progression.rerollCost;
  game.signXp = 0;
  game.signXpPicks = 0;
  game.signXpThreshold = game.signXpThresholdFor(1);
  game.pendingSignPicks = 0;
  game.signPickSource = null;
  game.signReturnPhase = 'prep';
  game.bannedElements = endless ? [] : game.signs.pickBans(
    game.registry.stageByNo.get(game.stage)?.banCount ?? 0, game.rng,
  );
  game.recompile();
  game.refreshCoreHp();
  game.coreHp = game.maxCoreHp;
  game.points = game.prog.startPoints + game.compiler.stats.global.startPointsAdd;
  game.phase = 'prep';
  game.emit({ type: 'phase', text: 'prep' });
}

/** 结束对局并结算解锁、经验与最高波次记录。 */
export function finishGame(game: GameCore, result: 'win' | 'lose'): void {
  game.clearTransient();
  game.autoStartTimer = 0;
  game.result = result;
  game.phase = 'result';
  game.emit({ type: 'result', text: result });
  recordEndlessBest(game);
  if (result === 'win') {
    if (!game.endless) {
      game.unlockedStage = Math.max(game.unlockedStage, Math.min(10, game.stage + 1));
      game.addExp(game.evaluateChallenges());
    } else {
      game.addExp(game.wave * 10);
    }
    game.save();
  }
}
