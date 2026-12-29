import type { Catalog, SignEntry } from '../data/schema';
import type { Registry } from './registry';
import type { VariantRules } from './variant';
import type {
  AggregateStats, GameEvent, GamePhase, GameStats, RuntimeTower, SignChoice,
} from './types';
import { SignSystem } from './systems/signs';
import { displaySignName } from './systems/labels';

/** 抽签阶段所需的最小对局状态契约；由 GameCore 实现。 */
export interface SignFlowState {
  catalog: Catalog;
  registry: Registry;
  /** 当前生效变体规则（与 GameCore / SignSystem 共享引用，切换元素玩法即时生效）。 */
  rules: VariantRules;
  phase: GamePhase;
  level: number;
  points: number;
  bannedElements: string[];
  selectedSigns: SignEntry[];
  signChoices: SignChoice[];
  freeRerolls: number;
  rerollCost: number;
  paidRerollCount: number;
  signPickSource: 'wave' | 'xp' | null;
  signReturnPhase: 'prep' | 'battle';
  freeSignPending: number;
  rerollCount: number;
  disableNextRoundPoints: boolean;
  autoStartTimer: number;
  autoStartDelay: number;
  compilerStats: AggregateStats;
  stats: GameStats;
  towers: RuntimeTower[];
  prog: { signCount: number };
  rng: () => number;
  addSpent(cost: number): void;
  claimXpSignPick(): boolean;
  removeTower(id: number): boolean;
  recompile(): void;
  refreshCoreHp(): void;
  restoreCoreHp(amount: number): number;
  emit(e: GameEvent): void;
}

/** 灵妙签抽签、重抽、选签、跳过与诡签附带效果。 */
export class SignFlow {
  private readonly signs: SignSystem;

  constructor(private readonly ctx: SignFlowState) {
    this.signs = new SignSystem(ctx.registry, ctx.rules);
  }

  /** 根据当前灵签加成与等级生成一批候选签，并进入 sign 阶段。 */
  enter(source: 'wave' | 'xp' = 'wave'): void {
    const c = this.ctx;
    const s = c.compilerStats.global;
    c.signPickSource = source;
    c.freeRerolls = c.catalog.progression.freeRerollsPerPick;
    c.paidRerollCount = 0;
    c.rerollCost = this.paidCost(1);
    void s;
    c.signChoices = this.drawChoices();
    c.phase = 'sign';
    c.emit({ type: 'phase', text: 'sign' });
  }

  /** 计算第 n 次付费刷新价格（miao_8 折扣后四舍五入）。 */
  private paidCost(n: number): number {
    const c = this.ctx;
    return Math.max(0, Math.round(
      c.catalog.progression.rerollStep * n * c.compilerStats.global.rerollCostMul,
    ));
  }

  /** 每次弹窗 1 次免费刷新，之后按 25 / 50 / 75 奇术点递增刷新候选签。 */
  reroll(): boolean {
    const c = this.ctx;
    if (c.phase !== 'sign') return false;
    if (c.freeRerolls > 0) {
      c.freeRerolls--;
    } else {
      const nextPaid = c.paidRerollCount + 1;
      const cost = this.paidCost(nextPaid);
      if (c.points < cost) return false;
      c.points -= cost;
      c.addSpent(cost);
      c.paidRerollCount = nextPaid;
      c.rerollCost = this.paidCost(nextPaid + 1);
    }
    c.rerollCount++;
    if (c.rerollCount % 3 === 0 && c.selectedSigns.some((s) => s.id === 'miao_13')) {
      c.freeSignPending++;
    }
    c.signChoices = this.drawChoices();
    c.emit({ type: 'reroll' });
    return true;
  }

  /** 选择一枚候选签（含附带诡签），结算费用后进入准备阶段并启动自动开波倒计时。 */
  pick(index: number): boolean {
    const c = this.ctx;
    if (c.phase !== 'sign') return false;
    const choice = c.signChoices[index];
    if (!choice) return false;
    const cost = c.freeSignPending > 0 ? 0 : choice.cost;
    if (c.points < cost) return false;
    if (c.freeSignPending > 0) c.freeSignPending--;
    c.points -= cost;
    c.addSpent(cost);
    c.selectedSigns.push(choice.sign);
    if (choice.sign.type === 'yong') c.stats.yongPicked++;
    if (choice.sign.quality === '橙') c.stats.premiumPicked++;
    if (choice.gui) {
      c.selectedSigns.push(choice.gui);
      c.stats.guiPicked++;
      this.applyGuiAction(choice.gui);
    }
    const beforeRestore = c.compilerStats.global.coreRestore;
    c.emit({ type: 'sign', text: displaySignName(choice.sign, c.catalog), value: cost });
    c.recompile();
    c.refreshCoreHp();
    c.restoreCoreHp(c.compilerStats.global.coreRestore - beforeRestore);
    this.finishPick();
    return true;
  }

  /** 跳过选签；波次来源启动自动开波倒计时，经验来源恢复原阶段。 */
  skip(): boolean {
    const c = this.ctx;
    if (c.phase !== 'sign') return false;
    c.signChoices = [];
    this.finishPick();
    return true;
  }

  /** 结束本次选签弹窗并按来源恢复战斗/准备阶段。 */
  private finishPick(): void {
    const c = this.ctx;
    const source = c.signPickSource;
    c.signPickSource = null;
    c.freeRerolls = 0;
    c.paidRerollCount = 0;
    if (source === 'xp') {
      c.phase = c.signReturnPhase;
    } else {
      c.phase = 'prep';
      c.autoStartTimer = c.autoStartDelay;
    }
    c.emit({ type: 'phase', text: c.phase });
    // 经验满时可能一次跨多个阈值或在波次选签期间累积，关闭当前弹窗后接续弹出
    c.claimXpSignPick();
  }

  /** 执行诡签的额外代价或效果。 */
  private applyGuiAction(gui: SignEntry): void {
    const c = this.ctx;
    const action = this.signs.guiAction(gui);
    if (action.kind === 'destroyRandomTower' && c.towers.length > 0) {
      const i = Math.floor(c.rng() * c.towers.length);
      c.removeTower(c.towers[i].id);
    } else if (action.kind === 'disableNextRoundPoints') {
      c.disableNextRoundPoints = true;
    } else if (action.kind === 'replaceSign') {
      const idx = c.selectedSigns.findIndex((s) => s.quality !== '橙' && s.type !== 'gui');
      if (idx >= 0) c.selectedSigns.splice(idx, 1);
      c.points += action.value;
    }
  }

  /** 按当前编译后的加成生成候选签列表。 */
  private drawChoices(): SignChoice[] {
    const c = this.ctx;
    const s = c.compilerStats.global;
    return this.signs.generateChoices({
      level: c.level,
      signCount: Math.max(1, c.prog.signCount + s.signCountAdd),
      bannedElements: c.bannedElements,
      qualityBonus: s.qualityBonus,
      guiAll: s.guiAll,
      freePremium: c.selectedSigns.some((x) => x.id === 'miao_15') && c.stats.yongPicked >= 5,
      ownedIds: new Set(c.selectedSigns.map((x) => x.id)),
      rng: c.rng,
    });
  }
}
