import { assetUrl } from '../shared/assetUrl';

/** 官方透明精灵路径（11 机关棋子 + 4 签类徽记 + 7 元素图标）。 */
const TOWER_ICON: Record<string, string> = {
  water: '01', fire: '02', thunder: '03', wind: '04', ice: '05', bow: '06',
  collect: '07', bind: '08', repel: '09', mine: '10', amplify: '11',
};

export const towerIcon = (id: string) => assetUrl(`/assets/official/sprites/tower-${TOWER_ICON[id] ?? '01'}.png`);
export const signIcon = (type: string) => assetUrl(`/assets/official/sprites/sign-${type}.png`);
export const elementIcon = (id: string) => assetUrl(`/assets/official/sprites/element-${id}.png`);

export const CLOSE_ICON = '<button class="modal-close" id="modal-close" aria-label="关闭" data-tip="关闭">✕</button>';

/** 设置与图鉴弹窗选项卡的图标 + 文字组合图标。 */
export const TAB_ICON: Record<string, string> = {
  general: '<svg class="tab-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="2.2" fill="#fffdf6"/><circle cx="15" cy="12" r="2.2" fill="#fffdf6"/><circle cx="11" cy="17" r="2.2" fill="#fffdf6"/></svg>',
  audio: '<svg class="tab-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
  tower: '<svg class="tab-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l6 3v5c0 4-2.6 7.4-6 10-3.4-2.6-6-6-6-10V6z"/><path d="M12 8v7M9 11h6"/></svg>',
  enemy: '<svg class="tab-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 10a7 7 0 0 1 14 0v5a3 3 0 0 1-3 3h-1l-2-2-2 2H8a3 3 0 0 1-3-3z"/><circle cx="9.5" cy="11" r="1.2" fill="currentColor" stroke="none"/><circle cx="14.5" cy="11" r="1.2" fill="currentColor" stroke="none"/></svg>',
  sign: '<svg class="tab-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a2 2 0 0 1 2 2v14l-4-2-4 2-4-2-4 2V5a2 2 0 0 1 2-2z"/><path d="M9 8h6M9 12h6"/></svg>',
  info: '<svg class="tab-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="8" r="1" fill="currentColor" stroke="none"/></svg>',
};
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
export type ModalKind = 'none' | 'sign' | 'result' | 'codex' | 'pause' | 'settings' | 'confirm-restart' | 'debug-sign' | 'debug-enemy';

/** 灵签经验条随进度渐变的配色与光环强度。 */
export interface SignXpAppearance {
  fillTop: string;
  fillBottom: string;
  halo: string;
  haloStrong: string;
  glowSize: number;
  tier: number;
}

type Rgb = readonly [number, number, number];
interface XpStop {
  at: number;
  top: Rgb;
  bottom: Rgb;
  halo: Rgb;
}

/** 石灰 → 琥珀 → 鎏金 → 辉金，经验越接近阈值越黄、光环越强。 */
const XP_COLOR_STOPS: readonly XpStop[] = [
  { at: 0, top: [204, 196, 184], bottom: [134, 127, 117], halo: [186, 166, 136] },
  { at: 0.35, top: [244, 200, 108], bottom: [196, 139, 62], halo: [242, 174, 66] },
  { at: 0.7, top: [255, 224, 106], bottom: [236, 160, 36], halo: [255, 200, 56] },
  { at: 1, top: [255, 246, 174], bottom: [252, 188, 42], halo: [255, 222, 92] },
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t),
];
const rgb = (c: Rgb) => `rgb(${c.map(Math.round).join(', ')})`;
const rgba = (c: Rgb, a: number) => `rgba(${c.map(Math.round).join(', ')}, ${a.toFixed(3)})`;

/** 按 0~1 经验比例计算充能木牌的填充色、签徽色与光环强度。 */
export function signXpAppearance(ratio: number): SignXpAppearance {
  const t = Math.max(0, Math.min(1, ratio));
  let i = 0;
  while (i < XP_COLOR_STOPS.length - 2 && t > XP_COLOR_STOPS[i + 1].at) i++;
  const a = XP_COLOR_STOPS[i];
  const b = XP_COLOR_STOPS[i + 1];
  const k = (t - a.at) / (b.at - a.at);
  const top = lerpRgb(a.top, b.top, k);
  const bottom = lerpRgb(a.bottom, b.bottom, k);
  const halo = lerpRgb(a.halo, b.halo, k);
  const haloAlpha = 0.08 + 0.48 * Math.pow(t, 1.35);
  return {
    fillTop: rgb(top),
    fillBottom: rgb(bottom),
    halo: rgba(halo, haloAlpha),
    haloStrong: rgba(halo, Math.min(0.92, haloAlpha * 1.75)),
    glowSize: Math.round(6 + 22 * t),
    tier: t >= 0.85 ? 3 : t >= 0.55 ? 2 : t >= 0.25 ? 1 : 0,
  };
}

export const $ = (id: string) => document.getElementById(id)!;
