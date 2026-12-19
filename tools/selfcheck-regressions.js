#!/usr/bin/env node
"use strict";
/* 行为回归自检：只调公开函数，不读源码文本（M-2）。 */
const fs = require("node:fs");
const path = require("node:path");
const C = require("../dist/lib/core.js");
const W = require("../dist/lib/wording.js");
const U = require("../dist/lib/ui.js");
const N = require("../dist/lib/net.js");
const CFG0 = require("../dist/lib/config.js").defaultConfig();
const CFG = Object.assign({}, CFG0, { _school_hours: C.schoolHoursOf(CFG0) });
const plugin = require("../dist/main.js").default;

let fails = 0, checks = 0;
function ok(cond, name, detail) {
  checks++;
  if (cond) console.log("  ✓ " + name);
  else { fails++; console.log("  ✗ " + name + (detail ? "  → " + detail : "")); }
}
function mkSeg(start, end, peak, alert) {
  return { start, end, peak, alert: !!alert, total: 0.6, max_rate: 0.3,
    prob: peak, prcp: 0.6, weather_code: 61, conv_level: 0, tmax: 28, tmin: 22 };
}
function mkDay(segments, label) {
  return { label: label || "今日", valid: true, valid_hours: 1, date_key: "2026-12-11",
    segments, slots: [], total_mm: 1.2, max_prob: 80, tmax: 28, tmin: 22,
    sunrise: "07:05", sunset: "18:02", drizzle: { count: 0, hours: [], total: 0 } };
}

console.log("[1] 选段：alert 排前时仍取最早未结束雨段");
const early = mkSeg(8, 10, 50, false);
const late = mkSeg(18, 21, 80, true);
const day = mkDay([late, early], "今日");
let seg = W.pickUpcomingSeg(day, 7);
ok(seg && seg.start === 8, "nowHour=7 选 08:00 早段", seg && String(seg.start));
ok(String(W.barBrief(day, CFG, 7).time || "").includes("08:00"), "barBrief 报 08:00");
ok(!/晚上|18:00|21:00/.test(W.dayBrief(day, CFG, 7).head || ""), "dayBrief 不报晚段");
seg = W.pickUpcomingSeg(day, 12);
ok(seg && seg.start === 18, "nowHour=12 早段已过，改选 18:00 晚段", seg && String(seg.start));
seg = W.pickUpcomingSeg(day, 22);
ok(seg === null, "全段过去返回 null");
ok(W.barBrief(day, CFG, 22).word === "今天雨已下完", "全段过去按钮说今天雨已下完", W.barBrief(day, CFG, 22).word);
ok(/已经下完|已下完/.test(String(W.dayBrief(day, CFG, 22).head || "")), "全段过去摘要说已下完", W.dayBrief(day, CFG, 22).head);

console.log("[2] 横幅 / 按钮 / 界面行为");
const bannerNow = W.bannerTextsToday([mkDay([mkSeg(8, 10, 50, false), mkSeg(18, 21, 80, true)])], CFG, 7, 768, "2026-12-11 18:18", "", 7);
ok(!/18:00|21:00|晚上/.test(String(bannerNow.title || "")), "横幅统一后不报晚段", bannerNow.title);
ok(/08:00|早上|上午/.test(String(bannerNow.title || "")), "横幅统一后报早段", bannerNow.title);
const uiData = {
  banner: bannerNow, days: [day],
  health: { label: "实时数据", short: "实时", color: "#117a52", tone: "ok" }, alarm: [],
};
const bar7 = U.barMarkup(uiData, 7, CFG);
const bar12 = U.barMarkup(uiData, 12, CFG);
ok(bar7.includes("08:00"), "barMarkup 传 nowHour=7 时显示 08:00");
ok(!bar12.includes("08:00"), "barMarkup 传 nowHour=12 时不报已过去的 08:00");
const errHtml = U.errorPanelMarkup("取数失败");
ok(errHtml.includes('id="crp-close"'), "错误面板有关闭按钮");
const infoData = Object.assign({}, uiData, {
  model: "ecmwf_ifs025", sourceUrl: "https://example.test/forecast",
  fetchedAt: "2026-12-11 18:18", source: "HTTPS直连",
});
const infoHtml = U.infoMarkup(infoData);
ok(infoHtml.includes("本次请求：Open-Meteo"), "「关于」里保留本次请求说明");
ok(infoHtml.includes("约每半小时刷新未来 3 天的预报"), "「关于」里保留刷新频率说明");
const panelHtml = U.panelMarkup(uiData, CFG, 7);
ok(!panelHtml.includes('id="crp-x"'), "顶部 ✕ 已移除");
ok(!/panelScale|applyScale/.test(U.barCss(CFG) + U.panelCss()), "panelScale 死代码已清掉");

console.log("[3] 版本、配置与预算行为");
ok(/^\d+\.\d+\.\d+$/.test(String(plugin.version)), "插件版本号是 x.y.z", plugin.version);
const changelog = fs.readFileSync(path.join(__dirname, "..", "CHANGELOG.md"), "utf8");
ok(changelog.includes("## " + plugin.version), "CHANGELOG 有当前版本记录", plugin.version);
const TH = require("../dist/lib/config.js").MODE_THRESHOLDS;
ok(CFG.watch_threshold === TH[CFG.forecast_mode][0] && CFG.alert_threshold === TH[CFG.forecast_mode][1],
  "阈值由 forecast_mode 唯一决定", CFG.watch_threshold + "/" + CFG.alert_threshold);
const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000);
const pad = n => String(n).padStart(2, "0");
const ts = twoHoursAgo.getFullYear() + "-" + pad(twoHoursAgo.getMonth() + 1) + "-" + pad(twoHoursAgo.getDate()) +
  " " + pad(twoHoursAgo.getHours()) + ":" + pad(twoHoursAgo.getMinutes());
const cacheProbe = { raw: {}, fetched_at: ts, source: "test", cache_version: 1 };
ok(N.isStale(cacheProbe, 1) === true && N.isStale(cacheProbe, 3) === false,
  "isStale 使用传入的 staleHours（1 小时过期 / 3 小时未过期）");
const mainMod = require("../dist/main.js");
const p1 = mainMod.__internals.refresh();
const p2 = mainMod.__internals.refresh();
ok(p1 === p2, "refresh 对并发调用返回同一个 promise");

console.log("");
if (fails) { console.log("回归自检失败：" + fails + " / " + checks + " 项"); process.exit(1); }
console.log("回归自检通过：" + checks + " / " + checks + " 项");
