import { AudioManager } from './audio/AudioManager';
import { catalog, validateCatalog } from './data/catalog';
import { GameCore } from './core/game';
import { FixedStepLoop } from './core/loop';
import { DEFAULT_VARIANT_RULES, rulesForElements } from './core/variant';
import { PixiRenderer } from './render/PixiRenderer';
import { AppUI } from './ui/app';
import { ENABLE_ELEMENTS_KEY } from './ui/constants';

async function bootstrap(): Promise<void> {
  const check = validateCatalog(catalog);
  if (!check.ok) console.error('目录校验失败：', check.errors);

  let enableElements = DEFAULT_VARIANT_RULES.enableReactions;
  try {
    const saved = localStorage.getItem(ENABLE_ELEMENTS_KEY);
    if (saved === '1' || saved === '0') enableElements = saved === '1';
  } catch { /* 忽略隐私模式 */ }
  const game = new GameCore(catalog, Math.random, window.localStorage, rulesForElements(enableElements));
  const host = document.getElementById('canvas-host')!;
  const renderer = new PixiRenderer(host, catalog);
  await renderer.init();

  let lastFrame = performance.now();
  const loop = new FixedStepLoop(
    (dt) => {
      game.tickCooldowns(dt);
      game.step(dt);
    },
    () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;
      renderer.render(game.getSnapshot(), game.compiler.stats, dt);
    },
    60,
    8,
    (realDt) => game.tickAutoStart(realDt),
  );
  const audio = new AudioManager();
  const ui = new AppUI(game, renderer, loop, audio);
  ui.mount();
  ui.setStats(game.compiler.stats);
  loop.start();

  // 性能埋点集中展示在可拖动调试面板中；连续低帧率自动降档，回升后滞回恢复
  let lowFpsStreak = 0;
  let highFpsStreak = 0;
  window.setInterval(() => {
    const s = loop.getStats();
    // 自适应降级与调试面板无关，面板未打开时同样生效
    if (s.fps > 0 && s.fps < 30) { lowFpsStreak++; highFpsStreak = 0; }
    else if (s.fps >= 50) { highFpsStreak++; lowFpsStreak = 0; }
    else { lowFpsStreak = 0; highFpsStreak = 0; }
    if (lowFpsStreak >= 3) renderer.setQuality('low');
    else if (highFpsStreak >= 6) renderer.setQuality('high');
    const perfEl = document.getElementById('perf-panel');
    if (!perfEl) return;
    const detail = renderer.getPerfDetail();
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    const heapMb = memory ? (memory.usedJSHeapSize / 1048576).toFixed(1) : 'n/a';
    perfEl.innerHTML = [
      `<div class="row"><span>后端 / 画质</span><span class="ok">${renderer.getBackend()} / ${detail.quality === 'low' ? '低' : '高'}</span></div>`,
      `<div class="row"><span>FPS</span><span class="ok">${s.fps}</span></div>`,
      `<div class="row"><span>逻辑 / 渲染</span><span>${s.logicMs.toFixed(2)} / ${(detail.rebuildMs + detail.submitMs).toFixed(2)} ms</span></div>`,
      `<div class="row"><span>重建 / 提交</span><span>${detail.rebuildMs.toFixed(2)} / ${detail.submitMs.toFixed(2)} ms</span></div>`,
      `<div class="row"><span>敌 / 弹 / 塔</span><span>${game.enemies.length} / ${game.projectiles.length} / ${game.towers.length}</span></div>`,
      `<div class="row"><span>浮字 / 纹理</span><span>${detail.fxTexts} / ${detail.activeTextures}</span></div>`,
      `<div class="row"><span>JS 堆</span><span>${heapMb} MB</span></div>`,
    ].join('');
  }, 500);

  Object.assign(window, { JQ: { game, renderer, loop, ui, audio, catalog, validateCatalog } });
}

bootstrap().catch((err) => {
  console.error('初始化失败：', err);
});
