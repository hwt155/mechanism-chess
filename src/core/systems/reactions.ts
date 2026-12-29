import type { Catalog } from '../../data/schema';
import { DEFAULT_VARIANT_RULES, type VariantRules } from '../variant';
import type { AggregateStats, GameEvent, RuntimeEnemy } from '../types';
import { applyHardControl } from './control';

export interface ReactionOutcome {
  reactionId?: string;
  name?: string;
  multiplier: number;
  bonusDamage: number;
  event?: GameEvent;
}

/** 元素反应注册表解析器：新增反应只需改 reactions.json 与此处 handler 映射。 */
export class ReactionSystem {
  private readonly control;

  constructor(
    private readonly catalog: Catalog,
    private readonly rules: VariantRules = DEFAULT_VARIANT_RULES,
  ) {
    this.control = catalog.progression['endlessMode预留'].controlResist;
  }

  /** 解析附着元素与已有元素是否触发反应；纯伤害变体下直接返回无反应、无附着。 */
  resolve(
    enemy: RuntimeEnemy,
    incoming: string,
    stats: AggregateStats,
    baseDamage: number,
  ): ReactionOutcome {
    if (!this.rules.enableReactions) return { multiplier: 1, bonusDamage: 0 };
    const cfg = this.catalog.reactions;
    if (incoming === 'none' || incoming === 'physical') {
      return { multiplier: 1, bonusDamage: 0 };
    }
    const bonus = stats.reactions;
    for (const r of cfg.reactions) {
      if (!this.matches(r.pair, incoming, enemy.auras)) continue;
      const other = r.pair.find((p) => p !== incoming && enemy.auras.has(p)) ?? incoming;
      enemy.auras.delete(other);
      const extra = bonus[r.id];
      const mult = (r.multiplier ?? 1) + (extra?.multiplierAdd ?? 0);
      const ratio = (r.ratio ?? 0) + (extra?.ratioAdd ?? 0);
      const bonusDamage = baseDamage * (ratio + (extra?.bonusDamage ?? 0));

      if (r.type === 'control') applyHardControl(enemy, 'freeze', r.duration ?? 2, this.control);
      if (r.type === 'debuff' || r.id === 'superconduct') {
        enemy.physResistDown = Math.max(enemy.physResistDown, (r.physResistDown ?? 0.4) + (extra?.ratioAdd ?? 0));
        enemy.physResistTimer = Math.max(enemy.physResistTimer, r.duration ?? 12);
      }
      if (r.id === 'electroCharged') {
        // 仅继承当前仍有效的 DOT 强度，避免过期残留被零伤害技能/元素环续命
        const activeDps = enemy.dotTimer > 0 ? enemy.dotDps : 0;
        const tick = r.tick ?? 0.5;
        enemy.dotElement = 'electro';
        enemy.dotDps = Math.max(activeDps, bonusDamage > 0 ? bonusDamage / (r.duration ?? 4) : baseDamage * 0.15);
        enemy.dotTick = tick;
        enemy.dotInterval = tick;
        enemy.dotTimer = r.duration ?? 4;
      }
      return {
        reactionId: r.id,
        name: r.name,
        multiplier: r.type === 'amplify' ? mult : 1,
        bonusDamage: r.type === 'amplify' ? (extra?.bonusDamage ?? 0) * baseDamage : bonusDamage,
        event: { type: 'reaction', text: r.name, reaction: r.id, x: enemy.x, y: enemy.y, element: incoming },
      };
    }

    enemy.auras.set(incoming, cfg.auraDuration);
    return { multiplier: 1, bonusDamage: 0 };
  }

  /** 判断反应元素对是否与当前附着匹配（支持同元素多别名）。 */
  private matches(pair: string[], incoming: string, auras: Map<string, number>): boolean {
    const first = pair[0].split('|');
    const second = pair[1].split('|');
    const incomingInFirst = first.includes(incoming);
    const incomingInSecond = second.includes(incoming);
    if (!incomingInFirst && !incomingInSecond) return false;
    const otherList = incomingInFirst ? second : first;
    return otherList.some((el) => auras.has(el));
  }
}
