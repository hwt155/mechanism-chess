import type { SignEntry } from '../../data/schema';
import type { Modifier } from '../types';

/** 灵签 1~22 的分组 → 攻击机关映射（默认与 signs.json meta.groupTowers 一致，公开攻略缺逐一对应，为复刻取值）。 */
const DEFAULT_GROUP_TOWERS: Record<string, string> = {
  '1': 'water', '2': 'fire', '3': 'thunder', '4': 'wind', '5': 'ice', '6': 'bow', '7': 'mine',
};
const ELEMENT_TARGET: Record<string, string> = {
  water: 'water', fire: 'fire', ice: 'ice', wind: 'wind', thunder: 'thunder', bow: 'bow',
  mine: 'mine', bind: 'bind', repel: 'repel', collect: 'collect', amplify: 'amplify',
};

/** 构造一条声明式 Modifier 记录。 */
const m = (
  signId: string,
  kind: Modifier['kind'],
  stat: string,
  value: number,
  scope: Modifier['scope'] = 'all',
  target?: string,
  extra?: Record<string, unknown>,
): Modifier => ({
  id: `${signId}:${stat}:${target ?? scope}`,
  signId,
  kind,
  scope,
  target,
  stat,
  op: 'add',
  value,
  data: extra,
});

/** 已有专属命中行为、不得再被「含禁锢」文本规则误编译为全局 bindOnHit 的灵签。 */
const BIND_ON_HIT_EXCLUDE = new Set(['ling_27', 'ling_45']);

