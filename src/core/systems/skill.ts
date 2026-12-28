import { SKILL_COOLDOWN, SKILL_RADIUS, SKILLS } from '../constants';
import type { CombatHost } from './context';
import { createCombatContext } from './context';

/** 玩家主动元素战技所需状态；由 GameCore 实现。 */
export interface SkillHost extends CombatHost {
  activeSkill: string | null;
  skillCooldowns: Record<string, number>;
}

/** 选中或取消选中主动元素战技；纯伤害变体下不可选中。 */
export function selectSkill(host: SkillHost, element: string | null): void {
  if (!host.rules.enableElementSkills) {
    host.activeSkill = null;
    return;
  }
  host.activeSkill = element && SKILLS.includes(element) ? element : null;
}

/** 主动元素战技的实际生效半径，预览与特效必须调用此方法保持一致。 */
export function skillRadius(host: SkillHost): number {
  return SKILL_RADIUS + host.compilerStats.global.skillRadiusAdd;
}

/** 在指定坐标施放已选元素战技，为范围内敌人附着元素并触发反应。 */
export function castSkill(host: SkillHost, x: number, y: number): boolean {
  if (!host.rules.enableElementSkills || !host.activeSkill) return false;
  const cd = host.skillCooldowns[host.activeSkill] ?? 0;
  if (cd > 0) return false;
  const s = host.compilerStats.global;
  host.skillCooldowns[host.activeSkill] = SKILL_COOLDOWN * s.skillCooldownMul;
  // 准备阶段/调试刷怪时空间哈希可能尚未在战斗帧重建，施放前同步一次
  host.combat.enemyHash.rebuild(host.enemies);
  const hit = host.combat.castSkill(host.activeSkill, x, y, skillRadius(host), createCombatContext(host));
  host.activeSkill = null;
  return hit >= 0;
}

/** 递减所有元素战技冷却时间。 */
export function tickCooldowns(host: SkillHost, dt: number): void {
  for (const k of Object.keys(host.skillCooldowns)) {
    host.skillCooldowns[k] = Math.max(0, host.skillCooldowns[k] - dt);
  }
}
