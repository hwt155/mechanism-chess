import type { AudioManager } from '../audio/AudioManager';
import { AUTO_START_DELAY, AUTO_START_DELAY_MAX, AUTO_START_DELAY_MIN, type GameCore } from '../core/game';
import type { FixedStepLoop } from '../core/loop';
import { displaySignName, resolveSignTarget } from '../core/systems/labels';
import { rulesForElements } from '../core/variant';
import type { PixiRenderer } from '../render/PixiRenderer';
import {
  AUTO_START_DELAY_KEY, BGM_ENABLED_KEY, BGM_VOLUME_KEY, CLOSE_ICON, ENABLE_ELEMENTS_KEY, FX_ALPHA_KEY,
  SFX_ENABLED_KEY, SFX_VOLUME_KEY, SHOW_END_HP_KEY, SHOW_HP_KEY,
  TAB_ICON, $, type ModalKind, type ScreenKind,
} from './constants';
import {
  infoRowsHtml, resultModalHtml, signModalHtml,
} from './templates';
import {
  codexEnemyCardHtml, codexEnemyCardsHtml, codexSignCardsHtml, codexSignsByTower,
  codexTowerCardsHtml, type CodexTab,
} from './codex';
import { signCardHtml, signMainIcon } from './signCard';
import { bindIosSwitch, bindSnapRange } from './controls';

/** 弹窗控制器对主界面的回调契约。 */
export interface ModalHost {
  readonly debugOpen: boolean;
  readonly screen: ScreenKind;
  readonly audio: AudioManager;
  refresh(): void;
  setScreen(screen: ScreenKind): void;
  buildStageGrid(): void;
  setDebugOpen(v: boolean): void;
  toast(text: string): void;
  onRulesChanged(): void;
}

/** 管理暂停、设置、选签、结算与图鉴弹窗及其遮罩语义。 */
export class ModalController {
  modal: ModalKind = 'none';
  showHp = true;
  showEndHp = true;
  /** 战斗特效透明度（0~100，默认 100）。 */
  fxAlpha = 100;
  /** 元素玩法总开关（反应 / 护盾 / 主动战技 / 反应签）。 */
  enableElements: boolean;
  /** 战斗音效开关与音量（0~100，默认开启且 100%）。 */
  sfxEnabled = true;
  sfxVolume = 100;
  /** 背景音乐开关与音量（0~100，默认开启且 100%）。 */
  bgmEnabled = true;
  bgmVolume = 100;
  /** 选签后自动开始下一波的等待秒数（3~30，默认 5）。 */
  autoStartDelay = AUTO_START_DELAY;
  private codexFromPause = false;
  /** 图鉴当前选项卡。 */
  private codexTab: CodexTab = 'tower';
  /** 调试多选弹窗打开前的暂停状态，用于关闭时恢复。 */
  private debugWasPaused = false;
  private debugPickerKind: 'sign' | 'enemy' = 'sign';

  constructor(
    private readonly game: GameCore,
    private readonly renderer: PixiRenderer,
    private readonly loop: FixedStepLoop,
    private readonly host: ModalHost,
  ) {
    this.enableElements = game.rules.enableReactions;
    try {
      this.showHp = localStorage.getItem(SHOW_HP_KEY) !== '0';
      this.showEndHp = localStorage.getItem(SHOW_END_HP_KEY) !== '0';
      const saved = localStorage.getItem(FX_ALPHA_KEY);
      const raw = saved === null || saved === '' ? NaN : Number(saved);
      if (Number.isFinite(raw) && raw >= 0 && raw <= 100) this.fxAlpha = Math.round(raw);
      this.sfxEnabled = localStorage.getItem(SFX_ENABLED_KEY) !== '0';
      this.bgmEnabled = localStorage.getItem(BGM_ENABLED_KEY) !== '0';
      const sfxSaved = localStorage.getItem(SFX_VOLUME_KEY);
      const bgmSaved = localStorage.getItem(BGM_VOLUME_KEY);
      const sfxRaw = sfxSaved === null || sfxSaved === '' ? NaN : Number(sfxSaved);
      const bgmRaw = bgmSaved === null || bgmSaved === '' ? NaN : Number(bgmSaved);
      if (Number.isFinite(sfxRaw) && sfxRaw >= 0 && sfxRaw <= 100) this.sfxVolume = Math.round(sfxRaw);
      if (Number.isFinite(bgmRaw) && bgmRaw >= 0 && bgmRaw <= 100) this.bgmVolume = Math.round(bgmRaw);
      const delaySaved = localStorage.getItem(AUTO_START_DELAY_KEY);
      const delayRaw = delaySaved === null || delaySaved === '' ? NaN : Number(delaySaved);
      if (Number.isFinite(delayRaw)) this.autoStartDelay = Math.min(AUTO_START_DELAY_MAX, Math.max(AUTO_START_DELAY_MIN, Math.round(delayRaw)));
    } catch { /* 忽略隐私模式 */ }
    this.game.setAutoStartDelay(this.autoStartDelay);
    this.renderer.setShowHp(this.showHp);
    this.renderer.setShowEndHp(this.showEndHp);
    this.renderer.setFxAlpha(this.fxAlpha);
    this.host.audio.setSfxEnabled(this.sfxEnabled);
    this.host.audio.setSfxVolume(this.sfxVolume / 100);
    this.host.audio.setBgmEnabled(this.bgmEnabled);
    this.host.audio.setBgmVolume(this.bgmVolume / 100);
  }

