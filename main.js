// @ts-nocheck
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.__internals = void 0;
/**
 * class-rain —— 班级降水预报 · 公告栏插件
 *
 * 分层（本插件最要紧的一条纪律）：
 *   lib/core.js     纯算法：分段 / 分级 / 对流 / 概率校准（与 rain_forecast.py 逐条对齐）
 *   lib/wording.js  纯文案：横幅大字、简略卡文案
 *   lib/net.js      HTTPS 取数与缓存：域名直连 / DNS 直连，均校验证书
 *   lib/ui.js       纯界面：按原程序 1200×1054 的真实坐标还原版式
 *   main.ts         本文件：只做生命周期、挂载、点击、定时刷新
 *
 * 铁律：公告页不能执行脚本。交互一律 addEventListener 绑元素 id，
 * 不能用 onclick=""，也不能用元素级 querySelector（SDK v1 缺陷，恒返回空）。
 */
const fs = require("fs");
const path = require("path");
const C = require("./lib/core.js");
const W = require("./lib/wording.js");
const N = require("./lib/net.js");
const U = require("./lib/ui.js");
const A = require("./lib/alarm.js");
const H = require("./lib/history.js");
const O = require("./lib/obs.js");
const PLUGIN_ID = "class-rain";
const DEFAULTS = {
    school: "海口市第四中学高中部",
    latitude: 20.0293,
    longitude: 110.3711,
    timezone: "Asia/Shanghai",
    forecast_mode: "conservative",
    watch_threshold: 40,
    alert_threshold: 70,
    thunder_cape: 800,
    short_heavy_mmh: 20.0,
    school_hours: [[7.167, 11.917], [14.5, 17.833], [19, 22]],
    refresh_minutes: 30,
    fetch_timeout_seconds: 6,
    fetch_retry_seconds: 120,
    /* B-3（2026-12-06）：固定主模型 + 兜底模型。
       原来不带 models= 参数，由 Open-Meteo 自己挑（best_match），挑到哪家不回显，
       页脚写不出模型名。改成显式指定后，页脚写的名字和实际算出的数字才对得上。 */
    forecast_model: "ecmwf_ifs025",
    forecast_model_fallback: "best_match",
    /* R5（2026-12-10）：多模式融合开关。空 = 只走 forecast_model（单模型）。
       配 ≥2 个模型时单请求同取多套模式，概率取平均、雨量取中位；失败照旧回落单模型。 */
    forecast_models: "",
    model_fallback_after_seconds: 15,
    barWidth: 240,
    viewportWidth: 768,
    barHeight: 68,
    staleHours: 6,
    alarm_enabled: true,
    alarm_province: "海南",
    alarm_city: "海口",
    alarm_district: "美兰",
    alarm_detail: true,
    alarm_cache_minutes: 180,
};
const MODE_THRESHOLDS = {
    conservative: [40, 70],
    standard: [30, 60],
    sensitive: [25, 50],
};
function loadConfig() {
    const cfg = Object.assign({}, DEFAULTS);
    let cfgErr = "";
    const candidates = [
        path.join(__dirname, "plugin.config.json"),
        path.join(__dirname, "公告栏降水条.json"),
    ];
    for (const p of candidates) {
        try {
            const raw = JSON.parse(fs.readFileSync(p, "utf8"));
            for (const k of Object.keys(raw))
                if (k in DEFAULTS)
                    cfg[k] = raw[k];
            break;
        }
        catch (e) {
            cfgErr = String((e && e.message) || e);
        }
    }
    if (cfgErr)
        safeLog("warn", "配置文件读取失败，已回退默认值：" + cfgErr);
    const mode = String(cfg.forecast_mode || "conservative");
    if (MODE_THRESHOLDS[mode]) {
        cfg.watch_threshold = MODE_THRESHOLDS[mode][0];
        cfg.alert_threshold = MODE_THRESHOLDS[mode][1];
    }
    cfg._school_hours = C.schoolHoursOf(cfg);
    /* UI-001（2026-12-06）：不再读取学校校徽 / 书法校名图片，校名在 ui.js 里用普通字体写死 */
    return cfg;
}
/* ------------------------------------------------------------------ 状态 */
let annoRef = null;
let config = null;
let destroyed = false;
let days = null;
let banner = null;
let health = { label: "正在取数…", color: "#7c8fa3", tone: "warn" };
let fetchedAt = "";
let source = "";
/* A-1 / A-2（2026-12-06）：留证——这次实际用的模型 id、实际请求的完整网址 */
let model = "";
let sourceUrl = "";
let lastError = "";
/* DATA-002（2026-12-06）：区分「实时 / 缓存 / 过期缓存 / 无数据」四态。
   原来 healthOf() 只判有没有数据，过期缓存会落进绿色「实时数据」分支。 */
