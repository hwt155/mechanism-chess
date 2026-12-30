---
name: jgqt-dev
description: 机关棋谭·灵妙之局复刻项目的开发技能。在本项目工作区进行任何开发、改表、加灵妙签、加机关、加元素反应、加关卡、调数值、性能优化或 AI 协作时加载，确保遵循项目入口、事实来源与架构约定。
---

# 机关棋谭·灵妙之局 项目开发技能

## 入口与必读顺序

**项目唯一入口是工作区根目录的 `README.md`**。开始任何任务前：

1. 读 `README.md` 获取最新状态、知识库索引与工程约定；
2. 按场景加载流程技能：`jgqt-proposal-first`（新需求/优化先出方案待确认）→ `jgqt-qa-loop`（实施后测试与独立 AI 测试角色 review、改进至可控并落档知识库）→ `jgqt-commit-gate`（提交信息先行、确认后全量验证并提交）；
3. 按任务类型读对应文档（见下表）；
4. 操作数据前先核对 `data/catalog/*.json` 与 `src/data/schema.ts`。

| 任务类型 | 必读文档 |
|---|---|
| 需求澄清 / 功能分级 | `docs/00-需求与开发准备.md` |
| 原作规则核对 | `docs/01-原作玩法规格.md`、`docs/04-全量数据清单与体量评估.md` |
| 现网数值与公式 | `docs/02-数值与数据表.md` |
| 现网操作、实现与测试 | `docs/08-玩法操作与测试说明.md`（第 2.5 节为 v2.0 已实现机制正式归档） |
| 新版本待办规划 | `docs/09-新版本优化与新增功能规格.md`（仅记录待办，不承载已实现规格） |
| 工程结构 / 性能架构 / 里程碑 | `docs/06-选型结论与落地路线.md` |
| 性能瓶颈 / 跨端 / WebGPU / 3D | `docs/07-性能与跨端瓶颈评估.md` |
| 技术选型复盘 | `docs/05-技术栈方案对比.md` |

## 硬性约定

