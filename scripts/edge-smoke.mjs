/**
 * Edge 浏览器端到端冒烟测试（playwright-core 驱动本机 Edge，无需下载浏览器）。
 * 前置：pnpm dev 已在 http://127.0.0.1:5173 运行。
 * 用法：pnpm test:e2e
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const URL = process.env.JQ_URL || 'http://127.0.0.1:5173/';
const EDGE_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
const edge = EDGE_CANDIDATES.find((p) => existsSync(p));
if (!edge) throw new Error('未找到本机 Microsoft Edge');

const outDir = path.resolve('artifacts');
mkdirSync(outDir, { recursive: true });

const errors = [];
const browser = await chromium.launch({
  executablePath: edge,
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

function assert(cond, msg) {
  if (!cond) throw new Error(`断言失败：${msg}`);
  console.log(`  ✓ ${msg}`);
}

try {
  console.log('1. 主标题页：首屏为标题画面，官方横幅加载成功');
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.JQ && document.querySelector('#canvas-host canvas'));
  // Vite dev 下 CSS 由 JS 注入，等待样式真正生效再断言布局
  await page.waitForFunction(() =>
    getComputedStyle(document.getElementById('title-screen')).position === 'fixed');
  await page.waitForTimeout(500);
  assert(await page.isVisible('#title-screen'), '首屏展示主标题页');
  assert(!(await page.isVisible('#stage-screen')) && !(await page.isVisible('#game-screen')),
    '关卡选择与对局页初始隐藏');
  assert((await page.textContent('.title-main')).includes('机关棋谭'), '标题包含「机关棋谭·灵妙之局」');
  assert((await page.locator('#btn-title-endless svg path').count()) >= 4, '无限模式按钮使用循环箭头图标');
  assert((await page.locator('#btn-title-debug').count()) === 0, '标题页右上角已移除调试按钮');
  const backend = await page.evaluate(() => window.JQ.renderer.getBackend());
  assert(backend && backend !== 'unknown', `Pixi 后端已就绪：${backend}`);
  const titleBox = await page.locator('.title-main').boundingBox();
  await page.mouse.move(titleBox.x + 10, titleBox.y + 10);
  await page.mouse.down();
  await page.mouse.move(titleBox.x + titleBox.width - 10, titleBox.y + titleBox.height - 10, { steps: 8 });
  await page.mouse.up();
  const selectionState = await page.evaluate(() => {
    const title = document.querySelector('.title-main');
    let inputSelect = 'none';
    const sel = document.createElement('select');
    document.body.appendChild(sel);
    inputSelect = getComputedStyle(sel).userSelect;
    sel.remove();
    const ev = new Event('dragstart', { bubbles: true, cancelable: true });
    title.dispatchEvent(ev);
    return {
      text: window.getSelection()?.toString() ?? '',
      titleSelect: getComputedStyle(title).userSelect,
      inputSelect,
      dragBlocked: ev.defaultPrevented,
    };
  });
  assert(selectionState.titleSelect === 'none' && selectionState.text === '', '标题文字不可选中、拖动不产生蓝色高亮');
  assert(selectionState.inputSelect === 'text', '表单控件仍允许选中文本');
  assert(selectionState.dragBlocked, '非指定元素原生拖拽被阻止');
  await page.screenshot({ path: path.join(outDir, 'title.png') });

  console.log('2. 关卡选择：10 局棋阵 + 无限模式入口 + 缩略地图');
  await page.click('#btn-title-start');
  assert(await page.isVisible('#stage-screen'), '点击「开始游戏」进入关卡选择页');
  assert((await page.locator('#stage-grid [data-stage]').count()) === 10, '展示全部 10 局棋阵');
  assert((await page.locator('#stage-grid [data-endless]').count()) === 1, '展示肉鸽无限模式入口');
  assert((await page.locator('#stage-grid .stage-map').count()) === 11, '每局均绘制地图缩略图');
  assert((await page.locator('#stage-progress').count()) === 0, '选关页移除右上角进度文字');
  assert((await page.locator('.stage-header button').count()) === 1, '选关页右上角无图鉴/调试按钮');
  await page.screenshot({ path: path.join(outDir, 'stage-select.png') });

  console.log('3. 进入第 1 局：全量透明棋子、元素图标、无下边栏与新顶部栏');
  await page.click('#stage-grid [data-stage="1"]');
  assert(await page.isVisible('#game-screen'), '点击关卡卡片进入全屏对局页');
  assert((await page.textContent('#phase-badge')) === '准备阶段', '进入准备阶段');
  const assets = await page.evaluate(async () => {
    const load = async (src) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        if (d[(y * c.width + x) * 4 + 3] > 30) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
      }
      return { w: img.width, h: img.height, corner: d[3], minX, maxX, minY, maxY, count: maxX >= 0 ? 1 : 0 };
    };
    const towers = [];
    for (let i = 1; i <= 11; i++) towers.push(await load(`/assets/official/sprites/tower-${String(i).padStart(2, '0')}.png`));
    const elements = [];
    for (const id of ['hydro', 'pyro', 'cryo', 'electro', 'anemo', 'geo', 'physical']) {
      elements.push(await load(`/assets/official/sprites/element-${id}.png`));
    }
    const sign = new Image(); sign.src = '/assets/official/signs/ling_63.png'; await sign.decode();
    return { towers, elements, signW: sign.width };
  });
  assert(assets.towers.every((t) => t.corner === 0 && t.count === 1 && t.minX > 0 && t.minY > 0 && t.maxX < t.w - 1 && t.maxY < t.h - 1),
    '11 枚透明棋子均完整居中、未切断且四角透明');
  assert(assets.elements.every((e) => e.corner === 0 && e.w === 128), '7 枚官方元素图标已生成并透明');
  assert(assets.signW === 180, '灵签卡面图片已导出并加载（180px 宽）');
  assert((await page.locator('#skill-bar .skill-icon').count()) === 4, '顶部栏展示 4 枚元素战技图标');
  assert((await page.locator('#skill-bar .skill-label').count()) === 4, '技能图标下方附带文字标签');
  assert((await page.locator('.game-dock').count()) === 0, '下边栏建造坞已移除');
  assert((await page.locator('#hud-core').count()) === 0, '顶部核心血量已移除');
  assert((await page.textContent('#btn-speed')) === '1×', '倍速初始为 1×');
  const topLayout = await page.evaluate(() => {
    const stats = document.querySelector('.gt-stats').getBoundingClientRect();
    const pause = document.getElementById('btn-pause').getBoundingClientRect();
    return {
      statsCenter: (stats.left + stats.right) / 2,
      winCenter: window.innerWidth / 2,
      pauseLeft: pause.left,
      pauseTop: pause.top,
      winW: window.innerWidth,
      skillRect: document.querySelector('#skill-bar [data-skill="electro"]').getBoundingClientRect().toJSON(),
      speedLeft: document.getElementById('btn-speed').getBoundingClientRect().left,
    };
  });
  assert(Math.abs(topLayout.statsCenter - topLayout.winCenter) < 12, '金币/波次/等级信息组居中于顶部');
  assert(topLayout.pauseLeft > topLayout.winW - 80 && topLayout.pauseTop < 76, '暂停按钮位于右上角');
  assert(topLayout.skillRect.width >= 56 && topLayout.skillRect.height >= 58, '技能按钮尺寸已加大');
  assert(topLayout.speedLeft - topLayout.skillRect.right >= 40, '技能组靠左并与倍速/暂停拉开间距');
  assert(await page.evaluate(() => window.JQ.renderer.overlayLayer.children.some(
    (c) => typeof c.text === 'string' && c.text.includes('/'))), '地图终点绘制完整值血量与数值');
  assert(await page.isVisible('#btn-round'), '右下角显示大号「开始本轮」按钮');

  console.log('4. 点击安置点选棋子、仅铲除气泡、暂停/设置/图鉴/倍速');
  const padPoint = await page.evaluate(() => {
    const { renderer, catalog, game } = window.JQ;
    const cell = catalog.maps.meta.grid.cellPx;
    const [c, r] = catalog.maps.maps[0].pads[0];
    const rect = renderer.app.canvas.getBoundingClientRect();
    return {
      x: rect.left + renderer.board.x + (c * cell + cell / 2 + 10) * renderer.board.scale.x,
      y: rect.top + renderer.board.y + (r * cell + cell / 2 - 8) * renderer.board.scale.y,
      center: game.getPads()[0],
    };
  });
  await page.mouse.click(padPoint.x, padPoint.y);
  assert(await page.isVisible('#tower-popover'), '点击空安置点弹出机关选择盘');
  assert((await page.locator('#tower-popover [data-build]').count()) === 11, '选择盘展示 11 枚透明机关棋子');
  await page.screenshot({ path: path.join(outDir, 'build-picker.png') });
  await page.click('#tower-popover [data-build="water"]');
  const tower = await page.evaluate(() => window.JQ.game.towers[0]);
  assert(!!tower && tower.defId === 'water', '点选机关后直接吸附建造');
  assert(Math.hypot(tower.x - padPoint.center.x, tower.y - padPoint.center.y) < 0.01,
    '机关坐标精确吸附至基座中心');
  assert(await page.isHidden('#tower-popover'), '建造完成后自动关闭选择盘');
  await page.screenshot({ path: path.join(outDir, 'gameplay.png') });

  // 点击已有棋子：仅弹出铲除气泡（无旋转/改建）
  const towerScreen = await page.evaluate(() => {
    const { renderer, game } = window.JQ;
    const t = game.towers[0];
    const rect = renderer.app.canvas.getBoundingClientRect();
    return {
      x: rect.left + renderer.board.x + t.x * renderer.board.scale.x,
      y: rect.top + renderer.board.y + t.y * renderer.board.scale.y,
    };
  });
  await page.mouse.click(towerScreen.x, towerScreen.y);
  assert(await page.isVisible('#tower-popover.pop-remove'), '点击已有棋子弹出铲除气泡');
  assert((await page.locator('#tower-popover [data-act="remove"]').count()) === 1
    && (await page.locator('#tower-popover [data-act="rotate"]').count()) === 0
    && (await page.locator('#tower-popover [data-act="replace"]').count()) === 0,
  '气泡菜单只保留铲除，去掉旋转与改建');
  assert((await page.textContent('#tower-popover [data-act="remove"]')).includes('+'), '铲除按钮显示返还奇术点');
  await page.screenshot({ path: path.join(outDir, 'tower-popover.png') });
  await page.keyboard.press('Escape');
  assert(await page.isHidden('#tower-popover'), '按 Esc 关闭铲除气泡');

  await page.click('#btn-pause');
  assert((await page.textContent('#modal h2')) === '暂停', '右上角暂停按钮打开暂停弹窗');
  for (const id of ['#pause-resume', '#pause-info', '#pause-codex', '#pause-settings', '#pause-debug', '#pause-exit']) {
    assert((await page.locator(id).count()) === 1, `暂停弹窗包含入口 ${id}`);
  }
  const exitVisible = await page.evaluate(() => {
    const box = document.querySelector('.modal-box').getBoundingClientRect();
    const exit = document.getElementById('pause-exit').getBoundingClientRect();
    const hit = document.elementFromPoint(exit.x + exit.width / 2, exit.y + exit.height / 2);
    return exit.bottom <= box.bottom - 8 && !!hit?.closest('#pause-exit');
  });
  assert(exitVisible, '退出对局按钮完整位于弹窗内且中心可命中');
  await page.click('#pause-settings');
  assert((await page.textContent('#modal h2')) === '设置', '设置弹窗可打开');
  assert((await page.locator('#show-hp-toggle').count()) === 1 && (await page.locator('#show-end-hp-toggle').count()) === 1,
    '显示血量设置位于设置弹窗中');
  await page.click('#show-hp-toggle');
  await page.click('#show-hp-toggle');
  await page.click('#modal', { position: { x: 10, y: 10 } });
  assert((await page.textContent('#modal h2')) === '暂停', '点击遮罩可关闭设置弹窗');
  await page.click('#pause-info');
  assert((await page.textContent('#modal h2')) === '对局信息', '可查看对局信息');
  await page.click('#pause-back');
  await page.click('#pause-resume');
  assert(await page.isHidden('#modal'), '继续后关闭暂停弹窗');

  assert((await page.textContent('#btn-speed')) === '1×', '倍速起点 1×');
  for (const expected of ['1.5×', '2×', '3×', '0.5×', '1×']) {
    await page.click('#btn-speed');
    assert((await page.textContent('#btn-speed')) === expected, `倍速切换为 ${expected}`);
  }

  await page.click('#btn-round');
  assert((await page.textContent('#phase-badge')) === '战斗中', '进入战斗阶段');
  await page.waitForFunction(() => window.JQ.game.enemies.length > 0, { timeout: 5000 });
  const enemyPos = await page.evaluate(() => {
    const e = window.JQ.game.enemies[0];
    const { renderer } = window.JQ;
    const rect = renderer.app.canvas.getBoundingClientRect();
    return {
      x: rect.left + renderer.board.x + e.x * renderer.board.scale.x,
      y: rect.top + renderer.board.y + e.y * renderer.board.scale.y,
    };
  });
  await page.click('[data-skill="hydro"]');
  await page.mouse.move(enemyPos.x, enemyPos.y);
  await page.mouse.click(enemyPos.x, enemyPos.y);
  const skillCheck = await page.evaluate(() => {
    const g = window.JQ.game;
    const fx = g.effects.find((f) => f.kind === 'skill');
    return { aura: [...(g.enemies[0]?.auras.keys() ?? [])], radius: fx?.radius, real: g.skillRadius() };
  });
  assert(skillCheck.aura.includes('hydro'), '玩家主动技能为敌人附着水元素');
  assert(skillCheck.radius === skillCheck.real, '技能生效法阵半径与选中预览半径完全一致');
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(outDir, 'skill-effect.png') });

  const reacted = await page.evaluate(() => {
    const g = window.JQ.game;
    const e = g.enemies[0];
    if (!e) return false;
    g.skillCooldowns.pyro = 0;
    g.selectSkill('pyro');
    g.castSkill(e.x, e.y);
    return g.effects.some((f) => f.kind === 'reaction' && f.label === '蒸发');
  });
  assert(reacted, '火元素附着触发「蒸发」反应并生成差异化反应特效');

  await page.evaluate(() => {
    const g = window.JQ.game;
    g.debugClearWave();
    g.debugSpawn('abyssMage', 1);
    g.debugSpawn('bossCryo', 1);
    g.enemies.forEach((enemy, i) => { enemy.segT = 2.5 + i * 1.5; });
    g.step(1 / 60);
    const e = g.enemies[0];
    e.auras.set('hydro', 8);
    e.auras.set('electro', 8);
    e.frozenTimer = 3;
    e.markTimer = 8;
    e.slowFactor = 0.6;
    g.skillCooldowns.pyro = 0;
    g.selectSkill('pyro');
    g.castSkill(e.x, e.y);
  });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(outDir, 'combat-status.png') });
  assert(await page.evaluate(() => window.JQ.game.enemies.some((e) => !!e.shield && e.auras.size > 0)),
    '带盾敌人与元素附着状态可用于画面展示');

  console.log('5. 抽签阶段：官方卡面、波次结束清理、倒计时自动开波');
  await page.evaluate(() => {
    const g = window.JQ.game;
    let guard = 0;
    while (g.phase === 'battle' && guard++ < 20000) g.step(1 / 60);
  });
  await page.waitForTimeout(300);
  assert((await page.textContent('#phase-badge')) === '选择灵妙签', '自动进入抽签阶段');
  assert(await page.evaluate(() => window.JQ.game.effects.length === 0),
    '波次结束后残留反应飘字与特效已清空');
  assert((await page.locator('#modal .choice-card').count()) >= 3, '抽签弹窗显示候选签');
  assert((await page.locator('#modal .card-art').count()) >= 3, '每张候选签展示官方版式签卡面');
  assert((await page.locator('#modal .c-target-detail').count()) > 0, '签卡明确显示作用对象说明');
  await page.screenshot({ path: path.join(outDir, 'sign-modal.png') });
  await page.click('#modal-reroll');
  assert((await page.textContent('#modal-reroll')).includes('免费'), '重抽消耗免费次数');
  await page.click('#modal-skip');
  assert((await page.textContent('#phase-badge')) === '准备阶段', '跳过选签可进入准备阶段');
  assert(await page.isVisible('#countdown'), '页面上方显示下一波倒计时');
  await page.screenshot({ path: path.join(outDir, 'countdown.png') });
  await page.evaluate(() => window.JQ.game.step(3.1));
  assert((await page.textContent('#phase-badge')) === '战斗中', '倒计时结束后自动开启下一波');
  await page.evaluate(() => window.JQ.game.enterSignPhase());
  await page.waitForTimeout(150);
  await page.click('.choice-card');
  assert((await page.textContent('#phase-badge')) === '准备阶段', '选签后回到准备阶段');
  assert(await page.evaluate(() => window.JQ.game.autoStartTimer > 0), '选签后同样启动自动开波倒计时');
  assert((await page.evaluate(() => window.JQ.game.selectedSigns.length)) >= 1, '已选灵妙签计入状态');

  console.log('6. 从暂停打开调试面板：性能埋点、可拖动、可关闭与中文禁用元素');
  await page.click('#btn-pause');
  const exitNotCovered = await page.evaluate(() => {
    const exit = document.getElementById('pause-exit').getBoundingClientRect();
    const hit = document.elementFromPoint(exit.x + exit.width / 2, exit.y + exit.height / 2);
    return !!hit?.closest('#pause-exit');
  });
  assert(exitNotCovered, '暂停弹窗退出对局按钮完整可见且不被遮盖');
  await page.click('#pause-debug');
  assert(await page.isVisible('#debug-panel'), '暂停弹窗可打开调试面板');
  assert(await page.isHidden('#modal'), '打开调试面板时收起暂停遮罩');
  assert(await page.isVisible('#perf-panel'), '性能埋点位于调试面板中');
  const before = await page.evaluate(() => document.getElementById('debug-panel').getBoundingClientRect().left);
  const handle = await page.locator('#debug-drag').boundingBox();
  await page.mouse.move(handle.x + 40, handle.y + 10);
  await page.mouse.down();
  await page.mouse.move(handle.x - 160, handle.y - 90, { steps: 5 });
  await page.mouse.up();
  const after = await page.evaluate(() => document.getElementById('debug-panel').getBoundingClientRect().left);
  assert(after < before - 50, `调试面板可拖动（left: ${before} → ${after}）`);
  await page.check('#dbg-unlock');
  assert(await page.evaluate(() => window.JQ.game.debugUnlocked), '解锁全部机关与关卡开关生效');
  await page.selectOption('#dbg-level', '10');
  assert((await page.textContent('#hud-level')) === 'Lv.10', '调试设置弈棋术等级');
  await page.selectOption('#dbg-sign', 'ling_63');
  await page.click('#dbg-grant');
  const hasBehavior = await page.evaluate(() =>
    [...window.JQ.game.compiler.stats.towers.water?.behaviors ?? []].includes('waterBurst'));
  assert(hasBehavior, '直接选取「潜潮漩洑」后编译缓存出现 waterBurst 行为');
  await page.screenshot({ path: path.join(outDir, 'debug-panel.png') });
  await page.click('#btn-debug-close');
  assert(await page.isHidden('#debug-panel'), '调试面板可关闭');
  await page.click('#btn-pause');
  await page.click('#pause-info');
  const bannedText = await page.textContent('#modal .info-block');
  assert(!/hydro|pyro|cryo|electro|anemo/.test(bannedText), '禁用元素显示中文而非英文 ID');
  await page.click('#modal-close');

  console.log('7. 从暂停打开图鉴：比例与图标关闭、返回选关与无限模式');
  await page.click('#btn-pause');
  await page.click('#pause-codex');
  assert((await page.textContent('#modal h2')).includes('102'), '图鉴展示 102 枚灵妙签');
  assert((await page.locator('#modal .codex-thumb').count()) === 102, '图鉴逐枚展示 102 张签卡面');
  const ratio = await page.evaluate(() => {
    const r = document.querySelector('#modal .codex-thumb').getBoundingClientRect();
    return r.height / r.width;
  });
  assert(Math.abs(ratio - 250 / 180) < 0.08, `图鉴卡面保持 180:250 原比例（实测 ${ratio.toFixed(2)}）`);
  assert((await page.textContent('#modal-close')).trim() === '✕', '弹窗右上角为图标关闭按钮');
  const thumbWidth = await page.evaluate(() => document.querySelector('#modal .codex-thumb').getBoundingClientRect().width);
  assert(thumbWidth >= 60, `图鉴卡面与文字已放大（卡面宽 ${thumbWidth.toFixed(0)}px）`);
  const headBefore = await page.evaluate(() => ({
    title: document.querySelector('#modal .modal-head h2').getBoundingClientRect().top,
    close: document.getElementById('modal-close').getBoundingClientRect().top,
  }));
  await page.evaluate(() => { document.querySelector('#modal .modal-scroll').scrollTop = 600; });
  const headAfter = await page.evaluate(() => ({
    title: document.querySelector('#modal .modal-head h2').getBoundingClientRect().top,
    close: document.getElementById('modal-close').getBoundingClientRect().top,
    scroll: document.querySelector('#modal .modal-scroll').scrollTop,
  }));
  assert(headAfter.scroll > 0 && headBefore.title === headAfter.title && headBefore.close === headAfter.close,
    '图鉴滚动时标题与关闭按钮固定不随滚动');
  await page.evaluate(() => { document.querySelector('#modal .modal-scroll').scrollTop = 0; });
  await page.screenshot({ path: path.join(outDir, 'codex.png') });
  await page.click('#modal', { position: { x: 10, y: 10 } });
  assert((await page.textContent('#modal h2')) === '暂停', '点击遮罩可关闭图鉴并返回暂停弹窗');
  await page.click('#pause-exit');
  assert(await page.isVisible('#stage-screen'), '可从暂停弹窗退出返回关卡选择页');
  await page.click('#stage-grid [data-endless]');
  assert(await page.isVisible('#game-screen'), '可进入肉鸽无限模式');
  await page.click('#btn-pause');
  await page.click('#pause-info');
  assert((await page.textContent('#modal .info-block')).includes('肉鸽无限'), '无限模式启动成功');
  await page.click('#modal-close');

  assert(errors.length === 0, `控制台无报错（实际 ${errors.length} 条）`);
  console.log('\nEdge 冒烟测试全部通过；截图已保存至 artifacts/');
} catch (err) {
  console.error('\n测试失败：', err.message);
  if (errors.length) console.error('浏览器报错：\n' + errors.join('\n'));
  await page.screenshot({ path: path.join(outDir, 'failure.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
