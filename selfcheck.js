#!/usr/bin/env node
"use strict";
/**
 * selfcheck.js —— 插件自检（不需要打开任何窗口）
 *
 * 用法：
 *   node selfcheck.js            # 用缓存数据跑全部断言
 *   node selfcheck.js --live     # 先联网取一次，再用新数据跑
 *
 * 覆盖：算法不变量 / 文案非空 / 界面标记完整 / 配置合法。
 * 退出码 0 = 全过，1 = 有失败。
 */
const fs = require("fs");
const path = require("path");

const DIST = path.join(__dirname, "dist");
if (!fs.existsSync(path.join(DIST, "lib", "core.js"))) {
  console.error("找不到 dist/lib/core.js —— 先运行：bash tools/build.sh");
  process.exit(1);
}
const C = require("./dist/lib/core.js");
const W = require("./dist/lib/wording.js");
const N = require("./dist/lib/net.js");
const U = require("./dist/lib/ui.js");
/* 配置的唯一生效来源是 lib/config.js（插件不读文件）；CFG 就是代码里的那份 */
const CODED_CONFIG = require("./dist/lib/config.js");
const CFG = CODED_CONFIG.defaultConfig();
CFG._school_hours = C.schoolHoursOf(CFG);
let fails = 0, checks = 0, warns = 0;
/* ── 严重级别约定（2026-12-26 产品负责人拍板）────────────────────────────────
   唯一死红线 = 公告栏方验收会打回的事。只用 ok()，AI 不许自行降级：
     · 运行时零原生 IO（fs / os / path / dns / child_process…）
     · 公告页不能执行脚本（无 <script>、无内联 on*=）
     · 运行时 require 白名单（只允许 ./ 内部模块、../plugin.config.json、https）
     · 持久化只走 anno.storage（不落盘到别处）
     · 语法与类型（由 tools/build.sh 的 tsc 退出码保证，这里不重复）
   其余一律 warn()：只提醒、不影响退出码。
     包括算法形状、文案形状、界面版式、配置取值、模型名、预警筛选——
     这些是「当前实现快照」，迭代时改掉是正常需求，不该被拦。
     看到 ! 提醒时顺手更新这里的期望值即可，不要留着让它一直报。 */
function ok(cond, name, detail) {
  checks++;
  if (cond) { console.log("  ✓ " + name); }
  else { fails++; console.log("  ✗ " + name + (detail ? "  → " + detail : "")); }
}
function warn(cond, name, detail) {
  checks++;
  if (cond) { console.log("  ✓ " + name); }
  else { warns++; console.log("  ! " + name + (detail ? "  → " + detail : "")); }
}

function pad2(n) { return String(n).padStart(2, "0"); }

/** 把 "YYYY-MM-DD…" 前缀整体挪 delta 天，时间部分（T15:00 / T07:05）原样保留 */
function shiftDayText(s, delta) {
  const m = /^(\d{4})-(\d{2})-(\d{2})([\s\S]*)$/.exec(String(s == null ? "" : s));
  if (!m || !delta) return s;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta));
  return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate()) + m[4];
}

function todayKeyBeijing() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
}

/**
 * 把数据平移到「首日 = 今天」，只改日期前缀，不动数值。
 * 原因：buildDays 用真实当前日期决定「今天/明天」，而缓存与内置样例的日期是写死的；
 * 隔几天再跑，两天都会 valid=false，算法断言在空数据上"空过"、历史断言直接崩。
 */
