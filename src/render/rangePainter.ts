import type { Graphics } from 'pixi.js';
import type { RuntimeTower } from '../core/types';
import type { TowerEntry } from '../data/schema';
import { ELEMENT_COLOR } from './palette';

/** 扇形机关生效半角，与 core/systems/combat.ts 的 WIND_FAN_HALF_ANGLE 保持一致。 */
export const TOWER_FAN_HALF_ANGLE = 0.45;
/** 驱斥光幕生效半角，与 combat.ts 的 knockback 扇面一致。 */
export const TOWER_REPEL_HALF_ANGLE = 0.95;

/**
 * 选中机关后绘制醒目的攻击范围：单层正圆柔光填充 + 深色描边亮色边界 + 旋转高亮弧段；
 * 扇形机关额外以高对比扇面标出实际生效角度。所有 arc 均先 moveTo 到弧起点。
 */
export function drawTowerRange(
  g: Graphics, t: RuntimeTower, def: TowerEntry, range: number, elapsed: number,
): void {
  const col = ELEMENT_COLOR[def.element] ?? 0xffd166;
  const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.2);

  // 柔光填充：同半径单层，避免靶心式同心圆
  g.circle(t.x, t.y, range).fill({ color: col, alpha: 0.13 + pulse * 0.05 });
  // 同一半径叠加描边，保证草地与浅木底色上都清晰可读
  g.circle(t.x, t.y, range).stroke({ width: 5.5, color: 0x4a3117, alpha: 0.42 });
  g.circle(t.x, t.y, range).stroke({ width: 3, color: col, alpha: 0.96 });
  g.circle(t.x, t.y, range).stroke({ width: 1.1, color: 0xfffbe6, alpha: 0.88 });

  // 沿边界缓动的高亮弧段，强化范围边界的动态辨识度
  const rot = elapsed * 0.55;
  for (let k = 0; k < 4; k++) {
    const a = rot + k * Math.PI / 2;
    g.moveTo(t.x + Math.cos(a) * range, t.y + Math.sin(a) * range)
      .arc(t.x, t.y, range, a, a + 0.24)
      .stroke({ width: 3.8, color: 0xfffbe6, alpha: 0.92 });
  }

  // 扇形机关（风住尘香 / 驱斥）：高亮实际生效朝向扇面
  if (def.rotatable) {
    const half = def.id === 'wind' ? TOWER_FAN_HALF_ANGLE : TOWER_REPEL_HALF_ANGLE;
    const a0 = t.rotation - half;
    const a1 = t.rotation + half;
    g.moveTo(t.x + Math.cos(a0) * range, t.y + Math.sin(a0) * range)
      .arc(t.x, t.y, range, a0, a1)
      .lineTo(t.x, t.y)
      .closePath()
      .fill({ color: col, alpha: 0.24 });
    g.moveTo(t.x + Math.cos(a0) * range, t.y + Math.sin(a0) * range)
      .arc(t.x, t.y, range, a0, a1)
      .stroke({ width: 3.6, color: 0xfffbe6, alpha: 0.95 });
  }
}
