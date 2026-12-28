/** 目录数据强类型定义：与 data/catalog/*.json 一一对应，修改数据表时同步此处。 */

export type SignType = 'yong' | 'miao' | 'gui' | 'ling';
export type SignQuality = '白' | '蓝' | '橙';
export type SignTarget =
  | 'all' | 'core' | 'sign' | 'economy' | 'draw'
  | 'attackTower' | 'elementTower' | 'amplify' | 'reaction'
  | 'water' | 'fire' | 'ice' | 'wind' | 'thunder' | 'bow'
  | 'collect' | 'bind' | 'repel' | 'mine';

export interface CatalogMeta {
  name: string;
  version: string;
  source: string;
  total?: number;
  counts?: Record<string, number>;
  qualityMap?: Record<string, string>;
  groupTowers?: Record<string, string>;
  notes?: string[];
  baseAttack?: number;
  combatDamageScale?: number;
  grid?: { cols: number; rows: number; cellPx: number };
  extensionGuide?: string;
}

export interface SignEntry {
  id: string;
  no: number;
  type: SignType;
  name: string;
  quality: SignQuality;
  cost: number;
  costNote?: string;
  unlockLv: number;
  target: SignTarget;
  effect: string;
  repeatable: boolean;
  gui?: boolean;
}

export interface SignsCatalog {
  meta: CatalogMeta;
  signs: SignEntry[];
}

export type TowerCategory = 'attack' | 'support' | 'control' | 'burst';
export type TowerElement =
  | 'hydro' | 'pyro' | 'electro' | 'anemo' | 'cryo' | 'physical' | 'none';
export type TowerProjectile = 'instant' | 'projectile' | 'fan' | 'aura' | 'trigger';

export interface TowerEntry {
  id: string;
  name: string;
  category: TowerCategory;
  element: TowerElement;
  cost: number;
  damageRatio?: number;
  interval?: number;
  range: number;
  projectile: TowerProjectile;
  splash?: number;
  auraSlow?: number;
  /** 兼容旧表字段；击杀回点以 pointsOnKill 为准。 */
  auraPoints?: number;
  /** 善利范围内敌人被击败时额外发放的奇术点（不叠加）。 */
  pointsOnKill?: number;
  /** 风机关开火时扇面击退基础距离（像素）。 */
  knockbackPx?: number;
  /** 每叠风刃强化增加的击退距离（像素）。 */
  knockbackStep?: number;
  /** 风机关击退距离上限（像素）。 */
  knockbackCap?: number;
  auraAtkBonus?: number;
  bindDuration?: number;
  stackable?: boolean;
  consumable?: boolean;
  rotatable: boolean;
  blockedByTerrain?: boolean;
  unlockLv: number;
  desc: string;
}

export interface TowersCatalog {
  meta: CatalogMeta;
  towers: TowerEntry[];
}

export type GridPoint = [number, number];

export interface MapEntry {
  id: string;
  name: string;
  entrances: number;
  paths: GridPoint[][];
  pads: GridPoint[];
  interactiveDevices: unknown[];
}

export interface StageEntry {
  stage: number;
  map: string;
  rounds: number;
  boss: string;
  extraBoss?: string;
  banCount: number;
  hpMul: number;
  mirrorX: boolean;
  desc: string;
}

export interface MapsCatalog {
  meta: CatalogMeta;
  maps: MapEntry[];
  stages: StageEntry[];
}

export interface EnemyEntry {
  id: string;
  name: string;
  hp: number;
  speed: number;
  radius: number;
  shield: string | null;
  points: number;
  talent?: string;
  healInterval?: number;
  healRatio?: number;
  boss?: boolean;
  /** 击杀发放的局内灵签经验（不随波次强度放大）。 */
  signExp?: number;
  tags: string[];
}

export interface TalentEntry {
  id: string;
  name: string;
  desc: string;
  mod: Record<string, number>;
}

export interface EnemiesCatalog {
  meta: CatalogMeta;
  enemies: EnemyEntry[];
  talents: TalentEntry[];
  shieldWeakness: Record<string, string[]>;
}

export interface ReactionEntry {
  id: string;
  name: string;
  pair: string[];
  multiplier?: number;
  ratio?: number;
  duration?: number;
  tick?: number;
  splash?: number;
  physResistDown?: number;
  type: 'amplify' | 'transformative' | 'dot' | 'debuff' | 'control' | 'spread';
  signRef?: string[];
}

export interface ReactionsCatalog {
  meta: CatalogMeta;
  elements: string[];
  auraDuration: number;
  reactions: ReactionEntry[];
}

export interface ProgressionEntry {
  lv: number;
  coreHp: number;
  startPoints: number;
  signCount: number;
  /** 原作考据字段；v2.0 起弃用，刷新次数由 freeRerollsPerPick 控制。 */
  freeRerolls: number;
  luck: string;
}

export interface ChallengeEntry {
  id: string;
  desc: string;
  exp: number;
}

export interface ShopEntry {
  item: string;
  price: number;
  limit: number;
}

export interface EndlessConfig {
  enabled: boolean;
  waveFormula: string;
  softCaps: {
    towerAtkLevel: { diminishAfter: number; diminishFactor: number };
    signStacks: { diminishAfter: number; diminishFactor: number };
    maxEntities: { enemies: number; projectiles: number; effects: number };
    maxTowers: number;
  };
  scoreFormula: string;
  notes: string;
}

export interface SignXpCurve {
  /** 第 1 次经验选签阈值。 */
  base: number;
  /** 每次选签的线性增量。 */
  linear: number;
  /** 每次选签的二次项系数。 */
  quadratic: number;
}

export interface ProgressionCatalog {
  meta: CatalogMeta;
  progression: ProgressionEntry[];
  expPerLevel: number;
  totalExp: number;
  /** 第 1 次付费刷新单价。 */
  rerollCost: number;
  /** 每次付费刷新的递增步长（第 n 次付费 = rerollStep * n，受 miao_8 折扣）。 */
  rerollStep: number;
  /** 每次打开选签弹窗赠送的免费刷新次数。 */
  freeRerollsPerPick: number;
  /** 局内灵签经验阈值曲线。 */
  signXpCurve: SignXpCurve;
  challenges: ChallengeEntry[];
  shop: ShopEntry[];
  'endlessMode预留': EndlessConfig;
}

export interface Catalog {
  signs: SignsCatalog;
  towers: TowersCatalog;
  maps: MapsCatalog;
  enemies: EnemiesCatalog;
  reactions: ReactionsCatalog;
  progression: ProgressionCatalog;
}
