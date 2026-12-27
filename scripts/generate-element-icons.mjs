/**
 * 按《原神》官方元素徽记（参照官方玩法流程图 04-full-guide.png 中的水/火/雷/风/冰/岩元素图标）
 * 生成透明元素图标：技能坞、敌人护盾与元素附着徽记共用同一套图标。
 * 运行：node scripts/generate-element-icons.mjs
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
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

const icons = await page.evaluate(() => {
  const specs = [
    { id: 'hydro', light: '#9ad9ff', mid: '#2f8ef0', dark: '#134b9c' },
    { id: 'pyro', light: '#ffd089', mid: '#f06030', dark: '#a32218' },
    { id: 'cryo', light: '#d8fbff', mid: '#6bd5ef', dark: '#1d7fa8' },
    { id: 'electro', light: '#e2c4ff', mid: '#9a62e8', dark: '#4e238f' },
    { id: 'anemo', light: '#b9ffe2', mid: '#42b98f', dark: '#12674e' },
    { id: 'geo', light: '#ffe6a8', mid: '#d9a13b', dark: '#8a5a18' },
    { id: 'physical', light: '#f0f4ff', mid: '#aab6cc', dark: '#5d6880' },
  ];
  const out = [];
  for (const s of specs) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const x = c.getContext('2d');
    x.translate(64, 64);

    const halo = x.createRadialGradient(0, -10, 6, 0, 0, 56);
    halo.addColorStop(0, s.light); halo.addColorStop(0.55, s.mid); halo.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = halo;
    x.beginPath(); x.arc(0, 0, 54, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(240,215,155,0.85)'; x.lineWidth = 3;
    x.beginPath(); x.arc(0, 0, 49, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 1.5;
    x.beginPath(); x.arc(0, 0, 43, 0, Math.PI * 2); x.stroke();

    const g = x.createLinearGradient(0, -40, 0, 40);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, s.light); g.addColorStop(1, s.dark);
    x.fillStyle = g;
    x.strokeStyle = '#ffffff';
    x.lineWidth = 2.5;
    x.lineJoin = 'round';
    x.lineCap = 'round';

    if (s.id === 'hydro') {
      // 官方水元素：水滴 + 内嵌波纹
      x.beginPath();
      x.moveTo(0, -38);
      x.bezierCurveTo(20, -12, 32, 2, 32, 17);
      x.bezierCurveTo(32, 34, 18, 42, 0, 42);
      x.bezierCurveTo(-18, 42, -32, 34, -32, 17);
      x.bezierCurveTo(-32, 2, -20, -12, 0, -38);
      x.closePath(); x.fill(); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(-18, 17); x.quadraticCurveTo(0, 28, 18, 17); x.stroke();
    } else if (s.id === 'pyro') {
      // 官方火元素：菱形火焰 + 内焰
      x.beginPath();
      x.moveTo(0, -42);
      x.bezierCurveTo(14, -24, 30, -16, 26, 6);
      x.bezierCurveTo(38, 16, 30, 38, 0, 42);
      x.bezierCurveTo(-30, 38, -38, 16, -26, 6);
      x.bezierCurveTo(-30, -16, -14, -24, 0, -42);
      x.closePath(); x.fill(); x.stroke();
      x.fillStyle = 'rgba(255,248,220,0.88)';
      x.beginPath();
      x.moveTo(0, -6); x.bezierCurveTo(12, 8, 12, 26, 0, 32);
      x.bezierCurveTo(-12, 26, -12, 8, 0, -6); x.closePath(); x.fill();
    } else if (s.id === 'cryo') {
      // 官方冰元素：六芒晶枝
      for (let k = 0; k < 6; k++) {
        x.save(); x.rotate(k * Math.PI / 3);
        x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -40); x.stroke();
        x.beginPath(); x.moveTo(0, -26); x.lineTo(-11, -35); x.moveTo(0, -26); x.lineTo(11, -35); x.stroke();
        x.restore();
      }
      x.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3 - Math.PI / 2;
        const px = Math.cos(a) * 13, py = Math.sin(a) * 13;
        k ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.closePath(); x.fill(); x.stroke();
    } else if (s.id === 'electro') {
      // 官方雷元素：环中落雷
      x.beginPath();
      x.moveTo(8, -42); x.lineTo(-24, 4); x.lineTo(-2, 4);
      x.lineTo(-10, 42); x.lineTo(26, -6); x.lineTo(4, -6);
      x.closePath(); x.fill(); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,0.75)'; x.lineWidth = 2;
      x.beginPath(); x.arc(0, 0, 36, -0.8, 0.6); x.stroke();
    } else if (s.id === 'anemo') {
      // 官方风元素：三叶旋风
      for (let k = 0; k < 3; k++) {
        x.save(); x.rotate(k * Math.PI * 2 / 3);
        x.beginPath();
        x.moveTo(0, -6);
        x.bezierCurveTo(6, -26, 28, -32, 32, -16);
        x.bezierCurveTo(24, -12, 14, -12, 6, 0);
        x.closePath(); x.fill(); x.stroke();
        x.restore();
      }
      x.fillStyle = '#ffffff';
      x.beginPath(); x.arc(0, 0, 5, 0, Math.PI * 2); x.fill();
    } else if (s.id === 'geo') {
      // 官方岩元素：菱形山印
      x.beginPath();
      x.moveTo(0, -40); x.lineTo(34, 0); x.lineTo(0, 40); x.lineTo(-34, 0);
      x.closePath(); x.fill(); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(-16, 6); x.lineTo(0, -14); x.lineTo(16, 6); x.stroke();
      x.beginPath(); x.moveTo(-10, 18); x.lineTo(0, 8); x.lineTo(10, 18); x.stroke();
    } else {
      // 物理：交叉双刃
      for (const sgn of [-1, 1]) {
        x.save(); x.rotate(sgn * Math.PI / 4);
        x.beginPath(); x.moveTo(0, -40); x.lineTo(7, -18); x.lineTo(3, 24);
        x.lineTo(-3, 24); x.lineTo(-7, -18); x.closePath(); x.fill(); x.stroke();
        x.restore();
      }
      x.strokeStyle = '#f0d79b'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(-16, 16); x.lineTo(16, -16); x.stroke();
    }
    out.push({ id: s.id, data: c.toDataURL('image/png').split(',')[1] });
  }
  return out;
});

for (const icon of icons) {
  writeFileSync(path.join(outDir, `element-${icon.id}.png`), Buffer.from(icon.data, 'base64'));
  console.log(`生成 element-${icon.id}.png`);
}
await browser.close();
