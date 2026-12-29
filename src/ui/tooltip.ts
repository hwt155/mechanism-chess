/** 全局自定义悬浮信息提示：读取 [data-tip] 替代浏览器默认 title 气泡。 */
export class TooltipController {
  private readonly el: HTMLDivElement;
  private active: HTMLElement | null = null;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'ui-tooltip';
    this.el.setAttribute('role', 'tooltip');
    this.el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.el);

    document.addEventListener('pointerover', (ev) => this.onOver(ev));
    document.addEventListener('pointerout', (ev) => this.onOut(ev));
    document.addEventListener('pointermove', (ev) => this.onMove(ev));
    document.addEventListener('pointerdown', () => this.hide());
    document.addEventListener('scroll', () => this.hide(), true);
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') this.hide(); });
    window.addEventListener('blur', () => this.hide());
  }

  private onOver(ev: PointerEvent): void {
    const target = (ev.target as Element | null)?.closest<HTMLElement>('[data-tip]');
    if (!target) return;
    if (target === this.active) {
      this.el.textContent = target.dataset.tip || '';
      return;
    }
    const text = target.dataset.tip;
    if (!text) return;
    this.active = target;
    this.el.textContent = text;
    this.el.classList.add('visible');
    this.el.setAttribute('aria-hidden', 'false');
    this.place(ev.clientX, ev.clientY);
  }

  private onOut(ev: PointerEvent): void {
    if (!this.active) return;
    const next = ev.relatedTarget as Node | null;
    if (next && this.active.contains(next)) return;
    this.hide();
  }

  private onMove(ev: PointerEvent): void {
    if (this.active) this.place(ev.clientX, ev.clientY);
  }

  /** 跟随指针并限制在视口内，靠边时自动翻到另一侧。 */
  private place(x: number, y: number): void {
    const pad = 12;
    const gap = 16;
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    let left = x + gap;
    let top = y + gap;
    if (left + w > window.innerWidth - pad) left = x - w - gap;
    if (top + h > window.innerHeight - pad) top = y - h - gap;
    this.el.style.left = `${Math.max(pad, Math.min(left, window.innerWidth - w - pad))}px`;
    this.el.style.top = `${Math.max(pad, Math.min(top, window.innerHeight - h - pad))}px`;
  }

  /** 立即隐藏提示框（切换弹窗或重绘时由外部调用）。 */
  hide(): void {
    this.active = null;
    this.el.classList.remove('visible');
    this.el.setAttribute('aria-hidden', 'true');
  }
}
