"use strict";
import type { Slot, Segment, Day, Banner, BannerNoData, NextAlert, RawForecast, PluginConfig } from "./types";
import { DEFAULTS } from "./config";
/**
 * core.ts —— 降水分析内核
 *
 * 这是 rain_forecast.py 里「取数之后、画界面之前」那一段的**逐条移植**：
 * 数值合法性 → 逐时概率校准 → 分段 → 雨量分级 → 对流分级 → 时段汇总。
 *
 * 移植纪律（很重要）：
 *   1. 常量、阈值、判定顺序必须与原程序**一字不差**，否则同一天会出现
 *      「桌面说小雨、公告栏说中雨」。
 *   2. 每个函数上方保留原程序的注释要点，改动时先看注释再动代码。
 *   3. 本文件**只做纯计算**，不碰 DOM、不联网、不读文件——这样才能单独对拍。
 */

/* ------------------------------------------------------------------ 常量 */
const MM_TRACE = 0.05;          // 小于该值视为「没有可测雨量」
const MM_RAIN = 0.5;            // 大于该值视为「确实会下」，给概率设下限
const PROB_CAP_DRY = 20;        // 雨量≈0 且天气码显示无雨 → 概率封顶
const PROB_CAP_TRACE = 45;      // 雨量≈0 但天气码是雨 → 可能只飘几滴，封顶
const PROB_CAP_TRACE_CONV = 60; // 对流小时：格点平均雨量被摊薄，雨量小 ≠ 不会下

const SHORT_HEAVY_MMH = 20.0;       // 短时强降水：1 小时 ≥20 毫米
const SHORT_HEAVY_EXTREME_MMH = 50.0;
const CONV_CORR_HOURS = 3;
const STRAT_CORR_HOURS = 6;
const CONV_WORD = ["普通降水", "可能带雷电", "雷阵雨", "强雷阵雨"];

const DRIZZLE_CODES = [51, 53, 55, 56, 57];

const NMC_MISSING = 9999;

const DEFAULT_SCHOOL_HOURS: [number, number][] = DEFAULTS.school_hours;

const WMO: Record<number, string> = {
  0: "晴", 1: "大致晴", 2: "局部多云", 3: "阴",
  45: "雾", 48: "冻雾",
  51: "零星小雨", 53: "毛毛雨", 55: "密毛毛雨",
  56: "冻毛毛雨", 57: "浓冻毛毛雨",
  61: "小雨", 63: "中雨", 65: "大雨",
  66: "冻雨", 67: "强冻雨",
  71: "小雪", 73: "中雪", 75: "大雪", 77: "米雪",
  80: "阵雨（说来就来）", 81: "强阵雨（下得急）", 82: "猛烈阵雨（又急又大）",
  85: "阵雪", 86: "强阵雪",
  95: "雷阵雨", 96: "雷阵雨伴冰雹", 99: "强雷阵雨伴冰雹",
};

/* ------------------------------------------------------------------ 数值 */
function clamp(v: number, lo: number, hi: number): number { return Math.max(lo, Math.min(hi, v)); }

/** Python 的 round()（银行家舍入），保证与主程序结果逐位一致 */
function pyRound(x: number): number {
  if (!isFinite(x)) return x;
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return (f % 2 === 0) ? f : f + 1;
}
function round1(x: number): number { return pyRound(x * 10) / 10; }

/** 只有真正的数字才算数（布尔、字符串一律不算） */
function asNum(v: unknown): number | null {
  return (typeof v === "number" && isFinite(v)) ? v : null;
}

/** 接口数值合法性：非数字 / 9999 哨兵 / NaN / 超出区间 → null */
function num(v: unknown, lo: number, hi: number): number | null {
  let x;
  if (typeof v === "number") x = v;
  else if (typeof v === "string" && v.trim() !== "") x = Number(v);
  else return null;
  if (!isFinite(x)) return null;
  if (x === NMC_MISSING) return null;
  if (lo !== undefined && lo !== null && !(x >= lo)) return null;
  if (hi !== undefined && hi !== null && !(x <= hi)) return null;
  return x;
}

