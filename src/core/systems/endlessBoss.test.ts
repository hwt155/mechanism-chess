import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { GameCore, type SaveStore } from '../game';
import { Registry } from '../registry';
import { DEFAULT_VARIANT_RULES, FULL_RULES } from '../variant';
import {
  endlessBossAugments, endlessBossHpMul, endlessBossTier,
  endlessEliteCount, endlessHeavyChance, endlessHpMul, WaveSystem,
} from './wave';

const cfg = catalog.progression['endlessMode预留'];

function store(): SaveStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

function rng(seed = 11): () => number {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function newGame(rules = DEFAULT_VARIANT_RULES): GameCore {
  const g = new GameCore(catalog, rng(), store(), rules);
  g.setDebugUnlocked(true);
  g.startStage(1, true);
  return g;
}

describe('无限模式闭式强度曲线', () => {
  it('H(w) 与 H_boss(w) 单调递增且首领倍率高于普通怪', () => {
    for (let w = 1; w < 40; w++) {
      expect(endlessHpMul(w + 1, cfg.curve)).toBeGreaterThan(endlessHpMul(w, cfg.curve));
      expect(endlessBossHpMul(w + 1, cfg.curve)).toBeGreaterThan(endlessBossHpMul(w, cfg.curve));
      expect(endlessBossHpMul(w, cfg.curve)).toBeGreaterThanOrEqual(endlessHpMul(w, cfg.curve));
    }
    expect(endlessHpMul(10, cfg.curve)).toBeCloseTo(3.546, 2);
    expect(endlessBossHpMul(10, cfg.curve)).toBeCloseTo(3.900, 2);
    // 前 5 波基础血量维持一二百，随后按灵签追赶倍率加速上升
    const basic = (w: number) => 150 * endlessHpMul(w, cfg.curve);
    expect(basic(1)).toBeGreaterThanOrEqual(100);
    expect(basic(1)).toBeLessThanOrEqual(200);
    expect(basic(5)).toBeGreaterThanOrEqual(150);
    expect(basic(5)).toBeLessThanOrEqual(250);
    // 每波敌人倍率增速持续高于预期灵签单波收益（1.14^1.2），保证后期难度单调抬升
    const expectedSignGrowth = Math.pow(1 + cfg.curve.signPowerPerPick, cfg.curve.signPerWave);
    for (const w of [6, 10, 15, 20, 30, 40]) {
      expect(endlessHpMul(w + 1, cfg.curve) / endlessHpMul(w, cfg.curve))
        .toBeGreaterThan(expectedSignGrowth);
    }
  });
});

describe('精英保底递增算法', () => {
  it('每波至少 1 只精英且随波次增长，不超过 shareCap 与 cap', () => {
    let prev = 0;
    for (let w = 1; w <= 40; w++) {
      const count = Math.min(cfg.curve.countCap, cfg.curve.countBase + cfg.curve.countPerWave * w);
      const elite = endlessEliteCount(w, count, cfg.elite);
      expect(elite).toBeGreaterThanOrEqual(1);
      expect(elite).toBeLessThanOrEqual(Math.floor(count * cfg.elite.shareCap));
      expect(elite).toBeGreaterThanOrEqual(prev);
      prev = elite;
    }
    expect(endlessEliteCount(1, 13, cfg.elite)).toBe(1);
    expect(endlessEliteCount(10, 40, cfg.elite)).toBe(4);
    expect(endlessEliteCount(30, 100, cfg.elite)).toBe(11);
    expect(endlessHeavyChance(3, cfg.elite)).toBe(0);
    expect(endlessHeavyChance(20, cfg.elite)).toBe(0.55);
  });
});

describe('5/10 波双档首领算法', () => {
  it('5 倍数出小首领、10 倍数出大首领且取代小首领，其余波次无首领', () => {
    for (let w = 1; w <= 30; w++) {
      const tier = endlessBossTier(w, cfg.boss);
      if (w % 10 === 0) expect(tier).toBe('major');
      else if (w % 5 === 0) expect(tier).toBe('mini');
      else expect(tier).toBeNull();
    }
  });

  it('固定种子下波次表含精英保底、首领恰好 1 只且按入场时刻排序', () => {
    const registry = new Registry(catalog);
    const wave = new WaveSystem(registry);
    const stage = registry.stageByNo.get(1)!;
    for (const w of [1, 5, 10, 15, 20, 30]) {
      const spawns = wave.generate({ stage, round: w, level: 1, endless: true, endlessWave: w, rng: rng(w) });
      const count = Math.min(cfg.curve.countCap, cfg.curve.countBase + cfg.curve.countPerWave * w);
      const elite = endlessEliteCount(w, count, cfg.elite);
      const elites = spawns.filter((s) => !s.bossTier && cfg.elite.tier1.concat(cfg.elite.tier2).includes(s.enemyId));
      expect(elites.length).toBe(elite);
      expect(spawns.filter((s) => s.elite).length).toBe(elite);
      expect(spawns.length).toBe(count + (endlessBossTier(w, cfg.boss) ? 1 : 0));
      const bosses = spawns.filter((s) => s.bossTier);
      expect(bosses.length).toBe(endlessBossTier(w, cfg.boss) ? 1 : 0);
      expect(spawns.every((s, i) => i === 0 || s.at >= spawns[i - 1].at)).toBe(true);
    }
  });

  it('身份随机覆盖全池：不同种子可抽到全部小首领与大首领', () => {
    const registry = new Registry(catalog);
    const wave = new WaveSystem(registry);
    const stage = registry.stageByNo.get(1)!;
    const miniIds = new Set<string>();
    const majorIds = new Set<string>();
    for (let seed = 1; seed <= 80; seed++) {
      const s5 = wave.generate({ stage, round: 5, level: 1, endless: true, endlessWave: 5, rng: rng(seed) });
      const s10 = wave.generate({ stage, round: 10, level: 1, endless: true, endlessWave: 10, rng: rng(seed) });
      miniIds.add(s5.find((s) => s.bossTier === 'mini')!.enemyId);
      majorIds.add(s10.find((s) => s.bossTier === 'major')!.enemyId);
    }
    expect(miniIds).toEqual(new Set(cfg.boss.miniPool));
    expect(majorIds).toEqual(new Set(cfg.boss.majorPool));
  });
});

describe('首领随机属性强化算法', () => {
  it('层数与程度随波次增长，同一次强化不重复且生命/护盾互斥', () => {
    for (let w of [5, 10, 15, 20, 30]) {
      const ids = endlessBossAugments(w, true, cfg.boss, rng(w));
      expect(ids.length).toBe(Math.min(4, 1 + Math.floor(w / 10)));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.some((id) => id.startsWith('hp_')) && ids.some((id) => id.startsWith('shield_'))).toBe(false);
      const grade = w < 15 ? 'light' : w < 30 ? 'medium' : 'heavy';
      expect(ids.every((id) => id === 'break' || id.endsWith(`_${grade}`))).toBe(true);
      expect(endlessBossAugments(w, true, cfg.boss, rng(w))).toEqual(ids);
    }
  });

  it('无盾首领排除护盾词条，20 波前小首领排除破阵', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const noShield = endlessBossAugments(30, false, cfg.boss, rng(seed));
      expect(noShield.some((id) => id.startsWith('shield_'))).toBe(false);
      const earlyMini = endlessBossAugments(5, true, cfg.boss, rng(seed));
      expect(earlyMini).not.toContain('break');
    }
    const mini20 = endlessBossAugments(20, true, cfg.boss, rng(7));
    expect(mini20.length).toBe(3);
  });
});

