import { describe, expect, it } from 'vitest';
import { Graphics } from 'pixi.js';
import { catalog } from '../data/catalog';
import { resolveSignTarget } from '../core/systems/labels';
import { drawEnemyPreview } from '../render/enemyShapes';
import {
  codexEnemyCardHtml, codexEnemyCardsHtml, codexSignCardsHtml, codexSignsByTower,
  codexTowerCardsHtml, codexWeaknessHint,
} from './codex';

describe('图鉴条目与关联灵签', () => {
  it('机关卡片覆盖全部目录机关，图标与关联灵签数量按目录生成', () => {
    const byTower = codexSignsByTower(catalog);
    const html = codexTowerCardsHtml(catalog, byTower);
    expect((html.match(/codex-tower-card/g) ?? []).length).toBe(catalog.towers.towers.length);
    for (const tower of catalog.towers.towers) {
      expect(html).toContain(`/assets/official/sprites/tower-`);
      expect(html).toContain(tower.name);
      expect(html).toContain(`data-codex-tower="${tower.id}"`);
      expect(html).toContain(`查看关联灵签（${byTower.get(tower.id)?.length ?? 0}）`);
    }
  });

  it('关联灵签反查与灵签目标解析完全一致且包含全局生效签', () => {
    const byTower = codexSignsByTower(catalog);
    const expectedTotal = catalog.signs.signs.reduce(
      (sum, s) => sum + resolveSignTarget(s, catalog).towerIds.length, 0,
    );
    const actualTotal = [...byTower.values()].reduce((sum, list) => sum + list.length, 0);
    expect(actualTotal).toBe(expectedTotal);
    // 全局签作用于全部机关，指定机关签仅出现在对应机关
    const globalSigns = catalog.signs.signs.filter((s) => resolveSignTarget(s, catalog).towerIds.length === catalog.towers.towers.length);
    for (const sign of globalSigns) {
      for (const list of byTower.values()) expect(list).toContain(sign);
    }
    const waterOnly = catalog.signs.signs.filter((s) => {
      const ids = resolveSignTarget(s, catalog).towerIds;
      return ids.length === 1 && ids[0] === 'water';
    });
    for (const sign of waterOnly) {
      expect(byTower.get('water')).toContain(sign);
      expect(byTower.get('fire')).not.toContain(sign);
    }
  });

  it('敌人卡片覆盖全部目录敌人并展示矢量预览回调与护盾克制', () => {
    const previewIds: string[] = [];
    const html = codexEnemyCardsHtml(catalog, (id) => {
      previewIds.push(id);
      return `preview:${id}`;
    });
    expect((html.match(/codex-enemy-card/g) ?? []).length).toBe(catalog.enemies.enemies.length);
    expect(previewIds).toEqual(catalog.enemies.enemies.map((e) => e.id));
    for (const enemy of catalog.enemies.enemies) {
      expect(html).toContain(`preview:${enemy.id}`);
      expect(html).toContain(enemy.name);
      expect(html).toContain(`<span>生命</span><b>${enemy.hp}</b>`);
      expect(html).toContain(`<span>漏怪扣完整值</span><b>${1 + (enemy.leakDamage ?? 0)}</b>`);
    }
    expect(codexWeaknessHint(catalog)).toContain('岩盾');
    expect(codexEnemyCardHtml(catalog, catalog.enemies.enemies.find((e) => e.id === 'shaman')!, () => 'preview:shaman'))
      .toContain('治疗光环（每 15s 释放，持续 5s，为半径 120px（3 格）内敌军（含自身）回复总计 20% 生命）');
  });

  it('灵妙签卡片与传入列表一一对应', () => {
    const subset = codexSignsByTower(catalog).get('water')!;
    const html = codexSignCardsHtml(catalog, subset, false);
    expect((html.match(/class="sign-card/g) ?? []).length).toBe(subset.length);
    expect(html).not.toContain('data-grant');
  });

  it('14 种敌人的图鉴矢量预览按 10 种原型轮廓绘制，小首领沿用原型外观', () => {
    const sigs = catalog.enemies.enemies.map((def) => {
      const g = new Graphics();
      drawEnemyPreview(g, def);
      const paths: unknown[] = [];
      for (const ins of g.context.instructions) {
        if (ins.action !== 'stroke' && ins.action !== 'fill') continue;
        const path = (ins.data as { path?: { instructions: unknown[] } }).path;
        if (path) paths.push(...path.instructions);
      }
      return JSON.stringify(paths);
    });
    const byId = new Map(catalog.enemies.enemies.map((def, i) => [def.id, sigs[i]]));
    const prototypes = new Set(catalog.enemies.enemies.map((d) => d.visualOf ?? d.id));
    expect(new Set(sigs).size).toBe(prototypes.size);
    for (const def of catalog.enemies.enemies) {
      if (def.visualOf) expect(byId.get(def.id)).toBe(byId.get(def.visualOf));
    }
  });
});