/** 气温合法性：海口实测/预报在 -15~55℃ 之间 */
function tempC(v: unknown): number | null { return num(v, -15.0, 55.0); }

/** 体感气温（BOM 表观温度 AT = Ta + 0.33e − 0.70ws − 4.00） */
function apparentTemp(t: number | null, rh: number | null, ws: number | null): number | null {
  if (t === null || t === undefined || rh === null || rh === undefined) return null;
  const e = (rh / 100.0) * 6.105 * Math.exp(17.27 * t / (237.7 + t));
  const w = (ws === null || ws === undefined) ? 0.0 : ws;
  const at = t + 0.33 * e - 0.70 * w - 4.00;
  return isFinite(at) ? at : null;
}

/* ------------------------------------------------------------------ 分级 */
/** 小时雨强分级（毛毛雨单列） */
function rateLevel(mmh: number | null): string {
  if (mmh === null || mmh === undefined || mmh < 0.1) return "无明显降水";
  if (mmh < 0.5) return "毛毛雨";
  if (mmh < 2.5) return "小雨";
  if (mmh < 8.0) return "中雨";
  if (mmh < 16.0) return "大雨";
  return "暴雨";
}

/** 24 小时累计降水量等级 */
function totalLevel(mm: number | null): string {
  if (mm === null || mm === undefined || mm < 0.1) return "无降水";
  if (mm < 1) return "毛毛雨";
  if (mm < 10) return "小雨";
  if (mm < 25) return "中雨";
  if (mm < 50) return "大雨";
  if (mm < 100) return "暴雨";
  return "大暴雨";
}

/** 大气不稳定度 0~10：只看 CAPE 与湿度 */
function convIndex(cape: number | null, rh: number | null): number {
  let idx = 0;
  const c = asNum(cape);
  if (c !== null) {
    const ths = [[400, 1], [800, 2], [1500, 4], [2400, 6], [3200, 8]];
    for (const [th, val] of ths) { if (c >= th) idx = val; }
  }
  const r = asNum(rh);
  if (r !== null && r >= 80) idx += 1;
  return Math.trunc(clamp(idx, 0, 10));
}

/** 逐小时对流等级 0~3 */
function convLevel(code: number | null, cape: number | null, prcp: number | null, rh: number | null): number {
  const c = asNum(code);
  const mmhRaw = asNum(prcp);
  const mmh = mmhRaw === null ? 0.0 : mmhRaw;
  const raining = mmh >= MM_RAIN || (c !== null && c >= 51);
  if (!raining) return 0;
  if (c !== null && c >= 96) return 3;
  if (mmh >= SHORT_HEAVY_MMH) return 3;
  if (c !== null && c >= 95) return convIndex(cape, rh) >= 4 ? 3 : 2;
  if (c !== null && c >= 80 && c <= 82) return 2;
  if (c !== null && c >= 51) {
    const ci = convIndex(cape, rh);
    return ci >= 6 ? 2 : (ci >= 4 ? 1 : 0);
  }
  return 0;
}

/** 时段内「至少被淋到一次」的概率（%） */
function segAnyProb(probs: number[], conv: boolean): number {
  const ps = [];
  for (const p of probs) {
    if (typeof p === "number" && isFinite(p)) ps.push(clamp(p, 0, 100) / 100);
  }
  if (!ps.length) return 0;
  const peak = Math.max.apply(null, ps);
  if (ps.length === 1) return Math.trunc(pyRound(peak * 100));
  let ind = 1.0;
  for (const p of ps) ind *= (1.0 - p);
  ind = 1.0 - ind;
  const lam = clamp(1.0 / (conv ? CONV_CORR_HOURS : STRAT_CORR_HOURS), 0, 1);
  const q = peak + (ind - peak) * lam;
  return Math.trunc(pyRound(clamp(q, peak, 0.99) * 100));
}

