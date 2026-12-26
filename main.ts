"use strict";
import type { AnnoAPI, AnnoElement, AnnoWebviewReadyState } from "./lib/anno-sdk";
import type { PluginConfig, Day, Banner, AlarmItem, PanelData, DayOutlook, AirQuality } from "./lib/types";
/**
 * class-rain —— 班级降水预报 · 公告栏插件
 *
 * 分层（改代码只改 .ts，同名 .js 是编译产物）：
 *   lib/core.ts     纯算法：分段 / 分级 / 对流 / 概率校准（改它要与 rain_forecast.py 对拍）
 *   lib/wording.ts  纯文案：横幅大字、按钮短语、模型名
 *   lib/net.ts      取数与缓存：只走 HTTPS 直连；快照写 SDK 的 anno.storage
 *   lib/ui.ts       纯界面：静态 HTML + CSS，面板内字号一律 em
 *   lib/config.ts   配置：DEFAULTS + plugin.config.json（JSON 模块导入，不读文件）
 *   main.ts         本文件：只做生命周期、挂载、点击、定时刷新
 *
 * 铁律：公告页不能执行脚本。交互一律 addEventListener 绑元素 id，
 * 不能用 onclick=""，也不能用元素级 querySelector（SDK v1 缺陷，恒返回空）。
 */
import C = require("./lib/core");
import W = require("./lib/wording");
import N = require("./lib/net");
import U = require("./lib/ui");
import A = require("./lib/alarm");
import Y = require("./lib/weekly");
import CFG = require("./lib/config");

const PLUGIN_ID = "class-rain";

/** 配置 = lib/config.ts 的 DEFAULTS + plugin.config.json 覆盖；这里只补在校时段 */
function loadConfig(): PluginConfig {
  const cfg: PluginConfig = CFG.defaultConfig();
  cfg._school_hours = C.schoolHoursOf(cfg);
  return cfg;
}

/* ------------------------------------------------------------------ 状态 */
let annoRef: AnnoAPI | null = null;
let config: PluginConfig | null = null;
let destroyed = false;
let lifecycleId = 0;   /* 同模块实例重复 initialize 时，旧请求凭这个号作废 */

let days: Day[] | null = null;
let banner: Banner | null = null;
let health: { label: string; short: string; color: string; tone: string } = { label: "正在取数…", short: "失败", color: "#7c8fa3", tone: "warn" };
let fetchedAt = "";
let source = "";
/* 留证：这次实际用的模型 id、实际请求的完整网址 */
let model = "";
let sourceUrl = "";
let lastError = "";
/* 区分「实时 / 缓存 / 过期缓存 / 无数据」四态。
   原来 healthOf() 只判有没有数据，过期缓存会落进绿色「实时数据」分支。 */
let dataKind = "none";      /* live | cache | stale | none */
let cacheAgeH: number | null = null;
let alarmNote = "";         /* 预警获取失败时的界面提示 */
/* 7 天逐日展望 + 空气质量：独立失败域，取不到就为空，绝不影响降水播报 */
let outlook: DayOutlook[] = [];
let airQuality: AirQuality | null = null;
let airNote = "";
let alarm: AlarmItem[] = [];
let alarmAt = 0;
let viewDay = 0;

let barEl: AnnoElement | null = null, styleEl: AnnoElement | null = null, maskEl: AnnoElement | null = null, panelEl: AnnoElement | null = null, infoEl: AnnoElement | null = null;
let mountedGen = -1, mountedSession: string | null = null, mountToken = 0;
let unbindBar: (() => void | Promise<void>) | null = null, unbindMask: (() => void | Promise<void>) | null = null, unbindInfo: (() => void | Promise<void>) | null = null, unbindPanel: Array<() => void | Promise<void>> = [];
/* 主程序事件订阅的取消函数（anno.events.on 返回同步函数），destroy 时统一取消 */
let offHostEvents: Array<() => void> = [];
let panelOpen = false, infoOpen = false;
/* 双击/连击时第二次点击会在 panelOpen 变 true 之前进来，插出第二个面板 */
let openingPanel = false;
let closingPanel = false;
/* 幽灵点击防护：面板刚插入时，正在途中的那次点击会被新订阅的监听器再收到一遍，
   表现为「点一下摘要条，面板自己又切了一次天」。冷却期内一律忽略。 */
let panelGuardUntil = 0;
let pollTimer: ReturnType<typeof setInterval> | null = null;

