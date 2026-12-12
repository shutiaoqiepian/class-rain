> ⚠️ **过时说明（2026-12-10 补）**：本 README 对应**已废弃**的旧工程（rain-widget，只读 summary.json +
> spawn 原程序出窗方案），2026-12-02 起被「插件自算 + 纯 HTML」方案取代（见 docs/03-开发史与决策.md）。
> 其中「为什么 HTML 难做到 100%」的分析仍有参考价值；**其余全部过时，不要按它做任何事**。

# 班级降水预报 · 接入电子公告栏

## 已移除：「打开完整程序」

面板底部原来有一个「打开完整程序」入口，点它会拉起 `rain_forecast.py` 窗口。
**已按需求移除**，面板里不再出现这个入口（`grep crp-open dist/main.js` 无结果）。

移除后要保留的能力都在面板里：卡片版式、柱状图、悬停明细、今日/次日切换、关闭。
唯一失去的是「从这里跳到程序窗口」——需要看完整窗口时，直接双击程序本身即可。

空态里的「重新载入数据」按钮保留（数据是旧版程序写的时用它换一份新的），
它走 `restartProgram()`：先确认旧进程真的退出、再拉起，退不掉就放弃，
避免两个实例同时写 `summary.json`。

## 面板与程序窗口的一致性

原则：**显示文字全部由程序算，面板只排版**。

`rain_forecast.py` 的 `_summary_days()` 会把每一行要显示的文字算好再写进
`summary.json`，面板照着字段摆放，不重新拼措辞。所以同一个小时、同一场雨，
公告栏和窗口里一字不差。

| 面板元素 | 对应的程序代码 | 说明 |
|---|---|---|
| 卡片 `crp-card` | `draw_card` | 白底、圆角 12、内边距 16 |
| 标题行 `crp-title` | `draw_card` 标题段 | 「今日」+ 日期 + 右上角雨量胶囊（浅底 + 雨量色） |
| 概览条 `crp-stats` | `draw_stat_strip` / `stat_groups` | 标签灰 + 数值粗，组间细竖线；取舍顺序由程序决定 |
| 柱状图 `crp-chart` | `draw_chart` | 在校底带、25/50/75/100 网格、最猛一小时的毫米数、「现在」蓝线胶囊 |
| 悬停条 `crp-tip` | `draw_chart` 的 hover | 逐时原文，`mm_phrase` / `wmo_text` 的口径不走第二套 |
| 下雨时段行 `crp-seg` | `draw_seg_row` | 左竖条按雨量取色；两行：时段/跨度/概率 + 说明/等级 |
| 无时段提示 `crp-none` | `draw_card` 空态 | 「无下雨时段（各小时下雨概率都没到 X%）」 |

三处仍是本面板自己的，不在「照程序还原」范围内：

1. 顶部那一条日期切换与关闭按钮（程序窗口没有）
2. 竖版 80% 尺寸（程序是横版；公告栏是 768×1026 竖屏，横版放不下）
3. 字号按可用宽度等比适配（不能照搬像素，否则在 600px 宽的面板里只有 6px）

## 怎么看到效果

**先分清两个公告栏**——这台机器上同时存在两个：

| | 已安装版 | DevKit 开发版 |
|---|---|---|
| 位置 | `~/.local/share/com.yt437700.anno-elec/` | `/media/iflytek/用户盘/anno-plugin-devkit/` |
| 渠道 | **beta** | **dev** |
| 外部插件 | 关（日志 `external-plugins-disabled`） | 开 |
| 能不能看到本插件 | **不能** | 能 |

所以：

```bash
# 官方原版命令（推荐，最干净）
bash "/media/iflytek/用户盘/anno-plugin-devkit/scripts/start-dev.sh"
```

或本项目的便利脚本（同样直启，只是多打印版本、并在 12 秒后替你 grep 一遍日志确认插件有没有加载）：

```bash
bash "/home/iflytek/WorkBuddy/2026-11-25-22-49-46/rain-widget/启动开发版公告栏.sh"
```

两个脚本都**不拦截自动更新**了，起法一致、效果一致。

起来后：公告页顶部出现摘要条 → 点它 → 天气窗口弹出（`float` 模式会置顶漂浮在公告栏上方）。

**只看设计不看运行**：打开 `预览-摘要条.html`，六种状态平铺。

**验证是否真的加载**：

```bash
grep class-rain "/media/iflytek/用户盘/anno-plugin-devkit/data/logs/app.log" | tail
```

应看到 `摘要条已挂载 pageGeneration=…` 与 `已从公告页移除内置天气元素 1 个`。

