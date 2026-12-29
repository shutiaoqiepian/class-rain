#!/usr/bin/env node
"use strict";
/**
 * tools/uikit-verify.js —— 拆分后的 lib/uikit 必须与 2.5.1 的原始实现逐字一致
 *
 * 为什么需要它：拆分把一个 2129 行的文件切成 30 多个模块，最怕「看起来一样其实差一个空格」。
 * 这里拿参考实现的编译产物当标准答案，用同一份数据分别渲染两边，逐字节比对：
 *   · panelCss()      —— 样式（16 段拼接后必须等于原 APPLE_UI_CSS）
 *   · panelMarkup()   —— 面板 HTML（5 组数据：空 / 只有今天 / 带预警 / 带 7 天 / 全都有）
 *   · errorPanelMarkup() —— 失败面板
 *
 * 用法：
 *   node tools/uikit-verify.js                       # 只比 CSS + 失败面板（不需要参考实现）
 *   node tools/uikit-verify.js --ref=<参考仓库根目录>  # 连面板 HTML 一起比
 *
 * 参考实现路径下要有 dist/lib/ui.js（2.5.1 交付包解压即可）。
 */
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OURS = require(path.join(ROOT, "dist/lib/uikit/index.js"));
const C = require(path.join(ROOT, "dist/lib/core.js"));

const refArg = process.argv.find((a) => a.startsWith("--ref="));
const REF_DIR = refArg ? path.resolve(refArg.slice(6)) : null;

let fails = 0, checks = 0;
function ok(cond, name, detail) {
  checks++;
  if (cond) console.log("  ✓ " + name);
  else { fails++; console.log("  ✗ " + name + (detail ? "  → " + detail : "")); }
}

/** 找出两段文本第一处不同，返回可读描述；完全相同返回 null */
function firstDiff(a, b) {
  if (a === b) return null;
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  const around = (s) => JSON.stringify(s.slice(Math.max(0, i - 40), i + 40));
  return "第 " + i + " 字符处不同\n      我们：" + around(a) + "\n      参考：" + around(b) +
    "\n      长度 " + a.length + " vs " + b.length;
}

