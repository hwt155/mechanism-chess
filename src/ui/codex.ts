import type { Catalog, EnemyEntry, SignEntry, TowerEntry } from '../data/schema';
import { resolveSignTarget } from '../core/systems/labels';
import { elementIcon, towerIcon } from './constants';
import { signCardHtml } from './signCard';

/** 图鉴分类：按用户确认仅收录机关、敌人与灵妙签三类。 */
export type CodexTab = 'tower' | 'enemy' | 'sign';

const CATEGORY_LABEL: Record<TowerEntry['category'], string> = {
  attack: '攻击机关', support: '辅助机关', control: '控制机关', burst: '爆发机关',
};

const ELEMENT_LABEL: Record<string, string> = {
  hydro: '水', pyro: '火', electro: '雷', anemo: '风',
  cryo: '冰', geo: '岩', physical: '物理', none: '无元素',
};

const PROJECTILE_LABEL: Record<TowerEntry['projectile'], string> = {
  instant: '瞬发', projectile: '弹道', fan: '扇形', aura: '光环', trigger: '触发',
};

const ENEMY_TAG_LABEL: Record<string, string> = {
  small: '小型', medium: '中型', large: '大型', basic: '基础', support: '辅助',
  shielded: '护盾', elite: '精英', boss: '首领', miniBoss: '小首领',
  mechanism: '自律机关', fast: '高速', aura: '元素附着', bossCandidate: '首领候选',
};

const BASE_ELEMENTS = ['pyro', 'hydro', 'cryo', 'electro', 'geo', 'physical'] as const;

/** 预计算每座机关可作用的灵妙签列表：含指定机关签与全局生效签。 */
export function codexSignsByTower(catalog: Catalog): Map<string, SignEntry[]> {
  const result = new Map<string, SignEntry[]>();
  for (const tower of catalog.towers.towers) result.set(tower.id, []);
  for (const sign of catalog.signs.signs) {
    for (const towerId of resolveSignTarget(sign, catalog).towerIds) {
      result.get(towerId)?.push(sign);
    }
  }
  return result;
}

/** 追加一行「标签 + 数值」详情。 */
function statRow(label: string, value: string): string {
  return `<div class="codex-stat"><span>${label}</span><b>${value}</b></div>`;
}

/** 机关卡片的数值与机制明细，全部读取目录字段。 */
function towerStatsHtml(t: TowerEntry): string {
  const rows: string[] = [
    statRow('造价', `${t.cost} 奇术点`),
    statRow('解锁', `弈棋术 Lv.${t.unlockLv}`),
    statRow('射程', `${t.range}`),
    statRow('弹道', PROJECTILE_LABEL[t.projectile]),
  ];
  if (t.damageRatio !== undefined) rows.push(statRow('伤害倍率', `×${t.damageRatio}`));
  if (t.interval !== undefined) rows.push(statRow('攻击间隔', `${t.interval}s`));
  if (t.splash !== undefined) rows.push(statRow('溅射半径', `${t.splash}`));
  if (t.knockbackPx !== undefined) {
    rows.push(statRow('击退距离', t.knockbackCap ? `${t.knockbackPx}~${t.knockbackCap}` : `${t.knockbackPx}`));
  }
  if (t.auraSlow !== undefined) rows.push(statRow('减速', `${Math.round(t.auraSlow * 100)}%`));
  if (t.pointsOnKill !== undefined) rows.push(statRow('击杀回点', `+${t.pointsOnKill}`));
  if (t.auraAtkBonus !== undefined) rows.push(statRow('邻座增伤', `+${Math.round(t.auraAtkBonus * 100)}%`));
  if (t.bindDuration !== undefined) rows.push(statRow('禁锢时长', `${t.bindDuration}s`));
  if (t.rotatable) rows.push(statRow('朝向', '可左右旋转 90°'));
  if (t.consumable) rows.push(statRow('特性', '触发后自毁'));
  return rows.join('');
}

/** 机关图鉴卡片：透明棋子图标 + 分类/元素 + 数值 + 角落「查看关联灵签」。 */
export function codexTowerCardsHtml(catalog: Catalog, signsByTower: Map<string, SignEntry[]>): string {
  return catalog.towers.towers.map((t) => {
    const count = signsByTower.get(t.id)?.length ?? 0;
    const elementIconHtml = t.element !== 'none'
      ? `<img class="codex-element-icon" src="${elementIcon(t.element)}" alt="${ELEMENT_LABEL[t.element]}" data-tip="${ELEMENT_LABEL[t.element]}" />`
      : '';
    return `<div class="codex-card codex-tower-card">
      <div class="codex-card-head">
        <div class="codex-art"><img src="${towerIcon(t.id)}" alt="${t.name}" /></div>
        <div class="codex-card-title">
          <b>${t.name}</b>
          <div class="codex-tags">
            <span class="codex-tag">${CATEGORY_LABEL[t.category]}</span>
            <span class="codex-tag">${elementIconHtml}${ELEMENT_LABEL[t.element]}</span>
          </div>
        </div>
      </div>
      <div class="codex-tower-detail">
        <div class="codex-desc">${t.desc}</div>
        <div class="codex-stats">${towerStatsHtml(t)}</div>
      </div>
      <div class="codex-card-foot">
        <button type="button" class="btn mini codex-link" data-codex-tower="${t.id}">查看关联灵签（${count}）</button>
      </div>
    </div>`;
  }).join('');
}