## 一句话

公告栏顶部常驻一条天气摘要，点一下，**原程序自己以独立窗口出来**（可置顶漂浮在公告栏上方）。
界面不是"还原"的——它跑的就是 `rain_forecast.py` 本体，所以字体、行距、柱状图、悬停明细、
字号缩放、滚动、预警条、所有交互 100% 是原版，不存在还原度损失。

## 为什么只有这条路能做到 100%

HTML 重写能复刻布局，但复刻不了度量：Tk 的字宽取整、行高 `lh()` 的整数截断、
Canvas 与 Tk 的描边/圆角规则、`s` 缩放因子的连乘……每处差 1px，全局就会错位。
上一版重写原型（已归档到 `参考-已弃用/`）在算法层做到了一致，在像素层做不到。

所以本方案的取舍是：**界面一分不重写，只把"窗口"和"摘要"接出来**。

## 架构

```
┌─ 公告页（Anno webview）─────────────────────────────┐
│  ┌ 插件注入的摘要条（本方案唯一的新界面）──────────┐ │
│  │ ☔ 今天 14:00–17:00 大概有中雨　⚡ 可能打雷  展开 │ │
│  └───────────────────────────────────────────────┘ │
│  公告正文……                                          │
└──────────────────────────────────────────────────────┘
        │ 点击                          ▲ 读 summary.json
        ▼                               │
┌─ 插件主进程（Node）──────────┐   ┌─ 原程序 rain_forecast.py ─┐
│ 已在跑 → SIGUSR1 抬窗        │   │ 100% 原版界面             │
│ 没在跑 → spawn --float       │──▶│ 每次刷新后写 summary.json │
└──────────────────────────────┘   └───────────────────────────┘
```

要点：**摘要不重算**。窗口横幅写什么，摘要条就显示什么——程序把 `banner_texts()`
的结果落盘，插件照抄。算法只有一份实现，永远不会出现"公告栏说小雨、窗口说基本不下雨"。

## 目录

```
rain-widget/
├─ plugin/class-rain/          插件源码（TypeScript）
│  ├─ src/main.ts              全部逻辑
│  ├─ plugin.config.json       配置（装到工作区后可直接改）
│  ├─ dist/main.js             编译产物（加载器认这个）
│  └─ tsconfig.json
├─ tests/                      回归验证（无 Electron 也能跑）
│  ├─ run.sh                   编译 + 装配 + 断言，一条命令
│  └─ test-plugin.js           假 anno/DOM 桩
└─ 参考-已弃用/                上一版 HTML 重写原型（保留作参考，不参与交付）
```

## 安装

插件已装到 DevKit 工作区：

```
/media/iflytek/用户盘/anno-plugin-devkit/workspace/plugins/class-rain/{main.js,plugin.config.json}
```

启动 `scripts/start-dev.sh`，日志 `data/logs/app.log` 里应有：

| event | 期望内容 |
|---|---|
| `plugin.init` | `class-rain` 初始化成功 |
| `plugin.log` | `摘要条已挂载 pageGeneration=… 数据源=…` |
| `plugin.log` | `已从公告页移除内置天气元素 1 个` |

改完代码重新安装：

```bash
bash rain-widget/tests/run.sh          # 先跑回归，全绿再装
cp rain-widget/plugin/class-rain/dist/main.js \
   "/media/iflytek/用户盘/anno-plugin-devkit/workspace/plugins/class-rain/main.js"
```

## 配置（`plugin.config.json`）

| 键 | 默认 | 说明 |
|---|---|---|
| `appDir` | `/home/iflytek/桌面/班级降水预报` | 原程序目录 |
| `python` | `/usr/bin/python3` | 解释器；留空自动探测 |
| `mode` | `float` | `float`=置顶漂浮在公告栏上方；`window`=普通可拖动窗口 |
| `pos` | `null` | 漂浮时左上角坐标，如 `{"x":120,"y":90}` |
| `offsetTop` | `0` | 摘要条下移量（公告页自带页头时用） |
| `barHeight` | `56` | 摘要条高度 |
| `pushContent` | `false` | 给 `<html>` 加等高上内边距，避免压住正文 |
| `pollSeconds` | `60` | 读 `summary.json` 的间隔 |
| `hideBuiltinWeather` | `true` | 把内置天气挂件从 DOM 移出去 |
| `watchdogSeconds` | `2` | 巡检间隔（内置挂件可能自己挂回来） |

