"use strict";
/**
 * tools/audit-panel.js —— 展开页「排版 / 可读性」客观审计（开发工具，不属于插件运行时代码）
 *
 * 为什么要有它：展开页的 HTML+CSS 是主进程用字符串拼出来的，改版式不能靠肉眼判断
 * 「有没有被裁、有没有压字、字号是不是走阶梯、文字对比度够不够」。这里把同一份 HTML
 * 丢进无头 Edge 真渲染一次，用 DOM 遍历 + getBoundingClientRect / getComputedStyle
 * 采集几何与样式，再按固定口径出 PASS / FAIL / WARN 清单。
 *
 * 做法（原文件只读，任何写入都发生在系统临时目录）：
 *   1. 静态读原文件：查 `<script>`、`on*=` 内联事件、`javascript:`、`<iframe>` 等脚本痕迹；
 *   2. 在临时目录生成副本 = 原文件 + 注入的审计脚本（只改副本）；
 *   3. 无头 Edge `--dump-dom` 跑副本，从 stdout 里抠出 `<pre id="__audit">` 的 JSON；
 *   4. 终端打人可读摘要，完整 JSON 落到临时目录并打印路径。
 *
 * 用法：node tools/audit-panel.js [html文件路径 ...]
 *       缺省审计 预览产物/展开页-今日.html 与 展开页-次日.html
 *
 * 退出码：0 = 全部 PASS；1 = 存在 FAIL / ERROR；2 = 找不到 Edge（环境问题，不是页面问题）。
 *
 * 严重级别约定（2026-12-26 起）：
 *   FAIL / ERROR —— 只留给「公告栏方验收会打回」的事：原文件含脚本痕迹（<script> / 内联 on*）、
 *                   文字被裁切看不见、面板跑出视口。
 *   WARN         —— 设计快照（字号五级阶梯、面板基准 20.25px、必存选择器、行数上限）。
 *                   改设计是正常需求，不该被拦；改了请顺手更新本文件顶部的常量，
 *                   否则每次审计都会多一条 WARN 提醒漂移。
 *   排版质量（溢出被裁 / 文字重叠 / 对比度）仍是 FAIL：那是可读性问题，不是设计口味。
 *
 * 口径上刻意收窄的地方（宁可少报，不报假警）：
 *   - overflow 只在「该轴真的会裁」时算数：overflow:visible 的盒子上 scrollHeight 常年比
 *     clientHeight 大 1~2px（这两个是取整后的整数，加上字形降部），不裁就是没被裁；
 *   - 重叠一律用「实际画在屏幕上的矩形」（与所有 overflow 非 visible 的祖先求交）：
 *     被 .crp-body 滚到外面、或被收起的 <details> 藏起来的元素不参与；
 *   - 宽或高 < 3px 的元素当「线/标记」处理，不和文字算冲突（"现在"竖线压住柱子是画法，不是错位）。
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { pathToFileURL } = require("url");

const EDGE_DEFAULT = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
/* M-3：浏览器路径可参数/环境变量覆盖；不再只认 Windows 上的一个写死路径 */
let EDGE = process.env.AUDIT_BROWSER || EDGE_DEFAULT;
const REPO = path.resolve(__dirname, "..");
const DEFAULT_FILES = [
  path.join(REPO, "预览产物", "展开页-今日.html"),
  path.join(REPO, "预览产物", "展开页-次日.html"),
];

/* 真机视口 768×1014，面板 85vw×85vh ≈ 652.8×861.9（docs/02） */
const VIEW = { width: 768, height: 1014 };
const PANEL_BASE_FONT = 20.25;
const FONT_LADDER = [28, 25, 21, 17, 15];

const TOL = { overflow: 1, visible: 2, clip: 1, area: 0.5, areaHard: 20, ladder: 0.6, marker: 3 };
const CONTRAST = { normal: 4.5, large: 3 };

/* Edge 无头在 Windows 上会占掉窗口边框（实测 24×92 CSS px），所以窗口尺寸要能被标定修正 */
const CAL = { winW: VIEW.width, winH: VIEW.height, done: false };

const EDGE_ARGS_BASE = [
  "--headless=new",
  "--disable-gpu",
  "--hide-scrollbars",
  "--force-prefers-reduced-motion",
  "--force-device-scale-factor=2",
  "--virtual-time-budget=4000",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-extensions",
  "--disable-sync",
  "--disable-background-networking",
];

const LIMITS = [
  "只抓矩形相交：伪元素（::before/::after 的箭头、强调竖条）、字形本身超出自己的行盒、圆角边缘处的视觉裁切，都抓不到。",
  "重叠只比「有文字」或「自身有背景色」的元素，且宽/高 < 3px 的线状元素按标记处理不参与；纯布局容器之间的干涉不算冲突（本文件显式列出的成对项除外）。",
  "对比度用「向上第一个不透明背景」按 alpha 合成，不懂图片、渐变、阴影，也不懂 z 轴上被兄弟元素盖住文字的情况。",
  "行数用 clientHeight / lineHeight 估算；white-space:nowrap 与 flex 容器上这个比值不代表折行，只报宽度是否被挤压。",
  "字体落点依赖本机字体：截图机是 Microsoft YaHei，一体机可能是 Noto Sans SC / Source Han Sans，字宽差异不在审计范围内。",
  "只审计 #cr-panel 子树（展开页主体）；浮动按钮 #cr-bar 与 #cr-info 弹层不在本次口径内（遮罩会把按钮压暗，属于真实层级不是排版错误）。",
  "分隔符（·、| 之类纯标点文本）不计入 WCAG：它们不是信息文本，测出来必然不合格。",
];

/* ============================ 1. 静态源码检查 ============================ */

/**
 * 为什么按正则在原始字节上判：红线要求「原文件」干净，注入脚本只能在副本里加，
 * 渲染后的 DOM 已经被审计脚本污染，不能拿它来自证清白。
 */
