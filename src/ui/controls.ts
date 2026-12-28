/**
 * 通用控件交互：iOS 风格可滑动开关与带 5 的倍数磁吸的进度滑块。
 * 仅负责 DOM 交互，不涉及玩法状态，供设置弹窗与调试面板复用。
 */

/** 在两种主题色之间按进度插值，用于开关拖动时的轨道底色。 */
function mixColor(from: string, to: string, t: number): string {
  const ch = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const a = ch(from);
  const b = ch(to);
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
}

/** 复选框的 iOS 开关交互：按住滑块可左右拖动切换，点击与键盘仍保留原生语义。 */
export function bindIosSwitch(input: HTMLInputElement): void {
  const TRAVEL = 13; // 与 CSS 中按压椭圆滑块（27px 宽）的最大位移一致
  const DRAG_THRESHOLD = 4;
  const FLICK_RATE = 0.35; // px/ms，快速甩动按方向切换
  const OFF_BG = '#e5d4b6';
  const ON_BG = '#e88418'; // --orange-deep
  const OFF_BORDER = '#c9a06b';
  const ON_BORDER = '#c66d0b';
  let dragging = false;
  let moved = false;
  let suppressClick = false;
  let startX = 0;
  let startChecked = false;
  let lastX = 0;
  let lastAt = 0;
  let velocity = 0;

  const paint = (x: number) => {
    const t = Math.max(0, Math.min(1, x / TRAVEL));
    input.style.setProperty('--drag-x', `${t * TRAVEL}px`);
    input.style.backgroundColor = mixColor(OFF_BG, ON_BG, t);
    input.style.borderColor = mixColor(OFF_BORDER, ON_BORDER, t);
  };
  const restore = () => {
    dragging = false;
    input.classList.remove('pressed');
    input.style.removeProperty('--drag-x');
    input.style.removeProperty('background-color');
    input.style.removeProperty('border-color');
  };

  input.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    dragging = true;
    moved = false;
    startX = lastX = ev.clientX;
    lastAt = performance.now();
    velocity = 0;
    startChecked = input.checked;
    input.classList.add('pressed');
    input.setPointerCapture(ev.pointerId);
    paint(startChecked ? TRAVEL : 0);
  });

  input.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    const dx = ev.clientX - startX;
    if (Math.abs(dx) > DRAG_THRESHOLD) moved = true;
    const now = performance.now();
    const dt = Math.max(1, now - lastAt);
    velocity = (ev.clientX - lastX) / dt;
    lastX = ev.clientX;
    lastAt = now;
    paint(Math.max(0, Math.min(TRAVEL, (startChecked ? TRAVEL : 0) + dx)));
  });

  const finish = (ev: PointerEvent, cancelled = false) => {
    if (!dragging) return;
    restore();
    if (cancelled || !moved) return; // 取消或轻点时恢复原状，轻点交给原生 click / change
    const dx = ev.clientX - startX;
    const endX = Math.max(0, Math.min(TRAVEL, (startChecked ? TRAVEL : 0) + dx));
    const next = Math.abs(velocity) > FLICK_RATE ? velocity > 0 : endX > TRAVEL / 2;
    suppressClick = true;
    if (next !== input.checked) {
      input.checked = next;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };
  input.addEventListener('pointerup', (ev) => finish(ev));
  input.addEventListener('pointercancel', (ev) => finish(ev, true));
  input.addEventListener('click', (ev) => {
    if (suppressClick) { suppressClick = false; ev.preventDefault(); }
  });
}

/**
 * 进度滑块磁吸：快速拖动或直接点击时，若与最近的 5 的倍数相差不超过 2 则吸附；
 * 慢速拖动与键盘微调完全不吸附，可停在任意整数值。
 */
export function bindSnapRange(input: HTMLInputElement, onValue: (v: number) => void): void {
  const STEP = 5;
  const RADIUS = 2;
  const FAST_PX_RATE = 0.25; // px/ms
  const FAST_VALUE_DELTA = 3; // 单帧数值跳变 ≥3 视为快速拖动
  const CLICK_MOVE = 4;
  let dragging = false;
  let fastDrag = false;
  let ignoreFirstInput = false;
  let downX = 0;
  let downAt = 0;
  let lastX = 0;
  let lastAt = 0;
  let lastVal = Number(input.value);
  let pointerRate = 0;

  const snap = (v: number): number => {
    const nearest = Math.round(v / STEP) * STEP;
    return Math.abs(v - nearest) <= RADIUS ? nearest : v;
  };
  const apply = (value: number) => {
    if (value !== Number(input.value)) input.value = String(value);
    onValue(value);
  };

  input.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    dragging = true;
    fastDrag = false;
    // 按下轨道任意位置时浏览器会先跳值，这次跳变不计入拖动速度，避免误判为快速拖动
    ignoreFirstInput = true;
    downX = lastX = ev.clientX;
    downAt = lastAt = performance.now();
    pointerRate = 0;
    lastVal = Number(input.value);
  });

  input.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    const now = performance.now();
    const dt = Math.max(1, now - lastAt);
    pointerRate = Math.abs(ev.clientX - lastX) / dt;
    lastX = ev.clientX;
    lastAt = now;
  });

  input.addEventListener('input', () => {
    const raw = Number(input.value);
    if (ignoreFirstInput) {
      ignoreFirstInput = false;
      lastVal = raw;
      apply(raw); // 直接点击的吸附延后到 pointerup 处理
      return;
    }
    const delta = Math.abs(raw - lastVal);
    lastVal = raw;
    if (dragging && (pointerRate >= FAST_PX_RATE || delta >= FAST_VALUE_DELTA)) {
      fastDrag = true;
    }
    apply(dragging && fastDrag ? snap(raw) : raw);
  });

  const finish = (ev: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    const isClick = Math.abs(ev.clientX - downX) < CLICK_MOVE && performance.now() - downAt < 400;
    if (isClick || fastDrag) apply(snap(Number(input.value)));
  };
  input.addEventListener('pointerup', finish);
  input.addEventListener('pointercancel', finish);
}
