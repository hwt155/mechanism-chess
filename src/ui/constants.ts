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
