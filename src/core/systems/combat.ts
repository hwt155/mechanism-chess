import type { Catalog, ControlResistConfig, EnemyEntry, TowerEntry } from '../../data/schema';
import { DEFAULT_VARIANT_RULES, type VariantRules } from '../variant';
import type {
  AggregateStats, GameEvent, RuntimeEffect, RuntimeEnemy,
  RuntimeProjectile, RuntimeTower, RuntimeZone, ShieldState, TowerAggregate,
} from '../types';
import { SpatialHash } from './spatialHash';
import { ReactionSystem } from './reactions';
import { advanceAlongPath, updateEnemies } from './motion';
import { applyHardControl, applyKnockback, applySlow, applyThunderBind } from './control';
import { selectSecondaryTarget, selectTarget } from './targeting';

/** 圆形地形阻挡体（供岩造物 / 地形扩展；当前地图为空数组）。 */
export interface TerrainBlock { x: number; y: number; r: number }

/** 修复灵签使绊缚/诡雷复用时的静默冷却（秒）。 */
const REPAIR_SILENCE_SEC = 15;

/** 风住尘香扇形攻击半角（与扇面预览、击退、fanAngle=0.9 一致）。 */
const WIND_FAN_HALF_ANGLE = 0.45;

/** 同时存在的地面/附着区域场软上限，防止叠签与多机关导致帧成本无界增长。 */
const MAX_ZONES = 20;

/** 同时存在的战斗特效软上限；超出时优先淘汰最旧的伤害浮字。 */
const MAX_EFFECTS = 180;

/** 同敌短时跳伤合并窗口（秒）：仅合并显示数字，不合并伤害结算。 */
const DAMAGE_TEXT_WINDOW = 0.22;

/** 创建或刷新持续区域场的参数。 */
interface ZoneSpec {
  kind: RuntimeZone['kind'];
  x: number;
  y: number;
  radius: number;
  tickDamage: number;
  timer: number;
  tick: number;
  upgraded: boolean;
  ownerTowerId?: number;
  followEnemyId?: number;
}

/** 从射程内敌人中筛出位于机关朝向扇面内的目标。 */
function inFanSector(
  enemies: RuntimeEnemy[], x: number, y: number, angle: number, halfAngle: number,
): RuntimeEnemy[] {
  return enemies.filter((e) => {
    const dir = Math.atan2(e.y - y, e.x - x) - angle;
    return Math.abs(Math.atan2(Math.sin(dir), Math.cos(dir))) <= halfAngle;
  });
}

/** 触发后进入静默并记录总冷却时长，供渲染显示倒计时。 */
function enterSilence(t: RuntimeTower, seconds: number): void {
  t.cooldown = seconds;
  t.cooldownMax = seconds;
}

/** 元素对应的专属命中表现类型，替代通用靶心圆环。 */
function elementFxKind(element: string): RuntimeEffect['kind'] {
  switch (element) {
    case 'pyro': return 'flame';
    case 'electro': return 'arc';
    case 'cryo': return 'frost';
    case 'hydro': return 'ripple';
    case 'anemo': return 'gust';
    default: return 'spark';
  }
}

/** 单次命中附带的发射机关上下文，用于派生霜爆/爆弹/液态火等二次伤害。 */
interface HitMeta {
  atk: number;
  behaviors: Set<string>;
  stacks: Record<string, number>;
  defId: string;
  towerId: number;
}

export interface CombatContext {
  enemies: RuntimeEnemy[];
  towers: RuntimeTower[];
  projectiles: RuntimeProjectile[];
  effects: RuntimeEffect[];
  /** 地面持续区域场（液态火/冰雾），由 60Hz 固定步长推进。 */
  zones: RuntimeZone[];
  stats: AggregateStats;
  paths: number[][][];
  cellPx: number;
  /** 玩家手动集火目标；射程内存在时优先攻击它。 */
  focusEnemyId: number | null;
  /** 当前变体规则（反应 / 护盾 / 主动战技开关）。 */
  rules: VariantRules;
  /** 首领控制抗性与边际递减配置。 */
  control: ControlResistConfig;
  /** 可选地形阻挡体；实体弹道（火/冰/弩）命中时销毁，天降热焰弹无视。 */
  terrainBlocks?: TerrainBlock[];
  emit: (e: GameEvent) => void;
  onKill: (enemy: RuntimeEnemy) => void;
  onLeak: (enemy: RuntimeEnemy) => void;
  damage?: (enemy: RuntimeEnemy, raw: number, element: string, allowReactionBonus?: boolean) => void;
  nextId: () => number;
}

export function computeTowerAttack(def: TowerEntry, stats: AggregateStats, baseAttack = 1600): number {
  const agg = stats.towers[def.id] ?? stats.global;
  const base = baseAttack * (def.damageRatio ?? 0) * (1 + agg.atkLevel * 0.20)
    * (1 + agg.masteryLevel * 0.05) * Math.max(0.05, agg.atkMul);
  return Math.round(base);
}

export function computeTowerRange(def: TowerEntry, stats: AggregateStats): number {
  const agg = stats.towers[def.id] ?? stats.global;
  return def.range + agg.rangeAdd;
}

export class CombatSystem {
  readonly enemyHash = new SpatialHash<RuntimeEnemy>(80);
  readonly reaction: ReactionSystem;
  private queryBuf: RuntimeEnemy[] = [];
  private knockbackBuf: RuntimeEnemy[] = [];
  private attackBase: number;
  private triggerSet = new Set<string>();
  private triggerValues = new Map<string, number>();
  private enemyDefs: Map<string, EnemyEntry>;
  /** 确定性表现节拍计数，避免固定步长逻辑帧引入随机量。 */
  private auraTick = 0;

  constructor(readonly catalog: Catalog, rules: VariantRules = DEFAULT_VARIANT_RULES) {
    this.reaction = new ReactionSystem(catalog, rules);
    this.attackBase = (catalog.towers.meta.baseAttack ?? 10000) * (catalog.towers.meta.combatDamageScale ?? 1);
    this.enemyDefs = new Map(catalog.enemies.enemies.map((d) => [d.id, d]));
  }

  private towerDef(id: string): TowerEntry | undefined {
    return this.catalog.towers.towers.find((d) => d.id === id);
  }

  /** 按 enemies.json 的 tags 判定小型敌人（灵签·兴波禁锢范围）。 */
  private isSmallEnemy(e: RuntimeEnemy): boolean {
    return this.enemyDefs.get(e.defId)?.tags.includes('small') ?? false;
  }

  private attackOf(def: TowerEntry, stats: AggregateStats): number {
    return computeTowerAttack(def, stats, this.attackBase);
  }

