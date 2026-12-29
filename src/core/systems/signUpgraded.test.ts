import { describe, expect, it } from 'vitest';
import { catalog } from '../../data/catalog';
import { GameCore, type SaveStore } from '../game';
import { DEFAULT_VARIANT_RULES, FULL_RULES, type VariantRules } from '../variant';
import type { RuntimeEnemy, RuntimeTower } from '../types';
import { createCombatContext } from './context';

function store(): SaveStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

/** 在指定安置点建塔并放置 count 个固定敌人，返回塔与敌人列表。 */
function setup(
  defId: string, signIds: string[], count = 2,
  opts: { frozen?: boolean; offset?: number; rules?: VariantRules } = {},
) {
  const g = new GameCore(catalog, () => 0.5, store(), opts.rules ?? DEFAULT_VARIANT_RULES);
  g.setDebugUnlocked(true);
  g.startStage(1);
  g.debugAddPoints(30000);
  g.startRound();
  g.clearPendingSpawns();
  g.debugSpawn('hillichurl', count);
  const pad = g.getPads()[0];
  const es = g.enemies as RuntimeEnemy[];
  const offset = opts.offset ?? 42;
  for (const [i, e] of es.entries()) {
    e.hp = e.maxHp = 1e9;
    e.x = pad.x + offset + i * 22;
    e.y = pad.y;
    if (opts.frozen === false) {
      // 不冻结但速度置零，测试未冻结目标时仍保持固定坐标
      e.frozenTimer = 0;
      e.speed = 0;
    } else {
      e.frozenTimer = 999;
    }
  }
  const built = g.buildTower(defId, pad.x, pad.y)!;
  for (const s of signIds) g.debugGrantSign(s);
  built.cooldown = 0;
  if (defId === 'wind') built.rotation = 0;
  return { g, t: built as RuntimeTower, es };
}

