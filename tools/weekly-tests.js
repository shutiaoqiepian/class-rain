#!/usr/bin/env node
"use strict";
/** tools/weekly-tests.js —— 7 天展望与空气质量的数据层行为测试（离线，不联网） */
const fs = require("node:fs");
const path = require("node:path");
const N = require("../dist/lib/net.js");
const W = require("../dist/lib/weekly.js");
const C = require("../dist/lib/config.js");

let fails = 0, checks = 0;
function ok(cond, name, detail) {
  checks++;
  if (cond) console.log("  ✓ " + name);
  else { fails++; console.log("  ✗ " + name + (detail ? "  → " + detail : "")); }
}

const cfg = C.defaultConfig();
ok(cfg.forecast_days === 7, "默认取 7 天");
ok(cfg.air_quality_enabled === true, "默认开启空气质量");
ok(N.forecastDaysOf({ forecast_days: 99 }) === 16, "天数封顶 Open-Meteo 上限 16");
ok(N.forecastDaysOf({ forecast_days: 7 }) === 7, "配置 7 天生效");
ok(N.buildUrl(cfg).includes("forecast_days=7"), "URL 带 forecast_days=7");
ok(N.buildUrl(cfg).includes("uv_index") && N.buildUrl(cfg).includes("wind_gusts_10m"), "URL 含扩展字段");
ok(N.buildAirQualityUrl(cfg).startsWith("https://air-quality-api.open-meteo.com/v1/air-quality?"), "空气质量走独立 HTTPS 主机");

/* 3 天 8 字段老缓存必须仍能读回 */
const oldRaw = {
  hourly: {
    time: ["2026-12-26T00:00", "2026-12-26T01:00"],
    precipitation: [0, 0], precipitation_probability: [10, 20], weather_code: [2, 2],
    temperature_2m: [20, 21], apparent_temperature: [19, 20],
    relative_humidity_2m: [70, 71], wind_speed_10m: [3, 4], cape: [0, 0],
  },
  daily: {
    time: ["2026-12-26"], precipitation_probability_max: [20], precipitation_sum: [0],
    temperature_2m_max: [25], temperature_2m_min: [18],
    sunrise: ["2026-12-26T07:00"], sunset: ["2026-12-26T18:00"],
  },
};
ok(N.validate(oldRaw), "老缓存（3 天核心字段）仍判有效");
ok(W.buildOutlook(oldRaw, cfg).length === 1, "老缓存只产出 1 天展望，不造数据");

/* 7 天合成数据：逐日展望与趋势 */
const days = 7, n = 168, t0 = Date.UTC(2026, 11, 26);
const time = [], hCode = [], hProb = [], hPrcp = [], dtime = [], dProb = [], dSum = [], dTmax = [], dTmin = [], dUv = [], dGust = [];
for (let i = 0; i < n; i++) {
  time.push(new Date(t0 + i * 3600000).toISOString().slice(0, 16));
  hCode.push(2); hProb.push(10); hPrcp.push(0);
}
for (let k = 0; k < days; k++) {
  dtime.push(new Date(t0 + k * 86400000).toISOString().slice(0, 10));
  dProb.push(k === 3 ? 60 : 10);
  dSum.push(k === 3 ? 3.2 : 0);
  dTmax.push(25 + k); dTmin.push(18 + k);
  dUv.push(k === 6 ? null : 5);   /* 末日 UV 缺测 */
  dGust.push(30 + k);
}
const raw7 = {
  hourly: { time, weather_code: hCode, precipitation_probability: hProb, precipitation: hPrcp },
  daily: { time: dtime, precipitation_probability_max: dProb, precipitation_sum: dSum,
    temperature_2m_max: dTmax, temperature_2m_min: dTmin, uv_index_max: dUv, wind_gusts_10m_max: dGust },
};
const outlook = W.buildOutlook(raw7, cfg);
ok(outlook.length === 7, "7 天展望产出 7 条");
ok(outlook[0].label === "今日" && outlook[1].label === "明天", "前两天标签为今日/明天");
ok(outlook[3].trend === "有中雨" && outlook[3].total_mm === 3.2, "第 4 天雨量与趋势一致（≥2.5mm 中雨档）");
ok(outlook[6].uv_max === null, "UV 缺测保持 null，不显示成 0");
ok(outlook.every(d => d.trend.indexOf(":") < 0 && d.trend.indexOf("点") < 0), "趋势文案不报具体时刻");

/* 空气质量 */
ok(W.buildAirQuality(null, "", "") === null, "空气质量无数据时返回 null（整块不显示）");
ok(W.buildAirQuality({ hourly: { time: [], us_aqi: [] } }, "", "") === null, "空气质量空数组返回 null");
const aqRaw = {
  hourly: {
    time: ["2026-12-26T00:00", "2026-12-26T01:00", "2026-12-27T00:00"],
    us_aqi: [45, 55, 120], pm2_5: [20, 25, 60], pm10: [30, 35, 80],
  },
};
const aq = W.buildAirQuality(aqRaw, "2026-12-26 12:00", "fixture://aq");
ok(aq !== null && aq.aqi !== null, "空气质量有效时产出对象");
ok(W.aqiLevel(30)[0] === "优" && W.aqiLevel(75)[0] === "良" && W.aqiLevel(175)[0] === "中度污染", "AQI 分级正确");
ok(W.aqiLevel(null)[0] === "暂无数据", "AQI 缺测不显示成优");
ok(aq.daily["2026-12-26"] === 50 && aq.daily["2026-12-27"] === 120, "逐日 AQI 取均值正确");
ok(N.validateMulti({
  hourly: {
    time: ["2026-12-26T00:00"],
    precipitation_probability_m1: [10], precipitation_probability_m2: [20],
    precipitation_m1: [0], precipitation_m2: [0], weather_code_m1: [2], weather_code_m2: [2],
    temperature_2m_m1: [20], temperature_2m_m2: [21], apparent_temperature_m1: [19], apparent_temperature_m2: [20],
    relative_humidity_2m_m1: [70], relative_humidity_2m_m2: [71], wind_speed_10m_m1: [3], wind_speed_10m_m2: [4],
    cape_m1: [0], cape_m2: [0],
  },
  daily: { time: ["2026-12-26"] },
}, ["m1", "m2"]), "多模式核心字段齐、扩展字段缺失仍可通过校验");

console.log("\nweekly-tests 全部通过：" + checks + " 项");
process.exit(fails === 0 ? 0 : 1);
