"use strict";
/**
 * tools/preview-panel.js —— 把「展开页」真实渲染成静态 HTML（预览产物用）
 *
 * 目的：不装机、不开公告栏，也能看到展开页长什么样，并且保证预览图与插件实际输出**同源**。
 * 做法：直接 require 编译产物 lib/ui.js 的 panelMarkup() / panelCss() / barMarkup() / barCss()，
 *      用 lib/net.js 真实取一次数（HTTPS 直连 Open-Meteo），把结果拼成一张自包含 HTML。
 *      预览里没有任何手写版式——所有 CSS 与 DOM 都是插件自己产的字符串。
 *
 * 产物（两份 HTML；PNG 截图由外部命令另生成）：
 *   预览产物/展开页-今日.html   今日聚焦（viewDay=0）
 *   预览产物/展开页-次日.html   次日聚焦（viewDay=1，相当于点了「看明天」）
 *
 * 视口按真机实测 768×1014 CSS 像素（见 docs/02），面板 85vw×85vh = 653×862。
 * 截图命令（docs/05 有完整写法）：
 *   msedge --headless=new --force-prefers-reduced-motion --window-size=768,1014 \
 *          --force-device-scale-factor=2 --screenshot=xxx.png file:///.../展开页-今日.html
 *
 * 用法：node tools/preview-panel.js [--fixture] [输出目录]
 *       --fixture 用固定离线样例（不联网），供 audit-panel 重新生成可重复的审计页。
 * 注意：本文件是**开发工具**，不属于插件运行时代码，不参与打包，也不会被插件 require。
 *
 * 关于图标：插件的天气图标是 `<i class="bi bi-xxx">`，由**公告页自带的 bootstrap-icons 字体**渲染，
 * 插件不携带任何字体或 SVG。预览 HTML 是脱离公告页的独立文件，所以这里用
 * `tools/preview-assets/` 里的同款字体把图标补上——只为让预览图完整，不是插件的依赖。
 * `tools/preview-assets/README.md` 说明了来源与刷新方式。
 */
const fs = require("fs");
const path = require("path");

const C = require("../dist/lib/core.js");
const W = require("../dist/lib/wording.js");
const U = require("../dist/lib/ui.js");
const N = require("../dist/lib/net.js");
const A = require("../dist/lib/alarm.js");
const CFG = require("../dist/lib/config.js");
const MAIN = require("../dist/main.js");
const Y = require("../dist/lib/weekly.js");
const buildPanelData = MAIN.__internals.buildPanelData;

const ARGV = process.argv.slice(2);
const FIXTURE = ARGV.includes("--fixture");           /* 离线固定样例：不联网，供审计/测试用 */
const OUT_ARG = ARGV.find(function (a) { return !a.startsWith("--"); });
const OUT_DIR = path.resolve(OUT_ARG || path.join(__dirname, "..", "预览产物"));
const ASSET_DIR = path.join(__dirname, "preview-assets");
const PLUGIN_ID = "class-rain";

/**
 * 预览专用图标样式：只声明字体，不改任何版式。
 * 公告页里这些规则由它自己的 CSS 提供（`.bi::before{font-family:bootstrap-icons!important}`），
 * 预览脱离公告页，所以照抄一份最小声明。字号、颜色仍由插件的 CSS 决定。
 */
function iconCss() {
  const font = path.join(ASSET_DIR, "bootstrap-icons.woff2");
  if (!fs.existsSync(font)) return "";
  const href = "./" + path.relative(OUT_DIR, font).split(path.sep).join("/");
  return [
    "@font-face{font-display:block;font-family:bootstrap-icons;",
    'src:url("' + href + '") format("woff2")}',
    ".bi::before{display:inline-block;font-family:bootstrap-icons!important;font-style:normal;",
    "font-weight:400!important;font-variant:normal;text-transform:none;line-height:1;",
    "vertical-align:-.125em;-webkit-font-smoothing:antialiased}",
    ".bi-cloud::before{content:\"\\f2c1\"}",
    ".bi-cloud-drizzle::before{content:\"\\f29d\"}",
    ".bi-cloud-fog2::before{content:\"\\f2a2\"}",
    ".bi-cloud-hail::before{content:\"\\f2a4\"}",
    ".bi-cloud-lightning-rain::before{content:\"\\f2ab\"}",
    ".bi-cloud-rain::before{content:\"\\f2b6\"}",
    ".bi-cloud-rain-heavy::before{content:\"\\f2b5\"}",
    ".bi-cloud-sleet::before{content:\"\\f2ba\"}",
    ".bi-cloud-snow::before{content:\"\\f2bc\"}",
    ".bi-cloud-sun::before{content:\"\\f2be\"}",
    ".bi-sun::before{content:\"\\f5a2\"}",
  ].join("");
}


