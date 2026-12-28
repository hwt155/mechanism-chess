import type { SignEntry } from '../../data/schema';
import { DEFAULT_VARIANT_RULES, type VariantRules } from '../variant';
import type { SignChoice } from '../types';
import type { Registry } from '../registry';
import { ELEMENT_TO_TOWER } from './labels';

/** 禁用元素（pyro/hydro/...）展开为元素 ID + 对应机关 ID，过滤时两套命名都能命中。 */
export function expandBanned(banned: string[]): Set<string> {
  const out = new Set(banned);
  for (const id of banned) {
    const tower = ELEMENT_TO_TOWER[id];
    if (tower) out.add(tower);
  }
  return out;
}

const QUALITY_WEIGHT = { 白: 0.60, 蓝: 0.30, 橙: 0.10 };

export interface DrawParams {
  level: number;
  signCount: number;
  bannedElements: string[];
  qualityBonus: number;
  guiAll: boolean;
  freePremium: boolean;
  ownedIds: Set<string>;
  rng: () => number;
}

/** 灵妙签抽取系统：ban 位、品质权重、诡签附着、费用减半与重抽。 */
export class SignSystem {
  constructor(
    private readonly registry: Registry,
    private readonly rules: VariantRules = DEFAULT_VARIANT_RULES,
  ) {}

  /** 随机抽取本局禁用元素列表。 */
  pickBans(count: number, rng: () => number): string[] {
    const pool = ['pyro', 'hydro', 'cryo', 'electro', 'anemo'];
    const result: string[] = [];
    while (result.length < count && pool.length > 0) {
      const i = Math.floor(rng() * pool.length);
      result.push(pool.splice(i, 1)[0]);
    }
    return result;
  }

  /** 按等级、ban 位、品质权重与诡签概率生成候选签。 */
  generateChoices(params: DrawParams): SignChoice[] {
    const all = this.registry.catalog.signs.signs;
    const available = all.filter((s) => this.isAvailable(s, params));
    const choices: SignChoice[] = [];
    const used = new Set<string>();

    for (let i = 0; i < params.signCount; i++) {
      const sign = this.pickWeighted(available, used, params.qualityBonus, params.rng);
      if (!sign) break;
      used.add(sign.id);
      const attachGui = params.guiAll || params.rng() < 0.20;
      const gui = attachGui ? this.pickGui(params.rng, expandBanned(params.bannedElements)) : undefined;
      const baseCost = params.freePremium && sign.quality === '橙' ? 0 : sign.cost;
      choices.push({
        sign,
        gui,
        cost: gui ? Math.floor(baseCost / 2) : baseCost,
        banned: false,
      });
    }
    return choices;
  }

  /** 判断一枚签在当前 ban 位、等级与已拥有条件下是否可抽取。 */
  private isAvailable(sign: SignEntry, params: DrawParams): boolean {
    if (this.rules.filterReactionSigns && sign.target === 'reaction') return false;
    if (sign.unlockLv > params.level) return false;
    if (sign.type === 'gui') return false;
    if (!sign.repeatable && params.ownedIds.has(sign.id)) return false;
    const banned = expandBanned(params.bannedElements);
    // 分组签（组1~7）的 target 为 attackTower/elementTower，须按组号解析实际机关后判定元素禁用
    const group = /（组(\d+)）/.exec(sign.name);
    if (group) {
      const towerId = this.registry.catalog.signs.meta.groupTowers?.[group[1]];
      if (towerId && banned.has(towerId)) return false;
    }
    if (sign.target && banned.has(sign.target)) return false;
    const tower = this.registry.towerById.get(sign.target ?? '');
    if (tower && tower.element !== 'none' && banned.has(tower.element)) return false;
    return true;
  }

  /** 按品质权重做一次不重复加权抽签。 */
  private pickWeighted(
    pool: SignEntry[],
    used: Set<string>,
    qualityBonus: number,
    rng: () => number,
  ): SignEntry | undefined {
    const candidates = pool.filter((s) => !used.has(s.id));
    if (candidates.length === 0) return undefined;
    const weights = candidates.map((s) => {
      const w = QUALITY_WEIGHT[s.quality];
      return s.quality === '白' ? Math.max(0.05, w - qualityBonus * 0.4) : w + qualityBonus;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rng() * total;
    for (let i = 0; i < candidates.length; i++) {
      r -= weights[i];
      if (r <= 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
  }

  /** 随机抽取一枚附带诡签；禁用元素对应的「融解」负面签同样不入池。 */
  private pickGui(rng: () => number, banned: Set<string>): SignEntry | undefined {
    const guiElement: Record<string, string> = {
      水: 'water', 火: 'fire', 冰: 'ice', 风: 'wind', 雷: 'thunder',
    };
    const guis = this.registry.catalog.signs.signs.filter((s) => {
      if (s.type !== 'gui') return false;
      if (this.rules.filterReactionSigns && s.target === 'reaction') return false;
      const el = /融解·(水|火|冰|风|雷)/.exec(s.name)?.[1];
      return !el || !guiElement[el] || !banned.has(guiElement[el]);
    });
    return guis[Math.floor(rng() * guis.length)];
  }

  /** 诡签负面效果：仅返回需要执行的动作描述，由 GameCore 落地。 */
  guiAction(gui: SignEntry): { kind: string; value: number; target?: string } {
    if (gui.id === 'gui_1') return { kind: 'destroyRandomTower', value: 1 };
    if (gui.id === 'gui_8') return { kind: 'none', value: 0 };
    const match = /融解·(水|火|冰|风|雷|弩)/.exec(gui.name);
    if (match) {
      const map: Record<string, string> = {
        水: 'water', 火: 'fire', 冰: 'ice', 风: 'wind', 雷: 'thunder', 弩: 'bow',
      };
      return { kind: 'downgradeTower', value: 2, target: map[match[1]] };
    }
    return { kind: 'none', value: 0 };
  }
}