/** 这场雨里最猛的一段（最多 3 小时） */
function burstCore(items: Slot[]): [number, number, number] | null {
  if (!items || !items.length) return null;
  const rates = items.map(it => { const v = asNum(it.prcp); return v === null ? 0.0 : v; });
  const mx = Math.max.apply(null, rates);
  if (mx < MM_RAIN) return null;
  const k = rates.indexOf(mx);
  const edge = Math.max(MM_RAIN, mx * 0.4);
  let lo = k, hi = k;
  while (lo > 0 && (hi - lo) < 2 && rates[lo - 1] >= edge) lo -= 1;
  while (hi < rates.length - 1 && (hi - lo) < 2 && rates[hi + 1] >= edge) hi += 1;
  return [items[lo].hour, items[hi].hour + 1, round1(mx)];
}

/** 这一小时算不算「会在外面飘几滴」的毛毛雨 */
function isDrizzle(s: Slot | null): boolean {
  if (!s) return false;
  /* 概率缺失(null)时不能当 0 直接否掉：天气码或雨量单独也能认出毛毛雨 */
  const prob = typeof s.prob === "number" ? s.prob : null;
  if (prob !== null && prob <= 0) return false;
  const code = s.code;
  if (code !== null && code !== undefined &&
      code >= DRIZZLE_CODES[0] && code <= DRIZZLE_CODES[DRIZZLE_CODES.length - 1]) return true;
  const mm = s.prcp || 0;
  return mm >= MM_TRACE && mm < MM_RAIN && (s.rh || 0) >= 85;
}

function reconcileProb(prob: number | null, prcp: number | null, code: number | null, cape: number | null, rh: number | null): number | null {
  if (prob === null || prob === undefined) return null;
  const p = Number(prob);
  const mm = (typeof prcp === "number" && isFinite(prcp)) ? prcp : 0.0;
  const conv = convLevel(code, cape, mm, rh) >= 2;
  if (mm < MM_TRACE) {
    let cap;
    if (code !== null && code !== undefined && code >= 51) {
      cap = conv ? PROB_CAP_TRACE_CONV : PROB_CAP_TRACE;
    } else {
      cap = PROB_CAP_DRY;
    }
    return Math.trunc(pyRound(Math.min(p, cap)));
  }
  if (mm >= MM_RAIN) {
    let floor;
    if (mm < 2) floor = conv ? 50 : 40;
    else if (mm < 5) floor = conv ? 65 : 55;
    else floor = conv ? 80 : 70;
    return Math.trunc(pyRound(Math.max(p, Math.min(floor, 95))));
  }
  return Math.trunc(pyRound(p));
}

/* ------------------------------------------------------------------ 文案（数值部分） */
function fmtMm(mm: number): string {
  if (mm === null || mm === undefined) return "—";
  if (mm < 0.05) return "不到 0.1 毫米";
  if (mm >= 100) return pyRound(mm).toFixed(0) + " 毫米";
  return mm.toFixed(1) + " 毫米";
}

function totalText(mm: number): string {
  if (mm === null || mm === undefined) return "雨量 —";
  if (mm < MM_TRACE) return "不下雨";
  return "预计共下 " + fmtMm(mm);
}

function mmPhrase(mm: number): string {
  if (typeof mm !== "number" || !isFinite(mm)) return "雨量 —";
  if (mm < MM_TRACE) return "雨量测不出来";
  return "雨量 " + fmtMm(mm) + "（" + rateLevel(mm) + "）";
}

/* level 是 rateLevel/totalLevel 产出的**中文分级名**（「小雨」「中雨」…），不是数值。 */
function levelFeel(level: string): string {
  const feels: Record<string, string> = {
    "毛毛雨": "零星小雨（地皮刚湿）",
    "小雨": "小雨（淋一会儿衣服会湿）",
    "中雨": "中雨（需要伞）",
    "大雨": "大雨（伞也难挡）",
    "暴雨": "暴雨（别出门）",
    "大暴雨": "暴雨（别出门）",
    "无明显降水": "基本不下雨",
    "无降水": "雨量可以忽略",
  };
  return Object.prototype.hasOwnProperty.call(feels, level) ? feels[level] : level;
}

