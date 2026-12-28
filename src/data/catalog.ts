import signsRaw from '../../data/catalog/signs.json';
import towersRaw from '../../data/catalog/towers.json';
import mapsRaw from '../../data/catalog/maps.json';
import enemiesRaw from '../../data/catalog/enemies.json';
import reactionsRaw from '../../data/catalog/reactions.json';
import progressionRaw from '../../data/catalog/progression.json';
import type { Catalog } from './schema';

export const catalog: Catalog = {
  signs: signsRaw as unknown as Catalog['signs'],
  towers: towersRaw as unknown as Catalog['towers'],
  maps: mapsRaw as unknown as Catalog['maps'],
  enemies: enemiesRaw as unknown as Catalog['enemies'],
  reactions: reactionsRaw as unknown as Catalog['reactions'],
  progression: progressionRaw as unknown as Catalog['progression'],
};

export interface CatalogCheckResult {
  ok: boolean;
  entries: Array<{ name: string; count: number; expected: number }>;
  errors: string[];
}

/** 启动期数据完整性校验：防漏改表、防断链引用。 */
export function validateCatalog(data: Catalog = catalog): CatalogCheckResult {
  const entries = [
    { name: '灵妙签', count: data.signs.signs.length, expected: 102 },
    { name: '奇术机关', count: data.towers.towers.length, expected: 11 },
    { name: '地图', count: data.maps.maps.length, expected: 5 },
    { name: '棋局', count: data.maps.stages.length, expected: 10 },
    { name: '敌人', count: data.enemies.enemies.length, expected: 14 },
    { name: '元素反应', count: data.reactions.reactions.length, expected: 7 },
    { name: '弈棋术等级', count: data.progression.progression.length, expected: 10 },
  ];
  const errors: string[] = [];

  for (const e of entries) {
    if (e.count !== e.expected) errors.push(`${e.name}数量异常：${e.count} != ${e.expected}`);
  }

  const unique = (items: Array<{ id: string }>, label: string) => {
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.id)) errors.push(`${label} id 重复：${item.id}`);
      seen.add(item.id);
    }
    return seen;
  };

  const signIds = unique(data.signs.signs, '灵妙签');
  const towerIds = unique(data.towers.towers, '机关');
  const mapIds = unique(data.maps.maps, '地图');
  const enemyIds = unique(data.enemies.enemies, '敌人');
  unique(data.enemies.talents, '天赋');
  unique(data.reactions.reactions, '反应');

  for (const enemy of data.enemies.enemies) {
    if (enemy.visualOf && !enemyIds.has(enemy.visualOf)) {
      errors.push(`敌人 ${enemy.id} 引用了不存在的外形原型：${enemy.visualOf}`);
    }
  }
  const endless = data.progression['endlessMode预留'];
  for (const id of [...endless.boss.miniPool, ...endless.boss.majorPool, ...endless.elite.tier1, ...endless.elite.tier2]) {
    if (!enemyIds.has(id)) errors.push(`无限模式敌人池引用了不存在的敌人：${id}`);
  }

  for (const stage of data.maps.stages) {
    if (!mapIds.has(stage.map)) errors.push(`棋局 ${stage.stage} 引用了不存在的地图：${stage.map}`);
    if (!enemyIds.has(stage.boss)) errors.push(`棋局 ${stage.stage} 引用了不存在的 BOSS：${stage.boss}`);
    if (stage.extraBoss && !enemyIds.has(stage.extraBoss)) {
      errors.push(`棋局 ${stage.stage} 引用了不存在的额外 BOSS：${stage.extraBoss}`);
    }
  }
  for (const reaction of data.reactions.reactions) {
    for (const ref of reaction.signRef ?? []) {
      if (!signIds.has(ref)) errors.push(`反应 ${reaction.id} 引用了不存在的签：${ref}`);
    }
  }
  for (const map of data.maps.maps) {
    if (map.pads.length === 0) errors.push(`地图 ${map.id} 没有机关基座`);
    if (map.paths.length !== map.entrances) {
      errors.push(`地图 ${map.id} 的 paths 数量与 entrances 不一致`);
    }
  }
  for (const tower of data.towers.towers) {
    if (tower.category === 'attack' && !towerIds.has(tower.id)) errors.push(`机关异常：${tower.id}`);
  }

  return { ok: errors.length === 0, entries, errors };
}
