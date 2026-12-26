"use strict";
/**
 * weekly.ts —— 7 天逐日展望 + 空气质量（独立模块，不动 core / wording 的气象口径）
 *
 * 输入与 net.ts 一致：Open-Meteo /v1/forecast 的 raw（7 天），
 * 以及 /v1/air-quality 的 raw（独立接口，取不到就整块不显示）。
 * 输出只给界面摆放用，不改今明两天的降水播报。
 *
 * 口径纪律：
 *   · 3 天以外只给「趋势 + 概率」，不给「几点到几点」——起止时刻误差大。
 *   · 缺测一律 null，不显示成 0 或「优」。
 *   · 空气质量 / 紫外线取不到就整块隐藏，绝不影响降水主流程。
 */
import type { RawForecast, PluginConfig } from "./types";
import C = require("./core");

/** 逐日展望（7 天条用） */
interface DayOutlook {
  date_key: string;
  /** 今日 / 明天 / 周X */
  label: string;
  /** WMO 天气码（日间代表码，取当天最多数票，缺失 null） */
  code: number | null;
  tmin: number | null;
  tmax: number | null;
  /** 日最大降水概率（%） */
  max_prob: number | null;
  /** 日累计雨量（毫米） */
  total_mm: number | null;
  /** 日最大阵风（km/h） */
  gust_max: number | null;
  /** 日最大紫外线（UV 指数，仅 GFS 提供） */
  uv_max: number | null;
  /** 一句话趋势，只说概率与雨量，不报时刻 */
  trend: string;
  /** 是否缺测（整天没数据） */
  valid: boolean;
}

/** 逐小时空气质量（当前小时可用，逐日汇总也基于它） */
interface AirQuality {
  /** 更新/取数时刻（北京时间文本） */
  fetchedAt: string;
  /** 当前小时 US AQI（0~500） */
  aqi: number | null;
  /** 中文等级（优 / 良 / 轻度污染 / …） */
  level: string;
  /** 简短行动建议 */
  tip: string;
  /** PM2.5（μg/m³） */
  pm25: number | null;
  /** PM10（μg/m³） */
  pm10: number | null;
  /** 逐日 AQI 均值（键为 YYYY-MM-DD，缺测整天则无该键） */
  daily: Record<string, number>;
  /** 实际请求网址（留证） */
  sourceUrl: string;
}

const WEEKDAY = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function num(v: unknown): number | null {
  return (typeof v === "number" && isFinite(v)) ? v : null;
}

function arr(raw: RawForecast | null | undefined, group: "hourly" | "daily", key: string): unknown[] {
  const g = raw && (raw as Record<string, unknown>)[group];
  if (!g || typeof g !== "object") return [];
  const a = (g as Record<string, unknown>)[key];
  return Array.isArray(a) ? a : [];
}

function dateKeyOf(key: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(key || ""));
  return m ? m[1] : "";
}

function labelOf(key: string, idx: number, baseKey: string): string {
  if (idx === 0) return "今日";
  if (idx === 1) return "明天";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key));
  if (!m) return "周" + idx;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return WEEKDAY[dt.getUTCDay()];
}

/** 一日趋势：只说概率与雨量，不报起止时刻 */
function trendOf(prob: number | null, mm: number | null): string {
  if (prob === null && mm === null) return "暂无数据";
  const p = prob === null ? 0 : prob;
  const r = mm === null ? 0 : mm;
  if (p < 25 && r < 0.1) return "基本无雨";
  if (r >= 20) return "大雨，注意积水";
  if (r >= 8) return "中到大雨";
  if (r >= 2.5) return "有中雨";
  if (r >= 0.5) return "有小雨";
  if (p >= 60) return "下雨概率较高";
  if (p >= 35) return "可能有雨";
  return "零星小雨可能";
}

/** 众数（天气码） */
function modeOf(vals: unknown[]): number | null {
  const cnt = new Map<number, number>();
  for (const v of vals) {
    const n = num(v);
    if (n !== null && n !== 9999) cnt.set(n, (cnt.get(n) || 0) + 1);
  }
  let best: number | null = null, bestN = 0;
  for (const [k, n] of cnt) if (n > bestN) { best = k; bestN = n; }
  return best;
}

/**
 * 从 7 天预报 raw 生成逐日展望。
 * baseKey 是北京时间「今天」的日期键；拿不到时用 daily.time[0]。
 */
