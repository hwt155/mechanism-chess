/**
 * 依据官网灵妙签卡面版式（宣纸米白 + 鎏金双框 + 右上费用牌 + 居中徽记）批量导出 102 枚灵签卡面 PNG。
 * 徽记来自官方透明精灵（sprites/）：机关签用对应机关棋子，其余用签类徽记；不复用任何自创角色素材。
 * 运行：node scripts/generate-sign-cards.mjs
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const EDGE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
if (!EDGE) throw new Error('未找到 Microsoft Edge');

const outDir = path.resolve('public/assets/official/signs');
mkdirSync(outDir, { recursive: true });
const signs = JSON.parse(readFileSync('data/catalog/signs.json', 'utf-8')).signs;
const towers = JSON.parse(readFileSync('data/catalog/towers.json', 'utf-8')).towers;

const TOWER_ICON = {
  water: '01', fire: '02', thunder: '03', wind: '04', ice: '05', bow: '06',
  collect: '07', bind: '08', repel: '09', mine: '10', amplify: '11',
};
const GROUP_TOWER = { 1: 'water', 2: 'fire', 3: 'thunder', 4: 'wind', 5: 'ice', 6: 'bow', 7: 'mine' };

const spriteB64 = {};
for (const n of ['ling', 'miao', 'yong', 'gui']) {
  spriteB64['sign-' + n] = readFileSync(`public/assets/official/sprites/sign-${n}.png`).toString('base64');
}
for (let i = 1; i <= 11; i++) {
  spriteB64['tower-' + String(i).padStart(2, '0')] = readFileSync(
    `public/assets/official/sprites/tower-${String(i).padStart(2, '0')}.png`,
  ).toString('base64');
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage();

const cards = await page.evaluate(async ({ signs, towers, TOWER_ICON, GROUP_TOWER, spriteB64 }) => {
  const W = 180, H = 250;
  const load = async (b64) => {
    const im = new Image();
    im.src = 'data:image/png;base64,' + b64;
    try { await im.decode(); } catch (e) { throw new Error('decode failed: ' + b64.slice(0, 40) + ' ' + e.message); }
    return im;
  };
  const sprites = {};
  for (const [k, b64] of Object.entries(spriteB64)) sprites[k] = await load(b64);

  const qualityColor = {
    '白': { border: '#c9b48c', glow: '#dfd2b8', emblem: '#b49a6c' },
    '蓝': { border: '#669bd6', glow: '#b7d6f5', emblem: '#4382c4' },
    '橙': { border: '#d69a3f', glow: '#f3cf90', emblem: '#c68120' },
  };
  const wrap = (ctx, text, maxW) => {
    const lines = [];
    let line = '';
    for (const ch of text) {
      if (ctx.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch; }
      else line += ch;
    }
    if (line) lines.push(line);
    return lines;
  };
  const corner = (ctx, x, y, sx, sy) => {
    ctx.strokeStyle = '#b8894a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + sx * 12, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * 12);
    ctx.stroke();
  };

  const out = [];
  for (const s of signs) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const q = qualityColor[s.quality] ?? qualityColor['白'];
    const isGui = s.type === 'gui';

    // 宣纸底 + 品质柔光
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, isGui ? '#f4e9e6' : '#fcf9f1');
    grad.addColorStop(1, isGui ? '#ead9d5' : '#f2ead9');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = q.glow;
    ctx.globalAlpha = s.quality === '橙' ? 0.24 : s.quality === '蓝' ? 0.16 : 0.07;
    ctx.fillRect(0, 0, W, 6);
    ctx.globalAlpha = 1;

    // 双鎏金框 + 四角纹
    ctx.strokeStyle = isGui ? '#a8746e' : q.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, W - 4, H - 4);
    ctx.strokeStyle = 'rgba(184,137,74,0.45)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(7, 7, W - 14, H - 14);
    corner(ctx, 10, 10, 1, 1); corner(ctx, W - 10, 10, -1, 1);
    corner(ctx, 10, H - 10, 1, -1); corner(ctx, W - 10, H - 10, -1, -1);

    // 右上费用牌（与官方一致：深色菱形 + 数字）
    ctx.fillStyle = '#263044';
    ctx.beginPath();
    ctx.moveTo(W - 4, 4); ctx.lineTo(W - 50, 4); ctx.lineTo(W - 4, 32);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f5e6c3';
    ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('◆ ' + s.cost, W - 24, 20);

    // 居中徽记：机关签用官方透明棋子，其余用官方签类徽记
    let spriteKey = 'sign-' + s.type;
    if (s.type === 'ling') {
      const g = /（组(\d+)）/.exec(s.name);
      const tid = g ? GROUP_TOWER[g[1]] : (towers.find((t) => t.id === s.target)?.id);
      if (tid && TOWER_ICON[tid]) spriteKey = 'tower-' + TOWER_ICON[tid];
    }
    const sp = sprites[spriteKey];
    // 徽记底光晕
    const halo = ctx.createRadialGradient(W / 2, 69, 4, W / 2, 69, 42);
    halo.addColorStop(0, isGui ? 'rgba(181,82,75,0.14)' : s.quality === '橙' ? 'rgba(214,154,63,0.22)' : s.quality === '蓝' ? 'rgba(102,155,214,0.18)' : 'rgba(184,137,74,0.10)');
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(W / 2 - 45, 24, 90, 90);
    // 白色签类徽记按品质/类型着色（机关棋子保留原色）
    let drawSp = sp;
    if (spriteKey.startsWith('sign-')) {
      const tc = document.createElement('canvas');
      tc.width = 66; tc.height = 66;
      const tctx = tc.getContext('2d');
      tctx.drawImage(sp, 0, 0);
      tctx.globalCompositeOperation = 'source-in';
      tctx.fillStyle = isGui ? '#a65850' : s.quality === '橙' ? '#c68120' : s.quality === '蓝' ? '#3d7fc4' : '#9d7a48';
      tctx.fillRect(0, 0, 66, 66);
      drawSp = tc;
    }
    ctx.save();
    ctx.globalAlpha = 0.95;
    ctx.drawImage(drawSp, W / 2 - 33, 36, 66, 66);
    ctx.restore();
    // 徽记下细金线
    ctx.strokeStyle = 'rgba(184,137,74,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(46, 110); ctx.lineTo(W - 46, 110); ctx.stroke();

    // 签名 + 编号
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8c6330';
    ctx.font = 'bold 15px "Microsoft YaHei", sans-serif';
    ctx.fillText(s.name.length > 10 ? s.name.slice(0, 10) : s.name, W / 2, 132);
    if (s.name.length > 10) ctx.fillText(s.name.slice(10), W / 2, 150);
    ctx.fillStyle = '#8a8172';
    ctx.font = '10px "Microsoft YaHei", sans-serif';
    const num = /灵签·(\d+)/.exec(s.name);
    ctx.fillText(num ? `编号 ${num[1]} · ${q.label ?? ''}` : `${s.quality} · Lv.${s.unlockLv}`, W / 2, s.name.length > 10 ? 166 : 150);

    // 效果正文
    ctx.fillStyle = '#4a4f5c';
    ctx.font = '10px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    const lines = wrap(ctx, s.effect, W - 32).slice(0, 4);
    let y = s.name.length > 10 ? 186 : 172;
    for (const ln of lines) { ctx.fillText(ln, 16, y); y += 14; }

    // 底部官方风格水印纹饰
    ctx.strokeStyle = 'rgba(184,137,74,0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(24, H - 26); ctx.lineTo(W / 2, H - 18); ctx.lineTo(W - 24, H - 26);
    ctx.stroke();
    ctx.fillStyle = 'rgba(184,137,74,0.42)';
    ctx.font = '9px "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.fillText('灵 妙 之 局', W / 2, H - 10);
    out.push({ id: s.id, data: c.toDataURL('image/png').split(',')[1] });
  }

  // 拼图预览（前 12 枚）
  const sheet = document.createElement('canvas');
  sheet.width = W * 6; sheet.height = H * 2;
  const sc = sheet.getContext('2d');
  sc.fillStyle = '#e7ded0'; sc.fillRect(0, 0, sheet.width, sheet.height);
  for (let i = 0; i < 12 && i < out.length; i++) {
    const im = await load(out[i].data);
    sc.drawImage(im, (i % 6) * W, ((i / 6) | 0) * H);
  }
  return { out, sheet: sheet.toDataURL('image/png').split(',')[1] };
}, { signs, towers, TOWER_ICON, GROUP_TOWER, spriteB64 });

for (const { id, data } of cards.out) {
  writeFileSync(path.join(outDir, `${id}.png`), Buffer.from(data, 'base64'));
}
mkdirSync('artifacts', { recursive: true });
writeFileSync('artifacts/sign-cards-sheet.png', Buffer.from(cards.sheet, 'base64'));
console.log(`导出 ${cards.out.length} 枚灵签卡面 → public/assets/official/signs/`);
await browser.close();