function errText(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

function safeLog(level: string, msg: string) {
  try {
    if (!annoRef) return;
    const lg = annoRef.logger;
    const fn = level === "error" ? lg.error : level === "warn" ? lg.warn : level === "info" ? lg.info : lg.debug;
    fn.call(lg, "[class-rain] " + msg);
  } catch (e: unknown) { /* 日志失败不影响主流程 */ }
}

function readyState(): AnnoWebviewReadyState | null {
  try { return annoRef ? annoRef.mainwindow.webview.readyState : null; } catch (e: unknown) { return null; }
}
function mountAllowed() {
  const st = readyState();
  return !!(st && st.mountAllowed);
}

/* 统一按北京时间（UTC+8）判定「今天 / 现在」，不再跟本机时区走。
   取数接口已经固定 timezone=Asia/Shanghai，两边口径就一致了。
   在 +8 的机器上行为与改前完全相同；机器时区被改成别的也不会错位。 */
function bjParts() {
  const d = new Date();
  const total = d.getUTCHours() * 60 + d.getUTCMinutes() + 8 * 60;
  const m = ((total % 1440) + 1440) % 1440;
  return { h: Math.floor(m / 60), mm: m % 60 };
}
function nowHour() { return bjParts().h; }
function nowHourFrac() { const p = bjParts(); return p.h + p.mm / 60; }
/* 主进程里没有 window：原来 try{window.innerWidth}catch{1200} 恒返回 1200 兜底，
   导致横幅字数预算按 1200 算（真实视口是 768）。改用配置里的固定视口宽度。 */
function windowWidth() {
  const v = Number(config && config.viewportWidth);
  return (Number.isFinite(v) && v > 0) ? v : 768;
}

function recompute() {
  if (!days || !config) return;
  /* 摘要只显示当日的：今天有有效数据时统一用 dayBrief(今天)，今天无效才回退 bannerTexts。 */
  banner = W.bannerTextsToday(days, config, nowHour(), windowWidth(), fetchedAt, lastError, nowHourFrac());
}

function healthOf() {
  if (!days) {
    return { label: lastError || "正在取数…", short: "失败", color: "#a85000", tone: "bad" };
  }
  if (C.bannerNoData(days, fetchedAt)) {
    return { label: "没有可用数据 · " + (fetchedAt || "未知"), short: "失败", color: "#a85000", tone: "bad" };
  }
  /* 过期缓存必须标橙色并写明「已过期 N 小时」，绝不能落进绿色「实时数据」 */
  if (dataKind === "stale") {
    const h = cacheAgeH === null ? "?" : Math.round(cacheAgeH);
    return { label: "缓存数据（已过期 " + h + " 小时） · " + (fetchedAt || "时间未知"), short: "过期", color: "#a85000", tone: "warn" };
  }
  if (dataKind === "cache") {
    return { label: "缓存数据 · " + (fetchedAt || "时间未知"), short: "缓存", color: "#556a80", tone: "warn" };
  }
  return { label: "实时数据（" + (source || "未知通路") + "） · " + fetchedAt, short: "实时", color: "#117a52", tone: "ok" };
}

let refreshPromise: Promise<void> | null = null;

function refresh() {
  if (refreshPromise) return refreshPromise;
  let p: Promise<void>;
  p = doRefresh().finally(function () { if (refreshPromise === p) refreshPromise = null; });
  refreshPromise = p;
  return refreshPromise;
}

async function doRefresh() {
  if (destroyed) return;
  const cfg = config;
  if (!cfg) return;
  const life = lifecycleId;
  safeLog("info", "开始取数");
  try {   /* 整条刷新链路兜住异常，避免 unhandled rejection */
  const res = await N.fetchWeather(cfg, function (round: number, sec: number) {
    health = { label: "正在重试取数 · 第 " + round + " 轮 · " + sec + " 秒", short: "失败", color: "#a85000", tone: "warn" };
    void paintBar();
  });

  if (destroyed || life !== lifecycleId) return;   /* 卸载后不再写缓存、不再渲染 */
  if (res.raw) {
    const builtDays: Day[] = C.buildDays(res.raw, cfg);
    days = builtDays;
    try { outlook = Y.buildOutlook(res.raw, cfg); } catch (e: unknown) { outlook = []; safeLog("warn", "逐日展望解析失败：" + errText(e)); }
    fetchedAt = res.fetchedAt;
    source = res.source;
    model = res.model || "";
    sourceUrl = res.url || "";
    lastError = "";
    dataKind = "live";
    cacheAgeH = null;
    /* 把请求网址、实际模型、通路、取数时间一起写进缓存，事后可复查 */
    N.saveCache(res.raw, res.fetchedAt, res.source, { model: model, url: sourceUrl, transport: res.source });
    safeLog("info", "取数成功 " + res.source + "（模型 " + (model || "未知") + (res.fallback ? "，主模型失败已回落" : "") + "） · 今日 " +
      builtDays[0].total_mm + "mm / 次日 " + builtDays[1].total_mm + "mm");
  } else {
    const cache = N.loadCache();
    if (cache) {
      days = C.buildDays(cache.raw, cfg);
      try { outlook = Y.buildOutlook(cache.raw, cfg); } catch (e: unknown) { outlook = []; }
      fetchedAt = cache.fetched_at || "";
      /* 统一成「缓存（<原通路>）」，避免与实时串「实时数据（通路）」混淆；
         真正的文案判定在 healthOf()，这里只负责把「这是缓存」这件事表达清楚。 */
      source = "缓存（" + (cache.source || "未知通路") + "）";
      const cm = N.cacheMeta(cache);       /* 页脚照样写得出当时用的模型 */
      model = cm.model; sourceUrl = cm.url;
      cacheAgeH = N.cacheAgeHours(cache);
      dataKind = N.isStale(cache, cfg.staleHours) ? "stale" : "cache";
      lastError = dataKind === "stale" ? "数据已过期" : "";
      safeLog("warn", "取数失败，改用缓存：" + res.error);
    } else {
      days = null;
      dataKind = "none";
      cacheAgeH = null;
      lastError = res.error || "取数失败";
      safeLog("error", "取数失败且无缓存：" + lastError);
    }
  }
  health = healthOf();
  recompute();
  await paintBar();
  if (panelOpen) await renderPanel();
  } catch (e: unknown) {
    if (destroyed || life !== lifecycleId) return;
    safeLog("warn", "取数流程异常：" + errText(e));
    health = { label: "取数异常 · 稍后自动重试", short: "失败", color: "#a85000", tone: "warn" };
    try { await paintBar(); } catch (e2) { /* ignore */ }
  }
}

/* ------------------------------------------------------------------ 空气质量（失败静默，独立失败域） */
let airInflight: Promise<void> | null = null;
let airSeq = 0;
const AIR_DEDUP_MS = 20 * 60 * 1000;
let airAt = 0;

function refreshAir(force?: boolean): Promise<void> {
  const cfg = config;
  if (!cfg || !cfg.air_quality_enabled) return Promise.resolve();
  if (!force && Date.now() - airAt < AIR_DEDUP_MS) return Promise.resolve();
  if (airInflight) return airInflight;
  const seq = ++airSeq;
  const p = airRun(seq, cfg);
  airInflight = p;
  void p.finally(function () { if (airInflight === p) airInflight = null; }).catch(function () {});
  return p;
}

async function airRun(seq: number, cfg: PluginConfig): Promise<void> {
  try {
    const res = await N.fetchAirQuality(cfg);
    if (destroyed || seq !== airSeq) return;
    if (res.raw) {
      const aq = Y.buildAirQuality(res.raw, res.fetchedAt, res.url);
      airQuality = aq;
      airNote = "";
      airAt = Date.now();
      safeLog("info", "空气质量：" + (aq ? (aq.level + " AQI " + aq.aqi) : "暂无有效数据"));
    } else {
      airQuality = null;
      airNote = "空气质量暂时取不到，不影响降水预报";
      safeLog("warn", "空气质量取数失败（不影响降水）：" + res.error);
    }
  } catch (e: unknown) {
    if (destroyed || seq !== airSeq) return;
    airQuality = null;
    airNote = "空气质量暂时取不到，不影响降水预报";
    safeLog("warn", "空气质量流程异常（不影响降水）：" + errText(e));
  }
  if (destroyed || seq !== airSeq) return;
  if (panelOpen) await renderPanel();
}

/* ------------------------------------------------------------------ 气象预警（失败静默） */
let alarmInflight: Promise<void> | null = null;
let alarmSeq = 0;
const ALARM_DEDUP_MS = 20 * 60 * 1000;

function refreshAlarm(force?: boolean): Promise<void> {
  const cfg = config;
  if (!cfg) return Promise.resolve();
  if (!cfg.alarm_enabled) return Promise.resolve();
  if (!force && Date.now() - alarmAt < ALARM_DEDUP_MS) return Promise.resolve();
  if (alarmInflight) return alarmInflight;   /* 同一时刻只有一个预警请求 */
  const seq = ++alarmSeq;
  const p = alarmRun(seq, cfg);
  alarmInflight = p;
  void p.finally(function () { if (alarmInflight === p) alarmInflight = null; }).catch(function () {});
  return p;
}

async function alarmRun(seq: number, cfg: PluginConfig): Promise<void> {
  /* 超过 alarm_cache_minutes 的旧预警不能继续当「当前预警」展示 */
  if (alarm.length && alarmAt && Date.now() - alarmAt > cfg.alarm_cache_minutes * 60000) {
    alarm = [];
    alarmAt = 0;
    alarmNote = "预警信息已过期，正在重新获取";
  }
  try {
    const items = await A.fetchAlarms(cfg);
    if (destroyed || seq !== alarmSeq) return;   /* 过期响应直接丢弃 */
    const fresh = items || [];
    /* 真机曾出现：nmc 返回空列表把已有预警覆盖成 0 条，
       紧接着刷新就没了；但直接 curl 同一接口三次都稳定返回那 1 条。
       这是接口短时抖动，不是「今天真的没预警」。按「宁可漏报不可误报」：
       空结果时先看缓存里有没有还没过期的预警，有就保留旧预警、写明是上次的，不要清掉。 */
    if (!fresh.length && alarm.length) {
      alarmNote = "这次预警接口没有返回，显示的还是上次预警" +
        (alarmAt ? "（" + alarmTimeText(alarmAt) + "）" : "");
      safeLog("warn", "预警接口返回空，保留上次 " + alarm.length + " 条，不覆盖缓存");
      if (panelOpen) await renderPanel();
      return;   /* 不更新 alarmAt、不写缓存，等下一轮真正取到再撤掉提示 */
    }
    alarm = fresh;
    alarmAt = Date.now();
    alarmNote = "";   /* 取数成功，撤掉失败提示 */
    A.saveCache(alarm);
    safeLog("info", "气象预警 " + alarm.length + " 条" +
      (alarm.length ? "：" + alarm.map(function (a: AlarmItem) { return (a.level || "") + (a.signal || ""); }).join("、") : ""));
  } catch (e: unknown) {
    if (destroyed || seq !== alarmSeq) return;
    safeLog("warn", "预警获取失败（不影响降水）：" + errText(e));
    /* 旧预警保留（上面 try 里失败时不会覆盖），这里只在完全为空时兜底读缓存，
       并在界面上说清楚「这是上次的预警」——否则学生会以为今天没有预警。 */
    let fromCache = false;
    if (!alarm.length) {
      const c = A.loadCache(cfg.alarm_cache_minutes);
      if (c) { alarm = c; alarmAt = A.cacheTime(); fromCache = true; }
    }
    alarmNote = alarm.length
      ? "预警获取失败，显示的是上次预警" + (alarmAt ? "（" + alarmTimeText(alarmAt) + "）" : "")
      : "预警获取失败，暂时没有预警信息";
    if (fromCache) safeLog("info", "改用预警缓存 " + alarm.length + " 条");
  }
  if (destroyed || seq !== alarmSeq) return;
  if (panelOpen) await renderPanel();
}

/** 把时间戳写成「M月D日 HH:MM」（如「12月18日 10:25」） */
function alarmTimeText(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return p(d.getMonth() + 1) + "月" + p(d.getDate()) + "日 " + p(d.getHours()) + ":" + p(d.getMinutes());
}

/* ------------------------------------------------------------------ 浮动按钮 */
/* 浮动按钮不占版面：不改 body 的 padding / transform / margin。
   旧版本贴底时曾给 body 补过 76px padding-bottom，这里在挂载时清零。 */
/* 旧版本贴底时曾给 body 补过 76px padding-bottom，
 *   这里原来无条件写回 0px——等于插件单方面改宿主页面的版式。
 *   现在只在「body 当前的 padding-bottom 确实是我们历史上写过的那 76px」时才清零，
 *   页面自己的内边距一律不碰。浮动卡片本身是 position:fixed + z-index，不占正文流，
 *   所以不清零也不会压短公告内容。 */
async function clearBodyPadding() {
  if (!annoRef) return;
  try {
    const dom = annoRef.mainwindow.webview.dom;
    const body = await dom.querySelector("body");
    if (!body) return;
    const cur = await body.getAttribute("style");
    /* 只认「我们写过的 76px」这一种残留，其它值一律不动 */
    if (cur && /padding-bottom\s*:\s*76px/i.test(cur)) {
      await body.setStyle("padding-bottom", "0px");
      safeLog("info", "清掉历史遗留的 body padding-bottom:76px");
    }
  } catch (e: unknown) { safeLog("warn", "清理 body 内边距失败：" + errText(e)); }
}

async function unmount() {
  mountToken++;   /* 让还在 await 里的挂载/开面板流程立刻作废 */
  autoCloseStop();   /* 卸载/刷新时不能留下自动关闭的 interval */
  /* unmount 时如果数据说明还开着，这条订阅也要退掉 */
  const offs = [unbindBar, unbindMask, unbindInfo].concat(unbindPanel);
  for (const off of offs) { if (off) { try { await off(); } catch (e: unknown) { /* ignore */ } } }
  unbindBar = null; unbindMask = null; unbindInfo = null; unbindPanel = [];
  const els = [infoEl, panelEl, maskEl, barEl, styleEl];
  for (const el of els) { if (el) { try { await el.remove(); } catch (e: unknown) { /* ignore */ } } }
  infoEl = panelEl = maskEl = barEl = styleEl = null;
  panelOpen = false; infoOpen = false;
  mountedGen = -1; mountedSession = null;
}

async function paintBar() {
  if (!barEl || !banner || !annoRef) return;
  try {
    const dom = annoRef.mainwindow.webview.dom;
    /* 没有数据时不要用 barBrief 的默认文案覆盖掉失败态，
       barMarkup() 已经按 health.tone 渲染了「取数失败 / 正在取数」。 */
    if (!days) {
      /* 首次取数失败时 days 一直是 null，旧代码在这里直接 return，
         按钮永远停在「正在取数…」。这里按 health 重画整块按钮（点击监听在 barEl 上，不受影响）。 */
      await barEl.setInnerHTML(U.barMarkup({ banner: banner, health: health, days: [] }, nowHour(), config || undefined));
      return;
    }
    /* 补 nowHour：按钮只提示当天还没发生的降水，已下完的段不再报 */
    const brief = W.barBrief(days[0], config, nowHour());
    const t = await dom.querySelector("#cr-title");
    if (destroyed || !annoRef || !barEl) return;
    const tm = await dom.querySelector("#cr-time");
    if (destroyed || !annoRef || !barEl) return;
    const ico = await dom.querySelector("#cr-ico");
    if (destroyed || !annoRef || !barEl) return;
    if (t) await t.setTextContent(brief.word);
    if (destroyed || !annoRef || !barEl) return;
    if (tm) await tm.setTextContent(brief.time);
    if (destroyed || !annoRef || !barEl) return;
    if (ico) {
      const wx = W.weatherOf((days && days[0]) || null, config);
      await ico.setInnerHTML(U.wxIconHtml(wx));
    }
  } catch (e: unknown) { safeLog("warn", "刷新摘要条文字失败：" + errText(e)); }
}

async function mount() {
  const cfg = config;
  if (!annoRef || destroyed || !cfg) return;
  if (!mountAllowed()) return;
  const st = readyState();
  if (!st) return;
  if (barEl && mountedGen === st.pageGeneration && mountedSession === st.sessionId) return;
  if (barEl) await unmount();
  if (destroyed || !annoRef) return;

  const token = ++mountToken;
  const dom = annoRef.mainwindow.webview.dom;
  const stale = function () { return destroyed || token !== mountToken || !mountAllowed(); };
  let root;
  try { root = await dom.getRoot(); }
  catch (e: unknown) { safeLog("warn", "拿不到公告页根节点：" + errText(e)); return; }
  if (stale()) return;

  try {
    const style = await dom.createElement("style");
    await style.setAttribute("id", U.STYLE_ID);
    await style.setTextContent(U.barCss(cfg) + U.panelCss());
    if (stale()) return;
    await root.appendChild(style);
    styleEl = style;
    if (stale()) {
      try { await style.remove(); } catch (e: unknown) { /* ignore */ }
      styleEl = null;
      return;
    }

    if (!banner) recompute();
    const bnr: Banner = banner || W.bannerTextsToday(null, cfg, nowHour(), windowWidth(), "", lastError, nowHourFrac());
    banner = bnr;

    const bar = await dom.createElement("div");
    await bar.setAttribute("id", U.BAR_ID);
    await bar.setAttribute("data-anno-plugin", PLUGIN_ID);
    await bar.setAttribute("role", "button");
    await bar.setAttribute("title", "点击展开班级降水预报");
    await bar.setStyle("--cr-accent", bnr.accent);
    await bar.setStyle("--cr-tint", U.tintFor(bnr.accent));
    await bar.setInnerHTML(U.barMarkup({ banner: bnr, health: health, days: days || [] }, nowHour(), cfg));

    if (stale()) {
      try { await style.remove(); } catch (e: unknown) { /* ignore */ }
      styleEl = null;
      return;
    }
    await root.appendChild(bar);
    if (stale()) {
      try { await bar.remove(); } catch (e: unknown) { /* ignore */ }
      try { await style.remove(); } catch (e: unknown) { /* ignore */ }
      styleEl = null;
      return;
    }
    barEl = bar;   /* 先登记再 await：clearBodyPadding() 期间被卸载/重挂时，unmount() 才删得掉 */
    /* 浮动按钮不占版面：靠 z-index 浮在公告内容之上，body 的 padding 必须归零
       （旧版本贴底时加过 76px，这里主动清掉，避免公告内容被永久压短） */
    await clearBodyPadding();
    if (stale()) return;

    const offBar = await bar.addEventListener("click", function () {
      void openPanel().catch(function (e) { safeLog("warn", "点击处理失败：" + errText(e)); });
    });
    if (stale()) { try { await offBar(); } catch (e: unknown) { /* ignore */ } return; }
    unbindBar = offBar;
    /* 挂载瞬间可能数据后到：补刷一次，避免按钮停在「正在取数」 */
    await paintBar();
    if (stale()) return;
    mountedGen = st.pageGeneration;
    mountedSession = st.sessionId;
    safeLog("info", "摘要条已挂载 pageGeneration=" + st.pageGeneration + " 数据源=" + (source || "缓存"));
  } catch (e: unknown) {
    safeLog("error", "挂载摘要条失败：" + errText(e));
    await unmount();
  }
}

/* ------------------------------------------------------------------ 面板 */
interface PanelDataInput {
  banner: Banner;
  days: Day[];
  health: PanelData["health"];
  viewDay?: number;
  alarm?: AlarmItem[] | null;
  alarmNote?: string;
  model?: string;
  sourceUrl?: string;
  fetchedAt?: string;
  source?: string;
  outlook?: DayOutlook[];
  airQuality?: AirQuality | null;
  airNote?: string;
}

/** 纯数据组装：main 的 panelData() 与 tools/preview-panel.js 共用同一份 */
function buildPanelData(input: PanelDataInput): PanelData {
  return {
    banner: input.banner,
    days: input.days,
    viewDay: input.viewDay || 0,
    alarm: input.alarm || [],
    health: input.health,
    alarmNote: input.alarmNote || "",
    model: input.model || "",
    sourceUrl: input.sourceUrl || "",
    fetchedAt: input.fetchedAt || "",
    source: input.source || "",
    outlook: input.outlook || [],
    airQuality: input.airQuality || null,
    airNote: input.airNote || "",
  };
}

function panelData(): PanelData | null {
  if (!days || !banner) return null;
  return buildPanelData({
    banner: banner, days: days, health: health, viewDay: viewDay,
    alarm: alarm, alarmNote: alarmNote, model: model,
    sourceUrl: sourceUrl, fetchedAt: fetchedAt, source: source,
    outlook: outlook, airQuality: airQuality, airNote: airNote,
  });
}

/* 同一时刻只允许一次重绘：点 ⟳ 会让 refresh() 与 refreshAlarm() 各调一次 renderPanel，
   两条链交错时第二次的 `unbindPanel = []` 会抹掉第一次 bindPanel() 刚登记的取消函数，
   那几条订阅就再也退不掉（单插件上限 64，漏满后按钮静默失效）。 */
let renderingPanel = false, rerenderWanted = false;

async function renderPanel() {
  const cfg = config;
  if (!panelEl || !days || !cfg) return;
  if (renderingPanel) { rerenderWanted = true; return; }
  renderingPanel = true;
  try {
    const offs = unbindPanel.slice();
    for (const off of offs) { try { await off(); } catch (e: unknown) { /* ignore */ } }
    unbindPanel = [];
    const data = panelData();
    if (!data) return;
    await panelEl.setInnerHTML(U.panelMarkup(data, cfg, nowHour()));
    if (destroyed || !annoRef || !panelEl) return;
    panelGuardUntil = Date.now() + 500;
    await bindPanel();
  } catch (e: unknown) { safeLog("warn", "重绘面板失败：" + errText(e)); }
  finally {
    renderingPanel = false;
    /* 期间又有人要重绘（切日 / 再点一次 ⟳）：补一次，状态以最后一次为准 */
    if (rerenderWanted && panelEl && !destroyed) {
      rerenderWanted = false;
      void renderPanel();
    }
  }
}

/* ------------------------------ 展开页 10 分钟自动关闭 ------------------------------ */
const AUTO_CLOSE_MS = 10 * 60 * 1000;
let autoCloseTimer: ReturnType<typeof setTimeout> | null = null, autoCloseEnd = 0, autoCloseLeft = 0;

function autoLeftText(ms: number) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + ":" + String(s).padStart(2, "0") + " 后自动关闭";
}

