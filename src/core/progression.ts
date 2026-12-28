import type { Catalog } from '../data/schema';
import type { GameStats } from './types';

export interface SaveData {
  level: number;
  exp: number;
  unlockedStage: number;
  endlessBest: number;
  version: number;
}

export interface SaveStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** 成长进度的最小状态契约，便于单独读写存档。 */
export interface ProgressState {
  level: number;
  exp: number;
  unlockedStage: number;
  endlessBest: number;
}

export const SAVE_KEY = 'jgqt_save_v1';

/** 弈棋术经验、关卡解锁与无限模式最高波次的持久化管理。 */
export class ProgressionStore {
  constructor(
    private readonly catalog: Catalog,
    private readonly store?: SaveStore,
  ) {}

  /** 从存档读取并钳制到合法范围；存档损坏时保持默认进度。 */
  load(target: ProgressState): void {
    if (!this.store) return;
    try {
      const raw = this.store.getItem(SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as SaveData;
      target.level = Math.max(1, Math.min(10, data.level || 1));
      target.exp = Math.max(0, data.exp || 0);
      target.unlockedStage = Math.max(1, Math.min(10, data.unlockedStage || 1));
      target.endlessBest = Math.max(0, data.endlessBest || 0);
    } catch {
      // 存档损坏时回退默认进度
    }
  }

  /** 将当前成长进度写入存档。 */
  save(target: ProgressState): void {
    if (!this.store) return;
    const data: SaveData = {
      level: target.level, exp: target.exp, unlockedStage: target.unlockedStage,
      endlessBest: target.endlessBest, version: 1,
    };
    this.store.setItem(SAVE_KEY, JSON.stringify(data));
  }

  /** 累加经验并按 expPerLevel 逐级升级，升级时触发回调。 */
  addExp(target: ProgressState, amount: number, onLevelUp?: (level: number) => void): void {
    target.exp += amount;
    const per = this.catalog.progression.expPerLevel;
    while (target.level < 10 && target.exp >= target.level * per) {
      target.level++;
      onLevelUp?.(target.level);
    }
    this.save(target);
  }

  /** 按 challenges 表累计挑战经验奖励（数据表为唯一事实来源，胜利时 clear 成立）。 */
  evaluateChallenges(s: GameStats, won = true): number {
    const done: Record<string, boolean> = {
      clear: won,
      loss15: s.coreLoss <= 15,
      loss10: s.coreLoss <= 10,
      loss5: s.coreLoss <= 5,
      round2: s.roundsCleared >= 2,
      round3: s.roundsCleared >= 3,
      round4: s.roundsCleared >= 4,
      gui5: s.guiPicked >= 5,
      yong5: s.yongPicked >= 5,
      points18888: s.pointsEarned >= 18888,
      noGuiLu: s.premiumPicked === 0,
    };
    return this.catalog.progression.challenges.reduce(
      (sum, c) => sum + (done[c.id] ? c.exp : 0), 0,
    );
  }
}
