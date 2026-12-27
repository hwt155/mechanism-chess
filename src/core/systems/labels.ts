import type { Catalog, SignEntry } from '../../data/schema';

/** 元素/机关 ID → 中文显示名（仅用于 UI 与提示，不参与逻辑判定）。 */
export const ELEMENT_LABEL: Record<string, string> = {
  hydro: '水', pyro: '火', cryo: '冰', electro: '雷', anemo: '风', geo: '岩',
  physical: '物理', none: '无',
  water: '水', fire: '火', ice: '冰', wind: '风', thunder: '雷', bow: '弩',
};

/** 元素 ID → 对应机关 ID（用于禁用元素过滤与展示）。 */
export const ELEMENT_TO_TOWER: Record<string, string> = {
  hydro: 'water', pyro: 'fire', cryo: 'ice', electro: 'thunder', anemo: 'wind',
};

export const SIGN_TYPE_LABEL: Record<string, string> = {
  yong: '勇签', miao: '妙签', gui: '诡签', ling: '灵签',
};

export const QUALITY_LABEL: Record<string, string> = {
  白: '平运', 蓝: '祥瑞', 橙: '贵禄',
};

/** 把禁用元素列表转成「水、雷（对应灵妙签本局不会出现）」。 */
export function formatBannedElements(banned: string[], withHint = true): string {
  if (banned.length === 0) return '无';
  const names = banned.map((id) => ELEMENT_LABEL[id] ?? id).join('、');
  return withHint ? `${names}（对应元素灵妙签本局不会出现）` : names;
}

export interface SignTargetInfo {
  label: string;
  detail: string;
  towerIds: string[];
  kind: 'tower' | 'group' | 'reaction' | 'global' | 'economy' | 'core' | 'draw' | 'sign' | 'other';
}

/** 去掉「奇术机关·」「鬼术机关·」等前缀，返回用于 UI 展示的机关短名。 */
export function towerDisplayName(id: string, catalog: Catalog): string {
  const t = catalog.towers.towers.find((d) => d.id === id);
  return t ? t.name.replace(/^(奇术|回收|鬼术|玄术)机关·|^(诡雷·)/, '') : id;
}

/**
 * 面向玩家的灵签名称：`signs.json` 保留「（组N）」供核心 Modifier 解析，
 * UI 展示时替换为对应机关名（如「灵签·攻速+20%（镜水自波）」），避免出现不明所以的组号。
 */
export function displaySignName(sign: SignEntry, catalog: Catalog): string {
  const group = /（组(\d+)）/.exec(sign.name);
  if (!group) return sign.name;
  const towerId = catalog.signs.meta.groupTowers?.[group[1]] ?? 'water';
  return sign.name.replace(group[0], `（${towerDisplayName(towerId, catalog)}）`);
}

/** 解析一枚灵妙签实际作用于哪些机关，供签卡与图鉴明确展示。 */
export function resolveSignTarget(sign: SignEntry, catalog: Catalog): SignTargetInfo {
  const towerName = (id: string) => towerDisplayName(id, catalog);
  const group = /（组(\d+)）/.exec(sign.name);
  const groupTowers = catalog.signs.meta.groupTowers ?? {};
  if (group) {
    const towerId = groupTowers[group[1]] ?? 'water';
    return {
      label: towerName(towerId),
      detail: `仅强化「${towerName(towerId)}」`,
      towerIds: [towerId],
      kind: 'group',
    };
  }
  if (sign.type === 'gui') {
    const m = /融解·(水|火|冰|风|雷|弩)/.exec(sign.name);
    if (m) {
      const map: Record<string, string> = { 水: 'water', 火: 'fire', 冰: 'ice', 风: 'wind', 雷: 'thunder', 弩: 'bow' };
      const id = map[m[1]];
      return { label: `降低 ${towerName(id)} 攻击等级`, detail: `附带负面：${towerName(id)} 攻击等级 -2`, towerIds: [id], kind: 'tower' };
    }
    return { label: sign.id === 'gui_1' ? '随机摧毁 1 座机关' : '无额外效果', detail: sign.effect, towerIds: [], kind: 'other' };
  }
  const t = catalog.towers.towers.find((d) => d.id === sign.target);
  if (t) {
    return { label: t.name, detail: `仅作用于「${t.name}」`, towerIds: [t.id], kind: 'tower' };
  }
  switch (sign.target) {
    case 'reaction': return { label: '元素反应', detail: '增强对应元素反应伤害/倍率', towerIds: [], kind: 'reaction' };
    case 'economy': return { label: '奇术点经济', detail: '影响奇术点获取', towerIds: [], kind: 'economy' };
    case 'core': return { label: '棋阵阵枢', detail: '影响阵枢完整值', towerIds: [], kind: 'core' };
    case 'draw': return { label: '抽签与敌人强度', detail: '影响抽签规则或下一轮敌人', towerIds: [], kind: 'draw' };
    case 'sign': return { label: '已选灵妙签', detail: '作用于已选灵妙签', towerIds: [], kind: 'sign' };
    case 'all': return { label: '全部机关 / 棋手', detail: '全局生效', towerIds: catalog.towers.towers.map((d) => d.id), kind: 'global' };
    default: return { label: '全局', detail: '全局生效', towerIds: [], kind: 'global' };
  }
}
