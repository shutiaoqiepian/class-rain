# class-rain 交付包清单

版本：2.3.0（2026-12-19，严格静态审查整改完成；上一版 2.2.0 见 `CHANGELOG.md`）

> 2026-12-19 起：源码树不再跟踪 `main.js` / `lib/*.js`（`tsc` 产物），构建只写 `dist/`；
> 装机用 `bash tools/pack.sh` 生成 `dist-pack/`。当前文件 md5 见本文件末尾
> （由 `node tools/update-manifest-md5.js` 生成，`--check` 校验）。

## 2026-12-19 · 2.3.0 严格静态审查整改

- **构建**：独立编译单元；`tools/build.sh`（校验 tsc 5.9.3）→ `dist/`；`tools/pack.sh` → `dist-pack/`；
  `main.js` / `lib/*.js` 移出 Git 索引并入 `.gitignore`。
- **类型**：`strict` 107 → 0，`any` 73 → 0；删除 `lib/globals.d.ts`；`lib/anno-sdk.d.ts` 为最小 SDK 类型子集。
- **功能与稳健性**：L-1 家族、L-2 ~ L-6、L-7 ~ L-10、L-14 ~ L-18、L-20、CQ-1 / CQ-2 / CQ-5 已修；
  阈值由 `forecast_mode` 唯一决定，`staleHours` 接入，请求预算修正。
- **测试**：`selfcheck.js` 84 项（离线样例，不读 home 缓存）、`selfcheck-regressions.js` 21 项（行为 fixture）、
  `review-tests.js` 30 项、`lifecycle-tests.js` 4 项；`verify_bundle.sh` → `VERIFY OK`。
- **未验证**：真机验证、宿主完整构建、无头浏览器的排版审计、联网真实响应、与 `rain_forecast.py` 对拍
  （详见 `docs/06` 2026-12-19 节）。

## 2026-12-13 · 第五轮补记（模板字符串收尾）

- **HTML 拼接清零**：`stripMarkup()`（另一日摘要条）与 `errorPanelMarkup()`（取数失败面板）
  原用 `+` 拼 HTML，共 22 行；改为 ES6 模板字符串。`lib/ui.ts` 现无任何 HTML 字符串拼接
  （剩 3 行是 `barCss()` 窄屏媒体查询里的 **CSS** 拼接，不在此条要求范围内）。
- **视觉零回归是实测的**，不是推论：
  - 固定数据集渲染改前/改后两份面板，HTML 结构 token 逐一比对 —— 面板 414 / 失败页 38 / 浮动按钮 22，**全部相同**；
  - 归一化页脚时间戳（渲染时刻，非改动内容）后，无头 Edge 2 倍图逐像素比对 —— **两张图 diff 像素 0**；
  - 错开数据的对照：同一份原始数据分别用改前、改后代码渲染并跑排版审计，两次结果逐项相同。
- 教训：模板字符串里的 HTML 注释会被原样注入公告页，已改回 JS 注释。
- 验证：`tsc` 0 · selfcheck **83/83** · 回归 **22/22** · 排版审计 **FAIL 0**（今日 PASS 18/WARN 2，次日 PASS 20/WARN 0）。

## 2026-12-13 · 第五轮（图标落地 + 门禁加固 + 逐项复验）

- **图标改为 `<i class="bi bi-xxx">`**：先取证再动手——公告页 CSS 实含
  `@font-face{font-family:bootstrap-icons}` 与 `.bi::before{font-family:bootstrap-icons!important}`，
  两个字体文件实下成功（woff2 134,044 / woff 180,288 字节），cmap 含 **2078** 个码位，
  本插件用到的 **11 个图标码位全部存在**。`lib/svgs.ts` 里 30 行 path 数据整张删除，
  运行时 **0 处 `<svg>`**。
- **消掉图标引入的 2 条审计 WARN**：字体字形盒比 `line-height:1` 的行盒高约 7px。
  实测 4 种写法后选定 `::before{line-height:normal}`（`overflow:hidden` 会切掉字形 232 像素；
  `block`/`flex`/`grid` 因 em 复合把图标撑到 62px、横幅高度 83.9 → 118.1）。
  选定方案与改前**逐像素 0 差异**、横幅高度不变、scroll==client。
- **门禁加固（C-4 闭合）**：扫**运行时**（`main.js` + `lib/*.js`）而非 `.ts` 源——
  宿主 `require` 进去的正是编译产物。`selfcheck.js` [8] 组 +4 条、`tools/verify_bundle.sh` +4 条，
  覆盖 16 个禁用模块（含 `node:` 前缀）、动态 `require`、`process`/`__dirname`/`eval`、
  require 目标白名单、内联 SVG。
  **有效性经实测**：逐条注入 8 种违规形态，每种都被对应的那条拦下，干净仓库全 PASS。
