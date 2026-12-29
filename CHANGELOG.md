# 版本记录

> 版本号只写在一处：`main.ts` 的 `plugin.version`。从 2026-12-18 起，每次改动先在这里记一条，
> 再改版本号。格式：主版本（不兼容）· 次版本（功能 / 行为变化）· 修订（纯修正）。

## 未发布 · 2026-12-29（拆分 UI 结构：从 2129 行单文件到 uikit 库）

把第三方参考版（苹果天气风格 2.5.1）的 `lib/ui.ts` 拆成可复用的 UI 库 `lib/uikit/`。
那份文件里叠着两套界面：真正在跑的苹果风格只有 592 行，另有约 1100 行是已停用的旧界面。

- **新增 `lib/uikit/`（32 个 .ts，共 843 行）**
  - `style/` 16 段样式（base / hero / card / rain / alarm / aqi / hourly / icons / metrics /
    week / empty / foot / detail / error / motion / info）+ `index.ts` 按固定顺序拼接。
  - `cards/` 一张卡片一个文件：hero / rain / alarm / aqi / hourly / metrics / week。
  - `detail/` 五个二级详情页：alert / wind / rain / weather / aqi。
  - `util.ts` 纯工具（esc / 北京时间 / 天气码图标 / 蒲福风级 / UV 档位 / 概率完整性）。
  - `panel.ts` 只做装配，`index.ts` 是入口（`panelCss` / `panelMarkup` / `errorPanelMarkup`）。
- **逐字一致性有保证**：新增 `tools/uikit-verify.js`，用参考实现的编译产物当标准答案，
  对样式 + 5 组数据 × 2 个时刻的面板 HTML + 失败面板做逐字节比对，**19 项全过**。
- **死代码不进新库**：旧界面、参考里那两段未用样式、旧面板函数全部不搬。
- **主工程零改动**：`lib/ui.ts` / `main.ts` 原样保留，`uikit` 尚未接入，可以随时切回。

### 顺手堵掉一个门禁漏洞（重要）

`lib/uikit/` 是**子目录**，而门禁只扫 `dist/lib/*.js`（不递归）——实测把内联 SVG 塞进
`lib/uikit/cards/aqi.ts` 编译通过后，`verify_bundle.sh` **完全没检出**。已修：

- `tools/verify_bundle.sh`：运行时文件清单改用 `find dist -name '*.js'` 递归收集，
  四处 grep（原生 IO / 动态 require / process·eval / 内联 SVG）与语言检查同步改递归。
- `selfcheck.js`：`[8] 合规` 组改递归收集 `dist/lib/**`；
  require 白名单从「只认 `./` 开头」改为**按解析后的真实路径判断**（必须落在本包内且文件存在），
  并先剥注释再扫（避免文档里的示例代码误报）。
- 双向实测：合法嵌套（`../../core`）放行；越界（`../../../../etc/passwd`）被拦；
  内联 SVG 注入子目录后 `verify_bundle` 报 WARN；恢复后 84 项全绿。
- `tsconfig.json` 的 `include` 从 `lib/*.ts` 改为 `lib/**/*.ts`。

### 复验

`node tools/uikit-verify.js --ref=<参考>` → 19 项全过（逐字一致）；
`bash tools/verify_bundle.sh` → `VERIFY OK`（递归扫到 42 个 .js）；
selfcheck 84 项 · 回归 21/21 · review-tests 30 项 · lifecycle-tests 4 项 · weekly-tests 21 项。

## 未发布 · 2026-12-26（搜罗结果完整归档 + 过渡版预览）

按产品负责人要求，把整场对话搜来的改进参考全部整理进 `docs/12-无限发散-项目全景思考.md`：
新增「十六、第三轮搜罗补遗」与「十七、参考来源」（累计 46 条外部链接），
补齐香港天文台「我的天文台」、日本 Weathernews、iOS 27 / Google Weather 改版、
Chromium 108 的 CSS 嵌套与 `color-mix` 静默失效交叉证据、学校应急沟通边界、
POD/FAR/CSI/Brier 检验公式、以及 8 个 Open-Meteo 接口的实测决策表。

同时重新生成 `预览产物/` 的今日/次日 HTML 与 2 倍图 PNG，并标注为**过渡版**
（后续大范围推倒迭代，方向见 `docs/12`）。

## 未发布 · 2026-12-26（视觉大迭代：天气 App 风格）

