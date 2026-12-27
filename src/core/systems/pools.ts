/** 通用对象池：复用高频实体，避免战斗帧 GC 停顿。 */
export class Pool<T> {
  private free: T[] = [];
  private activeCount = 0;

  constructor(
    private readonly factory: () => T,
    private readonly reset: (item: T) => void,
    private readonly max = 2000,
  ) {}

  /** 从池中取出并重置对象；达到软上限时返回 null。 */
  acquire(): T | null {
    if (this.activeCount >= this.max) return null;
    this.activeCount++;
    const item = this.free.pop() ?? this.factory();
    this.reset(item);
    return item;
  }

  /** 归还对象供后续复用。 */
  release(item: T): void {
    if (this.activeCount > 0) this.activeCount--;
    if (this.free.length < this.max) this.free.push(item);
  }

  /** 当前在用的对象数量。 */
  get active(): number {
    return this.activeCount;
  }

  /** 池中空闲缓存数量。 */
  get cached(): number {
    return this.free.length;
  }
}