  /** 取发射机关的签名行为与叠层，用于命中时派生效果。 */
  private metaFor(towerId: number, ctx: CombatContext): HitMeta | null {
    const t = ctx.towers.find((x) => x.id === towerId);
    if (!t) return null;
    const agg = ctx.stats.towers[t.defId];
    return {
      atk: this.attackOf(this.towerDef(t.defId)!, ctx.stats),
      behaviors: agg?.behaviors ?? new Set<string>(),
      stacks: agg?.behaviorStacks ?? {},
      defId: t.defId,
      towerId: t.id,
    };
  }

  /** 特效淘汰环形游标：避免每次超限都从数组头部全量扫描。 */
  private effectCursor = 0;

  private effect(ctx: CombatContext, e: Omit<RuntimeEffect, 'id'>): void {
    if (ctx.effects.length >= MAX_EFFECTS) {
      const len = ctx.effects.length;
      let idx = -1;
      for (let n = 0; n < len; n++) {
        const i = (this.effectCursor + n) % len;
        if (ctx.effects[i].kind === 'text') { idx = i; break; }
      }
      if (idx < 0) idx = this.effectCursor % len;
      ctx.effects.splice(idx, 1);
      this.effectCursor = idx;
    }
    ctx.effects.push({ id: ctx.nextId(), ...e });
  }

  /** 同敌短时跳伤累加：窗口内只弹出一个合并数字，伤害结算仍逐跳进行。 */
  private queueDamageText(
    e: RuntimeEnemy, dealt: number, element: string, ctx: CombatContext,
  ): void {
    if (dealt <= 0) return;
    // 累加原始小数伤害，弹出时统一取整，避免逐跳取整造成合并数字与总扣血差 1
    e.floatAccum = (e.floatAccum ?? 0) + dealt;
    e.floatElement = element;
    if (!e.alive) {
      this.pushDamageText(e, ctx);
      return;
    }
    if ((e.floatTimer ?? 0) <= 0) e.floatTimer = DAMAGE_TEXT_WINDOW;
  }

  /** 弹出单个敌人窗口内累计的伤害浮字并清零状态。 */
  private pushDamageText(e: RuntimeEnemy, ctx: CombatContext): void {
    const amount = Math.round(e.floatAccum ?? 0);
    if (amount > 0) {
      this.effect(ctx, {
        kind: 'text', x: e.x, y: e.y - 18, radius: 0,
        ttl: 0.6, maxTtl: 0.6, element: e.floatElement || 'physical', label: `-${amount}`,
      });
    }
    e.floatAccum = 0;
    e.floatTimer = 0;
    e.floatElement = '';
  }

  /** 60Hz 推进跳伤浮字窗口，到期输出合并数字。 */
  private flushDamageText(dt: number, ctx: CombatContext): void {
    for (const e of ctx.enemies) {
      if (!e.alive) continue;
      if ((e.shieldFloatTimer ?? 0) > 0) e.shieldFloatTimer = (e.shieldFloatTimer ?? 0) - dt;
      if ((e.floatTimer ?? 0) <= 0) continue;
      e.floatTimer = (e.floatTimer ?? 0) - dt;
      if ((e.floatTimer ?? 0) <= 1e-9) this.pushDamageText(e, ctx);
    }
  }

  step(dt: number, ctx: CombatContext): void {
    this.auraTick++;
    this.triggerSet.clear();
    this.triggerValues.clear();
    for (const m of ctx.stats.activeTriggers) {
      if (m.stat) {
        this.triggerSet.add(m.stat);
        if (m.value !== undefined) this.triggerValues.set(m.stat, m.value);
      }
    }
    updateEnemies(dt, ctx);
    this.flushDamageText(dt, ctx);
    this.enemyHash.rebuild(ctx.enemies);
    this.updateZones(dt, ctx);
    this.updateAuraTowers(dt, ctx);
    this.updateAttackTowers(dt, ctx);
    this.updateBehaviors(dt, ctx);
    this.updateProjectiles(dt, ctx);
    this.updateTriggers(dt, ctx);
    this.updateEffects(dt, ctx);
  }

  /** 玩家主动元素技能：无伤害，范围内挂元素（可触发反应）。 */
  castSkill(element: string, x: number, y: number, radius: number, ctx: CombatContext): number {
    if (!ctx.rules.enableElementSkills) return -1;
    const hit = this.enemyHash.query(x, y, radius, this.queryBuf);
    const out = [...hit];
    for (const enemy of out) {
      const outcome = this.reaction.resolve(enemy, element, ctx.stats, 0);
      if (outcome.event) {
        ctx.emit(outcome.event);
        this.effect(ctx, {
          kind: 'reaction', x: enemy.x, y: enemy.y, radius: 30,
          ttl: 0.85, maxTtl: 0.85, element: outcome.reactionId ?? element, label: outcome.name,
        });
      }
    }
    this.effect(ctx, { kind: 'skill', x, y, radius, ttl: 0.9, maxTtl: 0.9, element });
    this.effect(ctx, { kind: elementFxKind(element), x, y, radius: radius * 0.55, ttl: 0.45, maxTtl: 0.45, element });
    ctx.emit({ type: 'skill', text: element, x, y, element });
    return out.length;
  }

  /** 辅助光环：善利减速、玄名攻击增益与视觉连线。 */
  private updateAuraTowers(_dt: number, ctx: CombatContext): void {
    for (const t of ctx.towers) {
      const def = this.towerDef(t.defId);
      if (!def || def.category !== 'support') continue;
      const range = computeTowerRange(def, ctx.stats);
      const near = this.enemyHash.query(t.x, t.y, range, this.queryBuf);
      if (def.id === 'collect') {
        const slow = Math.min(0.75, (def.auraSlow ?? 0.2) + ctx.stats.global.collectSlowAdd);
        for (const e of near) applySlow(e, slow, 'collect', 0.3, ctx.control);
        // 善利货币回吸光环：常驻明显可见，范围敌人靠近时进一步强化
        if (this.auraTick % 28 === 0) {
          this.effect(ctx, {
            kind: 'collect', x: t.x, y: t.y, radius: range,
            ttl: 0.75, maxTtl: 0.75, element: 'collect', upgraded: near.length > 0,
          });
        }
      }
    }
    const amplifyTowers = ctx.towers.filter((t) => t.defId === 'amplify');
    if (amplifyTowers.length === 0) return;
    for (const amp of amplifyTowers) {
      const ampDef = this.towerDef(amp.defId)!;
      if (this.auraTick % 36 === 0) {
        this.effect(ctx, {
          kind: 'fieldBuff', x: amp.x, y: amp.y, radius: computeTowerRange(ampDef, ctx.stats),
          ttl: 0.7, maxTtl: 0.7, element: 'amplify',
        });
      }
    }
    for (const t of ctx.towers) {
      const def = this.towerDef(t.defId);
      if (!def || def.category !== 'attack') continue;
      let bonus = 0;
      let linked = false;
      for (const amp of amplifyTowers) {
        const ampDef = this.towerDef(amp.defId)!;
        const range = computeTowerRange(ampDef, ctx.stats);
        if (Math.hypot(t.x - amp.x, t.y - amp.y) <= range) {
          bonus += (ampDef.auraAtkBonus ?? 0.5) + ctx.stats.global.amplifyBonus;
          linked = true;
          if (this.auraTick % 48 === 0) {
            this.effect(ctx, {
              kind: 'link', x: amp.x, y: amp.y, x2: t.x, y2: t.y,
              radius: 6, ttl: 0.45, maxTtl: 0.45, element: 'amplify',
            });
          }
        }
      }
      const agg = ctx.stats.towers[def.id];
      if (agg) agg.auraBonus = bonus;
      if (linked && this.auraTick % 30 === 0) {
        this.effect(ctx, { kind: 'fieldBuff', x: t.x, y: t.y, radius: 22, ttl: 0.55, maxTtl: 0.55, element: 'amplify' });
      }
    }
  }