产品负责人要求「全世界最好看的 UI」，方向沿用已拍板的天气 App 风格。
只改 `lib/ui.ts` / 审计基准选择器 / 预览产物，未动运行时算法、取数与生命周期。

- **签名 Hero**：随天气切换的实色天空背景（晴金 / 雨蓝 / 雷雨靛 / 阴灰 / 雾蓝 / 多云蓝，
  全写死色值，Chromium 108 安全）、顶部天空色带、白色天气图标（对比度 ≥7:1）、
  白色磨砂「决策胶囊」、十颗雨点概率条（与宣传片视觉语言一致）。
- **卡片与质感**：更大圆角、柔和阴影、半透明白边、圆形 ⟳ 按钮；浮动按钮同步新蓝调。
- **更多天气进原生 `<details>`**：气温/体感、湿度、空气质量、未来 7 天全部接上真实数据，
  默认收起保持「一屏不滚动」，展开不占任何 DOM 订阅（0 新增事件监听）。
- **多条预警紧凑化**：只置顶最高级别一条 + 「另有 N 条」，其余列一行；正文可展开；
  保留「范围未核实」「转述中国气象局」必要说明。
- **审计基准同步**：`crp-banner` → `crp-hero`（`selfcheck.js` / `tools/audit-panel.js`）。

### 改前 / 改后视觉证据

- Before：`/tmp/ui-before.png`（1536×2028，改前同一 fixture）
- After：`预览产物/展开页-今日.html` 与 `/tmp/ui-after.png`（1536×2028）
- 有雨 fixture：`PASS 20 / WARN 0 / FAIL 0`
- 真实无雨 + 2 条预警：`PASS 18 / WARN 2 / FAIL 0`

### 复验

`bash tools/verify_bundle.sh` → `VERIFY OK`；selfcheck 84 项（0 提醒）· 回归 21/21 ·
review-tests 30 项 · lifecycle-tests 4 项 · weekly-tests 21 项。
版本号仍是 **2.3.0**（未改运行时行为，仅视觉）。

## 未发布 · 2026-12-26（深度思考档案 docs/12，不改代码）

产品负责人睡前委托「数不尽的思考」，整理成 `docs/12-无限发散-项目全景思考.md`（两轮、约 33K 字）：
12 个天气产品与 5 类设计范式、3 套信息架构 + 1 个「按决策组织」的第四方案、
天气 App 风格的三种落地强度与已算对比度的配色草案、31 个已取字段的精确账单、
DIN 1450 的 2–3 米可读性推算、概率沟通研究、一体机交互、数据层外延、工程演化、反模式与假设清单。

第二轮实测补遗：Chromium 108 的 CSS 嵌套禁区、字体落点、图标对比度全扫（发现 1 处 2.65:1）、
指标排布几何上限、UV/AQI 对齐缺口、蒲福风级/WHO UV/国标 AQI 断点、
`/v1/archive-api` 观测真值闭环可行性、以及 2026-12-26 真实一天的数据画像。

> 本轮只写思考文档与文档地图，未改任何运行时代码。门禁 `VERIFY OK`。

## 未发布 · 2026-12-26（数据层：7 天预报 + 空气质量）

界面布局仍待产品负责人拍板；本轮先落地**数据层**，不动任何界面、不改 `core.ts` / `wording.ts`。

- **新增 `lib/weekly.ts`**（独立模块）：`buildOutlook()` 从 7 天原始预报产出逐日展望
  （天气码、气温、日最大概率、日雨量、最大阵风、UV、趋势一句话）；
  `buildAirQuality()` / `aqiLevel()` 从空气质量接口产出当前 AQI、PM2.5/PM10、逐日均值与建议。
  趋势只说概率与雨量、**不报具体时刻**（3 天外起止时刻不可靠）。
- **配置**：`plugin.config.json` 与 `lib/config.ts` 新增 `forecast_days: 7`、`air_quality_enabled: true`。
- **`lib/net.ts`**：
  - `HOURLY_VARS` / `DAILY_VARS` 扩到 15 + 12 个字段，`forecast_days` 读配置（封顶 16）。
  - **核心字段与扩展字段分离**：`validate()` / `validateMulti()` / `aggregateMultiModel()` 只把核心字段当硬门槛，
    扩展字段缺失只跳过该列，**老缓存（3 天 8 字段）与老多模式 fixture 照常可用**。
  - 扩展聚合口径：阵风 / UV 取两家较大值（保守取风险高的一侧，且 UV 只有 GFS 有时自动退化为取 GFS），
    风向与逐日天气码取主模型，其余均值 / 中位。
  - 新增独立 `fetchAirQuality()`：走 `air-quality-api.open-meteo.com`，独立 15 秒超时 + 一次重试，
    失败返回 null，**绝不影响降水主流程**。
