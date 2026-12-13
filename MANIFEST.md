# class-rain 交付包清单

版本：2.2.0（2026-12-13，收开发者答复后修订）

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
9d121e23fea0dd8454097e2d5215723f  main.ts
fd8d6d9ad485076f4023fc06efee30ad  main.js
3745ce6b32234e67fc1dc78c12426110  tsconfig.json
f9b8438f1c3b2e229b77dc9e7ca239e1  plugin.config.json

# 源码（改这里）
1661978be3882e4e981cae2716718fb2  lib/alarm.ts
09c01388aabc160b0830e68cfc762675  lib/config.ts
8f342903b41fae9670f54eb0e9a4b5c0  lib/core.ts
5717e42fb75b1cb4e7e03742280952cb  lib/net.ts
8abb9bd002bbbcea3c44d1845aaa99c4  lib/svgs.ts
2cd5e2c32906530e167f50d09e08fb7d  lib/types.ts
1edf83f5ca1f6fdf9e30332bc23fed7b  lib/ui.ts
d2a04846436f5289e5a9689512fd94ad  lib/wording.ts

# 编译产物（运行时加载这份；不要直接改）
318a1e573607fd3fe081bd0a27842efa  lib/alarm.js
f9b01f9b8f2c941808631cb3794ff7cc  lib/config.js
f4dc16973cff7b4855877a239e00c463  lib/core.js
2e5b1208a9f3fe32e0a3c88e9718dbc3  lib/net.js
72395bd1a903d2fc55d4483dd06bed15  lib/svgs.js
8963201168a2449f79025884824955f2  lib/types.js
06b968855fc3e21452aa37224bafb35e  lib/ui.js
7325c28b13ffb9d78f9b833949ffe82e  lib/wording.js

# 自检
ac94433bb94dadefd1620936efea0e92  selfcheck.js
2fa9350a9174a5ec3c2676a939674059  tools/selfcheck-regressions.js
9a6af5dccdd884ca00488f63b583e0db  tools/verify_bundle.sh
```

> 编译（套件内自带 tsc）：
> `node "$K/tools/typescript/bin/tsc" -p tsconfig.json && cp dist/main.js . && cp dist/lib/*.js lib/`
>
> 部署目录必须含 `plugin.config.json`（`lib/config.js` 会 `require("../plugin.config.json")`）。
>
> `lib/core.ts` 与 `lib/wording.ts` 只加了类型标注，算法口径与 2.1.1 版逐项一致
> （47 组输出 18,814 字节完全一致），因此不需要与 `rain_forecast.py` 重新对拍。