  /** 攻击机关开火：计算质变倍率、蓄力、后坐力/枪口闪光与弹道。 */
  private updateAttackTowers(dt: number, ctx: CombatContext): void {
    for (const t of ctx.towers) {
      const def = this.towerDef(t.defId);
      if (!def || def.category !== 'attack') continue;
      const agg = ctx.stats.towers[def.id] ?? ctx.stats.global;
      const behaviors = agg.behaviors ?? new Set<string>();
      const stacks = agg.behaviorStacks ?? {};
      t.cooldown = Math.max(0, t.cooldown - dt);
      if (t.chargeTimer > 0) {
        t.chargeTimer -= dt;
        if (t.chargeTimer <= 0) t.chargeStacks = 0;
      }
      const range = computeTowerRange(def, ctx.stats);
      const near = this.enemyHash.query(t.x, t.y, range, this.queryBuf);
      // 扇形机关必须等敌人真正进入朝向扇面后才开火，且集火目标不能绕过扇面判定
      const candidates = def.projectile === 'fan'
        ? inFanSector(near, t.x, t.y, def.rotatable ? t.rotation : t.facing, WIND_FAN_HALF_ANGLE)
        : near;
      const target = selectTarget(candidates, ctx.focusEnemyId);
      if (!target) {
        // 歌扇萦风：不攻击时每 5s 蓄力 +225% 攻击力，至多 2 层（可叠上限）
        if (behaviors.has('windCharge')) {
          t.idleChargeTimer += dt;
          if (t.idleChargeTimer >= 5) {
            t.idleChargeTimer = 0;
            t.idleChargeStacks = Math.min(2 + Math.max(0, (stacks.windCharge ?? 1) - 1), t.idleChargeStacks + 1);
          }
        }
        continue;
      }
      if (t.cooldown > 0) continue;
      t.facing = Math.atan2(target.y - t.y, target.x - t.x);

      const baseAtk = this.attackOf(def, ctx.stats) * (1 + agg.auraBonus);
      let dmg = baseAtk;
      if (behaviors.has('thunderCharge')) dmg *= 1 + 0.05 * t.chargeStacks;
      if (behaviors.has('windBlade')) dmg *= 1 + 1.0 * (stacks.windBlade ?? 1);
      if (behaviors.has('waterBurst')) dmg *= 1 + 1.25 * (stacks.waterBurst ?? 1);
      if (behaviors.has('fireRain')) dmg *= 1 + 1.0 * (stacks.fireRain ?? 1);
      if (behaviors.has('godThunder')) {
        dmg *= 1 + 1.0 * (stacks.godThunder ?? 1);
        if (near.length === 1) dmg *= 2.5;
      }
      if (behaviors.has('windCharge') && t.idleChargeStacks > 0) {
        dmg *= 1 + 2.25 * t.idleChargeStacks;
        t.idleChargeStacks = 0;
        t.idleChargeTimer = 0;
      }
      const rate = Math.max(0.15, (def.interval ?? 2) / Math.max(0.2, agg.attackSpeedMul));
      t.cooldown = rate;
      ctx.emit({ type: 'attack', tower: def.id, element: def.element, x: t.x, y: t.y });

      let splash = def.splash ?? 0;
      if (behaviors.has('waterBurst') || behaviors.has('chaosOrb')) splash = Math.max(splash, 65);

      const upgraded = this.isUpgraded(behaviors);
      const fireAngle = def.rotatable ? t.rotation : t.facing;
      const meta = { atk: baseAtk, behaviors, stacks, defId: def.id, towerId: t.id };
      // 云雷布泽精通叠层同步作用于该塔常规攻击，而不只作用于周期落雷
      const fireMastery = agg.masteryLevel
        + (behaviors.has('thunderRain') ? t.thunderMasteryStacks * (125 / 75) : 0);
      this.effect(ctx, {
        kind: 'muzzle', x: t.x, y: t.y, radius: 18, ttl: 0.16, maxTtl: 0.16,
        element: def.element, upgraded, label: String(fireAngle),
      });

      if (def.projectile === 'fan') this.applyWindKnockback(t, def, agg, ctx);
      if (behaviors.has('pullWind')) this.applyWindPull(t, def, agg, ctx);

      if (def.projectile === 'fan') {
        // 风住尘香：朝向扇面内全部敌人均受风元素范围伤害（风刃弹道仅作视觉表现）
        for (const e of candidates) {
          this.applyHit(e, dmg, def.element, fireMastery, 0, ctx, meta);
        }
        const isBlade = behaviors.has('windBlade');
        if (isBlade) {
          this.effect(ctx, {
            kind: 'windBlade', x: t.x, y: t.y, radius: range, ttl: 0.34, maxTtl: 0.34,
            element: def.element, upgraded: true, label: String(fireAngle),
          });
        }
        const speed = 320;
        ctx.projectiles.push({
          id: ctx.nextId(), towerId: t.id, element: def.element, damage: 0,
          mastery: fireMastery, x: t.x, y: t.y,
          vx: Math.cos(fireAngle) * speed, vy: Math.sin(fireAngle) * speed, speed,
          splash: 0, rotatable: def.rotatable, fanAngle: 0.9,
          life: 2.5, kind: isBlade ? 'blade' : 'fan', targetId: 0,
          atk: baseAtk, age: 0, visualOnly: true, alive: true,
        });
      } else if (behaviors.has('fireRain') && def.id === 'fire') {
        // 飞火乱星：热焰弹自天而降，无视地形阻挡
        this.effect(ctx, {
          kind: 'meteorFire', x: target.x, y: target.y, radius: Math.max(48, splash),
          ttl: 0.28, maxTtl: 0.28, element: def.element, upgraded: true,
        });
        this.applyHit(target, dmg, def.element, fireMastery, splash, ctx, meta);
      } else if (def.projectile === 'projectile') {
        const angle = fireAngle;
        const isOrb = behaviors.has('chaosOrb');
        // 滚雷能量团初速与 updateProjectiles 的成长曲线起点一致，避免首帧突降
        const speed = isOrb ? 260 : def.id === 'bow' ? 520 : def.id === 'ice' ? 420 : 320;
        const kind: RuntimeProjectile['kind'] = isOrb ? 'orb'
          : def.id === 'bow' ? 'arrow' : def.id === 'ice' ? 'ice' : 'bolt';
        ctx.projectiles.push({
          id: ctx.nextId(), towerId: t.id, element: def.element, damage: dmg,
          mastery: fireMastery, x: t.x, y: t.y,
          vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, speed,
          splash, rotatable: def.rotatable, fanAngle: 0,
          life: 2.5, kind, targetId: isOrb ? target.id : 0,
          atk: baseAtk, age: 0, alive: true,
        });
      } else {
        // 即时命中：水波喷射 / 水爆喷发 / 闪雷 / 神霄雷（无靶心或细索敌连线）
        if (behaviors.has('waterBurst') && def.element === 'hydro') {
          this.effect(ctx, {
            kind: 'waterBurst', x: target.x, y: target.y, radius: splash,
            ttl: 0.42, maxTtl: 0.42, element: def.element, upgraded: true,
          });
        } else if (def.element === 'hydro') {
          this.effect(ctx, {
            kind: 'jet', x: t.x, y: t.y, x2: target.x, y2: target.y,
            radius: upgraded ? 8 : 5, ttl: 0.22, maxTtl: 0.22, element: def.element, upgraded,
          });
        } else if (behaviors.has('godThunder') && def.element === 'electro') {
          this.effect(ctx, {
            kind: 'divineThunder', x: target.x, y: target.y, radius: 34,
            ttl: 0.45, maxTtl: 0.45, element: def.element, upgraded: true,
          });
        } else if (def.element === 'electro') {
          this.effect(ctx, {
            kind: 'arc', x: t.x, y: t.y, x2: target.x, y2: target.y,
            radius: upgraded ? 9 : 6, ttl: 0.24, maxTtl: 0.24, element: def.element, upgraded,
          });
        }
        this.applyHit(target, dmg, def.element, fireMastery, splash, ctx, meta);
      }
      if (behaviors.has('frostBolt') && def.id === 'ice') {
        // 霜灭矢：双矢轨迹与冻结目标高亮
        this.effect(ctx, {
          kind: 'frostBolt', x: t.x, y: t.y, x2: target.x, y2: target.y,
          radius: 18, ttl: 0.32, maxTtl: 0.32, element: 'cryo', upgraded: true,
        });
      }
      if (behaviors.has('extraTarget') || behaviors.has('frostBolt')) {
        const second = selectSecondaryTarget(candidates, target.id);
        if (second) {
          // 冻结增伤统一由 applyHit 结算，避免额外目标二次乘算
          const bonus = 0.8;
          if (behaviors.has('frostBolt') && def.id === 'ice') {
            this.effect(ctx, {
              kind: 'frostBolt', x: t.x, y: t.y, x2: second.x, y2: second.y,
              radius: 18, ttl: 0.32, maxTtl: 0.32, element: 'cryo', upgraded: true,
            });
          }
          this.applyHit(second, dmg * bonus, def.element, fireMastery, 0, ctx, meta);
        }
      }
    }
  }

