/** 官方透明精灵路径（11 机关棋子 + 4 签类徽记 + 7 元素图标）。 */
const TOWER_ICON: Record<string, string> = {
  water: '01', fire: '02', thunder: '03', wind: '04', ice: '05', bow: '06',
  collect: '07', bind: '08', repel: '09', mine: '10', amplify: '11',
};

export const towerIcon = (id: string) => `/assets/official/sprites/tower-${TOWER_ICON[id] ?? '01'}.png`;
export const signIcon = (type: string) => `/assets/official/sprites/sign-${type}.png`;
export const elementIcon = (id: string) => `/assets/official/sprites/element-${id}.png`;

export const CLOSE_ICON = '<button class="modal-close" id="modal-close" aria-label="关闭" title="关闭">✕</button>';
export const SHOW_HP_KEY = 'jgqt_show_hp_v1';
export const SHOW_END_HP_KEY = 'jgqt_show_end_hp_v1';
export const FX_ALPHA_KEY = 'jgqt_fx_alpha_v1';
export const ENABLE_ELEMENTS_KEY = 'jgqt_enable_elements_v1';
export const SFX_ENABLED_KEY = 'jgqt_sfx_enabled_v1';
export const SFX_VOLUME_KEY = 'jgqt_sfx_volume_v1';
export const BGM_ENABLED_KEY = 'jgqt_bgm_enabled_v1';
export const BGM_VOLUME_KEY = 'jgqt_bgm_volume_v1';
export const AUTO_START_DELAY_KEY = 'jgqt_auto_start_delay_v1';
export const SPEEDS = [0.5, 1, 1.5, 2, 3];

export const SKILLS = [
  { id: 'hydro', name: '水', key: '1', color: '#3898ff' },
  { id: 'pyro', name: '火', key: '2', color: '#e05a3a' },
  { id: 'cryo', name: '冰', key: '3', color: '#56b6d8' },
  { id: 'electro', name: '雷', key: '4', color: '#9a6fd8' },
];

export type ScreenKind = 'title' | 'stages' | 'game';
export type ModalKind = 'none' | 'sign' | 'result' | 'codex' | 'pause' | 'pause-info' | 'settings' | 'confirm-restart';

export const $ = (id: string) => document.getElementById(id)!;
