import type { AudioManager } from '../audio/AudioManager';
import type { SoundId } from '../audio/manifest';
import { URGENT_COUNTDOWN_SECONDS, type GameCore } from '../core/game';
import type { FixedStepLoop } from '../core/loop';
import type { AggregateStats, GameEvent } from '../core/types';
import type { PixiRenderer } from '../render/PixiRenderer';
import { DebugPanelController, type DebugHost } from './debug';
import { ModalController, type ModalHost } from './modals';
import { TooltipController } from './tooltip';
import { buildPopoverHtml, stageCardsHtml } from './templates';
import { $, SKILLS, SPEEDS, elementIcon, signXpAppearance, towerIcon, type ScreenKind } from './constants';

/** 三段式界面控制器：主标题页 → 关卡选择页 → 全屏对局页。 */
export class AppUI implements ModalHost, DebugHost {
  private _screen: ScreenKind = 'title';
  private toastTimer = 0;
  private statsRef: AggregateStats | null = null;
  private readonly modals: ModalController;
  private readonly debugPanel: DebugPanelController;
  private readonly tooltip = new TooltipController();

  constructor(
    private readonly game: GameCore,
    private readonly renderer: PixiRenderer,
    private readonly loop: FixedStepLoop,
    readonly audio: AudioManager,
  ) {
    this.modals = new ModalController(game, renderer, loop, this);
    this.debugPanel = new DebugPanelController(game, this);
  }

  get screen(): ScreenKind { return this._screen; }
  get modal() { return this.modals.modal; }
  get debugOpen(): boolean { return this.debugPanel.open; }
  get showHp(): boolean { return this.modals.showHp; }
  get showEndHp(): boolean { return this.modals.showEndHp; }

