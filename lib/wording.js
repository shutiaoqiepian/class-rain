"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * wording.js —— 面向学生的文案
 *
 * 这是 rain_forecast.py 里 day_brief / banner_texts 两个函数的移植。
 * 文案必须和主程序**逐字一致**，否则同一天桌面和公告栏会说两套话。
 *
 * 移植要点：
 *   · 「第一个数字是雨量不是概率」——大字结论一律按 max_rate / total 走；
 *   · 概率只进副标题，且必须注明「不代表雨大」；
 *   · 时段一律用 seg_focus（雨最猛的那几小时），不用整个概率段。
 */
const C = require("./core.js");
const { MM_TRACE, RED, ORANGE, BLUE, GREEN, YELLOW, MM_RAIN } = C;
/** 小时数 → 口语化时刻（7→"早上7点"） */
function hourColloquial(h) {
    if (h === 24)
        return "半夜";
    if (h === 0)
        return "凌晨0点";
    if (h < 6)
        return "凌晨" + h + "点";
    if (h < 9)
        return "早上" + h + "点";
    if (h < 12)
        return "上午" + h + "点";
    if (h === 12)
        return "中午12点";
    if (h < 18)
        return "下午" + (h - 12) + "点";
    if (h < 24)
        return "晚上" + (h - 12) + "点";
    return "夜里" + (h - 12) + "点";
}
/** 时段口语化；起止同前缀时合并，避免「凌晨0点到凌晨1点」 */
function segTimeColloquial(seg) {
    if (seg.hours >= 12)
        return "大部分时间";
    const a = hourColloquial(seg.start), b = hourColloquial(seg.end);
    for (const pre of ["凌晨", "早上", "上午", "中午", "下午", "晚上", "夜里"]) {
        if (a.startsWith(pre) && b.startsWith(pre)) {
            return a + "到" + b.slice(pre.length);
        }
    }
    return a + "到" + b;
}
function segWetText(seg) {
    const [a, b] = C.segFocus(seg);
    return C.segTimeText({ start: a, end: b });
}
/**
 * 挑「还没结束的第一段」降水（2026-12-11 新增）。
 * nowHour 缺省时退回 segments[0]，与改动前行为一致；全段都已结束返回 null。
 * 浮动按钮（barBrief）与面板卡片（ui.cardMarkup）都改用它：
 * 之前三处各写各的选段逻辑（按钮取 segments[0] 不看时间、nextAlert 取第一个未结束的
 * alert 段、dayBrief 取第一个未结束的段），同一天会给出三个不同时段。
 */
function pickUpcomingSeg(day, nowHour) {
    const segs = (day && day.segments) || [];
    if (typeof nowHour === "number" && isFinite(nowHour)) {
        let best = null;
        for (const s of segs) {
            if (s.end <= nowHour)
                continue;
            if (!best || s.start < best.start)
                best = s;
        }
        return best;
    }
    return segs[0] || null;
}
/* ------------------------------------------------------------------ 简略卡 */
/**
 * 一天的简略文案：返回 { head, stats:[[标签,值]...], note, tip, color, tag }
 */
