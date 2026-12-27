import type { Catalog } from '../data/schema';
import type { CatalogRefs } from './types';

/** 注册表：集中索引与扩展入口。新增内容只需追加 catalog 数据并调用 rebuild。 */
export class Registry implements CatalogRefs {
  towerById = new Map<string, Catalog['towers']['towers'][number]>();
  enemyById = new Map<string, Catalog['enemies']['enemies'][number]>();
  mapById = new Map<string, Catalog['maps']['maps'][number]>();
  stageByNo = new Map<number, Catalog['maps']['stages'][number]>();
  reactionById = new Map<string, Catalog['reactions']['reactions'][number]>();
  talentById = new Map<string, Catalog['enemies']['talents'][number]>();
  signById = new Map<string, Catalog['signs']['signs'][number]>();

  constructor(readonly catalog: Catalog) {
    this.rebuild();
  }

  /** 从 catalog 重建全部 ID 索引，用于扩展数据后刷新注册表。 */
  rebuild(): void {
    this.towerById.clear();
    this.enemyById.clear();
    this.mapById.clear();
    this.stageByNo.clear();
    this.reactionById.clear();
    this.talentById.clear();
    this.signById.clear();
    for (const t of this.catalog.towers.towers) this.towerById.set(t.id, t);
    for (const e of this.catalog.enemies.enemies) this.enemyById.set(e.id, e);
    for (const m of this.catalog.maps.maps) this.mapById.set(m.id, m);
    for (const s of this.catalog.maps.stages) this.stageByNo.set(s.stage, s);
    for (const r of this.catalog.reactions.reactions) this.reactionById.set(r.id, r);
    for (const t of this.catalog.enemies.talents) this.talentById.set(t.id, t);
    for (const s of this.catalog.signs.signs) this.signById.set(s.id, s);
  }

  /** 运行时追加机关定义并立即建立索引。 */
  registerTower(def: Catalog['towers']['towers'][number]): void {
    this.catalog.towers.towers.push(def);
    this.towerById.set(def.id, def);
  }

  /** 运行时追加灵妙签定义并立即建立索引。 */
  registerSign(def: Catalog['signs']['signs'][number]): void {
    this.catalog.signs.signs.push(def);
    this.signById.set(def.id, def);
  }

  /** 运行时追加元素反应定义并立即建立索引。 */
  registerReaction(def: Catalog['reactions']['reactions'][number]): void {
    this.catalog.reactions.reactions.push(def);
    this.reactionById.set(def.id, def);
  }
}
