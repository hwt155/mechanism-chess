import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { signToModifiers } from './signEffects';

/** compiler.ts 消费的 stat 类字段。 */
const STAT_CONSUMED = new Set([
  'atkLevel', 'masteryLevel', 'attackSpeedMul', 'rangeAdd', 'atkMul',
  'collectBonus', 'collectSlowAdd', 'amplifyBonus', 'skillCooldownMul', 'skillRadiusAdd',
  'killPointsMul', 'roundEndPoints', 'startPointsAdd', 'coreHpAdd', 'coreRestore', 'coreDamageReduce',
  'signCountAdd', 'freeRerollsAdd', 'rerollCostMul', 'qualityBonus',
  'guiAll', 'guiCostHalf', 'enemyHpMul', 'enemyDefAdd', 'leakDamageAdd',
]);

/** combat.ts 消费的 behavior 名称（behaviors.has / behaviorStacks）。 */
const BEHAVIOR_CONSUMED = new Set([
  'windCharge', 'thunderCharge', 'windBlade', 'waterBurst', 'fireRain', 'godThunder',
  'chaosOrb', 'pullWind', 'extraTarget', 'frostBolt', 'iceMist', 'homingBubble',
  'thunderRain', 'hydroRing', 'pyroRing', 'cryoRing', 'anemoRing', 'electroRing',
  'markTarget', 'reexplode', 'repairMine', 'fireVsGeo', 'frostBurst', 'chillSlow',
  'allResDown', 'anemoResDown', 'arrowBlast', 'liquidFire', 'innerTide', 'thunderBind',
]);

/** combat.ts / compiler.ts / signFlow.ts 消费的触发或自定义 stat。 */
const TRIGGER_CONSUMED = new Set([
  'bindOnHit', 'resistDown', 'defDown', 'bindDurationAdd', 'bindDamageBonus',
  'repairBind', 'repelSlow', 'replaceSign', 'disableNextRoundPoints',
  'dynamicCondition', 'freeSignEvery3Rerolls', 'freePremiumAfter5Yong',
  'destroyRandomTower', 'noEffect', 'describedEffect',
]);

describe('102 枚灵签 Modifier 全覆盖', () => {
  it('每枚灵签生成的 Modifier 都有实际消费端，无空转签', () => {
    const towerIds = new Set(catalog.towers.towers.map((t) => t.id));
    const reactionIds = new Set(catalog.reactions.reactions.map((r) => r.id));
    const issues: string[] = [];

    for (const sign of catalog.signs.signs) {
      for (const m of signToModifiers(sign)) {
        const stat = m.stat ?? '';
        const target = m.target ?? '';
        if (target && m.kind !== 'reaction' && m.kind !== 'trigger' && !towerIds.has(target)) {
          issues.push(`${sign.id} 指向未知机关 ${target}`);
        }
        if (m.kind === 'reaction' && !reactionIds.has(target)) {
          issues.push(`${sign.id} 指向未知反应 ${target}`);
        } else if (m.kind === 'stat' && !STAT_CONSUMED.has(stat)) {
          issues.push(`${sign.id} stat 未消费: ${stat}`);
        } else if (m.kind === 'behavior') {
          const name = String(m.data?.behavior ?? stat.slice(9));
          if (!BEHAVIOR_CONSUMED.has(name)) issues.push(`${sign.id} behavior 未消费: ${name}`);
        } else if (m.kind === 'trigger' || m.kind === 'custom') {
          if (!TRIGGER_CONSUMED.has(stat)) issues.push(`${sign.id} trigger 未消费: ${stat}`);
        }
      }
    }
    expect(issues).toEqual([]);
  });
});
