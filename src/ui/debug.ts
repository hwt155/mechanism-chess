import type { GameCore } from '../core/game';
import { $, type ScreenKind } from './constants';
import { bindIosSwitch } from './controls';

/** 调试面板对主界面的回调契约。 */
export interface DebugHost {
  readonly screen: ScreenKind;
  refresh(): void;
  setScreen(screen: ScreenKind): void;
  buildStageGrid(): void;
  openDebugPicker(kind: 'sign' | 'enemy'): void;
}

type SnapEdge = 'left' | 'right' | 'top' | 'bottom';

const EDGE_MARGIN = 10;
const DIM_DELAY_MS = 3000;

/** 可拖动调试面板：边界约束、折叠边缘吸附、解锁/加点/直接选签/刷怪与性能埋点占位。 */
export class DebugPanelController {
  open = false;
  collapsed = false;
  private openedOnce = false;
  private snapEdge: SnapEdge = 'right';
  private snapAlong = 0;
  private dimTimer: number | null = null;

  constructor(
    private readonly game: GameCore,
    private readonly host: DebugHost,
  ) {
    this.enableDrag();
    this.enableCollapse();
  }

  /** 显示或隐藏调试面板，打开时重建控件与性能埋点容器。 */
  setOpen(v: boolean): void {
    this.open = v;
    if (!v) {
      this.collapsed = false;
      this.clearDimTimer();
      $('debug-panel').classList.add('hidden');
      $('debug-collapsed').classList.add('hidden');
      return;
    }
    this.collapsed = false;
    this.clearDimTimer();
    $('debug-collapsed').classList.add('hidden');
    const panel = $('debug-panel');
    panel.classList.remove('hidden');
    // 先渲染内容再取尺寸居中，否则空面板高度会导致垂直偏移
    this.renderPanel();
    if (!this.openedOnce) {
      this.openedOnce = true;
      this.centerPanel();
    }
    this.clampPanel();
  }