async function paintAutoLeft(ms: number) {
  if (!annoRef) return;
  try {
    const dom = annoRef.mainwindow.webview.dom;
    const el = await dom.querySelector("#crp-auto");
    if (el) await el.setTextContent(autoLeftText(ms));
  } catch (e: unknown) { /* 面板已重绘/关闭，忽略 */ }
}

function autoCloseStop() {
  if (autoCloseTimer) { clearInterval(autoCloseTimer); autoCloseTimer = null; }
  if (autoCloseEnd) autoCloseLeft = Math.max(0, autoCloseEnd - Date.now());
  autoCloseEnd = 0;
}

function autoCloseStart(ms: number) {
  autoCloseStop();
  autoCloseEnd = Date.now() + (ms > 0 ? ms : AUTO_CLOSE_MS);
  autoCloseLeft = autoCloseEnd - Date.now();
  void paintAutoLeft(autoCloseLeft);
  autoCloseTimer = setInterval(function () {
    const left = autoCloseEnd - Date.now();
    if (left <= 0) {
      autoCloseStop();
      autoCloseLeft = 0;
      safeLog("info", "展开页已自动关闭（10 分钟到）");
      void closePanel();
      return;
    }
    void paintAutoLeft(left);
  }, 1000);
}

async function bindPanel() {
  if (!annoRef) return;
  const dom = annoRef.mainwindow.webview.dom;
  const attach = async function (sel: string, fn: (ev: unknown) => void | Promise<void>) {
    try {
      const el = await dom.querySelector(sel);
      if (!el) return;
      const wrapped = function (ev: unknown) {
        if (Date.now() < panelGuardUntil) return;   // 幽灵点击：丢弃
        return fn(ev);
      };
      unbindPanel.push(await el.addEventListener("click", wrapped));
    } catch (e: unknown) {
      /* 订阅被拒绝（最常见的是撞满 64 条上限）不能当「元素不存在」吞掉：
         按钮会静默点不动，事后无从排查。 */
      safeLog("warn", "绑定 " + sel + " 失败：" + errText(e));
    }
  };
  await attach("#crp-close", function () { void closePanel(); });
  await attach("#crp-info", function () { void openInfo(); });
  await attach("#crp-reload", function () { void refresh(); void refreshAlarm(true); void refreshAir(true); });
  await attach("#crp-swap", function () {
    viewDay = viewDay === 0 ? 1 : 0;
    safeLog("info", "切换到 " + (viewDay === 0 ? "今天" : "明天"));
    void renderPanel();
  });
}