/** 102 枚灵妙签 → 声明式 Modifier 列表。基线表优先，未命中时按效果文本规则解析。 */
export function signToModifiers(
  sign: SignEntry,
  groupTowers: Record<string, string> = DEFAULT_GROUP_TOWERS,
): Modifier[] {
  const id = sign.id;
  const e = sign.effect;

  // ── 勇签 ──
  if (id === 'yong_1') return [m(id, 'draw', 'enemyHpMul', 0.25), m(id, 'economy', 'killPointsMul', 0.10)];
  if (id === 'yong_2') return [m(id, 'draw', 'enemyDefAdd', 0.20), m(id, 'economy', 'killPointsMul', 0.10)];
  if (id === 'yong_3') return [m(id, 'draw', 'leakDamageAdd', 1), m(id, 'economy', 'killPointsMul', 0.10)];

  // ── 妙签 ──
  switch (id) {
    case 'miao_1': return [m(id, 'stat', 'atkLevel', 2)];
    case 'miao_2': return [m(id, 'stat', 'masteryLevel', 2)];
    case 'miao_3': return [m(id, 'core', 'coreRestore', 5)];
    case 'miao_4': return [m(id, 'trigger', 'replaceSign', 400)];
    case 'miao_5': return [m(id, 'economy', 'startPointsAdd', 2000), m(id, 'trigger', 'disableNextRoundPoints', 1)];
    case 'miao_6': return [m(id, 'economy', 'roundEndPoints', 500)];
    case 'miao_7': return [m(id, 'draw', 'qualityBonus', 0.30), m(id, 'draw', 'signCountAdd', -2)];
    case 'miao_8': return [m(id, 'draw', 'rerollCostMul', -0.50)];
    case 'miao_9': case 'miao_10': case 'miao_11': case 'miao_12':
    case 'miao_14': case 'miao_16': return [m(id, 'trigger', 'dynamicCondition', 1)];
    case 'miao_13': return [m(id, 'trigger', 'freeSignEvery3Rerolls', 3)];
    case 'miao_15': return [m(id, 'trigger', 'freePremiumAfter5Yong', 5)];
    case 'miao_17': return [m(id, 'draw', 'guiAll', 1)];
  }

  // ── 诡签 ──
  if (id === 'gui_1') return [m(id, 'trigger', 'destroyRandomTower', 1)];
  if (id === 'gui_8') return [m(id, 'custom', 'noEffect', 0)];
  if (id.startsWith('gui_')) {
    const map: Record<string, string> = {
      gui_2: 'water', gui_3: 'fire', gui_4: 'ice', gui_5: 'wind',
      gui_6: 'thunder', gui_7: 'bow',
    };
    return [m(id, 'stat', 'atkLevel', -2, 'tower', map[id])];
  }

  // ── 灵签 1~22：分组强化 ──
  const groupMatch = /（组(\d+)）/.exec(sign.name);
  if (groupMatch) {
    const tower = groupTowers[groupMatch[1]] ?? DEFAULT_GROUP_TOWERS[groupMatch[1]] ?? 'water';
    if (e.includes('攻击等级')) return [m(id, 'stat', 'atkLevel', 1, 'tower', tower)];
    if (e.includes('精通等级')) return [m(id, 'stat', 'masteryLevel', 1, 'tower', tower)];
    if (e.includes('攻速') || e.includes('攻击速度')) return [m(id, 'stat', 'attackSpeedMul', 0.20, 'tower', tower)];
    if (e.includes('警戒范围')) return [m(id, 'stat', 'rangeAdd', 25, 'tower', tower)];
  }

  // ── 反应签 ──
  if (sign.target === 'reaction') {
    const reactionMap: Record<string, { id: string; stat: string; val: number }> = {
      ling_29: { id: 'vaporize', stat: 'multiplierAdd', val: 0.50 },
      ling_34: { id: 'melt', stat: 'multiplierAdd', val: 0.50 },
      ling_47: { id: 'overload', stat: 'ratioAdd', val: 1.0 },
      ling_50: { id: 'superconduct', stat: 'ratioAdd', val: 0.40 },
    };
    const r = reactionMap[id];
    if (r) {
      const out = [m(id, 'reaction', r.stat, r.val, 'reaction', r.id)];
      if (id === 'ling_47') out.push(m(id, 'reaction', 'ratioAdd', 1.0, 'reaction', 'electroCharged'));
      return out;
    }
  }

  // ── 辅助机关签 ──
  if (id === 'ling_23') return [m(id, 'stat', 'amplifyBonus', 0.10)];
  if (id === 'ling_24') return [m(id, 'stat', 'amplifyBonus', 0.25)];
  if (id === 'ling_25') return [m(id, 'stat', 'collectBonus', 10)];
  if (id === 'ling_58') return [m(id, 'stat', 'rangeAdd', 50, 'tower', 'amplify')];
  if (id === 'ling_59') return [m(id, 'stat', 'rangeAdd', 23, 'tower', 'collect')];
  if (id === 'ling_60') return [m(id, 'stat', 'collectSlowAdd', 0.20)];
  if (id === 'ling_61') return [m(id, 'trigger', 'repelSlow', 0.30)];
  if (id === 'ling_62') return [m(id, 'stat', 'attackSpeedMul', 1.0, 'tower', 'repel')];
  if (id === 'ling_55') return [m(id, 'trigger', 'bindDurationAdd', 2)];
  if (id === 'ling_56') return [m(id, 'trigger', 'bindDamageBonus', 0.50)];
  if (id === 'ling_57') return [m(id, 'trigger', 'repairBind', 15)];

  // ── 质变与橙签 ──
  const behaviorMap: Record<string, string> = {
    ling_63: 'waterBurst', ling_64: 'innerTide', ling_65: 'fireRain', ling_66: 'liquidFire',
    ling_67: 'frostBolt', ling_68: 'iceMist', ling_69: 'windBlade', ling_70: 'windCharge',
    ling_71: 'thunderRain', ling_72: 'godThunder', ling_73: 'markTarget', ling_74: 'chaosOrb',
    ling_27: 'homingBubble', ling_28: 'hydroRing', ling_33: 'pyroRing', ling_38: 'cryoRing',
    ling_41: 'anemoRing', ling_46: 'electroRing', ling_53: 'reexplode', ling_54: 'repairMine',
    ling_45: 'thunderBind',
    // R1 八枚描述型灵签
    ling_32: 'fireVsGeo', ling_36: 'frostBurst', ling_37: 'chillSlow', ling_39: 'allResDown',
    ling_40: 'pullWind', ling_42: 'anemoResDown', ling_48: 'thunderCharge', ling_49: 'arrowBlast',
  };
  const target = sign.target && ELEMENT_TARGET[sign.target];
  const out: Modifier[] = [];

  if (behaviorMap[id]) {
    out.push(m(id, 'behavior', `behavior:${behaviorMap[id]}`, 1, target ? 'tower' : 'all', target,
      { behavior: behaviorMap[id] }));
  }

  const pct = /\+(\d+)%/.exec(e);
  const pctVal = pct ? Number(pct[1]) / 100 : 0;
  const flat = /\+(\d+)(?=[^\d%])/.exec(e);
  const flatVal = flat ? Number(flat[1]) : 0;

  // 质变橙签的伤害倍率由 combat.ts 对应行为分支唯一结算，避免通用解析二次乘算
  const BEHAVIOR_MULTIPLIER_EXCLUDE = new Set([
    'ling_63', 'ling_65', 'ling_67', 'ling_72', 'ling_74',
  ]);
  if (e.includes('伤害') && pctVal > 0 && !BEHAVIOR_MULTIPLIER_EXCLUDE.has(id)) {
    out.push(m(id, 'stat', 'atkMul', pctVal, target ? 'tower' : 'all', target));
  }
  if (e.includes('影响范围') && pctVal > 0) {
    out.push(m(id, 'stat', 'rangeAdd', Math.round(pctVal * 50), target ? 'tower' : 'all', target));
  }
  if (e.includes('警戒范围') && pctVal > 0) {
    out.push(m(id, 'stat', 'rangeAdd', Math.round(pctVal * 40), target ? 'tower' : 'all', target));
  }
  if (e.includes('减速') && pctVal > 0) {
    out.push(m(id, 'stat', 'attackSpeedMul', pctVal, target ? 'tower' : 'all', target));
  }
  if (e.includes('奇术点') && flatVal > 0) {
    out.push(m(id, 'economy', 'roundEndPoints', flatVal));
  }
  if (e.includes('阵枢恢复') && flatVal > 0) {
    out.push(m(id, 'core', 'coreRestore', flatVal));
  }
  if (e.includes('额外攻击1个目标') || e.includes('额外攻击1目标')) {
    out.push(m(id, 'behavior', 'behavior:extraTarget', 1, target ? 'tower' : 'all', target,
      { behavior: 'extraTarget' }));
  }
  if (e.includes('禁锢') && !BIND_ON_HIT_EXCLUDE.has(id)) out.push(m(id, 'trigger', 'bindOnHit', 1));
  if (e.includes('减') && e.includes('抗')) out.push(m(id, 'trigger', 'resistDown', pctVal || 0.25));
  if (e.includes('防御')) out.push(m(id, 'trigger', 'defDown', pctVal || 0.10));

  // 兜底：保证每枚签都有可追踪的声明式记录（不硬编码到战斗帧）
  if (out.length === 0) {
    out.push(m(id, 'custom', 'describedEffect', 1, target ? 'tower' : 'all', target,
      { description: e }));
  }
  return out;
}