程序目录里还可以放一份 `公告栏摘要条.json`，字段同上，优先级高于插件目录的配置
（内置形态下 asar 不可写，只能读程序目录，这一层是为那种情况准备的）。
不写 `appDir` 时，插件会从 `~/.class_rain_forecast_summary.json` 里的 `app_dir` 自动发现。

## 两处「两条路」怎么切

- **单独可拖动窗口**：`"mode": "window"` —— 普通窗口，能被拖、能被其它窗口盖住。
- **漂浮在公告栏上方**：`"mode": "float"` —— 窗口 `-topmost`，始终盖在公告栏上；
  配合 `pos` 摆到合适位置。

两种模式共用同一个 `rain_forecast.py`，区别只是启动参数 `--float` / `--pos=x,y`。

## 对原程序做了哪些改动

全部是**加法**，不动任何绘制代码（`rain_forecast.py` 备份在 `rain_forecast.py.改动前备份-1129`）：

1. **`export_summary()`** —— 把横幅那一句话写成 `summary.json`（程序目录 + `~/.class_rain_forecast_summary.json` 各一份，后者用于程序装在受管目录时）。
   按**内容签名**判断是否落盘，悬停重绘不会反复写盘。
2. **`--float` / `--pos=x,y`** —— 置顶标志与窗口位置，仅启动时读一次。
3. **`SIGUSR1` → `raise_window()`** —— 信号处理器只置标志，真正的抬窗在 `tick()` 主线程里做（不在信号处理器里碰 Tcl）。

想撤销：把备份文件覆盖回去即可，插件会退回"只显示、唤不起"的状态。

## 与内置 weather 的关系

内置 `weather` 编译在 `app.asar` 里，外部插件无法复用它的 id，DevKit 也没有关闭开关。
本方案**不修改 `app.asar` 任何文件**，只做 DOM 层面的临时移除：

- 目标节点：`#anno-weather-panel`（紧凑挂件）、`#anno-weather-modal`（详情弹层）
- 时机：摘要条挂载后立即清一次 + 每 `watchdogSeconds` 巡检一次
- 页面重载后是全新文档，内置插件会重新挂载，巡检会再清掉

升级公告程序后如果它换了节点 id，改 `src/main.ts` 里的 `BUILTIN_SELECTORS` 即可。

## 一致性审计：展开后是否与原程序一致

**结论：一致，但严格说不是"一致"，而是"同一个东西"。**

插件里没有任何绘图代码——全文件只创建两个 DOM 节点（`<style>` + 一个 56px 的 `<div>`），
没有 canvas、没有图表、没有卡片。点开之后它 `spawn` 的就是原程序本体：

```js
spawn(pythonBin(cfg), [mainPy, "--float", "--pos=x,y"], { cwd: cfg.appDir, detached: true })
```

所以要比的不是"像不像"，而是**插件加的那两个参数会不会改变画面**。
这一点是可测的，测过了：

```bash
bash rain-widget/tests/audit-expanded.sh
```

| 项目 | 做法 | 结果 |
|---|---|---|
| 时间干扰 | 把 `datetime.utcnow/now` 钉死在同一时刻（`tests/audit_run.py`） | 两次运行状态完全相同 |
| 变量隔离 | A：`--pos=40,40`；B：`--pos=40,40 --float` | 唯一差别就是插件的 `--float` |
| 比对 | 截整屏，逐像素 diff | **0 个像素不同**，两张 PNG 字节数相同（192545B） |
| 截图有效性 | 检查非黑区域 | 窗口 1920×951 完整在画面内，非空白 |
| 文案一致性 | 程序写出的 `summary.json` vs 窗口横幅 | 标题、副标**逐字相同** |

产物：`tests/out/展开视图.png`（按 `--float` 启动后截的完整窗口），可直接与你自己双击出来的窗口对照。

`--float` 只做一件事——`root.attributes("-topmost", True)`；`--pos` 只做
`root.geometry("+x+y")`。两者都在 `__init__` 里、任何绘制之前执行，不参与 `redraw()`。

## 验证

```bash
bash rain-widget/tests/run.sh
```

18 项断言，覆盖：样式注入、摘要条挂载、内置挂件移除、挂回后巡检再移除、
首屏文案与强调色、轮询更新、点击唤起（真实 spawn，校验 `--float`）、
已在运行则只抬窗不重复开窗、无 warn/error 日志、卸载清理。

另有手工验证（已执行）：程序侧 `summary.json` 内容正确、`SIGUSR1` 两次不崩、
退出后 `config.json` 未被改动。

审计用的当天演示数据（`demo_data.json` 是 11-13 的，直接跑会显示"无数据"），
日期过期了就重新生成：