let dataKind = "none"; /* live | cache | stale | none */
let cacheAgeH = null;
let alarmNote = ""; /* ROBUST-001：预警获取失败时的界面提示 */
let alarm = [];
let alarmAt = 0;
let viewDay = 0;
let barEl = null, styleEl = null, maskEl = null, panelEl = null, infoEl = null;
let mountedGen = -1, mountedSession = null, mountToken = 0;
let unbindBar = null, unbindMask = null, unbindInfo = null, unbindPanel = [];
/* 主程序事件订阅的取消函数（anno.events.on 返回同步函数），destroy 时统一取消 */
let offHostEvents = [];
let panelOpen = false, infoOpen = false;
/* ROBUST-003：双击/连击时第二次点击会在 panelOpen 变 true 之前进来，插出第二个面板 */
let openingPanel = false;
/* 幽灵点击防护：面板刚插入时，正在途中的那次点击会被新订阅的监听器再收到一遍，
   表现为「点一下摘要条，面板自己又切了一次天」。冷却期内一律忽略。 */
let panelGuardUntil = 0;
let pollTimer = null;
let obsTimer = null; /* R0：首次观测回填的延迟定时器 */
let obsInterval = null; /* R0：每 6 小时一次的观测回填 */
let lastObsBackfillAt = 0;
function safeLog(level, msg) {
    try {
        if (annoRef && annoRef.logger && typeof annoRef.logger[level] === "function") {
            annoRef.logger[level]("[class-rain] " + msg);
        }
    }
    catch (e) { /* 日志失败不影响主流程 */ }
}
function readyState() {
    try {
        return annoRef.mainwindow.webview.readyState;
    }
    catch (e) {
        return null;
    }
}
function mountAllowed() {
    const st = readyState();
    return !!(st && st.mountAllowed);
}
/* FUNC-003：统一按北京时间（UTC+8）判定「今天 / 现在」，不再跟本机时区走。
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
    if (!days)
        return;
    /* 2026-12-11（用户定「摘要只显示当日的」）：用 bannerTextsToday 包一层。
       内部仍调用原来的 bannerTexts，只在「横幅本来会指向明天」时改成只报今天。 */
    banner = W.bannerTextsToday(days, config, nowHour(), windowWidth(), fetchedAt, lastError, nowHourFrac());
}
function healthOf() {
    if (!days) {
        return { label: lastError || "正在取数…", short: "失败", color: "#a85000", tone: "bad" };
    }
    if (C.bannerNoData(days, fetchedAt)) {
        return { label: "没有可用数据 · " + (fetchedAt || "未知"), short: "失败", color: "#a85000", tone: "bad" };
    }
    /* DATA-002：过期缓存必须标橙色并写明「已过期 N 小时」，绝不能落进绿色「实时数据」 */
    if (dataKind === "stale") {
        const h = cacheAgeH === null ? "?" : Math.round(cacheAgeH);
        return { label: "缓存数据（已过期 " + h + " 小时） · " + (fetchedAt || "时间未知"), short: "过期", color: "#a85000", tone: "warn" };
    }
    if (dataKind === "cache") {
        return { label: "缓存数据 · " + (fetchedAt || "时间未知"), short: "缓存", color: "#556a80", tone: "warn" };
    }
    return { label: "实时数据（" + (source || "未知通路") + "） · " + fetchedAt, short: "实时", color: "#117a52", tone: "ok" };
}
/* R0（观测真值闭环）：取数成功后，把未来小时的预报记进历史文件。
   只写未来小时、幂等、失败静默——绝不阻塞刷新主流程。 */
