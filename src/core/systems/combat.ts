import type { Catalog, TowerEntry } from '../../data/schema';
import type {
  AggregateStats, GameEvent, RuntimeEffect, RuntimeEnemy,
  RuntimeProjectile, RuntimeTower, ShieldState, TowerAggregate,
} from '../types';
import { SpatialHash } from './spatialHash';
import { ReactionSystem } from './reactions';
import { advanceAlongPath, updateEnemies } from './motion';
import { selectSecondaryTarget, selectTarget } from './targeting';

export interface CombatContext {
  enemies: RuntimeEnemy[];
  towers: RuntimeTower[];
  projectiles: RuntimeProjectile[];
  effects: RuntimeEffect[];
  stats: AggregateStats;
  paths: number[][][];
  cellPx: number;
  /** 玩家手动集火目标；射程内存在时优先攻击它。 */
  focusEnemyId: number | null;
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

  constructor(readonly catalog: Catalog) {
    this.reaction = new ReactionSystem(catalog);
    this.attackBase = (catalog.towers.meta.baseAttack ?? 10000) * (catalog.towers.meta.combatDamageScale ?? 1);
  }

  private attackOf(def: TowerEntry, stats: AggregateStats): number {
    return computeTowerAttack(def, stats, this.attackBase);
  }

  step(dt: number, ctx: CombatContext): void {
    this.triggerSet.clear();
    for (const m of ctx.stats.activeTriggers) if (m.stat) this.triggerSet.add(m.stat);
    updateEnemies(dt, ctx);
    this.enemyHash.rebuild(ctx.enemies);
    this.updateAuraTowers(dt, ctx);
    this.updateAttackTowers(dt, ctx);
    this.updateBehaviors(dt, ctx);
    this.updateProjectiles(dt, ctx);
    this.updateTriggers(dt, ctx);
    this.updateEffects(dt, ctx);
  }

  /** 玩家主动元素技能：无伤害，范围内挂元素（可触发反应）。 */
  castSkill(element: string, x: number, y: number, radius: number, ctx: CombatContext): number {
    const hit = this.enemyHash.query(x, y, radius, this.queryBuf);
    const out = [...hit];
    for (const enemy of out) {
      const outcome = this.reaction.resolve(enemy, element, ctx.stats, 0);
      if (outcome.event) {
        ctx.emit(outcome.event);
        ctx.effects.push({
          id: ctx.nextId(), kind: 'reaction', x: enemy.x, y: enemy.y, radius: 30,
          ttl: 0.85, maxTtl: 0.85, element: outcome.reactionId ?? element, label: outcome.name,
        });
      }
    }
    ctx.effects.push({
      id: ctx.nextId(), kind: 'skill', x, y, radius, ttl: 0.9, maxTtl: 0.9, element,
    });
    ctx.effects.push({
      id: ctx.nextId(), kind: 'aura', x, y, radius: radius * 0.55, ttl: 0.45, maxTtl: 0.45, element,
    });
    ctx.emit({ type: 'skill', text: element, x, y, element });
    return out.length;
  }

  private updateAuraTowers(_dt: number, ctx: CombatContext): void {
    for (const t of ctx.towers) {
      const def = this.catalog.towers.towers.find((d) => d.id === t.defId);
      if (!def || def.category !== 'support') continue;
      const range = computeTowerRange(def, ctx.stats);
      const near = this.enemyHash.query(t.x, t.y, range, this.queryBuf);
      if (def.id === 'collect') {
        const slow = Math.min(0.75, (def.auraSlow ?? 0.2) + ctx.stats.global.collectBonus * 0.002);
        for (const e of near) e.slowFactor = Math.min(e.slowFactor, 1 - slow);
      }
    }
    const amplifyTowers = ctx.towers.filter((t) => t.defId === 'amplify');
    if (amplifyTowers.length === 0) return;
    for (const t of ctx.towers) {
      const def = this.catalog.towers.towers.find((d) => d.id === t.defId);
      if (!def || def.category !== 'attack') continue;
      let bonus = 0;
      for (const amp of amplifyTowers) {
        const ampDef = this.catalog.towers.towers.find((d) => d.id === amp.defId);
        const range = computeTowerRange(ampDef!, ctx.stats);
        if (Math.hypot(t.x - amp.x, t.y - amp.y) <= range) {
          bonus += (ampDef?.auraAtkBonus ?? 0.5) + ctx.stats.global.amplifyBonus;
        }
      }
      const agg = ctx.stats.towers[def.id];
      if (agg) agg.auraBonus = bonus;
    }
  }

