import type { GameEvent } from '../core/types';
import {
  BGM_PATH, BGM_SCENE_PLAY, GROUP_GAIN, GROUP_MIN_INTERVAL_MS, MAX_SOUNDS_PER_FRAME,
  SOUND_PATH, resolveEventSounds, soundGroup, type BgmScene, type SoundGroup, type SoundId,
} from './manifest';

/** 可注入的运行环境，便于在无 Web Audio 的单元测试中验证播放与限流逻辑。 */
export interface AudioEnvironment {
  createContext?: () => AudioContext | null;
  fetchBuffer?: (url: string) => Promise<ArrayBuffer | null>;
  now?: () => number;
}

/** 音效管理核心：原版采样优先，缺失资源静音，不做程序化合成。 */
export class AudioManager {
  private context: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer | null>();
  private lastGroupAt = new Map<SoundGroup, number>();
  private frameWindowStart = -Infinity;
  private frameCount = 0;
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmStarting = false;
  private scene: BgmScene = 'title';
  private sfxEnabled = true;
  private sfxVolume = 1;
  private bgmEnabled = true;
  private bgmVolume = 1;
  private paused = false;

  constructor(private readonly env: AudioEnvironment = {}) {}

  /** 首次用户手势时懒初始化 AudioContext，并恢复挂起的上下文。 */
  unlock(): void {
    if (!this.context) {
      const create = this.env.createContext ?? defaultCreateContext;
      const ctx = create();
      if (!ctx) return;
      this.context = ctx;
      this.sfxGain = ctx.createGain();
      this.bgmGain = ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.bgmGain.gain.value = 0;
      this.sfxGain.connect(ctx.destination);
      this.bgmGain.connect(ctx.destination);
      // 首次手势即开始解码 BGM，避免进入对局时等待数秒才起播
      void this.loadBuffer(BGM_PATH);
      this.syncBgm();
    }
    if (this.context.state === 'suspended' && !this.paused) {
      void this.context.resume().catch(() => undefined);
    }
  }

  get isUnlocked(): boolean { return this.context !== null; }
  get currentScene(): BgmScene { return this.scene; }

  /** 受理一次音效播放；静音、资源缺失或被限流时静默返回 false。 */
  play(id: SoundId | string): boolean {
    if (!this.sfxEnabled || this.sfxVolume <= 0 || !this.context || !this.sfxGain) return false;
    if (!(id in SOUND_PATH)) return false;
    const now = this.env.now?.() ?? performance.now();
    if (now - this.frameWindowStart >= 16) {
      this.frameWindowStart = now;
      this.frameCount = 0;
    }
    if (this.frameCount >= MAX_SOUNDS_PER_FRAME) return false;
    const group = soundGroup(id as SoundId);
    const minInterval = GROUP_MIN_INTERVAL_MS[group];
    const last = this.lastGroupAt.get(group) ?? -Infinity;
    if (now - last < minInterval) return false;
    this.lastGroupAt.set(group, now);
    this.frameCount++;

    void this.loadBuffer(SOUND_PATH[id as SoundId]).then((buffer) => {
      if (!buffer || !this.sfxEnabled || this.sfxVolume <= 0 || !this.context || !this.sfxGain) return;
      const source = this.context.createBufferSource();
      const gain = this.context.createGain();
      source.buffer = buffer;
      gain.gain.value = GROUP_GAIN[group] * this.sfxVolume;
      source.connect(gain);
      gain.connect(this.sfxGain);
      source.start();
    }).catch(() => undefined);
    return true;
  }

  /** 将核心层纯数据事件转为音效调用；无原版素材的事件自然静音。 */
  onGameEvent(e: GameEvent): void {
    for (const id of resolveEventSounds(e)) this.play(id);
  }

  /** 切换 BGM 场景；当前仅对局曲目，进入/离开对局做 0.4 秒淡入淡出。 */
  setScene(scene: BgmScene): void {
    if (this.scene === scene) return;
    this.scene = scene;
    this.syncBgm();
  }

