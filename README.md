# class-rain · 班级降水预报（公告栏插件）

海口市第四中学高中部的电子公告栏插件：公告页右上角一个浮动按钮，点开是竖版降水详情面板
（今日/次日、逐小时柱状图、下雨时段、气象预警、数据说明）。

数据**由插件自己联网取、自己算**，不依赖 `rain_forecast.py`，教室机不需要装 Python。

---

## 一、当前状态（2026-12-10 核对）

| 项 | 值 | 证据 |
|---|---|---|
| 代码版本 | `main.ts` / `selfcheck.js` / `plugin.config.json` / `lib/net.js` / `lib/ui.js` 2026-12-10；`lib/history.js` / `lib/obs.js` / `tools/accuracy_report.js` 2026-12-10（R0）；`lib/core.js` 12-03、`lib/wording.js` 12-06、`lib/alarm.js` 12-06 | 文件 mtime |
| 自检 | **72 项，全部通过**（R0/R5 + 数据说明收口） | `node selfcheck.js` |
| 数据说明 | 已重写为 4 节：保留原「免责声明」，重写数据来源 / 降水与雷阵雨 / 准确度 | 见 `docs/06` |
| 外部依赖 | **零 npm 依赖**，只用 Node 内置 `fs / path / os / https / dns` | `grep require(` |
| 图片资源 | **无**（2026-12-06 起不再用校徽/书法校名图） | 代码中 0 处 `assets/` 引用 |
| 部署渠道 | 仅 **dev** 渠道可加载外部插件 | 构建期硬限制，见 `docs/05` |
| 未验证 | 触摸手感、教室远距离可读性、nmc 预警真网稳定性 | 需人眼/手指 |
| 已知拦路虎 | app.asar 已内置混淆版 class-rain，外部同 ID 副本会 `duplicate-id` 被拒 | 见 `docs/06` P1-4 |

> ✅ **装之前必读（2026-12-10 已补齐）**：入口产物 `main.js` 已编译好（与 `dist/main.js` 一致），
> `tsconfig.json` 也已补上（标准流程 `node "$K/tools/typescript/bin/tsc" -p tsconfig.json` 即可）。
> 加载器只认 `<插件目录>/main.js`；若重新编译，记得把 `dist/main.js` 拷回包根目录、与 `lib/` 同层。

---

## 二、30 秒上手

```bash
K="/media/iflytek/用户盘/anno-plugin-devkit"
PKG="/media/iflytek/用户盘/anno-plugin-devkit/workspace/压缩文件"   # 本包实际位置

# 1) 编译入口（用套件自带的 tsc，零 npm；本包已有 tsconfig.json，走标准流程）
cd "$PKG"
node "$K/tools/typescript/bin/tsc" -p tsconfig.json
cp dist/main.js main.js

# 2) 自检（不启窗口，安全）
node "$PKG/selfcheck.js"        # 期望：72 / 72 全部通过

# 3) 装到 DevKit（目录名必须等于插件 id）
mkdir -p "$K/workspace/plugins/class-rain"
cp -r main.js lib plugin.config.json "$K/workspace/plugins/class-rain/"

# 4) 启动（必须用套件自带脚本）
bash "$K/scripts/start-dev.sh"

# 5) 看日志（至少有五行带 class-rain：身份 / 初始化 / 取数 / 挂载 / 面板打开）
grep class-rain "$K/data/logs/app.log" | tail
```

日志期望：`初始化` → `取数成功` → `摘要条已挂载 pageGeneration=N` → （点开时）`面板已打开`。

> 编译产物 `dist/main.js` 必须和 `lib/` 放在**同一层**（`main.js` 里是 `require("./lib/core.js")`）。
> 当前版本是 `2.1.1`。启动日志会打印“插件身份：id=... version=...”。

> ⚠️ 别把开发验证当正式上线：app.asar 里已有内置同名 `class-rain`。
> 外部同 id 会被 `duplicate-id` 拒绝；临时改成 `class-rain-dev` 只能证明新代码能跑，
> 不是交付方案。正式上线必须由开发者把这份源码合进内置版本，或给专用开发构建。
> 排障第一步：看日志里的 `id` 和 `version`，确认不是内置旧插件。

---

## 三、目录结构

