# 版本记录

> 版本号只写在一处：`main.ts` 的 `plugin.version`。从 2026-12-18 起，每次改动先在这里记一条，
> 再改版本号。格式：主版本（不兼容）· 次版本（功能 / 行为变化）· 修订（纯修正）。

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