function dayBrief(day, cfg, nowHour) {
    if (!day || !day.valid) {
        return { head: "暂时没有预报数据", stats: [], note: "联网成功后会自动显示", tip: "", color: BLUE, tag: "" };
    }
    const segs = day.segments;
    const label = day.label === "今日" ? "今天" : "明天";
    const watch = cfg.watch_threshold;
    const tmin = day.tmin === null ? "—" : C.pyRound(day.tmin).toFixed(0);
    const tmax = day.tmax === null ? "—" : C.pyRound(day.tmax).toFixed(0);
    if (!segs.length) {
        const dz = day.drizzle || {};
        if (dz.count) {
            const n = dz.count;
            const hrs = dz.hours || [];
            let span;
            if (n >= 12)
                span = "全天都可能飘";
            else if (n > 1)
                span = n + " 个小时会飘";
            else if (hrs.length)
                span = "大约 " + hrs[0] + " 点前后";
            else
                span = "可能会飘";
            return {
                head: label + "可能有零星小雨（毛毛雨）",
                stats: [["全天雨量", C.fmtMm(day.total_mm)],
                    ["下雨概率最高", day.max_prob + "%"],
                    ["气温", tmin + "~" + tmax + "℃"]],
                note: "雨很细，像水雾一样飘 · " + span + " · 累计约 " + C.fmtMm(dz.total) + " · 打伞可选，衣服头发会潮",
                tip: "带把折叠伞，不占地方",
                color: BLUE,
                tag: "毛毛雨",
            };
        }
        return {
            head: label + "基本不下雨，不用带伞",
            stats: [["全天雨量", C.fmtMm(day.total_mm)],
                ["下雨概率最高", day.max_prob + "%"],
                ["气温", tmin + "~" + tmax + "℃"]],
            note: "没有下雨时段（下雨概率都没到 " + watch + "% 的关注线）",
            tip: "不用特别准备",
            color: GREEN,
            tag: "",
        };
    }
    let seg = null, allPast = false;
    if (day.label === "今日") {
        seg = pickUpcomingSeg(day, nowHour);
        allPast = seg === null;
    }
    seg = seg || segs[0];
    const [fa, fb] = C.segFocus(seg);
    const timeTxt = segTimeColloquial({ start: fa, end: fb, hours: Math.trunc(fb - fa) });
    let head = label + timeTxt + C.rainSizePhrase(seg);
    const tone = C.rainTone(seg);
    const color = tone[1];
    const stats = [["累计雨量", C.fmtMm(seg.total)],
        ["最急一小时", C.fmtMm(seg.max_rate)],
        ["下雨概率最高", seg.peak + "%"]];
    let note;
    if (fa !== seg.start || fb !== seg.end) {
        note = "整段 " + C.segTimeText(seg) + " · 共 " + seg.hours + " 小时";
    }
    else {
        note = "共 " + seg.hours + " 小时";
    }
    if (seg.school)
        note += " · 在校时段";
    note += " · 平均下雨概率 " + seg.avg + "%";
    note += " · " + C.levelFeel(seg.level);
    if (color !== RED)
        note += " · 下雨概率不代表雨大";
    if (segs.length > 1)
        note += " · 当天另有 " + (segs.length - 1) + " 个下雨时段";
    let tip;
    if (seg.thunder)
        tip = "可能打雷，远离操场等空旷场地";
    else if (color === RED)
        tip = "别出门，等雨小了再走";
    else if (color === ORANGE)
        tip = "带伞，别走积水路段";
    else
        tip = "出门带伞";
    let tag = seg.level;
    if (seg.thunder)
        tag += " · 可能打雷";
    if (allPast) {
        const ps = [];
        for (let i = nowHour; i < (day.slots || []).length; i++) {
            const sl = day.slots[i];
            if (sl)
                ps.push(Number(sl.prob || 0));
        }
        const rest = ps.length ? Math.max.apply(null, ps) : 0;
        if (rest < watch) {
            head = "今天的雨已经下完";
            tip = "今天不用再备伞";
        }
        else {
            head = "预报的雨已下完，今晚仍有零星小雨的可能";
            tip = "带把折叠伞以防万一";
        }
        tag = "已下完";
    }
    return { head, stats, note, tip, color, tag };
}
/* ------------------------------------------------------------------ 横幅 */
/**
 * 横幅：返回 { title, sub, bg, accent, icon }
 * width: 页面宽度，< 900 时走精简副标题（和主程序同一阈值）
 */
