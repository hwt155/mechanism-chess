import type { RuntimeEnemy } from '../core/types';
import type { RenderContext } from './boardPainter';
import { enemyVisualRadius } from './enemyPainter';

/** 靶心式集火锁定：双层同心粗红圈（外圈呼吸、内圈高亮），仅对 1 个目标绘制。 */
export function drawFocusLock(ctx: RenderContext, enemy: RuntimeEnemy): void {
  const pulse = Math.sin(ctx.elapsed * 7.8);
  const r = enemyVisualRadius(enemy);
  const g = ctx.acquire();
  // 外圈：粗红环，轻微呼吸
  g.circle(enemy.x, enemy.y, r + 15 + pulse * 1.8)
    .stroke({ width: 5, color: 0xe53228, alpha: 0.85 + 0.15 * pulse });
  // 内圈：紧贴敌人的高亮粗红环
  g.circle(enemy.x, enemy.y, r + 7)
    .stroke({ width: 4, color: 0xff4a3d, alpha: 1 });
  ctx.focusLayer.addChild(g);
}
