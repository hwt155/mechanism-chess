/** 元素、机关、反应配色与官方元素图标 ID 映射。 */
export const ELEMENT_COLOR: Record<string, number> = {
  hydro: 0x3898ff, pyro: 0xff6b3d, cryo: 0x7fe3ff, electro: 0xb07bff,
  anemo: 0x5fe0b0, geo: 0xe6b84c, physical: 0xd8dee9, none: 0x8fa9e8,
  water: 0x3898ff, fire: 0xff6b3d, ice: 0x7fe3ff, thunder: 0xb07bff,
  wind: 0x5fe0b0, bow: 0xd8dee9, shield: 0xffd166, points: 0xffd166, recovery: 0x79cc4b,
  vaporize: 0xff9a4d, melt: 0xffc98a, overload: 0xff7a3d,
  electroCharged: 0x9ad8ff, superconduct: 0xb39bff, freeze: 0x8ee8ff, swirl: 0x78e6c0,
};

export const REACTION_COLOR: Record<string, number> = {
  vaporize: 0xff9a4d, melt: 0xffd08a, overload: 0xff6a3d,
  electroCharged: 0x8ad4ff, superconduct: 0xb48cff, freeze: 0x8ee8ff, swirl: 0x6ee5b8,
};

export const REACTION_ELEMENT_ICON: Record<string, string> = {
  vaporize: 'pyro', melt: 'pyro', overload: 'electro',
  electroCharged: 'electro', superconduct: 'cryo', freeze: 'cryo', swirl: 'anemo',
};

export const ELEMENT_GLYPH: Record<string, string> = {
  hydro: '水', pyro: '火', cryo: '冰', electro: '雷', anemo: '风', geo: '岩', physical: '物',
};

/** 官方透明背景机关棋子（官网「奇术机关」图顺序）。 */
export const TOWER_ICON: Record<string, string> = {
  water: '01', fire: '02', thunder: '03', wind: '04', ice: '05', bow: '06',
  collect: '07', bind: '08', repel: '09', mine: '10', amplify: '11',
};

export const ELEMENT_ICON_ID: Record<string, string> = {
  hydro: 'hydro', pyro: 'pyro', cryo: 'cryo', electro: 'electro',
  anemo: 'anemo', geo: 'geo', physical: 'physical',
  water: 'hydro', fire: 'pyro', ice: 'cryo', thunder: 'electro', wind: 'anemo', bow: 'physical',
};