- **逐项复验**：`tsc` 0 · selfcheck **83/83** · 回归 **22/22** · 排版审计 **FAIL 0** ·
  算法对拍 **546 项归一化后 0 差异** · `core`/`wording` 的 git blob 哈希与 HEAD 逐一相同 ·
  A-1/A-2 复测订阅恒定 6/1、destroy 后归零 · 渲染安全 15 项全过 ·
  恶意输入注入后 296 个标签内 0 个 `on*` 属性 · CSS 注入被拦。
- 未变：气象算法口径（`core.ts` / `wording.ts` 一行未动）、零 npm 依赖、网络只走 HTTPS。

## 2026-12-13 · 第三轮（现存问题收敛 / 交付质量整改）

- **重新编译**：用套件自带 **TypeScript 5.9.3** 全量重编，`tsc -p tsconfig.json` **退出码 0**
- **补 `lib/globals.d.ts`**（新增，19 行，不含运行时逻辑）：只声明 `require` / `module` / `Buffer`
  三个真实存在的 CommonJS 全局。此前缺声明导致每次编译报 30 条 TS2580、退出码 2，
  「编译失败」被当成正常现象（产物照样输出）。现在类型检查重新成为真门禁。
- **类型缺陷**：`lib/core.ts` `levelFeel()` 形参 `number` → `string`（与实现、`types.ts` 的 `CoreApi` 一致）；
  纯类型修正，产物算法逐字不变。
- **稳定性**：`main.ts` `mount()` / `openPanel()` / `openInfo()` 改为「一进 DOM 就登记引用」，
  中途被卸载/重挂时 `unmount()` 也能清掉，避免遮罩（z-index 9400）永久盖住公告页。
- **死代码**：删 `net.ts` `raceGet()`（公共 DNS 通路遗留）、`ui.ts` `SCHOOL_TEXT` 与 `.crp-school`、
  `alarm.ts` `fetchHTML()` 的无用形参 `quick`；去掉 `.crp-close` 里被覆盖的重复 `min-height`。
- **过期注释**：`net.ts` 头部不再描述「公共 DNS 直连」为现状；`alarm.ts` 不再写「SDK 没有存储接口」；
  `config.ts` 不再写「配置写在代码里、JSON 只是快照」。
- **交付门禁**：`tools/verify_bundle.sh` 的 `plugin.config.json` 比对由**字节**改为**内容**（原来 tsc 重排
  缩进/换行导致该断言永远失败）；编译器路径支持 `ANNO_DEVKIT` / `TSC_BIN` 覆盖。
  本轮 `bash tools/verify_bundle.sh` = **VERIFY OK**。
- **文件名统一**：`agent.md` → `AGENTS.md`（内容未改，仅大小写；Linux/网页端大小写敏感也能找到）。
- 验证：`tsc` 0 · `node selfcheck.js` **79/79**（当时数字；现行 **83/83**）· `node tools/selfcheck-regressions.js` **22/22** ·
  `bash tools/verify_bundle.sh` 全绿。
- 未变：UI 视觉与交互、气象算法口径、测试项数量与断言强度、零 npm 依赖、网络只走 HTTPS。

> 编译器版本提醒：`lib/config.js`、`lib/svgs.js` 这两个用 `export function` 的模块，
> 在不同 tsc 版本下只有 `exports.fn = fn` 的提升位置不同（语义相同，见 `docs/04` 坑 18）。
> 上面的 md5 对应本次 5.9.3 编译结果；换版本重编后请连产物一起提交。

## 2026-12-13 · 第二轮（收到开发者答复后）

- **持久化改走 SDK**：`anno.storage`（键 `forecast-snapshot`）保存上一次成功快照 + 留证 meta；
  内存为热路径，`initialize` 时 `hydrateCache()` 读回，取数成功后 `void persistCache()` 异步落盘
- **配置改走 JSON 模块导入**：`tsconfig.json` 加 `resolveJsonModule`，
  `lib/config.ts` 用 `import fileConfig = require("../plugin.config.json")`；
  `tsc` 会把 `plugin.config.json` 一并输出到 `dist/`，部署时与 `main.js`、`lib/` 同层
- 合并规则：代码 `DEFAULTS` 为底，JSON 中**键名存在且类型一致**的值覆盖；
  自检新增两条断言（多余键 / 类型不符），防「改了 JSON 却没生效」
- 仍未实现（等规范，不猜协议）：服务端 API 上传/拉取、历史样本、准确率统计
- 自检 79 项（新增 `anno.storage` 读写链路与 JSON 配置生效检查）

## 2026-12-13 · 第一轮（合规与语言整改）

- **零文件访问**：缓存/历史/配置的 `fs` 全部移除；R0 历史/观测/评分三件套下线
- **零原生 IO**：`main.ts` + `lib/*.ts` 只用 `https`（配置为 JSON 模块导入，不读文件）
- **取数只保留 HTTPS 直连**：DNS / 代理 / 证书校验交给系统
- **全 TS**：`lib/*.js` → `lib/*.ts`（config / types / svgs / core / wording / net / ui / alarm），
  `lib/*.js` 为编译产物；`main.js` 已按标准流程编译入包
