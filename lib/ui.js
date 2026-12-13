"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const C = require("./core.js");
const AL = require("./alarm.js");
const W = require("./wording.js");
const BAR_ID = "cr-bar";
const PANEL_ID = "cr-panel";
/* 校名用普通字体写死在此，不读任何学校图片资源 */
const SCHOOL_TEXT = ""; //"海口市第四中学";
/* 页脚要写明「这次用的是哪个模型」。
   缓存里存的是接口的模型 id（ecmwf_ifs025 这种），这里翻成人能读的名字，
   别把下划线 id 直接甩到公告栏上。表里没有的 id 原样显示，不吞掉信息。 */
const MODEL_NAMES = {
    ecmwf_ifs025: "ECMWF IFS",
    ecmwf_ifs04: "ECMWF IFS",
    best_match: "自动择优",
    icon_seamless: "DWD ICON",
    gfs_seamless: "NOAA GFS",
    jma_seamless: "JMA GSM",
    gem_global: "加拿大 GEM",
};
function modelLabel(id) {
    const k = String(id || "").trim();
    if (!k)
        return "";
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
const BANNER_BG = {
    "#c43636": "#f9cfcf", "#a85000": "#fadcc2", "#2465d6": "#d9e6f8",
    "#946000": "#f8e5ae", "#117a52": "#d2eee1",
};
/* 图标数据在 lib/svgs.ts（bootstrap-icons 的 path 数据与选图规则都在那边） */
const svgs_1 = require("./svgs");
/** 横幅胶囊文字：与原程序 _banner_icon_label 一致（图标部分已改由 weatherIconOf 负责） */
function bannerIcon(accent) {
    if (accent === COL.red)
        return ["☔", "要带伞"];
    if (accent === COL.orange)
        return ["☔", "记得带伞"];
    if (accent === COL.blue)
        return ["☂", "伞备用"];
    if (accent === COL.yellow)
        return ["☁", "留意"];
    if (accent === COL.green)
        return ["☀", "不用带伞"];
    return ["☂", "伞备用"];
}
function esc(s) {
    return String(s === null || s === undefined ? "" : s)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function tintFor(accent) {
    switch (accent) {
        case "#c43636": return "#fbe4e4";
        case "#a85000": return "#faeee1";
        case "#2465d6": return "#e6effb";
        case "#946000": return "#fbf1d8";
        case "#117a52": return "#e2f4ec";
        default: return "#eef3fb";
    }
}
/** 北京时间文本：12月03日 22:41 */
function beijingText() {
    const d = new Date();
    const p = function (n) { return String(n).padStart(2, "0"); };
    return (d.getMonth() + 1) + "月" + p(d.getDate()) + "日 " + p(d.getHours()) + ":" + p(d.getMinutes());
}
function dateLabel(key) {
    if (!key)
        return "";
    const p = key.split("-").map(Number);
    const wk = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return p[1] + "月" + String(p[2]).padStart(2, "0") + "日 " + wk[dt.getUTCDay()];
}
/** 把 px 换成 em：面板整体随窗口宽度等比缩放（1em = 16px 设计基准） */
function pxToEm(css) {
    return css.replace(/(-?\d+(?:\.\d+)?)px/g, function (m, num) {
        const v = parseFloat(num);
        if (v === 0)
            return "0";
        const em = Math.round((v / 16) * 10000) / 10000;
        return String(em).replace(/\.?0+$/, "") + "em";
    });
}
/* 动效：全 app 只用两条曲线 + 两个时长
 * --cr-ease       快起慢收 cubic-bezier(.2,.8,.25,1)：入场 / 卡片错峰
 * --cr-ease-press 按压专用 cubic-bezier(.3,.7,.4,1)：120ms，不拖手感
 * 入场 380ms；按压 120ms 不变。
 * 只用 opacity / transform → 走合成层，不触发重排与重绘（弱机友好）。
 * 依据 motion.md › Providing feedback「Aim for brevity and precision」
 *      accessibility.md › Cognitive「Tightening animation springs to reduce bounce effects」
 *      motion.md › Providing feedback「Let people cancel motion」→ 总时长 < 500ms */
const MOTION_CSS = [
    "#cr-panel{--cr-ease:cubic-bezier(.2,.8,.25,1);--cr-ease-press:cubic-bezier(.3,.7,.4,1);--cr-dur:380ms;--cr-dur-fast:120ms}",
    "@keyframes cr-in{from{opacity:0;transform:translateY(0.5em)}to{opacity:1;transform:none}}",
    /* ②面板专用关键帧：必须带着 translate(-50%,-50%)，否则动画会用 transform:none 覆盖居中 */
    "@keyframes cr-panel-in{from{opacity:0;transform:translate(-50%,-50%) translateY(0.6em)}to{opacity:1;transform:translate(-50%,-50%)}}",
    "#cr-panel{animation:cr-panel-in var(--cr-dur) var(--cr-ease) both}",
    "#cr-panel .crp-banner{animation:cr-in var(--cr-dur) var(--cr-ease) both}",
    "#cr-panel .crp-card{animation:cr-in var(--cr-dur) var(--cr-ease) 60ms both}",
    "#cr-panel .crp-strip{animation:cr-in var(--cr-dur) var(--cr-ease) 120ms both}",
    "#cr-panel .crp-alarm{animation:cr-in var(--cr-dur) var(--cr-ease) 120ms both}",
    "#cr-panel .crp-close,#cr-panel .crp-infobtn,#cr-panel .crp-strip .sb,#cr-panel .crp-x{transition:transform var(--cr-dur-fast) var(--cr-ease-press)}",
    "@media (prefers-reduced-motion:reduce){#cr-panel,#cr-panel *{animation:none!important;transition:none!important}}",
].join("\n");
function panelCss() {
    /* 基准 18px → 20.25px（=18×1.125），整页等比放大一档。
       这条必须放在 pxToEm() 之后：pxToEm 把源里的 px 折成 em（按 16px 基准），
       这里再把面板根字号钉成固定 px，1em = 20.25px 才稳定，不随窗口变化。
       内部一律 em，改这一处即整页缩放；#cr-info 仍固定 16px。 */
    return pxToEm(panelCssRaw()) + "\n#cr-panel{font-size:20.25px}\n#cr-info{font-size:16px}\n" + MOTION_CSS;
}
/* ------------------------------------------------------------------ 浮动按钮（原摘要条）
 *
 * 从底部整条改成「右上角浮动按钮」，浮在公告页「公告栏」大字右边。
 * 内容只保留两样：天气图标 + 结论级别词，时段用一行小字。固定浅蓝基色，不再跟雨情变色。
 * 实测空间：页头 768×114，「公告栏」标题右边缘 x=492，右侧可用 276×114。
 * 本按钮 200×88，右 14 / 上 13 —— 与图标(276~324)、标题(338~492) 均不重叠。
 * 不位移 body、不改 padding，靠 z-index 浮在公告内容之上。
 */
function barCss(cfg) {
    const w = cfg.barWidth || 240;
    const h = cfg.barHeight || 68;
    const p = "#" + BAR_ID;
    return [
        /* 原来 top:21px 离「公告栏」大字只有 7~10px，往下挪到 30px */
        p + "{position:fixed;right:14px;top:30px;width:" + w + "px;height:" + h + "px;z-index:9000;",
        "display:flex;align-items:center;gap:10px;padding:0 14px 0 20px;box-sizing:border-box;",
        "background:#ffffff;border-radius:12px;cursor:pointer;",
        "box-shadow:0 5px 16px rgba(20,50,90,.17),0 1px 2px rgba(20,50,90,.10);",
        "font-family:'PingFang SC','Microsoft YaHei','Noto Sans SC','Source Han Sans SC',sans-serif;",
        "user-select:none;-webkit-user-select:none;transition:transform .14s ease,box-shadow .18s ease}",
        p + ":hover{transform:translateY(-2px);box-shadow:0 10px 26px rgba(20,50,90,.26),0 1px 2px rgba(20,50,90,.10)}",
        p + ":active{transform:translateY(0);box-shadow:0 3px 10px rgba(20,50,90,.22)}",
        /* 左侧 4px 竖色条（方案 C 的结构感来源） */
        p + " .cr-strip{position:absolute;left:0;top:0;bottom:0;width:4px;border-radius:12px 0 0 12px;",
        "background:linear-gradient(180deg,#4a95e6,#8ec2f2)}",
        p + " .cr-ico{flex:0 0 auto;width:30px;height:30px;display:flex;align-items:center;",
        "justify-content:center;font-size:26px;line-height:1;background:transparent}",
        /* 两行拉开层次：结论 22px 深色 / 时段 12px 浅色 / 间距 3px */
        p + " .cr-ico svg{width:26px;height:26px;display:block}",
        p + " .cr-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:3px}",
        p + " .cr-title{font-size:22px;font-weight:700;color:#0f2f52;letter-spacing:.3px;line-height:1.1;",
        "white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
        p + " .cr-time-row{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}",
        p + " .cr-time{font-size:12px;color:#4a6076;line-height:1.15;min-width:0;font-variant-numeric:tabular-nums;",
        "white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
        /* 「展开」做成实心小胶囊：明确是按钮，不再是一行浅灰小字 */
        p + " .cr-more{flex:0 0 auto;display:inline-flex;align-items:center;gap:3px;",
        "font-size:12px;font-weight:700;color:#fff;line-height:1;white-space:nowrap;",
        "background:#2465d6;border-radius:999px;padding:4px 9px}",
        p + " .cr-more i{font-style:normal;font-size:13px;line-height:1;margin-top:-1px}",
        /* 下沿小尖角：外深内浅两层三角，暗示「下面还有东西」。最低到 y≈96，仍在公告页页头(0~114)内，不压正文 */
        p + "::after{content:'';position:absolute;left:50%;bottom:-7px;margin-left:-8px;",
        "border-left:8px solid transparent;border-right:8px solid transparent;border-top:7px solid rgba(20,50,90,.16)}",
        p + "::before{content:'';position:absolute;left:50%;bottom:-5px;margin-left:-6px;",
        "border-left:6px solid transparent;border-right:6px solid transparent;border-top:5px solid #ffffff}",
        /* 窄屏：不隐藏任何元素，只整体收小一档 */
        "@media (max-width:520px){" + p + "{width:" + Math.round(w * 0.88) + "px;height:" + Math.round(h * 0.9) +
            "px;right:10px;top:16px;gap:8px;padding:0 11px}" + p + " .cr-ico{width:36px;height:36px;font-size:21px}" +
            p + " .cr-title{font-size:19px}" + p + " .cr-time{font-size:11.5px}" +
            p + " .cr-more{font-size:11px;padding:3px 7px}}",
    ].join("");
}
/* ------------------------------------------------------------------ 另一日摘要条 */
function stripMarkup(day, cfg, nowH, viewDay) {
    if (!day)
        return "";
    const head = W.dayBrief(day, cfg, nowH);
    const label = day.label === "今日" ? "今天" : "明天";
    /* 第二行「预计 X 毫米 · HH:HH · 概率 Y%」三项全部与卡片内重复，
       整行删掉，结论一句话独占一行（实测从 2 行变 1 行，反而更好读）。 */
    return '<div class="crp-strip">' +
        '<div class="sl"><b>' + label + "</b><span>" + esc(dateLabel(day.date_key)) + "</span></div>" +
        '<div class="sm">' + miniChart(day, nowH) + "</div>" +
        '<div class="st"><b>' + esc(head.head) + "</b></div>" +
        /* 按钮要能看出「点了会看到什么」；id 不能改，main.js 靠它绑定 */
        '<button class="sb" id="crp-swap" data-day="' + (1 - viewDay) + '">' +
        (viewDay === 0 ? "看明天" : "看今天") + "</button>" +
        "</div>";
}
/* ------------------------------------------------------------------ 面板 */
function panelCssRaw() {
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
        /* 顶栏（原 y 0..82 → 竖版 0..58） */
        p + " .crp-head{flex:0 0 auto;min-height:3em;padding:0.25em " + PAD + "px;display:flex;align-items:flex-start;",
        "border-bottom:0.0625em solid " + COL.line + "}",
        /* 按审查要求删除学校校徽与书法校名图，不再用任何图片代表学校；
           校名改用普通字体文字，不再造成「学校官方发布」的印象。 */
        p + " .crp-school{font-size:0.8395em;font-weight:700;color:" + COL.txt2 + ";letter-spacing:0.02em;line-height:1.2;white-space:nowrap;align-self:center}",
        p + " .crp-titlebox{flex:0 1 auto;margin-left:0.6875em;display:flex;flex-direction:column;justify-content:flex-start;min-width:0}",
        p + " .crp-title{font-size:2rem;font-weight:700;margin-top: 11px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
        p + " .crp-sub{font-size:0.8395em;color:" + COL.txt2 + ";margin-top:0.0625em;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
        p + " .crp-hspace{flex:1 1 auto}",
        p + " .crp-state{flex:0 0 auto;min-width:0;justify-content:flex-end;flex-wrap:nowrap;display:flex;align-items:center;align-self:center;gap:0.3125em;white-space:nowrap;overflow:hidden;font-size:0.8395em;color:" + COL.txt3 + "}",
        p + " .crp-state span{font-weight:700;letter-spacing:0.02em}",
        p + " .crp-state span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}",
        p + " .crp-state i{flex:0 0 auto}",
        p + " .crp-state i{width:0.5em;height:0.5em;border-radius:50%;display:block}",
        p + " .crp-clock{font-variant-numeric:tabular-nums}",
        p + " .crp-dot{color:" + COL.line2 + "}",
        /* 2.55em ≈ 40pt：触摸目标的下限，别再调小 */
        p + " .crp-x{flex:0 0 auto;margin-left:0.5em;width:2.55em;height:2.55em;border-radius:0.625em;min-width:2.55em;align-self:center;",
        "border:0.0625em solid " + COL.line + ";background:#fff;color:" + COL.txt2 + ";font-family:inherit;",
        "font-size:1.037em;cursor:pointer;display:flex;align-items:center;justify-content:center}",
        p + " .crp-x:active{transform:scale(.98)}",
        /* 正文 */
        p + " .crp-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:0.4375em " + PAD + "px 0.3125em;display:flex;flex-direction:column;gap:0.4375em}",
        /* 横幅（原 y 94..186，高 92 → 竖版 66） */
        p + " .crp-banner{position:relative;border-radius:0.875em;display:flex;align-items:center;flex:0 0 auto;",
        "gap:0.6875em;padding:0.5em 0.9375em 0.5em 1.125em;min-height:3.25em}",
        p + " .crp-banner .acc{position:absolute;left:0;top:0;bottom:0;width:0.25em;border-radius:0.6875em 0 0 0.6875em}",
        p + " .crp-banner .bi{position:absolute;left:0.8125em;top:0.6875em;font-size:1.375em;line-height:1}",
        /* bootstrap 图标容器：沿用原 .bi 的定位，图标本体用 .bi-xxx 的字体 */
        p + " .crp-banner .crp-bi{flex:0 0 auto;align-self:center;display:flex;align-items:center;justify-content:center;line-height:1}",
        p + " .crp-banner .crp-bi svg{width:1.375em;height:1.375em;display:block}",
        /* 浮动按钮里的图标 */
        p + " .crp-banner .btxt{min-width:0;flex:1 1 auto}",
        /* 字号阶梯（em 基准 20.25px）：L1 28 / L2 25 / L3 21 / L4 17 / L5 15，只此五级 */
        p + " .crp-banner .bt{font-size:1.3827em;font-weight:700;line-height:1.22;word-break:break-word}",
        /* 「⚡ 可能打雷」整块不拆行：否则「雷」字会单独掉到第二行 */
        p + " .crp-banner .crp-thunder{white-space:nowrap}",
        p + " .crp-banner .bs{font-size:0.8395em;color:" + COL.txt2 + ";margin-top:0.1875em;line-height:1.4}",
        p + " .crp-banner .bs b{font-weight:700;color:" + COL.txt + "}",
        p + " .crp-banner .bpill{flex:0 0 auto;margin-left:0.75em;align-self:flex-start;background:#fff;",
        "border-radius:62.4375em;padding:0.25em 0.8125em;font-size:0.8395em;font-weight:700;white-space:nowrap}",
        /* 卡片（竖版单列，两张上下排） */
        p + " .crp-card{background:" + COL.card + ";border-radius:0.875em;padding:0.4375em 0.75em 0.375em;",
        "flex:1 0 auto;min-height:0;display:flex;flex-direction:column;box-shadow:0 1px 2px rgba(20,50,90,.05),0 4px 12px rgba(20,50,90,.06)}",
        p + " .crp-ch{display:flex;align-items:center;flex-wrap:nowrap}",
        p + " .crp-day{font-size:1.2346em;font-weight:700;line-height:1.15}",
        p + " .crp-date{font-size:0.8395em;color:" + COL.txt3 + ";margin-left:0.5625em;white-space:nowrap}",
        /* 描边颜色由行内 style 按雨量档给（复用 BANNER_BG 已有色值），底色太浅时胶囊边界靠它立住 */
        p + " .crp-chip{margin-left:auto;border:0.0625em solid;border-radius:62.4375em;padding:0.25em 0.75em;",
        "font-size:1.037em;font-weight:700;white-space:nowrap}",
        /* 已删除：概览条（雨的大小 / 气温 / 日出日落）已整块并入卡片折叠 .crp-more */
        /* 三列数字块已删除（与雨量胶囊重复），不要再加回来 */
        p + " .crp-chart-empty{min-height:0!important;flex:0 0 auto!important}",
        p + " .crp-card.nogrow{flex:0 0 auto}",
        p + " .crp-empty{display:flex;align-items:center;justify-content:center;min-height:2.75em;margin-top:0.5em;",
        "border-radius:0.625em;background:" + COL.segbg + ";color:" + COL.txt2 + ";font-size:0.7407em}",
        /* 绘图区下限 5.75em → 6.75em，并压掉两层重复的 margin-top */
        p + " .crp-chart{flex:1 1 auto;min-height:6.75em;margin-top:0.3125em;display:flex;flex-direction:column}",
        p + " .crp-chead{margin-top:0;flex:0 0 auto}",
        p + " .crp-chead .ct{font-size:0.8395em;font-weight:700;color:" + COL.txt + ";line-height:1.3}",
        p + " .crp-bandrow{height:0.75em;position:relative;margin-left:2.75em;flex:0 0 auto}",
        p + " .crp-bandlbl{position:absolute;top:0;transform:translateX(-50%);font-size:0.8395em;color:" + COL.txt3 + ";white-space:nowrap}",
        p + " .crp-plot{position:relative;flex:1 1 auto;margin-left:2.75em;min-height:4.75em}",
        p + " .crp-ylab{position:absolute;left:-44px;width:2.5em;text-align:right;transform:translateY(50%);",
        "font-size:0.8395em;color:#3d556b;white-space:nowrap}",
        p + " .crp-grid{position:absolute;left:0;right:0;border-top:0.0625em dashed #e8eef5}",
        p + " .crp-band{position:absolute;top:0;bottom:0;background:" + COL.band + "}",
        p + " .crp-vline{position:absolute;top:0;bottom:0;border-left:0.0625em dashed " + COL.line + "}",
        p + " .crp-base{position:absolute;left:0;right:0;bottom:0;border-top:0.0625em solid " + COL.line2 + "}",
        p + " .crp-cols{position:absolute;left:0;right:0;top:0;bottom:0;display:flex;align-items:flex-end}",
        p + " .crp-col{flex:1 1 0;height:100%;display:flex;align-items:flex-end;justify-content:center}",
        p + " .crp-bar{display:block;width:68%;border-radius:0.1875em 0.1875em 0 0}",
        p + " .crp-bar.stub{height:0.25em;border-radius:0.125em;background:" + COL.stub + ";border:0.0625em solid " + COL.stubEdge + "}",
        p + " .crp-bar.none{height:0.125em;border-radius:0;background:" + COL.line + "}",
        /* 改白底 + COL.txt 深字，14.97:1。原来白字压同色柱顶只有 2.18:1，
           而且把柱顶盖住、看不出柱子到底多高。柱色仍由 .crp-bar 表达，标签只负责报数。 */
        p + " .crp-peak{position:absolute;transform:translateX(-50%);font-size:0.8395em;font-weight:700;",
        "white-space:nowrap;background:#fff;color:" + COL.txt + ";padding:0 0.3125em;border-radius:0.25em;",
        "line-height:1.3;box-shadow:0 1px 3px rgba(20,50,90,.18)}",
        p + " .crp-peak.in{padding:0 0.3125em;border-radius:0.25em;line-height:1.3}",
        p + " .crp-peak.l{transform:none}",
        p + " .crp-peak.r{transform:translateX(-100%)}",
        p + " .crp-nowline{position:absolute;top:-2px;bottom:0;width:0.125em;background:" + COL.blue + "}",
        p + " .crp-nowpill{position:absolute;top:-16px;transform:translateX(-50%);background:" + COL.blue + ";",
        "color:#fff;font-size:0.8395em;font-weight:700;padding:0.125em 0.4375em;border-radius:0.375em;white-space:nowrap}",
        /* 1em(20.25px) 装不下 17px 字的行盒（23.8px），数字会压到下一行「更多细节」上，放到 1.25em */
        p + " .crp-xlab{flex:0 0 auto;height:1.25em;position:relative;margin-left:2.75em;font-size:0.8395em;color:#3d556b}",
        p + " .crp-xlab i{position:absolute;top:0.125em;font-style:normal;transform:translateX(-50%)}",
        p + " .crp-xlab i.first{transform:none}",
        p + " .crp-xlab i.last{transform:translateX(-100%)}",
        p + " .crp-sechead{margin-top:0.25em;font-size:0.8395em;font-weight:700}",
        p + " .crp-alarmnote{flex:0 0 auto;margin-top:0;padding:0.375em 0.625em;border-radius:0.4375em;",
        "background:#fff6e8;border-left:0.1875em solid " + COL.orange + ";font-size:0.8395em;color:" + COL.orange + ";line-height:1.45}",
        p + " .crp-seg{position:relative;margin-top:0.25em;background:" + COL.segbg + ";border-radius:0.4375em;padding:0.375em 0.625em 0.375em 0.8125em}",
        p + " .crp-seg .acc{position:absolute;left:0;top:0;bottom:0;width:0.1875em;border-radius:0.4375em 0 0 0.4375em}",
        p + " .crp-seg .r1{display:flex;align-items:baseline;gap:0.5em}",
        p + " .crp-seg .t1{font-size:0.8395em;font-weight:700;white-space:nowrap}",
        p + " .crp-seg .past{font-size:0.8395em;font-weight:700;color:" + COL.txt3 + "}",
        p + " .crp-seg .thunder{font-size:0.8395em;font-weight:700;color:" + COL.red + "}",
        p + " .crp-seg .dur{font-size:0.8395em;color:" + COL.txt2 + "}",
        p + " .crp-seg .p1{margin-left:auto;font-size:0.8395em;font-weight:700;white-space:nowrap}",
        p + " .crp-seg .r2{display:flex;align-items:baseline;gap:0.5em;margin-top:0.0625em}",
        p + " .crp-seg .t2{font-size:0.8395em;color:" + COL.txt2 + "}",
        p + " .crp-seg .p2{margin-left:auto;font-size:0.8395em;font-weight:700;white-space:nowrap}",
        p + " .crp-none{margin-top:0.375em;background:" + COL.segbg + ";border-radius:0.4375em;padding:0.5em 0.625em;font-size:0.8395em;color:" + COL.txt2 + "}",
        /* 另一日摘要条（方案A：单日聚焦 + 次日摘要） */
        p + " .crp-strip{display:flex;align-items:center;gap:0.6875em;background:" + COL.card + ";",
        "border-radius:0.875em;padding:0.25em 0.8125em;flex:0 0 auto;box-shadow:0 1px 2px rgba(20,50,90,.05),0 4px 12px rgba(20,50,90,.06)}",
        p + " .crp-strip .sl{flex:0 0 auto;min-width:3em}",
        p + " .crp-strip .sl b{display:block;font-size:0.8395em;font-weight:700;color:" + COL.txt + "}",
        p + " .crp-strip .sl span{display:block;font-size:0.7407em;color:" + COL.txt3 + ";margin-top:0.0625em;white-space:nowrap}",
        p + " .crp-strip .sm{flex:0 0 auto;width:3.5em;height:1.75em;position:relative;display:flex;align-items:flex-end;gap:0.0625em}",
        p + " .crp-strip .sm i.bar{flex:1 1 0;border-radius:0.09em;display:block}",
        p + " .crp-strip .sm i.now{position:absolute;top:0;bottom:0;width:0.0625em;background:" + COL.blue + ";opacity:.55}",
        p + " .crp-strip .st{flex:1 1 auto;min-width:0}",
        p + " .crp-strip .st b{display:block;font-size:0.8395em;font-weight:700;color:" + COL.txt + ";line-height:1.25}",
        p + " .crp-strip .sb{flex:0 0 auto;border:0.0625em solid " + COL.blue + ";color:" + COL.blue + ";background:#fff;",
        "border-radius:62.4375em;min-height:3.451em;padding:0.375em 1em;font-family:inherit;font-size:0.8395em;font-weight:700;cursor:pointer;white-space:nowrap}",
        p + " .crp-strip .sb:active{transform:scale(.98)}",
        /* 气象预警区 */
        /* 正文容器 .crp-body 已用 flex gap 排间距，这里再给 margin-top 会算两遍
           （实测带预警时白白多占 13.9px，绘图区被压到 132px） */
        p + " .crp-alarm{position:relative;border-radius:0.6875em;padding:0.625em 0.8125em 0.625em 0.9375em;margin-top:0;background:#fff}",
        p + " .crp-alarm .acc{position:absolute;left:0;top:0;bottom:0;width:0.25em;border-radius:0.6875em 0 0 0.6875em}",
        p + " .crp-alarm .ah{display:flex;align-items:center;gap:0.5em}",
        p + " .crp-alarm .lv{border-radius:62.4375em;padding:0.125em 0.5625em;font-size:0.8395em;font-weight:700;white-space:nowrap}",
        p + " .crp-alarm .sig{font-size:0.8395em;font-weight:700;color:" + COL.txt + "}",
        p + " .crp-alarm .tm{margin-left:auto;font-size:0.8395em;color:" + COL.txt3 + ";white-space:nowrap}",
        p + " .crp-alarm .ab{font-size:0.8395em;color:" + COL.txt2 + ";line-height:1.55;margin-top:0.3125em}",
        p + " .crp-alarm .src{font-size:0.8395em;color:" + COL.txt3 + ";margin-top:0.3125em}",
        /* 页脚 */
        p + " .crp-foot{position:relative;flex:0 0 auto;border-top:0.0625em solid " + COL.line + ";",
        "padding:0.0625em " + PAD + "px 0.125em;background:" + COL.bg + "}",
        /* 已删除：页脚图例独立成行，已并入页脚折叠 .crp-footmore（柱高 / 空心柱 两行） */
        /* 免责声明与署名是红线，nowrap 保证不截断；实测 607px 里放得下 */
        p + " .crp-credit{display:flex;align-items:center;flex-wrap:nowrap;font-size:0.7407em;color:" + COL.txt3 + ";margin-top:0;line-height:1.25}",
        p + " .crp-credit>span," + p + " .crp-credit>b{white-space:nowrap}",
        p + " .crp-credit b{font-weight:700;color:" + COL.txt2 + "}",
        p + " .crp-credit .sep{margin:0 0.5em;color:" + COL.line2 + "}",
        p + " .crp-credit .author{color:" + COL.txt3 + "}",
        /* 页脚行动行：左边倒计时，右边「关于此插件」+「关闭」（关闭是唯一主动作） */
        p + " .crp-actions{display:flex;flex-wrap:wrap;align-items:center;gap:0.375em;margin-top:0.125em}",
        p + " .crp-auto{margin-right:auto;font-size:0.8395em;color:" + COL.txt3 + ";",
        "white-space:nowrap;font-variant-numeric:tabular-nums}",
        p + " .crp-infobtn{border:0.0625em solid " + COL.line2 + ";border-radius:62.4375em;background:#fff;",
        /* 蓝色只标记唯一主动作（关闭）。这里改中性灰 COL.txt2，对比度 5.37 → 7.75:1 */
        "color:" + COL.txt2 + ";font-family:inherit;font-size:0.8395em;font-weight:700;line-height:1.2;",
        "min-height:3.451em;padding:0.375em 1em;cursor:pointer;white-space:nowrap;box-shadow:none}",
        p + " .crp-infobtn:active{transform:scale(.98)}",
        p + " .crp-close{flex:0 0 auto;min-height:2.25em;border:0;border-radius:62.4375em;",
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
        p + " .crp-morebody{display:flex;flex-wrap:wrap;gap:0.125em 1.25em;padding:0.125em 0 0.25em;font-size:0.7407em;line-height:1.5}",
        p + " .crp-morebody .g{display:flex;gap:0.375em;min-width:0}",
        /* 对比度 3.33:1 → 5.59:1：原 #7c8fa3 在白卡上不合格，改用 COL.txt3 */
        p + " .crp-morebody .k{color:" + COL.txt3 + "}",
        p + " .crp-morebody .v{color:" + COL.txt + ";font-weight:700}",
        /* 数据说明 */
        "#cr-info{position:fixed;inset:0;z-index:9600;background:rgba(14,26,42,.5);line-height:1.4;",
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
        p + " .crp-errbox .ed{margin-top:0.5em;font-size:0.8395em;color:" + COL.txt2 + ";line-height:1.6}",
        p + " .crp-errbox .crp-retry{margin-top:1em;min-height:3.451em;padding:0.375em 1.5em;border:0;border-radius:62.4375em;",
        "background:" + COL.blue + ";color:#fff;font-family:inherit;font-size:0.8395em;font-weight:700;cursor:pointer}",
        p + " .crp-errbox .crp-retry:active{transform:scale(.98)}",
        p + " .crp-errbox .crp-close{margin-top:1em;min-height:3.451em}",
        "#cr-info .disclaimer{background:#fff6e8;border-left:0.25em solid " + COL.orange + ";border-radius:0.4375em;padding:0.6875em 0.8125em;margin-bottom:0.25em}",
        /* 署名固定漂在弹层底部（不随正文滚动），模仿主程序 py 版的页脚 */
        "#cr-info .credit{flex:0 0 auto;padding:0.875em 1.375em 1em;border-top:0.0625em solid #e6ecf3;",
        "background:#fbfcfe;font-size:0.875em;color:#556a80;line-height:1.6}",
    ].join("");
}
function barMarkup(data, nowH) {
    const b = data.banner || {};
    /* 按钮只报「今天还没发生的那场雨」，不跟「看明天」切换 */
    const day0 = (data.days && data.days[0]) || null;
    const brief = W.barBrief(day0, null, nowH);
    const h = data.health || {};
    /* 取数失败时按钮必须说「取数失败」并变成「重试」，否则学生以为程序坏了 */
    const failed = !day0 && h.tone === "bad";
    const tone = failed ? COL.orange : "#8a9bb0";
    if (!day0) {
        const word = failed ? "取数失败" : "正在取数…";
        const sub = failed ? (h.label || "点一下重试") : (h.label || "");
        return `
      <i class="cr-strip" style="background:${tone}"></i>
      <div class="cr-ico" id="cr-ico">${(0, svgs_1.wxIconHtml)(null)}</div>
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
    <div class="cr-ico" id="cr-ico">${(0, svgs_1.wxIconHtml)(brief.wx || null)}</div>
    <div class="cr-main">
      <div class="cr-title" id="cr-title">${esc(brief.word)}</div>
      <div class="cr-time-row">
        <div class="cr-time" id="cr-time">${esc(brief.time)}</div>
        <div class="cr-more">展开<i>›</i></div>
      </div>
    </div>`;
}
/* ------------------------------------------------------------------ 柱状图 */
function chartMarkup(day, cfg, nowH) {
    const amax = C.chartAxisMax(day.slots);
    const sh = cfg._school_hours || C.DEFAULT_SCHOOL_HOURS;
    let peakIdx = -1, mx = 0;
    day.slots.forEach(function (s, i) {
        const v = s ? (s.prcp || 0) : 0;
        if (v > mx) {
            mx = v;
            peakIdx = i;
        }
    });
    const nowPct = (nowH / 24) * 100;
    /* 在校时段底带。标签在三种情况下不画：柱顶压着它、与「现在」胶囊会撞、带宽太窄 */
    const bands = sh.map(function (ab) {
        const a = ab[0], b = ab[1];
        const left = (a / 24) * 100, width = ((b - a) / 24) * 100;
        const lbl = a < 12 ? "上午在校" : a < 18 ? "下午在校" : "晚自习";
        const mid = left + width / 2;
        const onPeak = peakIdx >= 0 && peakIdx >= a && peakIdx < b;
        /* 12% = 「现在」胶囊与时段标签在 521px 绘图区里互不相碰的最小中心距 */
        const hitNow = day.label === "今日" && Math.abs(mid - nowPct) < 12;
        const narrow = width < 9;
        return `
      <i class="crp-band" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></i>
      ${onPeak || hitNow || narrow ? "" : `<b class="crp-bandlbl" style="left:${mid.toFixed(2)}%">${lbl}</b>`}`;
    }).join("");
    const grid = [50, 100].map(function (pct) {
        return `
      <i class="crp-grid" style="bottom:${pct}%"></i>
      <span class="crp-ylab" style="bottom:${pct}%">${esc(C.axisLabel(amax * pct / 100))}</span>`;
    }).join("");
    const vlines = [6, 12, 18].map(function (h) {
        return `<i class="crp-vline" style="left:${((h / 24) * 100).toFixed(2)}%"></i>`;
    }).join("");
    /* 有雨量画实心柱；只有概率（可能飘点雨但测不出量）画空心柱；其余留一条细底 */
    const cols = day.slots.map(function (s) {
        const mm = s ? (s.prcp || 0) : 0;
        const prob = s ? (s.prob || 0) : 0;
        let bar;
        if (mm >= 0.05) {
            const pct = Math.min(100, (mm / amax) * 100);
            bar = `<i class="crp-bar" style="height:${Math.max(2, pct).toFixed(1)}%;background:${C.rainColor(mm)}"></i>`;
        }
        else if (prob >= 40) {
            bar = `<i class="crp-bar stub"></i>`;
        }
        else {
            bar = `<i class="crp-bar none"></i>`;
        }
        return `<div class="crp-col">${bar}</div>`;
    }).join("");
    let peakMark = "";
    if (peakIdx >= 0 && mx >= 0.05) {
        const pct = Math.min(100, (mx / amax) * 100);
        const left = ((peakIdx + 0.5) / 24) * 100;
        /* 标签一律放柱顶上方（白底深字），只有柱子顶到坐标区顶端（>88%）才内嵌，否则会溢出绘图区 */
        const high = pct > 88;
        const labBottom = high ? `calc(${pct.toFixed(1)}% - 1.15em)` : `calc(${pct.toFixed(1)}% + 0.1875em)`;
        /* 峰值落在最左/最右一列时，居中的标签会溢出绘图区，改成单侧对齐 */
        const edge = left < 9 ? " l" : (left > 91 ? " r" : "");
        peakMark = `<span class="crp-peak${high ? " in" : ""}${edge}" style="left:${left.toFixed(2)}%;bottom:${labBottom}">${esc(C.fmtMm(mx))}</span>`;
    }
    const isToday = day.label === "今日";
    const nowMark = isToday
        ? `<i class="crp-nowline" style="left:${nowPct.toFixed(2)}%"></i>
       <span class="crp-nowpill" style="left:${nowPct.toFixed(2)}%">现在</span>`
        : "";
    const xlab = [[0, "00", "first"], [6, "06", ""], [12, "12", ""], [18, "18", ""], [24, "24", "last"]]
        .map(function (r) {
        return `<i class="${r[2]}" style="left:${((r[0] / 24) * 100).toFixed(2)}%">${r[1]}</i>`;
    }).join("");
    const chead = `<div class="crp-chead"><div class="ct">24 小时降水量</div></div>`;
    /* 一键雨都没有时，24 根空柱 + 坐标轴比没有图更让人困惑，改成一行说明 */
    const dz = day.drizzle || {};
    const noRain = !(day.segments && day.segments.length) && !dz.count && !(day.total_mm > 0);
    if (noRain) {
        return `
      <div class="crp-chart crp-chart-empty">${chead}
        <div class="crp-empty">${esc((day.label === "今日" ? "今天" : "明天") + "不会下雨，不用看降水图")}</div>
      </div>`;
    }
    return `
    <div class="crp-chart">${chead}
      <div class="crp-bandrow">${bands}</div>
      <div class="crp-plot">
        ${grid}${vlines}<i class="crp-base"></i>
        <div class="crp-cols">${cols}</div>
        ${peakMark}${nowMark}
      </div>
      <div class="crp-xlab">${xlab}</div>
    </div>`;
}
/* ------------------------------------------------------------------ 迷你柱状图（摘要条用） */
function miniChart(day, nowH) {
    const amax = C.chartAxisMax(day.slots);
    let bars = "";
    day.slots.forEach(function (s) {
        const mm = s ? (s.prcp || 0) : 0;
        const pct = amax > 0 ? Math.min(100, (mm / amax) * 100) : 0;
        bars += mm >= 0.05
            ? `<i class="bar" style="height:${Math.max(4, pct).toFixed(1)}%;background:${C.rainColor(mm)}"></i>`
            : `<i class="bar" style="height:0.125em;background:${COL.line}"></i>`;
    });
    return `${bars}<i class="now" style="left:${((nowH / 24) * 100).toFixed(2)}%"></i>`;
}
/* ------------------------------------------------------------------ 气象预警区 */
function alarmMarkup(items) {
    if (!items || !items.length)
        return "";
    return items.map(function (a) {
        const st = AL.alarmStyle(a.level);
        const color = st[0], bg = st[1];
        const tm = AL.alarmTimeText(a.time);
        return `
      <div class="crp-alarm">
        <i class="acc" style="background:${color}"></i>
        <div class="ah">
          ${a.level ? `<span class="lv" style="color:${color};background:${bg}">${esc(a.level)}</span>` : ""}
          <span class="sig">${esc(a.signal || a.title)}</span>
          ${tm ? `<span class="tm">${esc(a.issuer)} · ${esc(tm)}</span>` : `<span class="tm">${esc(a.issuer)}</span>`}
        </div>
        ${a.body ? `<div class="ab">${esc(a.body)}</div>` : ""}
        <div class="src">— 转述中国气象局公开发布，可能有延迟</div>
      </div>`;
    }).join("");
}
/** 「06:58 / 17:58」；两天都缺测返回空串 */
function sunText(day) {
    const cut = function (v) {
        const m = String(v || "").match(/T(\d{2}:\d{2})/);
        return m ? m[1] : "";
    };
    const a = cut(day.sunrise), b = cut(day.sunset);
    if (!a && !b)
        return "";
    return (a || "—") + " / " + (b || "—");
}
/* ------------------------------------------------------------------ 卡片 */
function cardMarkup(day, cfg, nowH) {
    /* 胶囊的色档与「雨的大小」都取「还没结束的那一场」，与浮动按钮同一套选段逻辑；
       全过去了才退回第一段。 */
    const seg0 = W.pickUpcomingSeg(day, nowH) || day.segments[0] || null;
    const dayRate = seg0 ? (seg0.max_rate || 0) : 0;
    const chipBg = dayRate >= 8 ? "#fdeeee" : (dayRate >= 2.5 ? "#fff5e9" : "#eef5fd");
    /* 胶囊用同档深字 + 同档浅色描边：白卡与浅色底只有 1.08:1，边界全靠描边撑（WCAG 对比度见 docs/03） */
    const chipInk = dayRate >= 8 ? COL.red : (dayRate >= 2.5 ? COL.orange : COL.blue);
    const chipEdge = BANNER_BG[chipInk] || COL.line;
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
    if (sun)
        detailRows.push(["日出日落", sun]);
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
            const col = C.rainTone(s)[1];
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
            <span class="p1">下雨概率 ${s.peak}%</span>
          </div>
          ${subTxt ? `<div class="r2"><span class="t2">${esc(subTxt)}</span></div>` : ""}
        </div>`;
        }).join("");
    }
    else {
        const dz = day.drizzle || {};
        segHtml = `<div class="crp-none">${esc(dz.count
            ? ("没有正式下雨时段，但 " + dz.count + " 个小时可能飘毛毛雨 · 累计 " + C.fmtMm(dz.total))
            : "没有下雨时段")}</div>`;
    }
    /* 无雨日图表只剩一行说明，卡片不该再撑出一大片空白 */
    const dz0 = day.drizzle || {};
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
function bannerTitleHtml(t) {
    const txt = String(t || "");
    const i = txt.indexOf("⚡");
    if (i < 0)
        return esc(txt);
    return esc(txt.slice(0, i)) + `<span class="crp-thunder">${esc(txt.slice(i))}</span>`;
}
function panelMarkup(data, cfg, nowH) {
    const b = data.banner;
    const pill = bannerIcon(b.accent);
    const bg = BANNER_BG[b.accent] || b.bg;
    /* b.sub 是 wording.js 用「　|　」拼起来的三段，只留最后一段（「还有 N 小时开始下」等）：
       前两段与雨量胶囊、柱顶标签重复，概率解释在「关于此插件」第三节。 */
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
    /* 横幅图标固定取今天：横幅文字也只报当日（见 W.bannerTextsToday），两者必须同一天 */
    const banner = `
    <div class="crp-banner" style="background:${bg}">
      <i class="acc" style="background:${b.accent}"></i>
      <span class="crp-bi">${(0, svgs_1.wxIconHtml)(W.weatherOf(data.days && data.days[0], cfg))}</span>
      <div class="btxt">
        <div class="bt" style="color:${b.accent}">${bannerTitleHtml(b.title)}</div>
        <div class="bs">${esc(subOne)}</div>
      </div>
      <span class="bpill" style="color:${b.accent}">${pill[1]}</span>
    </div>`;
    /* 单日聚焦：viewDay 决定哪一天占满，另一天压成底部摘要条 */
    const viewDay = (data.viewDay === 1) ? 1 : 0;
    const otherDay = data.days[1 - viewDay] || data.days[0];
    const cards = cardMarkup(data.days[viewDay] || data.days[0], cfg, nowH) +
        stripMarkup(otherDay, cfg, nowH, viewDay);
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
    return `${head}
    <div class="crp-body">
      ${banner}
      ${alarms}
      ${cards}
    </div>
    ${foot}`;
}
/* ------------------------------------------------------------------ 数据说明（原程序原文） */
const INFO_TITLE = "公告栏降水预报————关于本插件";
const INFO_CREDIT = "开发者：2027届10班 薯条切片（抖音 / 小红书 / 微信等平台同名）（一根在学校被大雨淋怕了的薯条）\n\r 审核: TheFlashStar";
const INFO_SECTIONS = [
    ["一、免责声明（该信谁）", [
            "本程序由学生开发，只把公开气象预报翻译成班级看得懂的话，不是气象局官方预警，也不是学校通知，不代表学校或任何气象机构的意见。",
            "停课、集会、运动会、户外活动等一切安排，请以学校通知和气象台最新发布为准。程序里的概率、雨量、雷雨判断和行动建议都只是参考，不要据此作决定，也不要把界面截图当作正式通知转发。",
            "公开预报本身有网格误差与刷新延迟，接口也可能临时连不上；程序按现状提供，开发者与学校不对依据本程序作出的判断承担责任。",
        ]],
    ["二、数据来源", [
            "天气数据来自 Open-Meteo 开放接口，约每半小时刷新未来 3 天的预报。",
            "预报同时参考两家数值模式：欧洲中心 ECMWF IFS（约 25 公里网格）与美国 NOAA GFS；下雨概率取两家平均，降水量取中间值。页脚写明实际使用的模型，鼠标停在数据来源上能看到本次请求网址，本次运行期间的记录里也留着同一份（即「留证」）；两家都取不到时先退回单家 ECMWF IFS，仍取不到才退回自动择优，页脚照实写。",
            "气象预警原样转述中国气象局公开发布，可能有延迟。",
        ]],
    ["三、降水与雷阵雨", [
            "降水概率回答「会不会下」，降水量回答「要带什么伞」，两者是两套数据、不能互相替代；柱状图画的是每小时毫米数，概率放在明细行。",
            "雷阵雨会单独标 ⚡：综合对流能量（CAPE）、天气码、小时雨强和湿度，分成普通降水 / 可能带雷电 / 雷阵雨 / 强雷阵雨四档。同样下 2 毫米，雷阵雨和稳定毛毛雨的应对方式完全不同。",
            "1 小时雨量达到 20 毫米按中国气象局「短时强降水」口径认定（达到 50 毫米为极端）。",
        ]],
    ["四、预报准确度", [
            "两家模型的空间分辨率约 11~25 公里（最粗的是 ECMWF 的 25 公里），海口市区基本落在一个格点里，分不出「美兰下雨、龙华没下」；局地雷阵雨可能报偏或漏报。",
            "24 小时内看趋势比较可靠，时间越远越只能看概率；对流雨起止时刻常见误差 1~2 小时。",
            "本程序不产生预报，只把公开预报翻译成「几点到几点可能下雨、要不要带伞」。",
        ]],
];
/** ROBUST-002：没有数据时点摘要条，打开这个最小错误面板（只有原因 + 一个重试按钮） */
function errorPanelMarkup(reason) {
    return '<div class="crp-head">' +
        '<div class="crp-titlebox"><div class="crp-title">班级降水预报</div>' +
        '<div class="crp-sub">暂时取不到数据</div></div>' +
        '<div class="crp-hspace"></div>' +
        '<div class="crp-state"><i style="background:' + COL.orange + '"></i><span>失败</span></div>' +
        '<button class="crp-x" id="crp-reload" title="重新加载">⟳</button>' +
        "</div>" +
        '<div class="crp-body">' +
        '<div class="crp-errbox">' +
        '<div class="et">取数失败</div>' +
        '<div class="ed">' + esc(reason || "没有取到数据，也没有可用缓存") + "</div>" +
        '<button class="crp-retry" id="crp-retry">重新加载</button>' +
        '<button class="crp-close" id="crp-close">关闭</button>' +
        "</div></div>";
}
/** 第五节：本次数据的来源与图表说明（原来是页脚里的折叠条，按开发者要求搬到这里） */
function dataNoteMarkup(data) {
    if (!data)
        return "";
    const mLabel = modelLabel(data.model);
    const tip = data.sourceUrl ? `本次请求：${String(data.sourceUrl)}` : "";
    const hasAlarm = (data.alarm && data.alarm.length) || data.alarmNote;
    const rows = [
        `<div class="g"><span${tip ? ` title="${esc(tip)}"` : ""}>数据来源 Open-Meteo${mLabel ? ` · ${esc(mLabel)}` : ""}</span></div>`,
        `<div class="g"><span>本次请求：Open-Meteo${mLabel ? ` · ${esc(mLabel)}` : ""}${data.fetchedAt ? ` · ${esc(String(data.fetchedAt))}` : ""}${data.source ? ` · ${esc(String(data.source))}` : ""}</span></div>`,
        `<div class="g"><span>柱高：每小时降水量（毫米），越高雨越急</span></div>`,
        `<div class="g"><span>空心柱：可能飘点雨但测不出雨量</span></div>`,
        hasAlarm ? `<div class="g"><span>气象预警：转自中国气象局公开发布，可能有延迟</span></div>` : "",
        `<div class="g"><span>数据状态：${esc(data.health.label)}</span></div>`,
    ];
    return `<h4>五、数据来源与图表说明</h4>${rows.join("")}`;
}
/** 关于此插件弹层。传 data 就带上「本次数据」的第五节；不传就是纯说明 */
function infoMarkup(data) {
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
module.exports = {
    BAR_ID, PANEL_ID, STYLE_ID, DESIGN_W, COL, BANNER_BG,
    barCss, panelCss, barMarkup, panelMarkup, infoMarkup, cardMarkup, chartMarkup,
    bannerIcon, weatherIconOf: svgs_1.weatherIconOf, wxIconHtml: svgs_1.wxIconHtml, tintFor, esc, dateLabel, beijingText, sunText,
    errorPanelMarkup,
    modelLabel, MODEL_NAMES,
    miniChart, alarmMarkup, stripMarkup,
    INFO_TITLE, INFO_CREDIT, INFO_SECTIONS,
};