```
压缩文件/
├── main.ts                 入口：生命周期 / 挂载 / 点击 / 定时刷新（约 780 行）
├── selfcheck.js            自检 72 项，不启窗口（272 行）
├── tsconfig.json           编译配置（target ES2020 / module commonjs / outDir dist）
├── plugin.config.json      配置（学校、坐标、阈值、模型、刷新）
├── lib/
│   ├── core.js             算法：分段 / 分级 / 对流 / 概率校准（677 行，与主程序逐条对齐）
│   ├── wording.js          文案：横幅大字、按钮短语、模型名、起报时间（约 493 行）
│   ├── net.js              取数：HTTPS 直连 + 公共 DNS 直连，两路并发 + 多轮退避 + 缓存（含 R5 多模式融合，509 行）
│   ├── history.js          新增（R0）：预报历史记录 + 观测回填落地（幂等、滚动 45 天，172 行）
│   ├── obs.js              新增（R0）：Open-Meteo Archive API 真观测取数（失败静默，79 行）
│   ├── ui.js               界面：纯静态 HTML/CSS，按钮 + 面板 + 数据说明（约 952 行）
│   └── alarm.js            气象预警：nmc 三道关筛选（266 行）
├── tools/
│   └── accuracy_report.js  新增（R0）：POD / FAR / CSI / Brier / 可靠性表评分脚本
├── main.js                 编译产物（与 dist/main.js 一致；加载器只认它，必须与 lib/ 同层）
├── dist/main.js            tsc 产物（未改动时与 main.js 逐字节相同）
├── HANDOFF.md              【原有】任务书：精简用户说明文案 + 关于按钮图标（已于 2026-12-10 完成，见 docs/06 第四节）
├── 交接说明.md              【原有】指向 HANDOFF.md
├── 提示词模板.md            【新】给非程序员的说话模板（主程序 A 块 + 插件 B 块，2026-12-10 按现状重写）
├── README.md               ← 本文件（新整理）
└── docs/                   ← 本次从项目历史整理进来
    ├── 01-架构与数据流.md
    ├── 02-界面规格.md
    ├── 03-开发史与决策.md
    ├── 04-SDK约束与踩坑.md
    ├── 05-验证与部署.md
    ├── 06-已知问题与待办.md
    ├── 07-数据说明技术事实.md
    ├── 班级降水预报-算法准确率提升Agent文档.md   ★ 唯一现行版本（算法路线图 R0→R7）
    └── 历史原件/            旧文档归档（只作溯源；每份开头有「过时说明」标明哪些部分仍有效）
```

**铁律**：公告页不能执行脚本。只出静态 HTML/CSS，交互一律 `addEventListener` 绑 id，
禁止 `onclick=""`，禁止元素级 `querySelector`（SDK v1 缺陷）。

---

## 四、配置（`plugin.config.json`）

| 字段 | 当前值 | 说明 |
|---|---|---|
| `school` | 海口市第四中学高中部 | 面板标题 |
| `latitude` / `longitude` | 20.0293 / 110.3711 | 取数坐标（美兰区） |
| `timezone` | Asia/Shanghai | 取数时区；界面时间另按 UTC+8 计算 |
| `forecast_mode` | conservative | 阈值档：conservative 40/70 · standard 30/60 · sensitive 25/50 |
| `watch_threshold` / `alert_threshold` | 40 / 70 | 关注线 / 警戒线（%） |
| `thunder_cape` | 800 | 雷雨判定的 CAPE 阈值（J/kg） |
| `short_heavy_mmh` | 20 | 短时强降水口径（mm/h，中国气象局口径） |
| `school_hours` | 三段 | 在校时段，供柱状图底带与「在校时段」判定 |
| `refresh_minutes` | 30 | 自动刷新间隔（分钟） |
| `fetch_timeout_seconds` | 6 | 单次请求超时 |
| `fetch_retry_seconds` | 120 | 取数重试总预算 |
| `forecast_model` | ecmwf_ifs025 | **固定主模型**：页脚写的名字与实际数字对得上 |
| `forecast_model_fallback` | best_match | 主模型连续取不到时的兜底 |
| `forecast_models` | ecmwf_ifs025,gfs_seamless | **多模式融合（R5，已开启）**：两家概率取平均、雨量取中位；留空 = 只走固定 ECMWF 单模型 |
| `model_fallback_after_seconds` | 15 | 多久不回退 |
| `barWidth` / `barHeight` | 240 / 68 | 右上角浮动按钮尺寸（px） |
| `viewportWidth` | 768 | 公告页 CSS 视口宽（主进程读不到 `window`，用它算字数预算） |
| `staleHours` | 6 | 缓存超过几小时判为过期 |

以下字段**未写进本配置文件**，走 `main.ts` 的 `DEFAULTS`（需要改时再显式写进去）：

