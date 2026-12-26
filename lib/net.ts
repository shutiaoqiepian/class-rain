"use strict";
import type { RawForecast, PluginConfig, CacheEntry, FetchResult } from "./types";
import type { AnnoStorageAPI } from "./anno-sdk";
import { decodeUtf8 } from "./utf8";
import { DEFAULTS } from "./config";

/**
 * net.ts —— 取数与缓存
 *
 * 网络通路只有一条：HTTPS 直连 api.open-meteo.com，证书按域名正常校验。
 * 历史上还有两条辅助通路，全部已移除，不要再加回来：
 *   · 关闭证书校验 / 走明文 HTTP —— 安全审查判定为可被中间人篡改预报；
 *   · 「公共 DNS 解析出 IP 再直连」 —— 按公告栏开发者要求移除：
 *     插件不接管 DNS、代理与证书校验，一律交给系统。
 * 持久化也只有一条：SDK 的 anno.storage（内存热路径 + 一份快照），插件不碰文件系统。
 */
/* 运行期只用得到 https：缓存放内存，DNS 与代理交给系统。
   require 的声明只在本文件内生效：不引 @types/node，也不做全局声明。 */
interface HttpsModule {
  request(options: Record<string, unknown>, cb: (res: SimpleResponse) => void): SimpleRequest;
}
declare const require: (id: "https") => HttpsModule;
const https: HttpsModule = require("https");

const API_HOST = "api.open-meteo.com";
const API_PATH = "/v1/forecast";
const UA = "ClassRainForecast-Plugin/1.0 (school announcer)";

/* 核心字段：今明两天的降水算法与文案只认这些，老缓存也必须齐 */
const HOURLY_CORE = [
  "precipitation_probability", "precipitation", "weather_code",
  "temperature_2m", "apparent_temperature", "relative_humidity_2m",
  "wind_speed_10m", "cape",
];
/* 扩展字段：7 天展望与「更多天气」指标用；UV / 能见度只有 GFS 来源，
   回落单 ECMWF 时会整列 null，所以校验只要求「数组存在」，不要求有值。 */
const HOURLY_EXTRA = [
  "dew_point_2m", "cloud_cover", "visibility", "wind_direction_10m",
  "wind_gusts_10m", "surface_pressure", "uv_index",
];
const HOURLY_VARS = HOURLY_CORE.concat(HOURLY_EXTRA).join(",");

const DAILY_CORE = [
  "precipitation_probability_max", "precipitation_sum",
  "temperature_2m_max", "temperature_2m_min", "sunrise", "sunset",
];
const DAILY_EXTRA = [
  "weather_code", "precipitation_hours", "uv_index_max",
  "wind_speed_10m_max", "wind_gusts_10m_max", "wind_direction_10m_dominant",
];
const DAILY_VARS = DAILY_CORE.concat(DAILY_EXTRA).join(",");

/* 多模式聚合需要覆盖的字段表（核心 + 扩展）。
   一家模型整列 null 时按现有 mean/median 口径自动退化成取另一家，不判失败。 */
const AGG_HOURLY = HOURLY_CORE.concat(HOURLY_EXTRA);
const AGG_DAILY = DAILY_CORE.concat(DAILY_EXTRA);

const CACHE_VERSION = 1;
/* 冷启动读快照的等待上限：initialize 的 10 秒预算里，存储读不该占大头 */
const HYDRATE_TIMEOUT_MS = 2000;

/* ---------------------------------------------------------------- 模型
 * buildUrl 始终显式带 models=...：默认主模型 ecmwf_ifs025；配置 ≥2 个模型时先用一次
 * 多模式请求拉取并聚合。整轮取数受 fetch_retry_seconds 总预算限制，主模型/多模式失败后
 * 用剩余预算回落 best_match。实际用的模型与网址写进缓存 meta，页脚按实际显示。 */
const MODEL_PRIMARY = DEFAULTS.forecast_model;
const MODEL_FALLBACK = DEFAULTS.forecast_model_fallback;
const MODEL_FALLBACK_AFTER_SECONDS = DEFAULTS.model_fallback_after_seconds;

/* ------------------------------------------------------------------ URL */
function forecastDaysOf(cfg: PluginConfig): number {
  const n = Number(cfg && cfg.forecast_days);
  if (!Number.isFinite(n) || n < 1) return 7;
  return Math.min(16, Math.round(n));
}