  /** 质变灵签（橙签）视觉升级标记。 */
  private isUpgraded(b: Set<string>): boolean {
    return ['waterBurst', 'fireRain', 'godThunder', 'thunderRain', 'windBlade', 'windCharge',
      'chaosOrb', 'frostBolt', 'innerTide', 'liquidFire'].some((k) => b.has(k));
  }

  /** 风住尘香开火时对朝向扇面内敌人沿路径击退；冻结/禁锢免疫，BOSS 减半。 */
  private applyWindKnockback(
    t: RuntimeTower, def: TowerEntry, agg: TowerAggregate, ctx: CombatContext,
  ): void {
    const angle = def.rotatable ? t.rotation : t.facing;
    const halfAngle = WIND_FAN_HALF_ANGLE;
    const range = computeTowerRange(def, ctx.stats);
    const stacks = agg.behaviorStacks?.windBlade ?? 0;
    const knockback = Math.min(
      def.knockbackCap ?? 36,
      (def.knockbackPx ?? 18) + (def.knockbackStep ?? 4) * stacks,
    );
    const near = this.enemyHash.query(t.x, t.y, range, this.knockbackBuf).slice();
    let moved = false;
    for (const e of near) {
      if (e.frozenTimer > 0 || e.bindTimer > 0) continue;
      const dx = e.x - t.x;
      const dy = e.y - t.y;
      const len = Math.hypot(dx, dy);
      if (len < 1 || len > range) continue;
      const dir = Math.atan2(dy, dx) - angle;
      const diff = Math.atan2(Math.sin(dir), Math.cos(dir));
      if (Math.abs(diff) > halfAngle) continue;
      const dist = applyKnockback(e, knockback, ctx.control);
      e.progress = Math.max(0, e.progress - dist);
      advanceAlongPath(e, -dist, ctx);
      moved = true;
    }
    if (moved) this.enemyHash.rebuild(ctx.enemies);
    this.effect(ctx, {
      kind: 'gust', x: t.x + Math.cos(angle) * 32, y: t.y + Math.sin(angle) * 32,
      radius: 44, ttl: 0.38, maxTtl: 0.38, element: 'anemo', label: String(angle),
      upgraded: (agg.behaviors?.has('windBlade') ?? false),
    });
  }

  /** 尘住：风机关持续牵引面朝方向敌人，强度随叠层递增但设上限。 */
  private applyWindPull(
    t: RuntimeTower, def: TowerEntry, agg: TowerAggregate, ctx: CombatContext,
  ): void {
    const angle = def.rotatable ? t.rotation : t.facing;
    const range = computeTowerRange(def, ctx.stats);
    const stacks = agg.behaviorStacks?.pullWind ?? 1;
    const pull = Math.min(12, 4 + 2 * stacks);
    const near = this.enemyHash.query(t.x, t.y, range, this.knockbackBuf).slice();
    let moved = false;
    for (const e of near) {
      if (e.frozenTimer > 0 || e.bindTimer > 0) continue;
      const dir = Math.atan2(e.y - t.y, e.x - t.x) - angle;
      if (Math.abs(Math.atan2(Math.sin(dir), Math.cos(dir))) > 0.45) continue;
      const dist = applyKnockback(e, pull, ctx.control);
      e.progress = Math.max(0, e.progress - dist);
      advanceAlongPath(e, -dist, ctx);
      moved = true;
    }
    if (moved) this.enemyHash.rebuild(ctx.enemies);
  }