async function openPanel() {
  if (!annoRef || destroyed || !mountAllowed()) return;
  if (panelOpen) { await renderPanel(); return; }
  const token = mountToken;
  const stale = function () { return destroyed || token !== mountToken || !annoRef; };
  /* 没有数据时不再「点了没反应」，改成打开错误面板 + 重试按钮。
     注意必须放在 openingPanel 判定之前，否则失败态永远点不开。 */
  if (!days || !days.some(function (d: Day) { return d.valid; })) {
    if (openingPanel) return;
    openingPanel = true;
    const dom = annoRef.mainwindow.webview.dom;
    try {
      const root = await dom.getRoot();
      if (stale()) return;
      const mask = await dom.createElement("div");
      await mask.setAttribute("id", "cr-mask");
      const panel = await dom.createElement("div");
      await panel.setAttribute("id", U.PANEL_ID);
      await panel.setAttribute("data-anno-plugin", PLUGIN_ID);
      await panel.setAttribute("role", "dialog");
      await panel.setInnerHTML(U.errorPanelMarkup(lastError));
      if (stale()) return;
      await root.appendChild(mask);
      maskEl = mask;   /* 理由同下面正常分支：一进 DOM 就登记，打断时 unmount() 才删得掉 */
      if (stale()) {
        try { await mask.remove(); } catch (e: unknown) { /* ignore */ }
        maskEl = null;
        return;
      }
      await root.appendChild(panel);
      panelEl = panel;
      if (stale()) {
        try { await panel.remove(); } catch (e: unknown) { /* ignore */ }
        try { await mask.remove(); } catch (e: unknown) { /* ignore */ }
        panelEl = null; maskEl = null;
        return;
      }
      panelOpen = true;
      panelGuardUntil = Date.now() + 500;
      await bindPanel();
      const retry = await dom.querySelector("#crp-retry");
      if (retry) {
        unbindPanel.push(await retry.addEventListener("click", function () {
          safeLog("info", "用户点击重试");
          void refresh().then(function () { if (panelOpen) return closePanel(); });
        }));
      }
      unbindMask = await mask.addEventListener("click", function () { void closePanel(); });
      safeLog("info", "无数据，已打开错误面板");
    } catch (e: unknown) {
      safeLog("warn", "打开错误面板失败：" + errText(e));
      await closePanel();
    } finally {
      openingPanel = false;
    }
    return;
  }
  if (openingPanel) return;          /* 开面板途中再来一次点击，直接丢掉 */
  openingPanel = true;
  const dom = annoRef.mainwindow.webview.dom;
  try {
    const root = await dom.getRoot();
    if (stale()) return;
    const mask = await dom.createElement("div");
    await mask.setAttribute("id", "cr-mask");
    const panel = await dom.createElement("div");
    await panel.setAttribute("id", U.PANEL_ID);
    await panel.setAttribute("data-anno-plugin", PLUGIN_ID);
    await panel.setAttribute("role", "dialog");
    const cfg = config;
    const data = panelData();
    if (!data || !cfg) return;
    await panel.setInnerHTML(U.panelMarkup(data, cfg, nowHour()));
    if (stale()) return;
    /* 元素一进 DOM 就登记，不再等后面统一赋值：中途被打断（destroyed / 重挂）时
       只有 unmount() 找得到它；否则遮罩会永久盖在公告页上（z-index 9400），整页点不动。 */
    await root.appendChild(mask);
    maskEl = mask;
    if (stale()) {
      try { await mask.remove(); } catch (e: unknown) { /* ignore */ }
      maskEl = null;
      return;
    }
    await root.appendChild(panel);
    panelEl = panel;
    if (stale()) {
      try { await panel.remove(); } catch (e: unknown) { /* ignore */ }
      try { await mask.remove(); } catch (e: unknown) { /* ignore */ }
      panelEl = null; maskEl = null;
      return;
    }
    panelOpen = true;
    panelGuardUntil = Date.now() + 500;
    await bindPanel();
    unbindMask = await mask.addEventListener("click", function () { void closePanel(); });
    autoCloseStart(AUTO_CLOSE_MS);
    safeLog("info", "面板已打开（85vw×85vh，CSS 控制尺寸） 自动关闭=10分钟");
  } catch (e: unknown) {
    safeLog("warn", "打开面板失败：" + errText(e));
    await closePanel();
  } finally {
    openingPanel = false;
  }
}