function buildUrl(cfg: PluginConfig, model?: string): string {
  const mdl = String(model || (cfg && cfg.forecast_model) || MODEL_PRIMARY);
  const q = [
    "latitude=" + encodeURIComponent(cfg.latitude),
    "longitude=" + encodeURIComponent(cfg.longitude),
    "hourly=" + HOURLY_VARS,
    "daily=" + DAILY_VARS,
    "timezone=" + encodeURIComponent(cfg.timezone || "Asia/Shanghai"),
    "forecast_days=" + forecastDaysOf(cfg),
    "models=" + encodeURIComponent(mdl).replace(/%2C/g, ","),
  ].join("&");
  return "https://" + API_HOST + API_PATH + "?" + q;
}

/* ------------------------------------------------------------------ HTTP */
/* 响应体上限：插件跑在公告栏主进程里，一个异常的大包会拖垮整个程序。
   上游是固定的可信主机（证书正常校验），正常响应只有几十 KB；1 MB 足够宽松，
   超过就主动断开，而不是无上限地往内存里堆。 */
const MAX_BODY_BYTES = 1024 * 1024;

/**
 * 发一个 GET 请求并取回正文。
 * timeoutMs 有两条：idleMs 是 socket 空闲超时（Node 的 req.setTimeout 语义，
 * 每收到一个分片就重置），deadlineMs 是整个请求的硬上限——服务端慢速滴流时
 * 只有前者会一直等下去。
 */
interface SimpleResponse {
  statusCode?: number;
  on(event: "data", cb: (chunk: Uint8Array) => void): void;
  on(event: "end", cb: () => void): void;
  on(event: "error", cb: (err: unknown) => void): void;
}
interface SimpleRequest {
  setTimeout(ms: number, cb: () => void): void;
  on(event: "error", cb: (err: unknown) => void): void;
  end(): void;
  destroy(err?: Error): void;
}
type RequestFn = (options: Record<string, unknown>, cb: (res: SimpleResponse) => void) => SimpleRequest;

function rawRequest(mod: { request: RequestFn }, options: Record<string, unknown>, timeoutMs: number, deadlineMs?: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let req: SimpleRequest;
    let settled = false;
    let deadlineTimer: ReturnType<typeof setTimeout> | null = null;
    const done = function (fn: () => void) {
      if (settled) return;
      settled = true;
      if (deadlineTimer) { clearTimeout(deadlineTimer); deadlineTimer = null; }
      fn();
    };
    try {
      req = mod.request(options, res => {
        const chunks: Uint8Array[] = [];
        let size = 0;
        res.on("data", c => {
          size += c.length;
          if (size > MAX_BODY_BYTES) {
            try { req.destroy(new Error("响应体超过 " + MAX_BODY_BYTES + " 字节上限")); } catch (e: unknown) { /* ignore */ }
            done(() => reject(new Error("响应体超过 " + MAX_BODY_BYTES + " 字节上限")));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => {
          const body = decodeUtf8(chunks);
          const status = res.statusCode || 0;
          if (status >= 200 && status < 300) done(() => resolve(body));
          else done(() => reject(new Error("HTTP " + status + ": " + body.slice(0, 200))));
        });
        res.on("error", function (e: unknown) { done(() => reject(e)); });
      });
    } catch (e) { done(() => reject(e)); return; }
    req.setTimeout(timeoutMs, () => { req.destroy(new Error("timeout " + timeoutMs + "ms")); });
    req.on("error", (e: unknown) => done(() => reject(e)));
    /* 硬上限：整体超时兜底，不受分片重置影响 */
    if (deadlineMs && deadlineMs > 0) {
      deadlineTimer = setTimeout(function () {
        try { req.destroy(new Error("deadline " + deadlineMs + "ms")); } catch (e: unknown) { /* ignore */ }
        done(() => reject(new Error("请求超过总时限 " + deadlineMs + "ms")));
      }, deadlineMs);
    }
    req.end();
  });
}

/** HTTPS 直连（唯一通路） */
function httpsGet(url: string, timeoutMs: number): Promise<string> {
  const u = new URL(url);
  /* 硬上限取空闲超时的 2 倍：既给慢速但有进展的响应留余地，
     又保证单次请求不会无限期挂住 */
  return rawRequest(https, {
    host: u.hostname, port: 443, path: u.pathname + u.search,
    method: "GET", headers: { "User-Agent": UA, "Accept": "application/json" },
  }, timeoutMs, timeoutMs * 2);
}

