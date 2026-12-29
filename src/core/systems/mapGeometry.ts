import type { Catalog } from '../../data/schema';
import type { Registry } from '../registry';

/**
 * 解析当前棋阵的路径网格坐标。
 * 镜像局按 20 列棋盘水平翻转；无限模式按随机选定的 stage 读取对应地图。
 */
export function resolveStagePaths(
  registry: Registry, stage: number, endless: boolean,
): number[][][] {
  const s = registry.stageByNo.get(stage);
  const map = registry.mapById.get(s?.map ?? 'zhenxianqiao')!;
  if (s?.mirrorX && !endless) {
    return map.paths.map((p) => p.map(([c, r]) => [19 - c, r] as [number, number]));
  }
  return map.paths;
}

/** 解析当前棋阵的机关基座中心（像素坐标）。 */
export function getStagePads(
  catalog: Catalog, registry: Registry, stage: number, endless: boolean,
): Array<{ x: number; y: number }> {
  const s = registry.stageByNo.get(stage);
  const map = registry.mapById.get(s?.map ?? 'zhenxianqiao')!;
  const cell = catalog.maps.meta.grid!.cellPx;
  const pads = s?.mirrorX && !endless
    ? map.pads.map(([c, r]) => [19 - c, r] as [number, number])
    : map.pads;
  return pads.map(([c, r]) => ({ x: c * cell + cell / 2, y: r * cell + cell / 2 }));
}
