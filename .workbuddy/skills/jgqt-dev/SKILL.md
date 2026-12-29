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
6. **素材与 UI 风格约定**：按用户最新决定，使用从米哈游官网 / Wiki 获取的官方素材（现位于 `public/assets/official/`，来源 `https://ys.mihoyo.com/main/news/detail/116852`），UI 交互风格按《保卫萝卜》设计（明亮草地 + 圆润木牌 + 粗描边 3D 按钮，见 `styles/main.css`）；棋子与签类徽记必须是 `sprites/` 下的**完整透明背景 PNG**（由 `scripts/extract-official-sprites.mjs` 自动检测 66×66 / 66×96 米色方框并等比补方生成，禁止切半或拉伸）；元素技能/附着/护盾统一使用 `sprites/element-*.png`（`scripts/generate-element-icons.mjs`，参照官方流程图元素徽记）；102 枚灵妙签统一由 `src/ui/signCard.ts` + `styles/signs.css` 渲染为木牌卡片，复用 `sprites/` 下 15 张透明图标：主图为机关/元素图标 108px；右下角副徽记为 4 枚签类透明徽记（`SUB_ICON_BY_TYPE`：灵→sign-ling、妙→sign-yong、勇→sign-miao、诡→sign-gui），底托统一 40px/34px/22px，图标以勇签 sign-miao 为基准（26/24/16px，sign-yong/sign-gui 竖长面具经 `data-sub-icon` 等比补偿 1.25 倍），三层深色 `drop-shadow` 轮廓阴影保留官方原色、禁用 brightness/contrast 过曝；**不显示签类/作用对象胶囊标签**，诡签以红色标题提示负面；以 `data-quality` 区分白/蓝/橙品级配色，浅底元信息文字统一用 `--q-meta-fg` 深色（避免白字看不清）；UI 名称经 `displaySignName()` 将核心解析用的「（组N）」替换为具体机关名，不再出现不明所以的组号；标题页不显示顶部「稻妻·棋戏」装饰与底部版权小字；不再贴整卡，`scripts/generate-sign-cards.mjs` 与 `public/assets/official/signs/` 已退场；版权归米哈游所有，仅限本地学习与非商业复刻，公开分发需自行评估授权。
7. **界面流程**：主标题页 → 关卡选择页 → 全屏对局页三段式（`src/ui/app.ts` 的 `screen` 状态），不可直接跳过进入对局；对局页采用保卫萝卜式布局：**无下边栏**，顶部金币/波次/等级居中、右上角暂停、完整值血量由 `PixiRenderer.drawEndHp()` 绘于地图终点阵枢，右下角「开始本轮」大按钮；点击空安置点弹出 11 机关选择盘并吸附建造，点击已有棋子弹出纵向单列操作气泡（标题在上、操作按钮依次向下且等宽）：风住尘香与驱斥提供「左转 90° / 右转 90°」按钮（`rotateTower(ctx, id, ±1)` 每次 ±π/2，朝向与击退/驱斥扇面、光幕、法阵预览同步），其余机关仅铲除并返还 80% 奇术点；倍速循环 0.5/1/1.5/2/3；图鉴、设置（显示敌人血量与终点完整值、战斗特效透明度 0~100 滑动条默认 100 且右侧显示数值）、调试均收进右上角暂停弹窗，调试面板可拖动可关闭且承载性能埋点；所有弹窗操作按钮固定在 `.modal-foot` 底栏、内容区独立滚动，对局信息与设置弹窗仅保留右上角关闭按钮、不放底部「返回」；灵签选签弹窗禁止点击遮罩关闭，必须显式选签、刷新或点击「跳过选签」；选签或跳过后以 `GameCore.autoStartTimer` 倒计时自动开波，波次结束须清空残留特效；对局页返回选关调用 `GameCore.returnToMenu()`；**全局模式名统一为「无限模式」**，不得使用「肉鸽无限」「无尽挑战」等别称（含 UI、代码注释、文档与测试断言）。
8. **技能与状态一致性**：技能选中预览与生效法阵必须共用 `GameCore.skillRadius()`；敌人形象一律使用 `src/render/enemyShapes.ts` 的纯 Pixi Graphics 矢量绘制（**不再使用 `public/assets/enemies/` 位图素材**，官方全身设计图仅作造型参考，合集见 `artifacts/official-enemy-designs.png` 与 `artifacts/official-art/`）：保留 Q 版体型与粗描边，按官方特征重绘 14 种敌人——丘丘人尖刺浅棕鬃毛/深棕长角/白面具橙印/草裙金护胫、弓手棕木大弓与金箭、萨满深青羽冠/骨面具青眼/白骨法杖、暴徒黑鬃红角/白火纹面具/巨型火斧、深渊法师黑鸟嘴面具双黄眼/红羽披/金边黑袍/元素法杖、遗迹守卫古铜圆头十字星独眼/橙符文肩块/蓝花枝、遗迹猎者星形核心/铜色尖翼刃、霜铠王冰角冰甲、岩盔王岩块肩甲与岩角、雷兜王紫鬃雷晶双弯角，4 种小首领按 `visualOf` 复用原型并带元素/岩晶变体，护盾元素色联动光效；`drawEnemyBody(g, e, frame, flipX, radius = e.radius)` 由 `GAIT` 参数驱动双腿前后交替与抬脚、双臂前后摆动：帧 0 正面站立（冻结/束缚/减速至停/原地待命）、帧 1/2 走路交替、帧 3/4 跑步交替，遗迹猎者飞行循环 0/1/2 三姿态振翼；`src/render/enemyPainter.ts` 的 `enemyPose()` 按渲染时钟、移速与路径方向驱动：水平路径交替跑步 3/4、垂直路径交替走路 1/2，同方向手脚交替，飞行原型循环三姿态悬浮，`enemyFlipX()` 对垂直正面帧不镜像，矢量步态默认面朝左，故水平向右行进时统一镜像、向左行进保留原朝向；体型分级由 `src/render/enemyPainter.ts` 的 `enemyVisualRadius()` 统一计算：`ENEMY_SIZE_SCALE` 按官方体型设定各敌人基准系数（丘丘人/弓手/萨满小、暴徒/深渊法师中、遗迹守卫/遗迹猎者大、三王最大），无限模式精英槽位 `e.elite` 再 ×1.15、小首领 `bossTier='mini'` ×1.10、大首领 `bossTier='major'` ×1.24；只放大渲染半径，逻辑 `radius` 与命中判定不变，光环/血条/护盾图标/元素附着/集火圈/技能预览圈均随视觉半径同步缩放；血条按 `y - visualRadius * 2.0` 避让头顶并数值化，7 种元素反应各有独立造型与图标；机关攻击特效统一在 `src/render/combatFx.ts` 按元素/机关绘制差异化表现（火=跳动火舌灼烧、雷=分叉电弧、冰=飘散冰雾与冰晶、水=透视水波纹与水流、风=绿色风痕、绊缚=麻绳捆缚、驱斥=光幕墙、诡雷=炸弹爆炸、玄名=向上增益箭头与八棱旋转符阵、善利=货币回吸与绿金旋转光环、震弩=金属火星），范围光圈按 2D 俯视角一律使用正圆、攻击特效需清晰醒目，**禁止使用同心靶心圆环、圆形枪口准星或细索敌连线**（玩家手动集火红圈属于 `focusPainter.ts` 的独立交互反馈，不受此限）；驱斥与修复灵签复用的绊缚/诡雷等长 CD 机关在 `cooldown > 0 && cooldownMax > 0` 时进入静默状态：棋子与图标统一灰化、收起生效扇面预览，中心绘制半透明黑色扇形（半径 15、alpha 0.55，从 12 点方向逆时针展开、随剩余冷却递减而收窄，满冷却时即整圆），**不显示倒计时文字与额外底圆**。
9. **验证节奏**：单一功能开发阶段只跑单元测试 `pnpm test`（必要时配 `pnpm typecheck`），不跑 build 与 Edge 全量测试；全量验证（`pnpm typecheck` + `pnpm build` + `pnpm test` + `pnpm test:e2e`）留到提交前统一执行。
10. **确认类弹窗规范**：所有「确认/取消」型弹窗统一复用 `.modal-box.confirm-box`（`styles/modals.css`）与 `.modal-foot > .modal-actions`：取消按钮在左、确认按钮在右（主色 `.btn.primary`），两按钮等宽各占底栏一半（双列 `1fr 1fr`），弹窗背景使用项目主题色渐变（暖木/橙系 `#fff5dc → #ffe2ad`），标题水平居中、右上角仅保留 `✕` 关闭按钮，**不显示标题下与按钮上的分隔横线**；遮罩点击与关闭按钮语义为「取消」，确认动作须真正执行对应操作。新增确认弹窗时在 `ModalController` 中注册 `ModalKind` 并复用该样式，不得另起一套按钮排布或灰白背景。暂停弹窗中「↻ 重新开始」紧接「▶ 继续」下方并独占一行。
11. **提交与编码规范**：遵循 `docs/10-项目提交与编码规范.md`。提交信息必须为 `<type>: <中文描述>`（如 `feat: 设置新增元素玩法总开关`），按功能点拆分，提交前先征询用户确认并完成全量验证，不得自行提交；编码以阿里巴巴 Java 开发手册 / P3C（`https://github.com/alibaba/p3c/blob/master/README.md`）为基准，按文档中的 TypeScript 落地细则执行。

## 扩展操作流程

详见 `references/extension-sop.md`；数据字段速查见 `references/catalog-guide.md`。

## 验收命令

单一功能开发阶段只跑单元测试：

```bash
pnpm test
```

提交前再跑全量验证：

```bash
pnpm typecheck
pnpm build
pnpm test
pnpm dev            # 后台启动后执行 JQ_URL=http://127.0.0.1:5173/ pnpm test:e2e
```

需要启动验证时运行 `pnpm dev`，确认 `catalog-status` 全部为 `ok`、无控制台报错。