function scanSource(raw) {
  const hits = [];
  const probe = (kind, re, note) => {
    const m = raw.match(re);
    if (m && m.length) hits.push({ kind, count: m.length, sample: String(m[0]).trim().slice(0, 80), note });
  };
  probe("script 标签", /<script\b[^>]*>/gi, "页面里出现了可执行脚本");
  probe("内联事件属性", /\son[a-z]{2,}\s*=\s*["']?/gi, "onclick 一类内联事件");
  probe("javascript: URL", /javascript\s*:/gi, "伪协议脚本入口");
  probe("嵌入文档", /<(iframe|object|embed|applet)\b/gi, "外部文档可携带脚本");
  probe("meta 跳转", /<meta[^>]+http-equiv\s*=\s*["']?refresh/gi, "自动跳转");
  const styleAttr = (raw.match(/\sstyle\s*=\s*"/gi) || []).length;
  return { redlineHits: hits, styleAttrCount: styleAttr, scriptFree: hits.length === 0, bytes: Buffer.byteLength(raw, "utf8") };
}

/* ============================ 2. 页面内审计脚本 ============================ */
/**
 * 这段脚本只在临时副本里跑，结论写进 <pre id="__audit"> 的文本节点，再被 --dump-dom 带回来。
 * 要点：
 *  - 纯 DOM 遍历，不写内联 on*、不取外部资源；
 *  - 每个采集块单独 try/catch：某个 API 拿不到就记 errors，不让整页崩掉；
 *  - JSON 里的 < > & 转成 \u 转义（用 fromCharCode(92) 拼反斜杠，避免本文件里的转义嵌套），
 *    这样 --dump-dom 序列化时不会被 HTML 实体化破坏。
 */
const PROBE = String.raw`
(function () {
  "use strict";
  var R = { errors: [] };
  function bad(m) { R.errors.push(String(m)); }

  /* 面板底色 #eef2f7：一路向上都没找到不透明背景时的兜底 */
  var PAGE_BG = { r: 238, g: 242, b: 247 };
  var TOL_AREA = 0.5;      /* 亚像素噪声 */
  var TOL_HARD = 20;       /* 相交面积到这个量级才算真的压住 */
  var MARKER = 3;          /* 宽或高小于它 = 线/标记，不和文字算冲突 */
  var MIN_SIDE = 2;        /* 相交的两个方向都要够厚：行盒比字形墨迹高，1px 擦边是假警 */
  var DECOR = "·・•|｜/／—–-－›‹«»…×:,，.。、 ";

  var PAIRS = [
    [".crp-peak", ".crp-nowline"],
    [".crp-peak", ".crp-nowpill"],
    [".crp-bandlbl", ".crp-nowpill"],
    [".crp-ylab", ".crp-cols"],
    [".crp-chip", ".crp-date"],
    [".crp-credit", ".crp-actions"]
  ];
  var SCOPES = [".crp-strip", ".crp-seg .r1"];
  var LINE_TARGETS = [
    /* 全部 WARN：行数上限是「当前版式快照」，不是公告栏验收要求。
       改版式时同步改这里即可；不改也只提醒，不拦路。 */
    { sel: ".crp-title", max: 1, sev: "WARN" },
    { sel: ".crp-strip .st b", max: 2, sev: "WARN" },
    { sel: ".crp-chip", max: 1, sev: "WARN" },
    { sel: ".crp-credit", max: 1, sev: "WARN" },
    { sel: ".crp-seg .t1", max: 1, sev: "WARN" },
    { sel: ".crp-seg .p1", max: 1, sev: "WARN" },
    { sel: ".crp-day", max: 1, sev: "WARN" },
    { sel: ".crp-date", max: 1, sev: "WARN" }
  ];

  function px(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function st(el) { try { return window.getComputedStyle(el); } catch (e) { return null; } }
  function rc(el) {
    var r = el.getBoundingClientRect();
    return { left: r2(r.left), top: r2(r.top), right: r2(r.right), bottom: r2(r.bottom), width: r2(r.width), height: r2(r.height) };
  }
  function hex(c) {
    function h(v) { var s = Math.max(0, Math.min(255, Math.round(v))).toString(16); return s.length < 2 ? "0" + s : s; }
    return "#" + h(c.r) + h(c.g) + h(c.b);
  }
  function num(v, scale) {
    if (v === undefined || v === null) return 0;
    var t = String(v).trim(), isPct = t.indexOf("%") >= 0, n = parseFloat(t);
    if (!isFinite(n)) return 0;
    return isPct ? (n / 100) * (scale || 1) : n;
  }
  /* 拆 "rgb(1, 2, 3)" / "rgba(1, 2, 3, .5)" / "rgb(1 2 3 / .5)" 的数值；不用正则，免得转义嵌套 */
  function nums(body) {
    var out = [], chunks = String(body).split(","), i, j, k;
    for (i = 0; i < chunks.length; i++) {
      var slash = chunks[i].split("/");
      for (j = 0; j < slash.length; j++) {
        var piece = slash[j].split(" ");
        for (k = 0; k < piece.length; k++) if (piece[k].trim()) out.push(piece[k].trim());
      }
    }
    return out;
  }
  function color(str) {
    if (!str) return null;
    var s = String(str).trim().toLowerCase();
    if (s === "transparent" || s === "none") return { r: 0, g: 0, b: 0, a: 0 };
    if (s.charAt(0) === "#") {
      var h = s.slice(1), i;
      if (h.length === 3 || h.length === 4) {
        var d = "";
        for (i = 0; i < h.length; i++) d += h.charAt(i) + h.charAt(i);
        h = d;
      }
      if (h.length !== 6 && h.length !== 8) return null;
      var o = { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
      if (h.length === 8) o.a = parseInt(h.slice(6, 8), 16) / 255;
      return o;
    }
    var open = s.indexOf("("), close = s.lastIndexOf(")");
    if (open < 0 || close < open) return null;
    if (s.slice(0, open).trim().indexOf("rgb") !== 0) return null;   /* color()/lab() 等本页没有，跳过 */
    var parts = nums(s.slice(open + 1, close));
    var a = parts.length > 3 ? num(parts[3], 1) : 1;
    return { r: num(parts[0], 255), g: num(parts[1], 255), b: num(parts[2], 255), a: Math.max(0, Math.min(1, a)) };
  }
  function lum(c) {
    function ch(v) { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }
  function ratio(a, b) {
    var l1 = lum(a), l2 = lum(b);
    if (l1 < l2) { var t = l1; l1 = l2; l2 = t; }
    return r2((l1 + 0.05) / (l2 + 0.05));
  }
  /* 前景/背景都可能半透明：先把前景按 alpha 叠到背景上再算，否则半透明文字会被高估 */
  function over(fg, bg) { return { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) }; }

  function label(el) {
    if (!el || el.nodeType !== 1) return "";
    if (el.id) return "#" + el.id;
    var cls = (el.getAttribute("class") || "").trim(), tag = el.tagName.toLowerCase();
    if (!cls) return tag;
    return tag + "." + cls.split(/\s+/).filter(Boolean).join(".");
  }
  function sel(el) {
    if (!el || el.nodeType !== 1) return "";
    var parts = [], cur = el, guard = 0;
    while (cur && cur.nodeType === 1 && guard++ < 6) {
      var s = cur.tagName.toLowerCase();
      if (cur.id) { parts.unshift("#" + cur.id); break; }
      var cls = (cur.getAttribute("class") || "").trim();
      if (cls) s += "." + cls.split(/\s+/).filter(Boolean).join(".");
      var p = cur.parentElement;
      if (p) {
        var same = [], i;
        for (i = 0; i < p.children.length; i++) if (p.children[i].tagName === cur.tagName) same.push(p.children[i]);
        if (same.length > 1) s += ":nth-of-type(" + (same.indexOf(cur) + 1) + ")";
      }
      parts.unshift(s);
      cur = cur.parentElement;
    }
    return parts.join(" > ");
  }
  function ownText(el) {
    var out = "";
    for (var i = 0; i < el.childNodes.length; i++) if (el.childNodes[i].nodeType === 3) out += el.childNodes[i].nodeValue;
    return out.replace(/\s+/g, " ").trim();
  }
  function snippet(el, n) {
    var t = (el.textContent || "").replace(/\s+/g, " ").trim();
    return t.length > n ? t.slice(0, n) : t;
  }
  function decorative(t) {
    if (!t) return false;
    for (var i = 0; i < t.length; i++) if (DECOR.indexOf(t.charAt(i)) < 0) return false;
    return true;
  }
  function visible(el, c) {
    if (!c) return false;
    if (c.display === "none" || c.visibility === "hidden" || c.visibility === "collapse") return false;
    if (px(c.opacity) === 0) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  /* 「真的画出来了」：收起的 <details> 内容在 Chromium 里仍有布局矩形（content-visibility），必须排掉 */
  function painted(el) {
    try {
      if (typeof el.checkVisibility === "function" &&
        !el.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true, visibilityProperty: true })) return false;
    } catch (e) { /* 老内核没有这个选项，退回下面的手工判断 */ }
    var cur = el.parentElement, guard = 0;
    while (cur && cur.nodeType === 1 && guard++ < 20) {
      if (cur.tagName === "DETAILS" && !cur.open) {
        var s = cur.querySelector("summary");
        if (el !== s && !(s && s.contains(el))) return false;
      }
      cur = cur.parentElement;
    }
    return true;
  }
  /* 实际画在屏幕上的矩形：与所有 overflow 非 visible 的祖先求交（滚动出去、被裁掉的部分不算） */
  function paintRect(el) {
    var r = el.getBoundingClientRect();
    var box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    var cur = el.parentElement, guard = 0;
    while (cur && cur.nodeType === 1 && guard++ < 20) {
      var c = st(cur);
      if (c && (c.overflowX !== "visible" || c.overflowY !== "visible")) {
        var cr = cur.getBoundingClientRect();
        box.left = Math.max(box.left, cr.left + px(c.borderLeftWidth));
        box.top = Math.max(box.top, cr.top + px(c.borderTopWidth));
        box.right = Math.min(box.right, cr.right - px(c.borderRightWidth));
        box.bottom = Math.min(box.bottom, cr.bottom - px(c.borderBottomWidth));
      }
      cur = cur.parentElement;
    }
    var w = Math.max(0, box.right - box.left), h = Math.max(0, box.bottom - box.top);
    return {
      left: r2(box.left), top: r2(box.top), right: r2(box.right), bottom: r2(box.bottom),
      width: r2(w), height: r2(h), area: r2(w * h),
      raw: rc(el), clipped: r2((r.width * r.height) - (w * h)) > 0.5
    };
  }
  function lineHeightPx(c) {
    var lh = c.lineHeight;
    if (!lh || lh === "normal") return px(c.fontSize) * 1.2;
    return px(lh);
  }
  function bgLayers(el) {
    var layers = [], cur = el, guard = 0;
    while (cur && cur.nodeType === 1 && guard++ < 40) {
      var c = st(cur);
      if (c) {
        var bg = color(c.backgroundColor);
        if (bg && bg.a > 0.001) {
          layers.push({ color: bg, from: label(cur) });
          if (bg.a >= 0.999) break;
        }
      }
      cur = cur.parentElement;
    }
    var out = { r: PAGE_BG.r, g: PAGE_BG.g, b: PAGE_BG.b };
    for (var i = layers.length - 1; i >= 0; i--) out = over(layers[i].color, out);
    return {
      rgb: out, hex: hex(out),
      chain: layers.map(function (x) { return x.from + ":" + hex(x.color) + (x.color.a < 0.999 ? "@" + r2(x.color.a) : ""); }).join(" < ")
    };
  }
  function kindOf(el, c) {
    var hasT = ownText(el) !== "";
    var bg = c ? color(c.backgroundColor) : null;
    var hasBg = !!(bg && bg.a > 0.001);
    if (hasT) return hasBg ? "both" : "text";
    return hasBg ? "box" : "none";
  }
  function interArea(a, b) {
    var w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    var h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return (w > 0 && h > 0) ? r2(w * h) : 0;
  }
  /* 相交盒：两个方向都够厚才算真的压住（行盒高度含半行距，字看起来并不重叠） */
  function interBox(a, b) {
    var w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    var h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w < MIN_SIDE || h < MIN_SIDE) return { area: 0, w: r2(Math.max(0, w)), h: r2(Math.max(0, h)) };
    return { area: r2(w * h), w: r2(w), h: r2(h) };
  }
  function related(a, b) { return a === b || a.contains(b) || b.contains(a); }

  var root = null;
  try { root = document.getElementById("cr-panel"); } catch (e) { bad("取 #cr-panel 抛错：" + e); }
  if (!root) { bad("#cr-panel 不存在：整页按 document.body 采集"); root = document.body; }
  var isPanel = root.id === "cr-panel";

  /* 关键结构缺失必须是 ERROR，不能静默降级成 PASS（M-3） */
  R.missing = [];
  var REQUIRED_SELECTORS = ["#cr-panel", ".crp-body", ".crp-head", ".crp-title", ".crp-banner", ".crp-credit"];
  for (var rq = 0; rq < REQUIRED_SELECTORS.length; rq++) {
    try { if (!document.querySelector(REQUIRED_SELECTORS[rq])) R.missing.push(REQUIRED_SELECTORS[rq]); }
    catch (e) { R.missing.push(REQUIRED_SELECTORS[rq] + "（查询抛错）"); }
  }

  var de = document.documentElement;
  R.meta = { title: document.title, url: String(location.href), hasPanel: isPanel };
  R.viewport = {
    innerWidth: window.innerWidth, innerHeight: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio,
    docClientWidth: de.clientWidth, docClientHeight: de.clientHeight,
    scrollX: window.scrollX, scrollY: window.scrollY
  };

  var panelStyle = st(root);
  var pr = rc(root);
  R.panel = {
    rect: pr,
    cssWidth: panelStyle ? panelStyle.width : null,
    cssHeight: panelStyle ? panelStyle.height : null,
    cssFontSize: panelStyle ? panelStyle.fontSize : null,
    cssBorderRadius: panelStyle ? panelStyle.borderRadius : null,
    overflowX: panelStyle ? panelStyle.overflowX : null,
    overflowY: panelStyle ? panelStyle.overflowY : null,
    padding: panelStyle ? [panelStyle.paddingTop, panelStyle.paddingRight, panelStyle.paddingBottom, panelStyle.paddingLeft].join(" ") : null,
    scrollWidth: root.scrollWidth, clientWidth: root.clientWidth,
    scrollHeight: root.scrollHeight, clientHeight: root.clientHeight,
    expected85: { width: r2(window.innerWidth * 0.85), height: r2(window.innerHeight * 0.85) },
    insideViewport: pr.left >= -0.5 && pr.top >= -0.5 && pr.right <= window.innerWidth + 0.5 && pr.bottom <= window.innerHeight + 0.5,
    margin: { left: r2(pr.left), top: r2(pr.top), right: r2(window.innerWidth - pr.right), bottom: r2(window.innerHeight - pr.bottom) }
  };

  var bodyEl = null;
  try { bodyEl = root.querySelector(".crp-body"); } catch (e) { bad("取 .crp-body 抛错：" + e); }
  if (bodyEl) {
    var bc = st(bodyEl);
    R.bodyScroll = {
      found: true, sel: sel(bodyEl), rect: rc(bodyEl),
      scrollHeight: bodyEl.scrollHeight, clientHeight: bodyEl.clientHeight,
      scrollWidth: bodyEl.scrollWidth, clientWidth: bodyEl.clientWidth,
      dy: bodyEl.scrollHeight - bodyEl.clientHeight, dx: bodyEl.scrollWidth - bodyEl.clientWidth,
      overflowX: bc ? bc.overflowX : null, overflowY: bc ? bc.overflowY : null,
      paddings: bc ? [bc.paddingTop, bc.paddingRight, bc.paddingBottom, bc.paddingLeft].join(" ") : null
    };
  } else {
    R.bodyScroll = { found: false };
  }

  R.overflow = [];
  R.textBoxes = [];
  R.contrast = { checked: 0, skippedDecorative: [], failures: [], minRatio: null, minSel: "" };
  R.clip = [];
  R.overlap = { pair: [], scoped: [], textPairs: [] };
  R.lineCount = [];
  R.fontLadder = { base: panelStyle ? px(panelStyle.fontSize) : null, levels: [], offLadder: [] };

  var nodes = [];
  try {
    nodes.push(root);
    var list = root.querySelectorAll("*");
    for (var i = 0; i < list.length; i++) nodes.push(list[i]);
  } catch (e) { bad("遍历子树抛错：" + e); }

  var sig = [];   /* 参与重叠比较的元素：有文字或有背景，且真的画出来了 */
  var texts = [];

  /* --- 裁切：文字矩形超出最近「会裁」的祖先的可视区 --- */
  function checkClip(el, rec) {
    var cur = el.parentElement, guard = 0;
    while (cur && cur.nodeType === 1 && guard++ < 12) {
      var c = st(cur);
      if (c) {
        var hx = c.overflowX === "hidden" || c.overflowX === "clip";
        var hy = c.overflowY === "hidden" || c.overflowY === "clip";
        var sx = c.overflowX === "auto" || c.overflowX === "scroll";
        var sy = c.overflowY === "auto" || c.overflowY === "scroll";
        if (hx || hy || sx || sy) {
          var r = cur.getBoundingClientRect();
          /* 可视区是 padding box（border 内侧，不含滚动条宽度，容差已够用） */
          var box = {
            left: r.left + px(c.borderLeftWidth), top: r.top + px(c.borderTopWidth),
            right: r.right - px(c.borderRightWidth), bottom: r.bottom - px(c.borderBottomWidth)
          };
          var ov = {
            left: (hx || sx) ? r2(box.left - rec.rect.left) : 0,
            right: (hx || sx) ? r2(rec.rect.right - box.right) : 0,
            top: (hy || sy) ? r2(box.top - rec.rect.top) : 0,
            bottom: (hy || sy) ? r2(rec.rect.bottom - box.bottom) : 0
          };
          var worst = Math.max(ov.left, ov.right, ov.top, ov.bottom);
          if (worst > 1) {
            return {
              sel: rec.sel, cls: rec.cls, text: rec.text,
              by: sel(cur), byCls: label(cur), byOverflow: c.overflowX + "/" + c.overflowY,
              kind: (hx || hy) ? "clip" : "scroll-clip",
              beyond: ov, worst: worst
            };
          }
          return null;   /* 最近的可视容器已判定，外层不重复报 */
        }
      }
      cur = cur.parentElement;
    }
    return null;
  }

  for (var n = 0; n < nodes.length; n++) {
    var el = nodes[n];
    var c = st(el);
    if (!c) continue;                          /* 拿不到样式就跳过，不猜 */
    var vis = visible(el, c);
    if (!vis) continue;

    /* --- 溢出：只在「该轴真的会裁/会滚」时算数 --- */
    try {
      if (c.display !== "inline" && c.display !== "contents" && (el.clientWidth || el.clientHeight) && el !== bodyEl) {
        var sw = el.scrollWidth, cw = el.clientWidth, sh = el.scrollHeight, ch = el.clientHeight;
        var dx = sw - cw, dy = sh - ch;
        var clipX = (c.overflowX === "hidden" || c.overflowX === "clip") && dx > 1;
        var clipY = (c.overflowY === "hidden" || c.overflowY === "clip") && dy > 1;
        var scrX = (c.overflowX === "auto" || c.overflowX === "scroll") && dx > 1;
        var scrY = (c.overflowY === "auto" || c.overflowY === "scroll") && dy > 1;
        var visX = c.overflowX === "visible" && dx > 2;    /* 不裁，只是画到盒外（会和邻居相撞） */
        var visY = c.overflowY === "visible" && dy > 2;
        /* 纯文字块的行盒比字形墨迹矮一点（字体 ascent+descent > line-height），
           纵向只差 0.3em 以内的算「墨迹」，不是真的裁掉内容 */
        var pureText = el.children.length === 0;
        var inkY = clipY && !clipX && pureText && dy <= px(c.fontSize) * 0.3;
        var kind = (clipX || clipY) ? (inkY ? "ink" : "clip") : (scrX || scrY) ? "scroll" : (visX || visY) ? "visible" : null;
        if (kind) {
          R.overflow.push({
            sel: sel(el), cls: label(el), text: snippet(el, 20),
            scrollW: sw, clientW: cw, scrollH: sh, clientH: ch, dx: r2(dx), dy: r2(dy),
            overflowX: c.overflowX, overflowY: c.overflowY,
            axes: { x: clipX ? "clip" : scrX ? "scroll" : visX ? "visible" : null, y: clipY ? "clip" : scrY ? "scroll" : visY ? "visible" : null },
            whiteSpace: c.whiteSpace, textOverflow: c.textOverflow, fontSize: px(c.fontSize), kind: kind
          });
        }
      }
    } catch (e) { bad("溢出测量失败 " + label(el) + "：" + e); }

    var isPainted = false;
    try { isPainted = painted(el); } catch (e) { isPainted = true; }

    var kd = kindOf(el, c);
    var rect = null;
    if (kd !== "none" && isPainted) {
      try {
        var pRect = paintRect(el);
        rect = pRect;
        /* 线/标记（宽或高 < 3px）不和文字算冲突：柱子上的「现在」竖线是画法 */
        var marker = pRect.width < MARKER || pRect.height < MARKER;
        if (pRect.area > TOL_AREA && !marker) sig.push({ el: el, c: c, kind: kd, rect: pRect });
      } catch (e) { bad("可视矩形失败 " + label(el) + "：" + e); }
    }

    /* --- 文字盒：样式 + 位置 + 实际叠加背景 + 对比度 --- */
    var txt = ownText(el);
    if (!txt || !isPainted) continue;
    try {
      var fg = color(c.color);
      var bgInfo = bgLayers(el);
      var fgOnBg = fg ? over(fg, bgInfo.rgb) : null;
      var fs = px(c.fontSize);
      var fw = c.fontWeight === "bold" ? 700 : (parseInt(c.fontWeight, 10) || 400);
      var isLarge = fs >= 24 || (fs >= 18.66 && fw >= 700);
      var need = isLarge ? 3 : 4.5;
      var cr = fgOnBg ? ratio(fgOnBg, bgInfo.rgb) : null;
      var rec = {
        sel: sel(el), cls: label(el), tag: el.tagName.toLowerCase(), text: snippet(el, 20),
        fontSize: fs, fontWeight: fw, color: c.color, colorHex: fg ? hex(over(fg, PAGE_BG)) : null, colorAlpha: fg ? r2(fg.a) : null,
        bgHex: bgInfo.hex, bgChain: bgInfo.chain,
        lineHeight: r2(lineHeightPx(c)),
        whiteSpace: c.whiteSpace, display: c.display, textOverflow: c.textOverflow,
        rect: rc(el), paintRect: rect,
        clientHeight: el.clientHeight, clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth, scrollHeight: el.scrollHeight,
        decorative: decorative(txt),
        contrast: cr === null ? null : { ratio: cr, threshold: need, large: isLarge, pass: cr >= need }
      };
      R.textBoxes.push(rec);
      if (rec.decorative) {
        R.contrast.skippedDecorative.push(rec.cls + "「" + rec.text + "」");
      } else if (cr !== null) {
        R.contrast.checked++;
        if (R.contrast.minRatio === null || cr < R.contrast.minRatio) { R.contrast.minRatio = cr; R.contrast.minSel = rec.cls + "「" + rec.text + "」"; }
        if (cr < need) {
          R.contrast.failures.push({
            sel: rec.sel, cls: rec.cls, text: rec.text,
            fg: c.color, fgEff: rec.colorHex, bg: bgInfo.hex, bgChain: bgInfo.chain,
            ratio: cr, threshold: need, large: isLarge, fontSize: fs, fontWeight: fw
          });
        }
      }
      texts.push({ el: el, c: c, rec: rec });

      var clip = checkClip(el, rec);
      if (clip) R.clip.push(clip);
    } catch (e) { bad("文字盒采集失败 " + label(el) + "：" + e); }
  }

  /* --- 成对重叠：显式列出的关键对（这些都点名要比，不做标记过滤） --- */
  function collect(s) {
    var out = [];
    try {
      var found = root.querySelectorAll(s), i;
      for (i = 0; i < found.length; i++) {
        var c = st(found[i]);
        if (visible(found[i], c)) out.push({ el: found[i], c: c, rect: paintRect(found[i]), kind: kindOf(found[i], c) });
      }
    } catch (e) { bad("选择器失败 " + s + "：" + e); }
    return out;
  }
  function pairUp(left, right) {
    var out = [], i, j;
    for (i = 0; i < left.length; i++) {
      for (j = 0; j < right.length; j++) {
        var a = left[i], b = right[j];
        if (related(a.el, b.el)) continue;
        var ib = interBox(a.rect, b.rect);
        if (ib.area > TOL_AREA) {
          out.push({
            a: label(a.el), aSel: sel(a.el), aText: snippet(a.el, 20), aKind: a.kind, aRect: a.rect,
            b: label(b.el), bSel: sel(b.el), bText: snippet(b.el, 20), bKind: b.kind, bRect: b.rect,
            area: ib.area, overBox: { width: ib.w, height: ib.h }
          });
        }
      }
    }
    return out;
  }
  try {
    var pi, fi;
    for (pi = 0; pi < PAIRS.length; pi++) {
      var found2 = pairUp(collect(PAIRS[pi][0]), collect(PAIRS[pi][1]));
      for (fi = 0; fi < found2.length; fi++) {
        found2[fi].pair = PAIRS[pi][0] + " × " + PAIRS[pi][1];
        R.overlap.pair.push(found2[fi]);
      }
    }
  } catch (e) { bad("关键对重叠失败：" + e); }

  /* --- 成对重叠：容器内部各子项之间（summary 条、seg 一行） --- */
  try {
    var si, sj, sk, x, y;
    for (si = 0; si < SCOPES.length; si++) {
      var scopes = root.querySelectorAll(SCOPES[si]);
      for (sj = 0; sj < scopes.length; sj++) {
        var scope = scopes[sj], inner = [];
        for (sk = 0; sk < sig.length; sk++) if (scope.contains(sig[sk].el) && sig[sk].el !== scope) inner.push(sig[sk]);
        for (x = 0; x < inner.length; x++) {
          for (y = x + 1; y < inner.length; y++) {
            if (related(inner[x].el, inner[y].el)) continue;
            var ibx = interBox(inner[x].rect, inner[y].rect);
            if (ibx.area > TOL_AREA) {
              R.overlap.scoped.push({
                scope: SCOPES[si] + " #" + (sj + 1),
                a: label(inner[x].el), aSel: sel(inner[x].el), aText: snippet(inner[x].el, 20), aKind: inner[x].kind, aRect: inner[x].rect,
                b: label(inner[y].el), bSel: sel(inner[y].el), bText: snippet(inner[y].el, 20), bKind: inner[y].kind, bRect: inner[y].rect,
                area: ibx.area, overBox: { width: ibx.w, height: ibx.h }
              });
            }
          }
        }
      }
    }
  } catch (e) { bad("容器内子项重叠失败：" + e); }

  /* --- 成对重叠：两段文字互相压住（最可信的一类，纯容器不参与） --- */
  try {
    var leaves = [], ti, la, lb;
    for (ti = 0; ti < texts.length; ti++) {
      if (texts[ti].el.children.length !== 0) continue;
      if (!texts[ti].rec.paintRect || texts[ti].rec.paintRect.area <= TOL_AREA) continue;
      leaves.push(texts[ti]);
    }
    for (la = 0; la < leaves.length; la++) {
      for (lb = la + 1; lb < leaves.length; lb++) {
        if (related(leaves[la].el, leaves[lb].el)) continue;
        var ib2 = interBox(leaves[la].rec.paintRect, leaves[lb].rec.paintRect);
        if (ib2.area > TOL_AREA) {
          R.overlap.textPairs.push({
            a: leaves[la].rec.cls, aText: leaves[la].rec.text, aRect: leaves[la].rec.paintRect,
            b: leaves[lb].rec.cls, bText: leaves[lb].rec.text, bRect: leaves[lb].rec.paintRect,
            area: ib2.area, overBox: { width: ib2.w, height: ib2.h }
          });
        }
      }
    }
  } catch (e) { bad("文字互相压住检测失败：" + e); }

  /* --- 行数：nowrap / flex 上高度比没有折行含义，只报宽度被挤压 --- */
  try {
    var li, hi;
    for (li = 0; li < LINE_TARGETS.length; li++) {
      var t = LINE_TARGETS[li], hit = root.querySelectorAll(t.sel);
      if (!hit.length) { R.lineCount.push({ sel: t.sel, found: false, max: t.max, sev: t.sev }); continue; }
      for (hi = 0; hi < hit.length; hi++) {
        var e2 = hit[hi], c2 = st(e2);
        if (!c2 || !visible(e2, c2)) {
          R.lineCount.push({ sel: t.sel, found: true, visible: false, max: t.max, sev: t.sev, cls: label(e2) });
          continue;
        }
        var lh = lineHeightPx(c2);
        var noWrap = c2.whiteSpace === "nowrap" || c2.display.indexOf("flex") === 0;
        R.lineCount.push({
          sel: t.sel, found: true, visible: true, cls: label(e2), text: snippet(e2, 24),
          max: t.max, sev: t.sev, display: c2.display, whiteSpace: c2.whiteSpace,
          mode: noWrap ? "nowrap" : "wrap",
          lineHeight: r2(lh), clientHeight: e2.clientHeight,
          lines: lh > 0 ? r2(e2.clientHeight / lh) : null,
          clientWidth: e2.clientWidth, scrollWidth: e2.scrollWidth,
          squeezed: e2.scrollWidth > e2.clientWidth + 1
        });
      }
    }
  } catch (e) { bad("行数统计失败：" + e); }

  /* --- 字号阶梯：所有字号归堆，阶梯外的单独列出（改版先看这里） --- */
  try {
    var buckets = {}, order = [], bi, oi, gi, ladder = [28, 25, 21, 17, 15];
    for (bi = 0; bi < R.textBoxes.length; bi++) {
      var tb = R.textBoxes[bi], key = String(r2(tb.fontSize));
      if (!buckets[key]) { buckets[key] = { px: r2(tb.fontSize), count: 0, samples: [] }; order.push(key); }
      buckets[key].count++;
      if (buckets[key].samples.length < 4 && buckets[key].samples.indexOf(tb.cls) < 0) buckets[key].samples.push(tb.cls);
    }
    order.sort(function (a, b) { return parseFloat(b) - parseFloat(a); });
    for (oi = 0; oi < order.length; oi++) {
      var lv = buckets[order[oi]];
      lv.onLadder = false;
      for (gi = 0; gi < ladder.length; gi++) if (Math.abs(lv.px - ladder[gi]) <= 0.6) { lv.onLadder = true; break; }
      R.fontLadder.levels.push(lv);
      if (!lv.onLadder) R.fontLadder.offLadder.push(lv);
    }
  } catch (e) { bad("字号阶梯统计失败：" + e); }

  var pre = document.createElement("pre");
  pre.id = "__audit";
  var text = "";
  try {
    text = JSON.stringify(R);
    var bs = String.fromCharCode(92);
    text = text.split("<").join(bs + "u003c").split(">").join(bs + "u003e").split("&").join(bs + "u0026");
  } catch (e) {
    text = "{\"errors\":[\"JSON.stringify 失败\"]}";
  }
  pre.textContent = text;
  pre.style.position = "absolute";
  pre.style.left = "-99999px";
  pre.style.top = "0";
  pre.style.whiteSpace = "pre";
  document.body.appendChild(pre);
})();
`;

/* ============================ 3. 无头 Edge ============================ */

function readText(file) {
  try { return fs.readFileSync(file, "utf8"); } catch (e) { return ""; }
}

function unescapeHtml(s) {
  return String(s)
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
}

/** 从 --dump-dom 的 HTML 里抠 #__audit 的 JSON；stdout 混进别的东西也能容错 */
function extractAudit(dom) {
  if (!dom || !dom.length) return { ok: false, why: "stdout 为空" };
  const m = dom.match(/<pre[^>]*\bid\s*=\s*["']__audit["'][^>]*>([\s\S]*?)<\/pre>/i);
  if (!m) return { ok: false, why: "DOM 里没有 <pre id=\"__audit\">（注入脚本可能没执行）" };
  const text = unescapeHtml(m[1]).trim();
  if (!text) return { ok: false, why: "#__audit 内容为空" };
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch (e) {
    const from = text.indexOf("{"), to = text.lastIndexOf("}");
    if (from >= 0 && to > from) {
      try { return { ok: true, data: JSON.parse(text.slice(from, to + 1)) }; } catch (e2) { /* 落到下面 */ }
    }
    return { ok: false, why: "JSON 解析失败（" + String(e.message || e) + "），前 120 字符：" + text.slice(0, 120) };
  }
}

function sleepSync(ms) {
  const sab = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(sab), 0, 0, ms);
}

/**
 * 为什么把 Edge 的 stdout 重定向到文件而不是走管道：Windows 上 msedge.exe 是启动器，
 * 走管道时父进程常常立刻拿到空输出（浏览器进程在别处跑），重定向到文件拿得稳。
 */
function runEdgeOnce(htmlPath) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "class-rain-edge-"));
  const outFile = path.join(work, "dom.txt");
  const errFile = path.join(work, "edge.err.txt");
  const ofd = fs.openSync(outFile, "w");
  const efd = fs.openSync(errFile, "w");
  const args = EDGE_ARGS_BASE.concat([
    "--window-size=" + CAL.winW + "," + CAL.winH,
    "--user-data-dir=" + path.join(work, "profile"),
    "--dump-dom",
    pathToFileURL(htmlPath).href,
  ]);
  let res = null;
  try {
    res = spawnSync(EDGE, args, { stdio: ["ignore", ofd, efd], windowsHide: true, timeout: 90000 });
  } catch (e) {
    res = { error: e };
  } finally {
    [ofd, efd].forEach((fd) => { try { fs.closeSync(fd); } catch (e) { /* 已关 */ } });
  }
  const dom = readText(outFile);
  const errTail = readText(errFile).split(/\r?\n/).filter(Boolean).slice(-2).join(" | ").slice(0, 300);
  const got = extractAudit(dom);
  try { fs.rmSync(work, { recursive: true, force: true }); } catch (e) { /* 清不掉临时目录不影响结果 */ }
  return {
    status: res && res.status,
    signal: res && res.signal,
    error: res && res.error ? String(res.error.message || res.error) : null,
    domBytes: dom.length,
    errTail,
    ...got,
  };
}

function runEdge(htmlPath, attempts) {
  const log = [];
  for (let i = 1; i <= attempts; i++) {
    const r = runEdgeOnce(htmlPath);
    log.push({ attempt: i, ok: r.ok, status: r.status, signal: r.signal, error: r.error, domBytes: r.domBytes, why: r.why || null, errTail: r.errTail });
    if (r.ok) return { ok: true, data: r.data, log };
    /* Edge 首启慢 / 偶发空白都要重试；间隔递增，避免和上次的个人资料目录抢占 */
    if (i < attempts) sleepSync(1200 * i);
  }
  return { ok: false, log };
}

/* ============================ 4. 注入与跑一次 ============================ */

function buildAuditCopy(raw) {
  const inject = "\n<script>\n" + PROBE + "\n</script>\n";
  const idx = raw.toLowerCase().lastIndexOf("</body>");
  return idx >= 0 ? raw.slice(0, idx) + inject + raw.slice(idx) : raw + inject;
}

function auditFile(file, verbose) {
  const out = { file, name: path.basename(file), static: null, probe: null, findings: [], edgeLog: null, error: null };
  let raw = "";
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch (e) {
    out.error = "读不到文件：" + String(e.message || e);
    return out;
  }
  out.static = scanSource(raw);

  const copyDir = fs.mkdtempSync(path.join(os.tmpdir(), "class-rain-audit-"));
  const copyPath = path.join(copyDir, "audit-copy-" + out.name.replace(/[^\w.\u4e00-\u9fa5-]/g, "_"));
  fs.writeFileSync(copyPath, buildAuditCopy(raw), "utf8");
  out.copyPath = copyPath;

  let run = runEdge(copyPath, 3);
  /* 视口标定：无头窗口报的是窗口尺寸，内容区被窗口边框吃掉时按差值补上再跑一次 */
  if (run.ok && !CAL.done) {
    const vw = run.data.viewport.innerWidth, vh = run.data.viewport.innerHeight;
    if (vw !== VIEW.width || vh !== VIEW.height) {
      CAL.winW = Math.max(320, CAL.winW + (VIEW.width - vw));
      CAL.winH = Math.max(320, CAL.winH + (VIEW.height - vh));
      process.stdout.write("  · 视口标定：无头窗口边框占了 " + (VIEW.width - vw) + "×" + (VIEW.height - vh) +
        "px（实测内容区 " + vw + "×" + vh + "），窗口尺寸改为 " + CAL.winW + "×" + CAL.winH + " 重跑\n");
      run = runEdge(copyPath, 3);
    }
    CAL.done = true;
  }
  out.edgeLog = run.log;
  if (!run.ok) {
    out.error = "无头 Edge 三次都没拿到 #__audit：" + JSON.stringify(run.log.slice(-1));
    return out;
  }
  out.probe = run.data;
  if (verbose) process.stdout.write("  · Edge 尝试 " + run.log.length + " 次，最后一次 DOM " + run.log[run.log.length - 1].domBytes + " 字节\n");
  return out;
}

/* ============================ 5. 判定 ============================ */

function fmt(n) { return typeof n === "number" ? String(Math.round(n * 100) / 100) : String(n); }

function buildFindings(one) {
  const F = [];
  const add = (level, id, title, evidence) => F.push({ level, id, title, evidence });

  if (one.error) { add("ERROR", "run", "审计没跑通", one.error); return F; }

  const S = one.static, P = one.probe;
  add("PASS", "meta", "审计对象", one.file + " · " + S.bytes + " 字节 · 副本（临时目录）" + one.copyPath);

  /* 红线：原文件是否干净 */
  if (S.scriptFree) {
    add("PASS", "source-redline", "原文件无脚本痕迹",
      "无 <script> / 无 on*= 内联事件 / 无 javascript: / 无 iframe|object|embed / 无 meta refresh；style= 属性 " + S.styleAttrCount + " 处（允许，不属于脚本）");
  } else {
    add("FAIL", "source-redline", "原文件含脚本痕迹", S.redlineHits.map((h) => h.kind + "×" + h.count + "「" + h.sample + "」").join("；"));
  }

  const errs = (P.errors || []).filter(Boolean);
  if (errs.length) add("WARN", "probe-errors", "采集期报错 " + errs.length + " 条", errs.slice(0, 6).join("；"));
  /* 必存选择器缺失是「版式改了」的信号，不是验收失败：降为 WARN 提醒同步更新本文件。
     （2026-12-19 起曾是 ERROR，当时为了防止审计静默 PASS；现在退出码只看公告栏红线。） */
  const missing = P.missing || [];
  if (missing.length) add("WARN", "critical-missing", "审计基准选择器缺失 " + missing.length + " 个（版式已改？请更新 REQUIRED_SELECTORS）", missing.join("、"));

  /* 视口 / 面板框 */
  const vp = P.viewport, pn = P.panel, pr = pn.rect;
  const vpOk = vp.innerWidth === VIEW.width && vp.innerHeight === VIEW.height;
  add(vpOk ? "PASS" : "WARN", "viewport", vpOk ? "渲染视口与真机一致" : "渲染视口与真机不一致（结果仅供参考）",
    vp.innerWidth + "×" + vp.innerHeight + " CSS px（目标 " + VIEW.width + "×" + VIEW.height + "）· dpr " + vp.devicePixelRatio +
    " · 文档 client " + vp.docClientWidth + "×" + vp.docClientHeight);

  const panelEv = "#cr-panel " + fmt(pr.width) + "×" + fmt(pr.height) +
    " · left " + fmt(pr.left) + " / top " + fmt(pr.top) + " / right " + fmt(pr.right) + " / bottom " + fmt(pr.bottom) +
    " · 四边余量 " + fmt(pn.margin.left) + "/" + fmt(pn.margin.top) + "/" + fmt(pn.margin.right) + "/" + fmt(pn.margin.bottom) +
    " · 期望 85vw×85vh = " + fmt(pn.expected85.width) + "×" + fmt(pn.expected85.height) +
    " · font-size " + pn.cssFontSize + " · 圆角 " + pn.cssBorderRadius + " · overflow " + pn.overflowX + "/" + pn.overflowY;
  add(pn.insideViewport ? "PASS" : "FAIL", "panel-bounds", pn.insideViewport ? "面板完整落在视口内" : "面板超出视口", panelEv);

  /* .crp-body 是否出现滚动（内容超出面板） */
  const bs = P.bodyScroll || {};
  if (!bs.found) {
    add("WARN", "body-scroll", ".crp-body 不存在", "选择器 .crp-body 未命中（版式已改？请更新 REQUIRED_SELECTORS）；本次无法判断内容是否溢出");
  } else if (bs.dy > TOL.overflow) {
    add("FAIL", "body-scroll", ".crp-body 出现纵向滚动（内容超出面板高度）",
      ".crp-body scrollHeight " + fmt(bs.scrollHeight) + " > clientHeight " + fmt(bs.clientHeight) + "（+" + fmt(bs.dy) +
      "px 需要滚动）· overflow " + bs.overflowX + "/" + bs.overflowY + " · 盒 " + fmt(bs.rect.width) + "×" + fmt(bs.rect.height) +
      " · 内边距 " + bs.paddings);
  } else {
    add("PASS", "body-scroll", ".crp-body 无滚动，内容装得下",
      "scrollHeight " + fmt(bs.scrollHeight) + " vs clientHeight " + fmt(bs.clientHeight) + "（差 " + fmt(bs.dy) + "px）");
  }

  /* 溢出：只认「该轴真的会裁/会滚」，overflow:visible 的超差只作提示 */
  const ov = P.overflow || [];
  const hard = ov.filter((o) => o.kind === "clip");
  const scrollOv = ov.filter((o) => o.kind === "scroll");
  const visOv = ov.filter((o) => o.kind === "visible");
  const inkOv = ov.filter((o) => o.kind === "ink");
  const describe = (o) => o.cls + " · scrollW " + o.scrollW + "/clientW " + o.clientW + "（+" + fmt(o.dx) + "）· scrollH " +
    o.scrollH + "/clientH " + o.clientH + "（+" + fmt(o.dy) + "）· overflow " + o.overflowX + "/" + o.overflowY +
    " · 字号 " + fmt(o.fontSize) + "px · 文本「" + o.text + "」";
  if (!hard.length) {
    add("PASS", "overflow", "没有文字被容器裁掉", "子树内没有 overflow:hidden/clip 的盒子出现 scrollW/H 超差");
  }
  for (const o of hard.slice(0, 6)) add("FAIL", "overflow", "溢出被裁（overflow:hidden 且内容更大）", describe(o));
  if (hard.length > 6) add("FAIL", "overflow", "溢出被裁：另有 " + (hard.length - 6) + " 处", "完整清单见 JSON 的 pages[].probe.overflow");
  for (const o of scrollOv.slice(0, 4)) add("WARN", "overflow", "滚动容器内容超出（要滚才看全）", describe(o));
  for (const o of visOv.slice(0, 6)) {
    add("WARN", "overflow", "内容画到盒外（overflow:visible 不裁，可能与邻居相撞）", describe(o));
  }
  if (visOv.length > 6) add("WARN", "overflow", "画到盒外：另有 " + (visOv.length - 6) + " 处", "完整清单见 JSON");
  for (const o of inkOv.slice(0, 4)) {
    add("WARN", "overflow", "字体墨迹高出盒高（行盒比字形墨迹矮，通常看不出裁切）", describe(o));
  }

  /* 裁切：超出 overflow:hidden 可滚容器的，按容器归并（同一容器只报一条） */
  const cl = P.clip || [];
  const byClip = new Map();
  for (const c of cl) {
    const key = c.kind + "|" + c.byCls;
    if (!byClip.has(key)) byClip.set(key, []);
    byClip.get(key).push(c);
  }
  if (!byClip.size) {
    add("PASS", "clip", "无文字被裁切", "所有文字矩形都在最近的可视容器内（容差 1px）");
  }
  for (const [key, items] of byClip) {
    const kind = key.split("|")[0];
    const worst = items.reduce((a, b) => (a.worst >= b.worst ? a : b));
    const lv = kind === "clip" ? "FAIL" : "WARN";
    add(lv, "clip", (kind === "clip" ? "文字被 overflow:hidden 切掉" : "文字落到可滚动容器可视区之外") + "：" + worst.byCls +
      "（" + items.length + " 处）",
      items.slice(0, 3).map((c) => c.cls + "「" + c.text + "」超出 " + fmt(c.worst) + "px（左 " + fmt(c.beyond.left) + " / 上 " + fmt(c.beyond.top) +
        " / 右 " + fmt(c.beyond.right) + " / 下 " + fmt(c.beyond.bottom) + "）").join("；") +
      (items.length > 3 ? "；…共 " + items.length + " 处，完整清单见 JSON" : "") + " · 容器 overflow " + worst.byOverflow);
  }

  /* 重叠：按相交面积分档，小于 20px² 只算擦边（WARN） */
  const lvArea = (a) => (a >= TOL.areaHard ? "FAIL" : "WARN");
  const O = P.overlap || { pair: [], scoped: [], textPairs: [] };
  if (!O.pair.length) {
    add("PASS", "overlap-pair", "点名要比的关键成对元素都不相交",
      [".crp-peak×.crp-nowline", ".crp-peak×.crp-nowpill", ".crp-bandlbl×.crp-nowpill", ".crp-ylab×.crp-cols", ".crp-chip×.crp-date", ".crp-credit×.crp-actions"].join("、") + "（相交面积 ≤ 0.5px²）");
  }
  for (const o of O.pair) {
    const boxy = o.aKind === "none" || o.bKind === "none";
    add(boxy ? "WARN" : lvArea(o.area), "overlap-pair", "关键成对元素相交" + (boxy ? "（一侧是无背景的纯布局容器，仅供参考）" : "") + "：" + o.pair,
      o.a + "⟨" + o.aKind + "⟩「" + o.aText + "」× " + o.b + "⟨" + o.bKind + "⟩「" + o.bText + "」· 相交 " + fmt(o.area) + "px²" +
      (o.overBox ? "（重叠 " + fmt(o.overBox.width) + "×" + fmt(o.overBox.height) + "）" : "") +
      " · A " + fmt(o.aRect.left) + "," + fmt(o.aRect.top) + " " + fmt(o.aRect.width) + "×" + fmt(o.aRect.height) +
      " · B " + fmt(o.bRect.left) + "," + fmt(o.bRect.top) + " " + fmt(o.bRect.width) + "×" + fmt(o.bRect.height));
  }
  if (!O.scoped.length) {
    add("PASS", "overlap-scoped", "同一条/同一行内的子项互不重叠", "已比 .crp-strip 与 .crp-seg .r1 内所有有文字或有背景的子项（线状标记除外）");
  }
  for (const o of O.scoped.slice(0, 8)) {
    add(lvArea(o.area), "overlap-scoped", "同一行/同一条内子项挤在一起",
      o.scope + " · " + o.a + "⟨" + o.aKind + "⟩「" + o.aText + "」× " + o.b + "⟨" + o.bKind + "⟩「" + o.bText + "」· 相交 " + fmt(o.area) + "px²" +
      (o.overBox ? "（重叠 " + fmt(o.overBox.width) + "×" + fmt(o.overBox.height) + "）" : ""));
  }
  if (!O.textPairs.length) {
    add("PASS", "overlap-text", "没有两段文字互相压住", "面板内所有纯文字叶子节点两两不相交（已排除收起内容与滚动到可视区外的部分）");
  }
  for (const o of O.textPairs.slice(0, 8)) {
    add(lvArea(o.area), "overlap-text", "两段文字互相压住",
      o.a + "「" + o.aText + "」× " + o.b + "「" + o.bText + "」· 相交 " + fmt(o.area) + "px² · A " + fmt(o.aRect.left) + "," + fmt(o.aRect.top) +
      " " + fmt(o.aRect.width) + "×" + fmt(o.aRect.height) + " · B " + fmt(o.bRect.left) + "," + fmt(o.bRect.top) + " " + fmt(o.bRect.width) + "×" + fmt(o.bRect.height) +
      (o.overBox ? " · 重叠 " + fmt(o.overBox.width) + "×" + fmt(o.overBox.height) : ""));
  }
  if (O.textPairs.length > 8) add("FAIL", "overlap-text", "另有 " + (O.textPairs.length - 8) + " 对文字相交", "完整清单见 JSON 的 pages[].probe.overlap.textPairs");

  /* 对比度 */
  const ct = P.contrast || { checked: 0, failures: [], minRatio: null, skippedDecorative: [] };
  const skipTxt = (ct.skippedDecorative || []).length ? "（另跳过 " + ct.skippedDecorative.length + " 个纯标点分隔符：" + ct.skippedDecorative.slice(0, 3).join("、") + "）" : "";
  if (!ct.checked) {
    add("WARN", "contrast", "没有可测的文字元素", "textBoxes 为空，对比度无法评估");
  } else if (!ct.failures.length) {
    add("PASS", "contrast", "文字对比度全部达标",
      ct.checked + " 个文字元素全部 ≥ 阈值（正文 4.5:1 / 大字 3:1）· 最低 " + fmt(ct.minRatio) + ":1（" + ct.minSel + "）" + skipTxt);
  } else {
    for (const f of ct.failures) {
      add("FAIL", "contrast", "对比度不足：" + fmt(f.ratio) + ":1 < " + f.threshold + "（" + fmt(f.fontSize) + "px/" + f.fontWeight + "）",
        f.cls + "「" + f.text + "」前景 " + f.fgEff + "（" + f.fg + "）· 实际叠加背景 " + f.bg + " · 背景链 " + f.bgChain + " · 需求 " + f.threshold + ":1");
    }
    add(ct.failures.length ? "FAIL" : "PASS", "contrast", "对比度汇总",
      ct.failures.length + "/" + ct.checked + " 项不达标 · 最低 " + fmt(ct.minRatio) + ":1（" + ct.minSel + "）" + skipTxt);
  }

  /* 行数 */
  const lc = P.lineCount || [];
  for (const l of lc) {
    if (!l.found) { add("WARN", "line-count", "行数目标元素不存在：" + l.sel, "选择器 " + l.sel + " 未命中（版式已改？改完请更新本文件的 LINE_TARGETS）"); continue; }
    if (l.visible === false) { add("WARN", "line-count", "行数目标元素不可见：" + l.sel, l.cls + " 不可见，无法量行数"); continue; }
    const ev = l.cls + "「" + l.text + "」lineHeight " + fmt(l.lineHeight) + " · clientHeight " + l.clientHeight + " → " +
      fmt(l.lines) + " 行（上限 " + l.max + "）· " + l.mode + " · clientW " + l.clientWidth + " / scrollW " + l.scrollWidth;
    if (l.mode === "wrap" && l.lines !== null && l.lines > l.max + 0.2) add(l.sev, "line-count", "折行超出预期：" + l.sel, ev);
    else if (l.mode === "nowrap" && l.squeezed) add("WARN", "line-count", "nowrap 元素内容宽于盒宽（被挤压/切掉）：" + l.sel, ev);
    else add("PASS", "line-count", "行数符合预期：" + l.sel, ev);
  }

  /* 字号阶梯 */
  const fl = P.fontLadder || { levels: [], offLadder: [] };
  if (fl.base !== null && Math.abs(fl.base - PANEL_BASE_FONT) > 0.05) {
    add("WARN", "font-base", "面板基准字号不是 20.25px", "#cr-panel font-size = " + fl.base + "px（期望 " + PANEL_BASE_FONT + "px）");
  }
  const hist = fl.levels.map((l) => fmt(l.px) + "px×" + l.count + (l.onLadder ? "" : "（阶梯外）")).join(" · ");
  if (!fl.offLadder.length) {
    add("PASS", "font-ladder", "字号全部落在五级阶梯内", "阶梯 " + FONT_LADDER.join("/") + "px · 实测分布 " + hist);
  } else {
    add("WARN", "font-ladder", "存在阶梯外字号 " + fl.offLadder.length + " 档",
      fl.offLadder.map((l) => fmt(l.px) + "px（" + l.count + " 处：" + l.samples.join("、") + "）").join("；") +
      " · 全部分布 " + hist + " · 阶梯 " + FONT_LADDER.join("/") + "px");
  }

  return F;
}

/* ============================ 6. 输出 ============================ */

function tag(level) {
  return level === "FAIL" ? "[FAIL]" : level === "WARN" ? "[WARN]" : level === "ERROR" ? "[ ERR]" : "[PASS]";
}

function printReport(one, findings) {
  const counts = { PASS: 0, WARN: 0, FAIL: 0, ERROR: 0 };
  for (const f of findings) counts[f.level] = (counts[f.level] || 0) + 1;
  process.stdout.write("\n=== " + one.name + " ===\n");
  for (const f of findings) {
    process.stdout.write("  " + tag(f.level) + " " + f.title + "\n");
    if (f.evidence) process.stdout.write("         证据：" + f.evidence + "\n");
  }
  process.stdout.write("  ---- PASS " + counts.PASS + " / WARN " + counts.WARN + " / FAIL " + counts.FAIL + (counts.ERROR ? " / ERROR " + counts.ERROR : "") + "\n");
  return counts;
}

function main() {
  const args = process.argv.slice(2).filter((a) => a !== "");
  let files = [];
  for (const a of args) {
    if (a.startsWith("--browser=")) { EDGE = a.slice("--browser=".length); continue; }
    files.push(path.resolve(a));
  }
  const explicitFiles = files.length > 0;
  if (!explicitFiles) files = DEFAULT_FILES;
  const verbose = process.env.AUDIT_VERBOSE === "1";

  process.stdout.write("class-rain 展开页排版审计 · 目标视口 " + VIEW.width + "×" + VIEW.height + " · " + new Date().toISOString() + "\n");

  if (!explicitFiles && process.env.AUDIT_NO_REGEN !== "1") {
    const regen = spawnSync(process.execPath, [path.join(__dirname, "preview-panel.js"), "--fixture"], { encoding: "utf8" });
    if (regen.status !== 0) {
      process.stdout.write("[ ERR] 用当前代码 + 固定 fixture 重新生成预览失败：\n" + String(regen.stderr || regen.stdout || "").slice(-500) + "\n");
      process.exit(2);
    }
    process.stdout.write("已用当前代码 + 固定 fixture 重新生成 预览产物/展开页-*.html\n");
  }

  if (!fs.existsSync(EDGE)) {
    process.stdout.write("[ ERR] 找不到浏览器：" + EDGE + "\n");
    process.stdout.write("       用环境变量 AUDIT_BROWSER 或 --browser=<可执行文件路径> 指定 Edge/Chromium。\n");
    process.exit(2);
  }

  const report = { generatedAt: new Date().toISOString(), edge: EDGE, viewport: VIEW, fontLadder: FONT_LADDER, limits: LIMITS, pages: [] };
  let fail = 0, error = 0;

  for (const file of files) {
    if (!fs.existsSync(file)) {
      error++;
      report.pages.push({ file, findings: [{ level: "ERROR", id: "missing", title: "文件不存在", evidence: file }], static: null, probe: null });
      process.stdout.write("\n=== " + path.basename(file) + " ===\n  [ ERR] 文件不存在：" + file + "\n");
      continue;
    }
    process.stdout.write("\n--- 审计 " + path.basename(file) + " ---\n");
    const one = auditFile(file, verbose);
    const findings = buildFindings(one);
    const counts = printReport(one, findings);
    fail += counts.FAIL;
    error += counts.ERROR;
    report.pages.push({ file: one.file, name: one.name, copyPath: one.copyPath, static: one.static, probe: one.probe, findings, edgeLog: one.edgeLog });
  }

  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "class-rain-audit-report-"));
  const outFile = path.join(outDir, "audit-panel-report.json");
  try {
    fs.writeFileSync(outFile, JSON.stringify(report, null, 2), "utf8");
  } catch (e) {
    process.stdout.write("\n完整 JSON 写入失败：" + String(e.message || e) + "\n");
  }

  process.stdout.write("\n完整 JSON：" + outFile + "\n");
  process.stdout.write("已知局限：\n" + LIMITS.map((l) => "  - " + l).join("\n") + "\n");
  process.stdout.write("\n结论：" + (fail || error ? "FAIL " + fail + " 项" + (error ? " · ERROR " + error + " 项" : "") : "全部 PASS") + "\n");
  process.exit(fail || error ? 1 : 0);
}

main();
