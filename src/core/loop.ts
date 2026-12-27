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
  ) {
    this.hz = hz;
    this.dt = 1 / hz;
  }

  start(): void {
    if (this.stats.running) return;
    this.stats.running = true;
    this.lastTime = performance.now();
    this.fpsWindowStart = this.lastTime;
    this.frames = 0;
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.stats.running = false;
    cancelAnimationFrame(this.rafId);
  }

  setPaused(v: boolean): void {
    this.paused = v;
    this.accumulator = 0;
  }

  setSpeed(v: number): void {
    this.speed = Math.max(0.25, Math.min(4, v));
  }

  getStats(): LoopStats {
    return { ...this.stats };
  }

  private tick = (now: number): void => {
    const frameMs = now - this.lastTime;
    this.lastTime = now;
    this.accumulator += Math.min(frameMs, 100) / 1000 * this.speed;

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