```bash
cd "/home/iflytek/桌面/班级降水预报"
python3 -c "
import json, datetime as dt
d=json.load(open('demo_data.json')); old=dt.date(2026,11,13); delta=(dt.date.today()-old).days
f=lambda s:(dt.date(*[int(x) for x in s.split('T')[0].split('-')])+dt.timedelta(days=delta)).isoformat()+('T'+s.split('T')[1] if 'T' in s else '')
for k in ('time','sunrise','sunset'): d.get('daily',{}).__setitem__(k,[f(x) for x in d['daily'][k]]) if k in d.get('daily',{}) else None
d['hourly']['time']=[f(x) for x in d['hourly']['time']]
json.dump(d,open('/home/iflytek/WorkBuddy/2026-11-25-22-49-46/rain-widget/tests/fixtures/demo-today.json','w'),ensure_ascii=False)
"
```

## 套件会自动更新，而且会重启窗口（2026-12-01 实测）

DevKit 每次启动都会：检查更新（+1s）→ 下载（约 40s）→ 安装（约 +46s）→ **退出进程**。
日志里就是这条链：

```
11:38:46  update-check-start    currentVersion=1.5.10014
11:38:54  update-download-start targetVersion=v1.5.10027
11:39:32  update-download-success
11:39:32  update-install-start   note: installer will replace files
11:39:32  app-exit    quit
11:39:32  update-install-result  result=succeeded, state=restarting
```

**但它一次都没装成功。** 三次会话、四次安装之后，`app.asar` 里 `package.json` 的
`version` 仍是 `1.5.10014`，文件 mtime 仍是 `1980-01-01`（归档时间戳，说明没被覆盖）。
下一次启动报的 `currentVersion` 也还是 `1.5.10014`。所以这是个**只重启、不升级**的死循环：
每次启动约 45 秒后窗口就被它自己关掉。

### 真正的原因（2026-12-01 18:41 安装器日志实锤）

之前推的「/tmp 跨文件系统导致 rename 失败」是**错的**——把 TMPDIR 指进套件内（同一 ext4）
之后，18:41 那次仍然照旧。安装器自己写了日志：

```
~/.local/share/com.yt437700.anno-elec.update-task/upd-*/installer.log
```

里面是这条链：

```
[update] source: /media/.../anno-plugin-devkit/tmp/anno-elec-update-XXXX/staging
[update] detected running instance: PID 5147
[update] executable: /home/iflytek/.local/share/com.yt437700.anno-elec/anno-elec
...
[update] found 8 running anno-elec instances
[update] stopping PID 5147 … 10038
[update] backing up current installation
[update] installation completed
```

两个结论：

1. **它杀掉机器上所有 `anno-elec` 进程**，不区分是 DevKit 还是已安装版。所以窗口在
   启动约 45 秒后必然消失——那不是崩溃，是被安装器主动停掉的。
2. **它把新版本装进 `~/.local/share/com.yt437700.anno-elec/`**，而**不是** U 盘里的
   DevKit。所以 `VERSION.json` / `app.asar` 一直是 `1.5.10014`，看起来像「没装上」，
   其实是装到别处去了：已安装版已经被换成了 `1.5.10027`（dev 渠道）。

**这违反「只动开发版」的约束**：只要启动 DevKit，它就会去改已安装版。
DevKit 内没有任何开关能关掉它：

- `build-info.json`（版本号的来源）在 `app.asar` 里，不能改
- 更新检查的域名 `api1-anno-elec.theflashstar.com` 与公告接口**共用**，单独屏蔽会一起断掉
- 下载域名由服务端下发（本次是 `api2-…`），不能预先写死
- 没有 `--no-update` 之类参数，`autoDownload` 硬编码为 `true`

也就是说：**只要还有新版本可下，DevKit 每次启动都会重启一次并改写已安装版**。

网络层拦截（私有挂载命名空间改 hosts）试过一版，**已按要求回退**，
现在脚本就是朴素启动、不再挡更新——想继续待在开发版上，就在它动手前自己手动关程序。
详见文末「已回退：自动更新拦截不再启用」。

被覆盖的只是**运行中的会话**，不是你的代码：`workspace/plugins/` 与 `data/` 都在
`runtime/` 之外，更新不碰它们（README 原文："升级套件时会被替换；你的插件与数据都在
`workspace/`、`data/`"）。实测我 11:41 装进去的 `main.js`（46091 字节）在更新之后仍在。

### 更新/重启后要重做什么（重装清单）

更新只杀会话、不删文件，但**工作区里的 `main.js` 会停在旧版本**——因为改完源码只重新编译到
`plugin/class-rain/dist/`，`workspace/` 那份是手工同步的副本，容易忘。每次改完都跑这三步：

