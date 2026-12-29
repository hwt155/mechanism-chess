import { describe, expect, it } from 'vitest';
import { Graphics } from 'pixi.js';
import { defaultControlState, type RuntimeEnemy } from '../core/types';
import { drawEnemyBody } from './enemyShapes';

interface PathCommand { action: string; data: unknown[] }

function graphicsOf(
  defId: string, shield: RuntimeEnemy['shield'] = null, frame = 0, flipX = false,
): Graphics {
  const e: RuntimeEnemy = {
    id: 1, defId, name: defId, hp: 100, maxHp: 100,
    speed: 40, radius: 14, shield, points: 25, signExp: 10, boss: false, bossTier: null, elite: false,
    pathIndex: 0, segT: 0, progress: 0, x: 200, y: 150,
    auras: new Map(), frozenTimer: 0, bindTimer: 0, slowFactor: 1, slowTimer: 0,
    control: defaultControlState(),
    allResDown: 0, allResTimer: 0, anemoResStacks: 0, anemoResTimer: 0, fieldDots: [],
    physResistDown: 0, physResistTimer: 0, dotTimer: 0, dotInterval: 0.5,
    dotDps: 0, dotElement: '', healTimer: 0, healRatio: 0, healInterval: 15, healDuration: 5, healRadius: 120, healAuraTimer: 0, healFloatTimer: 0, healFloatAccum: 0, regenPerSec: 0,
    defAdd: 0, markTimer: 0, markBonus: 0, defDownTimer: 0, defDown: 0,
    coreDamageAdd: 0, shieldMul: 1, talents: [], alive: true, reachedCore: false,
  };
  const g = new Graphics();
  drawEnemyBody(g, e, frame, flipX);
  return g;
}

function commands(
  defId: string, shield: RuntimeEnemy['shield'] = null, frame = 0, flipX = false,
): PathCommand[] {
  const out: PathCommand[] = [];
  for (const ins of graphicsOf(defId, shield, frame, flipX).context.instructions) {
    if (ins.action !== 'stroke' && ins.action !== 'fill') continue;
    const path = (ins.data as { path?: { instructions: PathCommand[] } }).path;
    if (path) out.push(...path.instructions);
  }
  return out;
}

/** 收集每笔填充/描边的配色，用于验证护盾元素着色。 */
function styles(defId: string, shield: RuntimeEnemy['shield'] = null): string[] {
  return graphicsOf(defId, shield).context.instructions
    .filter((ins) => ins.action === 'fill' || ins.action === 'stroke')
    .map((ins) => {
      const style = (ins.data as { style?: { color?: unknown; alpha?: unknown } }).style;
      return `${ins.action}:${String(style?.color)}:${String(style?.alpha)}`;
    });
}

const PROTOTYPES = [
  'hillichurl', 'archer', 'shaman', 'brute', 'abyssMage',
  'ruinGuard', 'ruinHunter', 'bossCryo', 'bossGeo', 'bossElectro',
];

describe('敌人 Q 版矢量外形', () => {
  it('10 种原型各有独立且非空的绘制指令序列', () => {
    const seen = new Set<string>();
    for (const id of PROTOTYPES) {
      const cmds = commands(id);
      expect(cmds.length, id).toBeGreaterThan(8);
      const sig = JSON.stringify(cmds);
      expect(seen.has(sig), `${id} 与其他原型外形重复`).toBe(false);
      seen.add(sig);
    }
    expect(seen.size).toBe(10);
  });

  it('三位丘丘王按冰角、岩盔金拳、断角雷兜差异化', () => {
    const cryo = JSON.stringify(commands('bossCryo'));
    const geo = JSON.stringify(commands('bossGeo'));
    const electro = JSON.stringify(commands('bossElectro'));
    expect(new Set([cryo, geo, electro]).size).toBe(3);
  });

  it('弓手长弓弧线前显式 moveTo，避免原点连线', () => {
    const cmds = commands('archer');
    const arcs = cmds.filter((c) => c.action === 'arc');
    expect(arcs.length).toBeGreaterThanOrEqual(1);
    for (const arc of arcs) {
      const idx = cmds.indexOf(arc);
      expect(cmds[idx - 1]?.action).toBe('moveTo');
    }
  });

  it('元素护盾会改变暴徒与深渊法师的铠甲/光效配色', () => {
    expect(styles('brute')).not.toEqual(
      styles('brute', { element: 'cryo', hp: 100, maxHp: 100 }),
    );
    expect(styles('abyssMage')).not.toEqual(
      styles('abyssMage', { element: 'pyro', hp: 100, maxHp: 100 }),
    );
  });

  it('地面原型在站立/走路 A/B/跑步 A/B 下均有不同矢量指令，飞行原型三姿态悬浮', () => {
    for (const id of PROTOTYPES) {
      const frames = id === 'ruinHunter' ? [0, 1, 2] : [0, 1, 2, 3, 4];
      const sigs = frames.map((f) => JSON.stringify(commands(id, null, f)));
      expect(new Set(sigs).size, id).toBe(frames.length);
    }
    expect(JSON.stringify(commands('archer', null, 3)))
      .not.toEqual(JSON.stringify(commands('archer', null, 3, true)));
  });
});