async function closePanel() {
  closingPanel = true;
  autoCloseStop();
  autoCloseLeft = 0;
  const offs = unbindPanel.slice();
  for (const off of offs) { try { await off(); } catch (e: unknown) { /* ignore */ } }
  unbindPanel = [];
  if (unbindMask) { try { await unbindMask(); } catch (e: unknown) { /* ignore */ } unbindMask = null; }
  await closeInfo();
  if (panelEl) { try { await panelEl.remove(); } catch (e: unknown) { /* ignore */ } }
  if (maskEl) { try { await maskEl.remove(); } catch (e: unknown) { /* ignore */ } }
  panelEl = null; maskEl = null; panelOpen = false;
  closingPanel = false;
}

/* openInfo 的重入守卫：与 openPanel 的 openingPanel 同款。
   infoOpen 要到最后一个 await 之后才置 true，期间若第二次触发进来，
   会建出两个 #cr-info（两个重复的 id="cr-info-x"），前一个永远关不掉——
   它是 inset:0 + z-index:9600 的全屏遮罩，盖住公告栏整页。 */
let openingInfo = false;

async function openInfo() {
  if (destroyed || !annoRef || infoOpen || openingInfo) return;
  openingInfo = true;
  const token = mountToken;
  const stale = function () { return destroyed || token !== mountToken || !annoRef; };
  const dom = annoRef.mainwindow.webview.dom;
  try {
    const root = await dom.getRoot();
    if (stale()) return;
    const el = await dom.createElement("div");
    await el.setAttribute("id", "cr-info");
    await el.setAttribute("data-anno-plugin", PLUGIN_ID);
    await el.setInnerHTML(U.infoMarkup(panelData() || undefined));
    if (stale()) return;
    await root.appendChild(el);
    infoEl = el;   /* 先登记再判存活，理由同 openPanel()：被打断时 unmount() 才能删掉 */
    if (stale()) {
      try { await el.remove(); } catch (e: unknown) { /* ignore */ }
      infoEl = null;
      return;
    }
    infoOpen = true;
    /* 看说明时先暂停自动关闭，免得看到一半面板自己没了 */
    autoCloseStop();
    const x = await dom.querySelector("#cr-info-x");
    if (stale()) return;
    if (x) {
      try {
        unbindInfo = await x.addEventListener("click", function () { void closeInfo(); });
        if (stale()) { try { await unbindInfo(); } catch (e: unknown) { /* ignore */ } unbindInfo = null; return; }
      } catch (e: unknown) {
        /* 撞满 64 条上限时 ✕ 会点不动，必须留痕 */
        safeLog("warn", "绑定 #cr-info-x 失败：" + errText(e));
      }
    }
  } catch (e: unknown) { safeLog("warn", "打开数据说明失败：" + errText(e)); }
  finally { openingInfo = false; }
}