function recordForecasts() {
    if (!days)
        return;
    try {
        const n = H.recordDay(days, config, { model: model, source: source, fetchedAt: fetchedAt });
        if (n > 0)
            safeLog("info", "预报历史记录 +" + n + " 小时（累计 " + H.stats().total + "）");
    }
    catch (e) {
        safeLog("warn", "预报历史记录失败：" + String(e && e.message));
    }
}
/* R0：用 Open-Meteo Archive API 回填过去 72~24 小时真观测。失败静默，绝不碰降水主流程。 */
const OBS_BACKFILL_INTERVAL_MS = 6 * 3600 * 1000;
async function backfillObservations(force) {
    if (destroyed)
        return;
    if (!force && Date.now() - lastObsBackfillAt < OBS_BACKFILL_INTERVAL_MS)
        return;
    lastObsBackfillAt = Date.now();
    try {
        const obs = await O.backfillArchive(config, {});
        if (destroyed)
            return; /* ROBUST-007：卸载后在途结果直接丢弃 */
        if (obs && obs.length) {
            const n = H.mergeObs(obs);
            safeLog("info", "观测回填 " + obs.length + " 小时，命中历史 " + n + " 条（已回填累计 " + H.stats().observed + "）");
        }
    }
    catch (e) {
        safeLog("warn", "观测回填失败（不影响预报）：" + String(e && e.message));
    }
}
let refreshPromise = null;
function refresh() {
    if (refreshPromise)
        return refreshPromise;
    refreshPromise = doRefresh().finally(function () {
        refreshPromise = null;
    });
    return refreshPromise;
}
async function doRefresh() {
    if (destroyed)
        return;
    safeLog("info", "开始取数");
    try { /* ROBUST-008：整条刷新链路兜住异常，避免 unhandled rejection */
        const res = await N.fetchWeather(config, function (round, sec) {
            health = { label: "正在重试取数 · 第 " + round + " 轮 · " + sec + " 秒", color: "#a85000", tone: "warn" };
            void paintBar();
        });
        if (destroyed)
            return; /* ROBUST-007：卸载后不再写缓存、不再渲染 */
        if (res.raw) {
            days = C.buildDays(res.raw, config);
            fetchedAt = res.fetchedAt;
            source = res.source;
            model = res.model || "";
            sourceUrl = res.url || "";
            lastError = "";
            dataKind = "live";
            cacheAgeH = null;
            /* A-1 / A-2：把请求网址、实际模型、通路、取数时间一起写进缓存，事后可复查 */
            N.saveCache(res.raw, res.fetchedAt, res.source, { model: model, url: sourceUrl, transport: res.source });
            safeLog("info", "取数成功 " + res.source + "（模型 " + (model || "未知") + (res.fallback ? "，主模型失败已回落" : "") + "） · 今日 " +
                days[0].total_mm + "mm / 次日 " + days[1].total_mm + "mm");
        }
        else {
            const cache = N.loadCache();
            if (cache) {
                days = C.buildDays(cache.raw, config);
                fetchedAt = cache.fetched_at || "";
                /* FUNC-006：统一成「缓存（<原通路>）」，避免与实时串「实时数据（通路）」混淆；
                   真正的文案判定在 healthOf()，这里只负责把「这是缓存」这件事表达清楚。 */
                source = "缓存（" + (cache.source || "未知通路") + "）";
                const cm = N.cacheMeta(cache); /* A-1 / A-2：页脚照样写得出当时用的模型 */
                model = cm.model;
                sourceUrl = cm.url;
                cacheAgeH = N.cacheAgeHours(cache);
                dataKind = N.isStale(cache) ? "stale" : "cache";
                lastError = dataKind === "stale" ? "数据已过期" : "";
                safeLog("warn", "取数失败，改用缓存：" + res.error);
            }
            else {
                days = null;
                dataKind = "none";
                cacheAgeH = null;
                lastError = res.error || "取数失败";
                safeLog("error", "取数失败且无缓存：" + lastError);
            }
        }
        health = healthOf();
        recompute();
        recordForecasts(); /* R0：记录历史，失败静默 */
        await paintBar();
        if (panelOpen)
            await renderPanel();
    }
    catch (e) {
        safeLog("warn", "取数流程异常：" + String(e && e.message));
        health = { label: "取数异常 · 稍后自动重试", color: "#a85000", tone: "warn" };
        try {
            await paintBar();
        }
        catch (e2) { /* ignore */ }
    }
}
/* ------------------------------------------------------------------ 气象预警（失败静默） */
async function refreshAlarm(force) {
    if (!config.alarm_enabled)
        return;
    if (!force && Date.now() - alarmAt < 20 * 60000)
        return;
    try {
        const items = await A.fetchAlarms(config);
        if (destroyed)
            return; /* ROBUST-007：卸载后在途请求直接丢弃 */
        const fresh = items || [];
        /* 2026-12-11（真机发现）：nmc 有一次成功返回空列表，把已有的 1 条预警覆盖成 0 条，
           紧接着刷新就没了；但直接 curl 同一接口三次都稳定返回那 1 条。
           这是接口短时抖动，不是「今天真的没预警」。按「宁可漏报不可误报」和 ROBUST-001：
           空结果时先看缓存里有没有还没过期的预警，有就保留旧预警、写明是上次的，不要清掉。 */
        if (!fresh.length && alarm.length) {
            alarmNote = "这次预警接口没有返回，显示的还是上次预警" +
                (alarmAt ? "（" + alarmTimeText(alarmAt) + "）" : "");
            safeLog("warn", "预警接口返回空，保留上次 " + alarm.length + " 条，不覆盖缓存");
            if (panelOpen)
                await renderPanel();
            return; /* 不更新 alarmAt、不写缓存，等下一轮真正取到再撤掉提示 */
        }
        alarm = fresh;
        alarmAt = Date.now();
        alarmNote = ""; /* ROBUST-001：取数成功，撤掉失败提示 */
        A.saveCache(alarm);
        safeLog("info", "气象预警 " + alarm.length + " 条" +
            (alarm.length ? "：" + alarm.map(function (a) { return a.level + a.signal; }).join("、") : ""));
    }
    catch (e) {
        safeLog("warn", "预警获取失败（不影响降水）：" + String(e && e.message));
        /* ROBUST-001：旧预警保留（上面 try 里失败时不会覆盖），这里只在完全为空时兜底读缓存，
           并在界面上说清楚「这是上次的预警」——否则学生会以为今天没有预警。 */
        let fromCache = false;
        if (!alarm.length) {
            const c = A.loadCache(config.alarm_cache_minutes);
            if (c) {
                alarm = c;
                fromCache = true;
            }
        }
        alarmNote = alarm.length
            ? "预警获取失败，显示的是上次预警" + (alarmAt ? "（" + alarmTimeText(alarmAt) + "）" : "")
            : "预警获取失败，暂时没有预警信息";
        if (fromCache)
            safeLog("info", "改用预警缓存 " + alarm.length + " 条");
    }
    if (panelOpen)
        await renderPanel();
}
/** ROBUST-001：把时间戳写成「HH:MM」，用于「显示的是上次预警（10:25）」 */
function alarmTimeText(ms) {
    const d = new Date(ms);
    const p = n => String(n).padStart(2, "0");
    return p(d.getMonth() + 1) + "月" + p(d.getDate()) + "日 " + p(d.getHours()) + ":" + p(d.getMinutes());
}
/* ------------------------------------------------------------------ 浮动按钮 */
/* 浮动按钮不占版面：不改 body 的 padding / transform / margin。
   旧版本贴底时曾给 body 补过 76px padding-bottom，这里在挂载时清零。 */