/** 北京时间「现在」：直接复用 core.bjNow()，不再复制一份（M-3） */
function bjNowParts() {
  const d = C.bjNow();
  const h = d.getUTCHours(), mm = d.getUTCMinutes();
  return { h: h, mm: mm, frac: h + mm / 60 };
}

/** 一页预览：样式逐字来自 barCss() + panelCss()，DOM 逐字来自 barMarkup() + panelMarkup() */
function pageHtml(ctx, viewDay) {
  const { cfg, days, banner, health, alarm, res, nowH, outlook, airQuality } = ctx;
  const data = buildPanelData({
    banner: banner, days: days, viewDay: viewDay, alarm: alarm, health: health,
    alarmNote: "", model: res.model || "", sourceUrl: res.url || "",
    fetchedAt: res.fetchedAt || "", source: res.source || "",
    outlook: outlook || [], airQuality: airQuality || null,
  });
  const css = U.barCss(cfg) + U.panelCss();
  const barHtml = U.barMarkup({ banner: banner, health: health, days: days }, nowH);
  const panelHtml = U.panelMarkup(data, cfg, nowH);
  const title = "展开页预览 · 班级降水预报 v" + MAIN.default.version + " · " + (viewDay === 1 ? "次日聚焦" : "今日聚焦");
  /* 公告页背景只铺一块与公告栏同色的底，不伪造任何公告内容（遮罩会把底压暗） */
  const pageCss = [
    "html,body{margin:0;padding:0;background:#eef2f7}",
    "body{width:768px;height:1014px;overflow:hidden;font-family:'Microsoft YaHei','PingFang SC',sans-serif}",
  ].join("");
  return [
    "<!doctype html>",
    '<html lang="zh-CN"><head><meta charset="utf-8">',
    "<title>" + title + "</title>",
    "<!-- 本文件由 tools/preview-panel.js 生成，勿手改：",
    "     样式 = lib/ui.js 的 barCss() + panelCss()，DOM = barMarkup() + panelMarkup()，",
    "     数据 = " + (res.source || "lib/net.js 本次真实取数") + "（" + (res.fetchedAt || "") + "）。",
    "     视口 768×1014 CSS px（真机实测），面板 85vw×85vh。-->",
    "<style>" + pageCss + "</style>",
    "<style>/* 预览专用：补上公告页自带的 bootstrap-icons 字体，插件本身不带字体 */",
    iconCss(),
    "</style>",
    "<style>/* ↓↓↓ 以下是插件运行时注入公告页的样式，逐字取自 lib/ui.ts ↓↓↓ */",
    css,
    "</style>",
    "</head><body>",
    '<div id="' + U.BAR_ID + '" role="button" data-anno-plugin="' + PLUGIN_ID + '" title="点击展开班级降水预报"',
    ' style="--cr-accent:' + banner.accent + ";--cr-tint:" + U.tintFor(banner.accent) + '">',
    barHtml,
    "</div>",
    '<div id="cr-mask"></div>',
    '<div id="' + U.PANEL_ID + '" role="dialog" data-anno-plugin="' + PLUGIN_ID + '">',
    panelHtml,
    "</div>",
    "</body></html>",
    "",
  ].join("\n");
}

function fixtureData(cfg) {
  const pad2 = n => String(n).padStart(2, "0");
  const bj = C.bjNow();
  const y = bj.getUTCFullYear(), m = bj.getUTCMonth(), d = bj.getUTCDate();
  const t0 = Date.UTC(y, m, d);
  const n = 72, time = [], pr = [], pp = [], wc = [], temp = [], app = [], rh = [], ws = [], cape = [];
  for (let i = 0; i < n; i++) {
    time.push(new Date(t0 + i * 3600000).toISOString().slice(0, 16));
    const h = i % 24;
    const raining = (h >= 15 && h <= 17) || (i >= 40 && i <= 42);
    pr.push(raining ? 0.6 : 0.0);
    pp.push(raining ? 78 : 12);
    wc.push(raining ? 61 : 2);
    temp.push(24 + Math.sin(i / 24 * 6.283) * 5);
    app.push(26 + Math.sin(i / 24 * 6.283) * 5);
    rh.push(72); ws.push(3.2);
    cape.push(raining && h === 16 ? 950 : 120);
  }
  const dtime = [], dpr = [], dsum = [], dmax = [], dmin = [], sr = [], ss = [];
  for (let k = 0; k < 3; k++) {
    const key = new Date(t0 + k * 86400000).toISOString().slice(0, 10);
    dtime.push(key); dpr.push(80); dsum.push(1.2); dmax.push(29); dmin.push(21);
    sr.push(key + "T07:05"); ss.push(key + "T18:02");
  }
  const raw = {
    latitude: 20.0293, longitude: 110.3711, utc_offset_seconds: 28800, timezone: "Asia/Shanghai",
    hourly: { time, precipitation: pr, precipitation_probability: pp, weather_code: wc,
      temperature_2m: temp, apparent_temperature: app, relative_humidity_2m: rh, wind_speed_10m: ws, cape },
    daily: { time: dtime, precipitation_probability_max: dpr, precipitation_sum: dsum,
      temperature_2m_max: dmax, temperature_2m_min: dmin, sunrise: sr, sunset: ss },
  };
  const days = C.buildDays(raw, cfg);
  const outlook = Y.buildOutlook(raw, cfg);
  const aqRaw = {
    hourly: {
      time: time,
      us_aqi: time.map((_, i) => 50 + (i % 40)),
      pm2_5: time.map((_, i) => 20 + (i % 15)),
      pm10: time.map((_, i) => 35 + (i % 20)),
    },
  };
  const now = { h: 7, mm: 0, frac: 7 };   /* 固定时间，保证审计 HTML 可重复 */
  const fetchedAt = y + "-" + pad2(m + 1) + "-" + pad2(d) + " 07:00";
  const res = { fetchedAt: fetchedAt, source: "固定 fixture（离线）", model: "fixture", url: "fixture://offline", raw: raw };
  const airQuality = Y.buildAirQuality(aqRaw, fetchedAt, "fixture://air");
  return { days: days, now: now, res: res, outlook: outlook, airQuality: airQuality };
}