function bannerTexts(days, cfg, nowHour, width, fetchedAt, error, nowFrac) {
    const nowF = (typeof nowFrac === "number" && isFinite(nowFrac)) ? nowFrac : nowHour;
    const thr = cfg.alert_threshold;
    const alert = (days && days.length) ? C.nextAlert(days, nowHour, thr) : null;
    const nd = C.bannerNoData(days, fetchedAt);
    if (nd && !alert)
        return { title: nd[0], sub: nd[1], bg: nd[2], accent: nd[3] };
    if (alert) {
        const day = alert.day, seg = alert.seg;
        const startAbs = alert.start, endH = alert.end, offset = alert.offset;
        const tone = C.rainTone(seg);
        const bg = tone[0], accent = tone[1];
        const heavy = accent === RED;
        const umbrella = heavy ? "提前准备好伞" : "带把伞备用";
        const fa = offset + C.segFocus(seg)[0]; // 换成绝对小时
        const lead = fa - nowF; // 距离开下还有几小时（按分钟精度）
        let leadTxt;
        if (lead > 0) {
            if (lead < 1)
                leadTxt = "还有 1 分钟内开始下，" + umbrella;
            else
                leadTxt = "还有 " + Math.trunc(lead) + " 小时 " + Math.trunc((lead % 1) * 60) + " 分开始下，" + umbrella;
        }
        else {
            const left = endH - nowHour;
            leadTxt = left < 1 ? "正在下雨 · 不到 1 小时就会停" : "正在下雨 · 大概还要下 " + Math.trunc(C.pyRound(left)) + " 小时";
        }
        const label = day.label === "今日" ? "今天" : "明天";
        /* 2026-12-05：大字结论前面加「当天总观天气」定语，如「今天多云，13:00–17:00 大致有零星小雨」 */
        const wxDay = weatherOf(day, cfg);
        const wxLead = (wxDay.found && wxDay.family && wxDay.family !== "雨") ? (wxDay.family + "，") : " ";
        let title = (heavy ? "⚠  " : "") + label + wxLead + segWetText(seg) + " " + C.rainSizePhrase(seg) +
            (seg.thunder ? "　⚡ 可能打雷" : "");
        let sub;
        if (width < 900) {
            const rateShort = (seg.max_rate || 0) >= 0.1 ? " · 最急 " + C.fmtMm(seg.max_rate) + "/小时" : " · 雨量测不出";
            const probShort = heavy ? ("概率 " + seg.peak + "%") : ("概率 " + seg.peak + "% 不代表雨大");
            let leadShort;
            if (lead > 0)
                leadShort = lead >= 1 ? ("还有 " + Math.trunc(lead) + " 小时开始下") : "还有 " + Math.max(1, Math.trunc(lead * 60)) + " 分钟开始下";
            else
                leadShort = "正在下雨";
            sub = "共下 " + C.fmtMm(seg.total) + rateShort + "　|　" + probShort + "　|　" + leadShort;
        }
        else {
            let rainTxt;
            if ((seg.max_rate || 0) >= 0.1) {
                rainTxt = "这场雨 " + C.fmtMm(seg.total) + " · 最急一小时 " + C.fmtMm(seg.max_rate) + " · " + C.levelFeel(seg.level);
            }
            else {
                rainTxt = "这场雨 " + C.fmtMm(seg.total) + " · 雨量小到测不出来";
            }
            const probNote = "下雨概率 " + seg.peak + "%" + (heavy ? "" : "（不代表雨大）");
            sub = rainTxt + "　|　" + probNote + "　|　" + leadTxt;
        }
        return { title, sub, bg, accent, icon: heavy ? "⚠" : "☂" };
    }
    if (days && days.some(d => d.segments.length)) {
        const d0 = days[0], d1 = days[1] || days[0];
        const rest = C.restMaxProb(d0, nowHour);
        const title = "◔  未来两天没有大概率降雨，先不用特别准备";
        const bg = "#fff8e8", accent = YELLOW;
        const amt = mm => (mm || 0) >= MM_TRACE ? ("全天 " + C.fmtMm(mm)) : "基本无雨";
        let sub;
        if (width < 900) {
            sub = "今天最高 " + (rest === null ? d0.max_prob : rest) + "%　·　明天最高 " + d1.max_prob + "%　·　都没到 " + thr + "% 的大概率线";
        }
        else {
            const todayTxt = rest !== null ? ("今天剩余时段下雨概率最高 " + rest + "%") : "今天已没有剩余时段";
            sub = todayTxt + " · " + amt(d0.total_mm) + "　·　明天下雨概率最高 " + d1.max_prob + "% · " + amt(d1.total_mm) + "　·　都没到 " + thr + "% 的大概率线";
        }
        return { title, sub, bg, accent, icon: "◔" };
    }
    if (days && days.length) {
        const watch = cfg.watch_threshold;
        const d0 = days[0];
        const d1 = days.length > 1 ? days[1] : days[0];
        const v0 = !!d0.valid, v1 = !!d1.valid;
        const dz = ((d0.drizzle || {}).count || 0) + ((d1.drizzle || {}).count || 0);
        if (v0 && v1 && dz) {
            return {
                title: "可能有零星小雨（毛毛雨），带把折叠伞",
                sub: "雨很细，像水雾一样飘 · 今天最高 " + d0.max_prob + "%、明天 " + d1.max_prob + " · 都没到 " + watch + "% 的关注线",
                bg: "#d9e6f8", accent: BLUE, icon: "☂",
            };
        }
        if (v0 && v1) {
            return {
                title: "✓  未来两天没有下雨时段，不用带伞",
                sub: "今天、明天都没有下雨时段（下雨概率最高 " + Math.max(d0.max_prob, d1.max_prob) + "%，没到 " + watch + "% 的关注线）",
                bg: "#edf8f3", accent: GREEN, icon: "✓",
            };
        }
        const good = v0 ? "今天" : "明天";
        const miss = v0 ? "明天" : "今天";
        const gd = v0 ? d0 : d1;
        return {
            title: "✓  " + good + "没有下雨时段，不用带伞",
            sub: miss + "数据缺失（联网后自动补全）　·　" + good + "下雨概率最高 " + gd.max_prob + "%，没到 " + watch + "% 的关注线",
            bg: "#edf8f3", accent: GREEN, icon: "✓",
        };
    }
    return {
        title: "正在获取预报数据…",
        sub: error || "第一次打开需要联网；之后断网也会显示上次的数据",
        bg: "#ffffff", accent: "#98a8b8", icon: "⏳",
    };
}
/* ------------------------------------------------------------------ 当天总观天气
 * 2026-12-05 用户决定：图标与大字结论从「只说降水」改成「总观当天天气」。
 * 口径（用户确认）：
 *   · 取【在校时段】(cfg.school_hours) 内权重最高的那个小时；在校时段没数据才退回全天
 *   · 优先级：雷 > 雨 > 雪 > 雾 > 阴 > 多云 > 晴
 *   · 算「有雨」必须 雨量 ≥ 0.1 毫米 或 天气码 ≥ 80（避免阴天报小雨这种自相矛盾）
 *   · 纯展示层，不改任何分段 / 分级 / 雷雨判定 / 概率校准
 */