| 字段 | 代码默认 | 说明 |
|---|---|---|
| `alarm_enabled` / `alarm_province` / `alarm_city` / `alarm_district` | true / 海南 / 海口 / 美兰 | 预警三道关 |
| `alarm_detail` | true | 是否显示预警正文（正文仍抓，用于判范围） |
| `alarm_cache_minutes` | 180 | 预警缓存有效期 |

---

## 五、数据从哪来

| 环节 | 实现 |
|---|---|
| 逐小时数据 | Open-Meteo `/v1/forecast`，未来 3 天：降水量、降水概率、天气码、气温、体感、湿度、风速、CAPE |
| 模型 | 已开启三家融合：**ECMWF IFS 0.25° / NOAA GFS / DWD ICON**；三家都取不到先退回 ECMWF，再退回 `best_match`，页脚照实写实际模型 |
| 多模式融合 | 概率取两家平均、雨量取中位、天气码多数票；`forecast_models` 留空即可退回单 ECMWF |
| 历史与观测 | 每次取数把未来小时预报记入 `~/.class_rain_forecast_plugin_history.json`；每 6 小时用 Archive API 回填过去 72~24 小时真观测，供 `tools/accuracy_report.js` 评分 |
| 体感 | 优先接口官方值；缺失时用气温+湿度+风速按表观温度公式现算 |
| 缓存 | `~/.class_rain_forecast_plugin_cache.json`（`cache_version: 1`），超 6 小时判过期 |
| 气象预警 | 中央气象台公开接口，三道关：本地台 + 现象相关 + 影响范围覆盖美兰区 |
| 预警失败 | 静默保留上次结果，界面注明「显示的是上次预警（HH:MM）」，绝不影响降水部分 |

**口径的唯一权威**是主程序 `班级降水预报/docs/03-预测逻辑.md`；本插件是它的移植实现。
改 `lib/core.js` 或 `lib/wording.js` 后必须与 `rain_forecast.py` **逐条对拍，0 差异才算过**。

---

## 六、文档索引

| 文档 | 什么时候看 |
|---|---|
| `docs/01-架构与数据流.md` | 第一次接手，想知道谁负责什么、数据怎么流 |
| `docs/02-界面规格.md` | 要改界面：按钮/面板的精确尺寸、字号、层级 |
| `docs/03-开发史与决策.md` | 想知道「为什么是现在这样」、哪些路走不通 |
| `docs/04-SDK约束与踩坑.md` | 写代码前必读，能省掉大半返工 |
| `docs/05-验证与部署.md` | 交付、装机、验收、更新与回滚 |
| `docs/06-已知问题与待办.md` | **接手第一件事**：4 个已确认问题 + 当前任务 |
| `docs/07-数据说明技术事实.md` | 要改「关于此插件」的说明文案：每条事实都落到代码行 |
| `docs/班级降水预报-算法准确率提升Agent文档.md` | 要动算法：准确率指标、R0→R7 改进路线、验收门槛（原文，路径按交付包写的） |
| `HANDOFF.md` | 当前任务书（精简用户说明文案、关于按钮图标） |
| `docs/历史原件/` | 只作溯源；里面的方案大多已被取代。**每份开头都加了「过时说明」**，
|   写明哪些部分已过时、哪些仍有效；不要按它们里面的数值做任何事 |
| `提示词模板.md` | 要给 AI 派活：复制对应模板填空（改主程序用开头块 A，改插件用 B） |

### 算法文档里的路径怎么对上本包

《算法准确率提升 Agent 文档》是按 12-06 的交付 zip 写的，路径与本包有一层对应：

| 文档里写的 | 本包里是 |
|---|---|
| `03-插件源码库/class-rain/lib/core.js` | `lib/core.js` |
| `03-插件源码库/class-rain/lib/wording.js` | `lib/wording.js` |
| `01-主程序-班级降水预报/rain_forecast.py` | `~/桌面/班级降水预报/rain_forecast.py`（不在本包内） |

改算法前先读它的 R0：**目前的 `actual_prcp` 来自「下一次取数的过去小时预报」，不是观测**，
在补上真观测闭环之前，任何改动只能算「口径变化」，不能宣称「提升了准确率」。


---

## 七、边界（不可越线）

1. `app.asar` 只读：不解包、不修改、不重新打包。
2. 可改只有 `workspace/` 与 `data/`；`runtime/`、`sdk/`、`tools/`、`scripts/` 是交付物。
3. 外部插件能力只在 **dev** 渠道构建里存在，运行期无法用配置打开。
4. 禁止 `require("electron")`，禁止碰 `BrowserWindow` / `ipcMain` / `webContents`。
5. 不改已安装的公告栏、不写主程序 `config.json`。
6. 生产部署不与 `rain_forecast.py` 关联。