/* ------------------------------------------------------------------ 校验 */
/* 原校验只判「有 hourly.time 且有雨量或概率数组」，
 *   以下情况都会放行，等到 buildDays 才炸或算出错数：
 *   · 数组长度对不上（time 72 条、precipitation 48 条）→ 下标越界
 *   · 整包是错误页被当成 JSON 解析出的对象（只有 code/message）
 *   · 数值数组里混进 null/NaN（Open-Meteo 缺测会这样）→ 概率雨量变成 NaN
 *   这里只加「结构性」检查，不改变任何已合法数据的判定结果。 */
function validate(raw: RawForecast | null | undefined): boolean {
  if (!raw || typeof raw !== "object") return false;
  const h = raw.hourly;
  if (!h || !Array.isArray(h.time) || !h.time.length) return false;
  if (!Array.isArray(h.precipitation) && !Array.isArray(h.precipitation_probability)) return false;
  const n = h.time.length;
  /* 时间必须是严格的 ISO 串（时 00–23、分 00），否则 bjNow/日期切分全错 */
  for (let i = 0; i < n; i++) {
    const tm = /^(\d{4}-\d{2}-\d{2})T(\d{2}):00(?::00)?$/.exec(String(h.time[i]));
    if (!tm) return false;
    const th = Number(tm[2]);
    if (th < 0 || th > 23) return false;
  }
  /* 只校验核心字段：老缓存（3 天 / 8 字段）必须照样能读回，
     扩展字段缺失只影响 7 天展望与更多天气，不影响今明两天的降水播报。 */
  for (const k of HOURLY_CORE) {
    if (!Array.isArray(h[k]) || h[k].length !== n) return false;
  }
  /* daily 也必须存在且长度与 time 对得上（缺了 buildDays 会取不到 tmin/tmax） */
  const d = raw.daily;
  if (!d || !Array.isArray(d.time) || !d.time.length) return false;
  for (const k of DAILY_CORE) {
    if (!Array.isArray(d[k]) || d[k].length !== d.time.length) return false;
  }
  /* 至少有一天是可用的概率或雨量，避免整包是错误页 */
  const probOk = Array.isArray(h.precipitation_probability) && h.precipitation_probability.some(v => typeof v === "number");
  const mmOk = Array.isArray(h.precipitation) && h.precipitation.some(v => typeof v === "number");
  if (!probOk && !mmOk) return false;
  return true;
}

/* ------------------------------------------------------------------ 多模式融合
 * Open-Meteo 的 models= 可以逗号分隔同时取多套模式；响应里各变量按
 * 「变量名_模型名」后缀返回（如 precipitation_probability_ecmwf_ifs025），
 * time 轴共享。这里把它们聚合成一套「单模型形状」的 raw，让 buildDays
 * 与后面整条链路零改动。口径（《算法准确率提升Agent文档》）：
 *   概率取多模式平均；雨量取中位；其余标量取均值；CAPE 取中位；
 *   weather_code 取多数票（平票回落到主模型）；日出日落取主模型。
 * 任何必需数组缺失/长度不齐 → 返回 null（上层回落单模型）。 */
function multiModelsOf(cfg: PluginConfig): string[] {
  const s = String((cfg && cfg.forecast_models) || "").trim();
  if (!s) return [];
  const arr = s.split(",").map(x => x.trim()).filter(Boolean);
  return arr.length >= 2 ? arr : [];
}

function majorityCode(vals: unknown[], cols: unknown[][], models: string[], primary: string, i: number): number | null {
  const cnt = new Map<number, number>();
  for (const v of vals) { if (typeof v === "number" && isFinite(v) && v !== 9999) cnt.set(v, (cnt.get(v) || 0) + 1); }
  let best: number | null = null, bestN = -1; const tied: number[] = [];
  for (const [k, n] of cnt) {
    if (n > bestN) { bestN = n; best = k; tied.length = 0; tied.push(k); }
    else if (n === bestN) { tied.push(k); }
  }
  if (best === null) return null;
  if (tied.length === 1) return best;
  const pi = models.indexOf(primary);
  const pv = (pi >= 0 && pi < cols.length) ? cols[pi][i] : null;
  if (typeof pv === "number" && isFinite(pv) && tied.indexOf(pv) >= 0) return pv;
  return best;
}

