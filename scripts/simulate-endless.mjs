/**
 * 无限模式无渲染对局强度模拟：直接驱动 GameCore 固定步长，不依赖 Pixi/DOM。
 * 用法：node scripts/simulate-endless.mjs [--runs=10] [--max-wave=30] [--elements]
 * 默认对比「14 座机关上限」与「无机关安置点位上限」两种场景。
 */
import { createServer } from 'vite';

const argv = new Set(process.argv.slice(2));
const numArg = (name, fallback) => {
  const hit = [...argv].find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.split('=')[1]) : fallback;
};
const runs = numArg('runs', 10);
const maxWave = numArg('max-wave', 30);
const elements = argv.has('--elements');

const server = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});
try {
  const { catalog } = await server.ssrLoadModule('/src/data/catalog.ts');
  const { GameCore } = await server.ssrLoadModule('/src/core/game.ts');
  const { rulesForElements } = await server.ssrLoadModule('/src/core/variant.ts');
  const rules = rulesForElements(elements);

  const buildOrder = ['bow', 'thunder', 'ice', 'fire', 'water', 'wind', 'bow', 'thunder', 'amplify'];
  const qualityRank = { 橙: 3, 蓝: 2, 白: 1 };

  function memoryStore() {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  }
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  /** 策略机器人：优先经济机关，再按配比铺满可建基座，选签优先高品级非诡签。 */
  function runOne(seed, unlimited) {
    const simCatalog = unlimited
      ? structuredClone(catalog)
      : catalog;
    if (unlimited) simCatalog.progression['endlessMode预留'].softCaps.maxTowers = 999;
    const g = new GameCore(simCatalog, rng(seed), memoryStore(), rules);
    g.setDebugUnlocked(true);
    g.startStage(1, true);

    let bossKills = 0;
    let bossLeaks = 0;
    const off = g.onEvent((ev) => {
      if (ev.type === 'kill' && ev.value >= 120) bossKills++;
      if (ev.type === 'leak') {
        const loss = Number(/(\d+)/.exec(ev.text ?? '')?.[1] ?? 0);
        if (loss >= 2) bossLeaks++;
      }
    });
    const waves = [];
    let lastWave = 1;
    let steps = 0;
    const maxSteps = maxWave * 60 * 90;
    while (g.result !== 'lose' && g.wave <= maxWave && steps < maxSteps) {
      if (g.phase === 'sign') {
        const choices = g.signChoices
          .map((c, i) => ({ c, i }))
          .filter(({ c }) => c.sign.type !== 'gui' && c.sign.cost <= g.points)
          .sort((a, b) => (qualityRank[b.c.sign.quality] ?? 0) - (qualityRank[a.c.sign.quality] ?? 0));
        if (choices.length > 0) g.pickSign(choices[0].i);
        else g.skipSignPhase();
        continue;
      }
      if (g.phase === 'prep') {
        const pads = g.getPads();
        const occupied = new Set(g.towers.map((t) => `${Math.round(t.x)},${Math.round(t.y)}`));
        const empty = pads.filter((p) => !occupied.has(`${Math.round(p.x)},${Math.round(p.y)}`));
        for (const pad of empty) {
          if (g.towers.length === 0) {
            if (!g.buildTower('collect', pad.x, pad.y)) break;
            continue;
          }
          const pick = buildOrder[(g.towers.length - 1) % buildOrder.length];
          const def = simCatalog.towers.towers.find((t) => t.id === pick);
          if (g.points < def.cost) break;
          if (!g.buildTower(pick, pad.x, pad.y)) break;
        }
        g.startRound();
      }
      g.step(1 / 60);
      steps++;
      if (g.wave !== lastWave || g.result === 'lose') {
        waves.push({
          wave: lastWave, coreHp: g.coreHp, maxCoreHp: g.maxCoreHp,
          towers: g.towers.length, signs: g.selectedSigns.length,
          points: g.points, kills: g.stats.kills, elapsed: g.stats.elapsed,
        });
        lastWave = g.wave;
      }
    }
    off();
    return { waves, finalWave: g.wave, lost: g.result === 'lose', bossKills, bossLeaks };
  }

  function summarize(label, results) {
    const byWave = new Map();
    for (const r of results) {
      for (const w of r.waves) {
        const arr = byWave.get(w.wave) ?? [];
        arr.push(w);
        byWave.set(w.wave, arr);
      }
    }
    const avg = (arr, key) => arr.reduce((s, x) => s + x[key], 0) / arr.length;
    const waves = [...byWave.keys()].sort((a, b) => a - b);
    const ends = results.map((r) => r.finalWave).sort((a, b) => a - b);
    const quantile = (q) => ends[Math.min(ends.length - 1, Math.floor(q * ends.length))];
    console.log(`\n=== ${label}（${results.length} 局，目标 ${maxWave} 波，${elements ? '完整元素玩法' : '纯伤害变体'}）===`);
    console.log('波次 | 存活局数 | 平均完整值 | 平均留存 | 平均机关数 | 平均灵签数 | 平均奇术点');
    for (const w of waves.filter((n) => n <= maxWave && (n % 5 === 0 || n === 1))) {
      const arr = byWave.get(w);
      const hp = avg(arr, 'coreHp');
      const maxHp = avg(arr, 'maxCoreHp');
      console.log(
        `${String(w).padStart(4)} | ${String(arr.length).padStart(8)} | ${hp.toFixed(2).padStart(10)} `
        + `| ${(hp / maxHp * 100).toFixed(1).padStart(6)}% | ${avg(arr, 'towers').toFixed(1).padStart(10)} `
        + `| ${avg(arr, 'signs').toFixed(1).padStart(10)} | ${avg(arr, 'points').toFixed(0).padStart(11)}`,
      );
    }
    console.log(`结束波次：min=${ends[0]} / p50=${quantile(0.5)} / p95=${quantile(0.95)} / max=${ends[ends.length - 1]}`
      + `；失败率=${(results.filter((r) => r.lost).length / results.length * 100).toFixed(0)}%`
      + `；首领击杀=${results.reduce((s, r) => s + r.bossKills, 0)}，首领级漏怪(扣≥2)=${results.reduce((s, r) => s + r.bossLeaks, 0)}`);
  }

  for (const unlimited of [false, true]) {
    const results = [];
    for (let seed = 1; seed <= runs; seed++) results.push(runOne(seed * 7919, unlimited));
    summarize(unlimited ? '无机关安置点位上限（可建满全部基座）' : '当前 14 座机关上限', results);
  }
} finally {
  await server.close();
}
