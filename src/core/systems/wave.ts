import type {
  ControlResistConfig, EndlessBossConfig, EndlessCurve, EndlessEliteConfig, StageEntry,
} from '../../data/schema';
import type { PendingSpawn } from '../types';
import type { Registry } from '../registry';

export interface WaveParams {
  stage: StageEntry;
  round: number;
  level: number;
  endless: boolean;
  endlessWave?: number;
  rng: () => number;
}

/**
 * 由预期灵签成长推导敌人每波追赶倍率：
 * g = (1 + signPowerPerPick)^signPerWave × difficultyFactor - 1。
 * difficultyFactor > 1 使敌人强度增速略高于玩家预期灵签收益，保证后期难度单调上升。
 */
export function endlessSignGrowth(curve: EndlessCurve): number {
  return Math.pow(1 + curve.signPowerPerPick, curve.signPerWave) * curve.difficultyFactor - 1;
}

/**
 * 无限模式普通怪生命倍率：
 * H(w) = (1 + αw + βw²) × (1 + g)^max(0, w - growthGrace) × (1 + s·⌊w/stepEvery⌋)。
 * 前 growthGrace 波仅走基础缓增，使前期血量维持在 100~200；之后叠加灵签追赶项。
 */
export function endlessHpMul(wave: number, curve: EndlessCurve): number {
  const growth = 1 + endlessSignGrowth(curve);
  return (1 + curve.alpha * wave + curve.beta * wave * wave)
    * Math.pow(growth, Math.max(0, wave - curve.growthGrace))
    * (1 + curve.step * Math.floor(wave / curve.stepEvery));
}

/** 无限模式首领生命倍率：H_boss(w) = H(w)(1 + bossStep·⌊w/bossStepEvery⌋)。 */
export function endlessBossHpMul(wave: number, curve: EndlessCurve): number {
  return endlessHpMul(wave, curve)
    * (1 + curve.bossStep * Math.floor(wave / curve.bossStepEvery));
}

/** 无限模式本波精英数量：保底 1，每 every 波 +1，且不超过 cap 与 shareCap。 */
export function endlessEliteCount(wave: number, count: number, cfg: EndlessEliteConfig): number {
  return Math.max(1, Math.min(cfg.cap, 1 + Math.floor(wave / cfg.every), Math.floor(count * cfg.shareCap)));
}

/** 当前波次首领档位：majorEvery 的倍数出大首领，miniEvery 的倍数出小首领，其余无。 */
export function endlessBossTier(wave: number, cfg: EndlessBossConfig): 'mini' | 'major' | null {
  if (wave % cfg.majorEvery === 0) return 'major';
  if (wave % cfg.miniEvery === 0) return 'mini';
  return null;
}

/** 无限模式大首领数量：起始波后错峰增加，最多 maxCount 只，取代单个无限增强。 */
export function endlessBossCount(wave: number, cfg: ControlResistConfig): number {
  const m = cfg.multiBoss;
  if (wave < m.startWave) return 1;
  return Math.min(m.maxCount, 2 + Math.floor((wave - m.startWave) / m.extraEvery));
}

/** 二档精英出现概率：heavyStart 前为 0，之后线性递增至 heavyCap。 */
export function endlessHeavyChance(wave: number, cfg: EndlessEliteConfig): number {
  if (wave < cfg.heavyStart) return 0;
  return Math.min(cfg.heavyCap, cfg.heavyBase + cfg.heavyStep * (wave - cfg.heavyStart));
}

/** 按权重从候选词条族中抽取一个。 */
function weightedPick(pool: string[], weights: Record<string, number>, rng: () => number): string {
  const total = pool.reduce((sum, key) => sum + (weights[key] ?? 0), 0);
  let roll = rng() * total;
  for (const key of pool) {
    roll -= weights[key] ?? 0;
    if (roll <= 0) return key;
  }
  return pool[pool.length - 1];
}

/**
 * 生成首领的随机属性强化词条（分级天赋 id）。
 * 层数随波次增长，程度按 gradeAt 分轻/中/重，互斥组保证生命与护盾强化不叠乘。
 */
export function endlessBossAugments(
  wave: number, hasShield: boolean, cfg: EndlessBossConfig, rng: () => number,
): string[] {
  const aug = cfg.augment;
  const tier = endlessBossTier(wave, cfg);
  const layers = Math.min(aug.maxLayers, 1 + Math.floor(wave / aug.step));
  const grade = wave < aug.gradeAt[0] ? 'light' : wave < aug.gradeAt[1] ? 'medium' : 'heavy';
  let pool = Object.keys(aug.weights);
  if (!hasShield) pool = pool.filter((k) => k !== 'shield');
  if (tier === 'mini' && wave < aug.breakMiniMinWave) pool = pool.filter((k) => k !== 'break');

  const picked: string[] = [];
  for (let i = 0; i < layers && pool.length > 0; i++) {
    const key = weightedPick(pool, aug.weights, rng);
    picked.push(key === 'break' ? 'break' : `${key}_${grade}`);
    for (const group of aug.exclusive) {
      if (group.includes(key)) pool = pool.filter((k) => !group.includes(k));
    }
    pool = pool.filter((k) => k !== key);
  }
  return picked;
}

/** 波次生成器：剧情 10 局按 stage 配置，无限模式按闭式曲线、精英保底与双档首领生成。 */
export class WaveSystem {
  constructor(private readonly registry: Registry) {}

  /** 从敌人天赋池随机抽取 count 个不重复天赋。 */
  pickTalents(count: number, rng: () => number): string[] {
    const pool = this.registry.catalog.enemies.talents
      .filter((t) => !t.id.includes('_'))
      .map((t) => t.id);
    const out: string[] = [];
    while (out.length < count && pool.length > 0) {
      out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    }
    return out;
  }