function aggregateMultiModel(raw: RawForecast, models: string[], primary: string): RawForecast | null {
  if (!raw || typeof raw !== "object") return null;
  if (!Array.isArray(models) || models.length < 2) return null;
  const h = raw.hourly;
  if (!h || !Array.isArray(h.time) || !h.time.length) return null;
  const n = h.time.length;
  const prim = String(primary || models[0]);

  const num = (v: unknown): number | null => (typeof v === "number" && isFinite(v) && v !== 9999) ? v : null;
  const mean = (vals: unknown[]): number | null => {
    const xs = vals.map(num).filter((v): v is number => v !== null);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const median = (vals: unknown[]): number | null => {
    const xs = vals.map(num).filter((v): v is number => v !== null).sort((a, b) => a - b);
    if (!xs.length) return null;
    const m = Math.floor(xs.length / 2);
    return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
  };
  /* 阵风 / 紫外线取两家较大值：预报保守取风险较高的一侧，
     且一家整列 null 时自动退化为取另一家（UV 只有 GFS 提供）。 */
  const maxNonNull = (vals: unknown[]): number | null => {
    const xs = vals.map(num).filter((v): v is number => v !== null);
    return xs.length ? Math.max.apply(null, xs) : null;
  };
  const units: Record<string, unknown> = {};
  if (h.hourly_units && typeof h.hourly_units === "object") Object.assign(units, h.hourly_units);

  const hourly: Record<string, unknown[]> = { time: h.time.slice() };
  const hourlyUnits: Record<string, string> = { time: "iso8601" };
  for (const v of AGG_HOURLY) {
    const cols = models.map(m => h[v + "_" + m]).filter(a => Array.isArray(a) && a.length === n);
    if (cols.length !== models.length) {
      /* 核心字段缺一家 → 整包不可用；扩展字段缺 → 跳过该列，不影响降水主流程 */
      if (HOURLY_CORE.indexOf(v) >= 0) return null;
      continue;
    }
    const agg = new Array(n);
    for (let i = 0; i < n; i++) {
      const vals = cols.map(a => a[i]);
      if (v === "precipitation" || v === "cape") agg[i] = median(vals);
      else if (v === "wind_gusts_10m" || v === "uv_index" || v === "visibility") agg[i] = maxNonNull(vals);
      else if (v === "weather_code") agg[i] = majorityCode(vals, cols, models, prim, i);
      else agg[i] = mean(vals);
    }
    hourly[v] = agg;
    hourlyUnits[v] = String(units[v + "_" + models[0]] || units[v + "_" + models[1]] || "");
  }

  const d: Record<string, unknown[]> = raw.daily || {};
  const daily: Record<string, unknown[]> = { time: Array.isArray(d.time) ? d.time.slice() : [] };
  for (const v of AGG_DAILY) {
    const cols = models.map(m => d[v + "_" + m]).filter(a => Array.isArray(a) && a.length === daily.time.length);
    if (cols.length !== models.length) {
      if (DAILY_CORE.indexOf(v) >= 0) return null;
      continue;
    }
    const agg = new Array(daily.time.length);
    for (let i = 0; i < daily.time.length; i++) {
      const vals = cols.map(a => a[i]);
      if (v === "precipitation_sum") agg[i] = median(vals);
      else if (v === "wind_gusts_10m_max" || v === "uv_index_max") agg[i] = maxNonNull(vals);
      else if (v === "weather_code" || v === "wind_direction_10m_dominant") {
        const a = cols[0][i];
        agg[i] = num(a);
      } else agg[i] = mean(vals);
    }
    daily[v] = agg;
  }
  const pickPrimary = (key: string): unknown[] | null => {
    const pi = models.indexOf(prim);
    const from = (pi >= 0 && Array.isArray(d[key + "_" + prim])) ? d[key + "_" + prim] : null;
    if (from) return from.slice();
    for (const m of models) { if (Array.isArray(d[key + "_" + m])) return d[key + "_" + m].slice(); }
    return null;
  };
  const dayCols: Record<string, unknown[]> = daily;
  dayCols.sunrise = pickPrimary("sunrise") || [];
  dayCols.sunset = pickPrimary("sunset") || [];

  return {
    latitude: raw.latitude, longitude: raw.longitude,
    utc_offset_seconds: raw.utc_offset_seconds,
    timezone: raw.timezone, timezone_abbreviation: raw.timezone_abbreviation,
    elevation: raw.elevation,
    hourly: hourly, hourly_units: hourlyUnits,
    daily: daily,
    _multi_models: models.slice(),
  };
}

/* 多模式响应的结构校验。多模式下各变量按「变量名_模型名」后缀返回，
   单模型的 validate() 不认这种结构，所以这里单独校验：
   每个模型、每个必需变量的数组都要齐，缺一个都判失败（宁可回落单模型）。 */
function validateMulti(raw: RawForecast | null | undefined, models: string[]): boolean {
  if (!raw || typeof raw !== "object") return false;
  const h = raw.hourly;
  if (!h || !Array.isArray(h.time) || !h.time.length) return false;
  if (!Number.isFinite(Date.parse(String(h.time[0])))) return false;
  const n = h.time.length;
  if (!Array.isArray(models) || models.length < 2) return false;
  /* 核心字段每家都必须齐；扩展字段按需，缺失只影响 7 天展望 / 更多天气 */
  for (const v of HOURLY_CORE) {
    for (const m of models) {
      const a = h[v + "_" + m];
      if (!Array.isArray(a) || a.length !== n) return false;
    }
  }
  const d = raw.daily;
  if (!d || !Array.isArray(d.time) || !d.time.length) return false;
  return true;
}

/* ------------------------------------------------------------------ 单次请求 */
/** 一次请求的结果（失败原因随返回值走，不再用会被并发覆盖的模块级变量） */
interface RaceOutcome {
  raw: RawForecast | null;
  name: string;
  error: string;
}
async function raceOnce(cfg: PluginConfig, timeoutMs: number, model: string, validateFn?: (raw: RawForecast | null | undefined) => boolean): Promise<RaceOutcome> {
  const url = buildUrl(cfg, model);
  const name = "HTTPS直连";
  const okRaw = validateFn || validate;
  try {
    const body = await httpsGet(url, timeoutMs);
    let raw;
    try { raw = JSON.parse(body); } catch (e) { throw new Error("JSON 解析失败"); }
    if (!okRaw(raw)) throw new Error("数据结构不合法");
    return { raw: raw, name: name, error: "" };
  } catch (e: unknown) {
    return { raw: null, name: name, error: String((e && (e as { message?: unknown }).message) || e) };
  }
}

/** 轮间退避：0.6 → 0.9 → 1.4 → 2.2 → 3.4 → 5（封顶） */
function backoffMs(round: number): number {
  const r = Math.max(1, Math.trunc(round || 1));
  return Math.min(5000, 600 * Math.pow(1.55, r - 1));
}

/** 单个模型跑一轮「重试风暴」：预算内反复重试，返回 {raw, source, error, rounds} */
async function runStorm(cfg: PluginConfig, model: string, budgetMs: number, onProgress?: (round: number, sec: number, model?: string) => void, startedAt?: number, validateFn?: (raw: RawForecast | null | undefined) => boolean) {
  const perTryMs = Math.max(2000, Math.min(30000, (cfg.fetch_timeout_seconds || 6) * 1000));
  const cap = Math.max(0, Number(budgetMs) || 0);
  const start = startedAt || Date.now();
  let round = 0;
  let lastErr = "";

  if (cap <= 0) return { raw: null, source: "", error: "请求预算已用完", rounds: 0 };
  while (true) {
    const left = cap - (Date.now() - start);
    if (left <= 0) break;   /* 请求前先判剩余预算，<=0 不再发请求 */
    round += 1;
    if (onProgress) { try { onProgress(round, Math.round((Date.now() - start) / 1000), model); } catch (e) { /* ignore */ } }
    const tryMs = Math.max(1, Math.min(perTryMs, left));
    const got = await raceOnce(cfg, tryMs, model, validateFn);
    if (got.raw) return { raw: got.raw, source: got.name, error: "", rounds: round };
    lastErr = "第 " + round + " 轮全部通路失败：" + got.name + "=" + got.error;
    /* 所有通路口径一致地回 4xx，说明请求本身非法（比如模型名写错）——再重试一万次
       也是同一句话，立刻停下让上层去回落，别拿用户的等待撞墙。 */
    if (/^HTTP 4\d\d/.test(got.error)) break;
    const remain = cap - (Date.now() - start);
    if (remain <= 0) break;
    const wait = Math.min(backoffMs(round), remain);
    await new Promise(r => setTimeout(r, wait));
  }
  return { raw: null, source: "", error: lastErr, rounds: round };
}

/**
 * 取数：在同一总预算内先尝试配置的多模式融合（≥2 个模型时），再尝试主模型并限时回落 best_match。
 * onProgress(round, elapsedSec, model) 可选。
 * 返回 { raw, source, fetchedAt, error, model, url, fallback, rounds }
 *   model —— 这次实际用的模型 id（多模式是逗号列表，回落是 best_match）
 *   url   —— 这次实际请求的完整网址（供事后复查）
 */
async function fetchWeather(cfg: PluginConfig, onProgress?: (round: number, sec: number, model?: string) => void): Promise<FetchResult> {
  const budgetMs = Math.max(0, (cfg.fetch_retry_seconds === undefined ? 120 : cfg.fetch_retry_seconds) * 1000);
  const start = Date.now();
  const primary = String(cfg.forecast_model || MODEL_PRIMARY);
  const fallback = String(cfg.forecast_model_fallback || MODEL_FALLBACK);
  const fbSec = Number(cfg.model_fallback_after_seconds);
  const fbAfterMs = (Number.isFinite(fbSec) && fbSec > 0 ? fbSec : MODEL_FALLBACK_AFTER_SECONDS) * 1000;
  if (budgetMs <= 0) {
    return { raw: null, source: "", fetchedAt: "", error: "请求预算为 0（fetch_retry_seconds）",
      model: "", url: buildUrl(cfg, primary), fallback: false, rounds: 0 };
  }

  /* forecast_models 配了 ≥2 个模型时，先做一次多模式融合取数。
     单个请求同时拉多套模式，聚合成一套数据；失败（网络或结构不齐）就照旧走
     下面的单模型链路，不改变任何现有口径。forecast_models 留空 → 跳过融合走单模型。 */
  const multis = multiModelsOf(cfg);
  if (multis.length >= 2) {
    const multiStr = multis.join(",");
    const rM = await runStorm(cfg, multiStr, Math.min(budgetMs, fbAfterMs), onProgress, start,
      function (raw) { return validateMulti(raw, multis); });
    if (rM.raw) {
      const agg = aggregateMultiModel(rM.raw, multis, primary);
      if (agg) {
        return { raw: agg, source: rM.source, fetchedAt: nowText(), error: "",
          model: multiStr, url: buildUrl(cfg, multiStr), fallback: false, rounds: rM.rounds, multi: true };
      }
    }
  }

  /* 主模型先拿 min(总预算, 回落等待) 的时间，不把整段预算耗在一家身上 */
  const r1 = await runStorm(cfg, primary, Math.min(budgetMs, fbAfterMs), onProgress, start);
  if (r1.raw) {
    return { raw: r1.raw, source: r1.source, fetchedAt: nowText(), error: "",
      model: primary, url: buildUrl(cfg, primary), fallback: false, rounds: r1.rounds };
  }
  if (primary === fallback) {
    return { raw: null, source: "", fetchedAt: "", error: r1.error,
      model: "", url: buildUrl(cfg, primary), fallback: false, rounds: r1.rounds };
  }
  /* 主模型全灭 → 回落 best_match，把剩下的预算全给它 */
  const leftMs = Math.max(0, budgetMs - (Date.now() - start));
  if (leftMs <= 0) {
    return { raw: null, source: "", fetchedAt: "", error: r1.error + "；总预算已用完，未再回落",
      model: "", url: buildUrl(cfg, primary), fallback: false, rounds: r1.rounds };
  }
  const r2 = await runStorm(cfg, fallback, leftMs, onProgress);   /* 独立起点：把剩余预算全给它 */
  if (r2.raw) {
    return { raw: r2.raw, source: r2.source, fetchedAt: nowText(), error: "",
      model: fallback, url: buildUrl(cfg, fallback), fallback: true, rounds: r1.rounds + r2.rounds };
  }
  return { raw: null, source: "", fetchedAt: "", error: r1.error + "；回落 " + fallback + " 仍失败：" + r2.error,
    model: "", url: buildUrl(cfg, primary), fallback: true, rounds: r1.rounds + r2.rounds };
}

function nowText(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " +
    p(d.getHours()) + ":" + p(d.getMinutes());
}

/* ------------------------------------------------------------------ 空气质量（独立失败域）
 * 独立主机、独立请求，取不到直接返回 null，绝不影响降水主流程。
 * 与预警一样是「附加信息」：界面拿到 null 就整块不显示。 */
const AQ_HOST = "air-quality-api.open-meteo.com";
const AQ_PATH = "/v1/air-quality";
const AQ_VARS = "pm2_5,pm10,us_aqi,european_aqi";

function buildAirQualityUrl(cfg: PluginConfig): string {
  const q = [
    "latitude=" + encodeURIComponent(cfg.latitude),
    "longitude=" + encodeURIComponent(cfg.longitude),
    "hourly=" + AQ_VARS,
    "timezone=" + encodeURIComponent(cfg.timezone || "Asia/Shanghai"),
    "forecast_days=" + forecastDaysOf(cfg),
  ].join("&");
  return "https://" + AQ_HOST + AQ_PATH + "?" + q;
}

interface AirQualityResult {
  raw: RawForecast | null;
  url: string;
  fetchedAt: string;
  error: string;
}

async function fetchAirQuality(cfg: PluginConfig, timeoutMs?: number): Promise<AirQualityResult> {
  const url = buildAirQualityUrl(cfg);
  /* 空气质量是附加信息，接口偶发慢到 6~7 秒；给独立宽松超时 + 一次重试，
     失败也只返回 null，绝不阻塞或影响降水取数。 */
  const ms = Math.max(15000, Math.min(30000, (timeoutMs || Math.max(15, cfg.fetch_timeout_seconds || 6)) * 1000));
  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const body = await httpsGet(url, ms);
      let raw: RawForecast;
      try { raw = JSON.parse(body) as RawForecast; } catch (e) { throw new Error("空气质量 JSON 解析失败"); }
      const h = raw && raw.hourly;
      if (!h || !Array.isArray(h.time) || !Array.isArray(h.us_aqi)) throw new Error("空气质量数据结构不合法");
      return { raw: raw, url: url, fetchedAt: nowText(), error: "" };
    } catch (e: unknown) {
      lastErr = String((e && (e as { message?: unknown }).message) || e);
      if (/^HTTP 4\d\d/.test(lastErr)) break;   /* 参数错误重试无意义 */
    }
  }
  return { raw: null, url: url, fetchedAt: "", error: lastErr };
}