  /** 渲染调试控件并绑定对局调试接口。 */
  renderPanel(): void {
    const panel = $('debug-body');
    panel.innerHTML = `
      <div class="debug-row"><label class="debug-switch"><span>解锁全部机关与关卡</span><input type="checkbox" class="ios-switch" id="dbg-unlock" ${this.game.debugUnlocked ? 'checked' : ''} /></label></div>
      <div class="debug-row">
        <span>弈棋术等级</span>
        <select id="dbg-level">${Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}" ${this.game.level === i + 1 ? 'selected' : ''}>Lv.${i + 1}</option>`).join('')}</select>
        <button class="btn mini" id="dbg-bans">清空禁用</button>
      </div>
      <div class="debug-row">
        <span>货币</span>
        <button class="btn mini" id="dbg-points-500">+500</button>
        <button class="btn mini" id="dbg-points-5000">+5000</button>
        <button class="btn mini" id="dbg-points-10000">+10000</button>
      </div>
      <div class="debug-row">
        <button class="btn mini" id="dbg-sign-picker">选签</button>
        <button class="btn mini" id="dbg-enemy-picker">刷怪</button>
        <button class="btn mini" id="dbg-clear">清空本轮</button>
      </div>
      <div class="debug-row">
        <button class="btn mini" id="dbg-reroll">刷新候选签</button>
        <button class="btn mini" id="dbg-xp">+120 灵签经验</button>
      </div>
      <div class="debug-perf">
        <div class="debug-perf-title">性能埋点</div>
        <div id="perf-panel">
          <div class="row"><span>后端 / 画质</span><span class="ok">--</span></div>
          <div class="row"><span>FPS</span><span class="ok">--</span></div>
          <div class="row"><span>逻辑 / 渲染</span><span>-- / -- ms</span></div>
          <div class="row"><span>重建 / 提交</span><span>-- / -- ms</span></div>
          <div class="row"><span>敌 / 弹 / 塔</span><span>-- / -- / --</span></div>
          <div class="row"><span>浮字 / 纹理</span><span>-- / --</span></div>
          <div class="row"><span>JS 堆</span><span>-- MB</span></div>
        </div>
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
    for (const amount of [500, 5000, 10000]) {
      $(`dbg-points-${amount}`).addEventListener('click', () => {
        this.game.debugAddPoints(amount);
        this.host.refresh();
      });
    }
    $('dbg-bans').addEventListener('click', () => { this.game.debugClearBans(); this.host.refresh(); });
    $('dbg-sign-picker').addEventListener('click', () => this.host.openDebugPicker('sign'));
    $('dbg-enemy-picker').addEventListener('click', () => this.host.openDebugPicker('enemy'));
    $('dbg-reroll').addEventListener('click', () => {
      this.game.debugRerollChoices();
      this.host.refresh();
    });
    $('dbg-xp').addEventListener('click', () => {
      this.game.debugAddSignXp(120);
      this.host.refresh();
    });
    $('dbg-clear').addEventListener('click', () => { this.game.debugClearWave(); this.host.refresh(); });
  }

  /** 折叠：收起面板，按当前位置吸附到最近屏幕边缘，3 秒后降低按钮透明度。 */
  private collapse(): void {
    const panel = $('debug-panel');
    const rect = panel.getBoundingClientRect();
    this.collapsed = true;
    const btn = $('debug-collapsed');
    const w = btn.offsetWidth || 42;
    const h = btn.offsetHeight || 42;
    this.snapEdge = this.nearestEdge(rect.left, rect.top, rect.width, rect.height);
    this.snapAlong = this.snapEdge === 'left' || this.snapEdge === 'right'
      ? rect.top + rect.height / 2 - h / 2
      : rect.left + rect.width / 2 - w / 2;
    panel.classList.add('hidden');
    btn.classList.remove('hidden', 'dim');
    this.placeCollapsed(true);
    this.startDimTimer();
  }

  /** 展开：从吸附位置恢复面板，并保证整个面板处于视口内。 */
  private expand(): void {
    const btn = $('debug-collapsed');
    const rect = btn.getBoundingClientRect();
    this.clearDimTimer();
    this.collapsed = false;
    btn.classList.add('hidden');
    btn.classList.remove('dim', 'dragging');
    const panel = $('debug-panel');
    panel.classList.remove('hidden');
    // 以折叠按钮为锚点，按吸附边把展开面板完整放进屏幕
    const x = this.snapEdge === 'right' ? rect.left - panel.offsetWidth + btn.offsetWidth
      : this.snapEdge === 'left' ? rect.left
        : rect.left + btn.offsetWidth / 2 - panel.offsetWidth / 2;
    const y = this.snapEdge === 'bottom' ? rect.top - panel.offsetHeight + btn.offsetHeight
      : this.snapEdge === 'top' ? rect.top
        : rect.top + btn.offsetHeight / 2 - panel.offsetHeight / 2;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.style.left = `${x}px`;
    panel.style.top = `${y}px`;
    this.clampPanel();
    this.renderPanel();
  }

  private clearDimTimer(): void {
    if (this.dimTimer !== null) { window.clearTimeout(this.dimTimer); this.dimTimer = null; }
  }

  private startDimTimer(): void {
    this.clearDimTimer();
    $('debug-collapsed').classList.remove('dim');
    this.dimTimer = window.setTimeout(() => {
      this.dimTimer = null;
      if (this.collapsed) $('debug-collapsed').classList.add('dim');
    }, DIM_DELAY_MS);
  }

  private clamp(v: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, v));
  }

  private nearestEdge(x: number, y: number, w: number, h: number): SnapEdge {
    const edges: Array<[SnapEdge, number]> = [
      ['left', x], ['right', window.innerWidth - x - w],
      ['top', y], ['bottom', window.innerHeight - y - h],
    ];
    return edges.reduce((best, cur) => cur[1] < best[1] ? cur : best)[0];
  }

  /** 首次打开时把面板放在屏幕正中，随后由 clampPanel 保证完整可见。 */
  private centerPanel(): void {
    const panel = $('debug-panel');
    const left = Math.max(0, Math.round((window.innerWidth - panel.offsetWidth) / 2));
    const top = Math.max(0, Math.round((window.innerHeight - panel.offsetHeight) / 2));
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }

  /** 夹紧展开面板，保证标题栏与全部内容都不会被拖出视口（打开/展开时全显）。 */
  private clampPanel(): void {
    const panel = $('debug-panel');
    if (panel.classList.contains('hidden')) return;
    const rect = panel.getBoundingClientRect();
    const w = panel.offsetWidth;
    const h = panel.offsetHeight;
    const x = this.clamp(rect.left, 0, Math.max(0, window.innerWidth - w));
    const y = this.clamp(rect.top, 0, Math.max(0, window.innerHeight - h));
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.style.left = `${x}px`;
    panel.style.top = `${y}px`;
  }

  /**
   * 拖动时只约束标题栏（拖动区）完整留在视口内，允许面板其余区域被拖出屏幕。
   * 标题栏相对面板的偏移通过实时矩形差值取得，兼容 border 与 sticky 定位。
   */
  private clampToHandle(left: number, top: number): void {
    const panel = $('debug-panel');
    const handle = $('debug-drag');
    const pRect = panel.getBoundingClientRect();
    const hRect = handle.getBoundingClientRect();
    const hx = hRect.left - pRect.left;
    const hy = hRect.top - pRect.top;
    const x = this.clamp(left, -hx, Math.max(-hx, window.innerWidth - hRect.width - hx));
    const y = this.clamp(top, -hy, Math.max(-hy, window.innerHeight - hRect.height - hy));
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.style.left = `${x}px`;
    panel.style.top = `${y}px`;
  }

  /** 把折叠按钮吸附到最近的屏幕边缘；拖动按钮可改变吸附边与沿边位置。 */
  private placeCollapsed(snapToNearest = false, x?: number, y?: number): void {
    const btn = $('debug-collapsed');
    const w = btn.offsetWidth || 42;
    const h = btn.offsetHeight || 42;
    let left: number;
    let top: number;
    if (snapToNearest && x !== undefined && y !== undefined) {
      this.snapEdge = this.nearestEdge(x, y, w, h);
      this.snapAlong = this.snapEdge === 'left' || this.snapEdge === 'right'
        ? y - h / 2 : x - w / 2;
    }
    if (this.snapEdge === 'left') {
      left = EDGE_MARGIN;
      top = this.clamp(this.snapAlong, EDGE_MARGIN, Math.max(EDGE_MARGIN, window.innerHeight - h - EDGE_MARGIN));
    } else if (this.snapEdge === 'right') {
      left = Math.max(EDGE_MARGIN, window.innerWidth - w - EDGE_MARGIN);
      top = this.clamp(this.snapAlong, EDGE_MARGIN, Math.max(EDGE_MARGIN, window.innerHeight - h - EDGE_MARGIN));
    } else if (this.snapEdge === 'top') {
      top = EDGE_MARGIN;
      left = this.clamp(this.snapAlong, EDGE_MARGIN, Math.max(EDGE_MARGIN, window.innerWidth - w - EDGE_MARGIN));
    } else {
      top = Math.max(EDGE_MARGIN, window.innerHeight - h - EDGE_MARGIN);
      left = this.clamp(this.snapAlong, EDGE_MARGIN, Math.max(EDGE_MARGIN, window.innerWidth - w - EDGE_MARGIN));
    }
    btn.style.left = `${left}px`;
    btn.style.top = `${top}px`;
  }

  /** 绑定面板标题栏的指针拖动，常驻监听以避免 DOM 重排导致拖动中断。 */
  private enableDrag(): void {
    const panel = $('debug-panel');
    const handle = $('debug-drag');
    let dragging = false, offX = 0, offY = 0;
    window.addEventListener('pointermove', (ev: PointerEvent) => {
      if (!dragging) return;
      this.clampToHandle(ev.clientX - offX, ev.clientY - offY);
    });
    window.addEventListener('pointerup', () => { dragging = false; });
    handle.addEventListener('pointerdown', (ev) => {
      if ((ev.target as HTMLElement).closest('#btn-debug-close, #btn-debug-collapse')) return;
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
    window.addEventListener('resize', () => {
      if (this.collapsed) this.placeCollapsed();
      else {
        const rect = panel.getBoundingClientRect();
        this.clampToHandle(rect.left, rect.top);
      }
    });
  }

  /** 折叠按钮：点击展开，拖动改变吸附边与位置，3 秒后降低透明度。 */
  private enableCollapse(): void {
    $('btn-debug-collapse').addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.collapse();
    });
    const btn = $('debug-collapsed');
    let dragging = false, moved = false, offX = 0, offY = 0, startX = 0, startY = 0;
    btn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      dragging = true;
      moved = false;
      const rect = btn.getBoundingClientRect();
      offX = ev.clientX - rect.left;
      offY = ev.clientY - rect.top;
      startX = rect.left;
      startY = rect.top;
      btn.classList.add('dragging');
    });
    window.addEventListener('pointermove', (ev: PointerEvent) => {
      if (!dragging) return;
      const w = btn.offsetWidth || 42;
      const h = btn.offsetHeight || 42;
      const x = this.clamp(ev.clientX - offX, 0, Math.max(0, window.innerWidth - w));
      const y = this.clamp(ev.clientY - offY, 0, Math.max(0, window.innerHeight - h));
      if (Math.hypot(x - startX, y - startY) > 4) moved = true;
      btn.style.left = `${x}px`;
      btn.style.top = `${y}px`;
    });
    window.addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false;
      btn.classList.remove('dragging');
      if (!this.collapsed) return;
      if (moved) {
        const rect = btn.getBoundingClientRect();
        this.placeCollapsed(true, rect.left, rect.top);
        this.startDimTimer();
      } else {
        this.expand();
      }
    });
    btn.addEventListener('pointerenter', () => btn.classList.remove('dim'));
    btn.addEventListener('pointerleave', () => {
      if (this.collapsed && this.dimTimer === null) btn.classList.add('dim');
    });
  }
}
