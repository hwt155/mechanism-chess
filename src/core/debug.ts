import type { SignEntry } from '../data/schema';
import type { Registry } from './registry';
import type { AggregateStats, GameEvent, GamePhase, GameStats, RuntimeEnemy, RuntimeTower } from './types';
import type { SpawnRequest } from './systems/spawn';

/** 调试操作所需的最小对局状态契约；由 GameCore 实现。 */
export interface DebugHost {
  registry: Registry;
  phase: GamePhase;
  points: number;
  level: number;
  coreHp: number;
  maxCoreHp: number;
  bannedElements: string[];
  selectedSigns: SignEntry[];
  towers: RuntimeTower[];
  enemies: RuntimeEnemy[];
  stats: GameStats;
  compilerStats: AggregateStats;
  debugUnlocked: boolean;
  recompile(): void;
  refreshCoreHp(): void;
  restoreCoreHp(amount: number): number;
  spawnEnemy(spawn: SpawnRequest): void;
  killEnemy(enemy: RuntimeEnemy): void;
  clearPendingSpawns(): void;
  enterSignPhase(): void;
  rerollSigns(): boolean;
  addSignXp(amount: number): void;
  emit(e: GameEvent): void;
}

/** 本地调试接口：解锁、加点、直接选签、刷怪与清场，不写入存档。 */
export class DebugActions {
  constructor(private readonly host: DebugHost) {}

  /** 切换全部机关与关卡解锁状态。 */
  setUnlocked(v: boolean): void {
    this.host.debugUnlocked = v;
    this.host.emit({ type: 'message', text: v ? '调试模式已开启：全部机关与关卡解锁' : '调试模式已关闭' });
  }

  /** 增减奇术点并即时重编译灵签加成。 */
  addPoints(amount: number): void {
    this.host.points += amount;
    this.host.recompile();
    this.host.emit({ type: 'message', text: `调试：奇术点 ${amount >= 0 ? '+' : ''}${amount}` });
  }

  /** 直接设置弈棋术等级。 */
  setLevel(lv: number): void {
    this.host.level = Math.max(1, Math.min(10, Math.round(lv)));
    this.host.recompile();
    this.host.emit({ type: 'message', text: `调试：弈棋术 Lv.${this.host.level}` });
  }

  /** 直接指定并获得一枚灵妙签（跳过抽签与费用），用于验证签效果。 */
  grantSign(signId: string): SignEntry | null {
    const sign = this.host.registry.signById.get(signId);
    if (!sign) return null;
    const beforeRestore = this.host.compilerStats.global.coreRestore;
    this.host.selectedSigns.push(sign);
    if (sign.type === 'yong') this.host.stats.yongPicked++;
    if (sign.quality === '橙') this.host.stats.premiumPicked++;
    this.host.recompile();
    this.host.refreshCoreHp();
    this.host.coreHp = Math.min(this.host.maxCoreHp, Math.max(this.host.coreHp, 1));
    this.host.restoreCoreHp(this.host.compilerStats.global.coreRestore - beforeRestore);
    this.host.emit({ type: 'message', text: `调试：获得 ${sign.name}` });
    return sign;
  }

  /** 清空当前棋阵的禁用元素。 */
  clearBans(): void {
    this.host.bannedElements = [];
    this.host.emit({ type: 'message', text: '调试：已清空禁用元素' });
  }

  /** 立即刷新候选签或强制进入选签阶段。 */
  rerollChoices(): void {
    if (this.host.phase === 'sign') this.host.rerollSigns();
    else this.host.enterSignPhase();
  }

  /** 调试发放局内灵签经验，用于验证左侧进度条与经验选签。 */
  addSignXp(amount: number): void {
    this.host.addSignXp(amount);
    this.host.emit({ type: 'message', text: `调试：灵签经验 +${amount}` });
  }

  /** 按指定敌人原型刷怪。 */
  spawn(enemyId: string, count = 1): void {
    for (let i = 0; i < count; i++) {
      this.host.spawnEnemy({ enemyId, pathIndex: 0, hpMul: 1, talents: [] });
    }
  }

  /** 清空待刷队列与场上敌人，并按击杀结算。 */
  clearWave(): void {
    this.host.clearPendingSpawns();
    for (const e of this.host.enemies) {
      e.alive = false;
      this.host.killEnemy(e);
    }
    this.host.enemies = [];
    this.host.emit({ type: 'message', text: '调试：已清空本轮敌人' });
  }
}
