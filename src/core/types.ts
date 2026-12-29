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

/** 灵签场地持续伤害（液态火 / 内在浪潮 / 冰雾等），与反应 DoT 独立并存。 */
export interface EnemyFieldDot {
  element: string;
  dps: number;
  timer: number;
  tick: number;
  source: string;
}

/** 单个减速来源：按来源类型幂等覆盖，避免每帧光环叠加导致无限递减。 */
export interface EnemySlowSource {
  slow: number;
  timer: number;
}

/** 敌人控制抗性与边际递减运行时状态；普通敌人使用 defaultControlState() 保持原手感。 */
export interface EnemyControlState {
  tier: 'mini' | 'major' | null;
  hardDurationMul: number;
  hardDurationCap: number;
  immuneSec: number;
  immuneTimer: number;
  minSpeedFactor: number;
  knockbackMul: number;
  /** 连续硬控次数，用于递减阶梯索引。 */
  ccStreak: number;
  /** 脱离硬控后的逐层恢复计时。 */
  ccDecayTimer: number;
  slowSources: Map<string, EnemySlowSource>;
  knockStreak: number;
  knockDecayTimer: number;
  /** 嗔雷蛰霆层数与无命中过期计时。 */
  electroStacks: number;
  electroStackTimer: number;
}

/** 普通敌人默认控制状态：无递减、无免控窗、最低移速 10%、击退不衰减。 */
export function defaultControlState(): EnemyControlState {
  return {
    tier: null, hardDurationMul: 1, hardDurationCap: Infinity, immuneSec: 0, immuneTimer: 0,
    minSpeedFactor: 0.1, knockbackMul: 1, ccStreak: 0, ccDecayTimer: 0,
    slowSources: new Map(), knockStreak: 0, knockDecayTimer: 0,
    electroStacks: 0, electroStackTimer: 0,
  };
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
  /** 首领档位：mini 小首领 / major 大首领 / null 普通敌人。 */
  bossTier: 'mini' | 'major' | null;
  /** 无限模式精英槽位标记；仅用于视觉体型与标识，不影响核心数值。 */
  elite: boolean;
  /** 小首领复用的基础敌人原型 id（渲染用）。 */
  visualOf?: string;
  pathIndex: number;
  segT: number;
  progress: number;
  x: number;
  y: number;
  auras: Map<string, number>;
  frozenTimer: number;
  bindTimer: number;
  slowFactor: number;
  /** 飞雪减速剩余时长，到期恢复 slowFactor。 */
  slowTimer: number;
  /** 首领控制抗性与边际递减状态。 */
  control: EnemyControlState;
  /** 清净：全元素抗性降低比例与剩余时长。 */
  allResDown: number;
  allResTimer: number;
  /** 风啸：风抗降低叠层（≤3）与剩余时长。 */
  anemoResStacks: number;
  anemoResTimer: number;
  /** 灵签场地持续伤害列表。 */
  fieldDots: EnemyFieldDot[];
  physResistDown: number;
  physResistTimer: number;
  dotTimer: number;
  dotInterval: number;
  /** 感电跳伤周期（来自 reactions.json 的 tick），可选以兼容既有测试 fixture。 */
  dotTick?: number;
  dotDps: number;
  dotElement: string;
  healTimer: number;
  healRatio: number;
  healInterval: number;
  healDuration: number;
  healRadius: number;
  /** 治疗光环剩余时长（秒），渲染层据此绘制跟随萨满的光环。 */
  healAuraTimer: number;
  /** 浮字节拍计时（秒）与节拍内累计实际回复生命。 */
  healFloatTimer: number;
  healFloatAccum: number;
  regenPerSec: number;
  defAdd: number;
  markTimer: number;
  markBonus: number;
  /** 集中机关多来源标记：不同机关分别计时与叠加，同机关刷新不重复累加。 */
  markSources?: Array<{ towerId: number; timer: number; bonus: number }>;
  /** 短时伤害浮字合并窗口（秒）：同敌窗口内多次跳伤合并为一个数字，伤害仍逐跳结算。 */
  floatTimer?: number;
  /** 浮字窗口内累计的实际伤害。 */
  floatAccum?: number;
  /** 浮字窗口内最近一次伤害的元素色。 */
  floatElement?: string;
  /** 护盾「盾」字节流计时（秒），避免高频小伤害逐次刷字。 */
  shieldFloatTimer?: number;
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
  /** 下一次生效的剩余静默冷却（秒）；仅长 CD 控制/爆发机关在生效后进入静默。 */
  cooldown: number;
  /** 本次静默的总冷却时长（秒）；>0 表示处于静默状态，供渲染显示进度与倒计时。 */
  cooldownMax: number;
  facing: number;
  pulseTimer: number;
  /** 蓄雷：命中后自身攻击力加成叠层与计时。 */
  chargeStacks: number;
  chargeTimer: number;
  /** 歌扇萦风：不攻击时的蓄力层与计时，攻击后清零。 */
  idleChargeStacks: number;
  idleChargeTimer: number;
  /** 滚雷机关：追踪能量团连续蓄能时间与伤害倍率。 */
  orbCharge: number;
  /** 云雷布泽：按命中敌人数叠加的精通层数与持续时间。 */
  thunderMasteryStacks: number;
  thunderMasteryTimer: number;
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
  kind: 'bolt' | 'arrow' | 'ice' | 'fan' | 'blade' | 'bubble' | 'orb' | 'instant';
  /** 追踪目标（兴波水泡 / 滚雷能量团），0 表示直线弹道。 */
  targetId: number;
  /** 发射时基础攻击力，用于命中派生霜爆/爆弹/液态火等二次伤害。 */
  atk: number;
  /** 已飞行时长，用于混沌能量团体积与速度成长。 */
  age: number;
  /** 仅在开火时已按扇面结算伤害，弹道只作视觉表现（大风刃）。 */
  visualOnly?: boolean;
  alive: boolean;
}

