"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * alarm.ts —— 气象预警（原样转述中国气象局公开发布）
 *
 * 口径与主程序 rain_forecast.py 完全一致，三道关全过才显示：
 *   1) 发布单位是本地台（本校所在区台 / 本市市台 / 省台）
 *   2) 现象与在校学生有关（海上类挡掉，台风例外）
 *   3) 正文影响范围覆盖本校（正文点名海口或美兰；只提别的市县 / 只提高速路段 → 丢）
 *
 * 为什么必须有第 3 道关：省台常发「全省大雾」但正文只写某段高速，那是给司机看的。
 */
const https = require("https");
/* ------------------------------------------------------------------ 日志 */
/* SDK 约束：插件日志只认 anno.logger（写 <userData>/logs/app.log）。
   lib 层不直接持有宿主对象，由 main.ts 在 initialize 时注入；
   未注入时静默跳过，日志失败也不影响主流程（logger 本身不抛错）。 */
let sdkLogger = null;
function setLogger(logger) { sdkLogger = logger || null; }
function log(level, msg) {
    try {
        if (sdkLogger && typeof sdkLogger[level] === "function") {
            sdkLogger[level]("[class-rain/alarm] " + msg);
        }
    }
    catch (e) { /* 日志失败不影响主流程 */ }
}
/* 只走系统 HTTPS 直连（DNS、代理、证书校验全交给系统）；
   失败抛错，交给 main.ts 的 ROBUST-001 保留旧预警。 */
const ALARM_API = "https://www.nmc.cn/rest/findAlarm";
// 列表接口只给 alertid，预警正文要另外抓详情页那一句
const ALARM_DETAIL = "https://m.nmc.cn/publish/alarm/%s.html";
const ALARM_LEVELS = ["红色", "橙色", "黄色", "蓝色"];
const ALARM_IRRELEVANT = [
    "海上",
    "海区",
    "渔场",
    "航线",
    "港口",
    "琼州海峡",
    "海浪",
    "风暴潮",
];
const ALARM_OFFTOPIC = [
    "交通气象",
    "高速公路",
    "高速",
    "路段",
    "港口",
    "码头",
    "机场",
    "航线",
    "渔场",
    "海区",
    "海面",
    "海上",
    "琼州海峡",
    "海浪",
    "风暴潮",
    "港区",
    "轮渡",
    "船舶",
];
const ALARM_LAND = ["陆地"];
const HAIKOU_DISTRICTS = ["秀英", "龙华", "琼山", "美兰"];
const ALARM_OTHER_PLACES = [
    "三亚",
    "儋州",
    "琼海",
    "文昌",
    "万宁",
    "五指山",
    "东方",
    "澄迈",
    "定安",
    "屯昌",
    "临高",
    "白沙",
    "昌江",
    "乐东",
    "陵水",
    "保亭",
    "琼中",
    "三沙",
    "西沙",
];
const ALARM_BODY_MAX = 8;
const UA = "ClassRainForecast-Plugin/1.0 (school announcer)";
/* ------------------------------------------------------------------ HTTP */
/* 2026-12-06 审查整改（SEC-001 / SEC-002）：只走 HTTPS，证书正常校验。
   不再有明文 HTTP 通路，也不再关闭证书校验。
   已实测 https://www.nmc.cn/rest/findAlarm 返回 200（与 http 同内容同长度）。 */
/* 响应体上限：与 lib/net.ts 同口径。插件跑在公告栏主进程里，
   异常大包会拖垮整个程序，所以超过就主动断开。 */