  private updateAttackTowers(dt: number, ctx: CombatContext): void {
    for (const t of ctx.towers) {
      const def = this.catalog.towers.towers.find((d) => d.id === t.defId);
      if (!def || def.category !== 'attack') continue;
      const agg = ctx.stats.towers[def.id] ?? ctx.stats.global;
      t.cooldown = Math.max(0, t.cooldown - dt);
      if (t.cooldown > 0) continue;
      const range = computeTowerRange(def, ctx.stats);
      const near = this.enemyHash.query(t.x, t.y, range, this.queryBuf);
      const target = selectTarget(near, ctx.focusEnemyId);
      if (!target) continue;
      t.facing = Math.atan2(target.y - t.y, target.x - t.x);

      const atk = this.attackOf(def, ctx.stats) * (1 + agg.auraBonus);
      const rate = Math.max(0.15, (def.interval ?? 2) / Math.max(0.2, agg.attackSpeedMul));
      t.cooldown = rate;

      const behaviors = agg.behaviors ?? new Set<string>();
      let dmg = atk;
      let splash = def.splash ?? 0;
      if (behaviors.has('waterBurst') || behaviors.has('chaosOrb')) splash = Math.max(splash, 65);
      if (behaviors.has('godThunder') && near.length === 1) dmg *= 2.5;
      if (behaviors.has('fireRain')) dmg *= 1.25;

      if (def.projectile === 'fan') this.applyWindKnockback(t, def, agg, ctx);

      if (def.projectile === 'projectile' || def.projectile === 'fan') {
        const angle = def.rotatable ? t.rotation : t.facing;
        const speed = def.id === 'bow' ? 520 : def.id === 'ice' ? 420 : 320;
        ctx.projectiles.push({
          id: ctx.nextId(), towerId: t.id, element: def.element, damage: dmg,
          mastery: agg.masteryLevel, x: t.x, y: t.y,
          vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, speed,
          splash: def.projectile === 'fan' ? 0 : splash,
          rotatable: def.rotatable, fanAngle: def.projectile === 'fan' ? 0.9 : 0,
          life: 2.5, kind: def.id === 'bow' ? 'arrow' : def.id === 'ice' ? 'ice' : def.projectile === 'fan' ? 'fan' : 'bolt',
          alive: true,
        });
      } else {
        this.applyHit(target, dmg, def.element, agg.masteryLevel, splash, ctx);
      }
      if (behaviors.has('extraTarget')) {
        const second = selectSecondaryTarget(near, target.id);
        if (second) this.applyHit(second, dmg * 0.8, def.element, agg.masteryLevel, 0, ctx);
      }
    }
  }