  /** 隐藏当前弹窗。 */
  closeModal(): void {
    this.modal = 'none';
    $('modal').classList.add('hidden');
  }

  /** 解除暂停并关闭弹窗。 */
  resumeFromPause(): void {
    this.loop.setPaused(false);
    this.host.audio.setPaused(false);
    this.closeModal();
    this.host.refresh();
  }

  /** 点击弹窗遮罩时按当前弹窗语义关闭或返回上一级。 */
  onModalBackdropClick(): void {
    switch (this.modal) {
      case 'pause':
      case 'pause-info':
        this.resumeFromPause();
        break;
      case 'settings':
      case 'confirm-restart':
        this.openPauseModal(false);
        break;
      case 'codex':
        if (this.codexFromPause) this.openPauseModal(false);
        else this.closeModal();
        break;
      case 'sign':
        // 选签必须显式选签、刷新或点击「跳过选签」，避免误触遮罩直接跳过
        break;
      case 'result':
        this.game.returnToMenu();
        this.closeModal();
        this.host.setScreen('stages');
        this.host.refresh();
        break;
      default:
        break;
    }
  }

  /** 打开暂停菜单或其对局信息子页。 */
  openPauseModal(showInfo: boolean): void {
    this.loop.setPaused(true);
    this.host.audio.setPaused(true);
    this.modal = showInfo ? 'pause-info' : 'pause';
    const body = showInfo ? infoRowsHtml(this.game) : `
      <div class="pause-actions">
        <button class="btn primary" id="pause-resume">▶ 继续</button>
        <button class="btn" id="pause-restart">↻ 重新开始</button>
        <button class="btn" id="pause-info">ⓘ 对局信息</button>
        <button class="btn" id="pause-codex">📖 图鉴</button>
        <button class="btn" id="pause-settings">⚙ 设置</button>
        <button class="btn" id="pause-debug">🛠 调试</button>
        <button class="btn danger" id="pause-exit">⌂ 退出对局</button>
      </div>`;
    $('modal').innerHTML = `<div class="modal-box pause-box">
      <div class="modal-head"><h2>${showInfo ? '对局信息' : '暂停'}</h2>${CLOSE_ICON}</div>
      <div class="modal-scroll">${body}</div>
    </div>`;
    $('modal').classList.remove('hidden');
    $('modal-close').addEventListener('click', () => this.resumeFromPause());
    $('pause-resume')?.addEventListener('click', () => this.resumeFromPause());
    $('pause-info')?.addEventListener('click', () => this.openPauseModal(true));
    $('pause-codex')?.addEventListener('click', () => this.openCodex(true));
    $('pause-settings')?.addEventListener('click', () => this.openSettingsModal());
    $('pause-debug')?.addEventListener('click', () => {
      // 收起暂停遮罩以保持调试面板可拖动、不遮挡对局按钮
      this.resumeFromPause();
      this.host.setDebugOpen(true);
    });
    $('pause-restart')?.addEventListener('click', () => this.openRestartConfirmModal());
    $('pause-exit')?.addEventListener('click', () => {
      this.game.returnToMenu();
      this.resumeFromPause();
      this.host.setScreen('stages');
      this.host.refresh();
    });
  }

