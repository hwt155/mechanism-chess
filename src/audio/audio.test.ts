import { describe, expect, it } from 'vitest';
import { AudioManager, type AudioEnvironment } from './AudioManager';
import {
  BGM_PATH, BGM_SCENE_PLAY, GROUP_GAIN, GROUP_MIN_INTERVAL_MS, SOUND_PATH,
  resolveEventSounds, soundGroup, type SoundId,
} from './manifest';
import type { GameEvent } from '../core/types';

/** 极简 Web Audio 替身，只记录音源启动与增益变化。 */
function mockEnvironment(clock: { t: number; missing?: boolean }) {
  const sources: Array<{ buffer: unknown; loop: boolean; started: boolean; stopped: boolean; start(): void; stop(): void; connect(): void }> = [];
  const gains: Array<{ value: number; connect(): void }> = [];
  const ctx = {
    state: 'suspended',
    currentTime: 0,
    destination: {},
    createGain() {
      const node = { value: 0, connect() { /* 空实现 */ } };
      gains.push(node);
      return { gain: node, connect() { /* 空实现 */ } };
    },
    createBufferSource() {
      const source = {
        buffer: null as unknown, loop: false, started: false, stopped: false,
        connect() { /* 空实现 */ },
        start() { this.started = true; },
        stop() { this.stopped = true; },
      };
      sources.push(source);
      return source;
    },
    decodeAudioData(raw: ArrayBuffer) {
      return Promise.resolve(raw as unknown as AudioBuffer);
    },
    async resume() { this.state = 'running'; },
    async suspend() { this.state = 'suspended'; },
    async close() { this.state = 'closed'; },
  };
  const env: AudioEnvironment = {
    createContext: () => ctx as unknown as AudioContext,
    fetchBuffer: async (url) => (clock.missing || url.includes('missing') ? null : new ArrayBuffer(8)),
    now: () => clock.t,
  };
  return { env, ctx, sources, gains };
}

const waitTick = () => new Promise<void>((r) => setTimeout(r, 0));

describe('原版音频资源清单与事件映射', () => {
  it('清单路径格式统一且每条音效都有混音分组', () => {
    for (const [id, url] of Object.entries(SOUND_PATH)) {
      expect(url.startsWith('/assets/audio/sfx/'), `${id} 路径不符合约定`).toBe(true);
      expect(url.endsWith('.wav'), `${id} 非 WAV 资源`).toBe(true);
      expect(GROUP_GAIN[soundGroup(id as SoundId)]).toBeGreaterThan(0);
    }
    expect(BGM_PATH).toBe('/assets/audio/bgm/battle.mp3');
  });

  it('事件映射只返回清单内已存在的 SoundId', () => {
    const events: GameEvent[] = [
      { type: 'attack', tower: 'bow' }, { type: 'attack', tower: 'water' },
      { type: 'hit', reason: 'shieldBreak' }, { type: 'hit', reason: 'heavy' },
      { type: 'hit', reason: 'magic', x: 12, y: 8 },
      { type: 'kill' }, { type: 'kill', bossTier: 'major' }, { type: 'kill', bossTier: 'mini' },
      { type: 'leak', text: '漏怪 -1' }, { type: 'build' }, { type: 'remove' }, { type: 'replace' },
      { type: 'sign', text: '灵妙签' }, { type: 'reroll' }, { type: 'focus', text: '集火' },
      { type: 'reaction', reaction: 'overload' }, { type: 'reaction', reaction: 'vaporize' },
      { type: 'skill', element: 'pyro' }, { type: 'skill', element: 'hydro' },
      { type: 'result', text: 'win' }, { type: 'result', text: 'lose' },
      { type: 'phase', text: 'battle' }, { type: 'phase', text: 'sign' },
      { type: 'message', text: '第 5 波 · 小首领：丘丘暴徒' },
      { type: 'message', text: '第 10 波 · 大首领：丘丘霜铠王' },
      { type: 'message', text: '灵签经验已满，获得一次选签机会' },
      { type: 'message', text: '弈棋术升至 Lv.2' },
      { type: 'spawn' },
    ];
    for (const e of events) {
      for (const id of resolveEventSounds(e)) {
        expect(id in SOUND_PATH, `${e.type} 映射到不存在音效 ${id}`).toBe(true);
      }
    }
  });

  it('缺失原版素材的事件静音，不做合成兜底', () => {
    expect(resolveEventSounds({ type: 'attack', tower: 'water' })).toEqual([]);
    expect(resolveEventSounds({ type: 'reaction', reaction: 'vaporize' })).toEqual([]);
    expect(resolveEventSounds({ type: 'reaction', reaction: 'freeze' })).toEqual([]);
    expect(resolveEventSounds({ type: 'skill', element: 'hydro' })).toEqual([]);
    expect(resolveEventSounds({ type: 'skill', element: 'cryo' })).toEqual([]);
    expect(resolveEventSounds({ type: 'spawn' })).toEqual([]);
  });

  it('命中、击杀与首领播报映射到对应原版音效', () => {
    expect(resolveEventSounds({ type: 'hit', reason: 'shieldBreak' })).toEqual(['hit.shieldBreak']);
    expect(resolveEventSounds({ type: 'hit', reason: 'heavy' })).toEqual(['hit.heavy']);
    expect(resolveEventSounds({ type: 'hit' })).toEqual(['hit.normal']);
    expect(resolveEventSounds({ type: 'kill', bossTier: 'major' })).toEqual(['enemy.bossKill']);
    expect(resolveEventSounds({ type: 'kill', bossTier: 'mini' })).toEqual(['enemy.eliteKill']);
    expect(resolveEventSounds({ type: 'kill' })).toEqual(['enemy.kill']);
    expect(resolveEventSounds({ type: 'message', text: '第 5 波 · 小首领：丘丘暴徒' })).toEqual(['boss.mini']);
    expect(resolveEventSounds({ type: 'message', text: '第 10 波 · 大首领：丘丘霜铠王' })).toEqual(['boss.major']);
  });

  it('分组判定稳定，BGM 仅对局场景播放', () => {
    expect(soundGroup('ui.click')).toBe('ui');
    expect(soundGroup('hit.normal')).toBe('combat');
    expect(soundGroup('reaction.overload')).toBe('reaction');
    expect(soundGroup('boss.major')).toBe('milestone');
    expect(BGM_SCENE_PLAY.battle).toBe(true);
    expect(BGM_SCENE_PLAY.title).toBe(false);
  });
});