1. **包管理器只用 pnpm**：`pnpm install` / `pnpm dev` / `pnpm typecheck` / `pnpm build` / `pnpm test`。不得生成 `package-lock.json`。
2. **唯一事实来源**：`data/catalog/*.json`。文档与代码冲突时以 JSON 为准；改表须同步 `src/data/schema.ts` 类型并通过 `validateCatalog()` 校验。
3. **渲染无关核心**：`src/core/` 严禁 import `pixi.js` 或访问 DOM / Canvas；渲染逻辑只在 `src/render/`。这是未来 2D→3D 与 headless 单测的前提。
4. **固定步长**：逻辑 60Hz，`onStep(dt)` 中不得按帧累加随机量；倍速通过每帧多步实现，不放大 dt。自动开波倒计时由 `FixedStepLoop.onRealTime` 调用 `GameCore.tickAutoStart(realDt)` 按真实时钟推进，**不得放在 `stepLogic` 中随倍速加减速**（暂停时同步停止）。
5. **性能前置**：灵签叠层走 Modifier 编译缓存（`AggregateStats`），射程查询走空间哈希，敌人/弹道/特效走对象池；不要在战斗帧遍历全量签表。
6. **素材与 UI 风格约定**：按用户最新决定，使用从米哈游官网 / Wiki 获取的官方素材（现位于 `public/assets/official/`，来源 `https://ys.mihoyo.com/main/news/detail/116852`），UI 交互风格按《保卫萝卜》设计（明亮草地 + 圆润木牌 + 粗描边 3D 按钮，见 `styles/main.css`）；棋子与签类徽记必须是 `sprites/` 下的**完整透明背景 PNG**（由 `scripts/extract-official-sprites.mjs` 自动检测 66×66 / 66×96 米色方框并等比补方生成，禁止切半或拉伸）；元素技能/附着/护盾统一使用 `sprites/element-*.png`（`scripts/generate-element-icons.mjs`，参照官方流程图元素徽记）；102 枚灵妙签统一由 `src/ui/signCard.ts` + `styles/signs.css` 渲染为木牌卡片，复用 `sprites/` 下 15 张透明图标：主图为机关/元素图标 108px；右下角副徽记为 4 枚签类透明徽记（`SUB_ICON_BY_TYPE`：灵→sign-ling、妙→sign-yong、勇→sign-miao、诡→sign-gui），底托统一 40px/34px/22px，图标以勇签 sign-miao 为基准（26/24/16px，sign-yong/sign-gui 竖长面具经 `data-sub-icon` 等比补偿 1.25 倍），三层深色 `drop-shadow` 轮廓阴影保留官方原色、禁用 brightness/contrast 过曝；**不显示签类/作用对象胶囊标签**，诡签以红色标题提示负面；以 `data-quality` 区分白/蓝/橙品级配色，浅底元信息文字统一用 `--q-meta-fg` 深色（避免白字看不清）；UI 名称经 `displaySignName()` 将核心解析用的「（组N）」替换为具体机关名，不再出现不明所以的组号；标题页不显示顶部「稻妻·棋戏」装饰与底部版权小字；不再贴整卡，`scripts/generate-sign-cards.mjs` 与 `public/assets/official/signs/` 已退场；版权归米哈游所有，仅限本地学习与非商业复刻，公开分发需自行评估授权。
7. **界面流程**：主标题页 → 关卡选择页 → 全屏对局页三段式（`src/ui/app.ts` 的 `screen` 状态），不可直接跳过进入对局；对局页采用保卫萝卜式布局：**无下边栏**，顶部金币/机关数量（当前/上限）/波次/等级居中（无限模式波次胶囊仅显示「第 N 波」，不含「无限模式」文字）、右上角暂停、完整值血量由 `PixiRenderer.drawEndHp()` 绘于地图终点阵枢，仅第一轮准备阶段右下角显示「开始游戏」大按钮，后续轮次靠选签后自动开波；点击空安置点弹出 11 机关选择盘并吸附建造，点击已有棋子弹出纵向单列操作气泡（标题在上、操作按钮依次向下且等宽）并由 `src/render/rangePainter.ts` 显示醒目单层正圆攻击范围（元素色柔光填充 + 深色描边亮色边界 + 旋转高亮弧段，扇形机关另高亮实际生效扇面；关闭气泡或点击空地时清除选中）：风住尘香与驱斥提供「左转 90° / 右转 90°」按钮（`rotateTower(ctx, id, ±1)` 每次 ±π/2，朝向与击退/驱斥扇面、光幕、法阵预览同步；风住尘香扇形攻击须先用 `inFanSector()` 按朝向 ±0.45rad 过滤射程内敌人，敌人未进入扇面时不开火，手动集火目标也不能绕过扇面判定），其余机关仅铲除并返还 80% 奇术点；倍速循环 0.5/1/1.5/2/3；图鉴（`src/ui/codex.ts` + `ModalController.openCodex()` 按机关/敌人/灵妙签三选项卡切换，复用设置弹窗水平选项卡与滑动下划线/面板淡入过渡；机关卡片配官方透明棋子与数值明细，角落「查看关联灵签（N）」按 `resolveSignTarget()` 反查可作用该机关的灵妙签（含全局生效签）并切至灵签页筛选展示，敌人卡片配 `drawEnemyPreview()` 生成的当前矢量形象预览与护盾克制/关卡 BOSS，灵妙签沿用木牌卡片）、设置（通用/音效/对局三选项卡；显示敌人血量与终点完整值、战斗特效透明度 0~100 滑动条默认 100 且右侧显示数值、自动开始下一波时间 3~30 秒滑动条默认 5 秒并持久化到 `jgqt_auto_start_delay_v1`；对局信息归入「对局」选项卡，已选灵签两列等宽、由弹窗内容区统一滚动，无嵌套滚动条）收进右上角暂停弹窗；暂停菜单仅保留重新开始、图鉴、设置与退出对局（无继续按钮与调试按钮），调试面板由 `Ctrl+Shift+Q` 直接打开，可拖动（拖动与 resize 仅约束 `#debug-drag` 标题栏完整在屏内、允许其余区域出屏）、可折叠吸附最近屏幕边缘（3s 后降低折叠按钮透明度，点击按钮展开，拖动折叠按钮可改变吸附边与沿边位置）并可关闭且承载性能埋点，货币提供 +500/+5000/+10000 快捷加点，选签与刷怪改为打开图鉴样式的多选弹窗（打开即暂停游戏、确定后批量生效；底栏无「取消」，仅右下角「确定」按钮不占满行且无选择时禁用，选中卡片覆盖半透明暖橙蒙层与橙色描边并配 ✔ 角标（灵签/怪物一致），选中后才出现带图片与标题的已选清单、支持点居中 × 快速取消并悬浮显示完整灵签/敌人卡片预览，刷怪个数用 −/数字/+ 步进框放在底栏左下、默认 1；）；图鉴、调试多选与选择灵签弹窗的卡片各自等高（机关 `.codex-grid-tower` 256px、敌人 `.codex-grid` 200px、灵签 `.codex-grid-sign` 168px、选择灵签 `.choice-grid` 316px），机关描述与属性共用单一滚动区（`.codex-tower-detail`），怪物属性/天赋与灵签描述在卡片内独立滚动；悬浮提示统一由 `src/ui/tooltip.ts` 的 `TooltipController` 读取 `[data-tip]` 渲染，禁止浏览器默认 `title`；所有弹窗操作按钮固定在 `.modal-foot` 底栏、内容区独立滚动，对局信息与设置弹窗仅保留右上角关闭按钮、不放底部「返回」；灵签选签弹窗禁止点击遮罩关闭，必须显式选签、刷新或点击「跳过选签」；选择灵签弹窗头部显示当前奇术点，选签或跳过后按 `GameCore.autoStartDelay`（设置可配 3~30s，默认 5s）以 `GameCore.autoStartTimer` 倒计时自动开波：倒计时始终位于顶部状态栏内（`#countdown` 置于 `.gt-left`，不覆盖棋盘地图、不打破沉浸感），剩余高于 3s 显示常规横幅，剩余 3s 内在顶部栏切换为高对比橙红脉冲「即将开始」开始倒计时，倒计时不受倍速影响，波次结束须清空残留特效；短时提示 `#toast` 固定在屏幕下方居中；对局页返回选关调用 `GameCore.returnToMenu()`；**全局模式名统一为「无限模式」**，不得使用「肉鸽无限」「无尽挑战」等别称（含 UI、代码注释、文档与测试断言）；无限模式进入游戏与重新开始均由 `lifecycle.ts` 的 `pickEndlessStage()` 随机换图并避开上一局地图；左侧 `#sign-xp-bar` 只保留 38×280px 纯进度条（随经验由石灰渐变为鎏金并增强光环、无百分比与额外文字），悬浮提示显示 `当前/阈值` 进度值与说明；**控制抗性唯一入口**：所有冻结/禁锢/减速/击退必须经 `src/core/systems/control.ts` 的 `applyHardControl / applySlow / applyKnockback / tickControl`，禁止在 `combat.ts`/`reactions.ts` 直接写 `frozenTimer`、`bindTimer`、`slowFactor` 或路径回退；参数唯一事实来源为 `progression.json` 的 `endlessMode预留.controlResist`，普通敌人保持无硬控递减与减速/击退手感但硬控结束进入 `normalImmuneSec=0.3s` 短免控窗（禁止冻结/禁锢叠加与零间隔续杯），mini/major 分档按硬控阶梯 `[1,0.65,0.4,0.25,0.15]` 递减、硬控结束进入免控窗（禁止续杯）、减速多源按 0.5 衰减且受最低移速下限保护、击退按档位与连击衰减；major 档随波次 1/16/31 波增强至 0.35/0.25/0.15 并封顶（免控窗 2.5/3s、最低移速 0.65/0.70/0.75），剧情最终波 BOSS 以 `SpawnRequest.controlTier='major'` 标记而不改 `bossTier`；无限模式 40 波起错峰多首领（40 波 2 只、60 波 3 只，间隔 4s；多入口图按 `(basePath + i) % paths` 分流不同 `pathIndex`，单入口图仅错峰不分流，额外首领采用 `mini` 免疫档保留控制窗口），拒绝单个大怪免疫无上限增强；渲染层用琥珀色韧性弧与「韧性」文字表现免控窗、递减层数金点，弧前须 `moveTo` 起点；玩家完整值回复统一称「阵枢恢复」，唯一结算入口 `GameCore.restoreCoreHp()`（按 `coreRestore` Modifier 增量一次性结算、取整、满血不弹特效，阵枢处绿色单层扩散光环 +「阵枢恢复 +N」浮字），无限模式击杀首领回 1/2 点、`miao_3` 妙签·修缮机关即时回 5 点且不加上限，每波通关补血未启用；敌人生命回复称「回复生命」，丘丘萨满 `healAura` 出生即就绪，仅当自身或半径 120px（3 格）内敌军缺血时触发持续 5s 的高对比亮青绿单层正圆治疗光环（深色衬边 + 8 个「+」光点，受 `fxAlpha` 控制，禁止同心靶心），按 `healRatio * dt / healDuration` 逐帧均摊回复总计 20% 生命、不溢出、不复活、全员回满仍播满 5s，每秒弹绿色 `+N` 浮字，15s CD 从触发起算且无人缺血时保持就绪不空放，图鉴同步展示；`tickControl()` 对普通敌人与首领一律逐帧递减 `frozenTimer`/`bindTimer`（`decayTimer` 消浮点尾巴）并在硬控结束时开启免控窗，禁止出现永久定身；感电 DOT 到期清零 `dotDps`/`dotElement`、不继承过期 DPS，时长保持 `reactions.json` 的 `duration=4s`、跳伤读取 `tick=0.5s`；元素附着、蛰霆层数与 buff 与机关是否在场无关，拆除机关不清除；灵签·嗔雷 `ling_45` 与兴波 `ling_27` 禁止走「含禁锢 → 全局 `bindOnHit`」文本规则，嗔雷编译为 `behavior: thunderBind`（仅雷使巡行雷元素命中叠蛰霆，8 层禁锢 0.5s、叠签降层最低 2 层、10s 无命中清零，经 `applyHardControl` 统一入口）；调试面板首次打开先渲染再居中且全显（`#perf-panel` 保持与定时埋点一致的 5 行占位防高度跳动），拖动与 resize 仅约束 `#debug-drag` 标题栏完整在屏内、允许其余区域出屏，折叠/展开与重开恢复全显；`SignFlow` 与 `GameCore`/`SignSystem` 共享 `rules` 引用使 4 枚反应签随元素总开关即时入池，辅助机关签 `ling_60` 走独立 `collectSlowAdd`（`ling_25` 仅回点）、`ling_61` 按签值 30% 减速 8s、`ling_27` 按 `tags` 仅禁锢 `small` 敌人，剧情首领漏怪回退 `def.leakDamage`，`setRules()` 关闭元素玩法经 `clearControlState()` 清空全部控制态；**12 枚橙签强化态按官方签文复刻**：`ling_63/65/67/72/74` 的伤害倍率由 `combat.ts` 行为分支唯一结算并在 `signEffects.ts` 的 `BEHAVIOR_MULTIPLIER_EXCLUDE` 排除通用 `+N%` 解析（禁止双重乘算），液态火/冰雾/内在浪潮统一为 60Hz `RuntimeZone` 区域场（按 `ownerTowerId` / `followEnemyId` / 命中点去重，总量软上限 32、特效软上限 480，参与元素反应与护盾克制），风住尘香扇面与诡雷均按 AOE 对范围内每个受击敌人弹伤害数字，驱斥保持官方无伤害仅击退减速，`terrainBlocks` 仅对 `towers.json` 标记 `blockedByTerrain: true` 的实体弹道生效，云雷精通按 125/75 级作用于该塔常规攻击，集中机关每 5s 标记 15s 且跨机关按 `markSources` 分别计时叠加；**重负载渲染性能约定**：`MAX_ZONES=20`、`MAX_EFFECTS=180`（环形游标淘汰优先旧 `text`），区域场每跳特效限流 2，同敌 0.22s 跳伤合并为一个浮字（原始小数累加后取整，伤害逐跳结算不变，AOE 每敌仍各自弹字），护盾「盾」字 0.5s 节流，`PixiRenderer.text()` 缓存 `TextStyle` 实例并以深色描边替代 `dropShadow`、`enemyBodySprite()` 按原型/步态/朝向/体型/精英/首领/护盾色缓存身体纹理（512 LRU），DPR 上限 1.5，连续低 FPS 自动降档（低档 DPR=1、浮字 35、按帧奇偶跳过非关键特效）且与调试面板是否打开无关，调试面板 7 行性能埋点含重建/提交/浮字/纹理；`drawEffect()` 纯文字（伤害跳字/反应文字）分支严禁 `acquire()` Graphics（未入层的 Graphics 不会随 `releaseAll()` 回收，逐帧泄漏 GraphicsContext 与显存），仅在 `skill` / `reaction` / 其余矢量特效分支申请并 `addChild`，后端名称由 `backendLabel()` 映射为 `WebGL` / `WebGPU` / `Canvas` 而非裸枚举数值。
8. **技能与状态一致性**：技能选中预览与生效法阵必须共用 `GameCore.skillRadius()`；敌人形象一律使用 `src/render/enemyShapes.ts` 的纯 Pixi Graphics 矢量绘制（**不再使用 `public/assets/enemies/` 位图素材**，官方全身设计图仅作造型参考，合集见 `artifacts/official-enemy-designs.png` 与 `artifacts/official-art/`）：保留 Q 版体型与粗描边，按官方特征重绘 14 种敌人——丘丘人尖刺浅棕鬃毛/深棕长角/白面具橙印/草裙金护胫、弓手棕木大弓与金箭、萨满深青羽冠/骨面具青眼/白骨法杖、暴徒黑鬃红角/白火纹面具/巨型火斧、深渊法师黑鸟嘴面具双黄眼/红羽披/金边黑袍/元素法杖、遗迹守卫古铜圆头十字星独眼/橙符文肩块/蓝花枝、遗迹猎者星形核心/铜色尖翼刃、霜铠王冰角冰甲、岩盔王岩块肩甲与岩角、雷兜王紫鬃雷晶双弯角，4 种小首领按 `visualOf` 复用原型并带元素/岩晶变体，护盾元素色联动光效；`drawEnemyBody(g, e, frame, flipX, radius = e.radius)` 由 `GAIT` 参数驱动双腿前后交替与抬脚、双臂前后摆动：帧 0 正面站立（冻结/束缚/减速至停/原地待命）、帧 1/2 走路交替、帧 3/4 跑步交替，遗迹猎者飞行循环 0/1/2 三姿态振翼；`src/render/enemyPainter.ts` 的 `enemyPose()` 按渲染时钟、移速与路径方向驱动：水平路径交替跑步 3/4、垂直路径交替走路 1/2，同方向手脚交替，飞行原型循环三姿态悬浮，`enemyFlipX()` 对垂直正面帧不镜像，矢量步态默认面朝左，故水平向右行进时统一镜像、向左行进保留原朝向；体型分级由 `src/render/enemyPainter.ts` 的 `enemyVisualRadius()` 统一计算：`ENEMY_SIZE_SCALE` 按官方体型设定各敌人基准系数（丘丘人/弓手/萨满小、暴徒/深渊法师中、遗迹守卫/遗迹猎者大、三王最大），无限模式精英槽位 `e.elite` 再 ×1.15、小首领 `bossTier='mini'` ×1.10、大首领 `bossTier='major'` ×1.24；只放大渲染半径，逻辑 `radius` 与命中判定不变，光环/血条/护盾图标/元素附着/集火圈/技能预览圈均随视觉半径同步缩放；血条按 `y - visualRadius * 2.0` 避让头顶并数值化，7 种元素反应各有独立造型与图标；机关攻击特效统一在 `src/render/combatFx.ts` 按元素/机关绘制差异化表现（火=跳动火舌灼烧、雷=分叉电弧、冰=飘散冰雾与冰晶、水=透视水波纹与水流、风=绿色风痕、绊缚=麻绳捆缚、驱斥=光幕墙、诡雷=炸弹爆炸、玄名=向上增益箭头与八棱旋转符阵、善利=减半后的货币回吸与绿金旋转光环、震弩=金属火星），范围光圈按 2D 俯视角一律使用正圆、攻击特效需清晰醒目，**禁止使用同心靶心圆环、圆形枪口准星或任何线段/细索敌连线**（震弩不画破空线，玄名增益不画跨机关连线，改为受强化机关周围汇聚光点；PixiJS 8 中每次调用 `g.arc()` 前必须先 `moveTo` 到弧起点，否则会从棋盘坐标原点连出长斜线，滚雷能量团/风刃/风抗弧均须遵守）（玩家手动集火红圈属于 `focusPainter.ts` 的独立交互反馈，不受此限）；驱斥与修复灵签复用的绊缚/诡雷等长 CD 机关在 `cooldown > 0 && cooldownMax > 0` 时进入静默状态：棋子与图标统一灰化、收起生效扇面预览，中心绘制半透明黑色扇形（半径 15、alpha 0.55，从 12 点方向逆时针展开、随剩余冷却递减而收窄，满冷却时即整圆），**不显示倒计时文字与额外底圆**；强化态专属表现由 `src/render/combatFx.ts` 的 8 种 effect kinds（天降热焰弹/液态火铺开/霜灭矢双矢/冰雾释放/大风刃/水爆喷发/神霄雷/内在浪潮内爆）与 `src/render/zonePainter.ts` 的地面/附着区域场构成，经 `PixiRenderer.zoneLayer` 与 `setFxAlpha()` 联动透明度，天降热焰弹约 0.04s 落地与即时伤害对齐，全部弧段遵守弧前显式 `moveTo`，官方考据以 `assets/official-reference/10~12-*` 为准。
9. **验证节奏**：单一功能开发阶段只跑单元测试 `pnpm test`（必要时配 `pnpm typecheck`），不跑 build 与 Edge 全量测试；实施后须按 `jgqt-qa-loop` 新建独立 AI 测试角色 review 并迭代至可控，再同步知识库；全量验证（`pnpm typecheck` + `pnpm build` + `pnpm test` + `pnpm test:e2e`）留到用户确认提交信息后统一执行。
10. **确认类弹窗规范**：所有「确认/取消」型弹窗统一复用 `.modal-box.confirm-box`（`styles/modals.css`）与 `.modal-foot > .modal-actions`：取消按钮在左、确认按钮在右（主色 `.btn.primary`），两按钮等宽各占底栏一半（双列 `1fr 1fr`），弹窗背景使用项目主题色渐变（暖木/橙系 `#fff5dc → #ffe2ad`），标题水平居中、右上角仅保留 `✕` 关闭按钮，**不显示标题下与按钮上的分隔横线**；遮罩点击与关闭按钮语义为「取消」，确认动作须真正执行对应操作。新增确认弹窗时在 `ModalController` 中注册 `ModalKind` 并复用该样式，不得另起一套按钮排布或灰白背景。暂停弹窗无「继续」按钮，「↻ 重新开始」独占首行。
11. **提交与编码规范**：遵循 `docs/10-项目提交与编码规范.md` 与 `jgqt-commit-gate`。提交信息必须为 `<type>: <中文描述>`（如 `feat: 设置新增元素玩法总开关`），先按单个功能点拆分并输出待提交区提交信息，待用户明确确认后才跑全量验证并逐笔提交，不得自行提交；编码以阿里巴巴 Java 开发手册 / P3C（`https://github.com/alibaba/p3c/blob/master/README.md`）为基准，按文档中的 TypeScript 落地细则执行。
12. **文档分工与版本规划**：`docs/09-新版本优化与新增功能规格.md` **只用于新版本待办规划**，仅记录尚未实现的需求条目、目标、规则草案与验收标准，**禁止堆积已定稿或已实现的历史实现规格**。任何需求实现完成后，必须把已实现内容落入正式文档——数值/公式写入 `docs/02-数值与数据表.md`，机制、操作、代码落点与验证记录写入 `docs/08-玩法操作与测试说明.md`（第 2.5 节为 v2.0 正式归档），状态与知识库索引更新到 `README.md`——并从 `docs/09` 清除对应条目。`data/catalog/*.json` 仍是数据唯一事实来源，文档冲突时以 JSON 为准。
13. **静态资源与部署约定**：`vite.config.ts` 保持 `base: './'` 以兼容子路径部署（如 GitHub Pages 项目站点）。`public/` 下资源**禁止硬编码 `/assets/...` 绝对路径**，统一经 `src/shared/assetUrl.ts` 的 `assetUrl()` 拼接 `import.meta.env.BASE_URL`（涵盖音频清单、UI 图标、Pixi 纹理加载）；`index.html` 内联背景图使用相对路径 `assets/official/title-backdrop.jpg`。GitHub Pages 部署由 `.github/workflows/deploy.yml` 自动构建并发布 `dist`。Gitee Pages 已于 2024 年下线，不得再作为托管方案写入文档或方案。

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