- **`main.ts`**：接入 `outlook` / `airQuality` 两条独立失败域，与降水、预警并列；
  刷新Cached、定时轮询、⟳ 手动刷新都会更新；空气质量 20 分钟去重、并发单飞、生命周期号防串入。
- **`lib/types.ts`**：`PanelData` 增加 `outlook` / `airQuality` / `airNote` 可选字段（向后兼容）。
- **新增 `tools/weekly-tests.js`**（21 项，离线行为测试），已纳入 `tools/verify_bundle.sh`。

### 实测（2026-12-26）

- 真实 7 天多模式（`ecmwf_ifs025,gfs_seamless`）：168 小时 / 7 天，30.9 KB，聚合成功；
  UV 与能见度 ECMWF 整列 null、GFS 168/168，聚合后 168/168 有值（自动退化取 GFS）。
- 真实空气质量：当前 AQI 73「良」、PM2.5 40.4、逐日均值 5 天（后两天缺测，不显示成 0）。
- 老缓存（3 天核心字段）：`validate()` 仍为 true，只产 1 天展望，不造数据。

### 复验

`bash tools/verify_bundle.sh` → `VERIFY OK`；selfcheck 84 项 · 回归 21/21 ·
review-tests 30 项 · lifecycle-tests 4 项 · weekly-tests 21 项；排版审计 `PASS 20 / WARN 0 / FAIL 0`。

> 版本号仍是 **2.3.0**（界面未改，待布局拍板后一并升版）。

## 未发布 · 2026-12-26（HANDOFF / README 加注：交接文本不是当前规矩）

产品负责人指出：`HANDOFF.md` 是**交接文本**，可以适当改；此前我把它当不可动的基线，被自己的约束绊住了。

- **`HANDOFF.md`**：开头加「这份文件现在怎么看」，逐条说明哪些旧要求已不拦路
  （Git 身份、临时冻结、对拍、产物入库、tsc 版本、视觉不改、B-1/STATIC FAIL 编号）；
  身份那句与 §9 就地加注。**原文 0 行被删**，只加注。
  仍然有效的保留：真实贡献归属不许改写、写完要人工测试、如实报告未验证项、AI 参与要标明。
- **`README.md`**：标题与说明从「人工基线，请勿改写」改为「2026-12-13 的历史记录」，
  并写明「不是当前规矩」，需要时可以加注。
- **`AGENTS.md` 文档地图 / `docs/09`**：「不得改写」「保留不动」改为「历史记录，原文保留不删改，
  不是当前规矩」——这两句正是此前绊住判断的地方。

> 结论：拿 HANDOFF / README 当历史读，拿 `AGENTS.md` 当规矩读。

## 未发布 · 2026-12-26（唯一死红线 = 公告栏宿主相关）

按产品负责人要求：**唯一死红线是公告栏相关的**，其余一律不限制迭代。
判断标准只有一条：做错这件事，公告栏方验收会打回吗？会 → 机器拦；不会 → 只提醒。

### 死红线（4 条，全部与公告栏宿主相关）

1. **不得改动公告栏宿主与主程序**（本轮新增，门禁已加）——宿主程序、`rain_forecast.py`、
   SDK 声明一律不许读写。装机 = 把 `dist-pack/` 拷进宿主插件目录，那一步由人做且要宿主开发者同意。
   门禁拦「宿主/主程序路径 + 写操作」同现的脚本（剥掉注释后查，注释里提到路径不算）。
2. **零原生 IO**——`fs`/`os`/`path`/`dns`/`child_process` 禁用；持久化只走 `anno.storage`；
   运行时 `require` 只允许 `./` 内部模块、`../plugin.config.json`、`https`。
3. **公告页不能执行脚本**——无 `<script>`、无内联 `on*=`、不用元素级 `querySelector`。
4. **语法底线**——`tools/build.sh` 退出码必须为 0（strict 全开、零 `@ts-nocheck`/`@ts-ignore`/`any`）。

### 降级为提醒（不限制迭代）

`selfcheck.js` 从 38 条硬断言降到 **18 条**（其余 63 条改为 `warn()`）：
算法形状、文案、版式、配置取值、模型名、多模式融合口径、预警筛选、缓存留证细节全部只提醒。