  /** 挂载 UI：初始化技能栏、事件绑定、三段式首屏与倒计时定时器。 */
  mount(): void {
    // 对局页无下边栏，预留顶部状态栏与左侧灵签经验条安全区
    this.renderer.setSafeInsets(70, 6, 58);
    // 禁止指定元素以外的原生拖拽（文字、图片、画布）；调试面板标题栏仍由指针事件拖动
    document.addEventListener('dragstart', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (!target?.closest('[data-draggable="true"], input, textarea, select')) ev.preventDefault();
    });
    this.buildSkillBar();
    this.bindEvents();
    // 浏览器要求首次用户手势后才能启动 Web Audio
    const unlock = () => this.audio.unlock();
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });
    document.addEventListener('visibilitychange', () => this.audio.setPaused(document.hidden));
    this.game.onEvent((e) => this.onGameEvent(e));
    this.setScreen('title');
    this.refresh();
    // 倒计时与灵签经验条高频刷新（击杀加经验发生在逻辑帧内，不依赖事件才更新）
    window.setInterval(() => {
      this.updateCountdown();
      this.updateSignXpBar();
    }, 100);
  }

  /** 关联当前编译后的灵签聚合统计（预留 UI 展示）。 */
  setStats(stats: AggregateStats): void { this.statsRef = stats; }

  /** 切换主标题/选关/对局三段式页面。 */
  setScreen(screen: ScreenKind): void {
    this.tooltip.hide();
    this._screen = screen;
    this.audio.setScene(screen === 'game' ? 'battle' : screen);
    $('title-screen').classList.toggle('hidden', screen !== 'title');
    $('stage-screen').classList.toggle('hidden', screen !== 'stages');
    $('game-screen').classList.toggle('hidden', screen !== 'game');
    if (screen === 'title') {
      $('title-progress').textContent =
        `弈棋术 Lv.${this.game.level} · 已解锁 ${this.game.unlockedStage}/10 局 · 无限模式最高 ${this.game.endlessBest} 波`;
    }
    if (screen === 'stages') this.buildStageGrid();
    if (screen === 'game') {
      window.setTimeout(() => this.renderer.resize(), 0);
    }
    this.updateCountdown();
  }

  /** 渲染 10 局 + 无限模式选关卡片并绑定开始事件。 */
  buildStageGrid(): void {
    $('stage-grid').innerHTML = stageCardsHtml(this.game);
    $('stage-grid').querySelectorAll<HTMLElement>('[data-stage]').forEach((el) => {
      el.addEventListener('click', () => {
        const stage = Number(el.dataset.stage);
        if (stage > this.game.unlockedStage && !this.game.debugUnlocked) {
          this.toast('该棋阵尚未解锁');
          return;
        }
        this.startGame(stage, false);
      });
    });
    $('stage-grid').querySelector<HTMLElement>('[data-endless]')?.addEventListener('click', () => {
      this.startGame(1, true);
    });
  }

  /** 设置弹窗的显隐委托。 */
  setDebugOpen(v: boolean): void { this.debugPanel.setOpen(v); }

  /** 打开调试多选弹窗（选签 / 刷怪）。 */
  openDebugPicker(kind: 'sign' | 'enemy'): void { this.modals.openDebugPicker(kind); }

  /** 元素玩法开关切换后重建技能栏与悬停预览。 */
  onRulesChanged(): void {
    this.buildSkillBar();
    this.renderer.setHover(null);
    this.refresh();
  }

  /** 关闭当前弹窗。 */
  closeModal(): void { this.modals.closeModal(); }

  /** 弹出短时提示气泡。 */
  toast(text: string): void {
    const el = $('toast');
    el.textContent = text;
    el.classList.remove('hidden');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.add('hidden'), 2200);
  }

  private startGame(stage: number, endless: boolean): void {
    this.game.startStage(stage, endless);
    this.loop.setPaused(false);
    this.closeModal();
    this.hidePopover();
    this.setScreen('game');
    this.refresh();
  }

  /** 构建顶部栏 4 枚官方元素图标战技按钮；纯伤害变体下不显示。 */
  private buildSkillBar(): void {
    const bar = $('skill-bar');
    if (!this.game.rules.enableElementSkills) {
      bar.innerHTML = '';
      bar.classList.add('hidden');
      bar.onclick = null;
      return;
    }
    bar.innerHTML = SKILLS.map((s) => `
      <button class="skill-btn ${s.id}" data-skill="${s.id}" style="--skill-color:${s.color}" data-tip="${s.name}元素战技（快捷键 ${s.key}）">
        <span class="skill-key">${s.key}</span>
        <img class="skill-icon" src="${elementIcon(s.id)}" alt="" />
        <span class="skill-label">${s.name}</span>
        <span class="skill-cd hidden"></span>
      </button>`).join('');
    bar.classList.remove('hidden');
    bar.onclick = (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-skill]');
      if (!btn) return;
      const el = btn.dataset.skill!;
      const cd = this.game.skillCooldowns[el] ?? 0;
      if (cd > 0) { this.toast(`冷却中 ${cd.toFixed(1)}s`); return; }
      this.game.selectSkill(this.game.activeSkill === el ? null : el);
      this.hidePopover();
      this.refresh();
    };
  }

  /** 绑定三段式页面按钮、画布交互与快捷键。 */
  private bindEvents(): void {
    $('btn-title-start').addEventListener('click', () => this.setScreen('stages'));
    $('btn-title-endless').addEventListener('click', () => this.startGame(1, true));
    $('btn-stage-back').addEventListener('click', () => this.setScreen('title'));
    $('btn-title-codex').addEventListener('click', () => {
      if (this.modal === 'codex') this.closeModal();
      else this.modals.openCodex(false);
    });
    $('btn-debug-close').addEventListener('click', () => this.setDebugOpen(false));

    $('focus-badge').addEventListener('click', () => {
      this.game.setFocusEnemy(null);
      this.refresh();
    });
    $('sign-xp-bar').addEventListener('click', () => {
      if (this.game.claimXpSignPick()) this.refresh();
    });
    $('btn-round').addEventListener('click', () => this.game.startRound());
    $('btn-pause').addEventListener('click', () => {
      if (this.loop.isPaused()) this.modals.resumeFromPause();
      else this.modals.openPauseModal();
    });
    $('btn-speed').addEventListener('click', () => {
      this.loop.setSpeed(this.speedCycle());
      this.refresh();
    });
    $('modal').addEventListener('click', (ev) => {
      if (ev.target === $('modal')) this.modals.onModalBackdropClick();
    });

    this.bindCanvasEvents();
    this.bindKeyboardEvents();
    this.bindUiSounds();
  }

  /** 纯界面操作按钮的轻反馈音；战斗与选签结果音由 GameEvent 统一驱动，避免重复。 */
  private bindUiSounds(): void {
    const CLICK_SOUND: Record<string, SoundId> = {
      'btn-title-start': 'ui.click',
      'btn-title-endless': 'ui.confirm',
      'btn-stage-back': 'ui.cancel',
      'btn-title-codex': 'ui.open',
      'btn-debug-close': 'ui.cancel',
      'btn-round': 'ui.confirm',
      'btn-pause': 'ui.open',
      'btn-speed': 'ui.tab',
      'focus-badge': 'ui.click',
      'sign-xp-bar': 'ui.click',
      'pause-restart': 'ui.open',
      'pause-codex': 'ui.open',
      'pause-settings': 'ui.open',
      'pause-exit': 'ui.cancel',
      'confirm-cancel': 'ui.cancel',
      'confirm-ok': 'ui.confirm',
      'modal-close': 'ui.cancel',
      'modal-skip': 'sign.skip',
      'modal-retry': 'ui.confirm',
      'modal-next': 'ui.confirm',
      'modal-stages': 'ui.cancel',
    };
    document.addEventListener('click', (ev) => {
      const el = (ev.target as HTMLElement | null)?.closest<HTMLElement>('button, [data-skill]');
      if (!el) return;
      if (el.dataset.skill) { this.audio.play('ui.tab'); return; }
      if (el.dataset.build) { this.audio.play('ui.click'); return; }
      const id = el.id || (el.dataset.endless !== undefined ? 'btn-title-endless'
        : el.dataset.stage !== undefined ? 'btn-title-start' : '');
      const sound = CLICK_SOUND[id];
      if (sound) this.audio.play(sound);
    });
  }

  /** 绑定画布悬停、技能施放与安置点选择盘/铲除气泡。 */
  private bindCanvasEvents(): void {
    const host = $('canvas-host');
    host.addEventListener('mousemove', (ev) => {
      const p = this.renderer.screenToWorld(ev.clientX, ev.clientY);
      if (this.game.activeSkill) {
        this.renderer.setHover({ x: p.x, y: p.y, skill: this.game.activeSkill });
        return;
      }
      const pad = this.game.snapToPad(p.x, p.y, 24);
      if (pad) this.renderer.setHover({ x: pad.x, y: pad.y, pad: true });
      else this.renderer.setHover(null);
    });
    host.addEventListener('mouseleave', () => this.renderer.setHover(null));
    host.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      this.game.selectSkill(null);
      this.hidePopover();
      this.refresh();
    });
    host.addEventListener('click', (ev) => {
      if ((ev.target as HTMLElement).closest('#tower-popover, #countdown')) return;
      const p = this.renderer.screenToWorld(ev.clientX, ev.clientY);
      if (this.game.activeSkill) {
        this.game.castSkill(p.x, p.y);
        this.refresh();
        return;
      }
      // 点击敌人设为集火目标（同目标再点或点空地取消），优先于安置点交互
      if (this.game.toggleFocusAt(p.x, p.y)) {
        this.renderer.setSelectedTower(null);
        this.hidePopover();
        this.refresh();
        return;
      }
      this.game.setFocusEnemy(null);
      // 保卫萝卜式：点击安置点 → 空位弹出机关选择盘，已有棋子弹出铲除气泡
      const pad = this.game.snapToPad(p.x, p.y, 24);
      if (pad) {
        const tower = this.game.towers.find(
          (t) => Math.hypot(t.x - pad.x, t.y - pad.y) < 18,
        );
        this.renderer.setHover({ x: pad.x, y: pad.y, pad: true });
        if (tower) {
          this.renderer.setSelectedTower(tower.id);
          this.showTowerPopover(tower.id);
        } else {
          this.renderer.setSelectedTower(null);
          this.showBuildPopover(pad);
        }
        this.refresh();
        return;
      }
      this.renderer.setSelectedTower(null);
      this.hidePopover();
      this.refresh();
    });
  }

  /** 绑定元素战技 1~4、空格开波、Ctrl+Shift+Q 调试面板与 Esc 取消/恢复快捷键。 */
  private bindKeyboardEvents(): void {
    window.addEventListener('keydown', (ev) => {
      if (ev.target instanceof HTMLSelectElement) return;
      if (ev.ctrlKey && ev.shiftKey && ev.code === 'KeyQ') {
        ev.preventDefault();
        if (this.modal === 'debug-sign' || this.modal === 'debug-enemy') this.modals.closeDebugPicker();
        else if (this.screen === 'game' && this.modal !== 'none') this.modals.resumeFromPause();
        this.setDebugOpen(true);
        return;
      }
      const idx = SKILLS.findIndex((s) => s.key === ev.key);
      if (idx >= 0 && this.screen === 'game' && this.game.rules.enableElementSkills) {
        const el = SKILLS[idx].id;
        this.game.selectSkill(this.game.activeSkill === el ? null : el);
        this.hidePopover();
        this.refresh();
      } else if (ev.code === 'Space' && this.screen === 'game') {
        ev.preventDefault();
        if (this.game.phase === 'prep' && this.game.round === 1 && this.game.wave === 1) this.game.startRound();
      } else if ((ev.key === 'q' || ev.key === 'Q') && this.screen === 'game') {
        if (this.game.claimXpSignPick()) this.refresh();
      } else if (ev.key === 'Escape') {
        if (this.modal === 'debug-sign' || this.modal === 'debug-enemy') this.modals.closeDebugPicker();
        else if (this.screen === 'game' && this.modal !== 'none') this.modals.resumeFromPause();
        else if (this.modal === 'codex') this.closeModal();
        else {
          this.game.selectSkill(null);
          this.game.setFocusEnemy(null);
          this.hidePopover();
          this.refresh();
        }
      }
    });
  }

  private speedCycle(): number {
    const cur = this.loop.getSpeed();
    const i = SPEEDS.findIndex((s) => Math.abs(s - cur) < 0.001);
    return SPEEDS[(i + 1) % SPEEDS.length];
  }

  private get speed(): number { return this.loop.getSpeed(); }

  private onGameEvent(e: GameEvent): void {
    this.audio.onGameEvent(e);
    if (e.type === 'result') this.audio.setScene('result');
    if (e.type === 'message' && (e.text?.includes('大首领：') || e.text?.includes('小首领：'))) {
      this.audio.setScene('boss');
    }
    if (e.type === 'phase' && e.text === 'battle') this.audio.setScene('battle');
    if (e.type === 'message' || e.type === 'sign' || e.type === 'result' || e.type === 'leak') {
      if (e.text) this.toast(e.text);
    }
    this.refresh();
  }

  /** 把气泡定位在安置点上方；上方空间不足时自动翻到下方。 */
  private placePopover(pop: HTMLElement, anchor: { x: number; y: number }): void {
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - pw - 8, anchor.x - pw / 2));
    const above = anchor.y - ph - 24;
    const spaceAbove = anchor.y - 66;
    const spaceBelow = window.innerHeight - anchor.y - 8;
    const placeAbove = ph + 24 <= spaceAbove || (ph + 24 > spaceBelow && spaceAbove >= spaceBelow);
    const top = placeAbove
      ? Math.max(8, above)
      : Math.max(8, Math.min(window.innerHeight - ph - 8, anchor.y + 26));
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    pop.style.setProperty('--arrow-x', `${Math.max(12, Math.min(pw - 24, anchor.x - left - 9))}px`);
    pop.dataset.arrowSide = placeAbove ? 'bottom' : 'top';
  }

  /** 点击空安置点：弹出 11 机关选择盘，点选后直接吸附建造在该点。 */
  private showBuildPopover(pad: { x: number; y: number }): void {
    if (this.game.towers.length >= this.game.maxTowers) {
      this.toast(`机关已达上限 ${this.game.maxTowers} 座，请先铲除旧机关`);
      return;
    }
    const pop = $('tower-popover');
    const anchor = this.renderer.worldToScreen(pad.x, pad.y);
    pop.className = 'popover pop-build';
    pop.innerHTML = buildPopoverHtml(this.game);
    this.placePopover(pop, anchor);
    pop.onclick = (ev) => {
      ev.stopPropagation();
      if ((ev.target as HTMLElement).closest('#pop-close')) { this.hidePopover(); return; }
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-build]');
      if (!btn) return;
      const id = btn.dataset.build!;
      const def = this.game.registry.towerById.get(id)!;
      if (def.unlockLv > this.game.level && !this.game.debugUnlocked) {
        this.toast(`需要弈棋术 Lv.${def.unlockLv}`);
        return;
      }
      const built = this.game.buildTower(id, pad.x, pad.y);
      if (!built) this.toast('奇术点不足或安置点已占用');
      this.hidePopover();
      this.refresh();
    };
  }

  /** 点击已有棋子：显示攻击范围并弹出操作气泡，风/驱斥提供左右 90° 转向，另有铲除返还 80%。 */
  private showTowerPopover(id: number): void {
    const pop = $('tower-popover');
    const t = this.game.towers.find((x) => x.id === id);
    const def = t ? this.game.registry.towerById.get(t.defId) : undefined;
    if (!t) return;
    const refund = Math.round((def?.cost ?? 0) * 0.8);
    const anchor = this.renderer.worldToScreen(t.x, t.y);
    const rotatable = !!def?.rotatable;
    pop.className = rotatable ? 'popover pop-remove pop-rotate' : 'popover pop-remove';
    pop.innerHTML = `<span class="pop-title"><img src="${towerIcon(t.defId)}" alt="" />${def?.name ?? '机关'}</span>
      ${rotatable ? `<span class="pop-rot-actions">
        <button class="btn mini" data-act="rot-ccw" data-tip="逆时针旋转 90°">⟲ 左转 90°</button>
        <button class="btn mini" data-act="rot-cw" data-tip="顺时针旋转 90°">⟳ 右转 90°</button>
      </span>` : ''}
      <button class="btn mini danger" data-act="remove" data-tip="铲除机关并返还奇术点">🗑 铲除 +${refund}</button>`;
    this.placePopover(pop, anchor);
    pop.onclick = (ev) => {
      // 阻止冒泡到画布：旋转后重绘气泡会使 ev.target 脱离 DOM，导致画布误判为空地点击
      ev.stopPropagation();
      const act = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-act]')?.dataset.act;
      if (act === 'rot-ccw' || act === 'rot-cw') {
        if (this.game.rotateTower(id, act === 'rot-cw' ? 1 : -1)) {
          this.audio.play('build.rotate');
          this.showTowerPopover(id);
          this.refresh();
        }
        return;
      }
      if (act !== 'remove') return;
      this.game.removeTower(id);
      this.hidePopover();
      this.renderer.setSelectedTower(null);
      this.refresh();
    };
  }

  private hidePopover(): void {
    $('tower-popover').classList.add('hidden');
    this.renderer.setSelectedTower(null);
    if (!this.game.activeSkill) this.renderer.setHover(null);
  }

  /** 刷新自动开波倒计时：始终位于顶部状态栏内，>3 秒显示常规横幅，≤3 秒切换为醒目开始倒计时。 */
  private updateCountdown(): void {
    const el = $('countdown');
    if (!el) return;
    const g = this.game;
    if (this.screen === 'game' && g.phase === 'prep' && g.autoStartTimer > 0) {
      const secs = Math.ceil(g.autoStartTimer);
      const urgent = g.autoStartTimer <= URGENT_COUNTDOWN_SECONDS;
      el.classList.toggle('urgent', urgent);
      el.innerHTML = urgent
        ? `<span class="cd-label">即将开始</span><span class="cd-num">${secs}</span><span class="cd-unit">秒后开波</span>`
        : `⏱ 下一波 <b>${secs}</b> 秒`;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
      el.classList.remove('urgent');
    }
  }

  /** 按当前阶段刷新顶部状态栏、技能冷却与弹窗状态。 */
  refresh(): void {
    const g = this.game;
    const phaseName: Record<string, string> = {
      menu: '未开始', prep: '准备阶段', battle: '战斗中', sign: '选择灵妙签', result: '结算',
    };
    if (this.screen === 'title' || this.screen === 'stages') {
      $('phase-badge').textContent = phaseName[g.phase];
      $('hud-level').textContent = `Lv.${g.level}`;
      if (this.screen === 'title') {
        $('title-progress').textContent =
          `弈棋术 Lv.${g.level} · 已解锁 ${this.game.unlockedStage}/10 局 · 无限模式最高 ${this.game.endlessBest} 波`;
      }
      return;
    }
    const stage = g.registry.stageByNo.get(g.stage);
    const map = g.registry.mapById.get(stage?.map ?? '');
    $('phase-badge').textContent = phaseName[g.phase];
    $('hud-stage').textContent = g.endless ? '无限模式' : `第${g.stage}局 · ${map?.name ?? ''}`;
    $('hud-level').textContent = `Lv.${g.level}`;
    $('hud-points').textContent = g.phase === 'menu' ? '--' : String(g.points);
    $('hud-towers').textContent = `${g.towers.length}/${g.maxTowers}`;
    $('hud-round').textContent = g.phase === 'menu' ? '第 - 轮'
      : g.endless ? `第 ${g.wave} 波` : `第 ${g.round}/${g.totalRounds} 轮`;
    $('btn-round').classList.toggle('hidden', !(g.phase === 'prep' && g.round === 1 && g.wave === 1));
    $('focus-badge').classList.toggle('hidden', g.focusEnemyId === null);
    $('btn-speed').textContent = `${this.speed}×`;

    for (const el of document.querySelectorAll<HTMLButtonElement>('[data-skill]')) {
      const id = el.dataset.skill!;
      const cd = g.skillCooldowns[id] ?? 0;
      el.classList.toggle('active', g.activeSkill === id);
      el.disabled = cd > 0;
      const cdEl = el.querySelector<HTMLElement>('.skill-cd')!;
      cdEl.classList.toggle('hidden', cd <= 0);
      cdEl.textContent = cd > 0 ? `${Math.ceil(cd)}s` : '';
    }

    const debugPickerOpen = this.modal === 'debug-sign' || this.modal === 'debug-enemy';
    if (g.phase === 'sign' && !debugPickerOpen && this.modal !== 'sign' && this.modal !== 'codex') this.modals.openSignModal();
    if (g.phase === 'result' && !debugPickerOpen && this.modal !== 'result' && this.modal !== 'codex') this.modals.openResultModal();
    if (g.phase !== 'sign' && this.modal === 'sign') this.closeModal();
    if (g.phase !== 'result' && this.modal === 'result') this.closeModal();
    this.modals.updatePauseInfo();
    this.updateCountdown();
    this.updateSignXpBar();
    void this.statsRef;
  }

  /** 刷新左侧灵签经验进度条：随经验变黄并增强光环，悬浮提示显示进度值与说明。 */
  private updateSignXpBar(): void {
    const g = this.game;
    const bar = $('sign-xp-bar') as HTMLButtonElement;
    bar.classList.toggle('hidden',
      this.screen !== 'game' || g.phase === 'menu' || g.phase === 'result');

    const ratio = Math.min(1, g.signXp / Math.max(1, g.signXpThreshold));
    const look = signXpAppearance(ratio);
    bar.style.setProperty('--xp-top', look.fillTop);
    bar.style.setProperty('--xp-bottom', look.fillBottom);
    bar.style.setProperty('--xp-halo', look.halo);
    bar.style.setProperty('--xp-halo-strong', look.haloStrong);
    bar.style.setProperty('--xp-glow', `${look.glowSize}px`);
    bar.dataset.tier = String(look.tier);
    $('sign-xp-fill').style.height = `${(ratio * 100).toFixed(1)}%`;

    const ready = g.pendingSignPicks > 0;
    bar.classList.toggle('ready', ready);
    bar.disabled = !ready;
    bar.dataset.tip = ready
      ? `灵签经验 ${g.signXp}/${g.signXpThreshold}\n已攒 ${g.pendingSignPicks} 次选签机会，点击或按 Q 领取`
      : `灵签经验 ${g.signXp}/${g.signXpThreshold}\n击杀敌人累积灵签经验，再获 ${Math.max(0, g.signXpThreshold - g.signXp)} 点可抽签（快捷键 Q）`;
  }
}