/* ------------------------------------------------------------------ 缓存
 * 内存是热路径，持久化交给 SDK 的 anno.storage（按插件 ID 隔离、异步、原子落盘），
 * 插件自己不碰文件。启动时 hydrateCache() 读回上一次成功的快照，
 * 取数成功后 saveCache() 顺手异步写回；写失败只记日志，不影响播报。 */
let memoryCache: CacheEntry | null = null;

/** 直接用 SDK 的 AnnoStorageAPI（不再自己另造一套同形接口） */
type KeyValueStore = AnnoStorageAPI;

const CACHE_KEY = "forecast-snapshot";
let store: KeyValueStore | null = null;
let storeErrorLog: (msg: string) => void = function () {};

/** initialize 时注入 anno.storage 与日志出口 */
function setStore(next: KeyValueStore | null, onError?: (msg: string) => void): void {
  store = next;
  if (typeof onError === "function") storeErrorLog = onError;
}

/** 从持久化存储读回上次的快照；返回是否读到可用数据。失败时通过 storeErrorLog 记日志并按无缓存处理 */
async function hydrateCache(): Promise<boolean> {
  if (!store) return false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    /* 加超时兜底：initialize 有 10 秒预算，store.get() 若一直不返回，
       插件会判初始化失败、界面空白。宁可按「没有缓存」处理，也不能卡住启动。 */
    const timeout = new Promise<undefined>(function (resolve) {
      timer = setTimeout(function () { timer = null; resolve(undefined); }, HYDRATE_TIMEOUT_MS);
    });
    const saved = await Promise.race([
      store.get<CacheEntry>(CACHE_KEY),
      timeout,
    ]);
    if (!saved || typeof saved !== "object") return false;
    if (saved.cache_version !== CACHE_VERSION) return false;
    if (!validate(saved.raw)) return false;
    memoryCache = saved;
    return true;
  } catch (e) {
    storeErrorLog("读回天气快照失败（按无缓存处理）：" + String((e && (e as Error).message) || e));
    return false;
  } finally {
    if (timer) { clearTimeout(timer); timer = null; }
  }
}