describe('无限模式首领战斗结算', () => {
  it('首领按独立天赋、护盾比例与漏怪伤害生成，击杀触发阵枢恢复且不溢出', () => {
    const g = newGame(FULL_RULES);
    g.wave = 10;
    g.startRound();
    const boss = g.roundSpawns.find((s) => s.bossTier === 'major')!;
    expect(boss).toBeDefined();
    expect(boss.talents.every((id) => id === 'break' || /_(light|medium|heavy)$/.test(id))).toBe(true);
    g.clearPendingSpawns();
    g.spawnEnemy(boss!);
    const e = g.enemies[0];
    expect(e.bossTier).toBe('major');
    expect(e.coreDamageAdd).toBe(2);
    expect(e.shield?.maxHp).toBeCloseTo(e.maxHp * cfg.boss.shieldRatio.major, 0);
    g.coreHp = 15;
    g.onKill(e);
    expect(g.coreHp).toBe(17);
    expect(g.effects.some((f) => f.kind === 'text' && f.label === '阵枢恢复 +2')).toBe(true);
    expect(g.effects.some((f) => f.kind === 'coreRestore' && f.element === 'recovery')).toBe(true);
    g.coreHp = g.maxCoreHp;
    g.spawnEnemy(boss);
    g.onKill(g.enemies[1]);
    expect(g.coreHp).toBe(g.maxCoreHp);
  });

  it('纯伤害变体下首领不生成护盾，护盾强化词条不产生效果', () => {
    const g = newGame(DEFAULT_VARIANT_RULES);
    g.wave = 10;
    g.startRound();
    const boss = g.roundSpawns.find((s) => s.bossTier === 'major')!;
    g.clearPendingSpawns();
    g.spawnEnemy({ ...boss, talents: ['shield_heavy'] });
    expect(g.enemies[0].shield).toBeNull();
    expect(g.enemies[0].bossTier).toBe('major');
  });
});
