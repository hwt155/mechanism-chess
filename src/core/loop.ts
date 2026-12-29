/** 渲染无关的固定步长主循环：倍速只改变每帧步数，不放大 dt。 */

export interface LoopStats {
  fps: number;
  logicMs: number;
  frameMs: number;
  steps: number;
  running: boolean;
}

export class FixedStepLoop {
  readonly hz: number;
  readonly dt: number;
  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private paused = false;
  private speed = 1;
  private stepsThisFrame = 0;
  private frames = 0;
  private fpsWindowStart = 0;
  private stats: LoopStats = { fps: 0, logicMs: 0, frameMs: 0, steps: 0, running: false };

  constructor(
    private readonly onStep: (dt: number) => void,
    private readonly onFrame: (alpha: number, frameMs: number) => void,
    hz = 60,
    private readonly maxStepsPerFrame = 8,
    /** 真实时间回调（秒）：不受倍速影响，仅供自动开波倒计时等墙钟计时使用。 */
    private readonly onRealTime?: (realDt: number) => void,
  ) {
    this.hz = hz;
    this.dt = 1 / hz;
  }

  /** 启动 requestAnimationFrame 主循环并重置帧率统计窗口。 */
  start(): void {
    if (this.stats.running) return;
    this.stats.running = true;
    this.lastTime = performance.now();
    this.fpsWindowStart = this.lastTime;
    this.frames = 0;
    this.rafId = requestAnimationFrame(this.tick);
  }

  /** 停止主循环并取消下一帧调度。 */
  stop(): void {
    this.stats.running = false;
    cancelAnimationFrame(this.rafId);
  }

  /** 暂停或恢复逻辑步进，切换时清空累积时间避免补步。 */
  setPaused(v: boolean): void {
    this.paused = v;
    this.accumulator = 0;
  }

  /** 查询当前是否处于暂停状态。 */
  isPaused(): boolean {
    return this.paused;
  }

  /** 设置倍速（钳制在 0.25~4），仅改变每帧步数。 */
  setSpeed(v: number): void {
    this.speed = Math.max(0.25, Math.min(4, v));
  }

  /** 获取当前倍速。 */
  getSpeed(): number {
    return this.speed;
  }

  /** 返回最近 500ms 的帧率与逻辑耗时埋点快照。 */
  getStats(): LoopStats {
    return { ...this.stats };
  }

  private tick = (now: number): void => {
    const frameMs = now - this.lastTime;
    this.lastTime = now;
    const realDt = Math.min(frameMs, 100) / 1000;
    if (!this.paused) this.onRealTime?.(realDt);
    this.accumulator += realDt * this.speed;

    const logicStart = performance.now();
    let steps = 0;
    while (this.accumulator >= this.dt && steps < this.maxStepsPerFrame) {
      if (!this.paused) this.onStep(this.dt);
      this.accumulator -= this.dt;
      steps++;
    }
    if (steps === this.maxStepsPerFrame) this.accumulator = 0;
    const logicMs = performance.now() - logicStart;
    this.stepsThisFrame += steps;

    this.onFrame(this.accumulator / this.dt, frameMs);
    this.frames++;
    if (now - this.fpsWindowStart >= 500) {
      this.stats = {
        fps: Math.round(this.frames * 1000 / (now - this.fpsWindowStart)),
        logicMs: Number(logicMs.toFixed(2)),
        frameMs: Number(frameMs.toFixed(2)),
        steps: this.stepsThisFrame,
        running: true,
      };
      this.frames = 0;
      this.stepsThisFrame = 0;
      this.fpsWindowStart = now;
    }
    this.rafId = requestAnimationFrame(this.tick);
  };
}