async function main() {
  const cfg = CFG.defaultConfig();
  cfg._school_hours = C.schoolHoursOf(cfg);
  /* 预览不写缓存：store 传 null，saveCache() 只留在内存里 */
  N.setStore(null, function (msg) { console.error("[preview] " + msg); });
  A.setLogger(null);

  let days, now, res, alarm = [], health, outlook = [], airQuality = null;
  if (FIXTURE) {
    const fx = fixtureData(cfg);
    days = fx.days; now = fx.now; res = fx.res;
    outlook = fx.outlook; airQuality = fx.airQuality;
    health = { label: "固定 fixture（离线） · " + res.fetchedAt, short: "样例", color: "#556a80", tone: "ok" };
    process.stdout.write("使用离线固定 fixture（不联网）\n");
  } else {
    process.stdout.write("取数（" + cfg.forecast_models + " 多模式融合）…\n");
    res = await N.fetchWeather(cfg, function (round, sec) {
      process.stdout.write("  第 " + round + " 轮重试，" + sec + " 秒\n");
    });
    if (!res.raw) {
      console.error("取数失败，无法生成预览：" + res.error);
      process.exit(1);
    }
    days = C.buildDays(res.raw, cfg);
    try { outlook = Y.buildOutlook(res.raw, cfg); } catch (e) { outlook = []; }
    now = bjNowParts();
    try {
      const aq = await N.fetchAirQuality(cfg);
      if (aq.raw) airQuality = Y.buildAirQuality(aq.raw, aq.fetchedAt, aq.url);
    } catch (e) { console.error("[preview] 空气质量取数失败（预览按无数据渲染）：" + String((e && e.message) || e)); }
    health = { label: "实时数据（" + (res.source || "未知通路") + "） · " + res.fetchedAt, short: "实时", color: "#117a52", tone: "ok" };
    try {
      alarm = (await A.fetchAlarms(cfg)) || [];
    } catch (e) {
      console.error("[preview] 预警取数失败（预览按无预警渲染）：" + String((e && e.message) || e));
    }
  }
  const banner = W.bannerTextsToday(days, cfg, now.h, cfg.viewportWidth, res.fetchedAt, "", now.frac);

  const ctx = { cfg, days, banner, health, alarm, res, nowH: now.h, outlook, airQuality };
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const files = [];
  for (const v of [0, 1]) {
    const name = "展开页-" + (v === 1 ? "次日" : "今日") + ".html";
    const file = path.join(OUT_DIR, name);
    fs.writeFileSync(file, pageHtml(ctx, v), "utf8");
    files.push(file);
  }

  process.stdout.write("今日：" + days[0].date_key + " 预计 " + C.fmtMm(days[0].total_mm) +
    " · 次日：" + days[1].date_key + " 预计 " + C.fmtMm(days[1].total_mm) + "\n");
  process.stdout.write("横幅：" + banner.title + " / " + banner.sub + "\n");
  process.stdout.write("模型：" + res.model + " · 通路：" + res.source + " · 预警 " + alarm.length + " 条\n");
  process.stdout.write("已写入：\n" + files.map(function (f) { return "  " + f; }).join("\n") + "\n");
}

main().catch(function (e) {
  console.error(e && e.stack ? e.stack : String(e));
  process.exit(1);
});
