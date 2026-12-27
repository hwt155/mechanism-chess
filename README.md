# 机关棋谭·灵妙之局 — 玩法复刻项目

> **本文件是项目唯一入口**：开发者与 AI 协作均从此处开始，按下方索引读取知识库与技能。

基于原神 2021 年 8 月（2.0 版本）活动「机关棋谭·灵妙之局」的长期可迭代复刻：固定路线塔防 + 灵妙签抽签构筑 + 弈棋术成长，目标做成 Web / 桌面双端、含肉鸽无限模式的独立耐玩游戏。

**已确认技术栈**：TypeScript + Vite + PixiJS 8 + Tauri 2，**包管理器 pnpm**，2D 为主并预留 3D 迁移；美术按最新决定使用官网 / Wiki 官方素材，UI 交互风格按《保卫萝卜》设计（明亮草地 + 圆润木牌 + 点击安置点选棋子 + 仅铲除气泡；版权归米哈游所有，仅限本地学习与非商业复刻）。

## 1. 快速开始

```bash
pnpm install        # 安装依赖（首次）
pnpm dev            # 启动开发服务器 http://127.0.0.1:5173
pnpm typecheck      # TypeScript 类型检查
pnpm build          # 类型检查 + 生产构建
pnpm test           # 单元测试与性能压测（Vitest，27 项）
pnpm test:e2e       # Edge 浏览器端到端冒烟测试（需先 pnpm dev）
```

**提交约定**：所有 git 提交信息使用中文，提交前先征询用户确认，不得自行提交。

**官方素材**：`public/assets/official/`（活动横幅、11 枚完整透明背景机关棋子、4 枚透明签类徽记、7 枚官方元素图标、102 枚按官方版式导出的灵签卡面，取自米哈游官网玩法说明页 `ys.mihoyo.com/main/news/detail/116852`）；`assets/official-reference/` 为官方长图考据参考；提取与导出脚本位于 `scripts/extract-official-sprites.mjs`、`scripts/generate-element-icons.mjs`、`scripts/generate-sign-cards.mjs`。UI 交互按《保卫萝卜》风格设计（明亮草地棋盘、圆润木牌 HUD、顶部金币/波次/等级居中、右上角暂停、点击空安置点弹出机关选择盘、点击已有棋子仅弹出铲除气泡、右下角大号「开始本轮」按钮），官方精灵与签卡面保持原样。版权归米哈游所有，仅限本地学习与非商业复刻。

**进入流程**：主标题页 → 关卡选择页（10 局 + 无限模式，含缩略地图/禁用元素/BOSS）→ 全屏对局页；对局内通过右上角暂停弹窗可查看对局信息、打开图鉴、设置（显示敌人血量与终点完整值）、调试面板或退出返回选关。

当前进度：**M1~M6 玩法核心 + 官方素材与保卫萝卜式 UI 已完成并通过 27 项单测 + Edge 端到端调试** —— 三段式界面、全屏草地棋盘、顶部金币/波次/等级居中与右上角暂停、靠左大图标技能组、选关页右上角无多余按钮、无下边栏、安置点选棋子与仅铲除交互、地图终点完整值血量、倍速 0.5/1/1.5/2/3、暂停弹窗整合图鉴/设置/调试、固定头滚动弹窗与遮罩点击关闭、右下角大号开始按钮、10 局与无限模式、11 完整透明棋子、7 元素图标、102 签卡面、10 种敌人原型与数值血量/护盾、7 元素反应专属表现、技能预览与生效半径一致、可拖动调试面板（含性能埋点）、选签后倒计时自动开波、弈棋术与存档、吸附建造、签作用对象标注均已可用；待 M7 接入剩余官方立绘/音效与 Tauri 桌面打包。

## 2. 知识库索引（按阅读顺序）