  /** 灵签周期行为：元素环、冰雾区域场、云雷落雷、目标标记、水泡与蓄雷。 */
  private updateBehaviors(dt: number, ctx: CombatContext): void {
    const RING_ELEMENT: Record<string, string> = {
      hydroRing: 'hydro', pyroRing: 'pyro', cryoRing: 'cryo',
      anemoRing: 'anemo', electroRing: 'electro',
    };
    for (const t of ctx.towers) {
      const agg = ctx.stats.towers[t.defId];
      const behaviors = agg?.behaviors;
      if (!behaviors || behaviors.size === 0) continue;
      const def = this.towerDef(t.defId);
      if (!def) continue;
      const stacks = agg.behaviorStacks ?? {};
      if (t.thunderMasteryTimer > 0) {
        t.thunderMasteryTimer -= dt;
        if (t.thunderMasteryTimer <= 0) t.thunderMasteryStacks = 0;
      }
      t.pulseTimer -= dt;
      if (t.pulseTimer > 0) continue;
      // 寒雾隐楼/云雷布泽/集中机关按机关自身冷却周期释放，不因敌人暂时离开而推迟
      const periodic = behaviors.has('iceMist') || behaviors.has('thunderRain')
        || behaviors.has('markTarget');
      const radius = behaviors.has('iceMist') ? 110 : 90;
      const near = this.enemyHash.query(t.x, t.y, radius, this.queryBuf).filter((e) => e.alive);
      if (!periodic && near.length === 0) { t.pulseTimer = 0.5; continue; }
      t.pulseTimer = behaviors.has('homingBubble')
        ? Math.max(1.5, 5 / (1 + 0.5 * (stacks.homingBubble ?? 1)))
        : behaviors.has('thunderRain') || behaviors.has('markTarget') ? 5
          : behaviors.has('iceMist') ? 10 : 20;
      const atk = this.attackOf(def, ctx.stats) * (1 + agg.auraBonus);
      // 云雷布泽：每命中一敌叠 125 点精通（项目 75 精通/级 ≈ +5% 伤害），最多 10 层 10s
      const mastery = agg.masteryLevel
        + (behaviors.has('thunderRain') ? t.thunderMasteryStacks * (125 / 75) : 0);

      if (behaviors.has('homingBubble')) {
        const target = selectTarget(near, ctx.focusEnemyId);
        if (target) {
          ctx.projectiles.push({
            id: ctx.nextId(), towerId: t.id, element: 'hydro', damage: atk * 0.15 * (stacks.homingBubble ?? 1),
            mastery, x: t.x, y: t.y, vx: 0, vy: 0, speed: 260,
            splash: 0, rotatable: false, fanAngle: 0, life: 3, kind: 'bubble',
            targetId: target.id, atk, age: 0, alive: true,
          });
          this.effect(ctx, { kind: 'muzzle', x: t.x, y: t.y, radius: 14, ttl: 0.16, maxTtl: 0.16, element: 'hydro' });
        }
      }
      for (const [behavior, element] of Object.entries(RING_ELEMENT)) {
        if (!behaviors.has(behavior)) continue;
        for (const e of near) this.reaction.resolve(e, element, ctx.stats, 0);
        this.effect(ctx, {
          kind: elementFxKind(element), x: t.x, y: t.y, radius,
          ttl: 0.5, maxTtl: 0.5, element,
        });
      }
      if (behaviors.has('iceMist')) {
        // 寒雾隐楼：机关周围铺开 5s 冰雾区域场，每秒 50% 攻击力冰伤（可叠）
        this.addZone(ctx, {
          kind: 'iceMist', x: t.x, y: t.y, radius,
          tickDamage: atk * 0.5 * (stacks.iceMist ?? 1),
          timer: 5, tick: 1, upgraded: true, ownerTowerId: t.id,
        });
        this.effect(ctx, {
          kind: 'frostMist', x: t.x, y: t.y, radius,
          ttl: 0.6, maxTtl: 0.6, element: 'cryo', upgraded: true,
        });
      }
      if (behaviors.has('thunderRain')) {
        // 云雷布泽：间歇降雷，命中范围内敌人并按命中数叠精通；无敌人时仍降雷以保持周期可见
        let hitCount = 0;
        for (const e of near) {
          this.applyHit(e, atk * (stacks.thunderRain ?? 1), 'electro', mastery, 0, ctx);
          this.effect(ctx, {
            kind: 'divineThunder', x: e.x, y: e.y, radius: 28,
            ttl: 0.42, maxTtl: 0.42, element: 'electro', upgraded: true,
          });
          hitCount++;
        }
        if (hitCount === 0) {
          const a = t.pulseTimer * 1.3 + t.id;
          this.effect(ctx, {
            kind: 'divineThunder', x: t.x + Math.cos(a) * 24, y: t.y + Math.sin(a) * 24,
            radius: 28, ttl: 0.42, maxTtl: 0.42, element: 'electro', upgraded: true,
          });
        } else {
          t.thunderMasteryStacks = Math.min(10, t.thunderMasteryStacks + hitCount);
          t.thunderMasteryTimer = 10;
        }
      }
      if (behaviors.has('markTarget')) {
        // 集中机关：每 5s 标记射程内 1 名敌人 15s，受伤 +75%（可叠）
        const pool = this.enemyHash.query(t.x, t.y, Math.max(radius, computeTowerRange(def, ctx.stats)), this.queryBuf).filter((e) => e.alive);
        const target = selectTarget(pool, ctx.focusEnemyId);
        if (target) {
          const bonus = 0.75 * (stacks.markTarget ?? 1);
          const sources = target.markSources ?? (target.markSources = []);
          const own = sources.find((s) => s.towerId === t.id);
          if (own) { own.timer = 15; own.bonus = bonus; }
          else sources.push({ towerId: t.id, timer: 15, bonus });
          target.markBonus = sources.reduce((sum, s) => sum + s.bonus, 0);
          target.markTimer = sources.reduce((max, s) => Math.max(max, s.timer), 0);
          this.effect(ctx, {
            kind: 'rune', x: target.x, y: target.y, radius: 18, ttl: 0.5, maxTtl: 0.5, element: 'physical',
          });
        }
      }
    }
  }

  /** 生成或刷新地面/附着区域场：同机关同类型重叠时刷新并取更高伤害，超上限淘汰同类最旧场。 */
  private addZone(ctx: CombatContext, spec: ZoneSpec): void {
    const old = ctx.zones.find((z) => {
      if (z.kind !== spec.kind) return false;
      if (spec.followEnemyId !== undefined || z.followEnemyId !== undefined) {
        return spec.followEnemyId !== undefined && z.followEnemyId === spec.followEnemyId;
      }
      // 液态火以命中点铺开：同落点刷新，不同落点另起一池，避免永久锚在首次命中点
      if (spec.kind === 'liquidFire') {
        return Math.hypot(z.x - spec.x, z.y - spec.y) < 12;
      }
      // 冰雾等以机关为中心的场：同机关同类型刷新
      if (spec.ownerTowerId !== undefined && z.ownerTowerId !== undefined) {
        return z.ownerTowerId === spec.ownerTowerId;
      }
      return Math.hypot(z.x - spec.x, z.y - spec.y) < 12;
    });
    if (old) {
      old.x = spec.x;
      old.y = spec.y;
      old.tickDamage = Math.max(old.tickDamage, spec.tickDamage);
      old.timer = Math.max(old.timer, spec.timer);
      old.maxTimer = Math.max(old.maxTimer, spec.timer);
      old.radius = Math.max(old.radius, spec.radius);
      old.upgraded = old.upgraded || spec.upgraded;
      return;
    }
    while (ctx.zones.length >= MAX_ZONES) {
      const idx = ctx.zones.findIndex((z) => z.kind === spec.kind);
      ctx.zones.splice(idx < 0 ? 0 : idx, 1);
    }
    ctx.zones.push({
      id: ctx.nextId(), kind: spec.kind, x: spec.x, y: spec.y, radius: spec.radius,
      element: spec.kind === 'liquidFire' ? 'pyro' : spec.kind === 'innerTide' ? 'hydro' : 'cryo',
      tickDamage: spec.tickDamage, timer: spec.timer, maxTimer: spec.timer,
      tickTimer: spec.tick, tick: spec.tick, upgraded: spec.upgraded,
      ownerTowerId: spec.ownerTowerId, followEnemyId: spec.followEnemyId,
    });
  }