/* SEC-005（2026-12-06）：旧版本贴底时曾给 body 补过 76px padding-bottom，
 *   这里原来无条件写回 0px——等于插件单方面改宿主页面的版式。
 *   现在只在「body 当前的 padding-bottom 确实是我们历史上写过的那 76px」时才清零，
 *   页面自己的内边距一律不碰。浮动卡片本身是 position:fixed + z-index，不占正文流，
 *   所以不清零也不会压短公告内容。 */
async function clearBodyPadding() {
    try {
        const dom = annoRef.mainwindow.webview.dom;
        const body = await dom.querySelector("body");
        if (!body)
            return;
        const cur = await body.getAttribute("style");
        /* 只认「我们写过的 76px」这一种残留，其它值一律不动 */
        if (cur && /padding-bottom\s*:\s*76px/i.test(cur)) {
            await body.setStyle("padding-bottom", "0px");
            safeLog("info", "清掉历史遗留的 body padding-bottom:76px");
        }
    }
    catch (e) {
        safeLog("warn", "清理 body 内边距失败：" + String(e && e.message));
    }
}
async function unmount() {
    /* COMPAT-002：unmount 时如果数据说明还开着，这条订阅也要退掉 */
    const offs = [unbindBar, unbindMask, unbindInfo].concat(unbindPanel);
    for (const off of offs) {
        if (off) {
            try {
                await off();
            }
            catch (e) { /* ignore */ }
        }
    }
    unbindBar = null;
    unbindMask = null;
    unbindInfo = null;
    unbindPanel = [];
    const els = [infoEl, panelEl, maskEl, barEl, styleEl];
    for (const el of els) {
        if (el) {
            try {
                await el.remove();
            }
            catch (e) { /* ignore */ }
        }
    }
    infoEl = panelEl = maskEl = barEl = styleEl = null;
    panelOpen = false;
    infoOpen = false;
    mountedGen = -1;
    mountedSession = null;
}
async function paintBar() {
    if (!barEl || !banner)
        return;
    try {
        const dom = annoRef.mainwindow.webview.dom;
        /* ROBUST-002：没有数据时不要用 barBrief 的默认文案覆盖掉失败态，
           barMarkup() 已经按 health.tone 渲染了「取数失败 / 正在取数」。 */
        if (!days)
            return;
        /* 2026-12-11：补 nowHour——按钮只提示当天还没发生的降水，已下完的段不再报 */
        const brief = W.barBrief(days[0], config, nowHour());
        const t = await dom.querySelector("#cr-title");
        if (destroyed || !annoRef || !barEl)
            return;
        const tm = await dom.querySelector("#cr-time");
        if (destroyed || !annoRef || !barEl)
            return;
        const ico = await dom.querySelector("#cr-ico");
        if (destroyed || !annoRef || !barEl)
            return;
        if (t)
            await t.setTextContent(brief.word);
        if (destroyed || !annoRef || !barEl)
            return;
        if (tm)
            await tm.setTextContent(brief.time);
        if (destroyed || !annoRef || !barEl)
            return;
        if (ico) {
            const wx = W.weatherOf((days && days[0]) || null, config);
            await ico.setInnerHTML(U.wxIconHtml(wx));
        }
    }
    catch (e) {
        safeLog("warn", "刷新摘要条文字失败：" + String(e && e.message));
    }
}
async function mount() {
    if (!annoRef || destroyed)
        return;
    if (!mountAllowed())
        return;
    const st = readyState();
    if (barEl && mountedGen === st.pageGeneration && mountedSession === st.sessionId)
        return;
    if (barEl)
        await unmount();
    const token = ++mountToken;
    const dom = annoRef.mainwindow.webview.dom;
    let root;
    try {
        root = await dom.getRoot();
    }
    catch (e) {
        safeLog("warn", "拿不到公告页根节点：" + String(e && e.message));
        return;
    }
    if (token !== mountToken || !mountAllowed())
        return;
    try {
        const style = await dom.createElement("style");
        await style.setAttribute("id", U.STYLE_ID);
        await style.setTextContent(U.barCss(config) + U.panelCss());
        if (token !== mountToken)
            return;
        await root.appendChild(style);
        styleEl = style;
        if (!banner)
            recompute();
        if (!banner)
            banner = W.bannerTextsToday(null, config, nowHour(), windowWidth(), "", lastError, nowHourFrac());
        const bar = await dom.createElement("div");
        await bar.setAttribute("id", U.BAR_ID);
        await bar.setAttribute("data-anno-plugin", PLUGIN_ID);
        await bar.setAttribute("role", "button");
        await bar.setAttribute("title", "点击展开班级降水预报");
        await bar.setStyle("--cr-accent", banner.accent);
        await bar.setStyle("--cr-tint", U.tintFor(banner.accent));
        await bar.setInnerHTML(U.barMarkup({ banner: banner, health: health, days: days }, nowHour()));
        if (token !== mountToken || !mountAllowed()) {
            try {
                await style.remove();
            }
            catch (e) { /* ignore */ }
            styleEl = null;
            return;
        }
        await root.appendChild(bar);
        /* 浮动按钮不占版面：靠 z-index 浮在公告内容之上，body 的 padding 必须归零
           （旧版本贴底时加过 76px，这里主动清掉，避免公告内容被永久压短） */
        await clearBodyPadding();
        barEl = bar;
        unbindBar = await bar.addEventListener("click", function () {
            void openPanel().catch(function (e) { safeLog("warn", "点击处理失败：" + String(e && e.message)); });
        });
        /* 挂载瞬间可能数据后到：补刷一次，避免按钮停在「正在取数」 */
        await paintBar();
        mountedGen = st.pageGeneration;
        mountedSession = st.sessionId;
        safeLog("info", "摘要条已挂载 pageGeneration=" + st.pageGeneration + " 数据源=" + (source || "缓存"));
    }
    catch (e) {
        safeLog("error", "挂载摘要条失败：" + String(e && e.message));
        await unmount();
    }
}
/* ------------------------------------------------------------------ 面板 */
/**
 * 面板设计高度 = 设计宽度 x 窗口高宽比。
 * 面板与公告栏窗口同比例，缩放到 80% 后四边留白均匀，
 * 内部柱状图自动拉伸填满，不会一边空一大块。
 */