| 文档 | 作用 | 何时读 |
|---|---|---|
| `docs/00-需求与开发准备.md` | 项目定位、验收标准、P0/P1/P2 需求、待决策项 | 接手项目、规划功能 |
| `docs/01-原作玩法规格.md` | 官方公告 + 玩家攻略考证：规则、11 机关、102 签、弈棋术、5 图 10 局、敌人、奖励、来源 | 核对原作设定 |
| `docs/04-全量数据清单与体量评估.md` | **102 签逐条表**、体量评估、美术清单、性能压力点、2D→3D 迁移、考据缺口 | 评估工作量、补数据 |
| `docs/05-技术栈方案对比.md` | 4 套候选方案对比与通用架构约定 | 技术选型复盘 |
| `docs/06-选型结论与落地路线.md` | 最小环境、工程结构、性能架构、美术规范、M1~M7 里程碑 | 开发排期与工程约束 |
| `docs/07-性能与跨端瓶颈评估.md` | WebGL/跨端瓶颈结论、升级阈值、WebGPU 与 3D 路径 | 优化与跨端决策 |
| `docs/02-数值与数据表.md` | 复刻数值基准与「考据/复刻取值」标注 | 查数值出处 |
| `docs/08-玩法操作与测试说明.md` | 操作指南、测试命令、Edge 调试修复记录与已知限制 | 运行、测试、回归 |

> **唯一事实来源**：`data/catalog/*.json` 是引擎数据的唯一权威；`docs/` 文档用于解释与考据，冲突时以 `data/catalog/*.json` 为准。

## 3. AI 协作与项目技能

项目已内置技能 **`.workbuddy/skills/jgqt-dev/SKILL.md`**，在本工作区执行开发任务时应优先加载它。约定如下：

1. **入口**：先读本 `README.md`，再按任务读取 `docs/` 对应文档与 `.workbuddy/skills/jgqt-dev/`。
2. **改数据**：只改 `data/catalog/*.json`，同步 `src/data/schema.ts` 类型，并运行 `pnpm typecheck` 与启动校验。
3. **改逻辑**：仅写 `src/core/`，禁止导入 `pixi.js`；渲染相关只写 `src/render/`。
4. **扩展**：新增机关/灵签/元素反应/关卡/敌人按 `references/extension-sop.md` 执行，不改主循环。
5. **素材来源**：按用户最新决定，使用官网 / Wiki 获取的官方素材（位于 `public/assets/official/`，来源 `https://ys.mihoyo.com/main/news/detail/116852`）；版权归米哈游所有，仅限本地学习与非商业复刻，公开分发前需自行确认授权。
6. **提交**：提交信息用中文，提交前先征询用户确认。

## 4. 工程结构

```text
jgqt/
├── README.md                    # 唯一入口：环境、知识库、AI 协作约定
├── data/catalog/*.json          # 唯一事实来源：102 签 / 11 机关 / 5 图 10 局 / 10 敌人 / 7 反应 / 成长
├── src/
│   ├── core/                    # 渲染无关逻辑核心（禁止 import pixi.js）
│   │   ├── loop.ts              # 60Hz 固定步长 + 倍速
│   │   ├── game.ts              # 对局状态机门面（≤400 行，方法注释齐全）
│   │   ├── lifecycle.ts         # 开局、退局、结算流程
│   │   ├── progression.ts       # 弈棋术经验与存档读写
│   │   ├── signFlow.ts          # 抽签/重抽/选签/跳过与诡签落地
│   │   ├── debug.ts             # 本地调试动作
│   │   ├── snapshot.ts          # 渲染/UI 快照构造
│   │   ├── constants.ts         # 技能半径、冷却与自动开波常量
│   │   ├── types.ts             # 运行时实体与快照类型
│   │   ├── registry.ts          # 机关、敌人、签、反应、关卡注册表
│   │   ├── systems/             # wave / combat / motion / build / spawn / skill / context / mapGeometry / reactions / signs / signEffects / spatialHash / pools
│   │   └── modifiers/           # Modifier 编译缓存（compiler.ts）
│   ├── data/                    # schema.ts 类型 + catalog.ts 加载与校验
│   ├── render/                  # PixiJS 表现层：PixiRenderer + boardPainter / enemyPainter / enemyShapes / reactionShapes / palette
│   ├── ui/                      # DOM 覆盖层：app / modals / templates / debug / constants
│   └── main.ts                  # 装配入口
├── styles/                      # main.css 入口 + base/screens/modals 分层样式
├── scripts/edge-smoke.mjs       # Edge 端到端冒烟测试
├── scripts/extract-official-sprites.mjs  # 官方长图 → 完整透明棋子/签类徽记
├── scripts/generate-element-icons.mjs    # 官方元素徽记风格 → 7 枚元素图标
├── scripts/generate-sign-cards.mjs       # 官方版式 → 102 枚灵签卡面
├── src-tauri/                   # Tauri 桌面端配置（发布阶段加入）
├── assets/                      # 立绘、图集、音效（后期接入）
├── .workbuddy/skills/jgqt-dev/  # 项目级 AI 技能
├── docs/                        # 00~08 知识库文档
└── pnpm-lock.yaml
```

