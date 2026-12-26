# 04 · SDK 约束与踩坑

> 前半是「不能做什么」，后半是「已经踩过的坑」。
> 每条坑都给了现象 → 原因 → 解法，照着查能省掉大半返工。

---

## 一、SDK 硬约束（v1.1.0）

| 约束 | 具体 | 违反后果 |
|---|---|---|
| 运行位置 | 插件跑在**主进程**，CommonJS 模块，由 `require()` 加载 | 不能碰 `BrowserWindow` / `ipcMain` / `webContents` |
| 入口 | `<插件目录>/main.js`，导出对象含 `id/name/version/initialize` | `invalid-entry`，插件不加载 |
| id | 必须等于目录名，`^[a-z0-9][a-z0-9._-]{0,63}$` | `invalid-id` |
| 初始化预算 | **10 秒超时** | 超时判失败，界面空白 |
| DOM 事件 | 只有 `click / mouseenter / mouseleave / mousedown / mouseup` | 其余类型 reject |
| 事件能力 | 没有 `preventDefault` / `stopPropagation` | 不能靠拦截阻止默认行为 |
| 订阅上限 | 单插件 **64** 个 DOM 事件订阅 | 用满后 `addEventListener` reject，连按钮点击都失效 |
| 元素查询 | 用 `dom.querySelector()`；`AnnoElement.querySelector()` 有缺陷 | 抛 `'xxx@rNN' is not a valid selector` |
| 页面脚本 | 公告页**不能执行我们的 JS** | 不能用 `onclick`、不能跑 canvas 动画 |
| 热更新 | **没有 HMR** | 改完必须重启程序 |
| 日志 | 只认 `anno.logger`（写 `data/logs/app.log`） | `console.log` 不进日志，排障时什么都看不到 |
| 沙箱 | 外部插件**无沙箱**（主进程全权限） | 只装可信插件 |
| 渠道 | 外部插件仅 **dev** 构建可用 | Beta/Stable 构建期禁用，配置改不了 |

---

## 二、两层就绪：最容易踩的第一个坑

```js
anno.mainwindow.webview.readyState.mountAllowed === true   // 唯一许可
```

- 需要 `webview:page-ready`（DOM 技术层）与 `announcement-shell-ready`（业务层）**同时**满足
- **两个事件到达顺序不固定**，所以不能只监听一个
- 每次事件回来都要**重读** `readyState`，不能缓存布尔值
- `webview:reloaded` 之后旧句柄**全部作废**，必须清空引用再重挂

本插件的做法：四个事件（`page-ready` / `shell-ready` / `announcement:updated` / `app:ready`）
都挂同一个 `onReady`；幂等键用 `pageGeneration + sessionId`；挂载用 `mountToken` 防竞态。

---

## 三、踩坑清单

### 坑 1 · `AnnoElement.querySelector` 必抛异常

**现象**
```
挂载摘要条失败：Failed to execute 'querySelector' on 'Document':
'32c8c72c27d5b16a@r10' is not a valid selector.
```
**原因**：SDK 把元素句柄（`<session>@rNN`）当成选择器发给了渲染进程。
**解法**：只用 `dom.querySelector()` 做文档级查询；更稳的是 `createElement` 逐个建子节点并持有引用，
**全程不查询**（当前 `barMarkup` / `panelMarkup` 就是字符串拼好后一次 `setInnerHTML`）。
**教训**：SDK 文档写了这条，但很容易忽略。

### 坑 2 · 挂载失败还继续删内置天气 → 两头空

**现象**：界面上既没有内置天气，也没有我们的按钮。
**原因**：早期逻辑「先删内置、再挂自己」，挂载失败后没有回滚。
**解法**：联锁 `if (!barEl) return;`——自己的元素不在，一律不动内置的。
**现状**：本版已不再删除内置天气（改为独立浮动按钮），但**联锁原则仍然适用**：
任何「先破坏后建设」的顺序都必须能回滚。

### 坑 3 · DOM 订阅泄漏，撞 64 上限

**现象**：面板开关几十次后，按钮点不动了，日志里 `addEventListener` reject。
**原因**：每次 `addEventListener` 都返回一个取消函数，不保存就永远退不掉。
**解法**：每个 `addEventListener` 的返回值都必须存下来，关闭时逐个调用。
本插件分四处管理：`unbindBar` / `unbindMask` / `unbindInfo` / `unbindPanel[]`，
`unmount()` 与 `destroy()` 统一清理。
**特别提醒**：`closeInfo()` 必须**先退订再删元素**，否则每开一次说明就漏一条。

