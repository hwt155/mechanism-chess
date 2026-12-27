/** 空间哈希：射程查询与光环范围查询降到 O(邻域桶)，避免塔数×敌数全遍历。 */
export class SpatialHash<T extends { x: number; y: number; alive?: boolean }> {
  private buckets = new Map<number, T[]>();
  constructor(readonly cell = 80) {}

  /** 清空所有空间桶。 */
  clear(): void {
    this.buckets.clear();
  }

  private key(cx: number, cy: number): number {
    return (cx + 512) * 1024 + (cy + 512);
  }

  /** 按坐标插入单个实体（死亡实体跳过）。 */
  insert(item: T): void {
    if (item.alive === false) return;
    const cx = Math.floor(item.x / this.cell);
    const cy = Math.floor(item.y / this.cell);
    const k = this.key(cx, cy);
    const list = this.buckets.get(k);
    if (list) list.push(item);
    else this.buckets.set(k, [item]);
  }

  /** 用当前实体列表重建整张空间哈希。 */
  rebuild(items: Iterable<T>): void {
    this.clear();
    for (const item of items) this.insert(item);
  }

  /** 查询圆形范围内存活实体，复用 out 数组降低分配。 */
  query(x: number, y: number, radius: number, out: T[] = []): T[] {
    out.length = 0;
    const r = Math.ceil(radius / this.cell);
    const cx = Math.floor(x / this.cell);
    const cy = Math.floor(y / this.cell);
    const r2 = radius * radius;
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        const list = this.buckets.get(this.key(cx + dx, cy + dy));
        if (!list) continue;
        for (const item of list) {
          if (item.alive === false) continue;
          const ddx = item.x - x;
          const ddy = item.y - y;
          if (ddx * ddx + ddy * ddy <= r2) out.push(item);
        }
      }
    }
    return out;
  }

  /** 当前非空桶数量（性能埋点用）。 */
  get bucketCount(): number {
    return this.buckets.size;
  }
}