## 5. 数据目录速查

| 文件 | 记录数 | 说明 |
|---|---|---|
| `signs.json` | 102 | 勇 3 / 妙 17 / 诡 8 / 灵 74，含编号、品质、费用、解锁等级、效果原文 |
| `towers.json` | 11 | 造价、伤害倍率、间隔、射程、弹道类型、解锁等级 |
| `maps.json` | 5 图 + 10 局 | 网格 20×12、折线路径、机关基座、局次 BOSS 与镜像变体 |
| `enemies.json` | 10 敌人 + 6 天赋 | HP、移速、护盾、天赋、护盾克制表 |
| `reactions.json` | 7 反应 | 元素表、附着时长、反应倍率/类型/签引用 |
| `progression.json` | 10 级 | 弈棋术、挑战、商店、无限模式公式与软上限预留 |

## 6. 扩展性约定

- **声明式优先**：新灵妙签优先组合既有 Modifier 原语（`effects` 描述），避免 102 套硬编码。
- **注册表追加**：新元素/反应/机关/敌人/关卡通过注册表追加，不改核心循环。
- **性能前置**：Modifier 编译缓存（战斗帧 O(1)）、空间哈希、对象池、60Hz 固定步长、实体与数值软上限，详见 `docs/06` 第 3 节与 `docs/07`。
- **后端可替换**：M1 已加入 fps / 逻辑耗时 / 渲染耗时 / JS 堆埋点，M6 按量化阈值决定是否切 WebGPU / 3D / 原生核心。

## 7. 里程碑

| 阶段 | 内容 | 状态 |
|---|---|---|
| M1 | Vite + TS + PixiJS 脚手架、目录接入、空棋盘、埋点 | ✅ 完成 |
| M2 | 核心循环：状态机、10 局地图、波次、建造/拆除/改建、完整值判胜 | ✅ 完成 |
| M3 | 战斗与反应：弹道、护盾克制、7 反应、玩家主动元素技能 | ✅ 完成 |
| M4 | 102 签、抽签/ban/重抽/诡签、Modifier 编译缓存 | ✅ 完成 |
| M5 | 弈棋术 10 级、挑战结算、存档、图鉴与 UI | ✅ 完成 |
| M6 | 压测、软上限、无限波次生成器 | ✅ 完成 |
| M7 | 原创美术接入、Tauri 桌面打包 | 待开始 |

## 8. 资料与版权

玩法考据自米哈游官方公告与 2021 年玩家攻略，详见 `docs/01` 第 10 节。本项目为学习与技术复刻用途，`public/assets/official/` 含取自官网 / Wiki 的官方素材，版权与名称、原作设定均归米哈游所有，仅限本地学习与非商业复刻。
