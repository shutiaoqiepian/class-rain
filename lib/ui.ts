"use strict";
/**
 * ui.ts —— 展开页（竖版单列）
 *
 * 基准：原程序在 1294×1597 下画出的 69 个文字/图片元素的实测坐标与字号。
 * 竖版改单列：今日卡在上，另一日压成底部摘要条，其余版式比例沿用原程序。
 *
 * 已定的产品口径（不要再加回来）：
 *   · 不做「切到简略」切换、不做 A−/A+ 字号按钮（字号随窗口自适应）
 *   · 单日聚焦 + 另一日摘要条，不靠切换看两天
 *   · 页脚必须保留署名「2027届10班 薯条切片」
 *   · 「关于此插件」= 四节正文（免责 / 数据来源 / 降水与雷阵雨 / 准确度）
 *     + 第五节「数据来源与图表说明」
 */
import type { PanelData, Day, AlarmItem, Health, Drizzle, PluginConfig } from "./types";
import C = require("./core");
import AL = require("./alarm");
import W = require("./wording");

const BAR_ID = "cr-bar";
const PANEL_ID = "cr-panel";
/* 页脚要写明「这次用的是哪个模型」。
   缓存里存的是接口的模型 id（ecmwf_ifs025 这种），这里翻成人能读的名字，
   别把下划线 id 直接甩到公告栏上。表里没有的 id 原样显示，不吞掉信息。 */
const MODEL_NAMES: Record<string, string> = {
  ecmwf_ifs025: "ECMWF IFS",
  ecmwf_ifs04: "ECMWF IFS",
  best_match: "自动择优",
  icon_seamless: "DWD ICON",
  gfs_seamless: "NOAA GFS",
  jma_seamless: "JMA GSM",
  gem_global: "加拿大 GEM",
};
function modelLabel(id?: string): string {
  const k = String(id || "").trim();
  if (!k) return "";
  /* 多模式融合时 model 是逗号列表，逐个翻成人能读的名字再拼接，
     页脚照实写「ECMWF IFS + NOAA GFS + DWD ICON」，不吞信息。 */
  if (k.indexOf(",") >= 0) {
    return k.split(",").map(s => MODEL_NAMES[s.trim()] || s.trim()).join(" + ");
  }
  return MODEL_NAMES[k] || k;
}
const STYLE_ID = "cr-style";

/* 竖版设计基准（原程序 1294 宽的等比压缩：900/1294 ≈ 0.696） */
const DESIGN_W = 900;
const PAD = 18;

const COL = {
  bg: "#eef2f7", card: "#ffffff", line: "#d9e2ec", line2: "#c4d1df",
  txt: "#15283d", txt2: "#3d556b", txt3: "#556a80",
  blue: "#2465d6", green: "#117a52", orange: "#a85000", red: "#c43636",
  yellow: "#946000", band: "#eef2f7", segbg: "#f3f6fa",
  stub: "#eef4fb", stubEdge: "#a9c1d8",
};

/**
 * 面板设计变量：整页只在 #cr-panel 上声明一次，各区块不再各写一套。
 * 改间距 / 圆角 / 阴影 / 底色只改这里，避免同一个语义出现两种数值。
 *   间距：--cr-gap 区块之间；--cr-pad 卡片内边距；--cr-tight 标题与正文
 *   圆角：卡片 0.875em（与面板同），内层 0.5em
 *   阴影：只给"浮在底色之上"的卡片用；内层元素只用底色区分，不叠阴影
 */
/**
 * 天气 App 风格设计变量（2026-12-26 视觉大迭代）
 * 所有颜色写死，不用 color-mix() / oklch() / CSS 嵌套 —— 宿主 Chromium 108 不支持。
 * 每档天空色都单独按 WCAG 核过对比度，见 docs/12 第五节。
 */
const VARS_CSS = [
  "#cr-panel{",
  /* 面板底：随天气切换的淡天空色，由 panelMarkup 在 #cr-panel 上写 style 覆盖 */
  "--cr-bg:#f4f8fd;--cr-card:#ffffff;--cr-line:#e3ebf5;--cr-line2:#cfdced;",
  "--cr-ink:#10253f;--cr-ink2:#37516e;--cr-ink3:#4f677f;",
  "--cr-blue:#2465d6;--cr-blue-soft:#eaf1fc;",
  "--cr-ok:#117a52;--cr-warn:#a85000;--cr-bad:#c43636;",
  "--cr-fill:#f1f6fc;--cr-fill2:#e8f0f9;",
  "--cr-gap:0.5em;--cr-pad:0.6875em 0.875em;--cr-tight:0.3125em;",
  "--cr-r:1.0625em;--cr-r2:0.625em;",
  "--cr-shadow:0 2px 4px rgba(16,37,63,.04),0 8px 24px rgba(16,37,63,.08);",
  /* Hero 大气渐变：按 weatherOf 的 family 在 panelMarkup 里写 style 覆盖 */
  "--cr-hero-a:#3b82d6;--cr-hero-b:#6cb2ee;--cr-hero-c:#a9d6f7;",
  "--cr-heroTxt:#ffffff;--cr-heroSub:rgba(255,255,255,.9);",
  "--cr-sky:#3b82d6;",
  "}",
].join("");

/* 天气 → 天空色板（签名「天空条」+ Hero 渐变，全写死，对比度已按 WCAG 算过） */
const SKY: Record<string, [string, string, string, string]> = {
  /* [天空条/Hero深, Hero中, Hero浅, 面板底] */
  "雷阵雨": ["#3b4b8f", "#6b74b8", "#a8aedb", "#f2f4fb"],
  "阵雨":   ["#2459a8", "#4686d4", "#8ec0f0", "#f2f7fd"],
  "雨":     ["#1d4e9c", "#3f80d1", "#87bdf0", "#f1f7fd"],
  "雪":     ["#4a7fa8", "#79accf", "#b8d9ec", "#f3f8fc"],
  "雾":     ["#5d7388", "#8aa0b4", "#c4d3df", "#f4f6f9"],
  "阴":     ["#4c6784", "#7d98b4", "#b9cde0", "#f3f6fa"],
  "多云":   ["#2f6fb8", "#5b9bd8", "#a5cfef", "#f4f8fd"],
  "晴":     ["#d4882a", "#e9a94e", "#f7d49b", "#fdf9f2"],
};
function skyOf(wx: { family?: string; code?: number | null } | null | undefined): [string, string, string, string] {
  const fam = (wx && wx.family) || "多云";
  return SKY[fam] || SKY["多云"];
}

/* 图表专用色：只按 core.rateLevel() 的现有分级映射，不新增档位。
   弱雨（毛毛雨/小雨）浅蓝 → 中雨标准蓝 → 大雨深蓝 → 暴雨紫。
   语义与「小时雨强」一致，柱体、时段色条、迷你图共用同一张表。
   每档三个值：[柱色, 同档浅底, 同档文字色]。都写死色值，不用 color-mix（宿主 Chromium 版本未知）。
   柱色是图形元素，白卡上必须 ≥3:1（WCAG 1.4.11）；文字色要在浅底上 ≥4.5:1，所以单独给一档深色，
   不能直接拿柱色当字色。 */
const RAIN_TONE: Record<string, [string, string, string]> = {
  "无明显降水": ["#a9bdd1", "#f2f5f9", "#5a6f85"],
  "毛毛雨": ["#4f97e0", "#eaf2fd", "#1b5fb8"],
  "小雨": ["#3b86e0", "#e5effc", "#1b5fb8"],
  "中雨": ["#1f5fd0", "#e3ebfb", "#1a4fae"],
  "大雨": ["#17408f", "#e3e9f6", "#173a7d"],
  "暴雨": ["#5b3fa8", "#eeeaf8", "#4f3396"],
};

/** 分级名 → 柱色；未知分级按「无明显降水」处理，不新造档位 */
function rainInk(level: string): string {
  return (RAIN_TONE[level] || RAIN_TONE["无明显降水"])[0];
}

/** 分级名 → 同档浅底 */
function rainSoft(level: string): string {
  return (RAIN_TONE[level] || RAIN_TONE["无明显降水"])[1];
}

/** 分级名 → 同档文字色（浅底上的正文用，与柱色区分） */
function rainText(level: string): string {
  return (RAIN_TONE[level] || RAIN_TONE["无明显降水"])[2];
}

/** 图例要列出的档位（与 core.rateLevel() 的产出同名，不另起名字） */
const LEGEND_LEVELS = ["无明显降水", "毛毛雨", "小雨", "中雨", "大雨", "暴雨"];

const BANNER_BG: Record<string, string> = {
  "#c43636": "#fbe9e9", "#a85000": "#fbefe2", "#2465d6": "#e8f0fc",
  "#946000": "#fbf3dc", "#117a52": "#e3f4ec",
};

/* 图标名与选图规则在 lib/svgs.ts；图标本身是公告页自带的 bootstrap-icons 字体 */
import { weatherIconOf, wxIconHtml } from "./svgs";

/** 横幅胶囊文字：与原程序 _banner_icon_label 一致（图标部分已改由 weatherIconOf 负责） */
function bannerIcon(accent: string): [string, string] {
  if (accent === COL.red) return ["☔", "要带伞"];
  if (accent === COL.orange) return ["☔", "记得带伞"];
  if (accent === COL.blue) return ["☂", "伞备用"];
  if (accent === COL.yellow) return ["☁", "留意"];
  if (accent === COL.green) return ["☀", "不用带伞"];
  return ["☂", "伞备用"];
}