/** 把当前内存快照写回存储。调用方不必 await（saveCache 内部 fire-and-forget） */
async function persistCache(): Promise<void> {
  if (!store || !memoryCache) return;
  try {
    await store.set(CACHE_KEY, memoryCache);
  } catch (e) {
    storeErrorLog("写入天气快照失败（不影响本次播报）：" + String((e && (e as Error).message) || e));
  }
}

function loadCache(): CacheEntry | null {
  if (!memoryCache) return null;
  if (memoryCache.cache_version !== CACHE_VERSION) return null;
  if (!validate(memoryCache.raw)) return null;
  return memoryCache;
}

function clearCache(): void {
  memoryCache = null;
}

/** 留证。
 *  把「请求了哪个网址、实际用了哪个模型、走的哪条通路、什么时候取的」写进缓存 meta。
 *  纯附加字段：旧缓存没有 meta 照样能读，因此不升 cache_version。 */
function buildCachePayload(raw: RawForecast, fetchedAt: string, source: string, meta?: Record<string, unknown>): CacheEntry {
  const payload: CacheEntry = { raw: raw, fetched_at: fetchedAt, source: source, cache_version: CACHE_VERSION };
  const m = (meta && typeof meta === "object") ? meta : {};
  payload.meta = {
    model: String(m.model || ""),
    url: String(m.url || ""),
    transport: String(m.transport || source || ""),
    fetched_at: String(fetchedAt || ""),
    saved_at: nowText(),
    app: "class-rain-plugin",
  };
  return payload;
}