  /** 60Hz 推进区域场：按 tick 对区域内所有敌人结算伤害、反应与浮字，到期移除。 */
  private updateZones(dt: number, ctx: CombatContext): void {
    let killed = false;
    for (let i = ctx.zones.length - 1; i >= 0; i--) {
      const z = ctx.zones[i];
      if (z.followEnemyId !== undefined) {
        const host = ctx.enemies.find((e) => e.id === z.followEnemyId && e.alive);
        if (!host) {
          ctx.zones.splice(i, 1);
          continue;
        }
        z.x = host.x;
        z.y = host.y;
      }
      z.timer -= dt;
      z.tickTimer -= dt;
      if (z.tickTimer <= 1e-9) {
        z.tickTimer += z.tick;
        const near = this.enemyHash.query(z.x, z.y, z.radius, this.queryBuf).slice();
        let fxCount = 0;
        for (const e of near) {
          if (!e.alive) continue;
          const outcome = this.reaction.resolve(e, z.element, ctx.stats, z.tickDamage);
          if (outcome.event) {
            ctx.emit(outcome.event);
            if (fxCount < 2) {
              this.effect(ctx, {
                kind: 'reaction', x: e.x, y: e.y, radius: 30,
                ttl: 0.85, maxTtl: 0.85, element: outcome.reactionId ?? z.element, label: outcome.name,
              });
              fxCount++;
            }
          }
          const before = e.hp;
          this.damage(e, z.tickDamage * outcome.multiplier, z.element, ctx, true, outcome.bonusDamage);
          if (!e.alive) killed = true;
          const dealt = Math.max(0, before - e.hp);
          if (dealt > 0) {
            this.queueDamageText(e, dealt, z.element, ctx);
            // 每跳额外元素命中特效限流（含反应文字），避免多区域场同跳叠加造成特效爆炸
            if (fxCount < 2) {
              this.effect(ctx, {
                kind: elementFxKind(z.element), x: e.x, y: e.y, radius: 10,
                ttl: 0.22, maxTtl: 0.22, element: z.element,
              });
              fxCount++;
            }
          }
        }
        if (z.kind === 'innerTide') {
          this.effect(ctx, {
            kind: 'innerTideBurst', x: z.x, y: z.y, radius: z.radius,
            ttl: 0.32, maxTtl: 0.32, element: 'hydro', upgraded: true,
          });
        }
      }
      if (z.timer <= 1e-9) ctx.zones.splice(i, 1);
    }
    if (killed) this.enemyHash.rebuild(ctx.enemies);
  }

  /** 弹道推进：追踪水泡/能量团、地形阻挡、命中派生。 */
  private updateProjectiles(dt: number, ctx: CombatContext): void {
    for (const p of ctx.projectiles) {
      if (!p.alive) continue;
      if (p.targetId) {
        const target = ctx.enemies.find((e) => e.id === p.targetId && e.alive);
        if (target) {
          const dx = target.x - p.x;
          const dy = target.y - p.y;
          const len = Math.hypot(dx, dy) || 1;
          p.vx = (dx / len) * p.speed;
          p.vy = (dy / len) * p.speed;
        }
      }
      p.age += dt;
      // 滚雷机关：每 0.5s 叠一层超新星 +15% 伤害，至多 12 层，体积与速度同步增长
      if (p.kind === 'orb') {
        const supernova = Math.min(12, Math.floor(p.age / 0.5));
        p.damage = Math.min(p.atk * 2.8, p.damage + p.atk * 0.15 * dt * 2);
        p.speed = 260 + supernova * 22;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0 || p.x < -40 || p.x > 840 || p.y < -40 || p.y > 520) {
        p.alive = false;
        continue;
      }
      // 仅 towers.json 标记 blockedByTerrain 的实体弹道受地形阻挡（火/冰/弩）；天降热焰弹不进入弹道
      const owner = ctx.towers.find((t) => t.id === p.towerId);
      const ownerDef = owner ? this.towerDef(owner.defId) : undefined;
      if (ownerDef?.blockedByTerrain && ctx.terrainBlocks?.some((b) => Math.hypot(p.x - b.x, p.y - b.y) <= b.r)) {
        this.effect(ctx, { kind: elementFxKind(p.element), x: p.x, y: p.y, radius: 12, ttl: 0.2, maxTtl: 0.2, element: p.element });
        p.alive = false;
        continue;
      }
      const near = this.enemyHash.query(p.x, p.y, 18, this.queryBuf);
      const target = selectTarget(near, ctx.focusEnemyId);
      if (!target) continue;
      if (p.visualOnly) {
        // 大风刃弹道只作视觉，伤害已在开火时按扇面结算
        this.effect(ctx, {
          kind: 'windBlade', x: p.x, y: p.y, radius: 18, ttl: 0.18, maxTtl: 0.18,
          element: p.element, upgraded: true, label: String(Math.atan2(p.vy, p.vx)),
        });
      } else {
        const meta = this.metaFor(p.towerId, ctx);
        this.applyHit(target, p.damage, p.element, p.mastery, p.splash, ctx, meta);
      }
      p.alive = false;
    }
    for (let i = ctx.projectiles.length - 1; i >= 0; i--) {
      if (!ctx.projectiles[i].alive) ctx.projectiles.splice(i, 1);
    }
  }

