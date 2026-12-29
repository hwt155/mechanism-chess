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
  assert((await page.textContent('.title-main')).trim() === '机关棋谭', '标题只保留「机关棋谭」');
  assert((await page.locator('#title-screen .title-sub').count()) === 0, '标题页已移除副标题');
  assert((await page.locator('.title-backdrop').evaluate((el) => getComputedStyle(el).backgroundImage))
    .includes('title-backdrop.jpg'), '标题背景已去除右侧文字');
  const bgPosX = await page.locator('.title-backdrop').evaluate((el) => getComputedStyle(el).backgroundPositionX);
  assert(bgPosX === '0px' || bgPosX === '0%',
    '标题背景左对齐，左侧棋盘画面完整显示');
  assert((await page.locator('#title-progress').textContent()).includes('弈棋术 Lv.'), '统计数据置于第二行');
  assert((await page.locator('#title-progress').evaluate((el) => getComputedStyle(el).height)) === '22px',
    '统计数据固定行高，不撑高标题容器');
  await page.evaluate(() => { document.getElementById('title-progress').textContent = ''; });
  const emptyTitleHeight = await page.locator('.title-content').evaluate((el) => el.getBoundingClientRect().height);
  await page.evaluate(() => {
    document.getElementById('title-progress').textContent =
      '弈棋术 Lv.10 · 已解锁 10/10 局 · 无限模式最高 999 波';
  });
  const filledTitleHeight = await page.locator('.title-content').evaluate((el) => el.getBoundingClientRect().height);
  assert(emptyTitleHeight === filledTitleHeight, '统计数据有无文本均不改变标题容器高度');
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
  assert((await page.locator('#title-screen .title-ornament, #title-screen .title-footer').count()) === 0,
    '标题页移除顶部「稻妻·棋戏」装饰与底部版权小字');
  await page.screenshot({ path: path.join(outDir, 'title.png') });

  console.log('2. 关卡选择：10 局棋阵 + 无限模式入口 + 缩略地图');
  await page.click('#btn-title-start');
  assert(await page.isVisible('#stage-screen'), '点击「开始游戏」进入关卡选择页');
  assert((await page.locator('#stage-grid [data-stage]').count()) === 10, '展示全部 10 局棋阵');
  assert((await page.locator('#stage-grid [data-endless]').count()) === 1, '展示无限模式入口');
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
    const signBadges = [];
    for (const t of ['ling', 'miao', 'yong', 'gui']) {
      signBadges.push(await load(`/assets/official/sprites/sign-${t}.png`));
    }
    return { towers, elements, signBadges };
  });
  assert(assets.towers.every((t) => t.corner === 0 && t.count === 1 && t.minX > 0 && t.minY > 0 && t.maxX < t.w - 1 && t.maxY < t.h - 1),
    '11 枚透明棋子均完整居中、未切断且四角透明');
  assert(assets.elements.every((e) => e.corner === 0 && e.w === 128), '7 枚官方元素图标已生成并透明');
  assert(assets.signBadges.every((s) => s.corner === 0 && s.w === s.h && s.minX > 0 && s.minY > 0 && s.maxX < s.w - 1 && s.maxY < s.h - 1),
    '4 枚签类透明徽记完整居中、四边透明且 1:1 未切断');
  assert((await page.locator('#skill-bar .skill-icon').count()) === 0
    && (await page.locator('#skill-bar').evaluate((el) => el.classList.contains('hidden'))),
  '纯伤害变体下顶部栏不展示元素战技');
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
      speedLeft: document.getElementById('btn-speed').getBoundingClientRect().left,
    };
  });
  assert(Math.abs(topLayout.statsCenter - topLayout.winCenter) < 12, '金币/波次/等级信息组居中于顶部');
  assert(topLayout.pauseLeft > topLayout.winW - 80 && topLayout.pauseTop < 76, '暂停按钮位于右上角');
  assert(topLayout.pauseLeft - topLayout.speedLeft >= 40, '倍速与暂停按钮保持间距');
  assert(await page.evaluate(() => window.JQ.renderer.overlayLayer.children.some(
    (c) => typeof c.text === 'string' && c.text.includes('/'))), '地图终点绘制完整值血量与数值');
  assert(await page.isVisible('#btn-round'), '第一轮准备显示大号「开始游戏」按钮');
  assert((await page.textContent('#btn-round')).includes('开始游戏'), '按钮文案为「开始游戏」');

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
  const pickerFit = await page.evaluate(() => {
    const pop = document.getElementById('tower-popover');
    const pb = pop.getBoundingClientRect();
    const cards = [...pop.querySelectorAll('.build-card')];
    return cards.every((el) => {
      const b = el.getBoundingClientRect();
      const name = el.querySelector('.b-name');
      return b.left >= pb.left && b.right <= pb.right && b.bottom <= pb.bottom
        && name.scrollWidth <= name.clientWidth;
    });
  });
  assert(pickerFit, '机关选择盘 11 张卡片与名称完整落在弹窗内（4 列布局无裁切）');
  const closeCentered = await page.evaluate(() => {
    const cs = getComputedStyle(document.getElementById('pop-close'));
    return cs.display === 'flex' && cs.alignItems === 'center' && cs.justifyContent === 'center';
  });
  assert(closeCentered, '机关选择盘关闭图标居中');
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

  // 风住尘香与驱斥：点击后弹出左右 90° 旋转按钮，每次旋转 90°
  const rotateInfo = await page.evaluate(() => {
    const { game, renderer, loop } = window.JQ;
    // 隔离逻辑步进与残留敌人，避免自动开波或集火判定干扰旋转点击
    loop.setPaused(true);
    game.enemies.length = 0;
    game.clearPendingSpawns();
    game.setFocusEnemy(null);
    game.setDebugUnlocked(true);
    const pads = game.getPads().filter((p) => !game.towers.some((t) => Math.hypot(t.x - p.x, t.y - p.y) < 18));
    const wind = game.buildTower('wind', pads[0].x, pads[0].y);
    const repel = game.buildTower('repel', pads[1].x, pads[1].y);
    const pos = (t) => renderer.worldToScreen(t.x, t.y);
    return { windId: wind.id, repelId: repel.id, wind: pos(wind), repel: pos(repel) };
  });
  await page.mouse.click(rotateInfo.wind.x, rotateInfo.wind.y);
  assert((await page.locator('[data-act="rot-ccw"]').count()) === 1
    && (await page.locator('[data-act="rot-cw"]').count()) === 1, '风机关弹出左右旋转按钮');
  const popVertical = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const title = r('#tower-popover .pop-title');
    const ccw = r('[data-act="rot-ccw"]');
    const cw = r('[data-act="rot-cw"]');
    const rm = r('[data-act="remove"]');
    return ccw.top > title.bottom && cw.top > ccw.bottom && rm.top > cw.bottom
      && Math.abs(ccw.width - cw.width) < 1 && Math.abs(ccw.width - rm.width) < 1;
  });
  assert(popVertical, '机关操作气泡纵向单列排列且操作按钮等宽');
  await page.click('[data-act="rot-cw"]');
  const rotatedCw = await page.evaluate((id) => window.JQ.game.towers.find((t) => t.id === id).rotation, rotateInfo.windId);
  await page.click('[data-act="rot-ccw"]');
  const rotatedBack = await page.evaluate((id) => window.JQ.game.towers.find((t) => t.id === id).rotation, rotateInfo.windId);
  assert(Math.abs(rotatedCw - Math.PI / 2) < 0.001 && Math.abs(rotatedBack) < 0.001,
    '风机关左右旋转各 90° 且气泡保持打开');
  // 纵向气泡会遮挡相邻安置点，先关闭风机关气泡再点驱斥机关
  await page.keyboard.press('Escape');
  assert(await page.isHidden('#tower-popover'), '按 Esc 关闭风机关操作气泡');
  await page.mouse.click(rotateInfo.repel.x, rotateInfo.repel.y);
  assert((await page.locator('[data-act="rot-cw"]').count()) === 1, '驱斥机关弹出左右旋转按钮');
  await page.click('[data-act="rot-cw"]');
  const repelRot = await page.evaluate((id) => window.JQ.game.towers.find((t) => t.id === id).rotation, rotateInfo.repelId);
  assert(Math.abs(repelRot - Math.PI / 2) < 0.001, '驱斥机关旋转 90° 生效');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.JQ.loop.setPaused(false));

  await page.click('#btn-pause');
  assert((await page.textContent('#modal h2')) === '暂停', '右上角暂停按钮打开暂停弹窗');
  for (const id of ['#pause-restart', '#pause-codex', '#pause-settings', '#pause-exit']) {
    assert((await page.locator(id).count()) === 1, `暂停弹窗包含入口 ${id}`);
  }
  for (const id of ['#pause-resume', '#pause-info', '#pause-debug']) {
    assert((await page.locator(id).count()) === 0, `暂停弹窗已移除入口 ${id}`);
  }
  const pauseTitleCentered = await page.evaluate(() => {
    const box = document.querySelector('.pause-box').getBoundingClientRect();
    const h2 = document.querySelector('.pause-box .modal-head h2').getBoundingClientRect();
    return Math.abs((h2.left + h2.width / 2) - (box.left + box.width / 2)) < 2;
  });
  assert(pauseTitleCentered, '暂停标题在弹窗内水平居中');
  const restartRow = await page.evaluate(() => {
    const restart = document.getElementById('pause-restart').getBoundingClientRect();
    const codex = document.getElementById('pause-codex').getBoundingClientRect();
    const actions = document.querySelector('.pause-actions').getBoundingClientRect();
    return codex.top >= restart.bottom - 1 && Math.abs(restart.width - actions.width) < 2;
  });
  assert(restartRow, '重新开始独占首行');
  const exitVisible = await page.evaluate(() => {
    const box = document.querySelector('.modal-box').getBoundingClientRect();
    const exit = document.getElementById('pause-exit').getBoundingClientRect();
    const hit = document.elementFromPoint(exit.x + exit.width / 2, exit.y + exit.height / 2);
    return exit.bottom <= box.bottom - 8 && !!hit?.closest('#pause-exit');
  });
  assert(exitVisible, '退出对局按钮完整位于弹窗内且中心可命中');
  await page.click('#pause-settings');
  assert((await page.textContent('#modal h2')) === '设置', '设置弹窗可打开');
  assert((await page.locator('#enable-elements-toggle').count()) === 1
    && !(await page.locator('#enable-elements-toggle').isChecked()), '设置弹窗包含默认关闭的元素玩法开关');
  await page.click('#enable-elements-toggle');
  const enabledElements = await page.evaluate(() => ({
    rules: window.JQ.game.rules,
    skills: document.querySelectorAll('#skill-bar .skill-btn').length,
    hidden: document.getElementById('skill-bar').classList.contains('hidden'),
    hint: document.getElementById('elements-hint').textContent,
    saved: localStorage.getItem('jgqt_enable_elements_v1'),
  }));
  assert(enabledElements.rules.enableReactions && enabledElements.rules.enableElementShields
    && enabledElements.rules.enableElementSkills && !enabledElements.rules.filterReactionSigns,
  '打开元素开关即时启用反应、护盾、主动战技与反应签');
  assert(enabledElements.skills === 4 && !enabledElements.hidden && enabledElements.saved === '1'
    && enabledElements.hint.includes('已启用'), '启用元素后技能栏立即显示并持久化设置');
  await page.click('#enable-elements-toggle');
  const disabledElements = await page.evaluate(() => ({
    rules: window.JQ.game.rules,
    skills: document.querySelectorAll('#skill-bar .skill-btn').length,
    hidden: document.getElementById('skill-bar').classList.contains('hidden'),
    saved: localStorage.getItem('jgqt_enable_elements_v1'),
  }));
  assert(!disabledElements.rules.enableReactions && !disabledElements.rules.enableElementShields
    && !disabledElements.rules.enableElementSkills && disabledElements.rules.filterReactionSigns
    && disabledElements.skills === 0 && disabledElements.hidden && disabledElements.saved === '0',
  '关闭元素开关即时恢复纯伤害并隐藏技能栏');
  assert((await page.locator('#show-hp-toggle').count()) === 1 && (await page.locator('#show-end-hp-toggle').count()) === 1,
    '显示血量设置位于设置弹窗中');
  const switchStyle = await page.locator('#enable-elements-toggle').evaluate((el) => ({
    radius: getComputedStyle(el).borderRadius, width: el.offsetWidth,
  }));
  assert(switchStyle.radius === '999px' && switchStyle.width === 46, '设置开关采用 iOS 胶囊样式');
  assert((await page.textContent('#fx-alpha-value')) === '100%' && (await page.locator('#fx-alpha-range').inputValue()) === '100',
    '战斗特效透明度默认 100，滑动条与右侧数值同步');
  const rangeBox = await page.locator('#fx-alpha-range').boundingBox();
  await page.mouse.click(rangeBox.x + 9 + (rangeBox.width - 18) * 0.73, rangeBox.y + rangeBox.height / 2);
  assert(Number(await page.locator('#fx-alpha-range').inputValue()) % 5 === 0,
    '直接点击进度滑块吸附到最近的 5 的倍数');
  await page.locator('#fx-alpha-range').fill('40');
  const fxAlpha = await page.evaluate(() => ({
    value: document.getElementById('fx-alpha-value').textContent,
    alpha: window.JQ.renderer.fxLayer.alpha,
  }));
  assert(fxAlpha.value === '40%' && Math.abs(fxAlpha.alpha - 0.4) < 0.001,
    '滑动战斗特效透明度实时更新右侧数值与特效层透明度');
  await page.locator('#fx-alpha-range').fill('100');
  assert((await page.textContent('#auto-start-value')) === '5s'
    && (await page.locator('#auto-start-range').getAttribute('min')) === '3'
    && (await page.locator('#auto-start-range').getAttribute('max')) === '30',
  '自动开始下一波时间默认 5s，范围 3~30s');
  await page.locator('#auto-start-range').fill('12');
  assert((await page.textContent('#auto-start-value')) === '12s'
    && (await page.evaluate(() => window.JQ.game.autoStartDelay)) === 12
    && (await page.evaluate(() => localStorage.getItem('jgqt_auto_start_delay_v1'))) === '12',
  '调整自动开始下一波时间即时生效并持久化');
  await page.locator('#auto-start-range').fill('5');
  await page.click('#show-hp-toggle');
  await page.click('#show-hp-toggle');
  await page.click('#modal', { position: { x: 10, y: 10 } });
  assert((await page.textContent('#modal h2')) === '暂停', '点击遮罩可关闭设置弹窗');
  await page.click('#pause-settings');
  await page.click('[data-settings-tab="info"]');
  assert((await page.textContent('#settings-pane-info .settings-pane-title')) === '对局信息', '设置内可查看对局信息');
  await page.click('#modal-close');
  assert((await page.textContent('#modal h2')) === '暂停', '关闭设置弹窗返回暂停菜单');
  await page.click('#pause-restart');
  assert((await page.textContent('#modal h2')) === '重新开始', '点击重新开始弹出确认弹窗');
  const confirmRight = await page.evaluate(() => {
    const cancel = document.getElementById('confirm-cancel').getBoundingClientRect();
    const ok = document.getElementById('confirm-ok').getBoundingClientRect();
    return ok.left > cancel.right;
  });
  assert(confirmRight, '重新开始确认弹窗的确认按钮在右侧');
  const confirmLayout = await page.evaluate(() => {
    const cancel = document.getElementById('confirm-cancel').getBoundingClientRect();
    const ok = document.getElementById('confirm-ok').getBoundingClientRect();
    const head = document.querySelector('.confirm-box .modal-head');
    const foot = document.querySelector('.confirm-box .modal-foot');
    const noLine = getComputedStyle(head).borderBottomWidth === '0px'
      && getComputedStyle(foot).borderTopWidth === '0px';
    return noLine && Math.abs(cancel.width - ok.width) < 2
      && Math.abs(cancel.width + ok.width + 10 - foot.getBoundingClientRect().width) < 3;
  });
  assert(confirmLayout, '确认弹窗无分隔横线且取消与确认各占底栏一半');
  await page.click('#confirm-cancel');
  assert((await page.textContent('#modal h2')) === '暂停', '取消重新开始返回暂停菜单');
  await page.evaluate(() => { window.JQ.game.points = 12; });
  await page.click('#pause-restart');
  await page.click('#confirm-ok');
  assert(await page.isHidden('#modal'), '确认重新开始后关闭弹窗并恢复对局');
  const restarted = await page.evaluate(() => ({
    phase: window.JQ.game.phase, round: window.JQ.game.round,
    points: window.JQ.game.points, towers: window.JQ.game.towers.length,
    signs: window.JQ.game.selectedSigns.length,
  }));
  assert(restarted.phase === 'prep' && restarted.round === 1 && restarted.towers === 0
    && restarted.signs === 0 && restarted.points > 1000, '确认后重新开始这一整局并重置局内进度');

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
  // 手动集火：点击敌人锁定、显示锁定环与状态标签，再点/点空地取消
  await page.evaluate(() => {
    const e = window.JQ.game.enemies[0];
    window.__focusBackup = { hp: e.hp, maxHp: e.maxHp, frozenTimer: e.frozenTimer };
    e.frozenTimer = 30;
    e.hp = 99999;
    e.maxHp = 99999;
  });
  await page.mouse.click(enemyPos.x, enemyPos.y);
  const focusState = await page.evaluate(() => ({
    id: window.JQ.game.focusEnemyId,
    enemyId: window.JQ.game.enemies[0].id,
    badge: !document.getElementById('focus-badge').classList.contains('hidden'),
    lockShapes: window.JQ.renderer.focusLayer.children.length,
  }));
  assert(focusState.id === focusState.enemyId, '点击敌人设为集火目标');
  assert(focusState.badge, '集火显示顶栏状态标签');
  await page.waitForFunction(() => window.JQ.renderer.focusLayer.children.length > 0, { timeout: 3000 });
  assert(await page.evaluate(() => window.JQ.renderer.focusLayer.children.length > 0),
    '集火在棋盘上绘制靶心双红圈');
  await page.screenshot({ path: path.join(outDir, 'focus-lock.png') });
  await page.mouse.click(enemyPos.x, enemyPos.y);
  assert((await page.evaluate(() => window.JQ.game.focusEnemyId)) === null,
    '再次点击同一敌人取消集火');
  await page.mouse.click(enemyPos.x, enemyPos.y);
  const emptyPoint = await page.evaluate(() => window.JQ.renderer.worldToScreen(20, 20));
  await page.mouse.click(emptyPoint.x, emptyPoint.y);
  assert((await page.evaluate(() => window.JQ.game.focusEnemyId)) === null,
    '点击空地自动取消集火');
  await page.evaluate(() => {
    const e = window.JQ.game.enemies[0];
    if (e && window.__focusBackup) Object.assign(e, window.__focusBackup);
  });

  // 纯伤害变体：主动元素战技不可用，命中不触发反应、不挂元素，带盾敌人不生成护盾
  await page.keyboard.press('1');
  await page.evaluate(() => {
    const g = window.JQ.game;
    g.debugClearWave();
    g.debugSpawn('abyssMage', 1);
    g.debugSpawn('bossCryo', 1);
    g.enemies.forEach((enemy, i) => { enemy.segT = 2.5 + i * 1.5; });
    const e = g.enemies[0];
    e.markTimer = 8;
    e.slowFactor = 0.6;
    g.step(1 / 60);
  });
  const pureCheck = await page.evaluate(() => {
    const g = window.JQ.game;
    let reactionEvents = 0;
    const off = g.onEvent((ev) => { if (ev.type === 'reaction') reactionEvents++; });
    const e = g.enemies[0];
    g.selectSkill('hydro');
    const skillSelected = g.activeSkill;
    const castResult = g.castSkill(e.x, e.y);
    g.selectSkill('pyro');
    g.castSkill(e.x, e.y);
    for (let i = 0; i < 60; i++) g.step(1 / 60);
    off();
    return {
      skillSelected, castResult, reactionEvents,
      reactionFx: g.effects.some((f) => f.kind === 'reaction'),
      shields: g.enemies.map((x) => x.shield),
      auras: g.enemies.map((x) => x.auras.size),
    };
  });
  assert(pureCheck.skillSelected === null && pureCheck.castResult === false,
    '纯伤害变体下主动元素战技不可用');
  assert(pureCheck.shields.every((s) => s === null), '带盾敌人不生成元素护盾');
  assert(pureCheck.reactionEvents === 0 && !pureCheck.reactionFx
    && pureCheck.auras.every((n) => n === 0), '元素命中不触发反应、不写入元素附着');
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(outDir, 'combat-status.png') });

  console.log('5. 抽签阶段：木牌品级卡片、免费/递增刷新、波次结束清理与倒计时自动开波');
  await page.evaluate(() => {
    const g = window.JQ.game;
    let guard = 0;
    while (g.phase === 'battle' && guard++ < 20000) g.step(1 / 60);
  });
  await page.waitForTimeout(300);
  assert((await page.textContent('#phase-badge')) === '选择灵妙签', '自动进入抽签阶段');
  assert(await page.evaluate(() => window.JQ.game.effects.length === 0),
    '波次结束后残留飘字与特效已清空');
  assert((await page.locator('#modal .choice-card').count()) >= 3, '抽签弹窗显示候选签');
  assert((await page.textContent('#modal .modal-points b')) === String(await page.evaluate(() => window.JQ.game.points)),
    '抽签弹窗顶部显示当前奇术点');
  assert((await page.locator('#modal .sign-emblem').count()) >= 3, '每张候选签复用机关/元素透明主图');
  assert((await page.locator('#modal .sign-sub-icon').count()) >= 3, '每张候选签复用签类透明副徽记');
  const iconSizes = await page.evaluate(() => ({
    main: document.querySelector('#modal .sign-emblem').getBoundingClientRect().width,
    sub: document.querySelector('#modal .sign-sub-icon').getBoundingClientRect().width,
  }));
  assert(iconSizes.main >= 104, `灵签主图已放大至 108px（实测 ${iconSizes.main.toFixed(0)}px）`);
  // 副图标基准 26px（compact 24px），yong/gui 竖长面具等比补偿 1.25 倍为 32.5px
  assert(iconSizes.sub >= 24 && iconSizes.sub <= 34, `副图标大小适中（实测 ${iconSizes.sub.toFixed(0)}px）`);
  assert((await page.locator('#modal .choice-card[data-quality]').count()) >= 3, '候选签携带品级属性');
  assert((await page.locator('#modal .c-target-detail').count()) > 0, '签卡明确显示作用对象说明');
  assert((await page.textContent('#modal-reroll')).includes('免费'), '每次弹窗首次刷新免费');
  await page.screenshot({ path: path.join(outDir, 'sign-modal.png') });
  await page.click('#modal-reroll');
  assert((await page.textContent('#modal-reroll')).includes('25 奇术点'), '免费刷新后按 25 奇术点递增计价');
  await page.click('#modal-skip');
  assert((await page.textContent('#phase-badge')) === '准备阶段', '跳过选签可进入准备阶段');
  assert(await page.isVisible('#countdown'), '顶部状态栏显示下一波倒计时');
  const speedCheck = await page.evaluate(() => {
    const before = window.JQ.game.autoStartTimer;
    window.JQ.loop.setSpeed(3);
    for (let i = 0; i < 60; i++) window.JQ.game.step(1 / 60);
    window.JQ.loop.setSpeed(1);
    return { before, after: window.JQ.game.autoStartTimer };
  });
  assert(speedCheck.before === speedCheck.after, '倍速逻辑步进不改变自动开波倒计时');
  assert(!(await page.locator('#countdown').evaluate((el) => el.classList.contains('urgent'))),
    '高于 3 秒使用顶部倒计时横幅');
  assert(await page.isHidden('#btn-round'), '后续轮次不再显示「开始游戏」按钮');
  await page.screenshot({ path: path.join(outDir, 'countdown.png') });
  await page.evaluate(() => window.JQ.game.tickAutoStart(2.1));
  await page.waitForTimeout(150);
  assert(await page.locator('#countdown').evaluate((el) => el.classList.contains('urgent')),
    '剩余 3 秒切换为顶部醒目开始倒计时');
  const urgentBox = await page.locator('#countdown').boundingBox();
  assert(urgentBox.y >= 0 && urgentBox.y + urgentBox.height <= 70,
    `醒目倒计时保持在顶部栏内不遮挡地图 ${JSON.stringify(urgentBox)}`);
  await page.screenshot({ path: path.join(outDir, 'countdown-urgent.png') });
  await page.evaluate(() => window.JQ.game.tickAutoStart(3.1));
  assert((await page.textContent('#phase-badge')) === '战斗中', '倒计时结束后自动开启下一波');
  await page.evaluate(() => window.JQ.game.enterSignPhase());
  await page.waitForTimeout(150);
  await page.click('.choice-card');
  assert((await page.textContent('#phase-badge')) === '准备阶段', '选签后回到准备阶段');
  assert(await page.evaluate(() => window.JQ.game.autoStartTimer > 0), '选签后同样启动自动开波倒计时');
  assert((await page.evaluate(() => window.JQ.game.selectedSigns.length)) >= 1, '已选灵妙签计入状态');

  console.log('5b. 灵签经验条：左侧木牌填充、满时自动弹出选签并恢复原阶段');
  assert(await page.isVisible('#sign-xp-bar'), '对局页左侧显示灵签经验木牌竖条');
  const xpGain = await page.evaluate(() => {
    const g = window.JQ.game;
    const before = g.signXp + g.pendingSignPicks;
    g.debugAddSignXp(30);
    return { before, after: g.signXp + g.pendingSignPicks };
  });
  await page.waitForTimeout(120);
  assert(xpGain.after > xpGain.before, '击杀/调试获得灵签经验并填充左侧进度条');
  await page.evaluate(() => window.JQ.game.debugAddSignXp(120));
  await page.waitForTimeout(120);
  assert((await page.textContent('#phase-badge')) === '选择灵妙签', '灵签经验满时直接弹出选签弹窗');
  assert((await page.evaluate(() => window.JQ.game.signPickSource)) === 'xp', '经验选签来源标记为 xp');
  assert(await page.isVisible('#modal'), '经验满自动打开的选签弹窗可见');
  await page.screenshot({ path: path.join(outDir, 'sign-xp-ready.png') });
  await page.click('#modal-skip');
  assert((await page.textContent('#phase-badge')) === '准备阶段', '经验选签关闭后恢复原准备阶段');

  console.log('6. 从暂停打开调试面板：性能埋点、可拖动、可关闭与中文禁用元素');
  await page.click('#btn-pause');
  const exitNotCovered = await page.evaluate(() => {
    const exit = document.getElementById('pause-exit').getBoundingClientRect();
    const hit = document.elementFromPoint(exit.x + exit.width / 2, exit.y + exit.height / 2);
    return !!hit?.closest('#pause-exit');
  });
  assert(exitNotCovered, '暂停弹窗退出对局按钮完整可见且不被遮盖');
  await page.keyboard.press('Control+Shift+KeyQ');
  assert(await page.isVisible('#debug-panel'), '快捷键 Ctrl+Shift+Q 可打开调试面板');
  assert(await page.isHidden('#modal'), '打开调试面板时收起暂停遮罩');
  assert(await page.isVisible('#perf-panel'), '性能埋点位于调试面板中');
  const before = await page.evaluate(() => document.getElementById('debug-panel').getBoundingClientRect().left);
  const handle = await page.locator('#debug-drag').boundingBox();
  await page.mouse.move(handle.x + 40, handle.y + 10);
  await page.mouse.down();
  await page.waitForTimeout(120); // 低帧率下等待 pointerdown 完成布局切换
  await page.mouse.move(handle.x - 160, handle.y - 90, { steps: 8 });
  await page.mouse.up();
  const after = await page.evaluate(() => document.getElementById('debug-panel').getBoundingClientRect().left);
  assert(after < before - 50, `调试面板可拖动（left: ${before} → ${after}）`);
  const panelRect = await page.locator('#debug-panel').boundingBox();
  assert(panelRect.x >= 0 && panelRect.y >= 0 && panelRect.x + panelRect.width <= 1440 && panelRect.y + panelRect.height <= 900,
    '调试面板拖动不越出屏幕范围');
  await page.click('#btn-debug-collapse');
  assert(await page.isHidden('#debug-panel') && await page.isVisible('#debug-collapsed'),
    '调试面板可折叠为吸附按钮');
  const snap = await page.locator('#debug-collapsed').boundingBox();
  assert(snap.x <= 12 || snap.x + snap.width >= 1428 || snap.y <= 12 || snap.y + snap.height >= 888,
    '折叠按钮吸附在屏幕边缘');
  await page.click('#debug-collapsed');
  assert(await page.isVisible('#debug-panel') && await page.isHidden('#debug-collapsed'),
    '点击折叠按钮展开调试面板');
  await page.check('#dbg-unlock');
  assert(await page.evaluate(() => window.JQ.game.debugUnlocked), '解锁全部机关与关卡开关生效');
  await page.selectOption('#dbg-level', '10');
  assert((await page.textContent('#hud-level')) === 'Lv.10', '调试设置弈棋术等级');
  await page.click('#dbg-sign-picker');
  assert(await page.evaluate(() => window.JQ.loop.isPaused()), '调试选签弹窗打开时暂停游戏');
  await page.click('[data-pick-sign="ling_63"]');
  await page.click('#dbg-picker-ok');
  const hasBehavior = await page.evaluate(() =>
    [...window.JQ.game.compiler.stats.towers.water?.behaviors ?? []].includes('waterBurst'));
  assert(hasBehavior, '直接选取「潜潮漩洑」后编译缓存出现 waterBurst 行为');
  await page.screenshot({ path: path.join(outDir, 'debug-panel.png') });
  await page.click('#btn-debug-close');
  assert(await page.isHidden('#debug-panel') && await page.isHidden('#debug-collapsed'), '调试面板可关闭');
  await page.click('#btn-pause');
  await page.click('#pause-settings');
  await page.click('[data-settings-tab="info"]');
  const bannedText = await page.textContent('#modal .info-block');
  assert(!/hydro|pyro|cryo|electro|anemo/.test(bannedText), '禁用元素显示中文而非英文 ID');
  assert((await page.locator('#modal .picked-sign[data-quality]').count()) >= 1, '对局信息展示已选灵妙签木牌列表');
  await page.click('#modal-close');

  console.log('7. 从暂停打开图鉴：木牌品级配色与透明图标、返回选关与无限模式');
  await page.click('#pause-codex');
  assert((await page.textContent('#modal .modal-head .sub'))?.includes('102'), '图鉴展示 102 枚灵妙签');
  await page.click('[data-codex-tab="sign"]');
  assert((await page.locator('#modal .codex-item[data-quality]').count()) === 102, '图鉴逐枚使用木牌卡片与品级属性');
  assert((await page.locator('#modal .codex-item .sign-emblem').count()) === 102, '图鉴 102 签复用放大的机关/元素透明主图');
  assert((await page.locator('#modal .codex-item .sign-sub-icon').count()) === 102, '图鉴 102 签复用签类透明副徽记');
  const subIcons = await page.evaluate(() => ({
    gui: document.querySelector('#modal .codex-item[data-type="gui"] .sign-sub-icon')?.getAttribute('src'),
    yong: document.querySelector('#modal .codex-item[data-type="yong"] .sign-sub-icon')?.getAttribute('src'),
    miao: document.querySelector('#modal .codex-item[data-type="miao"] .sign-sub-icon')?.getAttribute('src'),
    ling: document.querySelector('#modal .codex-item[data-type="ling"] .sign-sub-icon')?.getBoundingClientRect().width,
    yongIcon: document.querySelector('#modal .codex-item[data-type="yong"] .sign-sub-icon')?.getBoundingClientRect().width,
    guiIcon: document.querySelector('#modal .codex-item[data-type="gui"] .sign-sub-icon')?.getBoundingClientRect().width,
    miaoIcon: document.querySelector('#modal .codex-item[data-type="miao"] .sign-sub-icon')?.getBoundingClientRect().width,
    lingBadge: document.querySelector('#modal .codex-item[data-type="ling"] .sign-sub-badge')?.getBoundingClientRect().width,
    guiBadge: document.querySelector('#modal .codex-item[data-type="gui"] .sign-sub-badge')?.getBoundingClientRect().width,
  }));
  assert(subIcons.gui?.endsWith('sign-gui.png'), '诡签副徽记使用官方白色笑脸面具 sign-gui.png');
  assert(subIcons.yong?.endsWith('sign-miao.png'), '勇签副徽记使用官方 sign-miao.png');
  assert(subIcons.miao?.endsWith('sign-yong.png'), '妙签副徽记使用官方 sign-yong.png');
  assert(subIcons.ling === subIcons.yongIcon && subIcons.ling >= 22 && subIcons.ling <= 26,
    `灵签/勇签基准副图标清晰（实测 ${subIcons.ling.toFixed(0)}px）`);
  assert(subIcons.guiIcon === subIcons.miaoIcon && subIcons.guiIcon >= subIcons.ling * 1.2,
    `妙签/诡签竖长徽记按勇签基准等比补偿（实测 ${subIcons.guiIcon.toFixed(0)}px）`);
  assert(subIcons.lingBadge === subIcons.guiBadge, '灵签圆形底托与其他签一样大');
  const subShadow = await page.evaluate(() =>
    getComputedStyle(document.querySelector('#modal .codex-item .sign-sub-icon')).filter);
  assert((subShadow.match(/drop-shadow/g) ?? []).length >= 3,
    '副徽记带三层深色轮廓阴影，浅色图案在暖木底托上清晰可辨');
  const cardText = await page.evaluate(() => {
    const items = [...document.querySelectorAll('#modal .codex-item')];
    const meta = {};
    for (const q of ['白', '蓝', '橙']) {
      const el = items.find((d) => d.dataset.quality === q);
      meta[q] = getComputedStyle(el.querySelector('.codex-meta')).color;
    }
    return {
      tags: document.querySelectorAll('#modal .sign-card .sc-tags, #modal .sign-card .tag').length,
      groupText: items.filter((d) => /（组\d+）|本组灵签/.test(d.textContent)).length,
      meta,
    };
  });
  assert(cardText.tags === 0, '灵签卡片不显示冗余签类/作用对象胶囊标签');
  assert(cardText.groupText === 0, '灵签展示以具体机关名替代不明的「组N」编号');
  assert(['白', '蓝', '橙'].every((q) => !/255,\s*255,\s*255/.test(cardText.meta[q])),
    `品级元信息文字在浅底上均使用深色，避免白字看不清（${JSON.stringify(cardText.meta)}）`);
  const qualityStyles = await page.evaluate(() => {
    const out = {};
    for (const q of ['白', '蓝', '橙']) {
      const el = document.querySelector(`.codex-item[data-quality="${q}"]`);
      const cs = getComputedStyle(el);
      out[q] = { border: cs.borderTopColor, bg: cs.backgroundColor };
    }
    const r = document.querySelector('#modal .codex-item .sign-emblem').getBoundingClientRect();
    return { out, ratio: r.height / r.width, width: r.width };
  });
  assert(Math.abs(qualityStyles.ratio - 1) < 0.02, `图鉴透明徽记保持 1:1（实测 ${qualityStyles.ratio.toFixed(2)}）`);
  assert(qualityStyles.width >= 48, `图鉴徽记尺寸可读（宽 ${qualityStyles.width.toFixed(0)}px）`);
  assert(new Set(Object.values(qualityStyles.out).map((v) => v.border + v.bg)).size === 3,
    '白/蓝/橙三档品级边框与底色各不相同');
  assert((await page.textContent('#modal-close')).trim() === '✕', '弹窗右上角为图标关闭按钮');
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
  assert(await page.isVisible('#game-screen'), '可进入无限模式');
  await page.click('#btn-pause');
  await page.click('#pause-settings');
  await page.click('[data-settings-tab="info"]');
  assert((await page.textContent('#modal .info-block')).includes('无限模式'), '无限模式启动成功');
  await page.click('#modal-close');

  console.log('5c. R2 善利击杀回点与风住尘香扇面击退');
  const r2 = await page.evaluate(() => {
    const g = window.JQ.game;
    g.setDebugUnlocked(true);
    g.debugAddPoints(6000);
    g.startRound();
    g.clearPendingSpawns();
    const pad = g.getPads()[0];
    g.buildTower('collect', pad.x, pad.y);
    g.debugSpawn('hillichurl', 1);
    const e = g.enemies[g.enemies.length - 1];
    e.x = pad.x + 30; e.y = pad.y;
    const before = g.points;
    g.onKill(e);
    const award = g.points - before - e.points;
    const hasFloat = g.effects.some((f) => f.kind === 'text' && f.label === '+20');

    g.enemies = [];
    g.debugSpawn('hillichurl', 1);
    const w = g.enemies[0];
    g.step(2.0);
    const freePads = g.getPads().filter((p) =>
      !g.towers.some((t) => Math.hypot(t.x - p.x, t.y - p.y) < 18));
    const near = freePads.reduce((best, p) =>
      Math.hypot(p.x - w.x, p.y - w.y) < Math.hypot(best.x - w.x, best.y - w.y) ? p : best);
    const t = g.buildTower('wind', near.x, near.y);
    t.rotation = Math.atan2(w.y - t.y, w.x - t.x);
    t.cooldown = 0;
    const p0 = w.progress, s0 = w.segT;
    g.step(1 / 60);
    return { award, hasFloat, knockback: p0 - w.progress, segBack: s0 - w.segT };
  });
  assert(r2.award === 20 && r2.hasFloat, '善利范围内击杀发放一次 20 点并显示 +20 飘字');
  assert(r2.knockback > 14 && r2.knockback < 19 && r2.segBack > 0,
    `风住尘香开火击退扇面内敌人并回退 segT（位移 ${r2.knockback.toFixed(1)}px）`);

  console.log('5d. 禁用元素过滤与机关数量上限强制生效');
  const enforced = await page.evaluate(() => {
    const g = window.JQ.game;
    g.bannedElements = ['anemo', 'electro'];
    g.enterSignPhase();
    const guiEl = { 水: 'water', 火: 'fire', 冰: 'ice', 风: 'wind', 雷: 'thunder' };
    const groupTowers = g.catalog.signs.meta.groupTowers;
    const bad = [];
    for (let i = 0; i < 60; i++) {
      g.freeRerolls = 10;
      g.rerollSigns();
      for (const c of g.signChoices) {
        const grp = /（组(\d+)）/.exec(c.sign.name);
        const t = grp ? groupTowers[grp[1]]
          : (guiEl[/融解·(水|火|冰|风|雷)/.exec(c.sign.name)?.[1]] ?? c.sign.target);
        if (t === 'wind' || t === 'thunder') bad.push(c.sign.id);
        if (c.gui) {
          const gt = guiEl[/融解·(水|火|冰|风|雷)/.exec(c.gui.name)?.[1]];
          if (gt === 'wind' || gt === 'thunder') bad.push(c.gui.id);
        }
      }
    }
    return { bad, choices: g.signChoices.length };
  });
  assert(enforced.bad.length === 0 && enforced.choices > 0,
    '禁用风/雷后候选签（含分组签与附带诡签）均不含对应元素');
  await page.click('#modal-skip');
  const cap = await page.evaluate(() => {
    const g = window.JQ.game;
    g.debugAddPoints(200000);
    const pads = g.getPads();
    for (let i = 0; i < pads.length && g.towers.length < g.maxTowers; i++) {
      g.buildTower('water', pads[i].x, pads[i].y);
    }
    const extra = pads.length > g.maxTowers
      ? g.buildTower('fire', pads[g.maxTowers].x, pads[g.maxTowers].y) : 'no-pad';
    return { count: g.towers.length, max: g.maxTowers, extra: !!extra };
  });
  assert(cap.count === cap.max && !cap.extra, `机关建造被限制在 ${cap.max} 座上限`);
  const emptyPad = await page.evaluate(() => {
    const { renderer, game } = window.JQ;
    const p = game.getPads().find((pad) =>
      !game.towers.some((t) => Math.hypot(t.x - pad.x, t.y - pad.y) < 18));
    return p ? renderer.worldToScreen(p.x, p.y) : null;
  });
  assert(emptyPad !== null, '满上限时仍有空闲基座可用于验证 UI 限制');
  await page.mouse.click(emptyPad.x, emptyPad.y);
  assert(await page.isHidden('#tower-popover'), '满上限点击空安置点不弹出机关选择盘');
  assert((await page.textContent('#toast')).includes('上限'), '满上限提示先铲除旧机关');

  console.log('5e. 短视口弹窗按钮：所有弹窗操作按钮固定在底栏且中心可命中');
  await page.setViewportSize({ width: 1253, height: 447 });
  const modalKinds = ['result-lose', 'result-win', 'pause', 'settings', 'confirm-restart', 'sign', 'codex'];
  for (const kind of modalKinds) {
    const bad = await page.evaluate((kind) => {
      const { game, ui } = window.JQ;
      ui.closeModal();
      ui.setScreen('game');
      game.startStage(1, false);
      if (kind === 'result-lose') { game.result = 'lose'; ui.modals.openResultModal(); }
      else if (kind === 'result-win') { game.result = 'win'; ui.modals.openResultModal(); }
      else if (kind === 'pause') ui.modals.openPauseModal();
      else if (kind === 'settings') ui.modals.openSettingsModal();
      else if (kind === 'confirm-restart') ui.modals.openRestartConfirmModal();
      else if (kind === 'sign') { game.enterSignPhase(); ui.modals.openSignModal(); }
      else if (kind === 'codex') ui.modals.openCodex(false);
      const box = document.querySelector('#modal .modal-box').getBoundingClientRect();
      const buttons = kind === 'codex'
        ? document.querySelectorAll('#modal .modal-head button, #modal .settings-tabs button')
        : document.querySelectorAll('#modal button');
      return [...buttons].filter((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return r.top < box.top - 1 || r.bottom > box.bottom + 1
          || r.bottom > innerHeight || r.top < 0
          || (hit && !el.contains(hit) && hit !== el);
      }).map((el) => el.id || el.textContent.trim().slice(0, 12));
    }, kind);
    assert(bad.length === 0, `短视口下 ${kind} 弹窗按钮无遮挡/裁切（异常：${bad.join(',')}）`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  console.log('5f. 机关专属与强化态特效：无靶心圆环，8 种强化态表现与 3 类区域场均生效');
  const fx = await page.evaluate(() => {
    const { game, ui, loop, renderer } = window.JQ;
    loop.setPaused(true);
    game.startStage(1, false);
    ui.setScreen('game');
    ui.closeModal();
    game.setDebugUnlocked(true);
    game.debugAddPoints(30000);
    game.startRound();
    game.clearPendingSpawns();
    const ids = ['water', 'fire', 'thunder', 'wind', 'ice', 'bow', 'collect', 'bind', 'repel', 'mine', 'amplify'];
    const pads = game.getPads();
    ids.forEach((id, i) => {
      const t = game.buildTower(id, pads[i].x, pads[i].y);
      if (t && (id === 'wind' || id === 'repel')) t.rotation = Math.PI / 2;
    });
    game.debugSpawn('hillichurl', 10);
    const seen = new Set();
    for (let i = 0; i < 120; i++) {
      game.step(1 / 60);
      for (const f of game.effects) seen.add(f.kind);
      if (game.enemies.length < 3) game.debugSpawn('hillichurl', 5);
    }
    // 注入其余瞬时触发类特效并渲染一帧，核对渲染路径无异常
    const specials = ['arc', 'frost', 'gust', 'rope', 'barrier', 'bomb', 'spark', 'jet', 'rune'];
    const els = { arc: 'electro', frost: 'cryo', gust: 'anemo', rope: 'bind', barrier: 'anemo', bomb: 'pyro', spark: 'physical', jet: 'hydro', rune: 'physical' };
    specials.forEach((kind, i) => {
      game.effects.push({
        id: 95000 + i, kind, x: 160 + i * 60, y: 260,
        x2: kind === 'arc' || kind === 'rope' || kind === 'jet' ? 200 + i * 60 : undefined,
        y2: kind === 'arc' || kind === 'rope' || kind === 'jet' ? 240 : undefined,
        radius: 30, ttl: 0.3, maxTtl: 0.3, element: els[kind],
        label: kind === 'gust' || kind === 'barrier' ? '0' : undefined,
      });
    });
    // 强化态签文实战：内在浪潮/液态火/冰雾区域场均由核心生成
    for (const id of ['ling_64', 'ling_66', 'ling_68']) game.debugGrantSign(id);
    game.enemies = [];
    game.zones = [];
    game.debugSpawn('hillichurl', 2);
    const extra = game.enemies.slice(-2);
    [pads[0], pads[1]].forEach((pad, i) => {
      extra[i].x = pad.x + 30;
      extra[i].y = pad.y;
      extra[i].hp = extra[i].maxHp = 1e7;
      extra[i].frozenTimer = 999;
    });
    game.towers.forEach((t) => { t.cooldown = 0; t.pulseTimer = 0; });
    for (let i = 0; i < 20; i++) game.step(1 / 60);
    const coreZones = [...new Set(game.zones.map((z) => z.kind))];
    for (const f of game.effects) seen.add(f.kind);

    // 注入其余强化态特效与区域场并渲染一帧，核对渲染路径无异常
    const upgraded = [
      'meteorFire', 'liquidFire', 'frostBolt', 'frostMist',
      'windBlade', 'waterBurst', 'divineThunder', 'innerTideBurst',
    ];
    const upgradedEl = {
      meteorFire: 'pyro', liquidFire: 'pyro', frostBolt: 'cryo', frostMist: 'cryo',
      windBlade: 'anemo', waterBurst: 'hydro', divineThunder: 'electro', innerTideBurst: 'hydro',
    };
    upgraded.forEach((kind, i) => {
      game.effects.push({
        id: 96000 + i, kind, x: 160 + i * 60, y: 320,
        x2: kind === 'frostBolt' ? 220 + i * 60 : undefined,
        y2: kind === 'frostBolt' ? 300 : undefined,
        radius: 36, ttl: 0.3, maxTtl: 0.3, element: upgradedEl[kind],
        label: kind === 'windBlade' ? '0' : undefined, upgraded: true,
      });
    });
    const zoneKinds = ['liquidFire', 'iceMist', 'innerTide'];
    zoneKinds.forEach((kind, i) => {
      game.zones.push({
        id: 97000 + i, kind, x: 180 + i * 80, y: 360, radius: 36,
        element: kind === 'liquidFire' ? 'pyro' : kind === 'innerTide' ? 'hydro' : 'cryo',
        tickDamage: 10, timer: 4, maxTimer: 5, tickTimer: 1, tick: 1, upgraded: true,
      });
    });
    renderer.render(game.getSnapshot(), game.compiler.stats, 0.016);
    loop.setPaused(false);
    return { fxKinds: [...seen, ...specials, ...upgraded], coreZones };
  });
  for (const kind of ['flame', 'arc', 'frost', 'ripple', 'gust', 'rope', 'barrier', 'bomb', 'fieldBuff', 'collect', 'jet',
    'meteorFire', 'liquidFire', 'frostBolt', 'frostMist', 'windBlade', 'waterBurst', 'divineThunder', 'innerTideBurst']) {
    assert(fx.fxKinds.includes(kind), `支持专属特效 ${kind}`);
  }
  for (const kind of ['liquidFire', 'iceMist', 'innerTide']) {
    assert(fx.coreZones.includes(kind), `核心生成区域场 ${kind}`);
  }
  assert(!fx.fxKinds.includes('hit') && !fx.fxKinds.includes('burst') && !fx.fxKinds.includes('beam'),
    '攻击特效不再使用靶心圆环与索敌连线');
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