function saveCache(raw: RawForecast, fetchedAt: string, source: string, meta?: Record<string, unknown>): boolean {
  try {
    memoryCache = buildCachePayload(raw, fetchedAt, source, meta);
    void persistCache();   /* 异步落盘；失败只记日志，不阻塞播报 */
    return true;
  } catch (e) {
    storeErrorLog("保存天气快照失败：" + String((e && (e as Error).message) || e));
    return false;
  }
}

/** 读缓存里的留证信息；旧缓存没有 meta 时缺的字段返回空串，transport 回退到 cache.source */
function cacheMeta(cache?: CacheEntry | null): { model: string; url: string; transport: string; fetched_at: string } {
  const m = (cache && cache.meta) || {};
  return {
    model: String(m.model || ""),
    url: String(m.url || ""),
    transport: String(m.transport || (cache && cache.source) || ""),
    fetched_at: String(m.fetched_at || (cache && cache.fetched_at) || ""),
  };
}

/** 缓存年龄（小时）；解析失败返回 null */
function cacheAgeHours(cache?: CacheEntry | null): number | null {
  if (!cache || !cache.fetched_at) return null;
  const t = Date.parse(String(cache.fetched_at).replace(" ", "T"));
  if (!isFinite(t)) return null;
  return (Date.now() - t) / 3600000;
}