`tools/verify_bundle.sh` 的 7 处 ERROR 只剩死红线与构建失败；降级为 WARN 的有：
内联 SVG、bi 图标、配置模块导入、产物是否入库、MANIFEST md5、语言检查、顶部 ✕、`panelScale`。

`tools/build.sh`：tsc 版本硬校验降级为提醒，换版本照常编译（实测假 5.4.5 → WARN + BUILD OK + exit 0）。

### 已删除的旧要求（不要照着做）

- ~~「改算法要与 `rain_forecast.py` 对拍 0 差异」~~——仓库里没有那个文件，无法执行。
- ~~「编译产物不能进 Git」~~——仓库约定，不是验收红线。
- ~~「tsc 版本必须是 5.9.3」~~——降级为提醒。
- `docs/02` 里「已删除（别再改回来）」的版式条目改为「曾经删除，是设计口味，想改回来随时可以」。

### 文档同步

`AGENTS.md` §12 重写为「唯一死红线」+ §12.2「不是红线」+ §12.3「门禁分工表」；
`docs/01` / `02` / `04` / `05` / `06` / `09` / `11` 同步去掉把功能说成红线的地方。

### 双向有效性实测（不靠推论）

| 注入的改动 | 期望 | 实测 |
|---|---|---|
| `buildDays` 只产 1 天（改算法） | 只提醒 | `! 切成今日/次日两天` · **exit 0** |
| 改版式类名（`crp-banner`/`crp-card`） | 只提醒 | 2 条 `!` · **exit 0** |
| 换 tsc 版本（假 5.4.5） | 只提醒 | `WARN: tsc 版本不是 5.9.3` + `BUILD OK` · **exit 0** |
| **内联 `onclick`** | 必须失败 | `✗ 没有内联 onclick` · **exit 1** |
| **运行时 `require("fs")`** | 必须失败 | 4 条断言拦下 · **exit 1** |
| **脚本写宿主插件目录** | 必须失败 | `ERROR: 发现会写到宿主 / 主程序的脚本` · **exit 1** |

### 复验（实跑）

- `bash tools/verify_bundle.sh` → 末行 `VERIFY OK`（exit 0）
- `node selfcheck.js` → 全部通过 84 项（18 硬 + 63 提醒）· 回归 21/21 · review-tests 30 项 · lifecycle-tests 4 项
- 排版审计 → `PASS 20 / WARN 0 / FAIL 0`
- 运行时源码 0 处类型兜底；`tools/pack.sh` 等工具脚本测试后已恢复原样

> 版本号仍是 **2.3.0**（本轮只改门禁分级与文档，未改插件运行时行为）。

## 未发布 · 2026-12-26（红线瘦身：只留公告栏验收 + 语法）

按产品负责人要求：**只保留公告栏方验收与语法两类硬红线**，功能口径全部从「红线」降为「改前告知」。
起因：约束散在 6 个文件里且互相矛盾，AI 常因照着失效或错误的红线做而走歪。

### 硬红线（现在只有这些）

1. 零原生 IO（`fs` / `os` / `path` / `dns` / `child_process` 禁用；持久化只走 `anno.storage`）
2. 公告页不能执行脚本（无 `<script>` / 无内联 `on*=` / 不用元素级 `querySelector`）
3. 语法底线：`tools/build.sh` 退出码必须为 0（tsc 5.9.3、strict 全开、零类型兜底）

### 降级为「改之前告诉我一声」

- **气象口径（`core.ts` / `wording.ts`）不再是红线**。旧文档要求「与 `rain_forecast.py` 对拍 0 差异」，
  但仓库里没有那个文件——这条无法执行，AI 常因此卡住或凭空造文件。
- 「三条硬规矩」（按钮/横幅/图标同一天等）、版式/字号/配色、新增数据、数据来源与模型：同上。

### 机器门禁的严重级别（代码已改）

- **FAIL（拦路）**：公告栏验收红线、语法与类型、缺测不被当成无雨、持久化只走 `anno.storage`、
  排版可读性（文字被裁 / 面板跑出视口 / 脚本痕迹）。
