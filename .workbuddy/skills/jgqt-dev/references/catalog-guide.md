# 数据目录字段速查

事实来源：`data/catalog/*.json`；类型定义：`src/data/schema.ts`；加载与校验：`src/data/catalog.ts`。

| 文件 | 顶层键 | 关键字段 |
|---|---|---|
| `signs.json` | `meta`, `signs` | `id`, `no`, `type`(yong/miao/gui/ling), `name`, `quality`(白/蓝/橙), `cost`, `unlockLv`, `target`, `effect`, `repeatable`, `gui?` |
| `towers.json` | `meta`, `towers` | `id`, `category`(attack/support/control/burst), `element`, `cost`, `damageRatio?`, `interval?`, `range`, `projectile`, `splash?`, `aura*?`, `rotatable`, `unlockLv` |
| `maps.json` | `meta.grid`, `maps`, `stages` | `map.id`, `paths`(格坐标折线数组), `pads`, `interactiveDevices`; `stage.map`, `rounds`, `boss`, `extraBoss?`, `banCount`, `hpMul`, `mirrorX` |
| `enemies.json` | `enemies`, `talents`, `shieldWeakness` | `id`, `hp`, `speed`, `radius`, `shield`, `points`, `talent?`, `boss?`, `tags`; `talent.mod` 为乘/加修饰表 |
| `reactions.json` | `elements`, `auraDuration`, `reactions` | `id`, `pair`, `type`, `multiplier?`, `ratio?`, `duration?`, `splash?`, `signRef?` |
| `progression.json` | `progression`, `challenges`, `shop`, `endlessMode预留` | 10 级弈棋术属性；`endlessMode预留.softCaps` 含收益递减与实体上限 |

## 校验规则（`validateCatalog`）

- 数量基线：签 102 / 机关 11 / 地图 5 / 棋局 10 / 敌人 10 / 反应 7 / 等级 10；
- id 唯一性；
- `stage.map` / `stage.boss` / `stage.extraBoss` / `reaction.signRef` 引用存在；
- 每张地图 `pads` 非空且 `paths.length === entrances`。

## 考据缺口（补表时参考）

`docs/04` 第 8 节列出：灵签 1~22 与目标机关逐一映射、机关精确造价与射程、5 图精确网格与互动设施、敌人精确血量。补充时优先更新 JSON 并在 `meta.notes` 标注来源。