describe('官方强化态灵签：攻击行为与专属特效', () => {
  it('飞火乱星：热焰弹自天而降（meteorFire）、无视地形阻挡、伤害约翻倍', () => {
    const plain = setup('fire', [], 1);
    const plainHp = plain.es[0].hp;
    plain.g.step(1 / 60);
    const base = plainHp - plain.es[0].hp;

    const upgraded = setup('fire', ['ling_65'], 1);
    const ctx = {
      ...createCombatContext(upgraded.g),
      terrainBlocks: [{ x: upgraded.es[0].x, y: upgraded.es[0].y, r: 30 }],
    };
    const hp = upgraded.es[0].hp;
    upgraded.g.combat.step(1 / 60, ctx);
    expect(upgraded.g.effects.some((f) => f.kind === 'meteorFire')).toBe(true);
    expect(hp - upgraded.es[0].hp).toBeGreaterThan(base * 1.5);
  });

  it('瞳瞳如火：命中点铺开 5s 液态火区域场，区域内多敌均吃跳伤', () => {
    const { g, es } = setup('fire', ['ling_66'], 2);
    for (let i = 0; i < 40 && g.zones.length === 0; i++) g.step(1 / 60);
    const zone = g.zones.find((z) => z.kind === 'liquidFire');
    expect(zone).toBeTruthy();
    expect(zone!.tick).toBe(1);
    expect(zone!.timer).toBeCloseTo(5, 1);
    const before = es.map((e) => e.hp);
    for (let i = 0; i < 60; i++) g.step(1 / 60);
    expect(before[0] - es[0].hp).toBeGreaterThan(0);
    expect(before[1] - es[1].hp).toBeGreaterThan(0);
  });

  it('寒雾隐楼：每 10s 释放 5s 冰雾区域场，且不受敌人暂时离开影响', () => {
    const { g, t, es } = setup('ice', ['ling_68'], 1, { offset: 300 });
    g.step(1 / 60);
    expect(g.zones.some((z) => z.kind === 'iceMist')).toBe(true);
    expect(g.effects.some((f) => f.kind === 'frostMist')).toBe(true);
    expect(t.pulseTimer).toBeGreaterThan(9);
    // 移入冰雾区域后，每秒对区域内敌人结算冰伤
    es[0].x = t.x + 20;
    es[0].y = t.y;
    const before = es[0].hp;
    for (let i = 0; i < 60; i++) g.step(1 / 60);
    expect(before - es[0].hp).toBeGreaterThan(0);
  });

  it('初听珠雹：霜灭矢双矢齐发，冻结增伤按 125% 结算且不二次平方', () => {
    const frozen = setup('ice', ['ling_67'], 2);
    for (let i = 0; i < 40 && frozen.es[0].hp >= 1e9; i++) frozen.g.step(1 / 60);
    expect(frozen.g.effects.filter((f) => f.kind === 'frostBolt').length).toBeGreaterThanOrEqual(2);
    const frozenDmg = frozen.es.reduce((sum, e) => sum + (1e9 - e.hp), 0);

    const thawed = setup('ice', ['ling_67'], 2, { frozen: false });
    for (let i = 0; i < 40 && thawed.es[0].hp >= 1e9; i++) thawed.g.step(1 / 60);
    const thawedDmg = thawed.es.reduce((sum, e) => sum + (1e9 - e.hp), 0);
    expect(frozenDmg / thawedDmg).toBeCloseTo(2.25, 2);
  });

  it('潜潮漩洑：敌人位置水爆喷发（waterBurst），范围内多敌均受伤', () => {
    const { g, es } = setup('water', ['ling_63'], 2);
    g.step(1 / 60);
    expect(g.effects.some((f) => f.kind === 'waterBurst')).toBe(true);
    expect(1e9 - es[0].hp).toBeGreaterThan(0);
    expect(1e9 - es[1].hp).toBeGreaterThan(0);
  });

  it('水似侬愁：生成跟随敌人的内在浪潮区域场，每 2s 内爆并影响范围内敌人', () => {
    const { g, es } = setup('water', ['ling_64'], 2);
    g.step(1 / 60);
    const zone = g.zones.find((z) => z.kind === 'innerTide');
    expect(zone).toBeTruthy();
    expect(zone!.followEnemyId).toBe(es[0].id);
    expect(zone!.tick).toBe(2);
    expect(zone!.timer).toBeCloseTo(12, 1);
    es[0].x += 60; // 跟随目标移动
    const before = es.map((e) => e.hp);
    let sawBurst = false;
    for (let i = 0; i < 60 * 2; i++) {
      g.step(1 / 60);
      if (g.effects.some((f) => f.kind === 'innerTideBurst')) sawBurst = true;
    }
    expect(sawBurst).toBe(true);
    expect(g.zones.find((z) => z.kind === 'innerTide')?.x).toBeCloseTo(es[0].x, 0);
    expect(before[0] - es[0].hp).toBeGreaterThan(0);
  });

  it('天旋雷动：神霄雷（divineThunder），仅攻击单目标时额外增伤', () => {
    const single = setup('thunder', ['ling_72'], 1);
    single.g.step(1 / 60);
    expect(single.g.effects.some((f) => f.kind === 'divineThunder')).toBe(true);
    const singleDmg = 1e9 - single.es[0].hp;

    const multi = setup('thunder', ['ling_72'], 2);
    multi.g.step(1 / 60);
    expect(1e9 - multi.es[0].hp).toBeLessThan(singleDmg * 0.6);
  });

  it('云雷布泽：间歇降雷（divineThunder），命中叠精通并到期清零', () => {
    const { g, t, es } = setup('thunder', ['ling_71'], 2, { offset: 300 });
    g.step(1 / 60);
    expect(g.effects.some((f) => f.kind === 'divineThunder')).toBe(true);
    expect(t.thunderMasteryStacks).toBe(0); // 敌人在射程外，不叠精通
    es[0].x = t.x + 20;
    es[0].y = t.y;
    es[1].x = t.x + 30;
    es[1].y = t.y;
    t.pulseTimer = 0;
    for (let i = 0; i < 5 && t.thunderMasteryStacks === 0; i++) g.step(1 / 60);
    expect(t.thunderMasteryStacks).toBeGreaterThanOrEqual(1);
    expect(t.thunderMasteryTimer).toBeGreaterThan(0);
    es[0].x += 300;
    es[1].x += 300;
    for (let i = 0; i < 60 * 11; i++) g.step(1 / 60);
    expect(t.thunderMasteryStacks).toBe(0);
  });

  it('滚雷机关：追踪混沌能量团随年龄成长并在命中时造成范围伤害', () => {
    // 放在射程远端，保证能量团有足够飞行时间验证成长曲线
    const { g, es } = setup('bow', ['ling_74'], 2, { offset: 200 });
    g.step(1 / 60);
    const p = g.projectiles.find((x) => x.kind === 'orb');
    expect(p).toBeTruthy();
    expect(p!.targetId).toBe(es[0].id);
    expect(p!.speed).toBeCloseTo(260, 3); // 首帧初速与成长起点一致，无突降
    const speed0 = p!.speed;
    const damage0 = p!.damage;
    for (let i = 0; i < 32; i++) g.step(1 / 60);
    const stillFlying = g.projectiles.find((x) => x.kind === 'orb');
    expect(stillFlying).toBeTruthy();
    expect(stillFlying!.age).toBeGreaterThan(0.5);
    expect(stillFlying!.speed).toBeGreaterThan(speed0);
    expect(stillFlying!.damage).toBeGreaterThan(damage0);
    for (let i = 0; i < 60 && es[1].hp >= 1e9; i++) g.step(1 / 60);
    expect(1e9 - es[0].hp).toBeGreaterThan(0);
    expect(1e9 - es[1].hp).toBeGreaterThan(0);
  });

  it('细裁春风：大风刃（windBlade），扇面内多敌均受风元素伤害', () => {
    const { g, es } = setup('wind', ['ling_69'], 2);
    g.step(1 / 60);
    expect(g.effects.some((f) => f.kind === 'windBlade')).toBe(true);
    expect(1e9 - es[0].hp).toBeGreaterThan(0);
    expect(1e9 - es[1].hp).toBeGreaterThan(0);
  });

  it('诡雷：爆炸按机关中心 AOE，范围内每个受击敌人均出现伤害浮字', () => {
    const { g, es } = setup('mine', [], 2, { offset: 28 });
    g.step(1 / 60);
    // 同敌短时跳伤合并为单个浮字，在 0.22s 窗口到期后弹出
    for (let i = 0; i < 15; i++) g.step(1 / 60);
    const texts = g.effects.filter((f) => f.kind === 'text' && f.label?.startsWith('-'));
    expect(texts.length).toBeGreaterThanOrEqual(2);
    expect(1e9 - es[0].hp).toBeGreaterThan(0);
    expect(1e9 - es[1].hp).toBeGreaterThan(0);
  });

  it('驱斥：保持官方无伤害，仅击退与减速范围内敌人', () => {
    const { g, es } = setup('repel', [], 2, { offset: 32, frozen: false });
    for (let i = 0; i < 20 && !g.effects.some((f) => f.kind === 'barrier'); i++) g.step(1 / 60);
    expect(g.effects.some((f) => f.kind === 'barrier')).toBe(true);
    expect(es[0].hp).toBe(1e9);
    expect(es[1].hp).toBe(1e9);
    expect(es[0].slowTimer).toBeGreaterThan(0);
  });
});