function panelData() {
    return {
        banner: banner, days: days, viewDay: viewDay, alarm: alarm,
        health: { label: health.label, short: health.short, color: health.color },
        alarmNote: alarmNote,
        model: model, /* B-3：页脚显示「数据来源 Open-Meteo · 模型 X」 */
        sourceUrl: sourceUrl, /* A-1：页脚悬停可看到本次完整请求网址 */
    };
}
/** A− / A+：改字号倍率 → 存起来 → 重绘面板 */
async function renderPanel() {
    if (!panelEl || !days)
        return;
    try {
        const offs = unbindPanel.slice();
        for (const off of offs) {
            try {
                await off();
            }
            catch (e) { /* ignore */ }
        }
        unbindPanel = [];
        const data = panelData();
        await panelEl.setInnerHTML(U.panelMarkup(data, config, nowHour()));
        if (destroyed || !annoRef || !panelEl)
            return;
        panelGuardUntil = Date.now() + 500;
        await bindPanel();
    }
    catch (e) {
        safeLog("warn", "重绘面板失败：" + String(e && e.message));
    }
}
/* ------------------------------ 展开页 10 分钟自动关闭 ------------------------------ */
const AUTO_CLOSE_MS = 10 * 60 * 1000;
let autoCloseTimer = null, autoCloseEnd = 0, autoCloseLeft = 0;
function autoLeftText(ms) {
    const sec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m + ":" + String(s).padStart(2, "0") + " 后自动关闭";
}
async function paintAutoLeft(ms) {
    try {
        const dom = annoRef.mainwindow.webview.dom;
        const el = await dom.querySelector("#crp-auto");
        if (el)
            await el.setTextContent(autoLeftText(ms));
    }
    catch (e) { /* 面板已重绘/关闭，忽略 */ }
}
function autoCloseStop() {
    if (autoCloseTimer) {
        clearInterval(autoCloseTimer);
        autoCloseTimer = null;
    }
    if (autoCloseEnd)
        autoCloseLeft = Math.max(0, autoCloseEnd - Date.now());
    autoCloseEnd = 0;
}
function autoCloseStart(ms) {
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
    const dom = annoRef.mainwindow.webview.dom;
    const attach = async function (sel, fn) {
        try {
            const el = await dom.querySelector(sel);
            if (!el)
                return;
            const wrapped = function (ev) {
                if (Date.now() < panelGuardUntil)
                    return; // 幽灵点击：丢弃
                return fn(ev);
            };
            unbindPanel.push(await el.addEventListener("click", wrapped));
        }
        catch (e) { /* 元素不存在 */ }
    };
    await attach("#crp-close", function () { void closePanel(); });
    await attach("#crp-info", function () { void openInfo(); });
    await attach("#crp-reload", function () { void refresh(); void refreshAlarm(true); });
    await attach("#crp-swap", function () {
        viewDay = viewDay === 0 ? 1 : 0;
        safeLog("info", "切换到 " + (viewDay === 0 ? "今天" : "明天"));
        void renderPanel();
    });
}
async function openPanel() {
    if (!annoRef || destroyed || !mountAllowed())
        return;
    if (panelOpen) {
        await renderPanel();
        return;
    }
    /* ROBUST-002（2026-12-06）：没有数据时不再「点了没反应」，改成打开错误面板 + 重试按钮。
       注意必须放在 openingPanel 判定之前，否则失败态永远点不开。 */
    if (!days) {
        if (openingPanel)
            return;
        openingPanel = true;
        const dom = annoRef.mainwindow.webview.dom;
        try {
            const root = await dom.getRoot();
            const mask = await dom.createElement("div");
            await mask.setAttribute("id", "cr-mask");
            const panel = await dom.createElement("div");
            await panel.setAttribute("id", U.PANEL_ID);
            await panel.setAttribute("data-anno-plugin", PLUGIN_ID);
            await panel.setAttribute("role", "dialog");
            await panel.setInnerHTML(U.errorPanelMarkup(lastError));
            await root.appendChild(mask);
            if (destroyed || !annoRef)
                return;
            await root.appendChild(panel);
            if (destroyed || !annoRef)
                return;
            maskEl = mask;
            panelEl = panel;
            panelOpen = true;
            panelGuardUntil = Date.now() + 500;
            await bindPanel();
            const retry = await dom.querySelector("#crp-retry");
            if (retry) {
                unbindPanel.push(await retry.addEventListener("click", function () {
                    safeLog("info", "用户点击重试");
                    void refresh().then(function () { if (panelOpen)
                        return closePanel(); });
                }));
            }
            unbindMask = await mask.addEventListener("click", function () { void closePanel(); });
            safeLog("info", "无数据，已打开错误面板");
        }
        catch (e) {
            safeLog("warn", "打开错误面板失败：" + String(e && e.message));
            await closePanel();
        }
        finally {
            openingPanel = false;
        }
        return;
    }
    if (openingPanel)
        return; /* ROBUST-003：开面板途中再来一次点击，直接丢掉 */
    openingPanel = true;
    const dom = annoRef.mainwindow.webview.dom;
    try {
        const root = await dom.getRoot();
        const mask = await dom.createElement("div");
        await mask.setAttribute("id", "cr-mask");
        const panel = await dom.createElement("div");
        await panel.setAttribute("id", U.PANEL_ID);
        await panel.setAttribute("data-anno-plugin", PLUGIN_ID);
        await panel.setAttribute("role", "dialog");
        const data = panelData();
        await panel.setInnerHTML(U.panelMarkup(data, config, nowHour()));
        await root.appendChild(mask);
        if (destroyed || !annoRef)
            return;
        await root.appendChild(panel);
        if (destroyed || !annoRef)
            return;
        maskEl = mask;
        panelEl = panel;
        panelOpen = true;
        panelGuardUntil = Date.now() + 500;
        await bindPanel();
        unbindMask = await mask.addEventListener("click", function () { void closePanel(); });
        autoCloseStart(AUTO_CLOSE_MS);
        safeLog("info", "面板已打开（85vw×85vh，CSS 控制尺寸） 自动关闭=10分钟");
    }
    catch (e) {
        safeLog("warn", "打开面板失败：" + String(e && e.message));
        await closePanel();
    }
    finally {
        openingPanel = false;
    }
}
async function closePanel() {
    autoCloseStop();
    autoCloseLeft = 0;
    const offs = unbindPanel.slice();
    for (const off of offs) {
        try {
            await off();
        }
        catch (e) { /* ignore */ }
    }
    unbindPanel = [];
    if (unbindMask) {
        try {
            await unbindMask();
        }
        catch (e) { /* ignore */ }
        unbindMask = null;
    }
    await closeInfo();
    if (panelEl) {
        try {
            await panelEl.remove();
        }
        catch (e) { /* ignore */ }
    }
    if (maskEl) {
        try {
            await maskEl.remove();
        }
        catch (e) { /* ignore */ }
    }
    panelEl = null;
    maskEl = null;
    panelOpen = false;
}
async function openInfo() {
    if (!annoRef || infoOpen)
        return;
    const dom = annoRef.mainwindow.webview.dom;
    try {
        const root = await dom.getRoot();
        const el = await dom.createElement("div");
        await el.setAttribute("id", "cr-info");
        await el.setAttribute("data-anno-plugin", PLUGIN_ID);
        await el.setInnerHTML(U.infoMarkup());
        await root.appendChild(el);
        if (destroyed || !annoRef)
            return;
        infoEl = el;
        infoOpen = true;
        /* 看说明时先暂停自动关闭，免得看到一半面板自己没了 */
        autoCloseStop();
        const x = await dom.querySelector("#cr-info-x");
        if (x)
            unbindInfo = await x.addEventListener("click", function () { void closeInfo(); });
    }
    catch (e) {
        safeLog("warn", "打开数据说明失败：" + String(e && e.message));
    }
}
async function closeInfo() {
    /* 先退订，再删元素：否则每开一次数据说明就多一条 DOM 订阅，64 条上限后 ✕ 会失效 */
    if (unbindInfo) {
        try {
            await unbindInfo();
        }
        catch (e) { /* ignore */ }
        unbindInfo = null;
    }
    if (infoEl) {
        try {
            await infoEl.remove();
        }
        catch (e) { /* ignore */ }
    }
    infoEl = null;
    infoOpen = false;
    /* 看数据说明时暂停自动关闭，关掉后接着倒计时 */
    if (panelOpen && autoCloseLeft > 500)
        autoCloseStart(autoCloseLeft);
}
/* ------------------------------------------------------------------ 生命周期清理 */
/** COMPAT-001：把「退订 + 停表 + 关面板 + 卸元素」抽成一处，
    destroy() 与「重复 initialize」共用，避免宿主重载时监听器/定时器叠加。 */
