import { catalog, validateCatalog } from './data/catalog';
import { FixedStepLoop } from './core/loop';
import { PixiRenderer } from './render/PixiRenderer';

const statusEl = document.getElementById('catalog-status')!;
const perfEl = document.getElementById('perf-panel')!;
const backendEl = document.getElementById('renderer-badge')!;
const hostEl = document.getElementById('canvas-host')!;

const check = validateCatalog(catalog);
statusEl.innerHTML = check.entries
  .map((e) => `<div class="row"><span>${e.name}</span><span class="${e.count === e.expected ? 'ok' : 'err'}">${e.count} / ${e.expected}</span></div>`)
  .concat(check.errors.map((err) => `<div class="row"><span class="err">${err}</span></div>`))
  .join('');

async function bootstrap(): Promise<void> {
  const renderer = new PixiRenderer(hostEl, catalog.maps);
  await renderer.init();
  backendEl.textContent = `渲染后端：${renderer.getBackend()}`;

  // M1 阶段逻辑步进为空，仅验证固定步长与埋点通路；M2 接入 GameCore.onStep。
  let lastLogicMs = 0;
  const loop = new FixedStepLoop(
    () => {},
    (_alpha, frameMs) => {
      renderer.renderFrame();
      lastLogicMs = loop.getStats().logicMs;
      void frameMs;
    },
  );
  loop.start();

  const perfTimer = window.setInterval(() => {
    const s = loop.getStats();
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    const heapMb = memory ? (memory.usedJSHeapSize / 1048576).toFixed(1) : 'n/a';
    perfEl.innerHTML = [
      `<div class="row"><span>FPS</span><span class="ok">${s.fps}</span></div>`,
      `<div class="row"><span>逻辑帧耗时</span><span>${lastLogicMs.toFixed(2)} ms</span></div>`,
      `<div class="row"><span>渲染耗时</span><span>${renderer.getLastRenderMs().toFixed(2)} ms</span></div>`,
      `<div class="row"><span>每帧步数</span><span>${s.steps}</span></div>`,
      `<div class="row"><span>JS 堆</span><span class="muted">${heapMb} MB</span></div>`,
    ].join('');
  }, 500);

  Object.assign(window, { JQ: { catalog, renderer, loop, perfTimer, validateCatalog } });
}

bootstrap().catch((err) => {
  statusEl.innerHTML += `<div class="row"><span class="err">初始化失败：${String(err)}</span></div>`;
  console.error(err);
});