function esc(s: unknown): string {
  return String(s === null || s === undefined ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function tintFor(accent: string): string {
  switch (accent) {
    case "#c43636": return "#fbe4e4";
    case "#a85000": return "#faeee1";
    case "#2465d6": return "#e6effb";
    case "#946000": return "#fbf1d8";
    case "#117a52": return "#e2f4ec";
    default: return "#eef3fb";
  }
}

/** 北京时间文本：12月03日 22:41（固定 UTC+8，与本机时区无关） */
function beijingText(): string {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const p = function (n: number) { return String(n).padStart(2, "0"); };
  return (d.getUTCMonth() + 1) + "月" + p(d.getUTCDate()) + "日 " + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes());
}

function dateLabel(key: string): string {
  if (!key) return "";
  const p = key.split("-").map(Number);
  const wk = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return p[1] + "月" + String(p[2]).padStart(2, "0") + "日 " + wk[dt.getUTCDay()];
}

/** 把 px 换成 em：面板整体随窗口宽度等比缩放（1em = 16px 设计基准） */
function pxToEm(css: string): string {
  return css.replace(/(-?\d+(?:\.\d+)?)px/g, function (m, num) {
    const v = parseFloat(num);
    if (v === 0) return "0";
    const em = Math.round((v / 16) * 10000) / 10000;
    return String(em).replace(/\.?0+$/, "") + "em";
  });
}

/* 动效：全 app 只用两条曲线 + 两个时长
 * --cr-ease       快起慢收 cubic-bezier(.2,.8,.25,1)：入场 / 卡片错峰
 * --cr-ease-press 按压专用 cubic-bezier(.3,.7,.4,1)：120ms，不拖手感
 * 入场 320ms（--cr-dur）；按压 120ms（--cr-dur-fast）；总时长 < 500ms。
 * 只用 opacity / transform → 走合成层，不触发重排与重绘。 */
const MOTION_CSS = [
  "#cr-panel{--cr-ease:cubic-bezier(.2,.8,.25,1);--cr-ease-press:cubic-bezier(.3,.7,.4,1);--cr-dur:380ms;--cr-dur-fast:120ms}",
  "@keyframes cr-in{from{opacity:0;transform:translateY(0.6em)}to{opacity:1;transform:none}}",
  "@keyframes cr-panel-in{from{opacity:0;transform:translate(-50%,-50%) translateY(0.7em) scale(.985)}to{opacity:1;transform:translate(-50%,-50%)}}",
  "@keyframes cr-fade{from{opacity:0}to{opacity:1}}",
  "@keyframes cr-glow{from{opacity:.6}to{opacity:1}}",
  "#cr-mask{animation:cr-fade 240ms linear both}",
  "#cr-panel{animation:cr-panel-in var(--cr-dur) var(--cr-ease) both}",
  "#cr-panel .crp-hero{animation:cr-glow 420ms ease both}",
  "#cr-panel .crp-alarm{animation:cr-in var(--cr-dur) var(--cr-ease) 40ms both}",
  "#cr-panel .crp-card{animation:cr-in var(--cr-dur) var(--cr-ease) 90ms both}",
  "#cr-panel .crp-strip{animation:cr-in var(--cr-dur) var(--cr-ease) 140ms both}",
  "#cr-panel .crp-week{animation:cr-in var(--cr-dur) var(--cr-ease) 180ms both}",
  "#cr-panel .crp-close,#cr-panel .crp-infobtn,#cr-panel .crp-strip .sb,#cr-panel .crp-x{transition:transform var(--cr-dur-fast) var(--cr-ease-press)}",
  "@media (prefers-reduced-motion:reduce){#cr-panel,#cr-panel *,#cr-mask{animation:none!important;transition:none!important}}",
].join("\n");

function panelCss(): string {
  /* 基准 18px → 20.25px（=18×1.125），整页等比放大一档。
     这条必须放在 pxToEm() 之后：pxToEm 把源里的 px 折成 em（按 16px 基准），
     这里再把面板根字号钉成固定 px，1em = 20.25px 才稳定，不随窗口变化。
     内部一律 em，改这一处即整页缩放；#cr-info 仍固定 16px。 */
  return pxToEm(panelCssRaw()) + "\n" + VARS_CSS +
    "\n#cr-panel{font-size:20.25px}\n#cr-info{font-size:16px}\n" + MOTION_CSS;
}

/* ------------------------------------------------------------------ 浮动按钮（原摘要条）
 *
 * 从底部整条改成「右上角浮动按钮」，浮在公告页「公告栏」大字右边。
 * 内容只保留两样：天气图标 + 结论级别词，时段用一行小字。固定浅蓝基色，不再跟雨情变色。
 * 实测空间：页头 768×114，「公告栏」标题右边缘 x=492，右侧可用 276×114。
 * 默认按钮 240×68（配置 barWidth/barHeight），右 14 / 上 30 —— 不与页头图标、标题重叠。
 * 不位移 body、不改 padding，靠 z-index 浮在公告内容之上。
 */
function barCss(cfg: PluginConfig): string {
  /* 这两个值直接拼进 CSS 字符串，所以必须先收成数字：
     配置若被写成带分号/花括号的字符串，会在公告页里多出裸的 body{} / *{} 规则。 */
  const num = function (v: unknown, fallback: number): number {
    const n = Number(v);
    return (Number.isFinite(n) && n > 0) ? Math.round(n) : fallback;
  };
  const w = num(cfg.barWidth, 240);
  const h = num(cfg.barHeight, 68);
  const p = "#" + BAR_ID;
  return [
    /* 原来 top:21px 离「公告栏」大字只有 7~10px，往下挪到 30px */
    p + "{position:fixed;right:14px;top:30px;width:" + w + "px;height:" + h + "px;z-index:9000;",
    "display:flex;align-items:center;gap:10px;padding:0 14px 0 20px;box-sizing:border-box;",
    "background:#ffffff;border-radius:14px;cursor:pointer;",
    "box-shadow:0 8px 24px rgba(20,50,90,.18),0 1px 3px rgba(20,50,90,.10);",
    "font-family:'PingFang SC','Microsoft YaHei','Noto Sans SC','Source Han Sans SC',sans-serif;",
    "user-select:none;-webkit-user-select:none;transition:transform .14s ease,box-shadow .18s ease}",
    p + ":hover{transform:translateY(-2px);box-shadow:0 10px 26px rgba(20,50,90,.26),0 1px 2px rgba(20,50,90,.10)}",
    p + ":active{transform:translateY(0);box-shadow:0 3px 10px rgba(20,50,90,.22)}",
    /* 左侧 4px 竖色条（方案 C 的结构感来源） */
    p + " .cr-strip{position:absolute;left:0;top:0;bottom:0;width:4px;border-radius:14px 0 0 14px;",
    "background:linear-gradient(180deg,#1d4e9c,#6cb2ee)}",
    p + " .cr-ico{flex:0 0 auto;width:30px;height:30px;display:flex;align-items:center;",
    "justify-content:center;line-height:1;background:transparent}",
    /* 两行拉开层次：结论 22px 深色 / 时段 12px 浅色 / 间距 3px */
    p + " .cr-ico .bi{font-size:26px;line-height:1}",
    /* 字体字形盒比 line-height:1 的行盒高约 7px，会让图标元素「内容画到盒外」；
       把 ::before 的行高交回字体默认，字形就落在自己的盒子里，渲染逐像素不变。 */
    p + " .cr-ico .bi::before{line-height:normal}",
    p + " .cr-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:3px}",
    p + " .cr-title{font-size:22px;font-weight:700;color:#0f2f52;letter-spacing:.3px;line-height:1.1;",
    "white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    p + " .cr-time-row{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}",
    p + " .cr-time{font-size:12px;color:#4a6076;line-height:1.15;min-width:0;font-variant-numeric:tabular-nums;",
    "white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    /* 「展开」做成实心小胶囊：明确是按钮，不再是一行浅灰小字 */
    p + " .cr-more{flex:0 0 auto;display:inline-flex;align-items:center;gap:3px;",
    "font-size:12px;font-weight:700;color:#fff;line-height:1;white-space:nowrap;",
    "background:#1d4e9c;border-radius:999px;padding:4px 9px}",
    p + " .cr-more i{font-style:normal;font-size:13px;line-height:1;margin-top:-1px}",
    /* 下沿小尖角：外深内浅两层三角，暗示「下面还有东西」。最低到 y≈96，仍在公告页页头(0~114)内，不压正文 */
    p + "::after{content:'';position:absolute;left:50%;bottom:-7px;margin-left:-8px;",
    "border-left:8px solid transparent;border-right:8px solid transparent;border-top:7px solid rgba(20,50,90,.16)}",
    p + "::before{content:'';position:absolute;left:50%;bottom:-5px;margin-left:-6px;",
    "border-left:6px solid transparent;border-right:6px solid transparent;border-top:5px solid #ffffff}",
    /* 窄屏：不隐藏任何元素，只整体收小一档 */
    "@media (max-width:520px){" + p + "{width:" + Math.round(w * 0.88) + "px;height:" + Math.round(h * 0.9) +
      "px;right:10px;top:16px;gap:8px;padding:0 11px}" + p + " .cr-ico{width:36px;height:36px}" +
      p + " .cr-ico .bi{font-size:21px}" +
      p + " .cr-title{font-size:19px}" + p + " .cr-time{font-size:11.5px}" +
      p + " .cr-more{font-size:11px;padding:3px 7px}}",
  ].join("");
}

/* ------------------------------------------------------------------ 另一日摘要条 */
function stripMarkup(day: Day, cfg: PluginConfig, nowH: number, viewDay: number): string {
  if (!day) return "";
  const head = W.dayBrief(day, cfg, nowH);
  const label = day.label === "今日" ? "今天" : "明天";
  /* 第二行「预计 X 毫米 · HH:HH · 概率 Y%」三项全部与卡片内重复，
     整行删掉，结论一句话独占一行。 */
  /* 按钮要能看出「点了会看到什么」；id 不能改，main.ts 靠它绑定。
     模板里的换行与缩进不会撑出空白：.crp-strip 是 flex 容器，纯空白文本节点不生成 flex 项。 */
  return `<div class="crp-strip">
    <div class="sl"><b>${label}</b><span>${esc(dateLabel(day.date_key))}</span></div>
    <div class="sm">${miniChart(day, nowH)}</div>
    <div class="st"><b>${esc(head.head)}</b></div>
    <button class="sb" id="crp-swap" data-day="${1 - viewDay}">${viewDay === 0 ? "看明天" : "看今天"}</button>
  </div>`;
}

/* ------------------------------------------------------------------ 面板 */
function panelCssRaw(): string {
  const p = "#" + PANEL_ID;
  return [
    "#cr-mask{position:fixed;inset:0;z-index:9400;background:rgba(14,26,42,.42)}",
    p + "{position:fixed;left:50%;top:50%;z-index:9500;",
    "width:var(--cr-w,85vw);height:var(--cr-h,85vh);",
    "transform:translate(-50%,-50%);transform-origin:center center;",
    /* 根字号只在 panelCss() 末尾那条 `#cr-panel{font-size:20.25px}` 里写一次。
       这里不再写死一条 18px——那会被 pxToEm() 折成 1.125em，再被末尾那条覆盖，
       两条互相矛盾的声明摆在一起，下一个人必然读错。 */
    "background:" + COL.bg + ";display:flex;flex-direction:column;overflow:hidden;",
    "border-radius:0.875em;box-shadow:0 1.5em 4.375em rgba(12,22,38,.34);",
    "font-family:'PingFang SC','Microsoft YaHei','Noto Sans SC','Source Han Sans SC',sans-serif;",
    "color:" + COL.txt + ";box-sizing:border-box;line-height:1.4}",
    p + " *{box-sizing:border-box;margin:0;padding:0;line-height:inherit;letter-spacing:normal;",
    "text-transform:none;float:none;max-width:none}",

    /* 顶栏：标题与右侧状态、按钮同一条中线（原来 align-items:flex-start + margin-top:11px
       让标题往下贴，上下留白 24:6，视觉上像没对齐） */
    p + " .crp-head{flex:0 0 auto;display:flex;align-items:center;gap:0.5em;",
    "padding:0.375em " + PAD + "px;border-bottom:0.0625em solid var(--cr-line)}",
    /* 校徽与书法校名图已删除，不再用任何图片代表学校，
       也不再显示校名文字，避免造成「学校官方发布」的印象。 */
    p + " .crp-titlebox{flex:0 1 auto;min-width:0;display:flex;flex-direction:column;justify-content:center}",
    /* 页标题是静态标签，必须小于天气结论（L1 28px）：原来写 2rem（≈32px）既压过结论，
       又相对页面根字号、不随面板缩放。降到 L3 21px 并弱化成次要色。 */
    p + " .crp-title{font-size:1.037em;font-weight:700;line-height:1.2;color:var(--cr-ink3);",
    "white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    p + " .crp-sub{font-size:0.8395em;color:var(--cr-ink3);line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    p + " .crp-hspace{flex:1 1 auto}",
    p + " .crp-state{flex:0 0 auto;min-width:0;display:flex;align-items:center;justify-content:flex-end;",
    "gap:0.3125em;white-space:nowrap;overflow:hidden;font-size:0.8395em;color:var(--cr-ink3)}",
    p + " .crp-state span{font-weight:700;letter-spacing:0.02em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}",
    p + " .crp-state i{flex:0 0 auto;width:0.5em;height:0.5em;border-radius:50%;display:block}",
    p + " .crp-clock{font-variant-numeric:tabular-nums}",
    p + " .crp-dot{color:var(--cr-line2)}",
    /* 2.55em ≈ 40pt：触摸目标的下限，别再调小 */
    p + " .crp-x{flex:0 0 auto;width:2.4em;height:2.4em;min-width:2.4em;border-radius:50%;",
    "border:0.0625em solid var(--cr-line);background:#fff;color:var(--cr-ink2);font-family:inherit;",
    "font-size:1.037em;cursor:pointer;display:flex;align-items:center;justify-content:center}",
    p + " .crp-x:active{transform:scale(.98)}",

    /* 正文 */
    p + " .crp-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;",
    "padding:0.5em " + PAD + "px 0.375em;display:flex;flex-direction:column;gap:var(--cr-gap)}",

    /* ═══ Hero：天气 App 风格的签名区域 ═══
       大气渐变天空 + 超大白字结论 + 决策胶囊 + 底部细光晕。
       位置、配色随天气变化，但结论词永远在最醒目的同一层级。 */
    p + " .crp-skybar{height:0.25em;background:var(--cr-sky);flex:0 0 auto}",
    p + " .crp-hero{position:relative;flex:0 0 auto;margin:0.375em " + PAD + "px 0;",
    "border-radius:var(--cr-r);overflow:hidden;padding:0.5em 0.75em;",
    "background:var(--cr-hero-a);",
    "box-shadow:0 6px 20px rgba(20,60,120,.20);color:var(--cr-heroTxt)}",
    p + " .crp-hero .hrow{display:flex;align-items:center;gap:0.625em;position:relative;z-index:1}",
    p + " .crp-hero .crp-bi{flex:0 0 auto;align-self:center;display:flex;align-items:center;justify-content:center;line-height:1}",
    p + " .crp-hero .crp-bi .bi{font-size:1.75em;line-height:1;color:#fff!important;filter:brightness(0) invert(1)}",
    p + " .crp-hero .crp-bi .bi::before{line-height:normal}",
    p + " .crp-hero .btxt{min-width:0;flex:1 1 auto}",
    p + " .crp-hero .bt{font-size:1.2346em;font-weight:800;line-height:1.18;color:#fff;",
    "text-shadow:0 1px 2px rgba(0,30,70,.16)}",
    p + " .crp-hero .crp-thunder{white-space:nowrap}",
    p + " .crp-hero .bs{font-size:0.8395em;color:var(--cr-heroSub);margin-top:0.1875em;line-height:1.4;font-weight:500}",
    /* 决策胶囊：白色磨砂大徽章，签名元素之一 */
    p + " .crp-hero .bpill{flex:0 0 auto;align-self:center;background:rgba(255,255,255,.95);",
    "color:var(--cr-hero-a);border-radius:62.4375em;padding:0.375em 0.875em;",
    "font-size:0.8395em;font-weight:800;white-space:nowrap;",
    "box-shadow:0 2px 8px rgba(0,30,70,.14)}",
    /* 十颗雨点概率条：与宣传片视觉语言联动 */
    p + " .crp-hero .drops{display:flex;align-items:center;gap:0.1875em;margin-top:0.25em;position:relative;z-index:1}",
    p + " .crp-hero .drops i{width:0.5em;height:0.5em;border-radius:50%;",
    "background:rgba(255,255,255,.28);display:block}",
    p + " .crp-hero .drops i.on{background:#fff;box-shadow:0 0 0.3125em rgba(255,255,255,.45)}",
    p + " .crp-hero .drops span{font-size:0.7407em;color:var(--cr-heroSub);margin-left:0.375em;font-weight:600}",

    /* 卡片（竖版单列） */
    p + " .crp-card{background:var(--cr-card);border-radius:var(--cr-r);padding:var(--cr-pad);",
    "flex:1 0 auto;min-height:0;display:flex;flex-direction:column;box-shadow:var(--cr-shadow)}",
    p + " .crp-ch{display:flex;align-items:center;flex-wrap:nowrap;gap:0.5625em}",
    p + " .crp-day{font-size:1.2346em;font-weight:700;line-height:1.15}",
    p + " .crp-date{font-size:0.8395em;color:var(--cr-ink3);white-space:nowrap}",
    /* 描边颜色由行内 style 按雨量档给（RAIN_TONE 的 rainInk/rainSoft），底色太浅时胶囊边界靠它立住 */
    p + " .crp-chip{margin-left:auto;border:0.0625em solid;border-radius:62.4375em;padding:0.25em 0.75em;",
    "font-size:1.037em;font-weight:700;white-space:nowrap}",

    /* 已删除：概览条（雨的大小 / 气温 / 日出日落）已整块并入卡片折叠 .crp-more */

    /* 三列数字块已删除（与雨量胶囊重复），不要再加回来 */
    p + " .crp-chart-empty{min-height:0!important;flex:0 0 auto!important}",
    p + " .crp-card.nogrow{flex:0 0 auto}",
    p + " .crp-empty{display:flex;align-items:center;justify-content:center;min-height:2.75em;margin-top:0.5em;",
    "border-radius:var(--cr-r2);background:var(--cr-fill);color:var(--cr-ink2);font-size:0.8395em}",

    /* 图表区：标题行（标题 + 单位 + 颜色说明）→ 现在行 → 绘图区 → 时间轴
       绘图区上沿之外要留出峰值标签的位置（peak 会挂在 top:-1.4375em），
       所以 margin-top 取 1.75em，而不是只够刻度文字的 0.625em */
    p + " .crp-chart{flex:1 1 auto;min-height:4.75em;margin-top:var(--cr-tight);display:flex;flex-direction:column}",
    p + " .crp-chead{margin-top:0;flex:0 0 auto;display:flex;align-items:baseline;flex-wrap:wrap;gap:0.125em 0.625em}",
    p + " .crp-chead .ct{font-size:0.8395em;font-weight:700;color:var(--cr-ink);line-height:1.3}",
    p + " .crp-chead .cu{font-size:0.7407em;color:var(--cr-ink3);line-height:1.3}",
    p + " .crp-legend{margin-left:auto;display:flex;align-items:center;gap:0.5em;font-size:0.7407em;color:var(--cr-ink3)}",
    p + " .crp-legend span{display:inline-flex;align-items:center;gap:0.25em;white-space:nowrap}",
    p + " .crp-legend i{width:0.5em;height:0.5em;border-radius:0.125em;display:block}",
    /* 「现在」独占一行：原来胶囊用 top:-16px 压在校时段标签行上，还侵入绘图区 11px、切断 100% 网格线 */
    p + " .crp-nowrow{height:1.375em;position:relative;margin-left:2.75em;flex:0 0 auto}",
    p + " .crp-nowpill{position:absolute;top:0;transform:translateX(-50%);background:var(--cr-blue);",
    "color:#fff;font-size:0.7407em;font-weight:700;line-height:1.5;padding:0 0.4375em;border-radius:0.375em;white-space:nowrap}",
    p + " .crp-nowpill.l{transform:none}",
    p + " .crp-nowpill.r{transform:translateX(-100%)}",
    /* 在校时段底带：标签放进带内左对齐，不再居中（居中会和「现在」胶囊抢位置） */
    /* margin-top 1.75em：顶端的 100% 刻度文字以顶线为轴上下居中（占 0.5em），
       峰值标签挂在绘图区上沿之外（占 1.25em），两样都要留位置，
       否则刻度会压到图表标题上、峰值标签会压到标题行上 */
    p + " .crp-plot{position:relative;flex:1 1 auto;margin:1.25em 0 0 2.75em;min-height:3.25em}",
    p + " .crp-band{position:absolute;top:0;bottom:0;background:var(--cr-fill)}",
    p + " .crp-bandlbl{position:absolute;top:0.1875em;font-size:0.7407em;line-height:1.3;color:var(--cr-ink3);white-space:nowrap}",
    p + " .crp-ylab{position:absolute;left:-44px;width:2.5em;text-align:right;transform:translateY(50%);",
    "font-size:0.7407em;color:var(--cr-ink3);white-space:nowrap}",
    p + " .crp-grid{position:absolute;left:0;right:0;border-top:0.0625em dashed var(--cr-line)}",
    p + " .crp-vline{position:absolute;top:0;bottom:0;border-left:0.0625em dashed var(--cr-line)}",
    p + " .crp-base{position:absolute;left:0;right:0;bottom:0;border-top:0.0625em solid var(--cr-line2)}",
    p + " .crp-cols{position:absolute;left:0;right:0;top:0;bottom:0;display:flex;align-items:flex-end}",
    p + " .crp-col{flex:1 1 0;height:100%;display:flex;align-items:flex-end;justify-content:center}",
    p + " .crp-bar{display:block;width:68%;border-radius:0.1875em 0.1875em 0 0}",
    /* 空心柱（可能飘点雨但测不出量）要有明确轮廓：原来与「无雨细底」只差 2.5px、颜色近乎白 */
    p + " .crp-bar.stub{height:0.375em;border-radius:0.125em;background:#fff;border:0.0625em solid #7ea6cc}",
    p + " .crp-bar.none{height:0.0625em;border-radius:0;background:var(--cr-line2)}",
    /* 峰值标签：白底深字，压在柱顶上方；z-index 高于时间线，时间线不再切断它 */
    p + " .crp-peak{position:absolute;z-index:3;transform:translateX(-50%);font-size:0.7407em;font-weight:700;",
    "white-space:nowrap;background:#fff;color:var(--cr-ink);padding:0.0625em 0.375em;border-radius:0.25em;",
    "line-height:1.3;border:0.0625em solid var(--cr-line2)}",
    p + " .crp-peak.l{transform:none}",
    p + " .crp-peak.r{transform:translateX(-100%)}",
    /* 「现在」竖线：放在 .crp-cols 之前、不设 z-index，DOM 顺序保证它画在柱子下面，
       不遮挡数据；峰值标签 z-index:3 压在最上层，不会被竖线切断。
       竖线在半透明压在时段底带上时仍要看得清，所以用实色 + 上下留 0.25em 不顶到刻度线。 */
    p + " .crp-nowline{position:absolute;top:0;bottom:0;width:0.125em;background:var(--cr-blue)}",
    /* 时间轴行高按面板根字号算（1.25em = 25.3px），字号写在子元素 i 上：
       字号写在容器上时 em 会相对容器自身字号，1.25em 只有 18.75px，装不下 15px 字的行盒 */
    p + " .crp-xlab{flex:0 0 auto;height:1.25em;position:relative;margin-left:2.75em}",
    p + " .crp-xlab i{position:absolute;top:0.125em;font-size:0.7407em;font-style:normal;transform:translateX(-50%);color:var(--cr-ink3)}",
    p + " .crp-xlab i.first{transform:none}",
    p + " .crp-xlab i.last{transform:translateX(-100%)}",

    p + " .crp-sechead{margin-top:0.375em;font-size:0.8395em;font-weight:700;color:var(--cr-ink)}",
    p + " .crp-alarmnote{flex:0 0 auto;margin-top:0;padding:0.375em 0.625em;border-radius:var(--cr-r2);",
    "background:#fdf3e6;border-left:0.1875em solid var(--cr-warn);font-size:0.8395em;color:var(--cr-warn);line-height:1.45}",
    /* 时段行：色条按 core.rateLevel() 的档位取色，与柱体同一张表（原来走 rainTone，
       与柱体阈值不同，同一场雨在图上和在时段行里颜色对不上） */
    p + " .crp-seg{position:relative;margin-top:0.25em;background:var(--cr-fill);border-radius:var(--cr-r2);",
    "padding:0.4375em 0.6875em 0.4375em 0.875em}",
    p + " .crp-seg .acc{position:absolute;left:0;top:0;bottom:0;width:0.1875em;border-radius:var(--cr-r2) 0 0 var(--cr-r2)}",
    p + " .crp-seg .r1{display:flex;align-items:baseline;gap:0.5em}",
    p + " .crp-seg .t1{font-size:0.8395em;font-weight:700;white-space:nowrap}",
    p + " .crp-seg .past{font-size:0.8395em;font-weight:700;color:var(--cr-ink3)}",
    p + " .crp-seg .thunder{font-size:0.8395em;font-weight:700;color:var(--cr-bad)}",
    p + " .crp-seg .dur{font-size:0.8395em;color:var(--cr-ink2)}",
    /* 概率是第二层信息：弱化成次要色，只有数值加粗；雨量才是这一行的主角 */
    p + " .crp-seg .p1{margin-left:auto;font-size:0.8395em;color:var(--cr-ink2);white-space:nowrap}",
    p + " .crp-seg .p1 b{font-weight:700;color:var(--cr-ink)}",
    p + " .crp-seg .r2{display:flex;align-items:baseline;gap:0.5em;margin-top:0.0625em}",
    p + " .crp-seg .t2{font-size:0.8395em;color:var(--cr-ink2)}",
    p + " .crp-seg .p2{margin-left:auto;font-size:0.8395em;font-weight:700;white-space:nowrap}",
    p + " .crp-none{margin-top:0.375em;background:var(--cr-fill);border-radius:var(--cr-r2);padding:0.5em 0.6875em;font-size:0.8395em;color:var(--cr-ink2)}",

    /* 另一日摘要条（方案A：单日聚焦 + 次日摘要） */
    p + " .crp-strip{display:flex;align-items:center;gap:0.75em;background:var(--cr-card);",
    "border-radius:var(--cr-r);padding:0.25em 0.75em;flex:0 0 auto;box-shadow:var(--cr-shadow)}",
    p + " .crp-strip .sl{flex:0 0 auto;min-width:3.25em}",
    p + " .crp-strip .sl b{display:block;font-size:0.8395em;font-weight:700;color:var(--cr-ink)}",
    p + " .crp-strip .sl span{display:block;font-size:0.7407em;color:var(--cr-ink3);margin-top:0.0625em;white-space:nowrap}",
    /* 迷你柱放大到能看出形状：原来 3.5em×1.75em 几乎读不出是哪几个小时 */
    p + " .crp-strip .sm{flex:0 0 auto;width:4.5em;height:2em;position:relative;display:flex;align-items:flex-end;gap:0.0625em}",
    p + " .crp-strip .sm i.bar{flex:1 1 0;border-radius:0.09em;display:block}",
    p + " .crp-strip .sm i.now{position:absolute;top:0;bottom:0;width:0.0625em;background:var(--cr-blue);opacity:.45}",
    p + " .crp-strip .st{flex:1 1 auto;min-width:0}",
    /* 结论两句以内、允许自然折行：原来 287px 装 17px×20 字必折行并出现「小雨」孤字，
       放宽到两行高度并压紧行高，宁可两行整齐也不要一行 + 孤字 */
    p + " .crp-strip .st b{display:block;font-size:0.8395em;font-weight:700;color:var(--cr-ink);line-height:1.3;",
    "text-wrap:balance}",
    p + " .crp-strip .sb{flex:0 0 auto;border:0.0625em solid var(--cr-blue);color:var(--cr-blue);background:#fff;",
    "border-radius:62.4375em;min-height:3.451em;padding:0.375em 1em;font-family:inherit;font-size:0.8395em;font-weight:700;cursor:pointer;white-space:nowrap}",
    p + " .crp-strip .sb:active{transform:scale(.98)}",

    /* ═══ 今日天气指标带（2×2 网格，21px 大字号，3 米可读）═══ */
    p + " .crp-vitals{display:grid;grid-template-columns:1fr 1fr;gap:0.375em;margin-top:0.375em;flex:0 0 auto}",
    p + " .crp-vital{display:flex;align-items:center;gap:0.5em;background:var(--cr-fill);",
    "border-radius:var(--cr-r2);padding:0.375em 0.625em;min-width:0}",
    p + " .crp-vital .vi{flex:0 0 auto;width:0.25em;align-self:stretch;border-radius:0.25em;background:var(--cr-sky)}",
        p + " .crp-vital .vk{font-size:0.7407em;color:var(--cr-ink3);line-height:1.2}",
    p + " .crp-vital .vv{font-size:1.037em;font-weight:700;color:var(--cr-ink);line-height:1.25;white-space:nowrap}",

    /* ═══ 7 天展望横条 ═══ */
    p + " .crp-week{background:var(--cr-card);border-radius:var(--cr-r);padding:0.4375em 0.6875em;",
    "flex:0 0 auto;box-shadow:var(--cr-shadow);border:0.0625em solid rgba(255,255,255,.85)}",
    p + " .crp-weekhead{display:flex;align-items:center;gap:0.375em;margin-bottom:0.3125em}",
    p + " .crp-weekhead b{font-size:0.8395em;font-weight:700;color:var(--cr-ink)}",
    p + " .crp-weekhead span{font-size:0.7407em;color:var(--cr-ink3)}",
    p + " .crp-weekdays{display:grid;grid-template-columns:repeat(7,1fr);gap:0.25em}",
    p + " .crp-wd{display:flex;flex-direction:column;align-items:center;gap:0.125em;",
    "padding:0.3125em 0.125em;border-radius:var(--cr-r2);min-width:0}",
    p + " .crp-wd.today{background:var(--cr-blue-soft)}",
    p + " .crp-wd .d{font-size:0.7407em;font-weight:700;color:var(--cr-ink2);white-space:nowrap}",
    p + " .crp-wd .ic .bi{font-size:1.037em;line-height:1}",
    p + " .crp-wd .ic .bi::before{line-height:normal}",
    p + " .crp-wd .t{font-size:0.7407em;color:var(--cr-ink);font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}",
    p + " .crp-wd .r{font-size:0.7407em;color:var(--cr-blue);white-space:nowrap;font-weight:600}",

    /* 气象预警区 */
    /* 正文容器 .crp-body 已用 flex gap 排间距，这里再给 margin-top 会算两遍 */
    p + " .crp-alarm{position:relative;border-radius:var(--cr-r2);padding:0.375em 0.6875em 0.375em 0.875em;margin-top:0;",
    "background:#fff;box-shadow:var(--cr-shadow)}",
    p + " .crp-alarm .acc{position:absolute;left:0;top:0;bottom:0;width:0.25em;border-radius:var(--cr-r) 0 0 var(--cr-r)}",
    p + " .crp-alarm .ah{display:flex;align-items:center;flex-wrap:wrap;gap:0.25em 0.5em}",
    p + " .crp-alarm .lv{border-radius:62.4375em;padding:0.125em 0.5625em;font-size:0.8395em;font-weight:700;white-space:nowrap}",
    /* 预警名称提到 L3：原来与正文同为 17px，风险提示的标题读起来像附注 */
    p + " .crp-alarm .sig{font-size:0.8395em;font-weight:700;color:var(--cr-ink);line-height:1.3}",
    p + " .crp-alarm .more{font-size:0.7407em;font-weight:700;color:var(--cr-blue);background:var(--cr-blue-soft);border-radius:62.4375em;padding:0.0625em 0.4375em;white-space:nowrap}",
    p + " .crp-alarm .ab2{font-size:0.7407em;color:var(--cr-ink2);margin-top:0.125em}",
    p + " .crp-alarm .crp-alarmbody summary{font-size:0.7407em;color:var(--cr-blue);cursor:pointer}",
    p + " .crp-alarm .crp-alarmbody .ab{font-size:0.7407em;color:var(--cr-ink2);line-height:1.5;margin-top:0.1875em}",
    p + " .crp-alarm .tm{margin-left:auto;font-size:0.8395em;color:var(--cr-ink3);white-space:nowrap}",
    p + " .crp-alarm .ab{font-size:0.8395em;color:var(--cr-ink2);line-height:1.55;margin-top:0.375em}",
    p + " .crp-alarm .src{font-size:0.7407em;color:var(--cr-ink3);margin-top:0.1875em}",

    /* 页脚 */
    p + " .crp-foot{position:relative;flex:0 0 auto;border-top:0.0625em solid var(--cr-line);",
    "padding:0.3125em " + PAD + "px 0.375em;background:var(--cr-bg)}",
    /* 页脚不再放图例折叠条；柱高 / 空心柱说明已移到「关于此插件」第五节 */
    /* 免责声明与署名是红线，nowrap 保证不截断；实测 607px 里放得下 */
    p + " .crp-credit{display:flex;align-items:center;flex-wrap:wrap;row-gap:0.0625em;font-size:0.7407em;color:var(--cr-ink3);margin-top:0;line-height:1.3}",
    p + " .crp-credit>span," + p + " .crp-credit>b{white-space:nowrap}",
    p + " .crp-credit b{font-weight:700;color:var(--cr-ink2)}",
    p + " .crp-credit .sep{margin:0 0.4375em;color:var(--cr-line2)}",
    p + " .crp-credit .author{color:var(--cr-ink3)}",
    /* 页脚行动行：左边倒计时，右边「关于此插件」+「关闭」（关闭是唯一主动作） */
    p + " .crp-actions{display:flex;flex-wrap:wrap;align-items:center;gap:0.375em;margin-top:0.125em}",
    p + " .crp-auto{margin-right:auto;font-size:0.8395em;color:" + COL.txt3 + ";",
    "white-space:nowrap;font-variant-numeric:tabular-nums}",
    p + " .crp-infobtn{border:0.0625em solid " + COL.line2 + ";border-radius:62.4375em;background:#fff;",
    /* 蓝色只标记唯一主动作（关闭）。这里改中性灰 COL.txt2，对比度 5.37 → 7.75:1 */
    "color:" + COL.txt2 + ";font-family:inherit;font-size:0.8395em;font-weight:700;line-height:1.2;",
    "min-height:3.451em;padding:0.375em 1em;cursor:pointer;white-space:nowrap;box-shadow:none}",
    p + " .crp-infobtn:active{transform:scale(.98)}",
    p + " .crp-close{flex:0 0 auto;border:0;border-radius:62.4375em;",
    "background:" + COL.blue + ";color:#fff;font-family:inherit;font-size:0.8395em;font-weight:700;",
    "letter-spacing:0.05em;min-height:3.451em;padding:0.375em 1.5em;cursor:pointer;white-space:nowrap;",
    "box-shadow:0 2px 8px rgba(36,101,214,.34)}",
    p + " .crp-close:active{transform:scale(.98);box-shadow:0 1px 4px rgba(36,101,214,.3)}",

    /* ---- 折叠块
       一律用原生 <details>/<summary>：面板是 setInnerHTML 整页重绘，自己存展开状态会被冲掉；
       原生 details 不占 JS 订阅、不用报 64 条上限，重绘 / 切日 / 10 分钟自动关闭都不丢结构。 */
    /* 卡片级「更多细节」：雨的大小 / 气温 / 体感最高 / 日出日落 */
    p + " .crp-more{margin-top:0.3125em;flex:0 0 auto}",
    p + " .crp-more summary{cursor:pointer;color:" + COL.txt2 + ";font-size:0.8395em;font-weight:700;",
    "min-height:2em;display:flex;align-items:center;list-style:none}",
    p + " .crp-more summary::-webkit-details-marker{display:none}",
    p + " .crp-more summary::before{content:'\\25B8';margin-right:0.375em;font-weight:700}",
    p + " .crp-more[open] summary::before{content:'\\25BE'}",
    p + " .crp-extra{margin-top:0.125em;background:rgba(255,255,255,.72);border-radius:var(--cr-r2);padding:0 0.5em}",
    p + " .crp-extra>summary{font-size:0.8395em;font-weight:700;color:var(--cr-ink2);min-height:2em;display:flex;align-items:center;list-style:none}",
    p + " .crp-extra>summary::-webkit-details-marker{display:none}",
    p + " .crp-extra>summary::before{content:'\\25B8';margin-right:0.375em;color:var(--cr-blue)}",
    p + " .crp-extra[open]>summary::before{content:'\\25BE'}",
    p + " .crp-extra .crp-weekdays{margin:0.25em 0 0.5em}",
    p + " .crp-week>summary{font-size:0.8395em;font-weight:700;color:var(--cr-ink);min-height:1.75em;display:flex;align-items:center;list-style:none}",
    p + " .crp-week>summary::-webkit-details-marker{display:none}",
    p + " .crp-week>summary::before{content:'\\25B8';margin-right:0.25em;color:var(--cr-blue)}",
    p + " .crp-week[open]>summary::before{content:'\\25BE'}",
    p + " .crp-weekdays{margin-top:0.125em}",
    p + " .crp-morex{margin-top:0.3125em}",
    p + " .crp-morex .crp-vitals{margin-top:0.125em}",
    p + " .crp-morebody{display:flex;flex-wrap:wrap;gap:0.125em 1.25em;padding:0.125em 0 0.25em;font-size:0.7407em;line-height:1.5}",
    p + " .crp-morebody .g{display:flex;gap:0.375em;min-width:0}",
    /* 对比度 3.33:1 → 5.59:1：原 #7c8fa3 在白卡上不合格，改用 COL.txt3 */
    p + " .crp-morebody .k{color:" + COL.txt3 + "}",
    p + " .crp-morebody .v{color:" + COL.txt + ";font-weight:700}",

    /* 数据说明 */
    /* font-family 与面板一致：#cr-info 不在 #cr-panel 里，不写就会继承公告页正文字体，
       同一个插件里弹出两层字体不一样 */
    "#cr-info{position:fixed;inset:0;z-index:9600;background:rgba(14,26,42,.5);line-height:1.4;",
    "font-family:'PingFang SC','Microsoft YaHei','Noto Sans SC','Source Han Sans SC',sans-serif;",
    "display:flex;align-items:center;justify-content:center;padding:1.25em}",
    "#cr-info *{box-sizing:border-box;margin:0;padding:0;line-height:inherit;letter-spacing:normal;float:none;max-width:none}",
    "#cr-info .box{background:#fff;border-radius:0.875em;width:92vw;max-width:70em;max-height:90vh;",
    "display:flex;flex-direction:column;overflow:hidden;box-shadow:0 1.25em 3.75em rgba(10,20,35,.3)}",
    "#cr-info .h{display:flex;align-items:center;padding:0.9375em 1.25em;border-bottom:0.0625em solid #e6ecf3}",
    "#cr-info .h b{font-size:1.125em;color:" + COL.txt + "}",
    "#cr-info .x{margin-left:auto;width:2.75em;height:2.75em;border-radius:0.6875em;background:#f1f5fa;",
    "display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:1em;color:#4a6076}",
    "#cr-info .b{padding:1em 1.375em 1.375em;overflow-y:auto;font-size:0.9375em;line-height:1.9;color:#31465c;",
    "scroll-padding-bottom:1em}",
    /* 署名区原来贴死底边、正文滚到底会贴脸。加大上下内边距。 */
    "#cr-info h4{margin:1em 0 0.375em;font-size:1.125em;font-weight:700;color:" + COL.txt + "}",
    "#cr-info h4:first-child{margin-top:0}",
    "#cr-info p{margin:0 0 0.375em}",
    /* 「五、数据来源与图表说明」里的逐条行（原页脚折叠区搬过来的） */
    "#cr-info .g{display:flex;min-width:0;margin:0.125em 0}",
    "#cr-info .g>span{color:#556a80;min-width:0;word-break:break-word;font-size:0.9375em}",
    p + " .crp-errbox{margin:auto 0;padding:1.25em 1em;text-align:center}",
    /* 取数失败面板也只用这五级：.et 走 L2、.ed 和重试按钮走 L4 */
    p + " .crp-errbox .et{font-size:1.2346em;font-weight:700;color:" + COL.orange + "}",
    p + " .crp-errbox .ed{margin-top:0.5em;font-size:0.8395em;color:var(--cr-ink2);line-height:1.6}",
    p + " .crp-errbox .crp-retry{margin-top:1em;min-height:3.451em;padding:0.375em 1.5em;border:0;border-radius:62.4375em;",
    "background:" + COL.blue + ";color:#fff;font-family:inherit;font-size:0.8395em;font-weight:700;cursor:pointer}",
    p + " .crp-errbox .crp-retry:active{transform:scale(.98)}",
    /* 两个按钮并排会粘成一体：重试是主动作（实心），关闭退成描边次要按钮；
       margin-top 是给两个按钮之间留缝，原来两个都是实心蓝、间距为 0 */
    p + " .crp-errbox .crp-close{margin-top:1em;margin-left:0.625em;min-height:3.451em;",
    "background:#fff;color:" + COL.blue + ";border:0.0625em solid " + COL.blue + ";box-shadow:none}",
    "#cr-info .disclaimer{background:#fff6e8;border-left:0.25em solid " + COL.orange + ";border-radius:0.4375em;padding:0.6875em 0.8125em;margin-bottom:0.25em}",
    /* 署名固定漂在弹层底部（不随正文滚动），模仿主程序 py 版的页脚 */
    "#cr-info .credit{flex:0 0 auto;padding:0.875em 1.375em 1em;border-top:0.0625em solid #e6ecf3;",
    "background:#fbfcfe;font-size:0.875em;color:#556a80;line-height:1.6}",
  ].join("");
}

function barMarkup(data: PanelData, nowH?: number, cfg?: PluginConfig): string {
  const b = data.banner || {};
  /* 按钮只报「今天还没发生的那场雨」，不跟「看明天」切换 */
  const day0 = (data.days && data.days[0]) || null;
  const nh = typeof nowH === "number" ? nowH : new Date(Date.now() + 8 * 3600 * 1000).getUTCHours();
  const brief = W.barBrief(day0, cfg || null, nh);
  const h = data.health || ({} as Health);
  /* 取数失败时按钮必须说「取数失败」并变成「重试」，否则学生以为程序坏了 */
  const failed = !day0 && h.tone === "bad";
  const tone = failed ? COL.orange : "#8a9bb0";

  if (!day0) {
    const word = failed ? "取数失败" : "正在取数…";
    const sub = failed ? (h.label || "点一下重试") : (h.label || "");
    return `
      <i class="cr-strip" style="background:${tone}"></i>
      <div class="cr-ico" id="cr-ico">${wxIconHtml(null)}</div>
      <div class="cr-main">
        <div class="cr-title" id="cr-title" style="color:${failed ? COL.orange : COL.txt}">${word}</div>
        <div class="cr-time-row">
          <div class="cr-time" id="cr-time">${esc(sub)}</div>
          <div class="cr-more" style="background:${tone}">${failed ? "重试" : "…"}<i>›</i></div>
        </div>
      </div>`;
  }

  return `
    <i class="cr-strip"></i>
    <div class="cr-ico" id="cr-ico">${wxIconHtml(brief.wx || null)}</div>
    <div class="cr-main">
      <div class="cr-title" id="cr-title">${esc(brief.word)}</div>
      <div class="cr-time-row">
        <div class="cr-time" id="cr-time">${esc(brief.time)}</div>
        <div class="cr-more">展开<i>›</i></div>
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ 柱状图 */
function chartMarkup(day: Day, cfg: PluginConfig, nowH: number): string {
  if (!day.valid) {
    return `
      <div class="crp-chart crp-chart-empty">
        <div class="crp-chead"><div class="ct">24 小时降水量</div><div class="cu">每小时毫米</div></div>
        <div class="crp-empty">暂无数据</div>
      </div>`;
  }
  const amax = C.chartAxisMax(day.slots);
  const sh = cfg._school_hours || C.DEFAULT_SCHOOL_HOURS;

  let peakIdx = -1, mx = 0;
  day.slots.forEach(function (s, i) {
    const v = s ? (s.prcp || 0) : 0;
    if (v > mx) { mx = v; peakIdx = i; }
  });
  const nowPct = (nowH / 24) * 100;
  const isToday = day.label === "今日";

  /* 在校时段底带：标签写在带内左上角（不是居中），所以不需要「离现在太近就隐藏」这条规则，
     也就不会留下一条没有文字的灰带。带宽太窄放不下 4 个字时才不写。 */
  const bands = sh.map(function (ab) {
    const a = ab[0], b = ab[1];
    const left = (a / 24) * 100, width = ((b - a) / 24) * 100;
    const lbl = a < 12 ? "上午在校" : a < 18 ? "下午在校" : "晚自习";
    /* 4 个字 ≈ 9% 宽（15px 字 × 4 / 521px 绘图区），留一点余量取 10% */
    const narrow = width < 10;
    /* 今日的「现在」竖线会从带内穿过：标签默认贴带子左沿，撞线时整块挪到线的右侧，
       否则竖线会切掉标签的半个字（实测「上午在校」被切掉半个「校」） */
    let labLeft = left + 1;
    if (isToday && nowPct > left && nowPct < left + 12) labLeft = nowPct + 0.8;
    return `
      <i class="crp-band" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></i>
      ${narrow ? "" : `<b class="crp-bandlbl" style="left:${labLeft.toFixed(2)}%">${lbl}</b>`}`;
  }).join("");

  /* 纵轴只保留两条参考线（50% / 100%），底边 0 由基线表达；
     刻度文字带单位，和标题里的「毫米」呼应 */
  const grid = [50, 100].map(function (pct) {
    return `
      <i class="crp-grid" style="bottom:${pct}%"></i>
      <span class="crp-ylab" style="bottom:${pct}%">${esc(C.axisLabel(amax * pct / 100))}</span>`;
  }).join("");

  const vlines = [6, 12, 18].map(function (h) {
    return `<i class="crp-vline" style="left:${((h / 24) * 100).toFixed(2)}%"></i>`;
  }).join("");

  /* 柱色按 core.rateLevel() 的档位给（不改档位、不改柱高、不改单位）：
     原来走 rainColor()，它的阈值与时段行的 rainTone() 不是同一套，
     同一场雨在图上和在时段行里颜色对不上。 */
  const cols = day.slots.map(function (s) {
    const mm = s ? (s.prcp || 0) : 0;
    const prob = s ? (s.prob || 0) : 0;
    let bar;
    if (mm >= 0.05) {
      const pct = Math.min(100, (mm / amax) * 100);
      bar = `<i class="crp-bar" style="height:${Math.max(2, pct).toFixed(1)}%;background:${rainInk(C.rateLevel(mm))}"></i>`;
    } else if (prob >= ((cfg && cfg.watch_threshold) || 40)) {
      bar = `<i class="crp-bar stub"></i>`;
    } else {
      bar = `<i class="crp-bar none"></i>`;
    }
    return `<div class="crp-col">${bar}</div>`;
  }).join("");

  /* 峰值标签写「时间 + 数值」：原来只挂一个数，学生看不出是哪一小时。
     位置逻辑不变（柱顶上方；柱高超过 88% 才内嵌），只是内容多了时刻。 */
  let peakMark = "";
  if (peakIdx >= 0 && mx >= 0.05) {
    const pct = Math.min(100, (mx / amax) * 100);
    const left = ((peakIdx + 0.5) / 24) * 100;
    const high = pct > 88;
    const labBottom = high ? `calc(${pct.toFixed(1)}% - 1.25em)` : `calc(${pct.toFixed(1)}% + 0.1875em)`;
    /* 峰值落在最左/最右一列时，居中的标签会溢出绘图区，改成单侧对齐 */
    let edge = left < 14 ? " l" : (left > 86 ? " r" : "");
    let leftPos = left;
    /* 今日还要避开两样东西：
       ① 「现在」竖线——标签白底会把竖线切断一截；
       ② 在校时段的文字标签——峰值落在 7~22 点时标签会盖住「上午在校 / 下午在校 / 晚自习」。
       做法：标签整体上移一行到绘图区顶端之外（绘图区上方已留 0.625em + nowrow 1.375em），
       用 top 定位而不是 bottom；撞「现在」线时再横向挪到线的一侧。 */
    const PEAK_HALF = 11.5;
    let collideBand = false;
    for (const ab of sh) {
      if (left > (ab[0] / 24) * 100 - PEAK_HALF && left < (ab[1] / 24) * 100 + PEAK_HALF) { collideBand = true; break; }
    }
    if (isToday && Math.abs(left - nowPct) < PEAK_HALF + 0.6) {
      const toRight = left >= nowPct;
      const rightOk = (100 - nowPct) >= PEAK_HALF * 2 + 1, leftOk = nowPct >= PEAK_HALF * 2 + 1;
      if ((toRight && rightOk) || (!toRight && !leftOk && rightOk)) {
        edge = " l"; leftPos = nowPct + 0.8;
      } else if (leftOk) {
        edge = " r"; leftPos = nowPct - 0.8;
      }
    }
    const hourTxt = String(peakIdx).padStart(2, "0") + ":00";
    /* 撞时段标签时挂到绘图区上沿之外；否则贴着柱顶。两条路径都不会遮住柱子本身 */
    const pos = collideBand
      ? `top:-1.4375em`
      : `bottom:${labBottom}`;
    peakMark = `<span class="crp-peak${edge}" style="left:${leftPos.toFixed(2)}%;${pos}">` +
      `${hourTxt} 峰值 ${esc(C.fmtMm(mx))}</span>`;
  }

  /* 「现在」胶囊独占一行（.crp-nowrow），竖线只在绘图区里、不再压到标签行上 */
  const nowEdge = nowPct < 6 ? " l" : (nowPct > 94 ? " r" : "");
  const nowRow = isToday
    ? `<div class="crp-nowrow"><span class="crp-nowpill${nowEdge}" style="left:${nowPct.toFixed(2)}%">现在</span></div>`
    : "";
  const nowLine = isToday
    ? `<i class="crp-nowline" style="left:${nowPct.toFixed(2)}%"></i>`
    : "";

  const xlabRows: [number, string, string][] = [[0, "00", "first"], [6, "06", ""], [12, "12", ""], [18, "18", ""], [24, "24", "last"]];
  const xlab = xlabRows
    .map(function (r: [number, string, string]) {
      return `<i class="${r[2]}" style="left:${((r[0] / 24) * 100).toFixed(2)}%">${r[1]}</i>`;
    }).join("");

  /* 标题写清单位；颜色说明只在当天确实有雨时出现，无雨日图表整块退化，不留误导。
     柱色本身已经分档，这里只说明「颜色 = 雨强档位」，不逐档列色块——
     逐档列要占一整行，在 653px 面板里会把标题行撑成两行。 */
  const hasRain = day.slots.some(function (s) { return (s ? (s.prcp || 0) : 0) >= 0.05; });
  const legend = hasRain
    ? `<div class="crp-legend"><span>柱色越深 = 雨越大</span></div>`
    : "";
  const chead = `<div class="crp-chead"><div class="ct">24 小时降水量</div>` +
    `<div class="cu">每小时毫米</div>${legend}</div>`;

  /* 一滴雨都没有时，24 根空柱 + 坐标轴比没有图更让人困惑，改成一行说明 */
  const dz = day.drizzle || ({} as Drizzle);
  const noRain = !(day.segments && day.segments.length) && !dz.count && !(day.total_mm > 0);
  if (noRain) {
    return `
      <div class="crp-chart crp-chart-empty">${chead}
        <div class="crp-empty">${esc((day.label === "今日" ? "今天" : "明天") + "不会下雨，不用看降水图")}</div>
      </div>`;
  }

  return `
    <div class="crp-chart">${chead}
      ${nowRow}
      <div class="crp-plot">
        ${bands}${grid}${vlines}<i class="crp-base"></i>
        ${nowLine}
        <div class="crp-cols">${cols}</div>
        ${peakMark}
      </div>
      <div class="crp-xlab">${xlab}</div>
    </div>`;
}

/* ------------------------------------------------------------------ 迷你柱状图（摘要条用） */
function miniChart(day: Day, nowH: number): string {
  const amax = C.chartAxisMax(day.slots);
  let bars = "";
  day.slots.forEach(function (s) {
    const mm = s ? (s.prcp || 0) : 0;
    const pct = amax > 0 ? Math.min(100, (mm / amax) * 100) : 0;
    bars += mm >= 0.05
      ? `<i class="bar" style="height:${Math.max(4, pct).toFixed(1)}%;background:${rainInk(C.rateLevel(mm))}"></i>`
      : `<i class="bar" style="height:0.125em;background:${COL.line2}"></i>`;
  });
  return `${bars}${day.label === "今日" ? `<i class="now" style="left:${((nowH / 24) * 100).toFixed(2)}%"></i>` : ""}`;
}

/* ------------------------------------------------------------------ 气象预警区 */
function alarmMarkup(items?: AlarmItem[] | null): string {
  if (!items || !items.length) return "";
  /* 多条预警时合成一条紧凑横幅：官方信息优先置顶，但不让 N 条预警把一屏挤爆。
     「范围未核实」「转述中国气象局」这些必要说明保留，正文可折叠。 */
  const rank = (lv?: string) => ({ "红色": 4, "橙色": 3, "黄色": 2, "蓝色": 1 }[lv || ""] || 0);
  const top = items.slice().sort((a, b) => rank(b.level) - rank(a.level))[0];
  const st = AL.alarmStyle(top.level);
  const color = st[0], bg = st[1];
  const tm = AL.alarmTimeText(top.time);
  const more = items.length > 1
    ? `<span class="more">另有 ${items.length - 1} 条</span>` : "";
  const extra = items.length > 1
    ? items.slice(1).map(a => `<div class="ab2">${esc(a.level || "")} ${esc(a.signal || a.title || "")}</div>`).join("")
    : "";
  return `<div class="crp-alarm">
    <i class="acc" style="background:${color}"></i>
    <div class="ah">
      ${top.level ? `<span class="lv" style="color:${color};background:${bg}">${esc(top.level)}</span>` : ""}
      <span class="sig">${esc(top.signal || top.title)}</span>
      ${more}
      ${tm ? `<span class="tm">${esc(top.issuer)} · ${esc(tm)}</span>` : `<span class="tm">${esc(top.issuer)}</span>`}
    </div>
    ${top.body ? `<details class="crp-alarmbody"><summary>查看预警正文</summary><div class="ab">${esc(top.body)}</div></details>` : ""}
    ${extra}
    <div class="src">${top.scope === "unverified" ? "范围未核实（未取到预警正文） · " : ""}— 转述中国气象局公开发布，可能有延迟</div>
  </div>`;
}

/** 「06:58 / 17:58」；两天都缺测返回空串 */
function sunText(day: Day): string {
  const cut = function (v: string | null) {
    const m = String(v || "").match(/T(\d{2}:\d{2})/);
    return m ? m[1] : "";
  };
  const a = cut(day.sunrise), b = cut(day.sunset);
  if (!a && !b) return "";
  return (a || "—") + " / " + (b || "—");
}

/* ------------------------------------------------------------------ 卡片 */
function cardMarkup(day: Day, cfg: PluginConfig, nowH: number): string {
  if (!day.valid) {
    return `
    <div class="crp-card nogrow">
      <div class="crp-ch">
        <span class="crp-day">${day.label === "今日" ? "今日" : "次日"}</span>
        <span class="crp-date">${esc(dateLabel(day.date_key))}</span>
        <span class="crp-chip">暂无数据</span>
      </div>
      ${chartMarkup(day, cfg, nowH)}
    </div>`;
  }
  /* 胶囊的色档与「雨的大小」都取「还没结束的那一场」，与浮动按钮同一套选段逻辑；
     全过去了才退回第一段。 */
  const seg0 = (day.label === "今日" ? W.pickUpcomingSeg(day, nowH) : null) || day.segments[0] || null;
  /* 胶囊色档跟着这场雨的小时雨强档位走（core.rateLevel），与柱体、时段色条同一张表。
     原来按 2.5 / 8 两个自定阈值给橙 / 红，与 core 的分级不是一回事。 */
  const chipLevel = seg0 ? seg0.level : "无明显降水";
  /* 没有成段雨时胶囊仍要读得清：不能用「无明显降水」的浅灰，那会让全天雨量这个关键数字
     看起来像被禁用。改用中性深字 + 浅灰底。 */
  const chipInk = seg0 ? rainText(chipLevel) : COL.txt2;
  const chipBg = seg0 ? rainSoft(chipLevel) : COL.segbg;
  const chipEdge = seg0 ? rainInk(chipLevel) : COL.line2;

  const rainDesc = seg0 ? C.levelFeel(seg0.level)
    : ((day.drizzle && day.drizzle.count) ? "零星小雨（地皮刚湿）" : "基本不下雨");
  const tmin = day.tmin === null ? "—" : C.pyRound(day.tmin).toFixed(0);
  const tmax = day.tmax === null ? "—" : C.pyRound(day.tmax).toFixed(0);
  const tempTxt = tmin + "~" + tmax + "℃";

  /* 「更多细节」默认收起：这四项与横幅、胶囊有重叠，只作备查 */
  const sun = sunText(day);
  const detailRows = [["雨的大小", rainDesc], ["气温", tempTxt]];
  if (day.feels_max !== null && day.tmax !== null && day.feels_max - day.tmax >= 1) {
    detailRows.push(["体感最高", C.pyRound(day.feels_max).toFixed(0) + "℃"]);
  }
  if (sun) detailRows.push(["日出日落", sun]);
  const more = `
    <details class="crp-more">
      <summary>更多细节</summary>
      <div class="crp-morebody">
        ${detailRows.map(function (r) {
          return `<div class="g"><span class="k">${esc(r[0])}</span><span class="v">${esc(r[1])}</span></div>`;
        }).join("")}
      </div>
    </details>`;

  /* 时段行：第一行说「最集中的 N 小时」，第二行说这一场雨的整段，避免两个时间同时出现打架 */
  let segHtml = "";
  if (day.segments.length) {
    segHtml = day.segments.map(function (s) {
      const f = C.segFocus(s);
      const narrowed = f[0] !== s.start || f[1] !== s.end;
      const focusTxt = C.segTimeText({ start: f[0], end: f[1] });
      /* 色条与柱体同一张表：按这一场的小时雨强档位取色 */
      const col = rainInk(s.level);
      const past = day.label === "今日" && s.end <= nowH;
      const durTxt = narrowed ? ("最集中 " + (f[1] - f[0]) + " 小时") : ("共 " + s.hours + " 小时");
      const subTxt = narrowed
        ? ("这场雨从 " + C.segTimeText(s).split("–")[0] + " 开始下 · 共 " + s.hours + " 小时")
        : (s.school ? "在校时段" : "");
      return `
        <div class="crp-seg">
          <i class="acc" style="background:${col}"></i>
          <div class="r1">
            <span class="t1">${esc(focusTxt)}</span>
            ${past ? `<span class="past">已过去</span>` : ""}
            ${s.thunder ? `<span class="thunder">⚡ 可能打雷</span>` : ""}
            <span class="dur">${esc(durTxt)}</span>
            <span class="p1">下雨概率 <b>${esc(String(s.peak))}%</b></span>
          </div>
          ${subTxt ? `<div class="r2"><span class="t2">${esc(subTxt)}</span></div>` : ""}
        </div>`;
    }).join("");
  } else {
    /* 胶囊写的是「全天」，这里写的是「其中毛毛雨」——两个数口径不同，必须各自带限定语，
       否则同一张卡上出现 0.5 / 0.4 两个「今天的雨量」，学生没法判断哪个才是今天下多少。 */
    const dz = day.drizzle || ({} as Drizzle);
    segHtml = `<div class="crp-none">${esc(dz.count
      ? ("没有正式下雨时段，但 " + dz.count + " 个小时可能飘毛毛雨 · 其中毛毛雨累计 " + C.fmtMm(dz.total))
      : "没有下雨时段")}</div>`;
  }

  /* 无雨日图表只剩一行说明，卡片不该再撑出一大片空白 */
  const dz0 = day.drizzle || ({} as Drizzle);
  const noChart = !(day.segments && day.segments.length) && !dz0.count && !(day.total_mm > 0);
  return `
    <div class="crp-card${noChart ? " nogrow" : ""}">
      <div class="crp-ch">
        <span class="crp-day">${day.label === "今日" ? "今日" : "次日"}</span>
        <span class="crp-date">${esc(dateLabel(day.date_key))}</span>
        <span class="crp-chip" style="background:${chipBg};color:${chipInk};border-color:${chipEdge}">预计雨量 ${esc(C.fmtMm(day.total_mm))}</span>
      </div>
      ${chartMarkup(day, cfg, nowH)}
      ${more}
      <div class="crp-sechead">下雨时段</div>
      ${segHtml}
    </div>`;
}

/* ------------------------------------------------------------------ 面板 */
/** 横幅大字：把「⚡ 可能打雷」单独包一层 nowrap，避免「雷」字被甩到第二行 */
function bannerTitleHtml(t?: string): string {
  const txt = String(t || "");
  const i = txt.indexOf("⚡");
  if (i < 0) return esc(txt);
  return esc(txt.slice(0, i)) + `<span class="crp-thunder">${esc(txt.slice(i))}</span>`;
}

/** 十颗雨点概率条：与宣传片「10 颗亮 6 颗 = 60%」视觉语言一致 */
function dropsHtml(prob: number, label: string): string {
  const p = Math.max(0, Math.min(100, Number(prob) || 0));
  const lit = Math.round(p / 10);
  let dots = "";
  for (let i = 0; i < 10; i++) dots += `<i class="${i < lit ? "on" : ""}"></i>`;
  return `<div class="drops">${dots}<span>${esc(label)}</span></div>`;
}

/** 今日天气指标带：2×2 大字号，3 米可读；缺测整块隐藏 */
function vitalsMarkup(data: PanelData, cfg: PluginConfig, nowH: number): string {
  const day = (data.days && data.days[0]) || null;
  const aq = data.airQuality || null;
  if (!day || !day.valid) return "";
  const sl = day.slots[Math.max(0, Math.min(23, nowH))] || null;
  const items: string[] = [];
  const icon = (_name: string) => `<span class="vi" aria-hidden="true"></span>`;
  const cell = (ic: string, k: string, v: string) =>
    `<div class="crp-vital">${icon(ic)}<div><div class="vk">${esc(k)}</div><div class="vv">${esc(v)}</div></div></div>`;

  /* 气温与体感 */
  const tmin = day.tmin === null ? "—" : C.pyRound(day.tmin).toFixed(0);
  const tmax = day.tmax === null ? "—" : C.pyRound(day.tmax).toFixed(0);
  const feels = sl && sl.feels !== null ? C.pyRound(sl.feels).toFixed(0) + "℃" : "";
  items.push(cell("thermometer-half", "气温 / 体感", tmin + "~" + tmax + "℃" + (feels ? " · " + feels : "")));

  /* 湿度与风：用当前小时数据；风给蒲福风级词 */
  if (sl && sl.rh !== null) {
    items.push(cell("moisture", "相对湿度", C.pyRound(sl.rh).toFixed(0) + "%"));
  }
  /* 空气质量 / 紫外线：AQI 优先，无则 UV */
  if (aq && aq.aqi !== null) {
    items.push(cell("lungs", "空气质量", aq.level + " · AQI " + aq.aqi));
  } else {
    const uv = data.outlook && data.outlook[0] && data.outlook[0].uv_max;
    items.push(cell("brightness-high", "紫外线", uv !== null && uv !== undefined ? "UV " + C.pyRound(uv).toFixed(0) : "—"));
  }
  return items.length ? `<div class="crp-vitals">${items.join("")}</div>` : "";
}

/** 7 天展望横条：只给趋势、气温与雨量，不报时刻 */
function weekMarkup(data: PanelData): string {
  const list = data.outlook || [];
  if (!list.length) return "";
  const aq = data.airQuality || null;
  const cells = list.slice(0, 7).map(function (d) {
    const wx = { family: W.weatherOf(d as unknown as Day, null).family, code: d.code };
    const ic = wxIconHtml(wx);
    const temp = d.tmin !== null && d.tmax !== null
      ? C.pyRound(d.tmin).toFixed(0) + "°/" + C.pyRound(d.tmax).toFixed(0) + "°"
      : "—";
    const rain = d.total_mm !== null && d.total_mm >= 0.5 ? C.fmtMm(d.total_mm) : "";
    return `<div class="crp-wd${d.label === "今日" ? " today" : ""}" title="${esc(d.label + " " + d.trend)}">
      <span class="d">${esc(d.label)}</span>
      <span class="ic">${ic}</span>
      <span class="t">${esc(temp)}</span>
      <span class="r">${esc(rain)}</span>
    </div>`;
  }).join("");
  return `<div class="crp-weekdays">${cells}</div>`;
}

function panelMarkup(data: PanelData, cfg: PluginConfig, nowH?: number): string {
  const nh = typeof nowH === "number" ? nowH : new Date(Date.now() + 8 * 3600 * 1000).getUTCHours();
  const b = data.banner;
  const pill = bannerIcon(b.accent);
  const bg = BANNER_BG[b.accent] || b.bg;
  /* 回退路径 bannerTexts 用「　|　」拼多段（旧缓存 / 今天无效时），这里只留最后一段；
     主路径 bannerTextsToday 用「　·　」拼两项，split 不中即整段显示。 */
  const subParts = String(b.sub || "").split("　|　");
  const subOne = subParts[subParts.length - 1] || "";

  /* 顶栏只留状态圆点 + 一个字（实时/缓存/过期/失败），完整说明在 title 里 */
  const head = `
    <div class="crp-head">
      <div class="crp-titlebox"><div class="crp-title">班级降水预报</div></div>
      <div class="crp-hspace"></div>
      <div class="crp-state" title="${esc(data.health.label)}"><i style="background:${data.health.color}"></i><span>${esc(data.health.short || "实时")}</span></div>
      <button class="crp-x" id="crp-reload" title="重新加载">⟳</button>
    </div>`;

  /* Hero 天空色随今天的天气变化；文字与图标永远取今天 */
  const wx0 = W.weatherOf(data.days && data.days[0], cfg);
  const sk = skyOf(wx0);
  const prob = (data.days && data.days[0]) ? data.days[0].max_prob : 0;
  /* 概率条写「下雨概率最高 X%」；无雨日不亮灯，避免误导 */
  const hero = `
    <div class="crp-hero" style="background:${sk[0]};--cr-hero-a:${sk[0]};--cr-heroTxt:#fff;--cr-heroSub:rgba(255,255,255,.92)">
      <div class="hrow">
        <span class="crp-bi">${wxIconHtml(wx0)}</span>
        <div class="btxt">
          <div class="bt" style="color:#fff">${bannerTitleHtml(b.title)}</div>
          <div class="bs">${esc(subOne)}</div>
        </div>
        <span class="bpill" style="color:${sk[0]}">${pill[1]}</span>
      </div>
      ${dropsHtml(prob, prob + "%")}
    </div>`;

  /* 单日聚焦：viewDay 决定哪一天占满，另一天压成底部摘要条 */
  const viewDay = (data.viewDay === 1) ? 1 : 0;
  const otherDay = data.days[1 - viewDay] || data.days[0];
  const extra = vitalsMarkup(data, cfg, nh) + weekMarkup(data);
  const moreBlock = extra
    ? `<details class="crp-more crp-extra"><summary>更多天气 · 气温 / 湿度 / 空气 / 未来 7 天</summary>${extra}</details>`
    : "";
  const cards = cardMarkup(data.days[viewDay] || data.days[0], cfg, nh) +
    stripMarkup(otherDay, cfg, nh, viewDay) + moreBlock;
  const alarms = alarmMarkup(data.alarm) +
    /* 预警取数失败要说清楚「这是上次的预警」，否则学生会以为今天没预警 */
    (data.alarmNote ? `<div class="crp-alarmnote">⚠ ${esc(data.alarmNote)}</div>` : "");

  /* 页脚时间戳是页面渲染时刻（北京时间），取数时刻在「关于此插件」的「数据状态」里。
     写成 MM-DD HH:MM 是因为加上「北京时间」四个字这一行会挤成两行。 */
  const stamp = beijingText().replace(/^(\d+)月(\d+)日\s*/, function (m, a, b) {
    return a + "-" + b + " ";
  });

  /* 页脚正文只留三项：免责声明 · 时间戳 · 署名。
     「数据来源 / 柱高 / 空心柱 / 气象预警 / 数据状态」已搬进「关于此插件」（见 INFO 第五节）。 */
  const foot = `
    <div class="crp-foot">
      <div class="crp-credit"><b>降水预报非气象局官方预警，以学校通知为准</b><span class="sep">·</span><span class="crp-stamp">${esc(stamp)}</span><span class="sep">·</span><span class="author">2027届10班 薯条切片</span></div>
      <div class="crp-actions">
        <span class="crp-auto" id="crp-auto">10:00 后自动关闭</span>
        <button class="crp-infobtn" id="crp-info">关于此插件</button>
        <button class="crp-close" id="crp-close">关闭</button>
      </div>
    </div>`;

  return `<div class="crp-skybar" style="background:${sk[0]}"></div>
    ${head}
    <div class="crp-body" style="background:${sk[3]}">
      ${hero}
      ${alarms}
      ${cards}
    </div>
    ${foot}`;
}

/* ------------------------------------------------------------------ 数据说明（原程序原文） */
const INFO_TITLE = "公告栏降水预报————关于本插件";
const INFO_CREDIT = "开发者：2027届10班 薯条切片（抖音 / 小红书 / 微信等平台同名）（一根在学校被大雨淋怕了的薯条）\n\r 审核: TheFlashStar";
const INFO_SECTIONS: [string, string[]][] = [
  ["一、免责声明（该信谁）", [
    "本程序由学生开发，只把公开气象预报翻译成班级看得懂的话，不是气象局官方预警，也不是学校通知，不代表学校或任何气象机构的意见。",
    "停课、集会、运动会、户外活动等一切安排，请以学校通知和气象台最新发布为准。程序里的概率、雨量、雷雨判断和行动建议都只是参考，不要据此作决定，也不要把界面截图当作正式通知转发。",
    "公开预报本身有网格误差与刷新延迟，接口也可能临时连不上；程序按现状提供，开发者与学校不对依据本程序作出的判断承担责任。",
  ]],
  ["二、数据来源", [
    "天气数据来自 Open-Meteo 开放接口，约每半小时刷新未来 3 天的预报。",
    "预报以欧洲中心 ECMWF IFS（约 25 公里网格）为主；开启多模式时同时参考美国 NOAA GFS，下雨概率取平均，降水量取中间值。页脚写明实际使用的模型，鼠标停在数据来源上能看到本次请求网址，本次运行期间的记录里也留着同一份（即「留证」）；多模式取不到时先退回单家 ECMWF IFS，仍取不到才退回自动择优，页脚照实写。",
    "气象预警原样转述中国气象局公开发布，可能有延迟。",
  ]],
  ["三、降水与雷阵雨", [
    "降水概率回答「会不会下」，降水量回答「要带什么伞」，两者是两套数据、不能互相替代；柱状图画的是每小时毫米数，概率放在明细行。",
    "雷阵雨会单独标 ⚡：综合对流能量（CAPE）、天气码、小时雨强和湿度，分成普通降水 / 可能带雷电 / 雷阵雨 / 强雷阵雨四档。同样下 2 毫米，雷阵雨和稳定毛毛雨的应对方式完全不同。",
    "1 小时雨量达到 20 毫米按中国气象局「短时强降水」口径认定（达到 50 毫米为极端）。",
  ]],
  ["四、预报准确度", [
    "预报的空间分辨率约 25 公里（ECMWF IFS 0.25°），海口市区基本落在一个格点里，分不出「美兰下雨、龙华没下」；局地雷阵雨可能报偏或漏报。",
    "24 小时内看趋势比较可靠，时间越远越只能看概率；对流雨起止时刻常见误差 1~2 小时。",
    "本程序不产生预报，只把公开预报翻译成「几点到几点可能下雨、要不要带伞」。",
  ]],
];

/** 没有数据时点摘要条，打开这个最小错误面板（只有原因 + 一个重试按钮） */
function errorPanelMarkup(reason?: string): string {
  /* 两个按钮之间不能留空白：它们是 inline-block，中间多一个空格字符就多一格宽，
     会盖掉 .crp-close 的 margin-left。两个按钮的间距只由那条 margin 决定。
     注意模板里不要写 HTML 注释——那会被原样注入公告页。 */
  return `<div class="crp-head">
    <div class="crp-titlebox"><div class="crp-title">班级降水预报</div>
      <div class="crp-sub">暂时取不到数据</div></div>
    <div class="crp-hspace"></div>
    <div class="crp-state"><i style="background:${COL.orange}"></i><span>失败</span></div>
    <button class="crp-x" id="crp-reload" title="重新加载">⟳</button>
  </div>
  <div class="crp-body">
    <div class="crp-errbox">
      <div class="et">取数失败</div>
      <div class="ed">${esc(reason || "没有取到数据，也没有可用缓存")}</div>
      <button class="crp-retry" id="crp-retry">重新加载</button><button class="crp-close" id="crp-close">关闭</button>
    </div>
  </div>`;
}

/** 第五节：本次数据的来源与图表说明（原来是页脚里的折叠条，按开发者要求搬到这里） */
function dataNoteMarkup(data?: PanelData): string {
  if (!data) return "";
  const mLabel = modelLabel(data.model);
  const tip = data.sourceUrl ? `本次请求：${String(data.sourceUrl)}` : "";
  const hasAlarm = (data.alarm && data.alarm.length) || data.alarmNote;
  /* 只讲「颜色代表什么」，不列色值：hex 是实现细节，学生用不上，
     写进关于页只会把说明撑长（docs/07 的「不要写」约定）。 */
  const rows = [
    `<div class="g"><span${tip ? ` title="${esc(tip)}"` : ""}>数据来源 Open-Meteo${mLabel ? ` · ${esc(mLabel)}` : ""}</span></div>`,
    `<div class="g"><span>本次请求：Open-Meteo${mLabel ? ` · ${esc(mLabel)}` : ""}${data.fetchedAt ? ` · ${esc(String(data.fetchedAt))}` : ""}${data.source ? ` · ${esc(String(data.source))}` : ""}</span></div>`,
    `<div class="g"><span>柱高：每小时降水量（毫米），越高雨越急；纵轴刻度是这一天的坐标上限，不是当天总量</span></div>`,
    `<div class="g"><span>柱色：越深表示雨越大（毛毛雨 → 小雨 → 中雨 → 大雨 → 暴雨，每小时 0.5 / 2.5 / 8 / 16 毫米为分档线）</span></div>`,
    `<div class="g"><span>空心柱：可能飘点雨但测不出雨量</span></div>`,
    `<div class="g"><span>峰值标签：这一天雨量最大的那一小时（时刻 + 毫米数）</span></div>`,
    `<div class="g"><span>「现在」蓝线只标当前时刻，不代表雨量大小</span></div>`,
    hasAlarm ? `<div class="g"><span>气象预警：转自中国气象局公开发布，可能有延迟</span></div>` : "",
    `<div class="g"><span>数据状态：${esc(data.health.label)}</span></div>`,
  ];
  return `<h4>五、数据来源与图表说明</h4>${rows.join("")}`;
}

/** 关于此插件弹层。传 data 就带上「本次数据」的第五节；不传就是纯说明 */
function infoMarkup(data?: PanelData): string {
  const body = INFO_SECTIONS.map(function (sec, i) {
    const ps = sec[1].map(function (t) { return `<p>${esc(t)}</p>`; }).join("");
    return `<h4>${esc(sec[0])}</h4>` + (i === 0 ? `<div class="disclaimer">${ps}</div>` : ps);
  }).join("") + dataNoteMarkup(data);
  return `
    <div class="box">
      <div class="h"><b>${esc(INFO_TITLE)}</b><div class="x" id="cr-info-x">✕</div></div>
      <div class="b">${body}</div>
      <div class="credit">${esc(INFO_CREDIT)}</div>
    </div>`;
}

export = {
  BAR_ID, PANEL_ID, STYLE_ID, DESIGN_W, COL, BANNER_BG,
  barCss, panelCss, barMarkup, panelMarkup, infoMarkup, cardMarkup, chartMarkup,
  bannerIcon, weatherIconOf, wxIconHtml, tintFor, esc, dateLabel, beijingText, sunText,
  errorPanelMarkup,
  modelLabel, MODEL_NAMES,
  miniChart, alarmMarkup, stripMarkup,
  INFO_TITLE, INFO_CREDIT, INFO_SECTIONS,
};