async function teardownHost() {
    stopPolling();
    autoCloseStop();
    for (const off of offHostEvents) {
        try {
            off();
        }
        catch (e) { /* ignore */ }
    }
    offHostEvents = [];
    try {
        await closePanel();
    }
    catch (e) { /* ignore */ }
    try {
        await unmount();
    }
    catch (e) { /* ignore */ }
}
/* ------------------------------------------------------------------ 定时 */
function startPolling() {
    stopPolling();
    const ms = Math.max(1, config.refresh_minutes || 30) * 60000;
    /* FUNC-002：原来只刷降水，预警最长要等 alarm-cache 3 小时才更新，台风预警会落后半天。
       现在跟着同一次轮询一起刷；refreshAlarm 内部自带 20 分钟去重，不会加倍请求。 */
    pollTimer = setInterval(function () {
        if (destroyed)
            return;
        void refresh();
        void refreshAlarm(false);
    }, ms);
    /* R0：观测回填首次延迟 3 分钟（躲开初始化 10 秒预算），之后每 6 小时一次。 */
    obsTimer = setTimeout(function () {
        if (destroyed)
            return;
        void backfillObservations(true);
        obsInterval = setInterval(function () {
            if (!destroyed)
                void backfillObservations(false);
        }, OBS_BACKFILL_INTERVAL_MS);
    }, 3 * 60000);
}
function stopPolling() {
    if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
    if (obsTimer) {
        clearTimeout(obsTimer);
        obsTimer = null;
    }
    if (obsInterval) {
        clearInterval(obsInterval);
        obsInterval = null;
    }
}
/* ------------------------------------------------------------------ 生命周期 */
const plugin = {
    id: "class-rain",
    name: "班级降水预报",
    version: "2.1.1",
    async initialize(anno) {
        /* COMPAT-001：同一进程内被重复 initialize（宿主重载插件）时，
           先把上一轮订阅/定时器/元素清干净，否则监听器会一路叠加。 */
        if (annoRef) {
            try {
                await teardownHost();
            }
            catch (e) { /* ignore */ }
        }
        annoRef = anno;
        destroyed = false;
        config = loadConfig();
        safeLog("warn", "插件身份：id=" + plugin.id + " name=" + plugin.name + " version=" + plugin.version);
        safeLog("info", "初始化：模式=" + config.forecast_mode + " 阈值=" + config.watch_threshold + "/" + config.alert_threshold);
        const cache = N.loadCache();
        if (cache) {
            try {
                days = C.buildDays(cache.raw, config);
                fetchedAt = cache.fetched_at || "";
                source = "缓存（" + (cache.source || "未知通路") + "）"; /* FUNC-006：与 refresh() 保持一致 */
                const cm0 = N.cacheMeta(cache);
                model = cm0.model;
                sourceUrl = cm0.url;
                cacheAgeH = N.cacheAgeHours(cache);
                dataKind = N.isStale(cache) ? "stale" : "cache"; /* DATA-002 */
                health = healthOf();
                recompute();
            }
            catch (e) {
                safeLog("warn", "缓存解析失败：" + String(e && e.message));
            }
        }
        try {
            await mount();
        }
        catch (e) {
            safeLog("warn", "首次挂载失败：" + String(e && e.message));
        }
        const ac = A.loadCache(config.alarm_cache_minutes);
        if (ac)
            alarm = ac;
        void refresh();
        void refreshAlarm(false);
        try {
            const onReady = function () { void mount().catch(function () { }); };
            offHostEvents.push(anno.events.on("webview:page-ready", onReady));
            offHostEvents.push(anno.events.on("announcement-shell-ready", onReady));
            offHostEvents.push(anno.events.on("announcement:updated", onReady));
            offHostEvents.push(anno.events.on("app:ready", onReady));
            offHostEvents.push(anno.events.on("webview:reloaded", function () {
                barEl = null;
                panelEl = null;
                maskEl = null;
                infoEl = null;
                unbindInfo = null;
                panelOpen = false;
                infoOpen = false;
                autoCloseStop();
                void mount().catch(function () { });
            }));
        }
        catch (e) {
            safeLog("warn", "事件订阅失败：" + String(e && e.message));
        }
        startPolling();
        safeLog("info", "初始化完成");
    },
    async destroy() {
        destroyed = true;
        await teardownHost();
        annoRef = null;
    },
};
exports.__internals = { loadConfig, DEFAULTS, MODE_THRESHOLDS };
exports.default = plugin;