const WX_RAIN_MM = 0.1;
/** 这一小时算不算"在下雨/雪" */
function slotIsWet(slot) {
    if (!slot)
        return false;
    return (slot.prcp || 0) >= WX_RAIN_MM || (slot.code || 0) >= 80;
}
/** 天气码 → 权重（越大越"重"） */
function wxWeight(code, wet) {
    if (code === null || code === undefined)
        return 0;
    if (code >= 95)
        return 7; // 雷
    if (code >= 80 && code <= 82)
        return 6; // 阵雨系
    if (code >= 51 && code <= 67)
        return wet ? 6 : 3; // 雨；没雨量就当阴
    if ((code >= 71 && code <= 77) || code === 85 || code === 86)
        return 5; // 雪
    if (code === 45 || code === 48)
        return 4; // 雾
    if (code === 3)
        return 3; // 阴
    if (code === 2)
        return 2; // 多云
    if (code === 0 || code === 1 || code === 32)
        return 1; // 晴
    return 2;
}
/** 权重口径下的"天气大类"短词 */
function wxFamily(code, wet) {
    if (code >= 95)
        return "雷阵雨";
    if (code >= 80 && code <= 82)
        return "阵雨";
    if (code >= 51 && code <= 67)
        return wet ? "雨" : "阴";
    if ((code >= 71 && code <= 77) || code === 85 || code === 86)
        return "雪";
    if (code === 45 || code === 48)
        return "雾";
    if (code === 3)
        return "阴";
    if (code === 2)
        return "多云";
    return "晴";
}
function schoolWindows(cfg) {
    const v = (cfg && cfg.school_hours) || C.DEFAULT_SCHOOL_HOURS;
    return Array.isArray(v) && v.length ? v : C.DEFAULT_SCHOOL_HOURS;
}
function inSchool(hour, wins) {
    for (let i = 0; i < wins.length; i++) {
        if (hour >= wins[i][0] && hour < wins[i][1])
            return true;
    }
    return false;
}
/**
 * 当天总观天气：{ code, family, wet, found }
 * 取在校时段内权重最高的一小时；在校时段全空则退回全天。
 */