function wmoText(code: number | null): string {
  if (code === null || code === undefined) return "—";
  return Object.prototype.hasOwnProperty.call(WMO, code) ? WMO[code] : "—";
}

function segTimeText(seg: { start: number; end: number }): string {
  const end = seg.end >= 24 ? "24:00" : String(seg.end).padStart(2, "0") + ":00";
  return String(seg.start).padStart(2, "0") + ":00–" + end;
}

function segSpanText(seg: Segment): string {
  if (seg.hours >= 12) return "全天大部分时段";
  return segTimeText(seg);
}

/* ------------------------------------------------------------------ 雨量优先（V1.10） */
const RED = "#c43636";
const ORANGE = "#a85000";
const BLUE = "#2465d6";
const GREEN = "#117a52";
const YELLOW = "#946000";

function rainSizePhrase(seg: Segment): string {
  if (!seg) return "暂时没有预报数据";
  const rate = seg.max_rate || 0;
  const total = seg.total || 0;
  if (total < MM_TRACE || rate < 0.1) return "大概飘点小雨";
  const map: Record<string, string> = {
    "无明显降水": "大概飘点小雨",
    "毛毛雨": "大概有零星小雨",
    "小雨": "大概有小雨",
    "中雨": "大概有中雨",
    "大雨": "大概会下大雨",
    "暴雨": "大概有暴雨",
  };
  const lv = rateLevel(rate);
  return Object.prototype.hasOwnProperty.call(map, lv) ? map[lv] : "大概有雨";
}

function rainColor(mmh: number): string {
  if (mmh === null || mmh === undefined || mmh < 0.1) return "#8fa9c4";
  if (mmh < 0.5) return "#7fb2d9";
  if (mmh < 2.5) return "#3f8fc4";
  if (mmh < 8.0) return "#e0a53a";
  if (mmh < 16.0) return "#e2762e";
  return RED;
}

function rainTone(seg: Segment): [string, string] {
  if (seg.short_heavy || (seg.max_rate || 0) >= 8.0) return ["#fff0f0", RED];
  if ((seg.max_rate || 0) >= 2.5) return ["#fff5e9", ORANGE];
  return ["#eef5fd", BLUE];
}

function probColor(p: number): string {
  if (p === null || p === undefined) return "#5f748d";
  if (p >= 65) return RED;
  if (p >= 40) return ORANGE;
  return "#5f748d";
}

function wetSpan(items: Slot[]): [number, number, number] | null {
  const wet: [number, number][] = [];
  for (const it of items) {
    const mm = it.prcp || 0;
    if (mm >= MM_TRACE) wet.push([Math.trunc(it.hour), mm]);
  }
  if (!wet.length) return null;
  const blocks: [number, number][][] = [];
  let cur: [number, number][] = [];
  for (const [h, mm] of wet) {
    if (cur.length && h !== cur[cur.length - 1][0] + 1) { blocks.push(cur); cur = []; }
    cur.push([h, mm]);
  }
  if (cur.length) blocks.push(cur);
  let best = blocks[0], bestSum = -Infinity;
  for (const b of blocks) {
    let s = 0; for (const [, m] of b) s += m;
    if (s > bestSum) { bestSum = s; best = b; }
  }
  let sum = 0; for (const [, m] of best) sum += m;
  return [best[0][0], best[best.length - 1][0] + 1, round1(sum)];
}

function segFocus(seg: Segment): [number, number] {
  const b = seg.burst;
  if (b && (b[0] > seg.start || b[1] < seg.end)) return [b[0], b[1]];
  if (seg.wet_narrow) return [seg.wet_start, seg.wet_end];
  return [seg.start, seg.end];
}

