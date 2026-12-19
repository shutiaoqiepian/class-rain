# 公告栏方验收 · 取件索引（ACCEPTANCE INDEX）

> 这份文件只有一个用途：**给外部评审（人或其他 AI）一条短链接，就能拿到验收需要的全部材料**，
> 不用在聊天里贴几十条 URL。文件内容与仓库当前状态同源，随版本更新。

| 项 | 值 |
|---|---|
| 仓库 | https://github.com/shutiaoqiepian/class-rain （PUBLIC，分支 `main`） |
| **本次验收锁定提交** | 见下「取件前缀」——以那一行的 SHA 为准，不要用 `main` 头，内容会漂 |
| 插件版本 | 2.3.0（`main.ts` 的 `version`，记录见 `CHANGELOG.md`） |
| 门禁现状 | `build.sh` 退出码 **0** · `selfcheck` **84 项** · 回归 **21 / 21** · 专项 **30** · 生命周期 **4** · `VERIFY OK` |
| 形态 | Electron 主进程 CommonJS 模块，零 npm 依赖，公告页只注入静态 HTML/CSS |

取件前缀（把下面的相对路径接在它后面即得纯文本）：

```
https://raw.githubusercontent.com/shutiaoqiepian/class-rain/HEAD/
```

浏览渲染版式用（把域名换成 `github.com/shutiaoqiepian/class-rain/blob/HEAD/`）：

```
https://github.com/shutiaoqiepian/class-rain/blob/HEAD/
```

> **2026-12-13 更新**：这份索引本身也是仓库内容，用固定 SHA 写死自己会有「索引说锁 A、它自己只在 B 上」的矛盾
> （上一版就出现过）。改为用 `HEAD`，并请验收方**在开始时自己记下 `git rev-parse HEAD`** 作为锁定 SHA。
> 另外：`verify_bundle.sh` 需要能写 `dist/`，在只读沙箱里跑不起来（报 TS5033），
> 它的检查项可以逐条手工复核，但「VERIFY OK」这句话请以验收方自己的复跑为准。

---

## A · 验收要求基线（公告栏开发者本人写的，逐条对）

| 文件 | 看什么 |
|---|---|
| `README.md` | 开发者下的整改要求原文 |
| `HANDOFF.md` | 开发者交接原文 |

## B · 我方答复与仍未闭合的事项

| 文件 | 看什么 |
|---|---|
| `docs/针对08 的答复.md` | 开发者对「SDK 接口缺失报告」的答复 |
| `docs/08-SDK接口缺失报告-2026-12-13.md` | 我方逐条报告与更正声明 |
| `docs/06-已知问题与待办.md` | 问题台账；**P2-3** 是仍需外部配合的三类事项（公告栏方 / 真机 / 服务端） |

## C · 三条红线的证据

| 文件 | 看什么 |
|---|---|
| `main.ts` | 生命周期、挂载、点击绑定、定时刷新；不含任何业务算法 |
| `lib/ui.ts` | 界面字符串（HTML + CSS），无脚本 |
| `lib/core.ts` | 算法口径（改动需与主程序 `rain_forecast.py` 对拍 0 差异） |
| `lib/net.ts` | 取数：只用 Node 内置 `https`，快照写 `anno.storage` |
| `lib/alarm.ts` | 气象预警转述与筛选 |
| `lib/config.ts` | `DEFAULTS` + `plugin.config.json` 模块导入 |
| `selfcheck.js` | 84 项断言（不启窗口、不联网）；`[8] 合规` 组含运行时扫描（`node:` 前缀 / 动态 require / `process` / `eval`） |
| `tools/selfcheck-regressions.js` | 21 项行为回归（不读源码文本） |
| `tools/review-tests.js` | 30 项数据正确性专项测试 |
| `tools/lifecycle-tests.js` | 4 项假宿主生命周期竞态测试 |
| `tools/verify_bundle.sh` | 交付总检：编译一致性 / 配置一致性 / 合规 grep / 语言 / 密钥 / 页面红线 |

