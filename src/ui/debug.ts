import type { GameCore } from '../core/game';
import { resolveSignTarget } from '../core/systems/labels';
import { $, type ScreenKind } from './constants';
import { bindIosSwitch } from './controls';

/** 调试面板对主界面的回调契约。 */
export interface DebugHost {
  readonly screen: ScreenKind;
  refresh(): void;
  setScreen(screen: ScreenKind): void;
  buildStageGrid(): void;
}

/** 可拖动调试面板：解锁、加点、直接选签、刷怪与性能埋点占位。 */
export class DebugPanelController {
  open = false;

  constructor(
    private readonly game: GameCore,
    private readonly host: DebugHost,
  ) {
    this.enableDrag();
  }

  /** 显示或隐藏调试面板，打开时重建控件与性能埋点容器。 */
  setOpen(v: boolean): void {
    this.open = v;
    $('debug-panel').classList.toggle('hidden', !v);
    if (v) this.renderPanel();
  }

  /** 渲染调试控件并绑定对局调试接口。 */
  renderPanel(): void {
    const panel = $('debug-body');
    const signs = this.game.catalog.signs.signs;
    const enemies = this.game.catalog.enemies.enemies;
    panel.innerHTML = `
      <div class="debug-row"><label class="debug-switch"><span>解锁全部机关与关卡</span><input type="checkbox" class="ios-switch" id="dbg-unlock" ${this.game.debugUnlocked ? 'checked' : ''} /></label></div>
      <div class="debug-row">
        <span>弈棋术等级</span>
        <select id="dbg-level">${Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}" ${this.game.level === i + 1 ? 'selected' : ''}>Lv.${i + 1}</option>`).join('')}</select>
        <button class="btn mini" id="dbg-points">+5000 点</button>
        <button class="btn mini" id="dbg-bans">清空禁用</button>
      </div>
      <div class="debug-row">
        <span>直接选签</span>
        <select id="dbg-sign">${signs.map((s) => `<option value="${s.id}">${s.name} · ${resolveSignTarget(s, this.game.catalog).label}</option>`).join('')}</select>
        <button class="btn mini" id="dbg-grant">获得</button>
        <button class="btn mini" id="dbg-reroll">刷新候选签</button>
        <button class="btn mini" id="dbg-xp">+120 灵签经验</button>
      </div>
      <div class="debug-row">
        <span>刷怪</span>
        <select id="dbg-enemy">${enemies.map((e) => `<option value="${e.id}">${e.name}</option>`).join('')}</select>
        <button class="btn mini" id="dbg-spawn">刷 5 只</button>
        <button class="btn mini" id="dbg-clear">清空本轮</button>
      </div>
      <div class="debug-perf">
        <div class="debug-perf-title">性能埋点</div>
        <div id="perf-panel">等待首帧…</div>
      </div>`;
    bindIosSwitch($('dbg-unlock') as HTMLInputElement);
    ($('dbg-unlock') as HTMLInputElement).addEventListener('change', (ev) => {
      this.game.setDebugUnlocked((ev.target as HTMLInputElement).checked);
      if (this.host.screen === 'stages') this.host.buildStageGrid();
      this.host.refresh();
    });
    ($('dbg-level') as HTMLSelectElement).addEventListener('change', (ev) => {
      this.game.debugSetLevel(Number((ev.target as HTMLInputElement).value));
      this.host.refresh();
    });
    $('dbg-points').addEventListener('click', () => { this.game.debugAddPoints(5000); this.host.refresh(); });
    $('dbg-bans').addEventListener('click', () => { this.game.debugClearBans(); this.host.refresh(); });
    $('dbg-grant').addEventListener('click', () => {
      this.game.debugGrantSign(($('dbg-sign') as HTMLSelectElement).value);
      this.host.refresh();
    });
    $('dbg-reroll').addEventListener('click', () => {
      this.game.debugRerollChoices();
      this.host.refresh();
    });
    $('dbg-xp').addEventListener('click', () => {
      this.game.debugAddSignXp(120);
      this.host.refresh();
    });
    $('dbg-spawn').addEventListener('click', () => {
      if (this.host.screen !== 'game') this.host.setScreen('game');
      this.game.debugSpawn(($('dbg-enemy') as HTMLSelectElement).value, 5);
      this.host.refresh();
    });
    $('dbg-clear').addEventListener('click', () => { this.game.debugClearWave(); this.host.refresh(); });
  }

  /** 绑定面板标题栏的指针拖动，常驻监听以避免 DOM 重排导致拖动中断。 */
  private enableDrag(): void {
    const panel = $('debug-panel');
    const handle = $('debug-drag');
    let dragging = false, offX = 0, offY = 0;
    window.addEventListener('pointermove', (ev: PointerEvent) => {
      if (!dragging) return;
      const x = Math.max(0, Math.min(window.innerWidth - panel.offsetWidth, ev.clientX - offX));
      const y = Math.max(0, Math.min(window.innerHeight - panel.offsetHeight, ev.clientY - offY));
      panel.style.left = `${x}px`;
      panel.style.top = `${y}px`;
    });
    window.addEventListener('pointerup', () => { dragging = false; });
    handle.addEventListener('pointerdown', (ev) => {
      if ((ev.target as HTMLElement).closest('#btn-debug-close')) return;
      ev.preventDefault();
      const rect = panel.getBoundingClientRect();
      dragging = true;
      offX = ev.clientX - rect.left;
      offY = ev.clientY - rect.top;
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      panel.style.left = `${rect.left}px`;
      panel.style.top = `${rect.top}px`;
    });
  }
}
