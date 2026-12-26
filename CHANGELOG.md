# 版本记录

> 版本号只写在一处：`main.ts` 的 `plugin.version`。从 2026-12-18 起，每次改动先在这里记一条，
> 再改版本号。格式：主版本（不兼容）· 次版本（功能 / 行为变化）· 修订（纯修正）。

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
