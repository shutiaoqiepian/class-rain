# class-rain 交付包清单

版本：2.2.0（2026-12-13，第二轮整改后重新编译）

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
- 验证：`tsc` 0 · `node selfcheck.js` **79/79** · `node tools/selfcheck-regressions.js` **22/22** ·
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
- **UI 可维护性**：多行 HTML 改模板字符串、删过程记录式注释、
  「数据来源与图表说明」搬进「关于此插件」第五节（页脚折叠条删除）

## 本包包含 2026-12-11 全部修复

- 删除展开页/错误页顶部 ✕；折叠区双文案；选段统一；横幅统一；错误面板加关闭按钮
- 数据说明刷新频率文案；刷新去重；空预警不覆盖旧预警；panelScale 死代码清理
- 版本身份日志改 warn；两模型融合（ECMWF IFS + NOAA GFS）

md5（打包内容；MANIFEST.md 自身与 docs/ 不列；本机为 Windows，换行以 CRLF 落盘）：

```
# 入口与配置
e229a139905d8c0b0cfcb870ac131508  main.ts
8711022df4c273482825051d2ed45926  main.js
3745ce6b32234e67fc1dc78c12426110  tsconfig.json
f9b8438f1c3b2e229b77dc9e7ca239e1  plugin.config.json

# 源码（改这里）
e81bf868cf9b48ea0fe52c45150cf545  lib/alarm.ts
f45cf98c1f93501a70915e56ca8b14a0  lib/config.ts
7b17e805e3d5e9586ea0f1540f562eb4  lib/core.ts
7ac875c77f70886513f06356045cd6db  lib/globals.d.ts
8d9d551358c1e3e1505b4dd6f7b23e2d  lib/net.ts
8abb9bd002bbbcea3c44d1845aaa99c4  lib/svgs.ts
2cd5e2c32906530e167f50d09e08fb7d  lib/types.ts
7753e62b760b3679f1ef150eea00169b  lib/ui.ts
d2a04846436f5289e5a9689512fd94ad  lib/wording.ts

# 编译产物（运行时加载这份；不要直接改）
cebfbda5feed424df44edd4616275286  lib/alarm.js
89a55ff28fb0967fc5165a96274094dc  lib/config.js
af2fb8b6fb953c4a53b2b9e98b8ddb5f  lib/core.js
b03ef996614981b6a192bd812f0b0676  lib/net.js
e50347fd5ccb25370c4309b3f18a00c7  lib/svgs.js
8963201168a2449f79025884824955f2  lib/types.js
8f3bbc6d973bfb514b8419e63f6ea22f  lib/ui.js
7325c28b13ffb9d78f9b833949ffe82e  lib/wording.js

# 自检
ac94433bb94dadefd1620936efea0e92  selfcheck.js
2fa9350a9174a5ec3c2676a939674059  tools/selfcheck-regressions.js
2c5a20ad78c2b6c8fe3ccd8ab768d13b  tools/verify_bundle.sh
```

> 编译（套件内自带 tsc；换机器用 `TSC_BIN` / `ANNO_DEVKIT` 覆盖 `verify_bundle.sh` 里的默认路径）：
> `node "$K/tools/typescript/bin/tsc" -p tsconfig.json && cp dist/main.js . && cp dist/lib/*.js lib/`
> —— **退出码必须是 0**。
>
> 部署目录必须含 `plugin.config.json`（`lib/config.js` 会 `require("../plugin.config.json")`）。
>
> `lib/core.ts` 与 `lib/wording.ts` 只加类型标注/注释，算法口径与 2.1.1 版逐项一致
> （47 组输出 18,814 字节完全一致）；2026-12-13 第三轮又把 `levelFeel()` 的形参标注由 `number`
> 改成 `string`——**类型擦除，产物里的函数体逐字未变**，因此仍不需要与 `rain_forecast.py` 重新对拍。