const MAX_BODY_BYTES = 1024 * 1024;
function httpsOnce(host, pathAndQuery, timeoutMs) {
    return new Promise(function (resolve, reject) {
        const opts = {
            host: host,
            port: 443,
            path: pathAndQuery,
            method: "GET",
            headers: { "User-Agent": UA, Accept: "*/*" },
            servername: host,
        };
        let req;
        let settled = false;
        let deadlineTimer = null;
        const done = function (fn) {
            if (settled)
                return;
            settled = true;
            if (deadlineTimer) {
                clearTimeout(deadlineTimer);
                deadlineTimer = null;
            }
            fn();
        };
        try {
            req = https.request(opts, function (res) {
                const chunks = [];
                let size = 0;
                res.on("data", function (c) {
                    size += c.length;
                    if (size > MAX_BODY_BYTES) {
                        try {
                            req.destroy(new Error("响应体超过上限"));
                        }
                        catch (e) { /* ignore */ }
                        done(() => reject(new Error("响应体超过 " + MAX_BODY_BYTES + " 字节上限")));
                        return;
                    }
                    chunks.push(c);
                });
                res.on("end", function () {
                    const body = Buffer.concat(chunks).toString("utf8");
                    if (res.statusCode >= 200 && res.statusCode < 300)
                        done(() => resolve(body));
                    else
                        done(() => reject(new Error("HTTP " + res.statusCode)));
                });
                res.on("error", function (e) { done(() => reject(e)); });
            });
        }
        catch (e) {
            done(() => reject(e));
            return;
        }
        req.setTimeout(timeoutMs, function () {
            req.destroy(new Error("timeout"));
        });
        req.on("error", function (e) { done(() => reject(e)); });
        /* 硬上限：req.setTimeout 只管空闲，慢速滴流会一直等下去 */
        deadlineTimer = setTimeout(function () {
            try {
                req.destroy(new Error("deadline"));
            }
            catch (e) { /* ignore */ }
            done(() => reject(new Error("请求超过总时限 " + timeoutMs * 2 + "ms")));
        }, timeoutMs * 2);
        req.end();
    });
}
/** 取页面文本，失败返回空字符串（失败处理由调用方负责：预警不得影响降水主流程） */
async function fetchHTML(url, timeoutMs) {
    try {
        const requestURL = new URL(String(url));
        const pathAndQuery = requestURL.pathname + requestURL.search;
        const timeoutms = Math.max(1, Number(timeoutMs) || 6000);
        return httpsOnce(requestURL.hostname, pathAndQuery, timeoutms);
    }
    catch (e) {
        log("warn", "预警页面请求失败：" + url + " → " + String((e && e.message) || e));
        return "";
    }
}
/* ------------------------------------------------------------------ 判定 */
/** 「海南省海口市气象台发布暴雨橙色预警信号」→ [发布单位, 预警名] */
function alarmSplit(title) {
    const s = String(title || "").trim();
    const m = s.match(/^(.*?)发布(.+)$/);
    if (!m)
        return ["", s];
    return [m[1].trim(), m[2].trim()];
}
/** 影响范围是否覆盖本校 */
function scopeOk(issuer, body, cfg, signal) {
    const city = String(cfg.alarm_city || "").trim();
    const district = String(cfg.alarm_district || "").trim() || "美兰";
    const prov = String(cfg.alarm_province || "").trim();
    const others = HAIKOU_DISTRICTS.filter(function (d) {
        return d !== district;
    });
    const text = String(body || "");
    if (text) {
        if (text.indexOf(district) >= 0 || (city && text.indexOf(city) >= 0))
            return true;
        if (signal && signal.indexOf("台风") >= 0)
            return true;
        if (others.some(function (d) {
            return text.indexOf(d) >= 0;
        }))
            return false;
        if (ALARM_OTHER_PLACES.some(function (p) {
            return text.indexOf(p) >= 0;
        }))
            return false;
        const hasOff = ALARM_OFFTOPIC.some(function (k) {
            return text.indexOf(k) >= 0;
        });
        const hasLand = ALARM_LAND.some(function (k) {
            return text.indexOf(k) >= 0;
        });
        if (hasOff && !hasLand)
            return false;
        if ((prov && text.indexOf(prov) >= 0) ||
            text.indexOf("全省") >= 0 ||
            text.indexOf("我省") >= 0)
            return true;
    }
    if (district && issuer.indexOf(district) >= 0)
        return true;
    if (others.some(function (d) {
        return issuer.indexOf(d) >= 0;
    }))
        return false;
    if (city && issuer.indexOf(city) >= 0)
        return true;
    if (prov && issuer.indexOf(prov + "省气象") === 0)
        return true;
    return false;
}
/** 三道关全过才留 */
function alarmKeep(issuer, cfg, signal, body) {
    if (!issuer)
        return false;
    const city = String(cfg.alarm_city || "").trim();
    const prov = String(cfg.alarm_province || "").trim();
    const district = String(cfg.alarm_district || "").trim();
    const local = (district && issuer.indexOf(district) >= 0) ||
        (city && issuer.indexOf(city) >= 0) ||
        (prov && issuer.indexOf(prov + "省气象") === 0);
    if (!local)
        return false;
    if (String(signal || "").indexOf("台风") < 0 &&
        ALARM_IRRELEVANT.some(function (k) {
            return String(signal || "").indexOf(k) >= 0;
        }))
        return false;
    return scopeOk(issuer, body, cfg, signal);
}
/** 抓预警原文那一句 */
async function alarmBody(alertid) {
    if (!alertid)
        return "";
    const html = await fetchHTML(ALARM_DETAIL.replace("%s", alertid), 4500);
    if (!html)
        return "";
    let text = html
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ");
    const m = text.match(/发布([^：:]{0,24}预警信号)[：:]\s*([\s\S]{6,600}?)(?:\s分享|\s防御指南|$)/);
    return m ? m[2].trim() : "";
}
/* ------------------------------------------------------------------ 取数 */
async function fetchAlarms(cfg) {
    const prov = String(cfg.alarm_province || "海南");
    const url = ALARM_API +
        "?pageNo=1&pageSize=30&signaltype=&signallevel=&province=" +
        encodeURIComponent(prov);
    /* ROBUST-001：取数失败必须抛错，让调用方保留上一次的预警；
       旧写法返回 [] 会被当成「今天没预警」，把旧预警整块清空。 */
    const raw = await fetchHTML(url, 6000);
    if (!raw)
        throw new Error("预警接口无响应");
    let data;
    try {
        data = JSON.parse(raw);
    }
    catch (e) {
        throw new Error("预警数据解析失败");
    }
    const list = (((data || {}).data || {}).page || {}).list || [];
    if (!Array.isArray(list))
        return [];
    const cand = [];
    for (const it of list) {
        const title = String(it.title || "").trim();
        if (!title)
            continue;
        if (title.indexOf("解除") >= 0 || title.indexOf("撤销") >= 0)
            continue;
        const sp = alarmSplit(title);
        const issuer = sp[0], signal = sp[1];
        if (!alarmKeep(issuer, cfg, signal, ""))
            continue;
        let level = "";
        for (const lv of ALARM_LEVELS) {
            if (signal.indexOf(lv) >= 0) {
                level = lv;
                break;
            }
        }
        cand.push({
            id: String(it.alertid || ""),
            title: title,
            issuer: issuer,
            signal: signal,
            level: level,
            time: String(it.issuetime || ""),
            body: "",
        });
    }
    cand.sort(function (a, b) {
        return a.time < b.time ? 1 : a.time > b.time ? -1 : 0;
    });
    cand.sort(function (a, b) {
        const ia = ALARM_LEVELS.indexOf(a.level), ib = ALARM_LEVELS.indexOf(b.level);
        return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib);
    });
    /* 正文并发抓：m.nmc.cn 常常 5 秒级超时，串行会把整块拖到 15 秒以上。
       总闸门 BODY_DEADLINE_MS：到点还没回来的，按发布单位放行（宁可多显示，不误挡台风）。 */
    const head = cand.slice(0, ALARM_BODY_MAX);
    const tail = cand.slice(ALARM_BODY_MAX);
    /* 总闸门的 timer 要在 Promise.all 先完成时清掉：否则每次抓正文都白挂一个
       6 秒 timer，事件循环被多挂一会儿（不影响结果，但不该留）。 */
    let gateTimer = null;
    const gate = new Promise(function (res) {
        gateTimer = setTimeout(function () {
            gateTimer = null;
            res(head.map(function () { return ""; }));
        }, 6000);
    });
    let withBody;
    try {
        withBody = await Promise.race([
            Promise.all(head.map(function (a) {
                return alarmBody(a.id).then(function (b) {
                    return b || "";
                }, function () {
                    return "";
                });
            })),
            gate,
        ]);
    }
    finally {
        if (gateTimer) {
            clearTimeout(gateTimer);
            gateTimer = null;
        }
    }
    const items = [];
    head.forEach(function (a, i) {
        a.body = withBody[i] || "";
        if (!scopeOk(a.issuer, a.body, cfg, a.signal))
            return; // 拿到正文就严格判范围（FUNC-005：补 signal）
        if (!cfg.alarm_detail)
            a.body = "";
        items.push(a);
    });
    tail.forEach(function (a) {
        items.push(a);
    });
    return items;
}
/* ------------------------------------------------------------------ 展示 */
/** 预警级别 → [文字色, 胶囊底色] */
function alarmStyle(level) {
    return ({
        红色: ["#c43636", "#fdecec"],
        橙色: ["#a85000", "#fdf2e6"],
        黄色: ["#946000", "#fff8e2"],
        蓝色: ["#2465d6", "#eaf1fc"],
    }[level] || ["#3d556b", "#eef3f9"]);
}
/** 「2026/11/14 03:10」→ 当天只留时刻，跨天保留月日 */
function alarmTimeText(t) {
    const s = String(t || "").trim();
    const m = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}:\d{2})$/);
    if (!m)
        return s;
    const now = new Date();
    if (Number(m[1]) === now.getFullYear() &&
        Number(m[2]) === now.getMonth() + 1 &&
        Number(m[3]) === now.getDate())
        return m[4];
    return m[2] + "/" + m[3] + " " + m[4];
}
/* ------------------------------------------------------------------ 缓存
   预警只在内存里留一份，不写 anno.storage：那个存储键 `forecast-snapshot` 专用于
   降水快照（见 net.ts），免得两条链路互相覆盖。
   影响：重启后第一条预警要等一次刷新（最长 20 分钟去重窗口），界面显示
   「正在取数」而不是空白。 */
let memoryAlarmCache = { at: 0, items: [] };
function saveCache(items) {
    memoryAlarmCache = { at: Date.now(), items: Array.isArray(items) ? items : [] };
}
function loadCache(maxMinutes) {
    if (!Array.isArray(memoryAlarmCache.items))
        return null;
    if (Date.now() - Number(memoryAlarmCache.at || 0) > (maxMinutes || 180) * 60000)
        return null;
    return memoryAlarmCache.items;
}
module.exports = {
    setLogger,
    ALARM_API,
    ALARM_DETAIL,
    ALARM_LEVELS,
    ALARM_IRRELEVANT,
    ALARM_OFFTOPIC,
    ALARM_LAND,
    HAIKOU_DISTRICTS,
    ALARM_OTHER_PLACES,
    ALARM_BODY_MAX,
    alarmSplit,
    scopeOk,
    alarmKeep,
    alarmBody,
    fetchAlarms,
    alarmStyle,
    alarmTimeText,
    saveCache,
    loadCache,
};