function chartAxisMax(slots: (Slot | null)[]): number {
  const vals = [];
  for (let i = 0; i < 24; i++) {
    const s = (slots && i < slots.length) ? slots[i] : null;
    vals.push(s ? (Number(s.prcp) || 0) : 0);
  }
  const mx = Math.max.apply(null, vals.concat([0]));
  if (mx < MM_TRACE) return 1.0;
  const steps = [0.5, 1.0, 2.0, 3.0, 5.0, 8.0, 10.0, 15.0, 20.0, 30.0, 40.0, 50.0, 75.0, 100.0, 200.0];
  for (const v of steps) { if (v >= mx * 1.15) return v; }
  return 200.0;
}

function axisLabel(v: number): string {
  // Python "%g" 的等价：去掉多余的 0
  if (Number.isInteger(v)) return String(v);
  return String(Number(v.toPrecision(6)));
}

/* ------------------------------------------------------------------ 分段 */
function makeSegment(items: Slot[], alertThreshold: number, schoolHours: number[][], thunderCape: number, shortHeavyMmh: number): Segment {
  const probs = items.map(i => i.prob || 0);
  const prcps = items.map(i => i.prcp || 0);
  const allCodes: number[] = [];
  for (const it of items) if (it.code !== null && it.code !== undefined) allCodes.push(it.code);
  const rainCodes = allCodes.filter(c => c >= 51);
  const descCode = (function () {
    if (rainCodes.length) return mostCommon(rainCodes);
    if (allCodes.length) return mostCommon(allCodes);
    return null;
  })();
  const peak = Math.max.apply(null, probs);
  const mx = Math.max.apply(null, prcps);
  const capes: number[] = [];
  for (const it of items) if (it.cape !== null && it.cape !== undefined) capes.push(it.cape);
  const thunder = allCodes.some(c => c >= 95) ||
    (capes.length > 0 && Math.max.apply(null, capes) >= thunderCape && peak >= 50);

  const levels = items.map(i => convLevel(i.code, i.cape, i.prcp, i.rh));
  const convLvl = levels.length ? Math.max.apply(null, levels) : 0;
  const convIdxs = items.map(i => convIndex(i.cape, i.rh));
  const convIdx = convIdxs.length ? Math.max.apply(null, convIdxs) : 0;
  const thunderFinal = thunder || convLvl >= 3;

  const pAny = segAnyProb(probs, convLvl >= 2);
  const burst = burstCore(items);
  const wet = wetSpan(items);
  const startH = items[0].hour;
  const endH = items[items.length - 1].hour + 1;
  const sh = schoolHours || DEFAULT_SCHOOL_HOURS;

  const midH = (startH + endH) / 2;
  const convective = convLvl >= 2 || thunderFinal || (capes.length > 0 && Math.max.apply(null, capes) >= 800);
  let periodType;
  if (convective && midH >= 13 && midH <= 17) periodType = "afternoon_seabreeze";
  else if (convective && (midH >= 20 || midH <= 2)) periodType = "night_conv";
  else if (convective && midH >= 6 && midH <= 9) periodType = "morning_conv";
  else if (!convective && items.length >= 6) periodType = "frontal";
  else periodType = "stratiform";

  const school = sh.some(([a, b]) => startH < b && endH > a);

  let avgSum = 0; for (const p of probs) avgSum += p;

  return {
    start: startH,
    end: endH,
    hours: items.length,
    peak: peak,
    avg: pyRound(avgSum / probs.length),
    total: round1(prcps.reduce((a, b) => a + b, 0)),
    max_rate: round1(mx),
    level: rateLevel(mx),
    desc: wmoText(descCode),
    alert: peak >= alertThreshold,
    thunder: thunderFinal,
    school: school,
    period_type: periodType,
    conv_level: convLvl,
    conv_word: CONV_WORD[convLvl],
    conv_index: convIdx,
    p_any: pAny,
    short_heavy: mx >= shortHeavyMmh,
    burst: burst,
    wet_start: wet ? wet[0] : startH,
    wet_end: wet ? wet[1] : endH,
    wet_mm: wet ? wet[2] : 0.0,
    wet_narrow: !!(wet && (wet[0] > startH || wet[1] < endH)),
  };
}