async function closeInfo() {
  /* 先退订，再删元素：否则每开一次数据说明就多一条 DOM 订阅，64 条上限后 ✕ 会失效 */
  if (unbindInfo) { try { await unbindInfo(); } catch (e: unknown) { /* ignore */ } unbindInfo = null; }
  if (infoEl) { try { await infoEl.remove(); } catch (e: unknown) { /* ignore */ } }
  infoEl = null; infoOpen = false;
  /* 看数据说明时暂停自动关闭，关掉后接着倒计时 */
  /* 正常关面板时 closePanel 也会调用本函数，不能在此时把倒计时重新启动 */
  if (!closingPanel && panelOpen && autoCloseLeft > 500) autoCloseStart(autoCloseLeft);
}

/* ------------------------------------------------------------------ 生命周期清理 */
/** 把「退订 + 停表 + 关面板 + 卸元素」抽成一处，
    destroy() 与「重复 initialize」共用，避免宿主重载时监听器/定时器叠加。 */
async function teardownHost() {
  stopPolling();
  autoCloseStop();
  lifecycleId++;
  refreshPromise = null;
  alarmSeq++;
  alarmInflight = null;
  for (const off of offHostEvents) { try { off(); } catch (e: unknown) { /* ignore */ } }
  offHostEvents = [];
  try { await closePanel(); } catch (e: unknown) { /* ignore */ }
  try { await unmount(); } catch (e: unknown) { /* ignore */ }
}

