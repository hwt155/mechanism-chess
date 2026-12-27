import type { Catalog } from '../data/schema';
import type { GameCore } from '../core/game';
import type { SignChoice } from '../core/types';
import {
  QUALITY_LABEL, SIGN_TYPE_LABEL, formatBannedElements, resolveSignTarget,
} from '../core/systems/labels';
import { CLOSE_ICON, signCard, signIcon, towerIcon } from './constants';

/** 用官方地图路径数据绘制选关卡片缩略图。 */
export function miniMapSvg(catalog: Catalog, mapId: string, mirror: boolean): string {
  const map = catalog.maps.maps.find((m) => m.id === mapId);
  if (!map) return '';
  const cell = 10;
  const tx = (c: number) => (mirror ? 19 - c : c) * cell + cell / 2;
  const ty = (r: number) => r * cell + cell / 2;
  const paths = map.paths.map((line) => {
    const pts = line.map(([c, r]) => `${tx(c)},${ty(r)}`).join(' ');
    return `<polyline points="${pts}" fill="none" stroke="#8c5a2b" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
            <polyline points="${pts}" fill="none" stroke="#f5dfb0" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" />`;
  }).join('');
  const pads = map.pads.map(([c, r]) =>
    `<circle cx="${tx(c)}" cy="${ty(r)}" r="2.2" fill="#fff6dc" stroke="#8c5a2b" stroke-width="1" />`).join('');
  const starts = map.paths.map((line) => `<circle cx="${tx(line[0][0])}" cy="${ty(line[0][1])}" r="3.6" fill="#9d6cf0" />`).join('');
  const ends = map.paths.map((line) => {
    const last = line[line.length - 1];
    return `<rect x="${tx(last[0]) - 3.4}" y="${ty(last[1]) - 3.4}" width="6.8" height="6.8" fill="#4a8bf2" stroke="#d2e6ff" stroke-width="0.7" />`;
  }).join('');
  return `<svg class="stage-map" viewBox="0 0 ${20 * cell} ${12 * cell}" preserveAspectRatio="xMidYMid meet">
    <rect width="200" height="120" fill="#c6eb9a" />
    ${paths}${pads}${starts}${ends}
  </svg>`;
}

/** 生成 10 局 + 肉鸽无限模式的选关卡片 HTML。 */
export function stageCardsHtml(game: GameCore): string {
  const stages = game.catalog.maps.stages;
  const enemyName = (id?: string) => game.registry.enemyById.get(id ?? '')?.name ?? '';
  const cards = stages.map((s) => {
    const map = game.catalog.maps.maps.find((m) => m.id === s.map);
    const locked = s.stage > game.unlockedStage && !game.debugUnlocked;
    return `<div class="stage-card ${locked ? 'locked' : ''}" data-stage="${s.stage}">
      <div class="stage-card-head"><b>第${s.stage}局 · ${map?.name ?? s.map}</b><span>${s.mirrorX ? '镜像变体' : '基础棋阵'}</span></div>
      ${miniMapSvg(game.catalog, s.map, !!s.mirrorX)}
      <div class="stage-card-desc">${s.desc}</div>
      <div class="stage-card-meta">
        <span class="stage-chip">${s.rounds} 轮</span>
        <span class="stage-chip">强度 ×${s.hpMul.toFixed(2)}</span>
        <span class="stage-chip ban">禁 ${s.banCount} 元素</span>
        <span class="stage-chip boss">BOSS：${enemyName(s.boss)}${s.extraBoss ? ' / ' + enemyName(s.extraBoss) : ''}</span>
      </div>
      <div class="stage-card-cta"><span>${locked ? `未解锁（通关第 ${s.stage - 1} 局）` : '点击开始棋阵'}</span><span>→</span></div>
    </div>`;
  });
  cards.push(`<div class="stage-card endless" data-endless="1">
    <div class="stage-card-head"><b>肉鸽无限模式</b><span>无尽波次</span></div>
    ${miniMapSvg(game.catalog, 'zhenxianqiao', false)}
    <div class="stage-card-desc">敌人强度随波次持续成长，灵妙签无限叠加，挑战最高波次纪录。</div>
    <div class="stage-card-meta">
      <span class="stage-chip">无禁用元素</span>
      <span class="stage-chip">软上限保护</span>
      <span class="stage-chip boss">最高 ${game.endlessBest} 波</span>
    </div>
    <div class="stage-card-cta"><span>点击开始无尽挑战</span><span>→</span></div>
  </div>`);
  return cards.join('');
}

/** 对局信息弹窗的统计行 HTML。 */
export function infoRowsHtml(game: GameCore): string {
  const g = game;
  const stage = g.registry.stageByNo.get(g.stage);
  const map = g.registry.mapById.get(stage?.map ?? '');
  return `<div class="info-block">
    <div class="row"><span>棋阵</span><span>${g.endless ? '肉鸽无限' : `第${g.stage}局 · ${map?.name}`}</span></div>
    <div class="row"><span>轮次</span><span>${g.endless ? `第 ${g.wave} 波` : `第 ${g.round}/${g.totalRounds} 轮`}</span></div>
    <div class="row"><span>完整值</span><span>${g.coreHp}/${g.maxCoreHp}</span></div>
    <div class="row"><span>奇术点</span><span>${g.points}</span></div>
    <div class="row"><span>敌人强度</span><span>×${(stage?.hpMul ?? 1).toFixed(2)}</span></div>
    <div class="row"><span>禁用元素</span><span>${formatBannedElements(g.bannedElements, false)}</span></div>
    <div class="row"><span>机关 / 上限</span><span>${g.towers.length} / ${g.catalog.progression['endlessMode预留'].softCaps.maxTowers}</span></div>
    <div class="row"><span>击杀 / 损失</span><span>${g.stats.kills} / ${g.stats.coreLoss}</span></div>
    <div class="row"><span>已选灵妙签</span><span>${g.selectedSigns.length} 枚</span></div>
  </div>`;
}

