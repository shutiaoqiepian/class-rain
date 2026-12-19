#!/usr/bin/env node
"use strict";
/**
 * review-tests.js —— 2026-12-15 严格静态审查的专项行为测试（L-1 家族）。
 *
 * 与 selfcheck.js 分开：这些是「缺测不能当无雨」等新要求的行为探针，
 * 不依赖本机缓存，不联网；数据全部现场生成、日期对齐到北京时间今天。
 * 退出码 0 = 全部通过。
 */
const assert = require("node:assert/strict");
const path = require("node:path");
const C = require(path.join(__dirname, "../dist/lib/core.js"));
const W = require(path.join(__dirname, "../dist/lib/wording.js"));
const U = require(path.join(__dirname, "../dist/lib/ui.js"));
const CFG0 = require(path.join(__dirname, "../dist/lib/config.js")).defaultConfig();
const CFG = Object.assign({}, CFG0, { _school_hours: C.schoolHoursOf(CFG0) });

let checks = 0, fails = 0;
function ok(cond, name, detail) {
  checks++;
  if (cond) console.log("  ✓ " + name);
  else { fails++; console.log("  ✗ " + name + (detail ? "  → " + detail : "")); }
}

function pad2(n) { return String(n).padStart(2, "0"); }
function todayBeijing() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
}
function addDay(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.getUTCFullYear() + "-" + pad2(t.getUTCMonth() + 1) + "-" + pad2(t.getUTCDate());
}

/** 3 天 × 24 小时的完整样例；mode = 'normal' | 'null' | 'zero' | 'old' */
function fixture(mode) {
  const base = mode === "old" ? "2020-01-01" : todayBeijing();
  const time = [], pr = [], pp = [], wc = [], t = [], a = [], rh = [], ws = [], cape = [];
  for (let i = 0; i < 72; i++) {
    const key = addDay(base, Math.floor(i / 24));
    time.push(key + "T" + pad2(i % 24) + ":00");
    const wet = (i % 24) >= 15 && (i % 24) <= 17;
    pr.push(mode === "null" ? null : (mode === "zero" ? 0 : (wet ? 0.6 : 0)));
    pp.push(mode === "null" ? null : (mode === "zero" ? 0 : (wet ? 78 : 12)));
    wc.push(mode === "null" ? null : (wet ? 61 : 2));
    t.push(24); a.push(26); rh.push(72); ws.push(3.2); cape.push(120);
  }
  const dtime = [addDay(base, 0), addDay(base, 1), addDay(base, 2)];
  return {
    hourly: { time, precipitation: pr, precipitation_probability: pp, weather_code: wc, temperature_2m: t, apparent_temperature: a, relative_humidity_2m: rh, wind_speed_10m: ws, cape: cape },
    daily: { time: dtime, precipitation_probability_max: [80, 80, 80], precipitation_sum: [1.2, 1.2, 1.2], temperature_2m_max: [29, 29, 29], temperature_2m_min: [21, 21, 21], sunrise: dtime.map(x => x + "T07:05"), sunset: dtime.map(x => x + "T18:02") }
  };
}

console.log("[L-1a] 雨量、概率全 null");
{
  const days = C.buildDays(fixture("null"), CFG);
  ok(days.length === 2 && days.every(d => d.valid === false), "两天 valid=false");
  ok(days.every(d => d.valid_hours === 0), "valid_hours=0");
  ok(days.every(d => d.total_mm === 0 && d.max_prob === 0), "缺失不被累加为噪声值");
  ok(W.barBrief(days[0], CFG, 12).word === "暂无数据", "barBrief 不说「应该没雨」", W.barBrief(days[0], CFG, 12).word);
  ok(W.dayBrief(days[0], CFG, 12).head === "暂时没有预报数据", "dayBrief 说没数据");
  ok(U.chartMarkup(days[0], CFG, 12).includes("暂无数据") && !U.chartMarkup(days[0], CFG, 12).includes("不会下雨"), "chartMarkup 不出现「不会下雨」");
  ok(U.cardMarkup(days[0], CFG, 12).includes("暂无数据"), "cardMarkup 显示暂无数据");
  ok(C.bannerNoData(days, "") !== null, "bannerNoData 命中");
  ok(W.weatherOf(days[0], CFG).found === false, "没有有效天气码时 weatherOf.found=false");
}