### 坑 4 · `webview:reloaded` 后状态没作废

**现象**：页面刷新后点按钮没反应，面板再也打不开。
**原因**：`panelOpen` 还是 `true`，而 `panelEl` 已经是失效句柄。
**解法**：reload 时把 `barEl/panelEl/maskEl/infoEl` 全置空、`panelOpen=false`、停自动关闭，再 `mount()`。

### 坑 5 · 结构化样式里写 `px`，被 `pxToEm()` 再乘一次

**现象**：「ⓘ 数据说明」按钮渲染出来只有 **6.5px**，几乎看不见。
**原因**：按钮套在 `font-size:0.625em` 的容器里，自己又写 `0.6562em`，两层 em 相乘。
**解法**：把按钮挪成 `.crp-foot` 的**直接子级**（em 基准回到面板根字号；2026-12-11 起是 20.25px，当时是 18px），
并用绝对定位贴右居中。**教训**：`em` 会继承，嵌得越深越小；关键控件不要放在小字号容器里。

### 坑 6 · 图标尺寸规则放错函数

**现象**：按钮图标设 26px，实际渲染 30px。
**原因**：写进了 `panelCssRaw()`，被 `pxToEm()` 换算成 `em`，再乘面板根字号（2026-12-11 起 20.25px）。
**解法**：按钮相关样式一律放 `barCss()`（那里不做 px→em 转换）；面板内才用 `em`。

### 坑 7 · 主进程里没有 `window`

**现象**：横幅字数预算恒按 1200 算，真实视口是 768，文案被截得过多或过少。
**原因**：`try { window.innerWidth } catch { 1200 }` 永远走 catch。
**解法**：读 `config.viewportWidth`（默认 768）。
**注意**：面板尺寸不受影响（走 CSS 的 `vw/vh`），只影响文案预算与高度估算。

### 坑 8 · 用 `padding` 推不动 `position:fixed` 的页头

**现象**：给页面加 `padding-top` 后，公告页「公告栏」三个大字仍被压住半截。
**原因**：`padding` 只影响正常文档流，fixed/absolute 的页头不参与。
**解法**：用 `transform: translateY()`（transform 会成为 fixed 后代的包含块）。
**现状**：本版按钮改为**浮动、不占版面**，不再需要下压；只保留清理历史
`padding-bottom:76px` 的逻辑。

### 坑 9 · 用时间戳判断数据新旧会大面积误报

**现象**：一整夜没下雨，摘要条第二天早上显示「程序已退出」。
**原因**：程序/插件只在内容变化时写盘，文件 mtime 长时间不动是正常的。
**解法**：判过期看**明确的时间字段**（`fetched_at`）与是否超过 `staleHours`，
不要看文件 mtime；进程存活也不能当作数据新鲜的证据。

### 坑 10 · ESM 与 CommonJS 混用

**现象**：把 `main.ts` 直接改名 `main.js`，报 `Unexpected token 'export'`。
**原因**：源码末尾是 `export default plugin`；加载器要的是 CommonJS。
**解法**：用套件自带 tsc 编译（`--module commonjs`），产物里是 `exports.default = plugin`，
加载器读 `module.default`，兼容。
**配套**：`main.js` 必须与 `lib/` 同层，因为代码里是 `require("./lib/core.js")`。

### 坑 11 · 重新 `initialize` 时监听器叠加

**现象**：宿主重载插件后，点一次按钮触发多次，请求翻倍。
**原因**：模块级变量没清，旧的 `anno.events.on` 订阅还在。
**解法**：`initialize` 开头若发现 `annoRef` 已存在，先 `teardownHost()`
（停表 → 取消订阅 → 关面板 → 卸元素），再重新初始化。

### 坑 12 · 自动关闭定时器泄漏

**现象**：面板关掉后倒计时还在跑，日志里继续打「自动关闭」。
**解法**：`closePanel()` 与 `unmount()` 都调 `autoCloseStop()`；
打开数据说明时暂停并记剩余时间，关闭后按剩余续算。

### 坑 13 · 内置天气节点 id 可能变

**历史**：早期方案用 DOM 移除 `#anno-weather-panel` / `#anno-weather-modal`。
**风险**：公告程序升级后若改 id，移除会失效（甚至删错）。
**现状**：本版不依赖这两个 id；若将来要恢复该做法，记得把 id 收在一个常量里并加存在性校验。