/** 空安置点机关选择盘 HTML（11 机关）。 */
export function buildPopoverHtml(game: GameCore): string {
  return `<div class="pop-head"><span>选择机关</span><button class="icon-close mini" id="pop-close" aria-label="关闭">✕</button></div>
    <div class="build-grid">${game.catalog.towers.towers.map((t) => {
      const locked = t.unlockLv > game.level && !game.debugUnlocked;
      const poor = t.cost > game.points;
      return `<button class="build-card ${locked || poor ? 'disabled' : ''}" data-build="${t.id}" title="${t.name} · ${t.cost}点 · Lv.${t.unlockLv}\n${t.desc}">
        <img class="build-icon" src="${towerIcon(t.id)}" alt="${t.name}" />
        <span class="b-name">${t.name.replace(/^奇术机关·/, '')}</span>
        <span class="b-cost">${t.cost}</span>
        ${locked ? `<span class="b-lock">Lv.${t.unlockLv}</span>` : ''}
      </button>`;
    }).join('')}</div>`;
}

/** 单张候选灵签卡片 HTML（含官方卡面、作用对象与诡签说明）。 */
function choiceCardHtml(c: SignChoice, i: number, game: GameCore): string {
  const target = resolveSignTarget(c.sign, game.catalog);
  return `<div class="choice-card ${c.sign.quality}" data-pick="${i}">
    <img class="card-art" src="${signCard(c.sign.id)}" alt="${c.sign.name}" />
    <div class="c-tags">
      <span class="tag"><img src="${signIcon(c.sign.type)}" alt="" />${SIGN_TYPE_LABEL[c.sign.type]}</span>
      <span class="tag ${c.sign.quality}">${QUALITY_LABEL[c.sign.quality]}</span>
      <span class="tag target">${target.label}</span>
    </div>
    <div class="c-name">${c.sign.name}</div>
    <div class="c-effect">${c.sign.effect}</div>
    <div class="c-target-detail">作用：${target.detail}</div>
    <div class="c-cost">消耗 ${c.cost} 奇术点</div>
    ${c.gui ? `<div class="c-gui">附带 ${c.gui.name}：${c.gui.effect}（费用已减半）</div>` : ''}
  </div>`;
}

/** 抽签弹窗 HTML。 */
export function signModalHtml(game: GameCore): string {
  const choices = game.signChoices;
  const phaseText = game.endless ? `无限模式 · 第 ${game.wave} 波` : `第 ${game.round} / ${game.totalRounds} 轮`;
  return `<div class="modal-box">
    <div class="modal-head"><h2>抽取灵妙签</h2>${CLOSE_ICON}</div>
    <div class="modal-scroll">
      <div class="sub">${phaseText} · 禁用元素：${formatBannedElements(game.bannedElements)} · 免费重抽 ${game.freeRerolls} 次（付费 ${game.rerollCost} 点）</div>
      <div class="choice-grid">${choices.map((c, i) => choiceCardHtml(c, i, game)).join('')}</div>
      <div class="modal-actions">
        <button class="btn" id="modal-reroll">重抽（${game.freeRerolls > 0 ? '免费' : game.rerollCost + ' 点'}）</button>
        <button class="btn" id="modal-skip">跳过选签（${game.autoStartTimer || 3}s 后自动开波）</button>
      </div>
    </div>
  </div>`;
}

/** 结算弹窗 HTML。 */
export function resultModalHtml(game: GameCore): string {
  const win = game.result === 'win';
  const s = game.stats;
  return `<div class="modal-box">
    <div class="modal-head"><h2>${win ? '棋阵告捷' : '阵枢失守'}</h2>${CLOSE_ICON}</div>
    <div class="modal-scroll">
      <div class="sub">${game.endless ? `无限模式坚持到第 ${game.wave} 波` : `第 ${game.stage} 局`} · 弈棋术 Lv.${game.level}（经验 ${game.exp}）</div>
      <div class="info-block">
        <div class="row"><span>击败敌人</span><span>${s.kills}</span></div>
        <div class="row"><span>通过轮次</span><span>${s.roundsCleared}</span></div>
        <div class="row"><span>完整值损失</span><span>${s.coreLoss}</span></div>
        <div class="row"><span>累计奇术点</span><span>${s.pointsEarned}</span></div>
        <div class="row"><span>选签数 / 诡签</span><span>${game.selectedSigns.length} / ${s.guiPicked}</span></div>
      </div>
      <div class="modal-actions">
        <button class="btn primary" id="modal-retry">再来一局</button>
        ${win && !game.endless && game.stage < 10 ? '<button class="btn primary" id="modal-next">下一局</button>' : ''}
        <button class="btn" id="modal-stages">返回选关</button>
      </div>
    </div>
  </div>`;
}

/** 灵妙签图鉴条目 HTML。 */
export function codexItemsHtml(game: GameCore, debugOpen: boolean): string {
  return game.catalog.signs.signs.map((s) => {
    const target = resolveSignTarget(s, game.catalog);
    return `<div class="codex-item ${s.quality}">
      <img class="codex-thumb" src="${signCard(s.id)}" alt="" />
      <div class="codex-body">
        <div class="codex-head"><b>${s.name}</b> <span class="muted">[${QUALITY_LABEL[s.quality]} · ${s.cost}点]</span></div>
        <div class="codex-target">作用：${target.label}</div>
        <div>${s.effect}</div>
        ${debugOpen ? `<button class="btn mini" data-grant="${s.id}">选取</button>` : ''}
      </div>
    </div>`;
  }).join('');
}