/* ---------------------------------------------------------------- 样式 */
console.log("[1] 样式（16 段拼接）");
const ourCss = OURS.panelCss();
ok(ourCss.includes("#cr-mask{position:fixed"), "样式以遮罩规则开头");
ok(ourCss.includes("#cr-info .credit{"), "样式含关于弹层规则");
ok(ourCss.trimEnd().endsWith("#cr-info{font-size:16px}"), "结尾是关于弹层字号");
ok(!/color-mix\(|oklch\(/.test(ourCss), "没有用宿主 Chromium 108 不支持的 color-mix / oklch");
ok(ourCss.split("\n").length === 203, "行数与原样式一致（首尾各 1 个换行 + 200 行内容 + 结尾追加 1 行）",
  "实际 " + ourCss.split("\n").length);

/* ---------------------------------------------------------------- 失败面板 */
console.log("[2] 失败面板");
const ourErr = OURS.errorPanelMarkup("没有取到数据，也没有可用缓存");
ok(ourErr.includes('id="crp-retry"') && ourErr.includes('id="crp-close"'), "含重试与关闭按钮");
ok(ourErr.includes("暂时取不到数据"), "含失败标题");

if (!REF_DIR) {
  console.log("\n（未给 --ref=，跳过与参考实现的逐字比对）");
} else {
  const REF = require(path.join(REF_DIR, "dist/lib/ui.js"));

  console.log("[3] 样式逐字比对");
  ok(ourCss === REF.panelCss(), "panelCss() 与参考实现逐字一致", firstDiff(ourCss, REF.panelCss()));

  console.log("[4] 面板 HTML 逐字比对");
  /* 用我们自己的 core 造一份真实形状的 Day（参考实现的 core 与我们完全相同） */
  const raw = {
    latitude: 20.0293, longitude: 110.3711, utc_offset_seconds: 28800, timezone: "Asia/Shanghai",
    hourly: {
      time: [], precipitation: [], precipitation_probability: [], weather_code: [],
      temperature_2m: [], apparent_temperature: [], relative_humidity_2m: [],
      wind_speed_10m: [], cape: [],
    },
    daily: {
      time: ["2026-12-27", "2026-12-28"], precipitation_probability_max: [35, 60],
      precipitation_sum: [1.2, 8.4], temperature_2m_max: [16, 21], temperature_2m_min: [13, 14],
      sunrise: ["2026-12-27T07:10", "2026-12-28T07:10"],
      sunset: ["2026-12-27T18:02", "2026-12-28T18:02"],
    },
  };
  for (let h = 0; h < 48; h++) {
    raw.hourly.time.push("2026-12-2" + (h < 24 ? "7" : "8") + "T" + String(h % 24).padStart(2, "0") + ":00");
    raw.hourly.precipitation.push(h % 7 === 3 ? 0.6 : 0);
    raw.hourly.precipitation_probability.push(h % 7 === 3 ? 78 : 5);
    raw.hourly.weather_code.push(h % 7 === 3 ? 61 : 2);
    raw.hourly.temperature_2m.push(13 + (h % 24) * 0.2);
    raw.hourly.apparent_temperature.push(11 + (h % 24) * 0.2);
    raw.hourly.relative_humidity_2m.push(64 + (h % 5));
    raw.hourly.wind_speed_10m.push(17 + (h % 3));
    raw.hourly.cape.push(h % 7 === 3 ? 900 : 0);
  }
  const cfg = require(path.join(ROOT, "dist/lib/config.js")).defaultConfig();
  cfg._school_hours = C.schoolHoursOf(cfg);
  const days = C.buildDays(raw, cfg);

  const base = {
    banner: { title: "今天下午3点到晚上6点大概有小雨", sub: "最急一小时 0.6 毫米　·　下雨概率最高 78%", accent: "#2465d6", bg: "#e8f0fc" },
    health: { label: "实时数据（HTTPS直连）", short: "实时", color: "#117a52", tone: "ok" },
  };
  const outlook = [
    { date_key: "2026-12-27", label: "今日", code: 61, tmin: 13, tmax: 16, max_prob: 78, total_mm: 1.2, gust_max: 48, uv_max: 6, trend: "有小雨", valid: true },
    { date_key: "2026-12-28", label: "明天", code: 2, tmin: 14, tmax: 21, max_prob: 60, total_mm: 8.4, gust_max: 39, uv_max: 5, trend: "有中雨", valid: true },
    { date_key: "2026-12-29", label: "周一", code: 0, tmin: 15, tmax: 22, max_prob: 0, total_mm: 0, gust_max: 30, uv_max: null, trend: "基本无雨", valid: true },
  ];
  const air = { fetchedAt: "2026-12-27 01:00", aqi: 102, level: "轻度污染", tip: "敏感人群减少户外剧烈运动", pm25: 40.4, pm10: 55.2, daily: {}, sourceUrl: "fixture://aq" };
  const alarm = [
    { level: "黄色", signal: "寒冷黄色预警信号", issuer: "海南省海口市气象台", time: "2026/12/26 11:04", body: "受强冷空气影响，预计26日夜间到27日早晨，我市大部分地区最低气温将小于15℃。", scope: "" },
    { level: "蓝色", signal: "寒冷蓝色预警", issuer: "海南省气象台", time: "2026/12/26 16:40", body: "", scope: "unverified" },
  ];

  const CASES = [
    ["空数据（没有任何天）", Object.assign({}, base, { days: [], alarm: [], outlook: [], airQuality: null })],
    ["只有今明两天", Object.assign({}, base, { days: days, alarm: [], outlook: [], airQuality: null })],
    ["带预警", Object.assign({}, base, { days: days, alarm: alarm, alarmNote: "", outlook: [], airQuality: null })],
    ["带 7 天与空气", Object.assign({}, base, { days: days, alarm: [], outlook: outlook, airQuality: air })],
    ["全都有", Object.assign({}, base, { days: days, alarm: alarm, alarmNote: "这次预警接口没有返回，显示的还是上次预警", outlook: outlook, airQuality: air })],
  ];
  for (const [name, data] of CASES) {
    for (const nh of [9, 23]) {
      const ours = OURS.panelMarkup(data, cfg, nh);
      const ref = REF.panelMarkup(data, cfg, nh);
      ok(ours === ref, name + "（nowHour=" + nh + "）逐字一致", firstDiff(ours, ref));
    }
  }

  console.log("[5] 失败面板逐字比对");
  ok(ourErr === REF.errorPanelMarkup("没有取到数据，也没有可用缓存"), "errorPanelMarkup 与参考实现逐字一致",
    firstDiff(ourErr, REF.errorPanelMarkup("没有取到数据，也没有可用缓存")));
}

console.log("");
console.log(fails === 0 ? "uikit 校验全部通过：" + checks + " 项" : "失败 " + fails + " / " + checks + " 项");
process.exit(fails === 0 ? 0 : 1);