  /** 风住尘香开火时对朝向扇面内敌人沿路径击退；冻结/禁锢免疫，BOSS 减半。 */
  private applyWindKnockback(
    t: RuntimeTower, def: TowerEntry, agg: TowerAggregate, ctx: CombatContext,
  ): void {
    const angle = def.rotatable ? t.rotation : t.facing;
    const halfAngle = 0.45; // 与 fan 弹道 fanAngle=0.9 对应的半角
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
      const dist = e.boss ? knockback * 0.5 : knockback;
      e.progress = Math.max(0, e.progress - dist);
      advanceAlongPath(e, -dist, ctx);
      moved = true;
    }
    if (moved) this.enemyHash.rebuild(ctx.enemies);
  }

  /** 灵签周期行为：元素环、冰雾、落雷、目标标记、蓄力。 */
  private updateBehaviors(dt: number, ctx: CombatContext): void {
    const RING_ELEMENT: Record<string, string> = {
      hydroRing: 'hydro', pyroRing: 'pyro', cryoRing: 'cryo',
      anemoRing: 'anemo', electroRing: 'electro', iceMist: 'cryo', thunderRain: 'electro',
    };
    for (const t of ctx.towers) {
      const agg = ctx.stats.towers[t.defId];
      const behaviors = agg?.behaviors;
      if (!behaviors || behaviors.size === 0) continue;
      t.pulseTimer -= dt;
      if (t.pulseTimer > 0) continue;
      const def = this.catalog.towers.towers.find((d) => d.id === t.defId);
      if (!def) continue;
      const radius = behaviors.has('iceMist') ? 110 : 90;
      const near = this.enemyHash.query(t.x, t.y, radius, this.queryBuf).slice();
      if (near.length === 0) { t.pulseTimer = 0.5; continue; }
      t.pulseTimer = behaviors.has('thunderRain') ? 5 : behaviors.has('iceMist') ? 10 : 20;
      for (const [behavior, element] of Object.entries(RING_ELEMENT)) {
        if (!behaviors.has(behavior)) continue;
        const atk = this.attackOf(def, ctx.stats) * (behavior === 'iceMist' ? 0.5 : 0.35);
        if (behavior === 'iceMist' || behavior === 'thunderRain') {
          for (const e of near) this.applyHit(e, atk, element, agg.masteryLevel, 0, ctx);
        } else {
          for (const e of near) this.reaction.resolve(e, element, ctx.stats, 0);
        }
        ctx.effects.push({
          id: ctx.nextId(), kind: 'aura', x: t.x, y: t.y, radius,
          ttl: 0.5, maxTtl: 0.5, element,
        });
      }
      if (behaviors.has('markTarget')) {
        const target = selectTarget(near, ctx.focusEnemyId);
        if (target) {
          target.markTimer = 15;
          target.markBonus = 0.75;
        }
      }
    }
  }

  private updateProjectiles(dt: number, ctx: CombatContext): void {
    for (const p of ctx.projectiles) {
      if (!p.alive) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0 || p.x < -40 || p.x > 840 || p.y < -40 || p.y > 520) {
        p.alive = false;
        continue;
      }
      const near = this.enemyHash.query(p.x, p.y, 18, this.queryBuf);
      const target = selectTarget(near, ctx.focusEnemyId);
      if (!target) continue;
      this.applyHit(target, p.damage, p.element, p.mastery, p.splash, ctx);
      p.alive = false;
    }
    for (let i = ctx.projectiles.length - 1; i >= 0; i--) {
      if (!ctx.projectiles[i].alive) ctx.projectiles.splice(i, 1);
    }
  }

  private applyHit(
    target: RuntimeEnemy, damage: number, element: string,
    mastery: number, splash: number, ctx: CombatContext,
  ): void {
    const targets = splash > 0
      ? this.enemyHash.query(target.x, target.y, splash, this.queryBuf).slice()
      : [target];
    const reaction = this.reaction.resolve(target, element, ctx.stats, damage);
    if (reaction.event) {
      ctx.emit(reaction.event);
      ctx.effects.push({
        id: ctx.nextId(), kind: 'reaction', x: target.x, y: target.y, radius: 30,
        ttl: 0.85, maxTtl: 0.85, element: reaction.reactionId ?? element, label: reaction.name,
      });
    }
    if (this.triggerSet.has('bindOnHit')) target.bindTimer = Math.max(target.bindTimer, 1.5);
    if (this.triggerSet.has('resistDown')) {
      target.physResistDown = Math.max(target.physResistDown, 0.25);
      target.physResistTimer = 6;
    }
    if (this.triggerSet.has('defDown')) {
      target.defDown = Math.max(target.defDown, 0.15);
      target.defDownTimer = 6;
    }
    for (const e of targets) {
      const mult = e === target ? reaction.multiplier : 1;
      const masteryMul = 1 + mastery * 0.05;
      this.damage(e, damage * mult * masteryMul, element, ctx, true, reaction.bonusDamage);
    }
    ctx.effects.push({
      id: ctx.nextId(), kind: 'hit', x: target.x, y: target.y,
      radius: Math.max(8, splash || 12), ttl: 0.25, maxTtl: 0.25, element,
    });
  }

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
    if (e.shield && e.shield.hp > 0) {
      const counter = weakness[element] ?? [];
      const strong = counter.includes(e.shield.element);
      const shieldDmg = dmg * (strong ? 2.0 : 0.25);
      e.shield.hp -= shieldDmg;
      if (e.shield.hp <= 0) {
        dmg = (dmg + shieldDmg) * 0.25;
        e.shield = null;
      } else {
        ctx.effects.push({
          id: ctx.nextId(), kind: 'text', x: e.x, y: e.y - 14, radius: 0,
          ttl: 0.5, maxTtl: 0.5, element: 'shield', label: '盾',
        });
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

  private updateTriggers(dt: number, ctx: CombatContext): void {
    for (let i = ctx.towers.length - 1; i >= 0; i--) {
      const t = ctx.towers[i];
      const def = this.catalog.towers.towers.find((d) => d.id === t.defId);
      if (!def || def.category !== 'control' && def.category !== 'burst') continue;
      t.cooldown = Math.max(0, t.cooldown - dt);
      if (t.cooldown > 0) continue;
      const near = this.enemyHash.query(t.x, t.y, def.range, this.queryBuf);
      const target = selectTarget(near, ctx.focusEnemyId);
      if (!target) continue;
      if (def.id === 'bind') {
        const duration = (def.bindDuration ?? 3) + (this.triggerSet.has('bindDurationAdd') ? 2 : 0);
        target.bindTimer = Math.max(target.bindTimer, duration);
        if (this.triggerSet.has('bindDamageBonus')) {
          this.damage(target, this.attackOf(def, ctx.stats) * 0.5, 'physical', ctx, true, 0);
        }
        ctx.effects.push({ id: ctx.nextId(), kind: 'explosion', x: t.x, y: t.y, radius: def.range, ttl: 0.35, maxTtl: 0.35, element: 'bind' });
        if (!ctx.stats.towers.bind?.behaviors?.has('repairBind')) ctx.towers.splice(i, 1);
        else t.cooldown = 15;
      } else if (def.id === 'mine') {
        const atk = this.attackOf(def, ctx.stats);
        const before = ctx.enemies.length;
        this.applyHit(target, atk, def.element, 0, def.splash ?? 70, ctx);
        ctx.effects.push({ id: ctx.nextId(), kind: 'explosion', x: t.x, y: t.y, radius: def.splash ?? 70, ttl: 0.4, maxTtl: 0.4, element: 'pyro' });
        if (ctx.stats.towers.mine?.behaviors?.has('reexplode') && ctx.enemies.length < before) {
          const extra = this.enemyHash.query(t.x, t.y, def.splash ?? 70, this.queryBuf).slice();
          for (const e of extra) this.applyHit(e, atk * 0.75, def.element, 0, 0, ctx);
        }
        if (!ctx.stats.towers.mine?.behaviors?.has('repairMine')) ctx.towers.splice(i, 1);
        else t.cooldown = 15;
      } else if (def.id === 'repel') {
        if (target.shield && target.shield.hp > 0) continue; // 官方：驱斥对护盾敌人无效
        const slow = this.triggerSet.has('repelSlow') ? 0.4 : 0.7;
        target.slowFactor = Math.min(target.slowFactor, slow);
        target.progress = Math.max(0, target.progress - 30);
        advanceAlongPath(target, -30, ctx);
        t.cooldown = (def.interval ?? 6) / (ctx.stats.towers.repel?.attackSpeedMul ?? 1);
        ctx.effects.push({ id: ctx.nextId(), kind: 'explosion', x: t.x, y: t.y, radius: def.range, ttl: 0.3, maxTtl: 0.3, element: 'anemo' });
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