function weatherOf(day, cfg) {
    if (!day || !day.slots)
        return { code: null, family: "", wet: false, found: false };
    const wins = schoolWindows(cfg);
    let best = null, bestW = -1, wetAny = false, foundInSchool = false;
    const scan = function (onlySchool) {
        for (let h = 0; h < day.slots.length; h++) {
            const s = day.slots[h];
            if (!s)
                continue;
            if (onlySchool && !inSchool(h, wins))
                continue;
            const wet = slotIsWet(s);
            if (wet)
                wetAny = true;
            if (onlySchool)
                foundInSchool = true;
            const w = wxWeight(s.code, wet);
            if (w > bestW) {
                bestW = w;
                best = s;
            }
        }
    };
    scan(true);
    if (!foundInSchool) {
        bestW = -1;
        best = null;
        scan(false);
    }
    if (!best)
        return { code: null, family: "", wet: false, found: false };
    const wet = slotIsWet(best);
    return { code: best.code, family: wxFamily(best.code, wet), wet: wet, wetAny: wetAny, found: true };
}
/** 小时数 → 短时刻：13 → "13"；13.5 → "13:30" */
function shortHour(h) {
    const v = Math.round(h * 60) / 60;
    const hh = Math.floor(v);
    const mm = Math.round((v - hh) * 60);
    return mm ? hh + ":" + String(mm).padStart(2, "0") : String(hh);
}
/** 浮动按钮上的时段：「12:00–17:00」（2026-12-05 用户要求用完整时刻） */
function barTimeText(seg) {
    if (!seg)
        return "全天无雨";
    const f = C.segFocus(seg);
    const hhmm = function (h) {
        const v = Math.round(h * 60) / 60;
        const hh = Math.floor(v);
        const mm = Math.round((v - hh) * 60);
        return String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
    };
    return hhmm(f[0]) + "–" + hhmm(f[1]);
}
/**
 * 浮动按钮的两行文字：
 *   word —— 结论级别词，取 levelFeel 去掉括号解释（「零星小雨（地皮刚湿）」→「零星小雨」）
 *   time —— 时段小字
 * 只做展示缩写，不改任何气象口径与判定。
 */
/* 按钮文案：概率词 + 雨大小描述（2026-12-06 用户逐条选定，写法 A「带空格」）
 * 概率词按段峰值分档（conservative 模式 watch=40 / alert=70）：
 *   ≥70% → 多半；40–69% → 可能；<40% 或无成段雨 → 应该没雨
 * 雨大小描述按 seg.level 档位（口径与主程序 docs/03 一致）：
 *   毛毛雨 → 细雨如雾 / 小雨 → 有点小雨 / 中雨 → 会下中雨
 *   大雨 → 大雨倾盆 / 暴雨(含大暴雨) → 暴雨如注 / 雷阵雨 → 雷雨交加
 * 宽度实测：最宽「多半 有点小雨」144px，文字区 166px，不改字号。
 * 刻意不出现概率数字：硬约束第 13 条「第一个数字必须是雨量，不是概率」。 */