export interface RuntimeEffect {
  id: number;
  kind:
    | 'hit' | 'reaction' | 'explosion' | 'aura' | 'text' | 'skill'
    | 'muzzle' | 'beam' | 'burst' | 'vortex' | 'lightning' | 'eruption'
    | 'vine' | 'wave' | 'link' | 'ringPulse'
    // 机关专属攻击表现（无靶心圆环）：火焰灼烧 / 电弧 / 冰雾 / 水波纹 / 绿色风 /
    // 绳索 / 光幕墙 / 炸弹爆炸 / 玄名向上增益箭头 / 善利货币回吸 / 物理火星 / 水流喷射 / 符印
    | 'flame' | 'arc' | 'frost' | 'ripple' | 'gust' | 'rope' | 'barrier'
    | 'bomb' | 'fieldBuff' | 'collect' | 'spark' | 'jet' | 'rune'
    | 'coreRestore'
    // 灵签强化态专属表现：天降热焰弹/液态火/霜灭矢/冰雾/大风刃/水爆/神霄雷/内在浪潮
    | 'meteorFire' | 'liquidFire' | 'frostBolt' | 'frostMist' | 'windBlade'
    | 'waterBurst' | 'divineThunder' | 'innerTideBurst';
  x: number;
  y: number;
  /** 连线类特效终点坐标（beam / link）。 */
  x2?: number;
  y2?: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  element: string;
  label?: string;
  /** 质变灵签触发的强化样式标记。 */
  upgraded?: boolean;
}

/** 地面/附着持续区域场（液态火 / 冰雾 / 内在浪潮）：按 60Hz 固定步长对区域内所有敌人结算伤害。 */
export interface RuntimeZone {
  id: number;
  kind: 'liquidFire' | 'iceMist' | 'innerTide';
  x: number;
  y: number;
  radius: number;
  element: 'pyro' | 'cryo' | 'hydro';
  /** 每次跳伤伤害（非 DPS）。 */
  tickDamage: number;
  /** 剩余总时长与初始时长（用于淡入淡出）。 */
  timer: number;
  maxTimer: number;
  /** 距下次跳伤的剩余秒数。 */
  tickTimer: number;
  tick: number;
  upgraded: boolean;
  /** 生成该区域场的机关 id；同机关同类型重复触发时刷新而非叠加。 */
  ownerTowerId?: number;
  /** 内在浪潮附着的敌人 id；存活时随敌人移动，并在内爆时结算范围伤害。 */
  followEnemyId?: number;
}

export interface PendingSpawn {
  at: number;
  enemyId: string;
  pathIndex: number;
  hpMul: number;
  talents: string[];
  /** 首领档位；普通敌人省略。 */
  bossTier?: 'mini' | 'major';
  /** 控制免疫档位；剧情最终波与错峰额外大首领用此字段标记。 */
  controlTier?: 'mini' | 'major';
  /** 精英槽位标记；普通敌人省略。 */
  elite?: boolean;
  /** 覆盖默认护盾比例（maxHp × 0.5）。 */
  shieldRatio?: number;
  /** 漏怪时额外扣除的完整值。 */
  leakDamage?: number;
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
  /** 地面持续区域场（液态火 / 冰雾），供渲染层逐帧绘制。 */
  zones: RuntimeZone[];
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
    | 'phase' | 'spawn' | 'attack' | 'hit' | 'kill' | 'leak' | 'build' | 'remove' | 'replace'
    | 'sign' | 'reaction' | 'skill' | 'result' | 'message' | 'reroll' | 'focus';
  text?: string;
  value?: number;
  x?: number;
  y?: number;
  element?: string;
  /** 发射机关 ID（attack 事件）或反应 ID（reaction 事件）。 */
  tower?: string;
  reaction?: string;
  /** 命中细分：normal / heavy / shieldBreak / magic。 */
  reason?: string;
  bossTier?: 'mini' | 'major';
  elite?: boolean;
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
    coreRestore: number;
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
    /** 灵签·巧用（ling_60）提供的善利光环额外减速比例。 */
    collectSlowAdd: number;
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