  /** 重新开始确认弹窗：取消返回暂停菜单，确认则清空进度重开当前整局。 */
  openRestartConfirmModal(): void {
    this.modal = 'confirm-restart';
    $('modal').innerHTML = `<div class="modal-box confirm-box">
      <div class="modal-head"><h2>重新开始</h2>${CLOSE_ICON}</div>
      <div class="modal-scroll">
        <div class="confirm-text">确定要重新开始这一整局吗？当前已建造的机关、已选灵妙签与波次进度都将清空。</div>
      </div>
      <div class="modal-foot"><div class="modal-actions">
        <button class="btn" id="confirm-cancel">取消</button>
        <button class="btn primary" id="confirm-ok">确认</button>
      </div></div>
    </div>`;
    $('modal').classList.remove('hidden');
    $('modal-close').addEventListener('click', () => this.openPauseModal(false));
    $('confirm-cancel').addEventListener('click', () => this.openPauseModal(false));
    $('confirm-ok').addEventListener('click', () => {
      this.game.startStage(this.game.stage, this.game.endless);
      this.resumeFromPause();
      this.host.refresh();
    });
  }

  /** 切换水平选项卡：同步高亮滑块位置与内容面板方向过渡（direction=0 为初始无动画定位）。 */
  private activateTabs(
    tabAttr: 'data-settings-tab' | 'data-codex-tab',
    paneAttr: 'data-settings-pane' | 'data-codex-pane',
    target: string, direction: number,
  ): void {
    const modal = $('modal');
    const tabs = Array.from(modal.querySelectorAll<HTMLButtonElement>(`[${tabAttr}]`));
    const indicator = modal.querySelector<HTMLElement>('.settings-tab-indicator');
    const activeTab = tabs.find((btn) => btn.getAttribute(tabAttr) === target);
    tabs.forEach((btn) => {
      const active = btn === activeTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    if (indicator && activeTab) {
      indicator.classList.toggle('no-transition', direction === 0);
      indicator.style.width = `${activeTab.offsetWidth}px`;
      indicator.style.transform = `translateX(${activeTab.offsetLeft}px)`;
      if (direction === 0) {
        void indicator.offsetWidth;
        indicator.classList.remove('no-transition');
      }
    }
    modal.querySelectorAll<HTMLElement>(`[${paneAttr}]`).forEach((pane) => {
      const show = pane.getAttribute(paneAttr) === target;
      pane.classList.toggle('hidden', !show);
      pane.classList.remove('slide-from-left', 'slide-from-right');
      if (show && direction !== 0) {
        void pane.offsetWidth;
        pane.classList.add(direction > 0 ? 'slide-from-right' : 'slide-from-left');
      }
    });
  }

  /** 设置弹窗：通用（元素玩法、血量显示、特效透明度）与音效（战斗音效、背景音乐）双选项卡。 */
  openSettingsModal(): void {
    this.modal = 'settings';
    $('modal').innerHTML = `<div class="modal-box settings-box">
      <div class="modal-head"><h2>设置</h2>${CLOSE_ICON}</div>
      <div class="settings-tabs" role="tablist">
        <span class="settings-tab-indicator" aria-hidden="true"></span>
        <button type="button" class="settings-tab active" data-settings-tab="general" role="tab" aria-selected="true" aria-controls="settings-pane-general">通用</button>
        <button type="button" class="settings-tab" data-settings-tab="audio" role="tab" aria-selected="false" aria-controls="settings-pane-audio">音效</button>
      </div>
      <div class="modal-scroll">
        <div class="settings-pane" id="settings-pane-general" data-settings-pane="general" role="tabpanel">
          <div class="settings-pane-title">通用</div>
          <div class="settings-list">
            <label class="setting-row"><span>启用元素玩法<small id="elements-hint">${this.elementsHint()}</small></span><input type="checkbox" class="ios-switch" id="enable-elements-toggle" ${this.enableElements ? 'checked' : ''} /></label>
            <label class="setting-row"><span>显示敌人血量与护盾数值</span><input type="checkbox" class="ios-switch" id="show-hp-toggle" ${this.showHp ? 'checked' : ''} /></label>
            <label class="setting-row"><span>显示地图终点完整值</span><input type="checkbox" class="ios-switch" id="show-end-hp-toggle" ${this.showEndHp ? 'checked' : ''} /></label>
            <div class="setting-row slider-row">
              <span>战斗特效透明度</span>
              <div class="setting-slider">
                <input type="range" id="fx-alpha-range" min="0" max="100" step="1" value="${this.fxAlpha}" />
                <output id="fx-alpha-value">${this.fxAlpha}%</output>
              </div>
            </div>
            <div class="setting-row slider-row">
              <span>自动开始下一波时间<small>选签后自动开波，范围 ${AUTO_START_DELAY_MIN}~${AUTO_START_DELAY_MAX} 秒</small></span>
              <div class="setting-slider">
                <input type="range" id="auto-start-range" min="${AUTO_START_DELAY_MIN}" max="${AUTO_START_DELAY_MAX}" step="1" value="${this.autoStartDelay}" />
                <output id="auto-start-value">${this.autoStartDelay}s</output>
              </div>
            </div>
          </div>
        </div>
        <div class="settings-pane hidden" id="settings-pane-audio" data-settings-pane="audio" role="tabpanel">
          <div class="settings-pane-title">音效</div>
          <div class="settings-list">
            <label class="setting-row"><span>战斗音效</span><input type="checkbox" class="ios-switch" id="sfx-enabled-toggle" ${this.sfxEnabled ? 'checked' : ''} /></label>
            <div class="setting-row slider-row">
              <span>战斗音效音量</span>
              <div class="setting-slider">
                <input type="range" id="sfx-volume-range" min="0" max="100" step="1" value="${this.sfxVolume}" />
                <output id="sfx-volume-value">${this.sfxVolume}%</output>
              </div>
            </div>
            <label class="setting-row"><span>背景音乐</span><input type="checkbox" class="ios-switch" id="bgm-enabled-toggle" ${this.bgmEnabled ? 'checked' : ''} /></label>
            <div class="setting-row slider-row">
              <span>背景音乐音量</span>
              <div class="setting-slider">
                <input type="range" id="bgm-volume-range" min="0" max="100" step="1" value="${this.bgmVolume}" />
                <output id="bgm-volume-value">${this.bgmVolume}%</output>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>`;
    $('modal').classList.remove('hidden');
    this.activateSettingsTab('general', 0);
    $('modal-close').addEventListener('click', () => this.openPauseModal(false));
    const tabs = Array.from($('modal').querySelectorAll<HTMLButtonElement>('[data-settings-tab]'));
    tabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.settingsTab;
        if (!target || btn.classList.contains('active')) return;
        const from = tabs.findIndex((b) => b.classList.contains('active'));
        const to = tabs.indexOf(btn);
        this.activateSettingsTab(target, to > from ? 1 : -1);
        this.host.audio.play('ui.tab');
      });
    });
    for (const id of [
      'enable-elements-toggle', 'show-hp-toggle', 'show-end-hp-toggle',
      'sfx-enabled-toggle', 'bgm-enabled-toggle',
    ]) {
      bindIosSwitch($(id) as HTMLInputElement);
    }
    $('enable-elements-toggle').addEventListener('change', (ev) => {
      this.enableElements = (ev.target as HTMLInputElement).checked;
      this.game.setRules(rulesForElements(this.enableElements));
      $('elements-hint').textContent = this.elementsHint();
      try { localStorage.setItem(ENABLE_ELEMENTS_KEY, this.enableElements ? '1' : '0'); } catch { /* 忽略 */ }
      this.host.onRulesChanged();
    });
    $('show-hp-toggle').addEventListener('change', (ev) => {
      this.showHp = (ev.target as HTMLInputElement).checked;
      this.renderer.setShowHp(this.showHp);
      try { localStorage.setItem(SHOW_HP_KEY, this.showHp ? '1' : '0'); } catch { /* 忽略 */ }
    });
    $('show-end-hp-toggle').addEventListener('change', (ev) => {
      this.showEndHp = (ev.target as HTMLInputElement).checked;
      this.renderer.setShowEndHp(this.showEndHp);
      try { localStorage.setItem(SHOW_END_HP_KEY, this.showEndHp ? '1' : '0'); } catch { /* 忽略 */ }
    });
    bindSnapRange($('fx-alpha-range') as HTMLInputElement, (v) => {
      if (v === this.fxAlpha) return;
      this.fxAlpha = v;
      $('fx-alpha-value').textContent = `${v}%`;
      this.renderer.setFxAlpha(v);
      try { localStorage.setItem(FX_ALPHA_KEY, String(v)); } catch { /* 忽略 */ }
    });
    bindSnapRange($('auto-start-range') as HTMLInputElement, (v) => {
      const clamped = Math.min(AUTO_START_DELAY_MAX, Math.max(AUTO_START_DELAY_MIN, v));
      if (clamped === this.autoStartDelay) return;
      this.autoStartDelay = clamped;
      $('auto-start-value').textContent = `${clamped}s`;
      this.game.setAutoStartDelay(clamped);
      try { localStorage.setItem(AUTO_START_DELAY_KEY, String(clamped)); } catch { /* 忽略 */ }
    });
    $('sfx-enabled-toggle').addEventListener('change', (ev) => {
      this.sfxEnabled = (ev.target as HTMLInputElement).checked;
      if (this.sfxEnabled) {
        this.host.audio.setSfxEnabled(true);
        this.host.audio.play('ui.toggleOn');
      } else {
        this.host.audio.play('ui.toggleOff');
        this.host.audio.setSfxEnabled(false);
      }
      try { localStorage.setItem(SFX_ENABLED_KEY, this.sfxEnabled ? '1' : '0'); } catch { /* 忽略 */ }
    });
    $('bgm-enabled-toggle').addEventListener('change', (ev) => {
      this.bgmEnabled = (ev.target as HTMLInputElement).checked;
      this.host.audio.setBgmEnabled(this.bgmEnabled);
      try { localStorage.setItem(BGM_ENABLED_KEY, this.bgmEnabled ? '1' : '0'); } catch { /* 忽略 */ }
    });
    bindSnapRange($('sfx-volume-range') as HTMLInputElement, (v) => {
      if (v === this.sfxVolume) return;
      this.sfxVolume = v;
      $('sfx-volume-value').textContent = `${v}%`;
      this.host.audio.setSfxVolume(v / 100);
      try { localStorage.setItem(SFX_VOLUME_KEY, String(v)); } catch { /* 忽略 */ }
    });
    bindSnapRange($('bgm-volume-range') as HTMLInputElement, (v) => {
      if (v === this.bgmVolume) return;
      this.bgmVolume = v;
      $('bgm-volume-value').textContent = `${v}%`;
      this.host.audio.setBgmVolume(v / 100);
      try { localStorage.setItem(BGM_VOLUME_KEY, String(v)); } catch { /* 忽略 */ }
    });
  }

  /** 抽签弹窗：候选签卡面、重抽、跳过与倒计时提示。 */
  openSignModal(): void {
    this.modal = 'sign';
    $('modal').innerHTML = signModalHtml(this.game);
    $('modal').classList.remove('hidden');
    $('modal-close').addEventListener('click', () => {
      if (this.game.skipSignPhase()) { this.closeModal(); this.host.refresh(); }
    });
    $('modal').querySelectorAll<HTMLElement>('[data-pick]').forEach((el) => {
      el.addEventListener('click', () => {
        const i = Number(el.dataset.pick);
        if (!this.game.pickSign(i)) this.host.toast('奇术点不足');
        else { this.closeModal(); this.host.refresh(); }
      });
    });
    $('modal-reroll').addEventListener('click', () => {
      if (!this.game.rerollSigns()) this.host.toast('奇术点不足，无法刷新');
      else this.openSignModal();
    });
    $('modal-skip').addEventListener('click', () => {
      if (this.game.skipSignPhase()) { this.closeModal(); this.host.refresh(); }
    });
  }

  /** 结算弹窗：战绩统计、重试、下一局与返回选关。 */
  openResultModal(): void {
    this.modal = 'result';
    $('modal').innerHTML = resultModalHtml(this.game);
    $('modal').classList.remove('hidden');
    $('modal-close').addEventListener('click', () => {
      this.game.returnToMenu();
      this.closeModal();
      this.host.setScreen('stages');
      this.host.refresh();
    });
    $('modal-retry').addEventListener('click', () => {
      this.game.startStage(this.game.stage, this.game.endless);
      this.closeModal();
    });
    $('modal-next')?.addEventListener('click', () => {
      this.game.startStage(Math.min(10, this.game.stage + 1), false);
      this.closeModal();
    });
    $('modal-stages').addEventListener('click', () => {
      this.game.returnToMenu();
      this.closeModal();
      this.host.setScreen('stages');
      this.host.refresh();
    });
  }

  /** 图鉴弹窗：机关 / 敌人 / 灵妙签三选项卡，机关角落可直达关联灵签列表。 */
  openCodex(fromPause: boolean, tab: CodexTab = 'tower', linkTowerId: string | null = null): void {
    this.modal = 'codex';
    this.codexFromPause = fromPause;
    this.codexTab = tab;
    const catalog = this.game.catalog;
    const signsByTower = codexSignsByTower(catalog);
    const linkedTower = linkTowerId ? catalog.towers.towers.find((t) => t.id === linkTowerId) : undefined;
    const linkedSigns = linkedTower ? (signsByTower.get(linkedTower.id) ?? []) : catalog.signs.signs;
    const tabs: Array<{ id: CodexTab; label: string }> = [
      { id: 'tower', label: `${TAB_ICON.tower}机关` },
      { id: 'enemy', label: `${TAB_ICON.enemy}敌人` },
      { id: 'sign', label: `${TAB_ICON.sign}灵妙签` },
    ];
    const tabOrder = tabs.map((t) => t.id);
    $('modal').innerHTML = `<div class="modal-box codex-box">
      <div class="modal-head">
        <div>
          <h2>机关棋谭图鉴</h2>
          <div class="sub">机关 ${catalog.towers.towers.length} · 敌人 ${catalog.enemies.enemies.length} · 灵妙签 ${catalog.signs.signs.length}</div>
        </div>
        ${CLOSE_ICON}
      </div>
      <div class="settings-tabs" role="tablist">
        <span class="settings-tab-indicator" aria-hidden="true"></span>
        ${tabs.map((t) => `<button type="button" class="settings-tab" data-codex-tab="${t.id}" role="tab" aria-selected="false" aria-controls="codex-pane-${t.id}">${t.label}</button>`).join('')}
      </div>
      <div class="modal-scroll codex-scroll">
        <div class="settings-pane" data-codex-pane="tower" id="codex-pane-tower" role="tabpanel">
          <div class="codex-grid codex-grid-tower">${codexTowerCardsHtml(catalog, signsByTower)}</div>
        </div>
        <div class="settings-pane hidden" data-codex-pane="enemy" id="codex-pane-enemy" role="tabpanel">
          <div class="codex-grid">${codexEnemyCardsHtml(catalog, (id) => this.renderer.enemyPreviewDataUrl(id))}</div>
        </div>
        <div class="settings-pane hidden" data-codex-pane="sign" id="codex-pane-sign" role="tabpanel">
          ${linkedTower ? `<div class="codex-filter-bar"><span>「${linkedTower.name}」关联灵妙签（${linkedSigns.length} 枚）</span><button type="button" class="btn mini" id="codex-clear-filter">返回全部灵妙签</button></div>` : ''}
          <div class="codex-grid codex-grid-sign">${codexSignCardsHtml(catalog, linkedSigns, this.host.debugOpen)}</div>
        </div>
      </div>
    </div>`;
    $('modal').classList.remove('hidden');
    this.activateTabs('data-codex-tab', 'data-codex-pane', tab, 0);
    $('modal-close').addEventListener('click', () => {
      if (fromPause) this.openPauseModal();
      else this.closeModal();
    });
    const buttons = Array.from($('modal').querySelectorAll<HTMLButtonElement>('[data-codex-tab]'));
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.codexTab as CodexTab;
        if (!target || btn.classList.contains('active')) return;
        const from = tabOrder.indexOf(this.codexTab);
        const to = tabOrder.indexOf(target);
        this.codexTab = target;
        this.activateTabs('data-codex-tab', 'data-codex-pane', target, to > from ? 1 : -1);
        this.host.audio.play('ui.tab');
      });
    });
    $('modal').querySelectorAll<HTMLButtonElement>('[data-codex-tower]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.openCodex(fromPause, 'sign', btn.dataset.codexTower ?? null);
        this.host.audio.play('ui.tab');
      });
    });
    $('codex-clear-filter')?.addEventListener('click', () => {
      this.openCodex(fromPause, 'sign', null);
      this.host.audio.play('ui.tab');
    });
    this.bindCodexGrantButtons();
  }

  /** 绑定图鉴灵签木牌的调试「选取」按钮。 */
  private bindCodexGrantButtons(): void {
    $('modal').querySelectorAll<HTMLButtonElement>('[data-grant]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.game.debugGrantSign(btn.dataset.grant!)) {
          this.host.toast(`调试：已获得 ${btn.dataset.grant}`);
          this.host.refresh();
        }
      });
    });
  }

  /** 调试多选弹窗：复用图鉴卡片样式，打开即暂停逻辑，支持多选与确定后批量生效。 */
  openDebugPicker(kind: 'sign' | 'enemy'): void {
    this.debugPickerKind = kind;
    this.debugWasPaused = this.loop.isPaused();
    this.loop.setPaused(true);
    this.host.audio.setPaused(true);
    this.modal = kind === 'sign' ? 'debug-sign' : 'debug-enemy';
    const catalog = this.game.catalog;
    const isSign = kind === 'sign';
    const cards = isSign
      ? catalog.signs.signs.map((s) => `<label class="dbg-pick-card" data-pick-sign="${s.id}">
          <input type="checkbox" class="dbg-pick-check" value="${s.id}" />
          ${signCardHtml(s, catalog, { mode: 'codex' })}
        </label>`).join('')
      : catalog.enemies.enemies.map((e) => `<label class="dbg-pick-card" data-pick-enemy="${e.id}">
          <input type="checkbox" class="dbg-pick-check" value="${e.id}" />
          ${codexEnemyCardHtml(catalog, e, (id) => this.renderer.enemyPreviewDataUrl(id))}
        </label>`).join('');
    const itemById = new Map<string, { name: string; icon: string; html: string }>();
    const preview = (id: string) => this.renderer.enemyPreviewDataUrl(id);
    if (isSign) {
      for (const s of catalog.signs.signs) {
        itemById.set(s.id, {
          name: displaySignName(s, catalog),
          icon: signMainIcon(s, resolveSignTarget(s, catalog)),
          html: signCardHtml(s, catalog, { mode: 'codex' }),
        });
      }
    } else {
      for (const e of catalog.enemies.enemies) {
        itemById.set(e.id, {
          name: e.name,
          icon: preview(e.id),
          html: codexEnemyCardHtml(catalog, e, preview),
        });
      }
    }
    const countRow = isSign ? '' : `<div class="dbg-pick-count">
      <span>刷怪个数</span>
      <div class="dbg-count-box">
        <button type="button" class="dbg-step" id="dbg-count-minus" aria-label="减少个数">−</button>
        <input type="number" id="dbg-spawn-count" min="1" max="50" value="1" />
        <button type="button" class="dbg-step" id="dbg-count-plus" aria-label="增加个数">+</button>
      </div>
    </div>`;
    $('modal').innerHTML = `<div class="modal-box codex-box debug-picker-box">
      <div class="modal-head">
        <div><h2>${isSign ? '调试选签' : '调试刷怪'}</h2>
          <div class="sub">可多选 · ${isSign ? '确定后直接获得所选灵妙签' : '确定后按所选种类与个数刷怪'}</div></div>
        ${CLOSE_ICON}
      </div>
      <div class="modal-scroll codex-scroll"><div class="codex-grid${isSign ? ' codex-grid-sign' : ''}">${cards}</div></div>
      <div class="modal-foot dbg-pick-foot">
        <div class="dbg-pick-selected hidden" id="dbg-pick-selected">
          <div class="dbg-pick-selected-head">已选择 <b id="dbg-pick-selected-count">0</b></div>
          <div class="dbg-pick-chips" id="dbg-pick-chips"></div>
        </div>
        <div class="dbg-pick-bottom">
          ${countRow}
          <button class="btn primary" id="dbg-picker-ok" disabled>确定</button>
        </div>
      </div>
      <div class="dbg-pick-preview hidden" id="dbg-pick-preview"></div>
    </div>`;
    $('modal').classList.remove('hidden');
    const previewEl = $('dbg-pick-preview');
    const hidePreview = () => previewEl.classList.add('hidden');
    const showPreview = (chip: HTMLElement) => {
      const item = chip.dataset.removeId ? itemById.get(chip.dataset.removeId) : undefined;
      if (!item) { hidePreview(); return; }
      previewEl.innerHTML = item.html;
      previewEl.classList.remove('hidden');
      const r = chip.getBoundingClientRect();
      const w = previewEl.offsetWidth;
      const h = previewEl.offsetHeight;
      const left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
      const top = r.top - h - 10 >= 12 ? r.top - h - 10 : Math.max(12, Math.min(r.bottom + 10, window.innerHeight - h - 12));
      previewEl.style.left = `${left}px`;
      previewEl.style.top = `${top}px`;
    };
    const renderSelected = () => {
      hidePreview();
      const checked = Array.from($('modal').querySelectorAll<HTMLInputElement>('.dbg-pick-check:checked'))
        .map((input) => input.value);
      $('dbg-pick-selected').classList.toggle('hidden', checked.length === 0);
      $('dbg-picker-ok').toggleAttribute('disabled', checked.length === 0);
      $('dbg-pick-selected-count').textContent = String(checked.length);
      $('dbg-pick-chips').innerHTML = checked.map((id) => {
        const item = itemById.get(id);
        return item ? `<button type="button" class="dbg-pick-chip" data-remove-id="${id}"><img src="${item.icon}" alt="" /><span>${item.name}</span><b aria-label="取消选择"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg></b></button>` : '';
      }).join('');
    };
    renderSelected();
    $('modal-close').addEventListener('click', () => this.closeDebugPicker());
    $('dbg-picker-ok').addEventListener('click', () => this.confirmDebugPicker());
    $('dbg-pick-chips').addEventListener('pointerover', (ev) => {
      const chip = (ev.target as HTMLElement).closest<HTMLElement>('.dbg-pick-chip');
      if (chip) showPreview(chip);
    });
    $('dbg-pick-chips').addEventListener('pointerout', (ev) => {
      const chip = (ev.target as HTMLElement).closest<HTMLElement>('.dbg-pick-chip');
      if (chip && !chip.contains(ev.relatedTarget as Node)) hidePreview();
    });
    $('modal').querySelector('.codex-scroll')?.addEventListener('scroll', hidePreview, true);
    $('dbg-pick-chips').addEventListener('click', (ev) => {
      const chip = (ev.target as HTMLElement).closest<HTMLElement>('.dbg-pick-chip');
      if (!chip) return;
      const id = chip.dataset.removeId;
      const card = document.querySelector<HTMLElement>(`[data-pick-${isSign ? 'sign' : 'enemy'}="${id}"]`);
      const check = card?.querySelector<HTMLInputElement>('.dbg-pick-check');
      if (check) check.checked = false;
      card?.classList.remove('selected');
      renderSelected();
    });
    const pickAttr = isSign ? 'data-pick-sign' : 'data-pick-enemy';
    $('modal').querySelectorAll<HTMLElement>(`.dbg-pick-card[${pickAttr}]`).forEach((card) => {
      card.addEventListener('click', (ev) => {
        ev.preventDefault();
        const check = card.querySelector('input') as HTMLInputElement;
        check.checked = !check.checked;
        card.classList.toggle('selected', check.checked);
        renderSelected();
      });
    });
    const countInput = $('dbg-spawn-count') as HTMLInputElement | null;
    if (countInput) {
      const clampCount = () => {
        const raw = Number(countInput.value);
        countInput.value = String(Number.isFinite(raw) ? Math.max(1, Math.min(50, Math.round(raw))) : 1);
      };
      $('dbg-count-minus').addEventListener('click', () => {
        countInput.value = String(Math.max(1, (Number(countInput.value) || 1) - 1));
      });
      $('dbg-count-plus').addEventListener('click', () => {
        countInput.value = String(Math.min(50, (Number(countInput.value) || 0) + 1));
      });
      countInput.addEventListener('change', clampCount);
      countInput.addEventListener('blur', clampCount);
    }
  }

  /** 关闭调试多选弹窗并恢复打开前的暂停状态。 */
  closeDebugPicker(): void {
    this.closeModal();
    if (!this.debugWasPaused) {
      this.loop.setPaused(false);
      this.host.audio.setPaused(false);
    }
    this.host.refresh();
  }

  /** 批量应用调试多选结果：发签或按指定个数刷怪。 */
  private confirmDebugPicker(): void {
    const selected = Array.from($('modal').querySelectorAll<HTMLInputElement>('.dbg-pick-check:checked'))
      .map((input) => input.value);
    if (!selected.length) return;
    if (this.debugPickerKind === 'sign') {
      for (const id of selected) this.game.debugGrantSign(id);
      if (selected.length) this.host.toast(`调试：已获得 ${selected.length} 枚灵妙签`);
    } else {
      const raw = Number(($('dbg-spawn-count') as HTMLInputElement).value);
      const count = Number.isFinite(raw) ? Math.max(1, Math.min(50, Math.round(raw))) : 1;
      if (this.host.screen !== 'game') this.host.setScreen('game');
      for (const id of selected) this.game.debugSpawn(id, count);
      if (selected.length) this.host.toast(`调试：已刷出 ${selected.length * count} 只敌人`);
    }
    this.closeDebugPicker();
  }

  /** 元素玩法开关的辅助说明。 */
  private elementsHint(): string {
    return this.enableElements
      ? '元素反应、护盾、主动战技与反应签均已启用'
      : '关闭后按纯伤害结算，无反应、护盾与主动战技';
  }

  /** 刷新暂停信息子页的统计行。 */
  updatePauseInfo(): void {
    if (this.modal === 'pause-info') $('modal').querySelector('.info-block')!.innerHTML = infoRowsHtml(this.game);
  }

}