const BAR_PROB_HIGH = "多半";
const BAR_PROB_MID = "可能";
const BAR_PROB_NONE = "应该没雨";
const BAR_LEVEL_DESC = {
    "毛毛雨": "细雨如雾",
    "小雨": "有点小雨",
    "中雨": "会下中雨",
    "大雨": "大雨倾盆",
    "暴雨": "暴雨如注",
    "大暴雨": "暴雨如注",
};
const BAR_THUNDER_DESC = "雷雨交加";
/** 段峰值 → 概率词 */
function barProbWord(seg) {
    const p = seg && typeof seg.peak === "number" ? seg.peak : 0;
    if (p >= 70)
        return BAR_PROB_HIGH;
    if (p >= 40)
        return BAR_PROB_MID;
    return BAR_PROB_NONE;
}
/** 雨大小档位 → 描述词（无匹配时回退到档位名本身） */
function barLevelDesc(level) {
    return Object.prototype.hasOwnProperty.call(BAR_LEVEL_DESC, level) ? BAR_LEVEL_DESC[level] : String(level || "");
}
function barBrief(day, cfg, nowHour) {
    if (!day)
        return { word: "正在取数", time: "", icon: "cloud" };
    const wx = weatherOf(day, cfg);
    const segs = (day.segments && day.segments) || [];
    /* 2026-12-11（用户定）：浮动按钮只提示「当天还没发生」的降水，且只报今天。
       原来直接取 segments[0] 且完全不看 nowHour——傍晚那一场已经下完了，
       按钮还写「多半 会下中雨」并指着早上 06:00–08:00，而横幅与底部摘要条说的是晚上那一场。
       注意：本函数是插件独有（主程序 rain_forecast.py 只有 day_brief，没有对应函数），
       改它不牵动与 Python 的对拍口径。 */
    const seg = pickUpcomingSeg(day, nowHour);
    const allPast = seg === null && segs.length > 0;
    let word, time;
    if (allPast) {
        /* 今天的雨已经整体过去：不能再说「会下雨」，那是让学生白带伞、也白淋一次 */
        word = day.label === "今日" ? "今天雨已下完" : "雨已下完";
        time = "今天没雨了";
    }
    else if (!seg) {
        /* 没有成段雨：毛毛雨单独提示，其余一律「应该没雨」 */
        const dz = day.drizzle || {};
        word = dz.count ? BAR_PROB_MID + " " + BAR_LEVEL_DESC["毛毛雨"] : BAR_PROB_NONE;
        time = barTimeText(null);
    }
    else {
        const prob = barProbWord(seg);
        const isThunder = seg.thunder || wx.family === "雷阵雨";
        /* 雷雨优先：安全信息放第一行，不等展开页 */
        const desc = isThunder ? BAR_THUNDER_DESC : barLevelDesc(seg.level);
        word = prob === BAR_PROB_NONE ? BAR_PROB_NONE : prob + " " + desc;
        time = barTimeText(seg);
    }
    return { word: word, time: time, icon: wx.family, wx: wx };
}
/**
 * 横幅的「只显示当日」版本（2026-12-11 用户定）。
 *
 * bannerTexts() 内部的 nextAlert() 会顺着天往后找，可能挑到明天那一场，
 * 于是横幅大字写「明天 00:00–03:00 大概有中雨」，而它下面的卡片是今天——
 * 同一屏混着两天，学生不知道该按哪一句准备。
 *
 * 这里只在「横幅本来会指向非今天」时才改写，其余情况原样返回 bannerTexts 的结果：
 *   · 取数中 / 无数据 / 只有一天  → 原样
 *   · 今天本身就有 alert 段       → 原样（横幅已经说的是今天）
 *   · 今天没有、明天有            → 改用 dayBrief(今天) 的现成文案与现成数字
 *
 * 不新造任何句子：title 用 dayBrief 的 head，sub 用它的三项 stats 拼接，
 * accent 用它的 color。最后的「雨已下完」用 GREEN，避免出现
 * 「今天的雨已经下完」配一个橙色「记得带伞」胶囊这种自相矛盾。
 * 明天的雨不会丢——面板底部「另一日摘要条」仍然写着。
 */
function bannerTextsToday(days, cfg, nowHour, width, fetchedAt, error, nowFrac) {
    const full = bannerTexts(days, cfg, nowHour, width, fetchedAt, error, nowFrac);
    if (!days || !days[0] || !days[0].valid)
        return full;
    /* 2026-12-11 用户拍板：横幅和按钮/摘要/卡片胶囊统一。
       今天只要有可用的 dayBrief，就用它——它内部走 pickUpcomingSeg，
       报“最早还没下完的那场雨”。今天没雨/雨已下完也照实说，不再跳到明天。 */
    const b0 = dayBrief(days[0], cfg, nowHour);
    const closing = b0.tag === "已下完";
    return {
        title: b0.head,
        /* 只取后两项：第一项是「全天雨量 / 累计雨量」，雨量胶囊就印在下面那张卡上，
           三项拼起来会把副标撑成两行（实测横幅从 81px 涨到 105px）。 */
        sub: (b0.stats || []).slice(1).map(function (r) { return r[0] + " " + r[1]; }).join("　·　"),
        bg: null, /* ui.js 会用 BANNER_BG[accent] 补上 */
        accent: closing ? GREEN : b0.color,
        icon: "",
        todayOnly: true,
    };
}
module.exports = {
    hourColloquial, segTimeColloquial, segWetText, dayBrief, bannerTexts, bannerTextsToday,
    barBrief, barTimeText, shortHour, pickUpcomingSeg,
    weatherOf, wxFamily, wxWeight, slotIsWet,
};