/** 单敌首次命中的实际扣血，用于精确核对签文倍率（纯伤害变体下无反应/护盾干扰）。 */
function firstHitDamage(
  defId: string, signIds: string[],
  opts: { frozen?: boolean; offset?: number; rules?: VariantRules } = {},
): number {
  const { g, es } = setup(defId, signIds, 1, opts);
  const before = es[0].hp;
  for (let i = 0; i < 60 && es[0].hp >= before; i++) g.step(1 / 60);
  return before - es[0].hp;
}

describe('橙签签文倍率唯一结算、区域场与地形回归', () => {
  it('潜潮漩洑 / 飞火乱星 / 初听珠雹 / 天旋雷动严格按签文单次乘算', () => {
    expect(firstHitDamage('water', ['ling_63']) / firstHitDamage('water', [])).toBeCloseTo(2.25, 3);
    expect(firstHitDamage('fire', ['ling_65']) / firstHitDamage('fire', [])).toBeCloseTo(2.0, 3);
    expect(firstHitDamage('ice', ['ling_67']) / firstHitDamage('ice', [])).toBeCloseTo(2.25, 3);
    expect(firstHitDamage('ice', ['ling_67'], { frozen: false })
      / firstHitDamage('ice', [], { frozen: false })).toBeCloseTo(1.0, 3);
    expect(firstHitDamage('thunder', ['ling_72']) / firstHitDamage('thunder', [])).toBeCloseTo(5.0, 3);

    const multiPlain = setup('thunder', [], 2);
    multiPlain.g.step(1 / 60);
    const multiUp = setup('thunder', ['ling_72'], 2);
    multiUp.g.step(1 / 60);
    expect((1e9 - multiUp.es[0].hp) / (1e9 - multiPlain.es[0].hp)).toBeCloseTo(2.0, 3);
  });

  it('集中机关每 5s 标记射程内 1 敌 15s，受伤 +75% 且可叠', () => {
    const plainDamage = firstHitDamage('bow', []);
    const marked = setup('bow', ['ling_73'], 1);
    marked.g.step(1 / 60);
    expect(marked.es[0].markTimer).toBeGreaterThan(14.9);
    expect(marked.es[0].markBonus).toBeCloseTo(0.75, 3);
    expect(marked.t.pulseTimer).toBeGreaterThan(4.9);
    const before = marked.es[0].hp;
    for (let i = 0; i < 60 && marked.es[0].hp >= before; i++) marked.g.step(1 / 60);
    expect((before - marked.es[0].hp) / plainDamage).toBeCloseTo(1.75, 2);

    const stacked = setup('bow', ['ling_73', 'ling_73'], 1);
    stacked.g.step(1 / 60);
    expect(stacked.es[0].markBonus).toBeCloseTo(1.5, 3);
    const before2 = stacked.es[0].hp;
    for (let i = 0; i < 60 && stacked.es[0].hp >= before2; i++) stacked.g.step(1 / 60);
    expect((before2 - stacked.es[0].hp) / plainDamage).toBeCloseTo(2.5, 2);
  });

  it('完整玩法下区域场跳伤参与元素反应并受护盾克制结算', () => {
    const { g, es } = setup('fire', ['ling_66'], 1, { rules: FULL_RULES });
    for (let i = 0; i < 60 && g.zones.length === 0; i++) g.step(1 / 60);
    const zone = g.zones.find((z) => z.kind === 'liquidFire');
    expect(zone).toBeTruthy();
    expect(zone!.ownerTowerId).toBe(g.towers[0].id);
    // 重新附着水元素，验证液态火区域场跳伤自身触发蒸发
    es[0].auras.set('hydro', 10);
    g.effects.length = 0;
    for (let i = 0; i < 60 && !g.effects.some((f) => f.kind === 'reaction'); i++) g.step(1 / 60);
    expect(g.effects.some((f) => f.kind === 'reaction')).toBe(true);

    const shielded = setup('fire', ['ling_66'], 1, { rules: FULL_RULES });
    for (let i = 0; i < 60 && shielded.g.zones.length === 0; i++) shielded.g.step(1 / 60);
    shielded.es[0].shield = { element: 'hydro', hp: 1e8, maxHp: 1e8 };
    const shieldBefore = shielded.es[0].shield.hp;
    const hpBefore = shielded.es[0].hp;
    for (let i = 0; i < 60; i++) shielded.g.step(1 / 60);
    expect(shielded.es[0].shield!.hp).toBeLessThan(shieldBefore);
    expect(shielded.es[0].hp).toBe(hpBefore);
  });

  it('同机关同类型区域场重叠刷新而非叠加，且总量受软上限保护', () => {
    const { g, t } = setup('ice', ['ling_68'], 1, { offset: 300 });
    g.step(1 / 60);
    const first = g.zones.find((z) => z.kind === 'iceMist')!;
    expect(first.ownerTowerId).toBe(t.id);
    t.pulseTimer = 0;
    g.step(1 / 60);
    expect(g.zones.filter((z) => z.kind === 'iceMist').length).toBe(1);
    // 模拟多机关铺场至软上限，再触发新机关区域场时淘汰同类最旧场
    g.zones = g.zones.filter((z) => z.ownerTowerId !== t.id);
    for (let i = 0; i < 24; i++) {
      g.zones.push({ ...first, id: 10000 + i, ownerTowerId: 9000 + i });
    }
    const originalId = t.id;
    for (let k = 0; k < 2; k++) {
      t.id = 90000 + k;
      t.pulseTimer = 0;
      g.step(1 / 60);
      expect(g.zones.length).toBe(20);
    }
    t.id = originalId;
    expect(g.zones.some((z) => z.id === 10000)).toBe(false);
  });

  it('地形阻挡仅作用于 towers.json 标记 blockedByTerrain 的实体弹道', () => {
    const meteor = setup('fire', ['ling_65'], 1);
    const meteorCtx = {
      ...createCombatContext(meteor.g),
      terrainBlocks: [{ x: meteor.es[0].x, y: meteor.es[0].y, r: 30 }],
    };
    const hp0 = meteor.es[0].hp;
    meteor.g.combat.step(1 / 60, meteorCtx);
    expect(hp0 - meteor.es[0].hp).toBeGreaterThan(0);

    const plainFire = setup('fire', [], 1);
    const plainCtx = {
      ...createCombatContext(plainFire.g),
      terrainBlocks: [{ x: plainFire.es[0].x, y: plainFire.es[0].y, r: 30 }],
    };
    const hp1 = plainFire.es[0].hp;
    for (let i = 0; i < 30; i++) plainFire.g.combat.step(1 / 60, plainCtx);
    expect(hp1 - plainFire.es[0].hp).toBe(0);
  });

  it('液态火按命中点铺开，后续命中不同落点应新建火池而非锚定首次落点', () => {
    const { g, t, es } = setup('fire', ['ling_66'], 2, { offset: 42 });
    for (let i = 0; i < 60 && g.zones.length === 0; i++) g.step(1 / 60);
    const first = g.zones.find((z) => z.kind === 'liquidFire')!;
    expect(first.x).toBeCloseTo(es[0].x, 0);
    es[0].x = t.x + 300; // 原落点敌人移出射程
    es[1].x = t.x + 120;
    es[1].y = t.y;
    t.cooldown = 0;
    for (let i = 0; i < 60 && g.zones.length < 2; i++) g.step(1 / 60);
    expect(g.zones.some((z) => z.kind === 'liquidFire' && Math.hypot(z.x - es[1].x, z.y - es[1].y) < 12))
      .toBe(true);
  });

  it('集中机关：不同机关分别标记同一敌人，受伤加成按来源叠加且到期清零', () => {
    const { g, t, es } = setup('bow', ['ling_73'], 1);
    const t2 = g.buildTower('bow', g.getPads()[1].x, g.getPads()[1].y)!;
    t2.x = t.x + 60;
    t2.y = t.y;
    es[0].x = t.x + 30;
    es[0].y = t.y;
    t.pulseTimer = 0;
    t2.pulseTimer = 0;
    g.step(1 / 60);
    expect(es[0].markSources?.length).toBe(2);
    expect(es[0].markBonus).toBeCloseTo(1.5, 3);
    g.towers = []; // 停止重新标记，验证到期清零
    for (let i = 0; i < 60 * 16; i++) g.step(1 / 60);
    expect(es[0].markBonus).toBe(0);
    expect(es[0].markSources?.length ?? 0).toBe(0);
  });

  it('多区域场与多敌同跳时特效总量受软上限保护', () => {
    const { g } = setup('ice', ['ling_68'], 1, { offset: 300 });
    g.step(1 / 60);
    const zone = g.zones.find((z) => z.kind === 'iceMist')!;
    while (g.zones.length < 20) g.zones.push({ ...zone, id: 20000 + g.zones.length });
    g.debugSpawn('hillichurl', 120);
    for (const e of g.enemies) {
      e.x = zone.x;
      e.y = zone.y;
      e.hp = e.maxHp = 1e9;
      e.frozenTimer = 999;
    }
    for (const z of g.zones) z.tickTimer = 1 / 60;
    g.step(1 / 60);
    expect(g.effects.length).toBeLessThanOrEqual(180);
  });

  it('同敌短时多跳伤害合并为一个浮字，实际扣血不变', () => {
    const { g, es } = setup('ice', ['ling_68'], 1, { offset: 300 });
    g.step(1 / 60);
    const zone = g.zones.find((z) => z.kind === 'iceMist')!;
    g.zones = [zone];
    g.effects = [];
    es[0].x = zone.x;
    es[0].y = zone.y;
    es[0].hp = es[0].maxHp = 1e9;
    es[0].speed = 0;
    es[0].frozenTimer = 999;
    zone.tick = 0.1;
    zone.tickTimer = 1 / 60;
    zone.timer = 5;
    for (let i = 0; i < 16; i++) g.step(1 / 60); // 0.267s：2~3 跳伤害 + 1 次 0.22s 窗口到期
    const texts = g.effects.filter((f) => f.kind === 'text' && f.label?.startsWith('-'));
    expect(texts.length).toBe(1);
    // 已弹出数字 + 当前窗口尚未到期的累计 = 实际总扣血，合并显示不丢伤害
    expect(Math.round(Number(texts[0].label!.slice(1)) + (es[0].floatAccum ?? 0)))
      .toBe(Math.round(1e9 - es[0].hp));
  });

  it('敌人死亡时立即弹出累计伤害浮字，不丢失最后一跳数字', () => {
    const { g, es } = setup('ice', ['ling_68'], 1, { offset: 300 });
    g.step(1 / 60);
    const zone = g.zones.find((z) => z.kind === 'iceMist')!;
    g.zones = [zone];
    g.effects = [];
    es[0].x = zone.x;
    es[0].y = zone.y;
    es[0].hp = es[0].maxHp = zone.tickDamage * 1.5;
    es[0].speed = 0;
    es[0].frozenTimer = 999;
    zone.tick = 0.1;
    zone.tickTimer = 1 / 60;
    zone.timer = 5;
    for (let i = 0; i < 8 && es[0].alive; i++) g.step(1 / 60);
    expect(es[0].alive).toBe(false);
    const texts = g.effects.filter((f) => f.kind === 'text' && f.label?.startsWith('-'));
    expect(texts.length).toBe(1);
    expect(Number(texts[0].label!.slice(1))).toBeGreaterThan(0);
  });

  it('特效总量超限时优先淘汰旧浮字且新特效仍可入池', () => {
    const { g } = setup('ice', ['ling_68'], 1, { offset: 300, rules: FULL_RULES });
    g.step(1 / 60);
    g.effects = Array.from({ length: 180 }, (_, i) => ({
      id: 30000 + i, kind: 'text' as const, x: 100, y: 100, radius: 0,
      ttl: 0.6, maxTtl: 0.6, element: 'pyro', label: `-${i}`,
    }));
    // 通过核心 effect() 路径新增非浮字特效，验证超限优先淘汰旧浮字
    g.combat.castSkill('pyro', 120, 120, 60, createCombatContext(g));
    expect(g.effects.length).toBe(180);
    expect(g.effects.some((f) => f.kind === 'skill')).toBe(true);
    expect(g.effects.some((f) => f.id === 30000)).toBe(false);
  });

  it('护盾吸收高频命中时「盾」字节流且护盾扣减不变', () => {
    const { g, es } = setup('fire', [], 1, { offset: 300, rules: FULL_RULES });
    const ctx = createCombatContext(g);
    es[0].shield = { element: 'pyro', hp: 10000, maxHp: 10000 };
    for (let i = 0; i < 10; i++) g.combat.damage(es[0], 100, 'cryo', ctx);
    expect(g.effects.filter((f) => f.kind === 'text' && f.label === '盾').length).toBe(1);
    expect(es[0].shield!.hp).toBeCloseTo(10000 - 10 * 25, 3);
  });
});