function buildOutlook(raw: RawForecast | null | undefined, cfg: PluginConfig, baseKey?: string): DayOutlook[] {
  if (!raw) return [];
  const times = arr(raw, "daily", "time").map(v => dateKeyOf(String(v)));
  if (!times.length) return [];
  const first = baseKey || times[0];
  const htime = arr(raw, "hourly", "time").map(v => dateKeyOf(String(v)));
  const hCode = arr(raw, "hourly", "weather_code");
  const hProb = arr(raw, "hourly", "precipitation_probability");
  const hPrcp = arr(raw, "hourly", "precipitation");

  const col = (key: string) => arr(raw, "daily", key);
  const dMaxProb = col("precipitation_probability_max");
  const dSum = col("precipitation_sum");
  const dTmax = col("temperature_2m_max");
  const dTmin = col("temperature_2m_min");
  const dGust = col("wind_gusts_10m_max");
  const dUv = col("uv_index_max");

  const out: DayOutlook[] = [];
  const limit = Math.min(times.length, Math.max(1, Math.min(16, Number(cfg && cfg.forecast_days) || 7)));
  for (let i = 0; i < limit; i++) {
    const key = times[i];
    if (!key) continue;
    const codes: unknown[] = [], probs: number[] = [], mm: number[] = [];
    for (let j = 0; j < htime.length; j++) {
      if (htime[j] !== key) continue;
      const c = hCode[j];
      if (typeof c === "number" && c !== 9999) codes.push(c);
      const p = num(hProb[j]);
      if (p !== null) probs.push(p);
      const r = num(hPrcp[j]);
      if (r !== null) mm.push(r);
    }
    const maxProb = num(dMaxProb[i]) !== null ? num(dMaxProb[i])
      : (probs.length ? Math.max.apply(null, probs) : null);
    const rawTotal = num(dSum[i]) !== null ? num(dSum[i])
      : (mm.length ? mm.reduce((a, b) => a + b, 0) : null);
    const total = rawTotal === null ? null : Math.round(rawTotal * 10) / 10;
    const r1 = (v: number | null) => v === null ? null : Math.round(v * 10) / 10;
    const tmax = r1(num(dTmax[i]));
    const tmin = r1(num(dTmin[i]));
    const gust = r1(num(dGust[i]));
    const uv = r1(num(dUv[i]));
    const valid = maxProb !== null || total !== null || tmax !== null || tmin !== null;
    out.push({
      date_key: key,
      label: labelOf(key, i, first),
      code: modeOf(codes),
      tmin: tmin,
      tmax: tmax,
      max_prob: maxProb === null ? null : Math.round(maxProb),
      total_mm: total,
      gust_max: gust,
      uv_max: uv,
      trend: trendOf(maxProb, total),
      valid: valid,
    });
  }
  return out;
}

/** US AQI → 中文等级与简短建议 */
function aqiLevel(aqi: number | null): [string, string] {
  if (aqi === null) return ["暂无数据", ""];
  if (aqi <= 50) return ["优", "空气很好，适合户外活动"];
  if (aqi <= 100) return ["良", "空气质量可接受"];
  if (aqi <= 150) return ["轻度污染", "敏感人群减少户外剧烈运动"];
  if (aqi <= 200) return ["中度污染", "减少户外活动，出门戴口罩"];
  if (aqi <= 300) return ["重度污染", "尽量待在室内"];
  return ["严重污染", "避免外出"];
}

/**
 * 从空气质量接口 raw 提取当前小时 AQI + 逐日均值。
 * 当日当前小时按北京时间定位；整列缺测返回 null，不落盘成 0。
 */
function buildAirQuality(raw: RawForecast | null | undefined, fetchedAt: string, sourceUrl: string): AirQuality | null {
  if (!raw) return null;
  const times = arr(raw, "hourly", "time");
  const aqi = arr(raw, "hourly", "us_aqi");
  const pm25 = arr(raw, "hourly", "pm2_5");
  const pm10 = arr(raw, "hourly", "pm10");
  if (!times.length || aqi.length !== times.length) return null;

  /* 北京时间当前小时（UTC+8），与接口 timezone=Asia/Shanghai 对齐 */
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const nowKey = d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") +
    "-" + String(d.getUTCDate()).padStart(2, "0") + "T" + String(d.getUTCHours()).padStart(2, "0") + ":00";
  let idx = times.findIndex(t => String(t).slice(0, 16) === nowKey);
  if (idx < 0) {
    for (let i = 0; i < times.length; i++) {
      const v = num(aqi[i]);
      if (v !== null) { idx = i; break; }
    }
  }
  const curAqi = idx >= 0 ? num(aqi[idx]) : null;
  const curPm25 = idx >= 0 ? num(pm25[idx]) : null;
  const curPm10 = idx >= 0 ? num(pm10[idx]) : null;
  const lv = aqiLevel(curAqi);
  if (curAqi === null) return null;   /* 整块缺测 → 不显示 */

  const sums: Record<string, { sum: number; n: number }> = {};
  for (let i = 0; i < times.length; i++) {
    const v = num(aqi[i]);
    if (v === null) continue;
    const key = dateKeyOf(String(times[i]));
    if (!key) continue;
    if (!sums[key]) sums[key] = { sum: 0, n: 0 };
    sums[key].sum += v;
    sums[key].n += 1;
  }
  const daily: Record<string, number> = {};
  for (const key of Object.keys(sums)) {
    if (sums[key].n > 0) daily[key] = Math.round(sums[key].sum / sums[key].n);
  }
  return {
    fetchedAt: fetchedAt,
    aqi: curAqi,
    level: lv[0],
    tip: lv[1],
    pm25: curPm25,
    pm10: curPm10,
    daily: daily,
    sourceUrl: sourceUrl,
  };
}

export = {
  buildOutlook, buildAirQuality, aqiLevel, trendOf,
};