### 坑 14 · archive-api 走系统 DNS 直连必超时（**历史，R0 已下线**）

> ⚠️ **2026-12-13 起此坑只作历史记录**：观测回填（`lib/obs.js`）与「公共 DNS + IP 直连」通路
> 已按公告栏开发者要求整体移除，**不得据此恢复 DNS 解析**。下面这段只解释当年为什么那样写。

**现象**：R0 观测回填第一次直接 `https.get('https://archive-api.open-meteo.com/...')`
恒在 5 秒左右超时，但 `api.open-meteo.com` 的预报取数却正常。
**原因**：本机系统 DNS 解析出的 archive-api 地址直连不通（与 Open-Meteo 的预报主机情况相同）。
**解法**：与 `net.js` 的取数同款——用公共 DNS（223.5.5.5 / 119.29.29.29）解析出 IP，
再 `https.request({ host: ip, servername: host })` 直连（保留 SNI，证书仍按域名校验）。
已实测 200。`lib/obs.js` 直接复用 `net.js` 的 `raceGet()`。
**教训**：Open-Meteo 系的主机在这台机器上都要走「公共 DNS + IP 直连」这条路；
新增任何外部主机先按这条路验证，别信系统 DNS 直连能通。

---

### 坑 15 · 凭「自己没用过」判断 SDK 没有某个能力

**现象**：给开发者提交报告说「SDK 缺少数据持久化接口」，对方回：`anno.storage` 一直是有的。

**原因**：只统计了本插件 `require` / 调用过的 API（`logger`、`events`、`mainwindow.webview`），
没去读 `sdk/index.d.ts` 与 `sdk/docs/SDK-API-参考.md`，把「我没用过」当成了「不存在」。

**解法**：下结论前先翻三处——类型声明 `index.d.ts`、API 参考文档、`examples/` 里的官方示例。
本项目的 `anno.storage` 就是从 `examples/weather-plugin/main.ts` 的 `last-weather` 用法确认的。

**教训**：报告「接口缺失」是把责任推给宿主，必须拿证据；否则被一句话推翻，后面所有断言都会被怀疑。

---

## 四、anno.storage（插件私有持久化）· 2026-12-13 补

> 这一节是「踩坑 15」的产物：我们曾经只因为自己代码里没用过某个 API，就向开发者报告
> 「SDK 缺少数据持久化接口」——结论是错的。以后判断某能力是否存在，**先读**
> `sdk/index.d.ts`、`sdk/docs/SDK-API-参考.md`、`sdk/examples/`，再看代码里有没有用过。

### 4.1 签名（来自 `sdk/index.d.ts` 的 `AnnoStorageAPI`）

| 方法 | 签名 | 说明 |
|---|---|---|
| `get` | `get<T = unknown>(key: string): Promise<T \| undefined>` | 不存在时 `undefined`；`T` 只是标注，不做运行时校验 |
| `set` | `set<T = unknown>(key: string, value: T): Promise<void>` | 写盘完成后 resolve |
| `delete` | `delete(key: string): Promise<void>` | 删键 |
| `clear` | `clear(): Promise<void>` | 清空**本插件**全部数据 |
| `keys` | `keys(): Promise<string[]>` | 本插件已写入的键 |

### 4.2 约束（照抄文档 §8，踩之前先看）

- 位置 `<userData>/plugin-data/<pluginId>.json`，按插件 ID 隔离，跨插件不可见。
- 值按 JSON 语义：顶层 `undefined`、函数、`BigInt`、循环引用 → `set` **reject**；
  `NaN`/`Infinity` 落盘成 `null`；对象里的 `undefined` 属性会被丢掉；`Date` 存成 ISO 串。
- key 必须非空字符串，否则 `set` reject。
- 写盘串行化 + 临时文件 `rename` 原子替换；**以 `set` resolve 为准**，退出前的 flush 不保证完成。
- 全异步：插件必须 `await`，否则拿不到顺序保证。

### 4.3 本插件怎么用

- 只存一份快照：键 `forecast-snapshot`，内容是 `CacheEntry`（原始预报 + `fetched_at` + 留证 `meta` + `cache_version`）。
- `initialize` 里 `N.setStore(anno.storage, safeLog)` → `await N.hydrateCache()`（读回上次快照，失败按无缓存处理）。
- 取数成功后 `saveCache()` 更新内存并 `void persistCache()`（异步落盘，失败只 `warn`，不影响播报）。
- 不做历史样本 / 准确率统计——按开发者规划由我们自己的服务端负责，服务端 API 规范未定前不实现。
- 自检里用**假存储**替身（同签名的 `get/set/delete`）验证整条读写链路，不需要真实宿主。

