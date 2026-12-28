import type { GameCore } from '../core/game';
import type { FixedStepLoop } from '../core/loop';
import { rulesForElements } from '../core/variant';
import type { PixiRenderer } from '../render/PixiRenderer';
import {
  CLOSE_ICON, ENABLE_ELEMENTS_KEY, FX_ALPHA_KEY, SHOW_END_HP_KEY, SHOW_HP_KEY,
  $, type ModalKind, type ScreenKind,
} from './constants';
import {
  codexItemsHtml, infoRowsHtml, resultModalHtml, signModalHtml,
} from './templates';
import { bindIosSwitch, bindSnapRange } from './controls';

/** 弹窗控制器对主界面的回调契约。 */
export interface ModalHost {
  readonly debugOpen: boolean;
  readonly screen: ScreenKind;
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
  private codexFromPause = false;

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
    } catch { /* 忽略隐私模式 */ }
    this.renderer.setShowHp(this.showHp);
    this.renderer.setShowEndHp(this.showEndHp);
    this.renderer.setFxAlpha(this.fxAlpha);
  }

  /** 隐藏当前弹窗。 */
  closeModal(): void {
    this.modal = 'none';
    $('modal').classList.add('hidden');
  }

  /** 解除暂停并关闭弹窗。 */
  resumeFromPause(): void {
    this.loop.setPaused(false);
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
        if (this.game.skipSignPhase()) { this.closeModal(); this.host.refresh(); }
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

  /** 设置弹窗：元素玩法、血量显示与战斗特效透明度。 */
  openSettingsModal(): void {
    this.modal = 'settings';
    $('modal').innerHTML = `<div class="modal-box settings-box">
      <div class="modal-head"><h2>设置</h2>${CLOSE_ICON}</div>
      <div class="modal-scroll">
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
        </div>
      </div>
    </div>`;
    $('modal').classList.remove('hidden');
    $('modal-close').addEventListener('click', () => this.openPauseModal(false));
    for (const id of ['enable-elements-toggle', 'show-hp-toggle', 'show-end-hp-toggle']) {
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

  /** 102 枚灵妙签图鉴，调试模式下可直接选取签验证效果。 */
  openCodex(fromPause: boolean): void {
    this.modal = 'codex';
    this.codexFromPause = fromPause;
    const signs = this.game.catalog.signs.signs;
    $('modal').innerHTML = `<div class="modal-box">
      <div class="modal-head">
        <div>
          <h2>灵妙签图鉴（${signs.length} 枚）</h2>
          <div class="sub">勇 ${signs.filter((s) => s.type === 'yong').length} · 妙 ${signs.filter((s) => s.type === 'miao').length} · 诡 ${signs.filter((s) => s.type === 'gui').length} · 灵 ${signs.filter((s) => s.type === 'ling').length}</div>
        </div>
        ${CLOSE_ICON}
      </div>
      <div class="modal-scroll">
        <div class="codex-grid">${codexItemsHtml(this.game, this.host.debugOpen)}</div>
      </div>
    </div>`;
    $('modal').classList.remove('hidden');
    $('modal-close').addEventListener('click', () => {
      if (fromPause) this.openPauseModal(false);
      else this.closeModal();
    });
    $('modal').querySelectorAll<HTMLButtonElement>('[data-grant]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.game.debugGrantSign(btn.dataset.grant!)) {
          this.host.toast(`调试：已获得 ${btn.dataset.grant}`);
          this.host.refresh();
        }
      });
    });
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