  /** 统一命中结算：元素抗性、反应、溅射、二次伤害、灵签场地与视觉反馈。 */
  private applyHit(
    target: RuntimeEnemy, damage: number, element: string,
    mastery: number, splash: number, ctx: CombatContext, meta?: HitMeta | null,
    aoeCenter?: { x: number; y: number },
  ): void {
    const b = meta?.behaviors ?? new Set<string>();
    const stacks = meta?.stacks ?? {};
    const atk = meta?.atk ?? damage;
    let raw = damage;
    if (b.has('frostBolt') && target.frozenTimer > 0) raw *= 1 + 1.25 * (stacks.frostBolt ?? 1);
    if (element !== 'physical' && target.allResDown > 0) raw *= 1 + target.allResDown;
    if (element === 'anemo' && target.anemoResStacks > 0) raw *= 1 + target.anemoResStacks * 0.10;

    const center = aoeCenter ?? target;
    const targets = splash > 0
      ? this.enemyHash.query(center.x, center.y, splash, this.queryBuf).slice()
      : [target];
    const reaction = this.reaction.resolve(target, element, ctx.stats, raw);
    if (reaction.event) {
      ctx.emit(reaction.event);
      this.effect(ctx, {
        kind: 'reaction', x: target.x, y: target.y, radius: 30,
        ttl: 0.85, maxTtl: 0.85, element: reaction.reactionId ?? element, label: reaction.name,
      });
    }
    if (this.triggerSet.has('bindOnHit')) applyHardControl(target, 'bind', 1.5, ctx.control);
    // 嗔雷：仅雷使巡行命中叠蛰霆，满层数禁锢 0.5s（可叠降层数）
    if (b.has('thunderBind') && meta?.defId === 'thunder' && element === 'electro'
      && applyThunderBind(target, stacks.thunderBind ?? 1, ctx.control)) {
      this.effect(ctx, {
        kind: 'reaction', x: target.x, y: target.y, radius: 26,
        ttl: 0.55, maxTtl: 0.55, element: 'electro', label: '蛰霆禁锢',
      });
    }
    if (this.triggerSet.has('resistDown')) {
      target.physResistDown = Math.max(target.physResistDown, 0.25);
      target.physResistTimer = 6;
    }
    if (this.triggerSet.has('defDown')) {
      target.defDown = Math.max(target.defDown, 0.15);
      target.defDownTimer = 6;
    }
    const upgraded = this.isUpgraded(b);
    for (const e of targets) {
      const mult = e === target ? reaction.multiplier : 1;
      const masteryMul = 1 + mastery * 0.05;
      const before = e.hp;
      this.damage(e, raw * mult * masteryMul, element, ctx, true, reaction.bonusDamage);
      const dealt = Math.max(0, before - e.hp);
      // 区域 AOE 对每个受击敌人都累计伤害浮字与受击反馈，避免「看起来像单体」
      if (dealt > 0) {
        this.queueDamageText(e, dealt, element, ctx);
        if (e !== target) {
          this.effect(ctx, {
            kind: elementFxKind(element), x: e.x, y: e.y, radius: 12,
            ttl: 0.22, maxTtl: 0.22, element, upgraded: false,
          });
        }
      }
    }
    this.effect(ctx, {
      kind: elementFxKind(element), x: center.x, y: center.y,
      radius: Math.max(12, splash || 16), ttl: 0.34, maxTtl: 0.34, element, upgraded,
    });

    // ── 命中派生灵签行为 ──
    if (b.has('chillSlow') && element === 'cryo') {
      const slow = Math.min(0.75, 0.25 * (stacks.chillSlow ?? 1));
      applySlow(target, slow, 'chillSlow', 5, ctx.control);
    }
    if (b.has('allResDown') && element === 'cryo') {
      target.allResDown = Math.max(target.allResDown, 0.25);
      target.allResTimer = 8;
    }
    if (b.has('anemoResDown') && element === 'anemo') {
      target.anemoResStacks = Math.min(3, target.anemoResStacks + (stacks.anemoResDown ?? 1));
      target.anemoResTimer = 10;
    }
    if (b.has('thunderCharge') && element === 'electro' && meta) {
      const t = ctx.towers.find((x) => x.id === meta.towerId);
      if (t) {
        t.chargeStacks = Math.min(5, t.chargeStacks + (stacks.thunderCharge ?? 1));
        t.chargeTimer = 20;
      }
    }
    if (b.has('innerTide') && element === 'hydro') {
      // 水似侬愁：命中敌人附着内在浪潮 12s，每 2s 内爆一次水元素范围伤害（总计 75% 攻击力，可叠）
      this.addZone(ctx, {
        kind: 'innerTide', x: target.x, y: target.y, radius: 42,
        tickDamage: atk * 0.75 * (stacks.innerTide ?? 1) / 6,
        timer: 12, tick: 2, upgraded, ownerTowerId: meta?.towerId,
        followEnemyId: target.id,
      });
      this.effect(ctx, {
        kind: 'innerTideBurst', x: target.x, y: target.y, radius: 30,
        ttl: 0.32, maxTtl: 0.32, element: 'hydro', upgraded: true,
      });
    }
    if (b.has('liquidFire') && element === 'pyro') {
      // 瞳瞳如火：命中点铺开持续 5s 的液态火池，区域内敌人每秒吃 30% 攻击力火伤
      this.addZone(ctx, {
        kind: 'liquidFire', x: target.x, y: target.y, radius: 36,
        tickDamage: atk * 0.30 * (stacks.liquidFire ?? 1),
        timer: 5, tick: 1, upgraded, ownerTowerId: meta?.towerId,
      });
      this.effect(ctx, {
        kind: 'liquidFire', x: target.x, y: target.y, radius: 36,
        ttl: 0.45, maxTtl: 0.45, element: 'pyro', upgraded: true,
      });
    }
    if (b.has('homingBubble') && this.isSmallEnemy(target)) {
      applyHardControl(target, 'bind', 1.5, ctx.control);
    }
    if (b.has('frostBurst') && element === 'cryo') {
      const radius = 45 + (stacks.frostBurst ?? 1) * 5;
      const extra = this.enemyHash.query(target.x, target.y, radius, this.queryBuf).slice();
      this.effect(ctx, {
        kind: 'frost', x: target.x, y: target.y, radius, ttl: 0.42, maxTtl: 0.42, element: 'cryo',
      });
      for (const e of extra) this.damage(e, atk * 0.20 * (stacks.frostBurst ?? 1), 'cryo', ctx);
    }
    if (b.has('arrowBlast') && element === 'physical') {
      const radius = 40 + (stacks.arrowBlast ?? 1) * 5;
      const extra = this.enemyHash.query(target.x, target.y, radius, this.queryBuf).slice();
      this.effect(ctx, {
        kind: 'bomb', x: target.x, y: target.y, radius, ttl: 0.38, maxTtl: 0.38, element: 'pyro',
      });
      for (const e of extra) this.damage(e, atk * 0.25 * (stacks.arrowBlast ?? 1), 'physical', ctx);
    }
    ctx.emit({
      type: 'hit', element, x: target.x, y: target.y,
      reason: upgraded ? 'heavy' : 'normal',
    });
  }