console.log("[L-1b] 缓存超出日期窗（数据是 2020 年的）");
{
  const days = C.buildDays(fixture("old"), CFG);
  ok(days.every(d => d.valid === false), "两天 valid=false");
  ok(!U.chartMarkup(days[0], CFG, 12).includes("不会下雨"), "chartMarkup 不说「不会下雨」");
  ok(U.chartMarkup(days[0], CFG, 12).includes("暂无数据"), "chartMarkup 显示暂无数据");
  ok(W.barBrief(days[0], CFG, 12).word === "暂无数据", "barBrief 暂无数据");
}

console.log("[L-1c] 真 0 仍然是有效数据（不能把 0 当缺失）");
{
  const days = C.buildDays(fixture("zero"), CFG);
  ok(days.every(d => d.valid === true), "全 0 的数据 valid=true");
  ok(days.every(d => d.valid_hours === 24), "valid_hours=24");
  ok(W.barBrief(days[0], CFG, 12).word === "应该没雨", "全 0 仍走「应该没雨」");
}

console.log("[L-14] weather_code=9999、空天气码");
{
  const raw = fixture("normal");
  raw.hourly.weather_code = raw.hourly.weather_code.map(() => 9999);
  const days = C.buildDays(raw, CFG);
  ok(days[0].slots.every(s => s === null || s.code === null), "9999 被清成 null");
  ok(days[0].slots[15].conv === 0, "不再是雷阵雨等级");
  ok(W.weatherOf(days[0], CFG).found === false, "没有有效天气码 → found=false");
}

console.log("[L-15] 时间格式与数组长度");
{
  ok(C.parseLocalHour("2026-12-18T99:00") === null, "T99:00 被拒");
  ok(C.parseLocalHour("2026-12-18T24:00") === null, "T24:00 被拒");
  ok(C.parseLocalHour("2026-12-18T12:30") === null, "非整点被拒");
  ok(C.parseLocalHour("2026-12-18T12:00") !== null, "正常时间可用");
  const N = require(path.join(__dirname, "../dist/lib/net.js"));
  ok(N.validate(fixture("normal")) === true, "合法样本 validate=true");
  const bad = fixture("normal"); bad.hourly.time[0] = "2026-12-18T24:00";
  ok(N.validate(bad) === false, " hora 24 → validate=false");
  const short = fixture("normal"); short.hourly.precipitation = short.hourly.precipitation.slice(0, 10);
  ok(N.validate(short) === false, "hourly 数组长度不一致 → validate=false");
}

console.log("[L-16] 概率缺失时的毛毛雨识别");
{
  const s = { prob: null, prcp: 0.2, code: 51, rh: 90 };
  ok(C.isDrizzle(s) === true, "prob=null + 天气码/雨量 → 仍可识别毛毛雨");
  const z = { prob: 0, prcp: 0.2, code: 51, rh: 90 };
  ok(C.isDrizzle(z) === false, "概率明确为 0 时仍否定");
}

console.log("[L-7 / L-8] 阈值跟配置、毛毛雨第二行");
{
  const dd = C.buildDays(fixture("normal"), CFG);
  dd[0].segments[0].peak = 30;
  const sens = Object.assign({}, CFG, { watch_threshold: 25, alert_threshold: 50 });
  ok(W.barBrief(dd[0], sens, 12).word !== "应该没雨", "sensitive 30% 有段时不说「应该没雨」");
  dd[0].segments = []; dd[0].drizzle = { count: 1, hours: [10], total: 0.2, max_prob: 30 };
  const b = W.barBrief(dd[0], CFG, 12);
  ok(b.time === "零星时段" && b.time !== "全天无雨", "毛毛雨第二行不是「全天无雨」");
}

console.log("");
if (fails) { console.log("review-tests 失败：" + fails + " / " + checks); process.exit(1); }
console.log("review-tests 全部通过：" + checks + " 项");
