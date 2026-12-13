#!/usr/bin/env node
"use strict";
/* 新修复回归自检：不联网、不开窗；原 selfcheck.js 不动。 */
const fs = require("fs");
const path = require("path");
const C = require("../lib/core.js");
const W = require("../lib/wording.js");
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "plugin.config.json"), "utf8"));
CFG._school_hours = C.schoolHoursOf(CFG);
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
  return { label: label || "今日", valid: true, date_key: "2026-12-11",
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

console.log("[2] 横幅统一与源码契约");
const bannerNow = W.bannerTextsToday([mkDay([mkSeg(8,10,50,false), mkSeg(18,21,80,true)])], CFG, 7, 768, "2026-12-11 18:18", "", 7);
ok(!/18:00|21:00|晚上/.test(String(bannerNow.title || "")), "横幅统一后不报晚段", bannerNow.title);
ok(/08:00|早上|上午/.test(String(bannerNow.title || "")), "横幅统一后报早段", bannerNow.title);
const srcWording = fs.readFileSync(path.join(__dirname, "..", "lib", "wording.js"), "utf8");
const srcAlarm = fs.readFileSync(path.join(__dirname, "..", "lib", "alarm.js"), "utf8");
const srcMain = fs.readFileSync(path.join(__dirname, "..", "main.ts"), "utf8");
const srcUi = fs.readFileSync(path.join(__dirname, "..", "lib", "ui.js"), "utf8");
ok(srcWording.includes("s.end <= nowHour") && srcWording.includes("s.start < best.start"), "选段按 start 取最早");
ok(srcMain.includes("fresh.length && alarm.length"), "空预警不覆盖旧预警");
/* 2026-12-13 人工基线：HANDOFF 要求插件不接管 DNS，alarm.js 的解析已移除，断言随之反转 */
ok(!/require\(["']dns["']\)/.test(srcAlarm) && !srcAlarm.includes("resolveViaPublicDns") && !srcAlarm.includes("PUBLIC_DNS"),
  "预警已不自行解析 DNS（按 12-13 人工基线）");
ok(srcMain.includes("refreshPromise") && srcMain.includes("function refresh()"), "刷新去重存在");
ok(srcMain.includes(String.fromCharCode(118,101,114,115,105,111,110,58,32,34,50,46,50,46,48,34)), "版本号是 2.2.0");
ok(!srcUi.includes(String.fromCharCode(105,100,61,34,99,114,112,45,120,34)), "顶部 ✕ 已移除");
ok(srcUi.includes(String.fromCharCode(105,100,61,34,99,114,112,45,99,108,111,115,101,34)), "错误面板有关闭按钮");
ok(srcUi.includes("本次请求：Open-Meteo"), "折叠区双文案保留");
ok(srcUi.includes("约每半小时刷新未来 3 天的预报"), "刷新频率文案已改");

console.log("[3] 生命周期与死代码");
ok(srcMain.includes('safeLog("warn", "插件身份：'), "身份日志是 warn");
ok(!srcMain.includes("panelScale") && !srcMain.includes("applyScale"), "scale 死代码已清掉");
ok(srcMain.split("if (destroyed || !annoRef").length - 1 >= 6, "异步 DOM 流程有多处 destroy 重查");
const refreshBody = srcMain.slice(srcMain.indexOf("function refresh()"), srcMain.indexOf("async function doRefresh()"));
ok(refreshBody.includes("if (refreshPromise) return refreshPromise"), "refresh 对并发返回同一个 promise");

console.log("");
if (fails) { console.log("回归自检失败：" + fails + " / " + checks + " 项"); process.exit(1); }
console.log("回归自检通过：" + checks + " / " + checks + " 项");
