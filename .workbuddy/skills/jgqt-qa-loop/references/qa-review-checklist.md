# AI 测试角色审查清单

审查时逐项核对，问题按 P0（阻断）/ P1（功能或回归缺陷）/ P2（体验与规范）/ P3（建议）分级，每条必须附文件与行号、依据、复现或测试证据、修复建议。

## 1. 数据与事实来源

- `data/catalog/*.json` 是否为唯一事实来源；新增/修改字段是否同步 `src/data/schema.ts` 并通过 `validateCatalog()`。
- 数值量级是否与现有 `towers.json`（`combatDamageScale=0.003`）、`enemies.json`（基础血量 130~170 与 `signExp`）、`progression.json`（`signXpCurve`、`rerollStep`、`curve`、`controlResist`）一致。
- 是否存在跨文件硬编码重复参数、旧字段残留（如已废弃的 `freeRerolls` 参与逻辑、`auraPoints` 未兼容）。

## 2. 核心逻辑与架构约定

- `src/core/` 严禁 import `pixi.js` 或访问 DOM / Canvas；渲染逻辑仅在 `src/render/`。
- 60Hz 固定步长；`onStep(dt)` 不按帧累加随机量；倍速只改变步数，不放大 dt；自动开波倒计时走 `FixedStepLoop.onRealTime` → `GameCore.tickAutoStart(realDt)` 且暂停同步停止。
- 性能前置：灵签叠层走 Modifier 编译缓存，射程查询走空间哈希，敌人/弹道/特效走对象池，战斗帧不遍历全量签表。
- 控制抗性唯一入口：冻结/禁锢/减速/击退全部经 `src/core/systems/control.ts`，禁止在 `combat.ts` / `reactions.ts` 直接写 `frozenTimer`、`bindTimer`、`slowFactor` 或路径回退。
- 唯一入口与一致性：索敌走 `targeting.ts`、技能半径共用 `GameCore.skillRadius()`、随机换图走 `lifecycle.ts` 的 `pickEndlessStage()`、选签刷新走 `SignFlow`。
- 边界条件：0/负值与上限夹紧、波次结束与切关时的状态清理（特效、集火、待领选签、控制层数）、重复触发与幂等、存档旧版本兼容。

## 3. 渲染与 UI

- 范围光圈按俯视角使用正圆，禁止同心靶心圆环、准星与细索敌连线（玩家手动集火红圈除外）。
- PixiJS 8 每次 `g.arc()` 前必须 `moveTo` 到弧起点，防止从 `(0,0)` 连出斜线。
- 点击机关显示单层正圆攻击范围与扇面高亮；风住尘香/驱斥 ±90° 转向与扇面开火、预览同步；长 CD 机关静默状态按规范灰化与扇形冷却显示。
- 木牌灵签卡片复用 15 张透明图标、`data-quality` 白/蓝/橙配色、`--q-meta-fg` 深色元信息、`displaySignName()` 替换「（组N）」、无胶囊标签、副徽记三层轮廓阴影。
- 全局模式名统一「无限模式」，禁用其他别称；悬浮提示统一 `TooltipController` 读取 `[data-tip]`，禁止原生 `title`。
- 弹窗规范：固定 `.modal-foot` 底栏、确认弹窗取消在左确认在右等宽、主题色背景、无分隔横线；倒计时位于顶部状态栏内；`#toast` 屏幕下方居中。

## 4. 测试与验证证据

- 新增/变更逻辑是否有对应单测；回归风险点是否补齐断言；`pnpm test` 与 `pnpm typecheck` 实际执行结果。
- 涉及 UI/交互/渲染时，是否执行 Edge 冒烟（`pnpm dev` + `JQ_URL=http://127.0.0.1:5173/ pnpm test:e2e`），控制台是否 0 报错，是否同步更新 `scripts/edge-smoke.mjs` 断言。
- 测试是否与 `data/catalog/*.json` 的实际数值对齐，避免过时预期掩盖缺陷。

## 5. 文档与知识库

- 数值/公式是否落入 `docs/02`，机制/操作/验证记录是否落入 `docs/08`，状态与索引是否更新 `README.md`。
- `docs/09` 是否仅保留待办规划，已实现内容是否已清除。
- 新增/修改硬性约定是否同步 `.workbuddy/skills/jgqt-dev/SKILL.md`。
