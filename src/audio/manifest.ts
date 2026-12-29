import type { GameEvent } from '../core/types';

/** 音效分组：决定混音系数与真实时间限流节奏。 */
export type SoundGroup = 'ui' | 'combat' | 'reaction' | 'milestone';

/** 已有原版音频资源清单；无对应文件的事件静音，不做程序化合成兜底。 */
export const SOUND_PATH = {
  'ui.click': '/assets/audio/sfx/ui.click.wav',
  'ui.confirm': '/assets/audio/sfx/ui.confirm.wav',
  'ui.cancel': '/assets/audio/sfx/ui.cancel.wav',
  'ui.open': '/assets/audio/sfx/ui.open.wav',
  'ui.tab': '/assets/audio/sfx/ui.tab.wav',
  'ui.focus': '/assets/audio/sfx/ui.focus.wav',
  'ui.notify1': '/assets/audio/sfx/ui.notify1.wav',
  'ui.notify2': '/assets/audio/sfx/ui.notify2.wav',
  'ui.beep1': '/assets/audio/sfx/ui.beep1.wav',
  'ui.beep2': '/assets/audio/sfx/ui.beep2.wav',
  'ui.beep3': '/assets/audio/sfx/ui.beep3.wav',
  'ui.hint': '/assets/audio/sfx/ui.hint.wav',
  'ui.toggleOn': '/assets/audio/sfx/ui.toggleOn.wav',
  'ui.toggleOff': '/assets/audio/sfx/ui.toggleOff.wav',

  'build.place': '/assets/audio/sfx/build.place.wav',
  'build.remove': '/assets/audio/sfx/build.remove.wav',
  'build.rotate': '/assets/audio/sfx/build.rotate.wav',
  'build.complete': '/assets/audio/sfx/build.complete.wav',
  'item.add': '/assets/audio/sfx/item.add.wav',

  'sign.open': '/assets/audio/sfx/sign.open.wav',
  'sign.pick': '/assets/audio/sfx/sign.pick.wav',
  'sign.reroll': '/assets/audio/sfx/sign.reroll.wav',
  'sign.skip': '/assets/audio/sfx/sign.skip.wav',
  'sign.xp': '/assets/audio/sfx/sign.xp.wav',
  'reward.popup': '/assets/audio/sfx/reward.popup.wav',
  'level.up': '/assets/audio/sfx/level.up.wav',

  'wave.start': '/assets/audio/sfx/wave.start.wav',
  'wave.countdown': '/assets/audio/sfx/wave.countdown.wav',
  'boss.mini': '/assets/audio/sfx/boss.mini.wav',
  'boss.major': '/assets/audio/sfx/boss.major.wav',
  'boss.majorImpact': '/assets/audio/sfx/boss.majorImpact.wav',
  'result.win': '/assets/audio/sfx/result.win.wav',
  'result.lose': '/assets/audio/sfx/result.lose.wav',
  'notice': '/assets/audio/sfx/notice.wav',

  'enemy.kill': '/assets/audio/sfx/enemy.kill.wav',
  'enemy.eliteKill': '/assets/audio/sfx/enemy.eliteKill.wav',
  'enemy.bossKill': '/assets/audio/sfx/enemy.bossKill.wav',
  'enemy.attack': '/assets/audio/sfx/enemy.attack.wav',
  'enemy.mageAttack1': '/assets/audio/sfx/enemy.mageAttack1.wav',
  'enemy.mageAttack2': '/assets/audio/sfx/enemy.mageAttack2.wav',
  'enemy.mageAttack3': '/assets/audio/sfx/enemy.mageAttack3.wav',
  'enemy.mageAttack4': '/assets/audio/sfx/enemy.mageAttack4.wav',
  'enemy.mageAttack5': '/assets/audio/sfx/enemy.mageAttack5.wav',
  'skill.ready': '/assets/audio/sfx/skill.ready.wav',

  'tower.bow.fire': '/assets/audio/sfx/tower.bow.fire.wav',
  'tower.mine.fire': '/assets/audio/sfx/tower.mine.fire.wav',
  'tower.bind.aim': '/assets/audio/sfx/tower.bind.aim.wav',

  'hit.normal': '/assets/audio/sfx/hit.normal.wav',
  'hit.heavy': '/assets/audio/sfx/hit.heavy.wav',
  'hit.shieldBreak': '/assets/audio/sfx/hit.shieldBreak.wav',
  'hit.magic1': '/assets/audio/sfx/hit.magic1.wav',
  'hit.magic2': '/assets/audio/sfx/hit.magic2.wav',
  'hit.magic3': '/assets/audio/sfx/hit.magic3.wav',
  'hit.magic4': '/assets/audio/sfx/hit.magic4.wav',
  'hit.magic5': '/assets/audio/sfx/hit.magic5.wav',

  'skill.electro': '/assets/audio/sfx/skill.electro.wav',
  'skill.pyro': '/assets/audio/sfx/skill.pyro.wav',
  'skill.anemo': '/assets/audio/sfx/skill.anemo.wav',
  'skill.dendro': '/assets/audio/sfx/skill.dendro.wav',

  'reaction.electroCharged': '/assets/audio/sfx/reaction.electroCharged.wav',
  'reaction.overload': '/assets/audio/sfx/reaction.overload.wav',
  'reaction.swirl': '/assets/audio/sfx/reaction.swirl.wav',
  'reaction.dendro': '/assets/audio/sfx/reaction.dendro.wav',

  'core.recover': '/assets/audio/sfx/core.recover.wav',
} as const satisfies Record<string, string>;