  /** 生成本轮刷怪时间表（含精英保底、5/10 波双档首领与强度倍率）。 */
  generate(params: WaveParams): PendingSpawn[] {
    const { stage, round, endless, rng } = params;
    const wave = params.endlessWave ?? round;
    const cfg = this.registry.catalog.progression['endlessMode预留'];
    const spawns: PendingSpawn[] = [];

    if (!endless) {
      const hpMul = stage.hpMul * (1 + (round - 1) * 0.18);
      const count = 8 + round * 4 + stage.stage * 2;
      const talents = this.pickTalents(Math.min(4, 1 + Math.floor(stage.stage / 3) + Math.floor(round / 3)), rng);
      const enemyPool = this.selectEnemyPool(stage.stage, false, wave);
      let at = 0;
      for (let i = 0; i < count; i++) {
        const defId = enemyPool[Math.floor(rng() * enemyPool.length)];
        spawns.push({
          at,
          enemyId: defId,
          pathIndex: Math.floor(rng() * this.pathCount(stage)),
          hpMul,
          talents: rng() < 0.35 ? [talents[Math.floor(rng() * talents.length)]] : [],
        });
        at += Math.max(0.35, 1.1 - stage.stage * 0.03 - wave * 0.02) * (0.7 + rng() * 0.6);
      }
      if (round === stage.rounds) {
        const bossIds = [stage.boss, ...(stage.extraBoss ? [stage.extraBoss] : [])];
        for (const bossId of bossIds) {
          spawns.push({
            at: at + 1.5,
            enemyId: bossId,
            pathIndex: bossIds.length > 1 ? bossIds.indexOf(bossId) % this.pathCount(stage) : 0,
            hpMul,
            talents,
            controlTier: 'major',
          });
        }
      }
      return spawns;
    }

    const { curve, elite, boss } = cfg;
    const hpMul = endlessHpMul(wave, curve);
    const bossHpMul = endlessBossHpMul(wave, curve);
    const count = Math.min(curve.countCap, curve.countBase + curve.countPerWave * wave);
    const interval = Math.max(curve.intervalMin, curve.intervalBase - curve.intervalDecay * wave);
    const waveTalents = this.pickTalents(
      Math.min(curve.talentCap, curve.talentBase + Math.floor((wave - 1) / curve.talentPerWaves)), rng,
    );
    const enemyPool = this.selectEnemyPool(stage.stage, true, wave);
    const heavyChance = endlessHeavyChance(wave, elite);
    const eliteCount = endlessEliteCount(wave, count, elite);
    const eliteSlots = new Set<number>();
    for (let i = 0; i < eliteCount; i++) {
      eliteSlots.add(Math.min(count - 1, Math.round((i + 1) * count / (eliteCount + 1)) - 1));
    }

    const ats: number[] = [];
    let at = 0;
    for (let i = 0; i < count; i++) {
      ats.push(at);
      at += interval * (0.7 + rng() * 0.6);
    }
    for (let i = 0; i < count; i++) {
      const isElite = eliteSlots.has(i);
      const pool = isElite
        ? (rng() < heavyChance ? elite.tier2 : elite.tier1)
        : enemyPool;
      const defId = pool[Math.floor(rng() * pool.length)];
      spawns.push({
        at: ats[i],
        enemyId: defId,
        pathIndex: Math.floor(rng() * this.pathCount(stage)),
        hpMul,
        elite: isElite,
        talents: !isElite && rng() < 0.35 ? [waveTalents[Math.floor(rng() * waveTalents.length)]] : [],
      });
    }

    const tier = endlessBossTier(wave, boss);
    if (tier && rng() < boss.chance) {
      const pool = tier === 'major' ? boss.majorPool : boss.miniPool;
      const count = tier === 'major' ? endlessBossCount(wave, cfg.controlResist) : 1;
      const baseAt = ats[ats.length - 1] * boss.spawnPhase + 0.8;
      const basePath = Math.floor(rng() * this.pathCount(stage));
      const paths = this.pathCount(stage);
      for (let i = 0; i < count; i++) {
        const bossId = pool[Math.floor(rng() * pool.length)];
        const def = this.registry.enemyById.get(bossId);
        const hasShield = def?.shield != null;
        spawns.push({
          at: baseAt + i * cfg.controlResist.multiBoss.staggerSec,
          enemyId: bossId,
          pathIndex: (basePath + i) % paths,
          hpMul: bossHpMul,
          talents: endlessBossAugments(wave, hasShield, boss, rng),
          bossTier: tier,
          controlTier: i === 0 ? tier : cfg.controlResist.multiBoss.extraControlTier,
          shieldRatio: boss.shieldRatio[tier],
          leakDamage: boss.leakDamage[tier],
        });
      }
    }
    void params.level;
    return spawns.sort((a, b) => a.at - b.at);
  }

  /** 读取指定棋阵的入口路径条数。 */
  private pathCount(stage: StageEntry): number {
    return this.registry.mapById.get(stage.map)?.paths.length ?? 1;
  }

  /** 按局次或无限波次挑选可用敌人原型池；无限模式精英与首领由独立算法控制。 */
  private selectEnemyPool(stageNo: number, endless: boolean, wave: number): string[] {
    const early = ['hillichurl', 'archer', 'shaman', 'brute'];
    const mid = [...early, 'abyssMage', 'ruinGuard'];
    const late = [...mid, 'ruinHunter', 'bossCryo'];
    if (endless) return ['hillichurl', 'archer', 'shaman'];
    void wave;
    if (stageNo <= 3) return early;
    if (stageNo <= 7) return mid;
    return late;
  }
}
