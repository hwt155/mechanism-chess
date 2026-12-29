import type { Catalog } from '../../data/schema';
import type { Registry } from '../registry';
import type { VariantRules } from '../variant';
import type {
  AggregateStats, GameEvent, RuntimeEffect, RuntimeEnemy,
  RuntimeProjectile, RuntimeTower, RuntimeZone,
} from '../types';
import type { CombatSystem, CombatContext, TerrainBlock } from './combat';
import { resolveStagePaths } from './mapGeometry';

/** 构造战斗上下文所需的最小对局状态；由 GameCore 实现。 */
export interface CombatHost {
  catalog: Catalog;
  registry: Registry;
  combat: CombatSystem;
  compilerStats: AggregateStats;
  stage: number;
  endless: boolean;
  enemies: RuntimeEnemy[];
  towers: RuntimeTower[];
  projectiles: RuntimeProjectile[];
  effects: RuntimeEffect[];
  zones: RuntimeZone[];
  /** 圆形地形阻挡体，由关卡或扩展注入；默认空数组。 */
  terrainBlocks?: TerrainBlock[];
  /** 当前集火目标 ID；null 表示按血量最少索敌。 */
  focusEnemyId: number | null;
  /** 当前变体规则（反应 / 护盾 / 主动战技开关）。 */
  rules: VariantRules;
  emit(e: GameEvent): void;
  onKill(e: RuntimeEnemy): void;
  onLeak(e: RuntimeEnemy): void;
  nextId(): number;
}

/** 组装当前帧战斗上下文，统一路径、回调与伤害入口。 */
export function createCombatContext(host: CombatHost): CombatContext {
  const ctx: CombatContext = {
    enemies: host.enemies,
    towers: host.towers,
    projectiles: host.projectiles,
    effects: host.effects,
    zones: host.zones,
    terrainBlocks: host.terrainBlocks ?? [],
    stats: host.compilerStats,
    paths: resolveStagePaths(host.registry, host.stage, host.endless),
    cellPx: host.catalog.maps.meta.grid!.cellPx,
    focusEnemyId: host.focusEnemyId,
    rules: host.rules,
    control: host.catalog.progression['endlessMode预留'].controlResist,
    emit: host.emit.bind(host),
    onKill: (e) => host.onKill(e),
    onLeak: (e) => host.onLeak(e),
    damage: (e, raw, element, allowReactionBonus) => host.combat.damage(e, raw, element, ctx, allowReactionBonus),
    nextId: host.nextId,
  };
  return ctx;
}
