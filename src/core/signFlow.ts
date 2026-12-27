import type { Catalog, SignEntry } from '../data/schema';
import type { Registry } from './registry';
import type {
  AggregateStats, GameEvent, GamePhase, GameStats, RuntimeTower, SignChoice,
} from './types';
import { AUTO_START_DELAY } from './constants';
import { SignSystem } from './systems/signs';

/** 抽签阶段所需的最小对局状态契约；由 GameCore 实现。 */
export interface SignFlowState {
  catalog: Catalog;
  registry: Registry;
  phase: GamePhase;
  level: number;
  points: number;
  bannedElements: string[];
  selectedSigns: SignEntry[];
  signChoices: SignChoice[];
  freeRerolls: number;
  rerollCost: number;
  freeSignPending: number;
  rerollCount: number;
  disableNextRoundPoints: boolean;
  autoStartTimer: number;
  compilerStats: AggregateStats;
  stats: GameStats;
  towers: RuntimeTower[];
  prog: { freeRerolls: number; signCount: number };
  rng: () => number;
  addSpent(cost: number): void;
  removeTower(id: number): boolean;
  recompile(): void;
  refreshCoreHp(): void;
  emit(e: GameEvent): void;
}

/** 灵妙签抽签、重抽、选签、跳过与诡签附带效果。 */
export class SignFlow {
  private readonly signs: SignSystem;

  constructor(private readonly ctx: SignFlowState) {
    this.signs = new SignSystem(ctx.registry);
  }

  /** 根据当前灵签加成与等级生成一批候选签，并进入 sign 阶段。 */
  enter(): void {
    const c = this.ctx;
    const s = c.compilerStats.global;
    c.freeRerolls = c.prog.freeRerolls + s.freeRerollsAdd;
    c.rerollCost = Math.max(0, Math.round(c.catalog.progression.rerollCost * s.rerollCostMul));
    c.signChoices = this.drawChoices();
    c.phase = 'sign';
    c.emit({ type: 'phase', text: 'sign' });
  }

  /** 消耗一次免费重抽或奇术点刷新候选签。 */
  reroll(): boolean {
    const c = this.ctx;
    if (c.phase !== 'sign') return false;
    if (c.freeRerolls > 0) c.freeRerolls--;
    else if (c.points >= c.rerollCost) c.points -= c.rerollCost;
    else return false;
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
    c.emit({ type: 'sign', text: choice.sign.name, value: cost });
    c.recompile();
    c.refreshCoreHp();
    c.phase = 'prep';
    c.autoStartTimer = AUTO_START_DELAY;
    c.emit({ type: 'phase', text: 'prep' });
    return true;
  }

  /** 跳过选签并进入准备阶段，倒计时后自动开波。 */
  skip(): boolean {
    const c = this.ctx;
    if (c.phase !== 'sign') return false;
    c.signChoices = [];
    c.phase = 'prep';
    c.autoStartTimer = AUTO_START_DELAY;
    c.emit({ type: 'phase', text: 'prep' });
    return true;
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
