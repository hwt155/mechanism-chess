import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import type { AggregateStats } from '../types';
import { GameCore, type SaveStore } from '../game';
import { Registry } from '../registry';
import { FULL_RULES } from '../variant';
import {
  applyHardControl, applyKnockback, applySlow, buildControlState, tickControl,
} from './control';
import { createCombatContext } from './context';
import { updateEnemies } from './motion';
import { buildRuntimeEnemy } from './spawn';
import { endlessBossCount, WaveSystem } from './wave';

const cfg = catalog.progression['endlessMode预留'].controlResist;
const stats = { global: { enemyHpMul: 1, enemyDefAdd: 0 } } as AggregateStats;

function makeEnemy(tier: 'mini' | 'major' | null, wave = 10, defId = 'bossGeo') {
  return buildRuntimeEnemy(
    { enemyId: defId, pathIndex: 0, hpMul: 1, talents: [], controlTier: tier ?? undefined },
    {
      catalog, registry: new Registry(catalog), stats,
      paths: [[[0, 5], [19, 5]]], rng: () => 0.5, nextId: () => 1,
      rules: FULL_RULES, wave,
    },
  )!;
}

function advance(e: ReturnType<typeof makeEnemy>, seconds: number): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) tickControl(e, 1 / 60, cfg);
}

function store(): SaveStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

