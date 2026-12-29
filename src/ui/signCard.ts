import type { Catalog, SignEntry } from '../data/schema';
import {
  QUALITY_LABEL, displaySignName, resolveSignTarget, type SignTargetInfo,
} from '../core/systems/labels';
import { elementIcon, signIcon, towerIcon } from './constants';

/** 机关类 target → 元素图标 ID；无具体机关时据此选择主图。 */
const TARGET_ELEMENT: Record<string, string> = {
  water: 'hydro', fire: 'pyro', ice: 'cryo', wind: 'anemo', thunder: 'electro',
  hydro: 'hydro', pyro: 'pyro', cryo: 'cryo', electro: 'electro', anemo: 'anemo',
  geo: 'geo', physical: 'physical', reaction: 'physical',
};

export interface SignCardOptions {
  /** choice 为抽签候选、codex 为图鉴条目、picked 为已选签紧凑木牌。 */
  mode: 'choice' | 'codex' | 'picked';
  index?: number;
  cost?: number;
  gui?: SignEntry;
  /** 抽签界面是否使用 miao_13 赠送的免费签。 */
  free?: boolean;
  /** 图鉴调试模式是否显示「选取」按钮。 */
  debugGrant?: boolean;
}

/** 主图来源：优先对应机关透明棋子，其次元素透明图标，最后灵签徽记。 */
export function signMainIcon(sign: SignEntry, target: SignTargetInfo): string {
  const towerId = target.towerIds[0];
  if (towerId) return towerIcon(towerId);
  const element = TARGET_ELEMENT[sign.target];
  return element ? elementIcon(element) : signIcon('ling');
}

/** 签类徽记映射：按用户 2026-12-27 指认的官方对应，诡签=sign-gui（笑脸面具）、勇签=sign-miao、妙签=sign-yong、灵签=sign-ling。 */
const SUB_ICON_BY_TYPE: Record<string, string> = {
  ling: 'ling',
  miao: 'yong',
  yong: 'miao',
  gui: 'gui',
};

/** 透明图标木牌层：机关/元素主图放大居中 + 签类徽记置于右下角圆形木牌底托。 */
function artHtml(sign: SignEntry, mainIcon: string, compact = false): string {
  const subType = SUB_ICON_BY_TYPE[sign.type] ?? sign.type;
  return `<div class="sc-art ${compact ? 'compact' : ''}">
    <img class="sign-emblem" src="${mainIcon}" alt="" />
    <span class="sign-sub-badge" data-sub-icon="${subType}"><img class="sign-sub-icon" src="${signIcon(subType)}" alt="" /></span>
  </div>`;
}

/**
 * 统一灵签木牌卡片模板：选签弹窗、图鉴、已选签列表共用，
 * 仅复用 `sprites/` 下已校验的透明图标，并通过 data-quality 驱动白/蓝/橙品级配色；
 * 不再显示冗余签类/作用对象胶囊标签，名称中的内部「组N」替换为具体机关名。
 */
export function signCardHtml(sign: SignEntry, catalog: Catalog, opts: SignCardOptions): string {
  const target = resolveSignTarget(sign, catalog);
  const mainIcon = signMainIcon(sign, target);
  const displayName = displaySignName(sign, catalog);
  const qualityLabel = QUALITY_LABEL[sign.quality] ?? '平运';
  const attrs = `class="sign-card ${opts.mode === 'choice' ? 'choice-card' : opts.mode === 'codex' ? 'codex-item' : 'picked-sign'}"
    data-quality="${sign.quality}" data-type="${sign.type}"`;

  if (opts.mode === 'picked') {
    return `<div ${attrs} data-tip="${displayName}：${sign.effect}">
      ${artHtml(sign, mainIcon, true)}
      <div class="picked-info"><b>${displayName}</b><span class="picked-quality">${qualityLabel}</span></div>
    </div>`;
  }

  if (opts.mode === 'codex') {
    return `<div ${attrs}>
      ${artHtml(sign, mainIcon, true)}
      <div class="codex-body">
        <div class="codex-head"><b>${displayName}</b> <span class="codex-meta">${qualityLabel} · ${sign.cost}点</span></div>
        <div class="codex-target">作用：${target.detail}</div>
        <div class="codex-effect">${sign.effect}</div>
        ${opts.debugGrant ? `<button class="btn mini" data-grant="${sign.id}">选取</button>` : ''}
      </div>
    </div>`;
  }

  const costText = opts.free ? '赠送免费签 · 0 奇术点' : `消耗 ${opts.cost ?? sign.cost} 奇术点`;
  return `<div ${attrs} data-pick="${opts.index ?? 0}">
    <div class="sc-band">${qualityLabel}</div>
    ${artHtml(sign, mainIcon)}
    <div class="c-name">${displayName}</div>
    <div class="c-detail">
      <div class="c-effect">${sign.effect}</div>
      <div class="c-target-detail">作用：${target.detail}</div>
      <div class="c-cost">${costText}</div>
      ${opts.gui ? `<div class="c-gui">附带 ${displaySignName(opts.gui, catalog)}：${opts.gui.effect}（费用已减半）</div>` : ''}
    </div>
  </div>`;
}
