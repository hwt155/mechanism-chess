---
name: jgqt-dev
description: 机关棋谭·灵妙之局复刻项目的开发技能。在本项目工作区进行任何开发、改表、加灵妙签、加机关、加元素反应、加关卡、调数值、性能优化或 AI 协作时加载，确保遵循项目入口、事实来源与架构约定。
---

# 机关棋谭·灵妙之局 项目开发技能

## 入口与必读顺序

**项目唯一入口是工作区根目录的 `README.md`**。开始任何任务前：

1. 读 `README.md` 获取最新状态、知识库索引与工程约定；
2. 按任务类型读对应文档（见下表）；
3. 操作数据前先核对 `data/catalog/*.json` 与 `src/data/schema.ts`。

| 任务类型 | 必读文档 |
|---|---|
| 需求澄清 / 功能分级 | `docs/00-需求与开发准备.md` |
| 原作规则核对 | `docs/01-原作玩法规格.md`、`docs/04-全量数据清单与体量评估.md` |
| 工程结构 / 性能架构 / 里程碑 | `docs/06-选型结论与落地路线.md` |
| 性能瓶颈 / 跨端 / WebGPU / 3D | `docs/07-性能与跨端瓶颈评估.md` |
| 技术选型复盘 | `docs/05-技术栈方案对比.md` |

## 硬性约定

1. **包管理器只用 pnpm**：`pnpm install` / `pnpm dev` / `pnpm typecheck` / `pnpm build` / `pnpm test`。不得生成 `package-lock.json`。
2. **唯一事实来源**：`data/catalog/*.json`。文档与代码冲突时以 JSON 为准；改表须同步 `src/data/schema.ts` 类型并通过 `validateCatalog()` 校验。
3. **渲染无关核心**：`src/core/` 严禁 import `pixi.js` 或访问 DOM / Canvas；渲染逻辑只在 `src/render/`。这是未来 2D→3D 与 headless 单测的前提。
4. **固定步长**：逻辑 60Hz，`onStep(dt)` 中不得按帧累加随机量；倍速通过每帧多步实现，不放大 dt。
5. **性能前置**：灵签叠层走 Modifier 编译缓存（`AggregateStats`），射程查询走空间哈希，敌人/弹道/特效走对象池；不要在战斗帧遍历全量签表。
6. **合规**：不得使用原神角色立绘、UI 图标、字体、音乐或原作贴图；美术风格原创生成并保留授权记录。

## 扩展操作流程

详见 `references/extension-sop.md`；数据字段速查见 `references/catalog-guide.md`。

## 验收命令

每次改动后执行：

```bash
pnpm typecheck
pnpm build
```

需要启动验证时运行 `pnpm dev`，确认 `catalog-status` 全部为 `ok`、无控制台报错。