function rng(seed = 11): () => number {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

describe('普通敌人控制手感保持不变', () => {
  it('冻结与禁锢按时解除，结束后 0.3s 免控窗内不可续杯', () => {
    const e = makeEnemy(null, 10, 'hillichurl');
    applyHardControl(e, 'freeze', 1.5, cfg);
    expect(e.frozenTimer).toBe(1.5);
    expect(applyHardControl(e, 'bind', 0.5, cfg)).toBe(0); // 已受控期间不叠加第二种硬控
    expect(e.bindTimer).toBe(0);
    advance(e, 1.5);
    expect(e.frozenTimer).toBe(0);
    expect(e.control.immuneTimer).toBeCloseTo(cfg.normalImmuneSec);
    expect(applyHardControl(e, 'bind', 0.5, cfg)).toBe(0); // 短免控窗内不可续杯
    advance(e, cfg.normalImmuneSec);
    expect(applyHardControl(e, 'bind', 0.5, cfg)).toBe(0.5);
    expect(e.bindTimer).toBe(0.5);
    advance(e, 0.5);
    expect(e.bindTimer).toBe(0);
  });

  it('普通敌人被禁锢后到时恢复沿路径移动', () => {
    const g = new GameCore(catalog, rng(), store(), FULL_RULES);
    g.startStage(1);
    const ctx = createCombatContext(g);
    ctx.paths = [[[0, 5], [19, 5]]];
    const e = makeEnemy(null, 10, 'hillichurl');
    ctx.enemies = [e];
    applyHardControl(e, 'bind', 0.5, ctx.control);
    const startProgress = e.progress;
    // 0.5s 硬控共 30 步，第 30 步计时归零并当帧恢复移动，故前 29 步应静止
    for (let i = 0; i < 29; i++) updateEnemies(1 / 60, ctx);
    expect(e.progress).toBe(startProgress);
    for (let i = 0; i < 60; i++) updateEnemies(1 / 60, ctx);
    expect(e.bindTimer).toBe(0);
    expect(e.progress).toBeGreaterThan(startProgress);
  });

  it('硬控无递减、仅 0.3s 短免控窗，多减速可叠加至最低 10% 移速，击退不衰减', () => {
    const e = makeEnemy(null, 10, 'hillichurl');
    expect(e.control.tier).toBeNull();
    for (let i = 0; i < 3; i++) {
      expect(applyHardControl(e, 'freeze', 3, cfg)).toBe(3);
      advance(e, 3);
      expect(e.control.immuneTimer).toBeCloseTo(cfg.normalImmuneSec);
      advance(e, cfg.normalImmuneSec);
      expect(e.control.immuneTimer).toBe(0);
    }
    expect(e.control.ccStreak).toBe(0);
    applySlow(e, 0.2, 'collect', 5, cfg);
    applySlow(e, 0.25, 'chillSlow', 5, cfg);
    applySlow(e, 0.3, 'repel', 5, cfg);
    expect(e.slowFactor).toBeCloseTo(0.7); // 普通档取最强减速系数 min(0.8, 0.75, 0.7)
    applySlow(e, 0.9, 'heavyChill', 5, cfg);
    expect(e.slowFactor).toBeCloseTo(0.1); // 触底 10% 移速
    expect(applyKnockback(e, 30, cfg)).toBe(30);
    expect(applyKnockback(e, 30, cfg)).toBe(30);
  });
});

describe('首领硬控边际递减与免控窗', () => {
  it('连续硬控按阶梯递减，结束后进入免控窗且免疫窗内不可续杯', () => {
    const e = makeEnemy('major', 10);
    const durations: number[] = [];
    for (let i = 0; i < 5; i++) {
      expect(e.control.immuneTimer).toBe(0);
      const d = applyHardControl(e, i % 2 ? 'bind' : 'freeze', 3, cfg);
      durations.push(d);
      // 推进至硬控结束，触发免控窗
      advance(e, d + 0.05);
      expect(e.control.immuneTimer).toBeGreaterThan(0);
      // 免控窗内再次施加冻结/绊缚完全无效
      expect(applyHardControl(e, 'freeze', 3, cfg)).toBe(0);
      expect(applyHardControl(e, 'bind', 3, cfg)).toBe(0);
      expect(e.frozenTimer).toBe(0);
      expect(e.bindTimer).toBe(0);
      // 等待免控窗结束再进入下一轮
      advance(e, e.control.immuneTimer + 0.05);
    }
    expect(durations[0]).toBeCloseTo(0.8);
    expect(durations[1]).toBeCloseTo(0.6825, 4);
    expect(durations[2]).toBeCloseTo(0.42, 4);
    expect(durations[3]).toBeCloseTo(0.2625, 4);
    expect(durations[4]).toBeCloseTo(cfg.diminishing.minHardDuration);
    expect(e.control.ccStreak).toBe(4);
  });

  it('脱离控制 3 秒后递减层数逐层回落', () => {
    const e = makeEnemy('major', 10);
    for (let i = 0; i < 3; i++) {
      const d = applyHardControl(e, 'freeze', 3, cfg);
      expect(d).toBeGreaterThan(0);
      advance(e, d + 0.05);
      advance(e, e.control.immuneTimer + 0.05);
    }
    expect(e.control.ccStreak).toBe(3);
    advance(e, 2.8);
    expect(e.control.ccStreak).toBe(3); // 免控期内不回落
    advance(e, 0.3);
    expect(e.control.ccStreak).toBe(2);
    advance(e, 3.2);
    expect(e.control.ccStreak).toBe(1);
  });
});

describe('随波次增强并封顶的首领免疫档', () => {
  it('大首领 1/16/31/60 波依次增强并在 31 波封顶，小首领固定', () => {
    const s1 = buildControlState('major', 1, cfg);
    const s16 = buildControlState('major', 16, cfg);
    const s31 = buildControlState('major', 31, cfg);
    const s60 = buildControlState('major', 60, cfg);
    expect([s1, s16, s31].map((s) => s.hardDurationMul)).toEqual([0.35, 0.25, 0.15]);
    expect([s1, s16, s31].map((s) => s.immuneSec)).toEqual([2.5, 3, 3]);
    expect([s1, s16, s31].map((s) => s.minSpeedFactor)).toEqual([0.65, 0.7, 0.75]);
    expect(s60.hardDurationMul).toBe(s31.hardDurationMul);
    expect(s60.minSpeedFactor).toBe(s31.minSpeedFactor);
    expect(s31.hardDurationCap).toBeLessThan(s1.hardDurationCap);
    expect(buildControlState('mini', 40, cfg).hardDurationMul).toBe(cfg.tiers.mini.hardDurationMul);
  });

  it('多减速源按边际递减结算并受最低移速下限保护，到期恢复', () => {
    const e = makeEnemy('major', 31);
    applySlow(e, 0.8, 'collect', 5, cfg);
    expect(e.slowFactor).toBeCloseTo(0.75); // 单源触底 0.75
    applySlow(e, 0.25, 'chillSlow', 5, cfg);
    applySlow(e, 0.3, 'repel', 5, cfg);
    // 最强 0.8 × 0.5^(3-1) = 0.2 → slowFactor = 0.8，多源边际递减
    expect(e.slowFactor).toBeCloseTo(0.8);
    applySlow(e, 0.7, 'repel', 5, cfg); // 同来源幂等覆盖，不额外增加来源数
    expect(e.slowFactor).toBeCloseTo(0.8);
    advance(e, 5.2);
    expect(e.slowFactor).toBe(1);
  });

  it('击退按免疫档与连击次数衰减，2 秒后恢复', () => {
    const major = makeEnemy('major', 10);
    expect(applyKnockback(major, 30, cfg)).toBeCloseTo(7.5);
    expect(applyKnockback(major, 30, cfg)).toBeCloseTo(3.75);
    expect(applyKnockback(major, 30, cfg)).toBeCloseTo(1.875);
    advance(major, 2.1);
    expect(applyKnockback(major, 30, cfg)).toBeCloseTo(7.5);
    expect(applyKnockback(makeEnemy('mini', 10), 30, cfg)).toBeCloseTo(15);
  });
});

describe('剧情 BOSS 与错峰多首领生成', () => {
  it('剧情最终波 BOSS 标记 controlTier 但不改变 bossTier', () => {
    const registry = new Registry(catalog);
    const wave = new WaveSystem(registry);
    const stage = registry.stageByNo.get(2)!;
    const spawns = wave.generate({ stage, round: stage.rounds, level: 1, endless: false, rng: rng(3) });
    const bosses = spawns.filter((s) => s.controlTier === 'major');
    expect(bosses.length).toBeGreaterThanOrEqual(1);
    expect(bosses.every((s) => s.bossTier === undefined)).toBe(true);
    const g = new GameCore(catalog, rng(), store(), FULL_RULES);
    g.setDebugUnlocked(true);
    g.startStage(2, false);
    g.wave = stage.rounds;
    g.startRound();
    g.clearPendingSpawns();
    g.spawnEnemy(bosses[0]);
    expect(g.enemies[0].control.tier).toBe('major');
    expect(g.enemies[0].bossTier).toBeNull();
  });

  it('40 波起错峰生成多只大首领，额外首领采用 mini 免疫档', () => {
    expect(endlessBossCount(30, cfg)).toBe(1);
    expect(endlessBossCount(40, cfg)).toBe(2);
    expect(endlessBossCount(60, cfg)).toBe(3);
    expect(endlessBossCount(90, cfg)).toBe(3);
    const registry = new Registry(catalog);
    const wave = new WaveSystem(registry);
    const stage = registry.stageByNo.get(1)!;
    for (const w of [40, 60]) {
      const spawns = wave.generate({ stage, round: w, level: 1, endless: true, endlessWave: w, rng: rng(w) });
      const bosses = spawns.filter((s) => s.bossTier === 'major');
      expect(bosses.length).toBe(endlessBossCount(w, cfg));
      expect(bosses[0].controlTier).toBe('major');
      expect(bosses.slice(1).every((s) => s.controlTier === cfg.multiBoss.extraControlTier)).toBe(true);
      const paths = registry.mapById.get(stage.map)?.paths.length ?? 1;
      for (let i = 1; i < bosses.length; i++) {
        expect(bosses[i].at - bosses[i - 1].at).toBeCloseTo(cfg.multiBoss.staggerSec);
        if (paths > 1) expect(bosses[i].pathIndex).not.toBe(bosses[i - 1].pathIndex);
      }
      expect(spawns.every((s, i) => i === 0 || s.at >= spawns[i - 1].at)).toBe(true);
    }
  });

  it('对局内首领连续冻结不会永久定身，总受控时长受免疫档约束', () => {
    const g = new GameCore(catalog, rng(), store(), FULL_RULES);
    g.setDebugUnlocked(true);
    g.startStage(1, true);
    g.wave = 40;
    g.startRound();
    const bossSpawn = g.roundSpawns.find((s) => s.bossTier === 'major' && s.controlTier === 'major')!;
    g.clearPendingSpawns();
    g.spawnEnemy(bossSpawn);
    const e = g.enemies[0];
    expect(e.control.tier).toBe('major');
    expect(e.control.hardDurationMul).toBe(0.15);
    let frozenSteps = 0;
    for (let cycle = 0; cycle < 4; cycle++) {
      const d = applyHardControl(e, 'freeze', 2, cfg);
      advance(e, d + 0.05);
      expect(e.control.immuneTimer).toBeGreaterThan(0);
      frozenSteps += Math.round(d * 60);
      expect(applyHardControl(e, 'freeze', 2, cfg)).toBe(0); // 免疫窗内不能续杯
      advance(e, e.control.immuneTimer + 0.05);
    }
    expect(frozenSteps / 60).toBeLessThan(1.5);
    expect(e.control.ccStreak).toBeGreaterThanOrEqual(1);
  });
});
