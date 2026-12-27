import type { StageEntry } from '../../data/schema';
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

/** 波次生成器：剧情 10 局按 stage 配置，肉鸽无限模式按 progression.json 公式外推。 */
export class WaveSystem {
  constructor(private readonly registry: Registry) {}

  /** 从敌人天赋池随机抽取 count 个不重复天赋。 */
  pickTalents(count: number, rng: () => number): string[] {
    const pool = this.registry.catalog.enemies.talents.map((t) => t.id);
    const out: string[] = [];
    while (out.length < count && pool.length > 0) {
      out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    }
    return out;
  }

  /** 生成本轮刷怪时间表（含末轮/每 5 波 BOSS 与强度倍率）。 */
  generate(params: WaveParams): PendingSpawn[] {
    const { stage, round, endless, rng } = params;
    const wave = params.endlessWave ?? round;
    const formula = this.registry.catalog.progression['endlessMode预留'];
    const hpMul = endless
      ? Math.pow(1.12, wave) * (1 + 0.02 * Math.pow(wave, 1.35))
      : stage.hpMul * (1 + (round - 1) * 0.18);

    const baseCount = endless ? 10 + wave * 3 : 8 + round * 4 + stage.stage * 2;
    const count = Math.min(120, baseCount);
    const talents = endless
      ? this.pickTalents(Math.min(6, 2 + Math.floor(wave / 4)), rng)
      : this.pickTalents(Math.min(4, 1 + Math.floor(stage.stage / 3) + Math.floor(round / 3)), rng);

    const enemyPool = this.selectEnemyPool(stage.stage, endless, wave);
    const spawns: PendingSpawn[] = [];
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

    const isFinalRound = endless ? wave % 5 === 0 : round === stage.rounds;
    if (isFinalRound) {
      const bossIds = endless
        ? ['bossCryo', 'bossGeo', 'bossElectro', 'ruinGuard', 'ruinHunter']
        : [stage.boss, ...(stage.extraBoss ? [stage.extraBoss] : [])];
      for (const bossId of bossIds) {
        spawns.push({
          at: at + 1.5,
          enemyId: bossId,
          pathIndex: bossIds.length > 1 ? bossIds.indexOf(bossId) % this.pathCount(stage) : 0,
          hpMul,
          talents,
        });
      }
    }
    void formula;
    void params.level;
    return spawns;
  }

  /** 读取指定棋阵的入口路径条数。 */
  private pathCount(stage: StageEntry): number {
    return this.registry.mapById.get(stage.map)?.paths.length ?? 1;
  }

  /** 按局次或无限波次挑选可用敌人原型池。 */
  private selectEnemyPool(stageNo: number, endless: boolean, wave: number): string[] {
    const early = ['hillichurl', 'archer', 'shaman', 'brute'];
    const mid = [...early, 'abyssMage', 'ruinGuard'];
    const late = [...mid, 'ruinHunter', 'bossCryo'];
    if (endless) return wave < 4 ? early : wave < 10 ? mid : late;
    if (stageNo <= 3) return early;
    if (stageNo <= 7) return mid;
    return late;
  }
}