function mostCommon(arr: number[]): number | null {
  const cnt = new Map();
  for (const v of arr) cnt.set(v, (cnt.get(v) || 0) + 1);
  let best = null, bestN = -1;
  for (const [k, n] of cnt) { if (n > bestN) { bestN = n; best = k; } }
  return best;
}

function buildSegments(slots: (Slot | null)[], cfg: PluginConfig): Segment[] {
  const watch = cfg.watch_threshold;
  const schoolHours = cfg._school_hours || DEFAULT_SCHOOL_HOURS;
  const thunderCape = Math.trunc(cfg.thunder_cape || 800);
  const shortHeavy = Number(cfg.short_heavy_mmh || SHORT_HEAVY_MMH);

  const rainy = (s: Slot): boolean => (s.prob || 0) >= watch || (s.prcp || 0) >= MM_RAIN;

  const segs: Segment[] = [];
  let cur: Slot[] = [];
  for (const s of slots) {
    if (s !== null && s !== undefined && rainy(s)) cur.push(s);
    else {
      if (cur.length) { segs.push(makeSegment(cur, cfg.alert_threshold, schoolHours, thunderCape, shortHeavy)); cur = []; }
    }
  }
  if (cur.length) segs.push(makeSegment(cur, cfg.alert_threshold, schoolHours, thunderCape, shortHeavy));

  segs.sort((x, y) => {
    const ax = x.alert ? 1 : 0, ay = y.alert ? 1 : 0;
    if (ax !== ay) return ay - ax;
    return x.start - y.start;
  });
  return segs;
}

export = {
  MM_TRACE, MM_RAIN, PROB_CAP_DRY, PROB_CAP_TRACE, PROB_CAP_TRACE_CONV,
  SHORT_HEAVY_MMH, SHORT_HEAVY_EXTREME_MMH, CONV_WORD, DRIZZLE_CODES,
  DEFAULT_SCHOOL_HOURS, WMO,
  RED, ORANGE, BLUE, GREEN, YELLOW,
  clamp, pyRound, round1, asNum, num, tempC, apparentTemp,
  rateLevel, totalLevel, convIndex, convLevel, segAnyProb, burstCore, isDrizzle,
  reconcileProb, fmtMm, totalText, mmPhrase, levelFeel, wmoText, segTimeText, segSpanText,
  rainSizePhrase, rainColor, rainTone, probColor, wetSpan, segFocus, chartAxisMax, axisLabel,
  makeSegment, buildSegments, mostCommon,
  buildDays, bannerNoData, nextAlert, restMaxProb, schoolHoursOf,
  bjNow, bjHour, bjDateKey, parseLocalHour,
};

/* ------------------------------------------------------------------ 时间 */
/** 北京时间（用 UTC 分量读取）：offset 默认 +8 小时 */
function bjNow(raw?: RawForecast | null): Date {
  const off = (raw && typeof raw.utc_offset_seconds === "number") ? raw.utc_offset_seconds : 28800;
  return new Date(Date.now() + off * 1000);
}
function bjHour(raw?: RawForecast | null): number { return bjNow(raw).getUTCHours(); }
function bjDateKey(raw?: RawForecast | null): string {
  const d = bjNow(raw);
  return d.getUTCFullYear() + "-" +
    String(d.getUTCMonth() + 1).padStart(2, "0") + "-" +
    String(d.getUTCDate()).padStart(2, "0");
}
function addDaysKey(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.getUTCFullYear() + "-" +
    String(dt.getUTCMonth() + 1).padStart(2, "0") + "-" +
    String(dt.getUTCDate()).padStart(2, "0");
}
/** "2026-12-03T17:00" → { key:"2026-12-03", hour:17 }；只接受 00–23 时、00 分 */
function parseLocalHour(s: unknown): { key: string; hour: number } | null {
  if (typeof s !== "string") return null;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):00(?::00)?$/.exec(s);
  if (!m) return null;
  const hh = Number(m[2]);
  if (hh < 0 || hh > 23) return null;
  return { key: m[1], hour: hh };
}