## D · 装机与真机验收

| 文件 | 看什么 |
|---|---|
| `docs/05-验证与部署.md` | 编译、装机、**第三节 11 项真机验收清单**、回滚 |
| `plugin.config.json` | 站点坐标、阈值、刷新与超时、面板尺寸相关配置 |
| `tsconfig.json` | 编译目标与 `resolveJsonModule` |

## E · 门禁复跑（有执行环境就跑，没有就看上表数字）

```bash
bash tools/build.sh                     # 构建并校验 tsc 5.9.3；退出码必须是 0
node selfcheck.js                       # 期望「全部通过：84 项」
node tools/selfcheck-regressions.js     # 期望 21 / 21
node tools/review-tests.js              # 期望 30 项
node tools/lifecycle-tests.js           # 期望 4 项
bash tools/verify_bundle.sh             # 期望末行 VERIFY OK
```

## F · 视觉验收

| 文件 | 看什么 |
|---|---|
| `预览产物/展开页-今日.png` | 展开页·今日聚焦，1536×2028（2 倍图） |
| `预览产物/展开页-次日.png` | 展开页·次日聚焦（等于点了「看明天」） |
| `预览产物/README.md` | 生成条件、重生成命令、看图须知 |
| `docs/02-界面规格.md` | 尺寸、字号阶梯、字段来源 |

这三份图/HTML **不是手绘稿**：由 `tools/preview-panel.js` 直接调用插件自身的
`barCss()/panelCss()/barMarkup()/panelMarkup()` 生成，与线上同一份代码。

## G · 架构与 SDK 约束（挑刺重点）

| 文件 | 看什么 |
|---|---|
| `docs/01-架构与数据流.md` | 谁负责什么、数据怎么流 |
| `docs/04-SDK约束与踩坑.md` | 18 条坑；**SDK 侧有哪条写得不对，直接指出来** |

---

## 看图须知（别当 bug）

1. 预览是 2026-12-13 15:59 的**快照数据**，不是实时；重跑会变。
2. 右上角那块偏暗的卡片是**浮动按钮**：面板打开时遮罩压在它上面（真实层级 `#cr-bar` 9000 < `#cr-mask` 9400）。
3. 字体用截图机的 Microsoft YaHei；一体机可能落到 Noto Sans SC / Source Han Sans，字宽略差。
4. 触摸手感与 2~3 米可读性**只能真机验**，截图不能替代。

## 请验收方直接回答这 4 个问题

1. 三条红线（零原生 IO / 公告页不执行脚本 / 算法口径不得偏离主程序）有没有**实际违反**？给文件与行号。
2. 能不能并进 `app.asar` 内置版？我方需要改什么（入口、版本号、打包清单、其它）？
3. ~~公告页是否已经加载 bootstrap-icons 字体？~~ **已自行取证并闭合**：公告页 CSS 含
   `@font-face{font-family:bootstrap-icons}`，字体 cmap 覆盖本插件用到的全部 11 个码位；
   图标已改为 `<i class="bi bi-…">`，内联 SVG 已删除。无需再确认（证据见 `docs/06` 第五轮）。
4. 面板 `85vw×85vh`、基准字号 `20.25px` 是否与公告页风格或其它插件冲突？要改请给具体值。
   （`.crp-title` 原为 `2rem`≈32px，**已改为 `1.037em`=21px**，不再压过天气结论）

## 约束

- 仓库 PUBLIC：不要贴任何密钥 / token。
- 只做验收判断，不要重写代码；要改的地方请指到 `lib/ui.ts` 的具体规则名或 `main.ts` 的具体函数。
- `tools/` 下的 `fs` 用法属**开发工具**（`selfcheck.js`、`verify_bundle.sh`、`preview-panel.js`、`audit-panel.js`），
  不参与打包；打包集只有 `main.js` + `lib/` + `plugin.config.json`。
