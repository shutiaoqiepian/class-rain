"use strict";
/**
 * tools/preview-panel.js —— 把「展开页」真实渲染成静态 HTML（预览产物用）
 *
 * 目的：不装机、不开公告栏，也能看到展开页长什么样，并且保证预览图与插件实际输出**同源**。
 * 做法：直接 require 编译产物 lib/ui.js 的 panelMarkup() / panelCss() / barMarkup() / barCss()，
 *      用 lib/net.js 真实取一次数（HTTPS 直连 Open-Meteo），把结果拼成一张自包含 HTML。
 *      预览里没有任何手写版式——所有 CSS 与 DOM 都是插件自己产的字符串。
 *
 * 产物（同目录下一份 .html + 同源截图的 .png）：
 *   预览产物/展开页-今日.html   今日聚焦（viewDay=0）
 *   预览产物/展开页-次日.html   次日聚焦（viewDay=1，相当于点了「看明天」）
 *
 * 视口按真机实测 768×1014 CSS 像素（见 docs/02），面板 85vw×85vh = 653×862。
 * 截图命令（docs/05 有完整写法）：
 *   msedge --headless=new --force-prefers-reduced-motion --window-size=768,1014 \
 *          --force-device-scale-factor=2 --screenshot=xxx.png file:///.../展开页-今日.html
 *
 * 用法：node tools/preview-panel.js [输出目录]
 * 注意：本文件是**开发工具**，不属于插件运行时代码，不参与打包，也不会被插件 require。
 */
const fs = require("fs");
const path = require("path");

const C = require("../lib/core.js");
const W = require("../lib/wording.js");
const U = require("../lib/ui.js");
const N = require("../lib/net.js");
const A = require("../lib/alarm.js");
const CFG = require("../lib/config.js");

const OUT_DIR = path.resolve(process.argv[2] || path.join(__dirname, "..", "预览产物"));
const PLUGIN_ID = "class-rain";

/** 与 main.ts 的 bjParts() 同口径：北京时间「现在」，不跟本机时区走 */
function bjNow() {
  const d = new Date();
  const total = d.getUTCHours() * 60 + d.getUTCMinutes() + 8 * 60;
  const m = ((total % 1440) + 1440) % 1440;
  return { h: Math.floor(m / 60), mm: m % 60, frac: Math.floor(m / 60) + (m % 60) / 60 };
}

/** 一页预览：样式逐字来自 barCss() + panelCss()，DOM 逐字来自 barMarkup() + panelMarkup() */
function pageHtml(ctx, viewDay) {
  const { cfg, days, banner, health, alarm, res, nowH } = ctx;
  const data = {
    banner: banner,
    days: days,
    viewDay: viewDay,
    alarm: alarm,
    health: { label: health.label, short: health.short, color: health.color },
    alarmNote: "",
    model: res.model || "",
    sourceUrl: res.url || "",
    fetchedAt: res.fetchedAt || "",
    source: res.source || "",
  };
  const css = U.barCss(cfg) + U.panelCss();
  const barHtml = U.barMarkup({ banner: banner, health: health, days: days }, nowH);
  const panelHtml = U.panelMarkup(data, cfg, nowH);
  const title = "展开页预览 · 班级降水预报 v2.2.0 · " + (viewDay === 1 ? "次日聚焦" : "今日聚焦");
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
    "     数据 = lib/net.js 本次真实取数（" + (res.fetchedAt || "") + "，" + (res.source || "") + "）。",
    "     视口 768×1014 CSS px（真机实测），面板 85vw×85vh。-->",
    "<style>" + pageCss + "</style>",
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

async function main() {
  const cfg = CFG.defaultConfig();
  cfg._school_hours = C.schoolHoursOf(cfg);
  /* 预览不写缓存：store 传 null，saveCache() 只留在内存里 */
  N.setStore(null, function (msg) { console.error("[preview] " + msg); });
  A.setLogger(null);

  process.stdout.write("取数（" + cfg.forecast_models + " 多模式融合）…\n");
  const res = await N.fetchWeather(cfg, function (round, sec) {
    process.stdout.write("  第 " + round + " 轮重试，" + sec + " 秒\n");
  });
  if (!res.raw) {
    console.error("取数失败，无法生成预览：" + res.error);
    process.exit(1);
  }
  const days = C.buildDays(res.raw, cfg);
  const now = bjNow();
  const banner = W.bannerTextsToday(days, cfg, now.h, cfg.viewportWidth, res.fetchedAt, "", now.frac);
  const health = {
    label: "实时数据（" + (res.source || "未知通路") + "） · " + res.fetchedAt,
    short: "实时",
    color: "#117a52",
  };

  let alarm = [];
  try {
    alarm = (await A.fetchAlarms(cfg)) || [];
  } catch (e) {
    console.error("[preview] 预警取数失败（预览按无预警渲染）：" + String((e && e.message) || e));
  }

  const ctx = { cfg, days, banner, health, alarm, res, nowH: now.h };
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