export type SoundId = keyof typeof SOUND_PATH;

/** 当前对局原版 BGM（《冲啊！无畏的勇士》），标题/选关/结算静音。 */
export const BGM_PATH = '/assets/audio/bgm/battle.mp3';

export type BgmScene = 'title' | 'stages' | 'battle' | 'boss' | 'result';

/** 场景是否播放 BGM；目前仅有一首对局曲目，后续补曲可扩展为曲目路径映射。 */
export const BGM_SCENE_PLAY: Record<BgmScene, boolean> = {
  title: false,
  stages: false,
  battle: true,
  boss: true,
  result: false,
};

/** 100% 音量下各分组的相对平衡系数，避免音乐或 UI 音压过战斗提示。 */
export const GROUP_GAIN: Record<SoundGroup, number> = {
  ui: 0.45,
  combat: 0.7,
  reaction: 0.85,
  milestone: 1.0,
};

/** 分组最小触发间隔（真实毫秒，不随倍速变化）。 */
export const GROUP_MIN_INTERVAL_MS: Record<SoundGroup, number> = {
  ui: 20,
  combat: 45,
  reaction: 85,
  milestone: 0,
};

/** 每个真实帧最多受理的新音源数。 */
export const MAX_SOUNDS_PER_FRAME = 6;

/** 按 SoundId 前缀判定混音分组。 */
export function soundGroup(id: SoundId): SoundGroup {
  if (id.startsWith('reaction.')) return 'reaction';
  if (id.startsWith('ui.')) return 'ui';
  if (id.startsWith('tower.') || id.startsWith('hit.') || id.startsWith('skill.')
    || id.startsWith('enemy.') || id === 'notice') return 'combat';
  return 'milestone';
}

/** 仅返回资源清单中确实存在的 SoundId；缺口直接静音。 */
function existing(...ids: Array<string | undefined>): SoundId[] {
  const out: SoundId[] = [];
  for (const id of ids) {
    if (id && id in SOUND_PATH) out.push(id as SoundId);
  }
  return out;
}

const TOWER_SOUND: Record<string, SoundId> = {
  bow: 'tower.bow.fire',
  mine: 'tower.mine.fire',
  bind: 'tower.bind.aim',
};

const REACTION_SOUND: Record<string, SoundId> = {
  electroCharged: 'reaction.electroCharged',
  overload: 'reaction.overload',
  swirl: 'reaction.swirl',
};

const SKILL_SOUND: Record<string, SoundId> = {
  pyro: 'skill.pyro',
  electro: 'skill.electro',
  anemo: 'skill.anemo',
  dendro: 'skill.dendro',
};

/** 把纯数据战斗事件映射到已有原版音效；无原版素材的事件返回空数组（静音）。 */
export function resolveEventSounds(e: GameEvent): SoundId[] {
  switch (e.type) {
    case 'attack':
      return existing(e.tower ? TOWER_SOUND[e.tower] : undefined);
    case 'hit':
      if (e.reason === 'shieldBreak') return existing('hit.shieldBreak');
      if (e.reason === 'heavy') return existing('hit.heavy');
      if (e.reason === 'magic') {
        const i = Math.abs(Math.round((e.x ?? 0) + (e.y ?? 0))) % 5 + 1;
        return existing(`hit.magic${i}`);
      }
      return existing('hit.normal');
    case 'kill':
      if (e.bossTier === 'major') return existing('enemy.bossKill');
      if (e.bossTier === 'mini' || e.elite) return existing('enemy.eliteKill');
      return existing('enemy.kill');
    case 'leak':
      return existing('notice');
    case 'build':
      return existing('build.place');
    case 'remove':
      return existing('build.remove');
    case 'replace':
      return existing('build.complete');
    case 'sign':
      return existing('sign.pick');
    case 'reroll':
      return existing('sign.reroll');
    case 'focus':
      return e.text === '集火' ? existing('ui.focus') : [];
    case 'reaction':
      return existing(e.reaction ? REACTION_SOUND[e.reaction] : undefined);
    case 'skill':
      return existing(e.element ? SKILL_SOUND[e.element] : undefined);
    case 'result':
      return existing(e.text === 'win' ? 'result.win' : 'result.lose');
    case 'phase':
      if (e.text === 'sign') return existing('sign.open');
      if (e.text === 'battle') return existing('wave.start');
      return [];
    case 'message': {
      const text = e.text ?? '';
      if (text.includes('灵签经验已满')) return existing('sign.xp');
      if (text.includes('弈棋术升至')) return existing('level.up');
      if (text.includes('大首领：')) return existing('boss.major');
      if (text.includes('小首领：')) return existing('boss.mini');
      if (text.includes('已启用元素玩法')) return existing('ui.toggleOn');
      if (text.includes('已关闭元素玩法')) return existing('ui.toggleOff');
      return [];
    }
    case 'spawn':
    default:
      return [];
  }
}