```bash
cd "/home/iflytek/WorkBuddy/2026-11-25-22-49-46/rain-widget"

# 1) 编译 + 全套回归（会自动把产物装配到 tests/，但不管 workspace/）
bash tests/run.sh

# 2) 同步到 DevKit 工作区（这一步最容易漏）
cp plugin/class-rain/dist/main.js     "/media/iflytek/用户盘/anno-plugin-devkit/workspace/plugins/class-rain/main.js"
cp plugin/class-rain/plugin.config.json "/media/iflytek/用户盘/anno-plugin-devkit/workspace/plugins/class-rain/plugin.config.json"

# 3) 校验 md5 一致，然后重启开发版（插件无 HMR）
md5sum plugin/class-rain/dist/main.js "/media/iflytek/用户盘/anno-plugin-devkit/workspace/plugins/class-rain/main.js"
```

程序侧（`~/桌面/班级降水预报/rain_forecast.py`）的改动**不受套件更新影响**，它在套件目录之外。
改动前的备份在 `rain_forecast.py.改动前备份-1201`。

## SDK 陷阱（踩过的两个）

**一、`AnnoElement.querySelector` 有缺陷，不能用。**
真机日志：

```
挂载摘要条失败：Failed to execute 'querySelector' on 'Document':
'32c8c72c27d5b16a@r10' is not a valid selector.
```

它把元素句柄（`<session>@rNN`）当成选择器发给了渲染进程。SDK 文档里写了这条，
但很容易忽略。**只能用 `dom.querySelector(...)` 做文档级查询**；
更稳的做法是像现在这样——`createElement` 逐个建子节点并持有引用，完全不查询。

**二、失败时不能把内置挂件删掉。**
巡检每 2 秒清一次 `#anno-weather-panel`。如果自己的摘要条没挂上还继续清，
结果就是"内置没了、我们的也没有"，界面上什么都不剩。现在加了联锁：
`if (!barEl) return;` —— 自己的条不在，就一律不动内置的。

这两条都写进了回归测试（`tests/test-plugin.js`），桩会忠实复现第一条的异常，
再犯会立刻红。

## 已回退：自动更新拦截不再启用

曾经在启动脚本里用 `unshare -m` 起私有挂载命名空间、把临时 hosts（只含
`127.0.0.1 api2-anno-elec.theflashstar.com`）绑到 `/etc/hosts`，靠「下载不下来 →
不调安装器 → 不杀进程」来挡住自动更新。

**现按需求回退**：脚本已还原成最朴素的启动，不碰 hosts、不开命名空间、不改临时目录。

```bash
cd "$KIT" && "$RUNTIME"
```

也就是说，回到「程序自己管更新」的状态：

- 更新器会照常检查、下载、调用安装器
- 到时它会结束正在运行的实例（包括开发版），并把包装进
  `~/.local/share/com.yt437700.anno-elec/`
- 想继续待在开发版上，就在它动手前**自己手动关掉程序**

副作用已清理完毕：

- 系统 `/etc/hosts` 从未写入过该行（`grep api2 /etc/hosts` 为 0），无需 sudo 处理
- 临时 hosts 文件（`/tmp/anno-hosts.*`、`$KIT/tmp/anno-hosts.*`）无残留
- 带拦截逻辑的旧脚本留档在 `启动开发版公告栏.sh.带更新拦截备份-1201`，
  需要时改名覆盖回来即可

### 保留的边界认知

- 更新器改写的是**已安装版**，不是 DevKit；DevKit 目录本身不会被替换
- 已安装版被装成 `1.5.10027`(dev) 后，其 `externalPluginsDir=(none) configPresent=False`，
  外部插件仍被禁用——按「只动开发版」的约束没有处理它
- 想让已安装版也用上本插件，必须走厂商并入正式包，或在 DevKit 里长期开发

## 已知限制

1. **Beta / Stable 渠道不加载外部插件**（硬拦截，无环境变量可绕）。学校机器若装的是
   正式版，需要厂商把本插件并入内置，或让学校装 Dev 版。
2. **本机无法运行 Electron**（Chrome/Electron 启动即 `trap int3` 崩溃），
   所以插件的真实 UI 只在假 DOM 桩上验证过，真机首跑请对照上面的日志表。
3. **Windows 抬窗**走 PowerShell `AppActivate`，是尽力而为，不保证一定置前。
4. 摘要条依赖 `summary.json`；程序从未启动过时显示"程序还没启动，点击可打开"。
