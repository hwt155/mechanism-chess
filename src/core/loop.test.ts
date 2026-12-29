import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FixedStepLoop } from './loop';

describe('固定步长主循环与真实时钟', () => {
  let now = 0;
  let rafCb: FrameRequestCallback | null = null;

  beforeEach(() => {
    now = 0;
    rafCb = null;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { rafCb = cb; return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => { rafCb = null; });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const advance = (ms: number): void => {
    now += ms;
    const cb = rafCb;
    rafCb = null;
    cb?.(now);
  };

  it('倍速只增加逻辑步数，真实时间回调按墙钟推进且暂停时停止', () => {
    const stepDt: number[] = [];
    const realDt: number[] = [];
    const loop = new FixedStepLoop(
      (dt) => stepDt.push(dt),
      () => {},
      60,
      8,
      (dt) => realDt.push(dt),
    );
    loop.setSpeed(3);
    loop.start();
    for (let i = 0; i < 10; i++) advance(10);
    const realSum = realDt.reduce((a, b) => a + b, 0);
    expect(realSum).toBeCloseTo(0.1, 5);
    expect(stepDt.length).toBeGreaterThanOrEqual(12);
    expect(stepDt.every((dt) => dt === 1 / 60)).toBe(true);

    loop.setPaused(true);
    const stepsBefore = stepDt.length;
    const realBefore = realDt.length;
    for (let i = 0; i < 10; i++) advance(10);
    expect(stepDt.length).toBe(stepsBefore);
    expect(realDt.length).toBe(realBefore);
    loop.stop();
  });
});