- **WARN（只提醒，退出码仍 0）**：把当前设计钉死的快照——
  - `selfcheck.js`：新增 `warn()` 通道；6 条界面快照（`cr-ico`/`cr-title`/`cr-time`/`crp-banner`/
    `crp-card`/`crp-strip`/24 根柱/`crp-info`）降级，汇总行带出提醒数。
  - `tools/audit-panel.js`：8 条行数上限全部 `FAIL` → `WARN`；必存选择器缺失 `ERROR` → `WARN`；
    `.crp-body` 缺失 `ERROR` → `WARN`。排版质量（溢出/重叠/对比度）与脚本痕迹仍是 FAIL。
  - `tools/verify_bundle.sh`：顶部 ✕ 与 `panelScale`/`applyScale` 两条从 `exit 1` 降为 WARN；
    内联 SVG 与 bi 图标两条保持硬拦截。

### 文档同步

- `AGENTS.md`：§12 重写为「两类硬红线 + 语法底线」，新增 §12.1「不是红线，但改之前要告诉我一声」，
  并写明门禁的 FAIL/WARN 分工；订正 §15 里无日期的历史数字（83/22 → 标注现行 84/21）。
- `docs/01` / `docs/02` / `docs/04` / `docs/09` / `docs/11`：算法口径相关表述统一改为「改前告知」。
- `docs/班级降水预报-算法准确率提升Agent文档.md`：加抬头说明它是主程序文档、
  引用的 11 个文件在本仓库全都不存在、§6/§7 无法照做，避免 AI 因此卡住。

### 双向有效性实测（不靠推论）

| 注入的违规 | 期望 | 实测 |
|---|---|---|
| 去掉 `crp-strip` 标记 | 只提醒，退出码 0 | `! 面板含另一日摘要条（设计快照）` · exit 0 |
| 去掉 `class="crp-col"` | 只提醒，退出码 0 | `! 主图：…（设计快照）→ 柱数=0` · exit 0 |
| 面板字号改 22px + 改 `crp-chip` 类名 | 审计 WARN，退出码 0 | 5 条 WARN · 退出码 1（另有 `.crp-body` 纵向滚动 FAIL，属排版质量，不在降级范围） |
| **注入内联 `onclick`** | 必须失败 | `✗ 没有内联 onclick 等事件属性` · **exit 1** |
| **运行时引入 `fs`** | 必须失败 | 4 条断言拦下（零原生 IO / 只用 https / require 白名单）· **exit 1** |
| **注入 `<script>`** | 审计必须 FAIL | `[FAIL] 原文件含脚本痕迹` · **exit 1** |

### 复验（实跑）

- `bash tools/verify_bundle.sh` → 末行 `VERIFY OK`（退出码 0）
- `node selfcheck.js` → 全部通过 84 项 · 回归 21/21 · review-tests 30 项 · lifecycle-tests 4 项
- `node tools/audit-panel.js --browser=/usr/bin/google-chrome` → `PASS 20 / WARN 0 / FAIL 0`
- 语法底线：`main.ts` + `lib/*.ts` 共 0 处 `@ts-nocheck` / `@ts-ignore` / `as unknown as` / `any`

> 版本号仍是 **2.3.0**（本轮只改门禁分级与文档，未改插件运行时行为）。

## 未发布 · 2026-12-26（仅文档，版本号仍为 2.3.0）

天气预报大迭代的**可行性评估**，不写功能代码，代码 / 配置 / 版本号一律未动。

- **新增 `docs/11-天气预报大迭代可行性评估.md`**：7 天预报、空气质量、天气 App 风格视觉的
  实测结论；改动必须同步的硬编码清单；面板布局与浮动按钮的待定方向；10 条风险与未决。
- **订正过期结论**（`docs/05`、`docs/06`）：「本机没有 Edge、排版审计未实跑」已过期——
  本机有 `/usr/bin/google-chrome`（151.0.7922.108），`tools/audit-panel.js --browser=` 实测
  `PASS 20 / WARN 0 / FAIL 0`。后续 UI 改版可做「改前 / 改后」截图 + 客观排版审计。
- **`AGENTS.md`**：文档地图加 `docs/11`；第 17 节新增 2 条开放项（面板布局待产品负责人拍板、
  更多接口源待公告栏方定规范），开放项由 3 条改记为 5 条；第 18 节补两条实测风险
  （宿主 Chromium 108 不支持 `color-mix()` / `text-wrap: balance`；紫外线与能见度只有 GFS 一家、
  空气质量 7 天请求的后两天全天缺测）。

### 本轮实测（联网 + 本机实跑）

- `forecast_days=7` 可用（168 小时 / 7 天 daily），16 为上限，17 报 HTTP 400；
  7 天全字段多模式响应 23.9 KB（现状 3 天 7.5 KB，3.20 倍），远低于 1 MB 上限；
  延迟 6.38 / 1.41 / 6.41 s，与现状 3 天同档。