/** 从 config 解析在校时段，格式异常一律回退默认 */
function schoolHoursOf(cfg: PluginConfig): [number, number][] {
  const v = cfg && cfg.school_hours;
  if (!Array.isArray(v) || !v.length) return DEFAULT_SCHOOL_HOURS;
  const out: [number, number][] = [];
  for (const p of v) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const a = Number(p[0]), b = Number(p[1]);
    if (isFinite(a) && isFinite(b) && a >= 0 && a < b && b <= 30) out.push([a, b]);
  }
  return out.length ? out : DEFAULT_SCHOOL_HOURS;
}

/* ------------------------------------------------------------------ 建报表 */
/**
 * 把逐小时数据切成「今日 / 次日」两张报表。
 * raw 必须是 Open-Meteo 的原始 hourly/daily 结构。
 */
function buildDays(raw: RawForecast, cfg: PluginConfig, nowHour?: number): Day[] {
  const h = (raw && raw.hourly) || {};
  const times = h.time || [];
  const cols: Record<string, unknown[]> = {
    precipitation_probability: h.precipitation_probability || [],
    precipitation: h.precipitation || [],
    weather_code: h.weather_code || [],
    temperature_2m: h.temperature_2m || [],
    apparent_temperature: h.apparent_temperature || [],
    relative_humidity_2m: h.relative_humidity_2m || [],
    wind_speed_10m: h.wind_speed_10m || [],
    cape: h.cape || [],
  };
  const at = (name: string, i: number) => {
    const a = cols[name];
    return (i < a.length) ? asNum(a[i]) : null;
  };

  const daily: Record<string, unknown[]> = (raw && raw.daily) || {};
  const dtimes = daily.time || [];
  const dat = (name: string, idx: number) => {
    const a = daily[name] || [];
    if (!(idx >= 0 && idx < a.length)) return null;
    const v = asNum(a[idx]);
    return v === null ? null : v;
  };

  const baseKey = bjDateKey(raw);
  const days = [];

  for (let k = 0; k < 2; k++) {
    const key = addDaysKey(baseKey, k);
    const slots = new Array(24).fill(null);

    for (let i = 0; i < times.length; i++) {
      const ph = parseLocalHour(times[i]);
      if (!ph || ph.key !== key) continue;
      const pRaw = num(at("precipitation_probability", i), 0, 100);
      const mm = num(at("precipitation", i), 0, 300);
      const code = num(at("weather_code", i), 0, 99);
      const cp = num(at("cape", i), 0, 6000);
      const rh = num(at("relative_humidity_2m", i), 0, 100);
      const tC = tempC(at("temperature_2m", i));
      let feels = tempC(at("apparent_temperature", i));
      if (feels === null) {
        const wsKmh = num(at("wind_speed_10m", i), 0.0, 250.0);
        feels = apparentTemp(tC, rh, wsKmh === null ? null : wsKmh / 3.6);
      }
      slots[ph.hour] = {
        hour: ph.hour,
        prob: reconcileProb(pRaw, mm, code, cp, rh),
        prob_raw: pRaw,
        prcp: mm,
        code: code,
        temp: tC,
        feels: feels,
        rh: rh,
        cape: cp,
        conv: convLevel(code, cp, mm, rh),
        conv_idx: convIndex(cp, rh),
      };
    }

    const present = slots.filter(s => s !== null);
    const di = dtimes.indexOf(key);
    /* 有效数据 = 至少有一个「雨量或概率」观测；只有时间行不算。缺测(null) 不能当 0。 */
    const validHours = present.filter(s => s.prob_raw !== null || s.prcp !== null).length;
    let hourlyTotal = 0;
    for (const s of present) if (s.prcp !== null) hourlyTotal += s.prcp;
    hourlyTotal = round1(hourlyTotal);
    let hourlyPeak = 0;
    for (const s of present) if (s.prob !== null && s.prob > hourlyPeak) hourlyPeak = s.prob;
    const tem = present.filter(s => s.temp !== null).map(s => s.temp);
    const fe = present.filter(s => s.feels !== null).map(s => s.feels);

    const dTmax = tempC(dat("temperature_2m_max", di));
    const dTmin = tempC(dat("temperature_2m_min", di));

    const segs = buildSegments(slots, cfg);

    const covered = new Set();
    for (const sg of segs) {
      for (let hh = Math.trunc(sg.start); hh < Math.trunc(sg.end); hh++) covered.add(hh);
    }
    const driz = present.filter(s => !covered.has(s.hour) && isDrizzle(s));

    let drizTotal = 0;
    for (const s of driz) drizTotal += (s.prcp || 0);

    days.push({
      date_key: key,
      label: k === 0 ? "今日" : "次日",
      slots: slots,
      segments: segs,
      valid: validHours > 0,
      valid_hours: validHours,
      drizzle: {
        hours: driz.map(s => s.hour),
        count: driz.length,
        total: round1(drizTotal),
        max_prob: driz.length ? Math.max.apply(null, driz.map(s => s.prob || 0)) : 0,
      },
      max_prob: Math.trunc(hourlyPeak),
      total_mm: round1(hourlyTotal),
      tmax: dTmax !== null ? dTmax : (tem.length ? Math.max.apply(null, tem) : null),
      tmin: dTmin !== null ? dTmin : (tem.length ? Math.min.apply(null, tem) : null),
      feels_max: fe.length ? Math.max.apply(null, fe) : null,
      sunrise: (di >= 0 && (daily.sunrise || []).length > di && typeof daily.sunrise[di] === "string") ? String(daily.sunrise[di]) : null,
      sunset: (di >= 0 && (daily.sunset || []).length > di && typeof daily.sunset[di] === "string") ? String(daily.sunset[di]) : null,
    });
  }
  return days;
}