---

## 五、写代码前的自检清单

- [ ] 新增的事件监听，取消函数存下来了吗？
- [ ] 新增的元素，`unmount()` / `destroy()` 里会删掉吗？
- [ ] 有没有在 `initialize` 里 `await` 慢操作（>10 秒）？
- [ ] 有没有在页面里放 `onclick` 或 `<script>`？
- [ ] 新增样式用的是 `em` 还是 `px`？放对函数了吗？
- [ ] 改了 `core.ts` / `wording.ts`（气象口径）的话，**告诉产品负责人了吗**？
      （2026-12-26 起不再是红线；旧文档要求与 `rain_forecast.py` 对拍，仓库里没有该文件）
- [ ] 改的是 `.ts` 吗？改完跑 `bash tools/build.sh` 了吗（产物在 `dist/`，不再拷回仓库）？
- [ ] 有没有偷偷用 `fs` / `os` / `path` / `dns` / 子进程？自检 `[8] 合规` 组会拦
      （2026-12-13 起还拦 `node:` 前缀、动态 `require`、`process` / `__dirname` / `eval`）。
- [ ] `node selfcheck.js` 还是 **84 项**全过吗（回归 `tools/selfcheck-regressions.js` 21/21；专项 30；生命周期 4；历史失败项见 `06` P0-3）？
- [ ] `bash tools/build.sh` 退出码是 **0** 吗？（tsc 版本必须是 5.9.3；非零 = 类型检查没过）

---

## 六、交付流程踩过的坑（2026-12-13 补）

### 坑 16 · `tsc` 报 30 条 TS2580 却一直当正常

**现象**：`node "$K/tools/typescript/bin/tsc" -p tsconfig.json` 每次都打印
`Cannot find name 'require' / 'module' / 'Buffer'`，退出码 2，但 `dist/` 里照样有产物，
于是每次都被当作「编译过了」——`tools/verify_bundle.sh` 开头就是 `set -e`，
照理应该直接中断，实际却被人忽略成「环境噪音」。

**原因**：套件要求插件 `types: []`、不引 `@types/node`（模板 tsconfig 就是这么写的），
而本插件跑在主进程里，`require` / `module` / `Buffer` 是真实存在的 CommonJS 全局，
没有声明就必然报错。

**解法**：`lib/globals.d.ts` 只声明这三个名字（`require` 返回 `any`，`Buffer` 只声明
`concat(...).toString()` 这一条链路）。声明文件不产生任何运行时代码，
编译产物与声明前逐字节一致；`tsc` 退出码变 0，类型检查才真正开始起作用。
**不要**用 `@ts-nocheck` / `@ts-ignore` / `any` 大范围兜底来「解决」它。

### 坑 17 · 拿手写 JSON 跟 tsc 产物做字节比对

**现象**：`verify_bundle.sh` 里 `cmp -s dist/plugin.config.json plugin.config.json` 永远失败，
报「tsc 没有输出配置文件」，但 `dist/plugin.config.json` 明明存在且内容正确。

**原因**：`resolveJsonModule` 会把 JSON **重新序列化**（4 空格缩进 + LF）；
仓库里那份是手写的（2 空格 + CRLF）。字节永远不相等，但内容一模一样。

**解法**：改成用 node 逐键逐值比较内容（保留「tsc 没输出」「值被改写」两种失败判定）。
**教训**：校验要盯「真正要保证的东西」——这里要保证的是「配置值没被编译过程改动」，
不是「文件字节相同」。

### 坑 18 · 编译产物的字节形态绑定编译器版本

**现象**：同一份 `.ts`，用套件自带 tsc 5.4.5 与 12-05 交付包里的 5.9.3 各编一次，
`lib/config.js` / `lib/svgs.js` 不一样——差的是 `exports.fn = fn` 这句提升到文件开头还是留在函数后面。

**事实**：这两个文件是仓库里仅有的用 `export function` 的模块（其余模块都用
`module.exports = {...}` 整体导出，所以不受影响）。两种形态**语义完全相同**。

**做法**：产物与编译器版本绑定是可接受的，但要写清用的是哪个版本；
换版本重编后跑一次 `verify_bundle.sh` 并把产物一起提交，不要一半旧一半新。