describe('AudioManager 播放与限流', () => {
  it('未解锁、静音或资源缺失时静默返回 false 且不创建音源', async () => {
    const clock = { t: 1000 };
    const { env, sources } = mockEnvironment(clock);
    const audio = new AudioManager(env);
    expect(audio.play('ui.click')).toBe(false);
    audio.unlock();
    expect(audio.play('not.exist')).toBe(false);
    audio.setSfxEnabled(false);
    expect(audio.play('ui.click')).toBe(false);
    audio.setSfxEnabled(true);
    audio.setSfxVolume(0);
    expect(audio.play('ui.click')).toBe(false);
    audio.setSfxVolume(1);
    expect(audio.play('ui.click')).toBe(true);
    await waitTick();
    expect(sources.length).toBe(1);

    const missing = mockEnvironment({ t: 1000, missing: true });
    const silent = new AudioManager(missing.env);
    silent.unlock();
    expect(silent.play('ui.click')).toBe(true);
    await waitTick();
    expect(missing.sources.length).toBe(0);
    audio.destroy();
    silent.destroy();
  });

  it('同组按真实时间限流，不随倍速放大密度', () => {
    const clock = { t: 1000 };
    const { env } = mockEnvironment(clock);
    const audio = new AudioManager(env);
    audio.unlock();
    expect(audio.play('hit.normal')).toBe(true);
    expect(audio.play('hit.heavy')).toBe(false);
    clock.t += GROUP_MIN_INTERVAL_MS.combat;
    expect(audio.play('hit.heavy')).toBe(true);
    audio.destroy();
  });

  it('单帧最多受理 6 个新音源且音量边界安全', () => {
    const clock = { t: 1000 };
    const { env } = mockEnvironment(clock);
    const audio = new AudioManager(env);
    audio.unlock();
    audio.setSfxVolume(Number.NaN);
    expect(audio.sfxLevel).toBe(0);
    audio.setSfxVolume(2);
    expect(audio.sfxLevel).toBe(1);
    audio.setSfxVolume(1);
    audio.setBgmVolume(-1);
    expect(audio.bgmLevel).toBe(0);
    let accepted = 0;
    for (let i = 0; i < 10; i++) {
      clock.t += 1; // 同一 16ms 真实帧内
      if (audio.play('boss.mini')) accepted++;
    }
    expect(accepted).toBe(6);
    clock.t += 16;
    expect(audio.play('boss.mini')).toBe(true);
    audio.destroy();
  });

  it('BGM 在对局场景循环播放，离开对局淡出且不再启动', async () => {
    const clock = { t: 1000 };
    const { env, sources, gains } = mockEnvironment(clock);
    const audio = new AudioManager(env);
    audio.unlock();
    expect(sources.length).toBe(0);
    audio.setScene('battle');
    await waitTick();
    expect(sources.length).toBe(1);
    expect(sources[0].loop).toBe(true);
    expect(sources[0].started).toBe(true);
    expect(gains[1].value).toBeGreaterThan(0);
    audio.setScene('result');
    expect(gains[1].value).toBe(0);
    audio.setScene('battle');
    await waitTick();
    expect(sources.length).toBe(2);
    audio.destroy();
  });

  it('onGameEvent 将战斗事件映射到原版音效', () => {
    const clock = { t: 1000 };
    const { env, sources } = mockEnvironment(clock);
    const audio = new AudioManager(env);
    audio.unlock();
    audio.onGameEvent({ type: 'attack', tower: 'bow' });
    clock.t += 100;
    audio.onGameEvent({ type: 'hit', reason: 'shieldBreak' });
    clock.t += 100;
    audio.onGameEvent({ type: 'reaction', reaction: 'vaporize' }); // 静音
    return waitTick().then(() => {
      expect(sources.length).toBe(2);
      audio.destroy();
    });
  });
});
