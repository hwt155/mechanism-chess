/**
 * 玩法变体开关：在同一套系统骨架上按开关决定元素反应、元素护盾与主动元素战技是否启用。
 * 数据目录（data/catalog/*.json）保持唯一事实来源不变，分支差异集中在此文件与调用点。
 */
export interface VariantRules {
  /** 是否启用 7 种元素反应与元素附着。 */
  enableReactions: boolean;
  /** 是否启用敌人元素护盾与护盾克制结算。 */
  enableElementShields: boolean;
  /** 是否启用玩家主动元素战技。 */
  enableElementSkills: boolean;
  /** 是否将「反应」类灵妙签过滤出抽签池。 */
  filterReactionSigns: boolean;
}

/** 完整玩法规则：保留全部元素反应、护盾与主动战技，供开关切换与单测验证骨架。 */
export const FULL_RULES: VariantRules = {
  enableReactions: true,
  enableElementShields: true,
  enableElementSkills: true,
  filterReactionSigns: false,
};

/** 纯伤害变体（variant/pure-damage 分支默认）：关闭反应、护盾与主动元素战技，反应签不出池。 */
export const PURE_DAMAGE_RULES: VariantRules = {
  enableReactions: false,
  enableElementShields: false,
  enableElementSkills: false,
  filterReactionSigns: true,
};

/** 当前分支默认生效的变体规则。 */
export const DEFAULT_VARIANT_RULES: VariantRules = PURE_DAMAGE_RULES;

/** 按「是否启用元素」总开关构造一份独立的规则副本，供运行时切换。 */
export function rulesForElements(enabled: boolean): VariantRules {
  return enabled ? { ...FULL_RULES } : { ...PURE_DAMAGE_RULES };
}