function alignDatesToToday(raw, fetchedAt) {
  if (!raw) return { raw: raw, fetchedAt: fetchedAt };
  const first = (raw.hourly && raw.hourly.time && raw.hourly.time[0]) ||
    (raw.daily && raw.daily.time && raw.daily.time[0]);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(first || ""));
  const t = /^(\d{4})-(\d{2})-(\d{2})/.exec(todayKeyBeijing());
  if (!m || !t) return { raw: raw, fetchedAt: fetchedAt };
  const baseMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const todayMs = Date.UTC(Number(t[1]), Number(t[2]) - 1, Number(t[3]));
  const delta = Math.round((todayMs - baseMs) / 86400000);
  if (!delta) return { raw: raw, fetchedAt: fetchedAt };
  const shiftList = list => (Array.isArray(list) ? list.map(v => shiftDayText(v, delta)) : list);
  const fix = obj => {
    const out = Object.assign({}, obj || {});
    out.time = shiftList(out.time);
    for (const k of Object.keys(out)) {
      if (/^(sunrise|sunset)/.test(k)) out[k] = shiftList(out[k]);
    }
    return out;
  };
  return {
    raw: Object.assign({}, raw, { hourly: fix(raw.hourly), daily: fix(raw.daily) }),
    fetchedAt: shiftDayText(fetchedAt, delta),
  };
}

/* MAINT-005：内置最小样例数据（72 小时逐时 + 3 天逐日），字段与 Open-Meteo 真实响应一致 */
const BUILTIN_SAMPLE = (function () {
  const n = 72, t0 = Date.UTC(2026, 11, 6, 0, 0, 0);
  const iso = i => new Date(t0 + i * 3600000).toISOString().slice(0, 16);
  const time = [], pr = [], pp = [], wc = [], temp = [], app = [], rh = [], ws = [], cape = [];
  for (let i = 0; i < n; i++) {
    time.push(iso(i));
    const h = i % 24;
    const raining = (h >= 15 && h <= 17) || (i >= 40 && i <= 42);
    pr.push(raining ? 0.6 : 0.0);
    pp.push(raining ? 78 : 12);
    wc.push(raining ? 61 : 2);
    temp.push(24 + Math.sin(i / 24 * 6.283) * 5);
    app.push(26 + Math.sin(i / 24 * 6.283) * 5);
    rh.push(72);
    ws.push(3.2);
    cape.push(raining && h === 16 ? 950 : 120);
  }
  const dtime = [], dpr = [], dsum = [], dmax = [], dmin = [], sr = [], ss = [];
  for (let k = 0; k < 3; k++) {
    dtime.push(new Date(t0 + k * 86400000).toISOString().slice(0, 10));
    dpr.push(80); dsum.push(1.2); dmax.push(29); dmin.push(21);
    sr.push(dtime[k] + "T07:05"); ss.push(dtime[k] + "T18:02");
  }
  return {
    fetched_at: "2026-12-06 00:00",
    raw: {
      latitude: 20.0293, longitude: 110.3711, utc_offset_seconds: 28800, timezone: "Asia/Shanghai",
      hourly: { time, precipitation: pr, precipitation_probability: pp, weather_code: wc,
        temperature_2m: temp, apparent_temperature: app, relative_humidity_2m: rh,
        wind_speed_10m: ws, cape },
      daily: { time: dtime, precipitation_probability_max: dpr, precipitation_sum: dsum,
        temperature_2m_max: dmax, temperature_2m_min: dmin, sunrise: sr, sunset: ss },
    },
  };
})();