- **内联 SVG 外置**：14 个 bootstrap-icons path 移入 `lib/svgs.ts`
  （**2026-12-13 第五轮已整张删除**，改用公告页自带的 bootstrap-icons 字体）
- **UI 可维护性**：多行 HTML 改模板字符串、删过程记录式注释、
  「数据来源与图表说明」搬进「关于此插件」第五节（页脚折叠条删除）

## 本包包含 2026-12-11 全部修复

- 删除展开页/错误页顶部 ✕；折叠区双文案；选段统一；横幅统一；错误面板加关闭按钮
- 数据说明刷新频率文案；刷新去重；空预警不覆盖旧预警；panelScale 死代码清理
- 版本身份日志改 warn；两模型融合（ECMWF IFS + NOAA GFS）

## 文件指纹（由 `node tools/update-manifest-md5.js` 生成；`--check` 校验）

<!-- MD5:BEGIN -->
```
2246af1c339d875fcba954faac55a7d2  main.ts
cab85c808444e272d892b3a3d57ca8ce  tsconfig.json
2e3e290991a4377ada3f318ec6300794  plugin.config.json
1c4f5188e0ff7a82ac4365418d2664de  selfcheck.js
866aee49258376686c21d8046edb5bdc  lib/alarm.ts
1203b1f776afb5d1a338e07db6a277e3  lib/anno-sdk.d.ts
e8e3e1867d85610736806cca95ecde85  lib/config.ts
e195a8f30610ea49f4d167170d56ef59  lib/core.ts
d81bdc9e09deec4848e256666a1114b6  lib/net.ts
166f10797eeac989231f0021e692dee1  lib/svgs.ts
b05cf792db6ca825f6d9004d42bca1dd  lib/types.ts
8d53960a7e0ff73f5c73307a20539395  lib/ui.ts
1e798e6af9f5ba686d482a4e6b017e55  lib/utf8.ts
9a9658215ce65d23e105ddd00ec1a561  lib/weekly.ts
96e51eb87dbe65b17d06f66d956a0a4f  lib/wording.ts
a7a00557e8e79d3bb04e2bde5b6452b0  tools/audit-panel.js
f183bad4bb42e3c161214741eeeec618  tools/build.sh
52e0fbc457fc81e64e239343d30e0b10  tools/lifecycle-tests.js
b6f3a01686bf7925d6d6e317eda12bfd  tools/pack.sh
06216d14eb5760eedc4a0bffa27b51e4  tools/preview-panel.js
b47cb8768dfda62be006106046f51ba7  tools/review-tests.js
acd333bd1e8d4239fd3260996c5e260b  tools/selfcheck-regressions.js
40c717afd39ad39bb405d917e7ca7540  tools/uikit-verify.js
b15ec8c1887d8cc94a1e990fa4f8ebd8  tools/update-manifest-md5.js
698ff9c914c859a36edc74b861f1c2f7  tools/verify_bundle.sh
1e1b3fcaca9bc8711e2c9cb0aa524a1f  tools/weekly-tests.js
50e5823b9f576a2264deb6a38f075d57  dist/main.js
80c91c675f9deefb18aa23f0e6b28960  dist/lib/alarm.js
98243ef8a7a8c5ad03037262e72846ff  dist/lib/config.js
1866b906b8b57d419091dbc22c488d72  dist/lib/core.js
0a88e74f42e72ce6c3face6d9a2a0754  dist/lib/net.js
9bf56e4bac8b2ecf373ffdb01e09d0ab  dist/lib/svgs.js
8963201168a2449f79025884824955f2  dist/lib/types.js
e4998422d94a06b7e1fd8eb8c9592a3c  dist/lib/ui.js
5d32627b6bf6b3b4f2989d0483c038b7  dist/lib/utf8.js
5cb4d728017f882ed4d8ad86eb237922  dist/lib/weekly.js
f3b3647be79dc10ca93ae6bd44d6bab6  dist/lib/wording.js
31e6b38669a656f024a7d59dd0f06203  dist/plugin.config.json
```
<!-- MD5:END -->
> 编译（2026-12-18 起）：`bash tools/build.sh`（唯一入口，tsc 必须是 5.9.3）→ `dist/`；
> 装机用 `bash tools/pack.sh` → `dist-pack/`。**退出码必须是 0**。
>
> 部署目录必须含 `plugin.config.json`（`lib/config.js` 会 `require("../plugin.config.json")`）。
>
> `lib/core.ts` 与 `lib/wording.ts` 只加类型标注/注释，算法口径与 2.1.1 版逐项一致
> （47 组输出 18,814 字节完全一致）；2026-12-13 第三轮又把 `levelFeel()` 的形参标注由 `number`
> 改成 `string`——**类型擦除，产物里的函数体逐字未变**。
>
> **2026-12-13 第五轮**：这两个文件（及它们的编译产物）的 git blob 哈希与 HEAD 逐一相同，
> 即本轮**一行未动**；即便如此仍实跑了一次全量对拍——**546 项、归一化后 0 差异**
> （原始输出仅 3 处 Python 元组 vs JS 数组的类型表示差异，数值逐格相同）。