function isStale(cache?: CacheEntry | null, staleHours?: number): boolean {
  /* fetched_at 缺失/非法时，cacheAgeHours 返回 null。
     旧写法「null 就当没过期」会让坏缓存永远不失效，这里改判为过期。 */
  if (!cache) return true;
  const age = cacheAgeHours(cache);
  if (age === null) return true;
  const limit = (typeof staleHours === "number" && isFinite(staleHours) && staleHours >= 0)
    ? staleHours : DEFAULTS.staleHours;
  return age > limit;
}

export = {
  buildUrl, validate, validateMulti, raceOnce, fetchWeather, runStorm, backoffMs,
  multiModelsOf, aggregateMultiModel, majorityCode,
  loadCache, saveCache, clearCache, cacheMeta, buildCachePayload, cacheAgeHours, isStale,
  setStore, hydrateCache, persistCache, CACHE_KEY,
  HOURLY_VARS, DAILY_VARS, HOURLY_CORE, HOURLY_EXTRA, DAILY_CORE, DAILY_EXTRA,
  AGG_HOURLY, AGG_DAILY, forecastDaysOf,
  buildAirQualityUrl, fetchAirQuality,
  MODEL_PRIMARY, MODEL_FALLBACK, MODEL_FALLBACK_AFTER_SECONDS,
};