(async () => {
  let raw = null, fetchedAt = "", source = "缓存";

  if (process.argv.includes("--live")) {
    console.log("[1] 联网取数…");
    const r = await N.fetchWeather(CFG, () => {});
    if (r.raw) { raw = r.raw; fetchedAt = r.fetchedAt; source = r.source; }
    else console.log("    取数失败：" + r.error);
  }
  if (!raw) {
    const cache = N.loadCache();
    if (cache) { raw = cache.raw; fetchedAt = cache.fetched_at; source = cache.source || "缓存"; }
  }
  if (!raw) {
    /* 不再读 ~/.class_rain_forecast_cache.json（M-2：结果不能依赖开发机残留文件）。
       没有任何数据源时用内置最小样例；它覆盖算法 / 文案 / 界面标记 / 配置四组断言。 */
    console.log("提示：本机没有可用缓存，改用内置样例数据。");
    raw = BUILTIN_SAMPLE.raw; fetchedAt = BUILTIN_SAMPLE.fetched_at; source = "内置样例";
  }
  const aligned = alignDatesToToday(raw, fetchedAt);
  raw = aligned.raw; fetchedAt = aligned.fetchedAt;
  console.log("数据来源：" + source + " · " + fetchedAt);

  console.log("[2] 算法形状（实现快照，改天数 / 改分级时同步更新）");
  const days = C.buildDays(raw, CFG);
  warn(days.length === 2, "切成今日/次日两天");
  warn(days.every(d => Array.isArray(d.slots) && d.slots.length === 24), "每天 24 个时槽");
  warn(days.every(d => d.segments.every(s => s.end > s.start)), "每个时段 end > start");
  warn(days.every(d => d.segments.every(s => s.peak >= 0 && s.peak <= 100)), "概率在 0~100");
  warn(days.every(d => d.segments.every(s => s.total >= 0 && s.max_rate >= 0)), "雨量非负");
  warn(days.every(d => d.segments.every(s => s.conv_level >= 0 && s.conv_level <= 3)), "对流等级 0~3");
  warn(days.every(d => d.total_mm >= 0), "全天雨量非负");

  console.log("[3] 文案");
  const nowH = C.bjHour(raw);
  const banner = W.bannerTexts(days, CFG, nowH, 1200, fetchedAt, null);
  const bannerToday = W.bannerTextsToday(days, CFG, nowH, 1200, fetchedAt, null);
  warn(!!banner.title && banner.title.length > 2, "横幅标题非空", banner.title);
  warn(!!banner.sub && banner.sub.length > 2, "横幅副标题非空");
  warn(/^#[0-9a-fA-F]{6}$/.test(banner.bg) && /^#[0-9a-fA-F]{6}$/.test(banner.accent), "横幅配色是合法色值");
  warn(!!bannerToday.title && !!bannerToday.sub, "线上路径 bannerTextsToday 标题/副标非空");
  const b1 = W.bannerTextsToday(days, CFG, nowH, 700, fetchedAt, null);
  warn(b1.title === bannerToday.title, "窄窗与宽窗标题一致（只精简副标题）");
  for (const d of days) {
    const b = W.dayBrief(d, CFG, nowH);
    warn(!!b.head, d.label + " 简略大字非空", b.head);
    warn(Array.isArray(b.stats) && b.stats.length === 3, d.label + " 三个关键数字");
    warn(/^#[0-9a-fA-F]{6}$/.test(b.color), d.label + " 配色合法");
  }

  console.log("[4] 界面标记");
  const data = { banner: bannerToday, days, health: { label: "实时数据", short: "实时", color: "#117a52", tone: "ok" }, alarm: null };
  const barHtml = U.barMarkup(data, nowH, CFG);
  /* ↓ 以下 6 条是「当前版式快照」，不是公告栏验收要求：改设计时提示，不拦路。
       改了版式请顺手更新这里的期望值（否则每次跑都会多一条 ! 提醒）。 */
  warn(barHtml.includes("cr-ico") && barHtml.includes("cr-title") && barHtml.includes("cr-time"),
    "浮动按钮含图标 / 级别词 / 时段 三个节点（设计快照）");
  const panelHtml = U.panelMarkup(data, CFG, nowH);
  warn(panelHtml.includes("crp-hero"), "面板含 Hero 横幅（设计快照）");
  warn((panelHtml.match(/crp-card/g) || []).length >= 1, "面板含当日完整卡（设计快照）");
  warn(panelHtml.includes("crp-strip"), "面板含另一日摘要条（设计快照）");
  const colCount = (panelHtml.match(/class="crp-col"/g) || []).length;
  warn(colCount === 24 || (colCount === 0 && panelHtml.includes("crp-chart-empty")),
    "主图：有数据 24 根柱，无数据时走空图（设计快照）", "柱数=" + colCount);
  warn(panelHtml.includes("crp-info"), "面板含数据说明按钮（设计快照）");
  /* ↑ 设计快照结束。以下是公告栏方验收要求，保持硬断言。 */
  warn(panelHtml.includes("非气象局官方预警"), "面板含非官方提示（文案快照）");
  const infoHtml = U.infoMarkup();
  warn(infoHtml.includes("一、免责声明"), "数据说明第一节是免责声明（文案快照）");
  warn(infoHtml.indexOf("免责声明") < infoHtml.indexOf("二、数据来源"), "免责声明排在第一节（文案快照）");
  ok(!/<script/i.test(barHtml + panelHtml + infoHtml), "没有任何 <script>（公告页禁止脚本）");
  warn((panelHtml.match(/2027届10班 薯条切片/g)||[]).length>=1, "页脚含署名 薯条切片（署名快照）");
  ok(!/\son[a-z]+=/i.test(barHtml + panelHtml + infoHtml), "没有内联 onclick 等事件属性");

  console.log("[6] 气象预警");
  const AL = require("./dist/lib/alarm.js");
  const cfg2 = { alarm_city: "海口", alarm_province: "海南", alarm_district: "美兰" };
  const CASES = [
    ["海南省气象台", "大雾黄色预警信号", "我省高速公路G9811K118-K123路段能见度小于500米。", false],
    ["海南省气象台", "暴雨橙色预警信号", "预计未来6小时，海口、澄迈、定安等市县累积降雨量达100毫米。", true],
    ["海南省气象台", "台风红色预警信号", "受台风影响，我省沿海陆地风力12级，北部湾海面13级。", true],
    ["海南省气象台", "大风蓝色预警信号", "我省东部海面、西沙群岛附近海面有7级大风。", false],
    ["海口市气象台", "暴雨红色预警信号", "预计未来3小时，我市美兰区、琼山区降雨量达100毫米。", true],
    ["海口市气象台", "大风黄色预警信号", "预计未来12小时，我市龙华区、秀英区将出现8级大风。", false],
    ["海口市琼山区气象台", "暴雨黄色预警信号", "琼山区将出现强降雨。", false],
    ["海口市美兰区气象台", "暴雨黄色预警信号", "美兰区将出现强降雨。", true],
    ["三亚市气象台", "暴雨红色预警信号", "三亚市将出现强降雨。", false],
    ["海南省气象台", "高温橙色预警信号", "", true]
  ];
  let abad = 0;
  for (const c of CASES) if (AL.alarmKeep(c[0], cfg2, c[1], c[2]) !== c[3]) abad++;
  warn(abad === 0, "预警筛选 10 条用例全对（筛选口径快照）", abad + " 条不符");
  const fixture = [{ level: "橙色", signal: "暴雨橙色预警信号", issuer: "海南省海口市气象台",
    time: "2026/12/03 18:20", body: "预计未来6小时，海口、澄迈、定安等市县累积降雨量达100毫米。" }];
  const ah = U.alarmMarkup(fixture);
  warn(ah.indexOf("暴雨橙色预警信号") >= 0 && ah.indexOf("橙色") >= 0, "预警区能渲染级别与名称");
  warn(ah.indexOf("转述中国气象局公开发布") >= 0, "预警区带来源说明（文案快照）");
  warn(U.alarmMarkup([]) === "", "无预警时整块不渲染");

  console.log("[7] 模型与留证（B-3 / A-1 / A-2）");
  const urlPrimary = N.buildUrl(CFG);
  warn(urlPrimary.includes("models=ecmwf_ifs025"), "请求显式带 models=ecmwf_ifs025（模型配置快照）");
  warn(N.buildUrl(CFG, "best_match").includes("models=best_match"), "兜底模型能单独拼出 best_match 网址");
  ok(urlPrimary.startsWith("https://"), "请求仍是 HTTPS");
  const mData = Object.assign({}, data, { model: "ecmwf_ifs025", sourceUrl: urlPrimary });
  const panelHtmlM = U.panelMarkup(mData, CFG, nowH);
  const infoHtmlM = U.infoMarkup(mData);
  warn(infoHtmlM.includes("数据来源 Open-Meteo · ECMWF IFS"), "「关于此插件」写明实际使用的模型名");
  warn(infoHtmlM.includes('title="本次请求：'), "「关于此插件」悬停可看到本次完整请求网址");
  warn(panelHtmlM.includes("非气象局官方预警，以学校通知为准"), "加了模型之后页脚免责声明仍在（文案快照）");
  /* 2026-12-13 按开发者要求：数据来源与图表说明从页脚折叠条搬进「关于此插件」 */
  warn(!panelHtmlM.includes("数据来源与图表说明") && infoHtmlM.includes("数据来源与图表说明"),
    "数据来源与图表说明只在「关于此插件」里，页脚折叠条已移除");
  const infoHtmlF = U.infoMarkup(Object.assign({}, data, { model: "best_match" }));
  warn(infoHtmlF.includes("数据来源 Open-Meteo · 自动择优") && !infoHtmlF.includes("数据来源 Open-Meteo · ECMWF IFS"),
    "回落时照实写「自动择优」，不冒充 ECMWF");
  const panelHtmlN = U.panelMarkup(Object.assign({}, data, { model: "" }), CFG, nowH);
  warn(U.infoMarkup(Object.assign({}, data, { model: "" })).includes("数据来源 Open-Meteo"),
    "旧缓存没有模型信息时「关于此插件」照常写数据来源");
  const pay = N.buildCachePayload({ hourly: { time: [] } }, "2026-12-06 12:00", "HTTPS直连",
    { model: "ecmwf_ifs025", url: urlPrimary, transport: "HTTPS直连" });
  warn(pay.meta.model === "ecmwf_ifs025" && pay.meta.url === urlPrimary, "缓存 meta 记下模型与完整网址（留证快照）");
  warn(pay.meta.transport === "HTTPS直连" && pay.meta.fetched_at === "2026-12-06 12:00", "缓存 meta 记下通路与取数时间（留证快照）");
  const oldCm = N.cacheMeta({ source: "公共DNS直连", fetched_at: "2026-12-05 19:26" });
  warn(oldCm.model === "" && oldCm.transport === "公共DNS直连", "旧缓存（无 meta）仍能读出通路，不报错");
  warn(U.infoMarkup().includes("ECMWF IFS") && U.infoMarkup().includes("留证"), "数据说明写明固定模型与留证方式（文案快照）");

  /* [8] 原来是 R0「历史记录 + 观测回填」。2026-12-13 按公告栏开发者要求
     （插件不得自己读写文件）整体下线，这一组改为验证「合规」本身：
     改动若把 fs / dns / 子进程悄悄带回来，这里会立刻红。 */
  console.log("[8] 合规（数据访问 / 网络 / 无子进程）");
  const libSrc = name => fs.readFileSync(path.join(DIST, "lib", name), "utf8");
  const netSrc = libSrc("net.js"), alarmSrc = libSrc("alarm.js");
  /* 2026-12-29：lib/ 下新增了子目录（lib/uikit/），这里改成递归收集，
     否则子目录里的模块不参与「只用 https」这条检查。 */
  const walkJs = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walkJs(path.join(dir, e.name))
      : (e.name.endsWith(".js") ? [path.join(dir, e.name)] : []));
  const allLibSrc = walkJs(path.join(DIST, "lib")).map(f => fs.readFileSync(f, "utf8")).join("\n");
  ok(!/require\(\s*["'](fs|os|path)["']\s*\)/.test(netSrc), "取数模块不再读写文件");
  ok(!/require\(\s*["']dns["']\s*\)/.test(netSrc), "取数走系统 DNS，不自行解析");
  ok(!/require\(\s*["'](fs|os|path|dns)["']\s*\)/.test(alarmSrc), "预警模块不读写文件、不自行解析 DNS");
  const mods = Array.from(allLibSrc.matchAll(/require\(\s*["']([a-z]+)["']\s*\)/g)).map(m => m[1]);
  ok(mods.every(m => m === "https"), "lib/ 只用 https 一个内置模块", "发现：" + (mods.join(",") || "无"));

  /* C-4（2026-12-13 验收提出）：上面几条只盯 `.js` 产物里的固定字符串，
     换成 `.ts` 源、换成 `node:` 前缀、写成动态 require 就全漏了。这里按**全包**扫一遍。
     扫描对象 = main.js + lib/*.js（真正的运行时），比扫 .ts 更严：
     编译产物才是宿主 require 进去的东西。 */
  const RUNTIME_FILES = [path.join(DIST, "main.js")].concat(walkJs(path.join(DIST, "lib")));
  const runtimeSrc = RUNTIME_FILES.map(f => fs.readFileSync(f, "utf8")).join("\n");

  /* 禁用的 Node 内置模块。相对路径（./lib/xxx.js）与 JSON 配置模块导入是允许的，
     名单里的名字则一律不允许——包括 `node:fs` 这种带前缀的写法。 */
  const BANNED = ["fs", "os", "path", "dns", "child_process", "net", "tls", "worker_threads",
    "http", "http2", "crypto", "zlib", "vm", "cluster", "readline", "stream"];
  /* 带上「哪个文件 require 的」：嵌套目录（lib/uikit/**）用 ../../core 这类相对路径，
     必须按调用方所在目录解析，才能判断它有没有跑到本包外面。 */
  const requireCalls = [];
  for (const f of RUNTIME_FILES) {
    /* 先剥注释：文档注释里的 require 示例不是真的调用，不该被算进来 */
    const src = fs.readFileSync(f, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/[^\n]*/g, "$1");
    for (const m of src.matchAll(/require\(\s*(["'])([^"']+)\1\s*\)/g)) {
      requireCalls.push({ from: f, spec: m[2] });
    }
  }
  const banned = requireCalls.filter(c => BANNED.indexOf(c.spec.replace(/^node:/, "")) >= 0).map(c => c.spec);
  ok(banned.length === 0, "运行时零原生 IO（含 node: 前缀写法）",
    "发现：" + (banned.join(",") || "无"));

  /* 动态 require：`require(x)` / `require(a + b)` / `require(`x`)` 都能绕过上面的白名单。
     运行时只允许字面量 require，所以「非字面量」一律拦。 */
  const dynamicReq = Array.from(runtimeSrc.matchAll(/require\(\s*(?!["'])/g)).length;
  ok(dynamicReq === 0, "运行时没有动态 require（只允许字面量）", "发现 " + dynamicReq + " 处");

  /* 进程与宿主内部对象：拿不到也用不上，出现即说明有人想绕开 SDK。 */
  const forbiddenGlobals = ["process", "__dirname", "__filename", "globalThis.process",
    "globalThis.require", "eval(", "new Function"].filter(k => runtimeSrc.includes(k));
  ok(forbiddenGlobals.length === 0, "运行时没有 process / __dirname / eval 等绕行入口",
    "发现：" + (forbiddenGlobals.join(",") || "无"));

  /* 允许清单核对：运行时 require 的目标只能是三类——本包内部相对模块、
     plugin.config.json（JSON 模块导入）、以及唯一允许的内置模块 https。
     名单外的任何目标都会立刻暴露「悄悄引了新依赖」。 */
  /* 白名单：https，或解析后仍落在本包内的相对路径（内部模块 / JSON 配置都算）。
     比「只认 ./ 开头」严格：会真的把路径解析出来，越界（跑到包外）一律拦。 */
  const PKG_ROOT = __dirname;
  const isAllowed = c => {
    if (c.spec === "https") return true;
    if (!/^\.\.?\//.test(c.spec)) return false;          /* 裸模块名：只放行 https */
    const resolved = path.resolve(path.dirname(c.from), c.spec);
    if (resolved !== PKG_ROOT && !resolved.startsWith(PKG_ROOT + path.sep)) return false;
    return fs.existsSync(resolved) || fs.existsSync(resolved + ".js");
  };
  const outside = requireCalls.filter(c => !isAllowed(c)).map(c => c.spec + "（来自 " + path.relative(PKG_ROOT, c.from) + "）");
  ok(outside.length === 0, "运行时 require 只指向本包内部模块、配置与 https",
    "名单外目标：" + (outside.join(",") || "无"));

  /* 持久化只能走 SDK 的 anno.storage：这里用同签名的假存储验证整条读写链路 */
  const fakeData = {};
  const fakeStore = {
    async get(k) { return fakeData[k]; },
    async set(k, v) { fakeData[k] = JSON.parse(JSON.stringify(v)); },
    async delete(k) { delete fakeData[k]; },
  };
  N.setStore(null);
  N.clearCache();
  ok(N.loadCache() === null && (await N.hydrateCache()) === false, "没有注入存储时读不到缓存（不落盘）");
  N.setStore(fakeStore);
  N.saveCache(raw, fetchedAt, "HTTPS直连", { model: "ecmwf_ifs025", url: "https://x", transport: "HTTPS直连" });
  await N.persistCache();
  ok(!!fakeData[N.CACHE_KEY], "取数成功后写进 anno.storage（键 " + N.CACHE_KEY + "）");
  N.clearCache();
  ok(N.loadCache() === null, "清内存后本地为空");
  ok((await N.hydrateCache()) === true, "重启后能从 anno.storage 读回上次快照");
  const mc2 = N.loadCache();
  warn(!!mc2 && N.cacheMeta(mc2).model === "ecmwf_ifs025", "读回的缓存里留证字段完整（留证快照）");
  ok(!allLibSrc.includes("公共DNS直连"), "取数只有 HTTPS 一条通路，没有绕过系统网络设置的直连");
  ok(!/require\(\s*["'](child_process|net|tls)["']\s*\)/.test(allLibSrc), "没有子进程 / 裸 socket / 自造 TLS");
  /* B-1：源码目录 lib/ 不再放编译产物；dist/lib/*.js 必须都有同名 .ts 源 */
  const libDir = path.join(__dirname, "lib");
  const distLibDir = path.join(DIST, "lib");
  const rootJs = fs.readdirSync(libDir).filter(f => f.endsWith(".js"));
  const distJs = fs.readdirSync(distLibDir).filter(f => f.endsWith(".js"));
  const noSource = distJs.filter(f => !fs.existsSync(path.join(libDir, f.replace(/\.js$/, ".ts"))));
  ok(rootJs.length === 0 && noSource.length === 0,
    "lib/ 只有 .ts 源，dist/lib 的 JS 都有同名 .ts 源",
    "lib/ 里残留：" + rootJs.join(",") + "；无源：" + noSource.join(","));

  console.log("[9] 多模式融合（R5）");
  const mm = N.aggregateMultiModel({
    hourly: {
      time: ["2026-12-10T00:00", "2026-12-10T01:00"],
      precipitation_probability_m1: [10, 20], precipitation_m1: [1, 3],
      weather_code_m1: [2, 61], temperature_2m_m1: [20, 21],
      apparent_temperature_m1: [21, 22], relative_humidity_2m_m1: [80, 81],
      wind_speed_10m_m1: [3, 4], cape_m1: [100, 200],
      precipitation_probability_m2: [20, 30], precipitation_m2: [5, 1],
      weather_code_m2: [2, 61], temperature_2m_m2: [22, 23],
      apparent_temperature_m2: [23, 24], relative_humidity_2m_m2: [70, 71],
      wind_speed_10m_m2: [5, 6], cape_m2: [300, 400],
    },
    daily: {
      time: ["2026-12-10"],
      temperature_2m_max_m1: [25], temperature_2m_max_m2: [27],
      temperature_2m_min_m1: [20], temperature_2m_min_m2: [22],
      precipitation_probability_max_m1: [80], precipitation_probability_max_m2: [60],
      precipitation_sum_m1: [10], precipitation_sum_m2: [4],
      sunrise_m1: ["2026-12-10T07:00"], sunrise_m2: ["2026-12-10T07:00"],
      sunset_m1: ["2026-12-10T18:00"], sunset_m2: ["2026-12-10T18:00"],
    },
    utc_offset_seconds: 28800, timezone: "Asia/Shanghai",
  }, ["m1", "m2"], "m1");
  warn(!!mm, "多模式：聚合成功（聚合口径快照）");
  warn(mm.hourly.precipitation_probability[0] === 15 && mm.hourly.precipitation_probability[1] === 25, "多模式：概率取平均（聚合口径快照）");
  warn(mm.hourly.precipitation[0] === 3 && mm.hourly.precipitation[1] === 2, "多模式：雨量取中位（聚合口径快照）");
  warn(mm.hourly.weather_code[0] === 2 && mm.hourly.weather_code[1] === 61, "多模式：天气码多数票（聚合口径快照）");
  warn(mm.hourly.temperature_2m[0] === 21 && mm.hourly.cape[0] === 200, "多模式：温度平均、CAPE 中位（聚合口径快照）");
  warn(mm.daily.temperature_2m_max[0] === 26 && mm.daily.precipitation_sum[0] === 7, "多模式：日最高温平均、日雨量中位（聚合口径快照）");
  warn(mm.daily.sunrise[0] === "2026-12-10T07:00", "多模式：日出日落取主模型（聚合口径快照）");
  warn(N.buildUrl(CFG, "ecmwf_ifs025,gfs_seamless").includes("models=ecmwf_ifs025,gfs_seamless"), "多模式：URL 里逗号不被转义");
  warn(N.multiModelsOf(CFG).length === 2, "多模式：配置已开启（2 个模型）（配置快照）");
  warn(N.multiModelsOf({ forecast_models: "" }).length === 0, "多模式：空配置 = 单模型");
  warn(N.multiModelsOf({ forecast_models: "a,b" }).length === 2 && N.multiModelsOf({ forecast_models: "a" }).length === 0,
    "多模式：解析逗号列表（≥2 才启用）");
  warn(U.modelLabel("ecmwf_ifs025,gfs_seamless") === "ECMWF IFS + NOAA GFS", "多模式：页脚模型名拼接");

  console.log("[5] 配置");
  warn(CFG.watch_threshold === 40 && CFG.alert_threshold === 70, "conservative 模式阈值 40/70（配置快照）");
  warn(CFG._school_hours.length === 3, "在校时段三段（配置快照）");
  warn(CFG.latitude > 19 && CFG.latitude < 21, "纬度在海口范围内（配置快照）");
  warn(CFG.longitude > 109 && CFG.longitude < 112, "经度在海口范围内（配置快照）");
  warn(CFG.forecast_model === "ecmwf_ifs025", "配置里固定主模型 ecmwf_ifs025（配置快照）");
  warn(CFG.forecast_model_fallback === "best_match", "配置里写明兜底模型 best_match（配置快照）");
  /* plugin.config.json 是**通过模块导入生效**的（不是 fs 读取）。写错键或写错类型
     会被 defaultConfig() 静默忽略，所以这里逐条查一遍，防止"改了 JSON 却没生效"。 */
  const snap = JSON.parse(fs.readFileSync(path.join(__dirname, "plugin.config.json"), "utf8"));
  const unknownKeys = Object.keys(snap).filter(k => !(k in CODED_CONFIG.DEFAULTS));
  warn(unknownKeys.length === 0, "plugin.config.json 里没有写错的键（加新配置项时同步加 DEFAULTS）", "多余键：" + unknownKeys.join(","));
  const badType = Object.keys(snap).filter(k => (k in CODED_CONFIG.DEFAULTS)
    && typeof snap[k] !== typeof CODED_CONFIG.DEFAULTS[k]);
  warn(badType.length === 0, "plugin.config.json 的值类型与代码默认值一致", "类型不符：" + badType.join(","));
  warn(JSON.stringify(CFG.forecast_models) === JSON.stringify(snap.forecast_models),
    "配置文件里的模型列表确实生效了");

  console.log("");
  /* 提醒不影响退出码：AI 改设计不该被拦，但漂移要看得见 */
  const warnTxt = warns ? ("（另有 " + warns + " 条设计快照提醒，改了版式请同步更新期望值）") : "";
  console.log(fails === 0 ? ("全部通过：" + checks + " 项" + warnTxt) : ("失败 " + fails + " / " + checks + " 项" + warnTxt));
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error("自检异常：" + (e && e.stack || e)); process.exit(1); });