  /** 伤害结算：防御、标记、全抗/风抗、护盾克制与熔岩岩盾特攻。 */
  damage(
    e: RuntimeEnemy, raw: number, element: string, ctx: CombatContext,
    allowReactionBonus = false, reactionBonus = 0,
  ): void {
    if (!e.alive) return;
    const weakness = this.catalog.enemies.shieldWeakness;
    const effDef = Math.max(0, e.defAdd - (e.defDownTimer > 0 ? e.defDown : 0));
    let dmg = raw / (1 + effDef);
    if (e.markTimer > 0) dmg *= 1 + e.markBonus;
    if (allowReactionBonus && reactionBonus > 0) dmg += reactionBonus;
    if (ctx.rules.enableElementShields && e.shield && e.shield.hp > 0) {
      const counter = weakness[element] ?? [];
      const fireVsGeo = element === 'pyro' && e.shield.element === 'geo'
        && (ctx.stats.towers.fire?.behaviors?.has('fireVsGeo') ?? false);
      const strong = counter.includes(e.shield.element) || fireVsGeo;
      const shieldDmg = dmg * (fireVsGeo ? 3.0 : strong ? 2.0 : 0.25);
      e.shield.hp -= shieldDmg;
      if (e.shield.hp <= 0) {
        dmg = (dmg + shieldDmg) * 0.25;
        e.shield = null;
        ctx.emit({ type: 'hit', element, x: e.x, y: e.y, reason: 'shieldBreak' });
      } else {
        // 护盾吸收高频命中时按 0.5s 节流「盾」字，护盾扣减不受影响
        if ((e.shieldFloatTimer ?? 0) <= 0) {
          this.effect(ctx, {
            kind: 'text', x: e.x, y: e.y - 14, radius: 0,
            ttl: 0.5, maxTtl: 0.5, element: 'shield', label: '盾',
          });
          e.shieldFloatTimer = 0.5;
        }
        return;
      }
    }
    if (element === 'physical' && e.physResistDown > 0) dmg *= 1 + e.physResistDown;
    e.hp -= dmg;
    if (e.hp <= 0) {
      e.alive = false;
      ctx.onKill(e);
    }
  }

  /** 控制/爆发机关：绊缚藤蔓、一刹轰转火光、驱斥朝向风浪。 */
  private updateTriggers(dt: number, ctx: CombatContext): void {
    for (let i = ctx.towers.length - 1; i >= 0; i--) {
      const t = ctx.towers[i];
      const def = this.towerDef(t.defId);
      if (!def || def.category !== 'control' && def.category !== 'burst') continue;
      t.cooldown = Math.max(0, t.cooldown - dt);
      if (t.cooldown === 0) t.cooldownMax = 0;
      if (t.cooldown > 0) continue;
      const near = this.enemyHash.query(t.x, t.y, def.range, this.queryBuf);
      const target = selectTarget(near, ctx.focusEnemyId);
      if (!target) continue;
      if (def.id === 'bind') {
        ctx.emit({ type: 'attack', tower: 'bind', element: 'physical', x: t.x, y: t.y });
        const duration = (def.bindDuration ?? 3) + (this.triggerSet.has('bindDurationAdd') ? 2 : 0);
        applyHardControl(target, 'bind', duration, ctx.control);
        if (this.triggerSet.has('bindDamageBonus')) {
          this.damage(target, this.attackOf(def, ctx.stats) * 0.5, 'physical', ctx, true, 0);
        }
        this.effect(ctx, {
          kind: 'rope', x: target.x, y: target.y, x2: t.x, y2: t.y,
          radius: target.radius + 8, ttl: 0.65, maxTtl: 0.65, element: 'bind',
        });
        if (!this.triggerSet.has('repairBind')) ctx.towers.splice(i, 1);
        else enterSilence(t, REPAIR_SILENCE_SEC);
      } else if (def.id === 'mine') {
        ctx.emit({ type: 'attack', tower: 'mine', element: def.element, x: t.x, y: t.y });
        const atk = this.attackOf(def, ctx.stats);
        const before = ctx.enemies.length;
        this.applyHit(target, atk, def.element, 0, def.splash ?? 70, ctx, null, { x: t.x, y: t.y });
        this.effect(ctx, { kind: 'bomb', x: t.x, y: t.y, radius: def.splash ?? 70, ttl: 0.45, maxTtl: 0.45, element: 'pyro', upgraded: true });
        this.effect(ctx, { kind: 'flame', x: t.x, y: t.y, radius: 36, ttl: 0.5, maxTtl: 0.5, element: 'pyro', upgraded: true });
        if (ctx.stats.towers.mine?.behaviors?.has('reexplode') && ctx.enemies.length < before) {
          const extra = this.enemyHash.query(t.x, t.y, def.splash ?? 70, this.queryBuf).slice();
          for (const e of extra) this.applyHit(e, atk * 0.75, def.element, 0, 0, ctx);
        }
        if (!ctx.stats.towers.mine?.behaviors?.has('repairMine')) ctx.towers.splice(i, 1);
        else enterSilence(t, REPAIR_SILENCE_SEC);
      } else if (def.id === 'repel') {
        if (ctx.rules.enableElementShields && target.shield && target.shield.hp > 0) continue; // 官方：驱斥对护盾敌人无效
        // 可旋转机关按朝向选择扇面内敌人；未旋转时以目标方向为准
        const angle = def.rotatable ? t.rotation : Math.atan2(target.y - t.y, target.x - t.x);
        let hitAny = false;
        for (const e of near) {
          const dir = Math.atan2(e.y - t.y, e.x - t.x) - angle;
          if (Math.abs(Math.atan2(Math.sin(dir), Math.cos(dir))) > 0.9) continue;
          // ling_61「震慑」按签值减速 30% 并延长至 8s；无签为基础 30% 5s
          const hasRepelSlow = this.triggerSet.has('repelSlow');
          const slow = hasRepelSlow ? (this.triggerValues.get('repelSlow') ?? 0.30) : 0.30;
          applySlow(e, Math.min(0.9, Math.max(0, slow)), 'repel', hasRepelSlow ? 8 : 5, ctx.control);
          const dist = applyKnockback(e, 30, ctx.control);
          e.progress = Math.max(0, e.progress - dist);
          advanceAlongPath(e, -dist, ctx);
          hitAny = true;
        }
        if (!hitAny) continue;
        enterSilence(t, (def.interval ?? 6) / (ctx.stats.towers.repel?.attackSpeedMul ?? 1));
        this.effect(ctx, {
          kind: 'barrier', x: t.x, y: t.y, radius: def.range, ttl: 0.48, maxTtl: 0.48,
          element: 'anemo', label: String(angle),
        });
      }
    }
  }

  private updateEffects(dt: number, ctx: CombatContext): void {
    for (let i = ctx.effects.length - 1; i >= 0; i--) {
      ctx.effects[i].ttl -= dt;
      if (ctx.effects[i].ttl <= 0) ctx.effects.splice(i, 1);
    }
  }
}

export function makeShield(element: string, maxHp: number, mul = 1): ShieldState {
  return { element, hp: maxHp * mul, maxHp: maxHp * mul };
}
