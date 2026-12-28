import type {
  SignEntry,
  TowerEntry,
  EnemyEntry,
  StageEntry,
  MapEntry,
  ReactionEntry,
  TalentEntry,
} from '../data/schema';

export type GamePhase = 'menu' | 'prep' | 'battle' | 'sign' | 'result';
export interface Vec2 { x: number; y: number }

export interface ShieldState {
  element: string;
  hp: number;
  maxHp: number;
}

export interface RuntimeEnemy {
  id: number;
  defId: string;
  name: string;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  shield: ShieldState | null;
  points: number;
  /** 击杀该敌人发放的局内灵签经验。 */
  signExp: number;
  boss: boolean;
  pathIndex: number;
  segT: number;
  progress: number;
  x: number;
  y: number;
  auras: Map<string, number>;
  frozenTimer: number;
  bindTimer: number;
  slowFactor: number;
  physResistDown: number;
  physResistTimer: number;
  dotTimer: number;
  dotInterval: number;
  dotDps: number;
  dotElement: string;
  healTimer: number;
  healRatio: number;
  regenPerSec: number;
  defAdd: number;
  markTimer: number;
  markBonus: number;
  defDownTimer: number;
  defDown: number;
  coreDamageAdd: number;
  shieldMul: number;
  talents: string[];
  alive: boolean;
  reachedCore: boolean;
}

export interface RuntimeTower {
  id: number;
  defId: string;
  x: number;
  y: number;
  rotation: number;
  cooldown: number;
  facing: number;
  pulseTimer: number;
}

export interface RuntimeProjectile {
  id: number;
  towerId: number;
  element: string;
  damage: number;
  mastery: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  splash: number;
  rotatable: boolean;
  fanAngle: number;
  life: number;
  kind: 'bolt' | 'arrow' | 'ice' | 'fan' | 'instant';
  alive: boolean;
}

export interface RuntimeEffect {
  id: number;
  kind: 'hit' | 'reaction' | 'explosion' | 'aura' | 'text' | 'skill';
  x: number;
  y: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  element: string;
  label?: string;
}

export interface PendingSpawn {
  at: number;
  enemyId: string;
  pathIndex: number;
  hpMul: number;
  talents: string[];
}

export interface SignChoice {
  sign: SignEntry;
  gui?: SignEntry;
  cost: number;
  banned: boolean;
}

export interface GameStats {
  kills: number;
  pointsEarned: number;
  pointsSpent: number;
  guiPicked: number;
  yongPicked: number;
  premiumPicked: number;
  coreLoss: number;
  roundsCleared: number;
  elapsed: number;
}

export interface GameSnapshot {
  phase: GamePhase;
  stage: number;
  endless: boolean;
  wave: number;
  totalRounds: number;
  coreHp: number;
  maxCoreHp: number;
  points: number;
  level: number;
  towers: RuntimeTower[];
  enemies: RuntimeEnemy[];
  projectiles: RuntimeProjectile[];
  effects: RuntimeEffect[];
  selectedSigns: SignEntry[];
  signChoices: SignChoice[];
  bannedElements: string[];
  /** 本次选签弹窗剩余免费刷新次数（0 或 1）。 */
  freeRerolls: number;
  /** 本次选签弹窗下一次付费刷新价格（奇术点）。 */
  rerollCost: number;
  /** 已累计付费刷新次数，用于递增计价。 */
  paidRerollCount: number;
  /** 局内灵签经验值与当前阈值。 */
  signXp: number;
  signXpThreshold: number;
  /** 经验满后待领取的选签机会数。 */
  pendingSignPicks: number;
  /** 当前选签弹窗来源：wave 为波次固定选签，xp 为经验触发选签。 */
  signPickSource: 'wave' | 'xp' | null;
  activeSkill: string | null;
  skillCooldowns: Record<string, number>;
  /** 玩家手动点击锁定的集火目标；null 表示按默认策略（血量最少）索敌。 */
  focusEnemyId: number | null;
  /** 默认索敌策略，当前固定为「血量最少」，预留后续扩展。 */
  targetPriority: 'lowestHp';
  autoStartTimer: number;
  stats: GameStats;
  result?: 'win' | 'lose';
}

export interface GameEvent {
  type:
    | 'phase' | 'spawn' | 'kill' | 'leak' | 'build' | 'remove' | 'replace'
    | 'sign' | 'reaction' | 'skill' | 'result' | 'message' | 'reroll' | 'focus';
  text?: string;
  value?: number;
  x?: number;
  y?: number;
  element?: string;
}

export type ModifierKind =
  | 'stat' | 'behavior' | 'economy' | 'core' | 'draw' | 'reaction' | 'trigger' | 'custom';

export interface Modifier {
  id: string;
  signId: string;
  kind: ModifierKind;
  scope: 'all' | 'tower' | 'element' | 'reaction';
  target?: string;
  stat?: string;
  op?: 'add' | 'mul' | 'set';
  value?: number;
  data?: Record<string, unknown>;
}

export interface TowerAggregate {
  atkLevel: number;
  masteryLevel: number;
  attackSpeedMul: number;
  rangeAdd: number;
  atkMul: number;
  behavior?: string;
  behaviors?: Set<string>;
  /** 行为叠层计数（同名行为签被重复选取的次数），用于击退强度等随叠层变化的效果。 */
  behaviorStacks?: Record<string, number>;
  auraBonus: number;
}

export interface AggregateStats {
  revision: number;
  global: {
    atkLevel: number;
    masteryLevel: number;
    attackSpeedMul: number;
    rangeAdd: number;
    atkMul: number;
    killPointsMul: number;
    roundEndPoints: number;
    startPointsAdd: number;
    coreHpAdd: number;
    coreDamageReduce: number;
    signCountAdd: number;
    freeRerollsAdd: number;
    rerollCostMul: number;
    qualityBonus: number;
    guiAll: boolean;
    guiCostHalf: boolean;
    enemyHpMul: number;
    enemyDefAdd: number;
    leakDamageAdd: number;
    collectBonus: number;
    amplifyBonus: number;
    skillCooldownMul: number;
    skillRadiusAdd: number;
  };
  towers: Record<string, TowerAggregate>;
  reactions: Record<string, { multiplierAdd: number; ratioAdd: number; bonusDamage: number }>;
  activeTriggers: Modifier[];
}

export interface CatalogRefs {
  towerById: Map<string, TowerEntry>;
  enemyById: Map<string, EnemyEntry>;
  mapById: Map<string, MapEntry>;
  stageByNo: Map<number, StageEntry>;
  reactionById: Map<string, ReactionEntry>;
  talentById: Map<string, TalentEntry>;
  signById: Map<string, SignEntry>;
}
