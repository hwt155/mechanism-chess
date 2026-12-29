import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { GameCore, type SaveStore } from '../game';
import { defaultControlState, type RuntimeEnemy } from '../types';
import { pickEnemyAt, selectSecondaryTarget, selectTarget } from './targeting';

function store(): SaveStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

function fakeEnemy(id: number, hp: number, progress: number, x = 0, y = 0): RuntimeEnemy {
  return {
    id, defId: 'hillichurl', name: '丘丘人', hp, maxHp: 10000,
    speed: 40, radius: 11, shield: null, points: 25, signExp: 10, boss: false, bossTier: null, elite: false,
    pathIndex: 0, segT: 0, progress, x, y,
    auras: new Map(), frozenTimer: 0, bindTimer: 0, slowFactor: 1, slowTimer: 0,
    control: defaultControlState(),
    allResDown: 0, allResTimer: 0, anemoResStacks: 0, anemoResTimer: 0, fieldDots: [],
    physResistDown: 0, physResistTimer: 0, dotTimer: 0, dotInterval: 0.5,
    dotDps: 0, dotElement: '', healTimer: 0, healRatio: 0, healInterval: 15, healDuration: 5, healRadius: 120, healAuraTimer: 0, healFloatTimer: 0, healFloatAccum: 0, regenPerSec: 0,
    defAdd: 0, markTimer: 0, markBonus: 0, defDownTimer: 0, defDown: 0,
    coreDamageAdd: 0, shieldMul: 1, talents: [], alive: true, reachedCore: false,
  };
}

describe('统一索敌策略', () => {
  it('默认选择射程内剩余血量最少者，血量相同时取最靠前者', () => {
    const near = [fakeEnemy(1, 5000, 99), fakeEnemy(2, 1000, 10), fakeEnemy(3, 1000, 50)];
    expect(selectTarget(near, null)?.id).toBe(3);
  });

  it('集火目标在候选内时无条件优先，即使其血量更高', () => {
    const near = [fakeEnemy(1, 9000, 1), fakeEnemy(2, 100, 99)];
    expect(selectTarget(near, 1)?.id).toBe(1);
  });

  it('集火目标不在射程内时回退到血量最少者', () => {
    const near = [fakeEnemy(1, 5000, 10), fakeEnemy(2, 1000, 20)];
    expect(selectTarget(near, 999)?.id).toBe(2);
  });

  it('额外目标排除主目标后同样按血量最少选择', () => {
    const near = [fakeEnemy(1, 5000, 99), fakeEnemy(2, 800, 10), fakeEnemy(3, 300, 5)];
    expect(selectSecondaryTarget(near, 3)?.id).toBe(2);
  });

  it('点击命中取半径内最近敌人，重叠不误选', () => {
    const enemies = [fakeEnemy(1, 5000, 0, 100, 100), fakeEnemy(2, 5000, 0, 105, 100)];
    expect(pickEnemyAt(enemies, 103, 100)?.id).toBe(2);
    expect(pickEnemyAt(enemies, 160, 100)).toBeNull();
  });
});

describe('对局集火与战斗帧索敌', () => {
  function setup() {
    const g = new GameCore(catalog, Math.random, store());
    g.startStage(1);
    g.startRound();
    // 清掉本轮自动刷怪，避免萨满治疗光环干扰固定血量断言
    g.clearPendingSpawns();
    g.enemies = [];
    const pad = g.getPads()[0];
    const tower = g.buildTower('thunder', pad.x, pad.y)!;
    g.debugSpawn('hillichurl', 2);
    const [high, low] = g.enemies;
    // 冻结移动以固定坐标，便于精确断言射程内索敌
    for (const e of g.enemies) {
      e.frozenTimer = 10;
      e.x = pad.x + 40;
      e.y = pad.y + 20;
      e.maxHp = 1000;
    }
    high.id = 9001;
    high.hp = 800;
    high.progress = 100;
    low.id = 9002;
    low.hp = 100;
    low.progress = 10;
    return { g, tower, pad, high, low };
  }

  it('正常攻击优先射程内血量最少的敌人', () => {
    const { g, high, low } = setup();
    g.combat.enemyHash.rebuild(g.enemies);
    g.step(1 / 60);
    expect(low.hp).toBeLessThan(100);
    expect(high.hp).toBe(800);
    expect(g.focusEnemyId).toBeNull();
  });

  it('点击敌人后射程内所有机关优先攻击该目标，点空地或再次点击取消', () => {
    const { g, pad, high, low } = setup();
    const secondPad = g.getPads()[1];
    g.buildTower('thunder', secondPad.x, secondPad.y);
    high.x = (pad.x + secondPad.x) / 2;
    high.y = (pad.y + secondPad.y) / 2;
    low.x = high.x;
    low.y = high.y;
    g.combat.enemyHash.rebuild(g.enemies);

    expect(g.toggleFocusAt(high.x, high.y)).toBe(true);
    expect(g.focusEnemyId).toBe(high.id);
    g.step(1 / 60);
    expect(high.hp).toBeLessThan(800);
    expect(low.hp).toBe(100);

    expect(g.toggleFocusAt(high.x, high.y)).toBe(true);
    expect(g.focusEnemyId).toBeNull();
    expect(g.toggleFocusAt(pad.x + 500, pad.y + 500)).toBe(false);
    expect(g.focusEnemyId).toBeNull();
  });

  it('集火目标死亡或离场后自动清除锁定', () => {
    const { g, high } = setup();
    g.setFocusEnemy(high.id);
    expect(g.focusEnemyId).toBe(high.id);
    g.killEnemy(high);
    expect(g.focusEnemyId).toBeNull();
  });
});