/** 两天都没有有效小时 → 返回「没数据」横幅；否则 null */
function bannerNoData(days: Day[] | null, fetchedAt?: string): BannerNoData | null {
  if (!days || !days.length) return null;
  if (days.some(d => d.valid)) return null;
  const sub = "上次成功数据：" + (fetchedAt || "未知时间") + "。请检查网络连接，稍后自动重试";
  return ["⚠  暂时没有可用的预报数据", sub, "#fff4e8", ORANGE];
}

/**
 * 下一场高概率降雨（用于横幅与倒计时）。
 * 注意：seg.start/end 是「当天第几小时」，必须加上 day*24 才能和 nowHour 比较，
 * 否则明天下午的雨会被判成「已经过去」（原来的 bug）。
 */
function nextAlert(days: Day[], nowHour: number, alertThreshold: number): NextAlert | null {
  for (let k = 0; k < days.length; k++) {
    const day = days[k];
    const offset = k * 24;
    for (const seg of day.segments) {
      if (!seg.alert) continue;
      const startAbs = offset + seg.start;
      const endAbs = offset + seg.end;
      if (endAbs > nowHour) {
        return { day: day, seg: seg, start: startAbs, end: endAbs, offset: offset };
      }
    }
  }
  return null;
}

/** 今天「还没过完的小时」里的最高下雨概率 */
function restMaxProb(day: Day, nowHour: number): number | null {
  if (!day || !day.valid) return null;
  const ps = [];
  const h0 = Math.floor(nowHour);
  for (let i = h0; i < (day.slots || []).length; i++) {
    const sl = day.slots[i];
    if (sl) ps.push(Math.trunc(sl.prob || 0));
  }
  return ps.length ? Math.max.apply(null, ps) : null;
}
