import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { GameCore, type SaveStore } from '../game';
import type { RuntimeEnemy } from '../types';

function store(): SaveStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

function newGame(): GameCore {
  const g = new GameCore(catalog, () => 0.5, store());
  g.setDebugUnlocked(true);
  g.startStage(2);
  g.debugAddPoints(6000);
  return g;
}

/** 把敌人放到指定坐标，用于构造光环覆盖与扇面方向场景。 */
function placeEnemy(e: RuntimeEnemy, x: number, y: number): void {
  e.x = x;
  e.y = y;
}

describe('善利击杀回点（R2.1）', () => {
  it('范围内击杀发放一次回点并飘字，多座善利不叠加', () => {
    const g = newGame();
    const pad = g.getPads()[0];
    const t1 = g.buildTower('collect', pad.x, pad.y)!;
    expect(t1).not.toBeNull();
    g.debugSpawn('hillichurl', 1);
    const e = g.enemies[0];
    placeEnemy(e, pad.x + 40, pad.y);
    const base = e.points;
    const before = g.points;

    g.onKill(e);
    expect(g.points - before).toBe(base + 20);
    expect(g.effects.some((f) => f.kind === 'text' && f.label === '+20')).toBe(true);

    // 第二座善利覆盖同一死亡点，仍只发一次 20
    const pad2 = g.getPads().find((p) => Math.hypot(p.x - e.x, p.y - e.y) <= 90)!;
    g.buildTower('collect', pad2.x, pad2.y);
    const e2 = g.enemies[0];
    placeEnemy(e2, pad.x + 40, pad.y);
    const before2 = g.points;
    g.onKill(e2);
    expect(g.points - before2).toBe(e2.points + 20);
  });

  it('范围外击杀不回点，灵签善用追加的奇术点叠加在基础回点上', () => {
    const g = newGame();
    const pad = g.getPads()[0];
    g.buildTower('collect', pad.x, pad.y);
    g.debugSpawn('hillichurl', 1);
    const e = g.enemies[0];
    placeEnemy(e, pad.x + 200, pad.y);
    const before = g.points;
    g.onKill(e);
    expect(g.points - before).toBe(e.points);

    g.debugGrantSign('ling_25'); // 善利提供的奇术点 +10
    placeEnemy(e, pad.x, pad.y);
    const before2 = g.points;
    g.onKill(e);
    expect(g.points - before2).toBe(e.points + 30);
  });

  it('禁点诡签生效时不发放善利回点', () => {
    const g = newGame();
    const pad = g.getPads()[0];
    g.buildTower('collect', pad.x, pad.y);
    g.debugSpawn('hillichurl', 1);
    const e = g.enemies[0];
    placeEnemy(e, pad.x, pad.y);
    g.disableNextRoundPoints = true;
    const before = g.points;
    g.onKill(e);
    expect(g.points).toBe(before);
  });
});

describe('风住尘香扇面击退（R2.2）', () => {
  /** 在当前敌人附近安置风塔并令其朝向敌人，返回塔与敌人。 */
  function setupWind() {
    const g = newGame();
    g.startRound();
    g.clearPendingSpawns();
    g.debugSpawn('hillichurl', 1);
    const e = g.enemies[0];
    g.step(2.0); // 沿路径推进一段，确保测试时具备可回退的 segT 与 progress
    expect(e.progress).toBeGreaterThan(20);
    const pad = g.getPads().reduce((best, p) =>
      Math.hypot(p.x - e.x, p.y - e.y) < Math.hypot(best.x - e.x, best.y - e.y) ? p : best);
    const t = g.buildTower('wind', pad.x, pad.y)!;
    expect(t).not.toBeNull();
    t.rotation = Math.atan2(e.y - t.y, e.x - t.x);
    t.cooldown = 0;
    return { g, t, e };
  }

  it('开火时扇面内敌人沿路径回退，progress 与 segT 同步', () => {
    const { g, e } = setupWind();
    const beforeProgress = e.progress;
    const beforeSegT = e.segT;
    g.step(1 / 60);
    expect(beforeProgress - e.progress).toBeGreaterThan(14);
    expect(beforeProgress - e.progress).toBeLessThan(19);
    expect(e.segT).toBeLessThan(beforeSegT);
  });

  it('BOSS 击退距离减半，冻结/禁锢与背向敌人不受击退', () => {
    const boss = setupWind();
    boss.e.boss = true;
    const hp0 = boss.e.progress;
    boss.g.step(1 / 60);
    expect(hp0 - boss.e.progress).toBeGreaterThan(6);
    expect(hp0 - boss.e.progress).toBeLessThan(11);

    const frozen = setupWind();
    frozen.e.frozenTimer = 3;
    const hp1 = frozen.e.progress;
    frozen.g.step(1 / 60);
    expect(frozen.e.progress).toBe(hp1);

    const bound = setupWind();
    bound.e.bindTimer = 3;
    const hp2 = bound.e.progress;
    bound.g.step(1 / 60);
    expect(bound.e.progress).toBe(hp2);

    const back = setupWind();
    back.t.rotation += Math.PI;
    const hp3 = back.e.progress;
    back.g.step(1 / 60);
    expect(back.e.progress - hp3).toBeLessThan(2); // 只含正常前进，无击退
  });

  it('风刃橙签叠层增强击退且受上限约束', () => {
    const one = setupWind();
    one.g.debugGrantSign('ling_69'); // windBlade 1 层：18 + 4 = 22
    one.t.cooldown = 0;
    one.t.rotation = Math.atan2(one.e.y - one.t.y, one.e.x - one.t.x);
    const p1 = one.e.progress;
    one.g.step(1 / 60);
    expect(p1 - one.e.progress).toBeGreaterThan(19);
    expect(p1 - one.e.progress).toBeLessThan(23);

    const many = setupWind();
    many.g.debugGrantSign('ling_69');
    many.g.debugGrantSign('ling_69');
    many.g.debugGrantSign('ling_69');
    many.g.debugGrantSign('ling_69'); // 4 层：18 + 16 = 34 → 封顶 36
    many.t.cooldown = 0;
    many.t.rotation = Math.atan2(many.e.y - many.t.y, many.e.x - many.t.x);
    const p2 = many.e.progress;
    many.g.step(1 / 60);
    expect(p2 - many.e.progress).toBeGreaterThan(32);
    expect(p2 - many.e.progress).toBeLessThan(37);
  });
});