  setSfxEnabled(enabled: boolean): void { this.sfxEnabled = enabled; }
  setSfxVolume(volume: number): void { this.sfxVolume = clamp01(volume); }
  setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    this.syncBgm();
  }
  setBgmVolume(volume: number): void {
    this.bgmVolume = clamp01(volume);
    this.syncBgm();
  }

  get sfxOn(): boolean { return this.sfxEnabled; }
  get sfxLevel(): number { return this.sfxVolume; }
  get bgmOn(): boolean { return this.bgmEnabled; }
  get bgmLevel(): number { return this.bgmVolume; }

  /** 暂停或恢复音频上下文（暂停弹窗与页面失焦共用）。 */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.context) return;
    if (paused) {
      if (this.context.state === 'running') void this.context.suspend().catch(() => undefined);
    } else if (this.context.state === 'suspended') {
      void this.context.resume().catch(() => undefined);
    }
  }

  /** 释放音频资源（测试与页面卸载使用）。 */
  destroy(): void {
    try { this.bgmSource?.stop(); } catch { /* 忽略未启动音源 */ }
    this.bgmSource = null;
    this.buffers.clear();
    if (this.context) void this.context.close().catch(() => undefined);
    this.context = null;
    this.sfxGain = null;
    this.bgmGain = null;
  }

  /** 按真实时间同步 BGM 播放状态与音量渐变。 */
  private syncBgm(): void {
    if (!this.context || !this.bgmGain) return;
    const shouldPlay = this.bgmEnabled && this.bgmVolume > 0 && BGM_SCENE_PLAY[this.scene];
    if (!shouldPlay) {
      if (this.bgmSource) {
        const source = this.bgmSource;
        this.bgmSource = null;
        this.rampGain(this.bgmGain, 0, 0.4);
        setTimeout(() => {
          try { source.stop(); } catch { /* 忽略已停止音源 */ }
        }, 420);
      }
      return;
    }
    if (!this.bgmSource) {
      if (this.bgmStarting) return;
      this.bgmStarting = true;
      void this.loadBuffer(BGM_PATH).then((buffer) => {
        if (!buffer || !this.context || !this.bgmGain || this.bgmSource) return;
        const shouldStill = this.bgmEnabled && this.bgmVolume > 0 && BGM_SCENE_PLAY[this.scene];
        if (!shouldStill) return;
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(this.bgmGain);
        this.bgmSource = source;
        this.rampGain(this.bgmGain, this.bgmVolume * 0.55, 0.4);
        source.start();
      }).catch(() => undefined).finally(() => { this.bgmStarting = false; });
      return;
    }
    this.rampGain(this.bgmGain, this.bgmVolume * 0.55, 0.15);
  }

  /** 平滑过渡增益；极简测试环境直接赋值。 */
  private rampGain(node: GainNode, target: number, seconds: number): void {
    const g = node.gain;
    const now = this.context?.currentTime ?? 0;
    if (typeof g.setValueAtTime === 'function' && typeof g.linearRampToValueAtTime === 'function') {
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(target, now + seconds);
    } else {
      g.value = target;
    }
  }

  /** 按路径加载并缓存解码后的 AudioBuffer；缺失或失败缓存 null 并静音。 */
  private loadBuffer(url: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(url);
    if (cached !== undefined) return Promise.resolve(cached);
    const fetcher = this.env.fetchBuffer ?? defaultFetchBuffer;
    return fetcher(url).then(async (raw) => {
      if (!raw || !this.context) {
        this.buffers.set(url, null);
        return null;
      }
      try {
        const buffer = await this.context.decodeAudioData(raw);
        this.buffers.set(url, buffer);
        return buffer;
      } catch {
        this.buffers.set(url, null);
        return null;
      }
    }).catch(() => {
      this.buffers.set(url, null);
      return null;
    });
  }
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

function defaultCreateContext(): AudioContext | null {
  return typeof AudioContext !== 'undefined' ? new AudioContext() : null;
}

async function defaultFetchBuffer(url: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(url);
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}