- 紫外线（`uv_index` / `uv_index_max`）与能见度（`visibility`）：**ECMWF 整列 null，只有 GFS 有**；
  云量 / 阵风 / 风向 / 气压 / 逐日降水小时数两家都有。
- 空气质量接口（`air-quality-api.open-meteo.com`）可用，`pm2_5` / `pm10` / `us_aqi` /
  `european_aqi` / `uv_index`；请求 7 天时**后两天全天缺测**。
- 公告页字体快照（2078 码位）cmap 解析 + 官方 CSS 交叉核对：**59 个候选天气图标全部命中**。
- `bash tools/verify_bundle.sh` → 末行 `VERIFY OK`（改动前后各跑一次，均绿）。

### 未验证（如实保留）

- 真机触摸 / 2–3 米可读性 / 面板排版 / 10 分钟自动关闭（需并进内置版本后一体机复测）
- 真机内核下的 CSS 表现：本机 Chrome 151 与宿主 Chromium 108 能力不同，
  `color-mix()` / `text-wrap: balance` 的真机失效只能真机确认
- 与 `rain_forecast.py` 对拍（仓库没有该文件）
- 7 天与空气质量只有 2026-12-26 单次真实响应样本，跨日 / 极端天气样本未取

## 2.3.0 · 2026-12-19

2026-12-15 严格静态审查整改（`HANDOFF.md` 顶部要求，STATIC FAIL → 整改完成）。

- **工程基线（批次 A）**：严格类型检查 107 → 0，`any` 73 → 0；删除 `lib/globals.d.ts`；
  源码树不再跟踪 `main.js` / `lib/*.js`，构建统一走 `tools/build.sh` → `dist/`，交付走 `tools/pack.sh` → `dist-pack/`；
  `verify_bundle.sh` 重写（tsc 5.9.3 硬校验、完整失败输出、未跟踪文件密钥扫描、MANIFEST md5 校验）。
- **数据正确性（批次 B）**：缺测不再当 0（L-1）、天气码 9999、时间格式校验、毛毛雨判定、阈值读配置、
  次日选段/现在线/文案修正；新增 `tools/review-tests.js`（30 项）。
- **生命周期与并发（批次 C）**：异步卸载遮罩残留（L-2）、首次取数失败按钮（L-3）、
  预警缓存 TTL 与并发（L-4/L-5/L-6）、生命周期号（L-17）、自动关闭定时器（L-18）、CQ-5；
  新增 `tools/lifecycle-tests.js`（4 项假宿主竞态测试）。
- **配置、预算、自检与工具（批次 E）**：阈值由 `forecast_mode` 唯一决定（JSON 删掉阈值键）、
  `staleHours` 接入、请求预算修正、自检去掉 home 缓存依赖并改 84 项、回归改行为测试 21 项、
  `audit-panel.js` 浏览器路径参数化 + 审计前用 fixture 重生成、关键选择器缺失报 ERROR、
  预览复用主程序纯函数并支持离线 fixture、MANIFEST md5 脚本生成/校验、版本号单一来源。
- **注释与文档（批次 F / G）**：订正过期注释、清理补丁日志体（保留必留约束注释）、
  同步 AGENTS / docs / MANIFEST，新增本 CHANGELOG，README 顶部加 AI 参与开发声明块（原文未改）。

### 验证（实跑）

- `bash tools/build.sh` → `BUILD OK · Version 5.9.3 · 9 个 lib 模块 → dist/`
- `node selfcheck.js` → 全部通过 84 项
- `node tools/selfcheck-regressions.js` → 21 / 21
- `node tools/review-tests.js` → 30 项
- `node tools/lifecycle-tests.js` → 4 项
- `bash tools/verify_bundle.sh` → `VERIFY OK`

### 未验证（如实保留）

- 真机触摸 / 2–3 米可读性 / 面板排版 / 10 分钟自动关闭
- 宿主完整构建与宿主根 `tsc --noEmit`
- 排版审计无头浏览器渲染（本机没有 Edge）
- Open-Meteo / NMC 真实响应与预警真实样本
- 与 `rain_forecast.py` 对拍（仓库没有该文件）
- 宿主是否复用同一模块实例（L-17 为防御性实现）

## 2.2.0 · 2026-12-13

2026-12-13 第五轮整改后的基线版本（图标、门禁加固、逐项复验），见 `HANDOFF.md`。
