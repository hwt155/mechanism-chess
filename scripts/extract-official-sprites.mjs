/**
 * 从米哈游官网玩法说明长图提取透明背景精灵：
 * - 06-towers.png → 11 枚机关棋子 (sprites/tower-01..11.png)
 * - 08-signs.png  → 4 枚签类徽记 (sprites/sign-ling|miao|yong|gui.png)
 * 关键改进：自动用连通域检测米色图标方框（官网存在 66×66 与 66×96 两种高度），
 * 完整裁切后去背景、按 alpha 包围盒居中等比补方，杜绝棋子被切半或拉伸。
 * 运行：node scripts/extract-official-sprites.mjs
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const EDGE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
if (!EDGE) throw new Error('未找到 Microsoft Edge');

const outDir = path.resolve('public/assets/official/sprites');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage();

async function extract(file, names, threshold = 22) {
  const b64 = readFileSync(file).toString('base64');
  const images = await page.evaluate(async ({ b64, threshold }) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const src = document.createElement('canvas');
    src.width = img.width; src.height = img.height;
    const sctx = src.getContext('2d');
    sctx.drawImage(img, 0, 0);
    const sd = sctx.getImageData(0, 0, src.width, src.height).data;
    const bg = [208, 194, 172];
    const dist = (d, i) => Math.hypot(d[i] - bg[0], d[i + 1] - bg[1], d[i + 2] - bg[2]);

    // 1) 连通域检测左侧米色图标方框（宽约 66，高 66 或 96）
    const W = Math.min(140, src.width), H = src.height;
    const mask = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (dist(sd, (y * src.width + x) * 4) < threshold) mask[y * W + x] = 1;
      }
    }
    const seen = new Uint8Array(W * H);
    const boxes = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p0 = y * W + x;
        if (!mask[p0] || seen[p0]) continue;
        const q = [p0]; seen[p0] = 1;
        let n = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
        for (let head = 0; head < q.length; head++) {
          const p = q[head], px = p % W, py = (p / W) | 0;
          n++;
          minX = Math.min(minX, px); maxX = Math.max(maxX, px);
          minY = Math.min(minY, py); maxY = Math.max(maxY, py);
          for (const [nx, ny] of [[px - 1, py], [px + 1, py], [px, py - 1], [px, py + 1]]) {
            if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
            const np = ny * W + nx;
            if (mask[np] && !seen[np]) { seen[np] = 1; q.push(np); }
          }
        }
        if (n > 2500 && maxX - minX >= 55 && maxX - minX <= 80) {
          boxes.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 });
        }
      }
    }
    boxes.sort((a, b) => a.y - b.y);

    // 2) 逐框去米色背景 + 颜色反预乘 + 居中等比补方
    const results = [];
    for (const box of boxes) {
      const c = document.createElement('canvas');
      c.width = box.w; c.height = box.h;
      const ctx = c.getContext('2d');
      ctx.drawImage(src, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
      const id = ctx.getImageData(0, 0, box.w, box.h);
      const d = id.data;
      const w = box.w, h = box.h;
      const dAt = (p) => dist(d, p * 4);
      const isBg = new Uint8Array(w * h);
      const queue = [];
      for (let xx = 0; xx < w; xx++) {
        for (const yy of [0, h - 1]) {
          const p = yy * w + xx;
          if (dAt(p) < threshold && !isBg[p]) { isBg[p] = 1; queue.push(p); }
        }
      }
      for (let yy = 0; yy < h; yy++) {
        for (const xx of [0, w - 1]) {
          const p = yy * w + xx;
          if (dAt(p) < threshold && !isBg[p]) { isBg[p] = 1; queue.push(p); }
        }
      }
      for (let head = 0; head < queue.length; head++) {
        const p = queue[head];
        const xx = p % w, yy = (p / w) | 0;
        for (const [nx, ny] of [[xx - 1, yy], [xx + 1, yy], [xx, yy - 1], [xx, yy + 1]]) {
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const np = ny * w + nx;
          if (!isBg[np] && dAt(np) < threshold) { isBg[np] = 1; queue.push(np); }
        }
      }
      for (let p = 0; p < w * h; p++) {
        const i = p * 4;
        if (isBg[p]) { d[i + 3] = 0; continue; }
        const xx = p % w, yy = (p / w) | 0;
        const nearBg = [[xx - 1, yy], [xx + 1, yy], [xx, yy - 1], [xx, yy + 1]]
          .some(([nx, ny]) => nx >= 0 && nx < w && ny >= 0 && ny < h && isBg[ny * w + nx]);
        let a = 1;
        if (nearBg) a = Math.max(0, Math.min(1, (dAt(p) - 4) / 28));
        if (a <= 0) { d[i + 3] = 0; continue; }
        for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, (d[i + k] - bg[k] * (1 - a)) / a));
        d[i + 3] = Math.round(a * 255);
      }
      ctx.putImageData(id, 0, 0);

      // 按 alpha 包围盒裁掉残留边距（只保留主体），再等比居中放入方形画布
      let minX = w, maxX = -1, minY = h, maxY = -1;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (d[(y * w + x) * 4 + 3] > 24) {
            minX = Math.min(minX, x); maxX = Math.max(maxX, x);
            minY = Math.min(minY, y); maxY = Math.max(maxY, y);
          }
        }
      }
      if (maxX < 0) { results.push({ data: c.toDataURL('image/png').split(',')[1], box, trim: null }); continue; }
      const tw = maxX - minX + 1, th = maxY - minY + 1;
      const size = Math.max(tw, th) + 8;
      const out = document.createElement('canvas');
      out.width = size; out.height = size;
      const octx = out.getContext('2d');
      octx.drawImage(c, minX, minY, tw, th, (size - tw) / 2, (size - th) / 2, tw, th);
      results.push({ data: out.toDataURL('image/png').split(',')[1], box, trim: { tw, th, size } });
    }
    return results;
  }, { b64, threshold });

  if (images.length !== names.length) {
    throw new Error(`${file} 检测到 ${images.length} 个米色方框，预期 ${names.length} 个`);
  }
  images.forEach(({ data, box, trim }, i) => {
    writeFileSync(path.join(outDir, names[i]), Buffer.from(data, 'base64'));
    console.log(`  ${names[i]} ← 方框 ${box.w}×${box.h} @(${box.x},${box.y}) → 主体 ${trim?.tw}×${trim?.th} 补方 ${trim?.size}px`);
  });
}

console.log('提取机关棋子：');
await extract('public/assets/official/06-towers.png',
  Array.from({ length: 11 }, (_, i) => `tower-${String(i + 1).padStart(2, '0')}.png`), 22);

console.log('提取签类徽记：');
await extract('public/assets/official/08-signs.png',
  ['sign-ling.png', 'sign-miao.png', 'sign-yong.png', 'sign-gui.png'], 16);

await browser.close();
