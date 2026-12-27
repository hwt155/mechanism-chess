# 扩展操作 SOP

所有扩展须保持 `src/core/` 渲染无关、数据驱动、注册表追加，不改主循环。

## 新增灵妙签（102 → N）

1. 在 `data/catalog/signs.json` 追加条目：`id` 唯一、`type`/`quality`/`cost`/`unlockLv`/`target`/`effect` 齐全；
2. 若新增 `target` 枚举值，同步 `src/data/schema.ts` 的 `SignTarget`；
3. 优先组合既有 Modifier 原语描述 `effects`；确需新原语时，在 `src/core/modifiers/` 新增并注册，不写逐签硬编码；
4. 若签与元素反应绑定，在 `reactions.json` 的 `signRef` 中引用其 `id`；
5. 运行 `pnpm typecheck` 与启动校验，确认 `validateCatalog()` 通过。

## 新增机关

1. 在 `towers.json` 追加属性（造价、倍率、间隔、射程、弹道、解锁等级）；
2. 在 `src/core/registry/towers.ts` 注册行为（攻击/光环/触发/控制），并在渲染层补充占位外观；
3. 检查 `signs.json` 中是否有需要关联的新 `target`；
4. 校验并通过 `pnpm build`。

## 新增元素 / 元素反应

1. 在 `reactions.json` 的 `elements` 追加元素，在 `reactions` 追加反应条目（`pair`、`type`、倍率或时长）；
2. 在 `src/core/systems/reactions.ts` 注册表追加对应 handler，不修改签数据；
3. 新增元素需在 `enemies.json` 的 `shieldWeakness` 补充克制关系；
4. 校验元素附着与反应触发的单元测试。

## 新增关卡 / 地图

1. 在 `maps.json` 追加 `maps` 条目（网格路径与基座）与 `stages` 条目（`map`、`rounds`、`boss`、`hpMul`、`banCount`、`mirrorX`）；
2. 无限模式复用 `progression.json` 中 `endlessMode预留.waveFormula` 与 `softCaps`，不新增独立数值体系；
3. 校验 `paths.length === entrances` 与 BOSS 引用。

## 性能与双端

- 新增高频实体前先确认对象池与 `softCaps.maxEntities` 覆盖；
- 新增渲染表现只写 `src/render/`，通过 `IRenderer` 接口接入，保持 `core` 可 headless 单测；
- 美术资源按 `docs/06` 第 4 节图集与接口规范接入，先占位后替换。