/* ------------------------------------------------------------------ 定时 */
function startPolling() {
  stopPolling();
  if (!config) return;
  const ms = Math.max(1, config.refresh_minutes || 30) * 60000;
  /* 原来只刷降水，预警最长要等 alarm-cache 3 小时才更新，台风预警会落后半天。
     现在跟着同一次轮询一起刷；refreshAlarm 内部自带 20 分钟去重，不会加倍请求。 */
  pollTimer = setInterval(function () {
    if (destroyed) return;
    void refresh();
    void refreshAlarm(false);
    void refreshAir(false);
  }, ms);
}
function stopPolling() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
}

/* ------------------------------------------------------------------ 生命周期 */
const plugin = {
  id: "class-rain",
  name: "班级降水预报",
  version: "2.3.0",

  async initialize(anno: AnnoAPI) {
    /* 同一进程内被重复 initialize（宿主重载插件）时，
       先把上一轮订阅/定时器/元素清干净，否则监听器会一路叠加。 */
    if (annoRef) { try { await teardownHost(); } catch (e: unknown) { /* ignore */ } }
    const myLife = ++lifecycleId;
    annoRef = anno;
    destroyed = false;
    A.setLogger(anno.logger);   /* SDK 日志：lib 层失败点经 anno.logger 写 app.log */
    /* 持久化只走 SDK 的 anno.storage（插件不碰文件）；读回上次快照给冷启动兜底 */
    N.setStore(anno.storage || null, function (msg: string) { safeLog("warn", msg); });
    /* 重新 initialize 时把上一轮残留状态清掉，旧请求的返回不会混进新生命周期 */
    N.clearCache();
    days = null; banner = null; fetchedAt = ""; source = ""; model = ""; sourceUrl = ""; lastError = "";
    dataKind = "none"; cacheAgeH = null; viewDay = 0;
    alarm = []; alarmAt = 0; alarmNote = "";
    outlook = []; airQuality = null; airNote = ""; airAt = 0;
    health = { label: "正在取数…", short: "失败", color: "#7c8fa3", tone: "warn" };
    try { await N.hydrateCache(); } catch (e: unknown) { safeLog("warn", "读回快照异常：" + errText(e)); }
    if (destroyed || myLife !== lifecycleId) return;
    config = loadConfig();
    safeLog("warn", "插件身份：id=" + plugin.id + " name=" + plugin.name + " version=" + plugin.version);
    safeLog("info", "初始化：模式=" + config.forecast_mode + " 阈值=" + config.watch_threshold + "/" + config.alert_threshold);

    const cache = N.loadCache();
    if (cache) {
      try {
        days = C.buildDays(cache.raw, config);
        try { outlook = Y.buildOutlook(cache.raw, config); } catch (e: unknown) { outlook = []; }
        fetchedAt = cache.fetched_at || "";
        source = "缓存（" + (cache.source || "未知通路") + "）";   /* 与 refresh() 保持一致 */
        const cm0 = N.cacheMeta(cache);
        model = cm0.model; sourceUrl = cm0.url;
        cacheAgeH = N.cacheAgeHours(cache);
        dataKind = N.isStale(cache, config.staleHours) ? "stale" : "cache";   /* 旧缓存要标明过期状态 */
        health = healthOf();
        recompute();
      } catch (e: unknown) { safeLog("warn", "缓存解析失败：" + errText(e)); }
    }

    try { await mount(); } catch (e: unknown) { safeLog("warn", "首次挂载失败：" + errText(e)); }
    if (destroyed || myLife !== lifecycleId) return;

    const ac = A.loadCache(config.alarm_cache_minutes);
    if (ac) { alarm = ac; alarmAt = A.cacheTime(); }
    void refresh();
    void refreshAlarm(false);

    try {
      const onReady = function () { void mount().catch(function () {}); };
      offHostEvents.push(anno.events.on("webview:page-ready", onReady));
      offHostEvents.push(anno.events.on("announcement-shell-ready", onReady));
      offHostEvents.push(anno.events.on("announcement:updated", onReady));
      offHostEvents.push(anno.events.on("app:ready", onReady));
      offHostEvents.push(anno.events.on("webview:reloaded", function () {
        /* 页面刷新后旧句柄全部作废。这里必须先退订再清引用：只置空的话，
           unbindBar / unbindMask / unbindInfo 的取消函数就丢了，mount() 里
           `if (barEl) await unmount()` 又因为 barEl 已是 null 而不执行，
           每次刷新泄漏 1~3 条订阅（上限 64，约 61 次触限后按钮失效）。
           unmount() 不碰自动关闭定时器，所以这里单独停一次。 */
        autoCloseStop();
        void unmount().catch(function (e) { safeLog("warn", "刷新后清理失败：" + errText(e)); })
          .then(function () { return mount().catch(function () {}); });
      }));
    } catch (e: unknown) { safeLog("warn", "事件订阅失败：" + errText(e)); }

    startPolling();
    safeLog("info", "初始化完成");
  },

  async destroy() {
    destroyed = true;
    await teardownHost();
    A.setLogger(null);
    annoRef = null;
  },
};

/* 给自检用的内部出口（宿主只认 default） */
export const __internals = { loadConfig, DEFAULTS: CFG.DEFAULTS, MODE_THRESHOLDS: CFG.MODE_THRESHOLDS,
  openPanel, openInfo, mount, unmount, paintBar, refresh, buildPanelData, refreshAir };
export default plugin;