/** 敌人护盾克制说明：固定盾展示克制元素，随机盾注明随机。 */
function enemyWeaknessHtml(catalog: Catalog, shield: string | null | undefined): string {
  if (!shield) return statRow('护盾', '无');
  if (shield === 'random') return statRow('护盾', '随机元素盾');
  const weakness: string[] = (catalog.enemies.shieldWeakness as Record<string, string[] | undefined>)[shield] ?? [];
  const names = weakness.map((w) => ELEMENT_LABEL[w] ?? w).join(' / ');
  return statRow('护盾', `${ELEMENT_LABEL[shield] ?? shield}盾`)
    + statRow('克制元素', names || '无');
}

/** 单张敌人图鉴卡片：当前矢量形象预览 + 数值 + 天赋与克制。 */
export function codexEnemyCardHtml(
  catalog: Catalog, e: EnemyEntry, preview: (defId: string) => string,
): string {
  const talentById = new Map(catalog.enemies.talents.map((t) => [t.id, t]));
  const nameById = new Map(catalog.enemies.enemies.map((x) => [x.id, x.name]));
  const tier = e.bossTier === 'major' ? '大首领' : e.bossTier === 'mini' ? '小首领'
    : e.tags.includes('elite') ? '精英' : '普通';
  const talent = e.talent ? talentById.get(e.talent) : undefined;
  const stages = catalog.maps.stages.filter((s) => s.boss === e.id || s.extraBoss === e.id);
  const rows: string[] = [
    statRow('生命', `${e.hp}`),
    statRow('移速', `${e.speed}`),
    statRow('体型半径', `${e.radius}`),
    enemyWeaknessHtml(catalog, e.shield),
    statRow('击杀奇术点', `+${e.points}`),
    statRow('击杀灵签经验', `+${e.signExp ?? 10}`),
    statRow('漏怪扣完整值', `${1 + (e.leakDamage ?? 0)}`),
  ];
  if (e.healRatio !== undefined) {
    rows.push(statRow('天赋', `治疗光环（每 ${e.healInterval ?? 15}s 释放，持续 ${e.healDuration ?? 5}s，为半径 ${e.healRadius ?? 120}px（3 格）内敌军（含自身）回复总计 ${Math.round(e.healRatio * 100)}% 生命）`));
  } else if (talent) {
    rows.push(statRow('天赋', talent.name));
  }
  if (e.visualOf) rows.push(statRow('形象沿用', nameById.get(e.visualOf) ?? e.visualOf));
  if (stages.length > 0) rows.push(statRow('关卡 BOSS', stages.map((s) => `第${s.stage}局`).join(' / ')));
  return `<div class="codex-card codex-enemy-card">
    <div class="codex-card-head">
      <div class="codex-art codex-art-enemy"><img src="${preview(e.id)}" alt="${e.name}" /></div>
      <div class="codex-card-title">
        <b>${e.name}</b>
        <div class="codex-tags">
          <span class="codex-tag${e.boss ? ' boss' : ''}">${tier}</span>
          ${e.tags.filter((tag) => !['elite', 'miniBoss', 'boss'].includes(tag))
    .map((tag) => `<span class="codex-tag">${ENEMY_TAG_LABEL[tag] ?? tag}</span>`).join('')}
        </div>
      </div>
    </div>
    <div class="codex-stats">${rows.join('')}</div>
  </div>`;
}

/** 敌人图鉴卡片集合。 */
export function codexEnemyCardsHtml(
  catalog: Catalog, preview: (defId: string) => string,
): string {
  return catalog.enemies.enemies.map((e) => codexEnemyCardHtml(catalog, e, preview)).join('');
}

/** 灵妙签图鉴条目（木牌卡片 + 透明图标 + 品级配色），沿用现有签卡渲染。 */
export function codexSignCardsHtml(catalog: Catalog, signs: SignEntry[], debugOpen: boolean): string {
  return signs.map((s) => signCardHtml(s, catalog, { mode: 'codex', debugGrant: debugOpen })).join('');
}

/** 护盾克制参考行，供机关/敌人在元素玩法下的说明。 */
export function codexWeaknessHint(catalog: Catalog): string {
  const parts = BASE_ELEMENTS.map((el) => {
    const weakness = (catalog.enemies.shieldWeakness as Record<string, string[] | undefined>)[el] ?? [];
    const names = weakness.map((w) => ELEMENT_LABEL[w] ?? w).join('、');
    return `${ELEMENT_LABEL[el]}盾 ← ${names || '无'}`;
  });
  return parts.join(' · ');
}
