import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { GameCore, type SaveStore } from '../game';
import type { RuntimeEnemy, RuntimeTower } from '../types';

function store(): SaveStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

/** 构造带单座指定机关与单个敌人的最小战斗场景。 */
function setup(defId: string) {
  const g = new GameCore(catalog, () => 0.5, store());
  g.setDebugUnlocked(true);
  g.startStage(1);
  g.debugAddPoints(9000);
  g.startRound();
  g.clearPendingSpawns();
  g.debugSpawn('hillichurl', 1);
  g.step(2.0);
  const e = g.enemies[0] as RuntimeEnemy;
  e.hp = e.maxHp = 1e9;
  const pad = g.getPads().reduce((best, p) =>
    Math.hypot(p.x - e.x, p.y - e.y) < Math.hypot(best.x - e.x, best.y - e.y) ? p : best);
  const t = g.buildTower(defId, pad.x, pad.y) as RuntimeTower;
  expect(t).not.toBeNull();
  t.cooldown = 0;
  return { g, pad, t, e };
}

describe('机关转向与专属战斗表现', () => {
  it('风与驱斥机关支持左右 90° 旋转，其他机关不可旋转', () => {
    for (const defId of ['wind', 'repel']) {
      const { g, t } = setup(defId);
      expect(t.rotation).toBe(0);
      expect(g.rotateTower(t.id, 1)).toBe(true);
      expect(t.rotation).toBeCloseTo(Math.PI / 2);
      expect(g.rotateTower(t.id, 1)).toBe(true);
      expect(t.rotation).toBeCloseTo(Math.PI);
      expect(g.rotateTower(t.id, -1)).toBe(true);
      expect(t.rotation).toBeCloseTo(Math.PI / 2);
      expect(g.rotateTower(t.id, -1)).toBe(true);
      expect(t.rotation).toBeCloseTo(0);
      expect(g.rotateTower(t.id, -1)).toBe(true);
      expect(t.rotation).toBeCloseTo(3 * Math.PI / 2);
    }
    const bow = setup('bow');
    expect(bow.g.rotateTower(bow.t.id, 1)).toBe(false);
    expect(bow.t.rotation).toBe(0);
    expect(bow.g.rotateTower(99999, 1)).toBe(false);
  });

  it('风机关击退与驱斥光幕沿旋转后的朝向生效', () => {
    const wind = setup('wind');
    const angle = Math.atan2(wind.e.y - wind.t.y, wind.e.x - wind.t.x);
    wind.t.rotation = angle + Math.PI; // 背对敌人，不应击退
    const before = wind.e.progress;
    wind.g.effects.length = 0;
    for (let i = 0; i < 10; i++) wind.g.step(1 / 60);
    expect(wind.e.progress).toBeGreaterThan(before); // 背对敌人不产生击退，仅正常前进
    expect(wind.g.effects.some((f) => f.kind === 'gust')).toBe(false); // 敌人未进入扇面，不开火
    expect(wind.t.cooldown).toBe(0);
    wind.t.rotation = angle; // 转向敌人后应击退
    wind.t.cooldown = 0;
    const beforeFacing = wind.e.progress;
    for (let i = 0; i < 4; i++) wind.g.step(1 / 60);
    expect(wind.e.progress).toBeLessThan(beforeFacing);

    const repel = setup('repel');
    repel.t.rotation = Math.atan2(repel.e.y - repel.t.y, repel.e.x - repel.t.x);
    repel.g.effects.length = 0;
    for (let i = 0; i < 10; i++) repel.g.step(1 / 60);
    expect(repel.g.effects.some((f) => f.kind === 'barrier' && f.label === String(repel.t.rotation))).toBe(true);
  });

  it('扇形机关仅在敌人进入扇面后开火，集火目标也不能绕过扇面判定', () => {
    const { g, t, e } = setup('wind');
    const outside = Math.atan2(e.y - t.y, e.x - t.x) + 0.9;
    e.x = t.x + Math.cos(outside) * 80; // 圆形射程内，但位于朝向扇面外
    e.y = t.y + Math.sin(outside) * 80;
    t.rotation = outside;
    g.focusEnemyId = e.id;
    g.projectiles.length = 0;
    g.effects.length = 0;
    for (let i = 0; i < 10; i++) g.step(1 / 60);
    expect(g.projectiles.some((p) => p.towerId === t.id)).toBe(false);
    expect(g.effects.some((f) => f.kind === 'gust')).toBe(false);
    expect(t.cooldown).toBe(0);

    t.rotation = Math.atan2(e.y - t.y, e.x - t.x) - 0.2; // 偏转仍在 ±0.45 扇面内
    for (let i = 0; i < 4; i++) g.step(1 / 60);
    expect(g.projectiles.some((p) => p.towerId === t.id)).toBe(true);
  });

  it('各机关命中特效与元素一一对应，且无靶心圆环/索敌连线', () => {
    const cases: Array<[string, string, string]> = [
      ['fire', 'pyro', 'flame'],
      ['thunder', 'electro', 'arc'],
      ['ice', 'cryo', 'frost'],
      ['water', 'hydro', 'ripple'],
      ['wind', 'anemo', 'gust'],
      ['bow', 'physical', 'spark'],
    ];
    for (const [id, element, kind] of cases) {
      const { g, t, e } = setup(id);
      t.rotation = Math.atan2(e.y - t.y, e.x - t.x);
      g.effects.length = 0;
      let seen = false;
      for (let i = 0; i < 90 && !seen; i++) {
        g.step(1 / 60);
        seen = g.effects.some((f) => f.kind === kind && f.element === element);
      }
      expect(seen, `${id} 应产生 ${kind} 特效`).toBe(true);
      expect(g.effects.some((f) => f.kind === 'hit' || f.kind === 'burst' || f.kind === 'beam')).toBe(false);
    }
  });

  it('绊缚/诡雷/善利/玄名分别产出绳索、炸弹、金币回吸与场地增益特效', () => {
    const bind = setup('bind');
    bind.g.effects.length = 0;
    for (let i = 0; i < 10; i++) bind.g.step(1 / 60);
    expect(bind.g.effects.some((f) => f.kind === 'rope' && f.x2 === bind.pad.x)).toBe(true);

    const mine = setup('mine');
    mine.g.effects.length = 0;
    for (let i = 0; i < 10; i++) mine.g.step(1 / 60);
    expect(mine.g.effects.some((f) => f.kind === 'bomb')).toBe(true);

    const collect = setup('collect');
    collect.g.effects.length = 0;
    for (let i = 0; i < 40; i++) collect.g.step(1 / 60);
    expect(collect.g.effects.some((f) => f.kind === 'collect')).toBe(true);

    const amplify = setup('amplify');
    const other = amplify.g.getPads().find((p) =>
      Math.hypot(p.x - amplify.pad.x, p.y - amplify.pad.y) <= 100 && p !== amplify.pad);
    if (other) amplify.g.buildTower('fire', other.x, other.y);
    amplify.g.effects.length = 0;
    for (let i = 0; i < 60; i++) amplify.g.step(1 / 60);
    expect(amplify.g.effects.some((f) => f.kind === 'fieldBuff' || f.kind === 'link')).toBe(true);
  });

  it('长 CD 机关生效后进入静默并记录倒计时，冷却结束解除静默', () => {
    const repel = setup('repel');
    repel.t.rotation = Math.atan2(repel.e.y - repel.t.y, repel.e.x - repel.t.x);
    for (let i = 0; i < 10; i++) repel.g.step(1 / 60);
    expect(repel.t.cooldownMax).toBeCloseTo(6);
    expect(repel.t.cooldown).toBeGreaterThan(0);
    expect(repel.t.cooldown).toBeLessThanOrEqual(repel.t.cooldownMax);
    const before = repel.t.cooldown;
    repel.g.step(0.5);
    expect(repel.t.cooldown).toBeCloseTo(before - 0.5, 5);
    repel.t.cooldown = 0.05; // 快进到静默结束前
    repel.g.enemies.length = 0; // 移走敌人，避免冷却结束后立即再次触发
    repel.g.step(0.1);
    expect(repel.t.cooldown).toBe(0);
    expect(repel.t.cooldownMax).toBe(0);
  });

  it('无修复灵签时绊缚与诡雷一次性自毁，不进入静默冷却', () => {
    for (const id of ['bind', 'mine']) {
      const scene = setup(id);
      for (let i = 0; i < 10; i++) scene.g.step(1 / 60);
      expect(scene.g.towers.some((t) => t.defId === id)).toBe(false);
    }
  });

  it('恒常机关与无限轰转让绊缚/诡雷生效后进入 15s 自我修复并可再次触发', () => {
    for (const [defId, signId] of [['bind', 'ling_57'], ['mine', 'ling_54']] as const) {
      const scene = setup(defId);
      scene.g.debugGrantSign(signId);
      for (let i = 0; i < 10; i++) scene.g.step(1 / 60);
      expect(scene.g.towers.some((t) => t.defId === defId)).toBe(true);
      expect(scene.t.cooldownMax).toBeCloseTo(15);
      expect(scene.t.cooldown).toBeGreaterThan(0);
      // 冷却结束后恢复可用，敌人仍在射程内则再次触发
      scene.t.cooldown = 0.05;
      scene.t.cooldownMax = 0;
      scene.g.step(0.1);
      expect(scene.g.towers.some((t) => t.defId === defId)).toBe(true);
      expect(scene.t.cooldownMax).toBeCloseTo(15);
    }
  });
});
