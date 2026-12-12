"use strict";
/**
 * history.js —— 预报历史与观测真值回填（R0 第一环）
 *
 * 目的：把插件每次取到的预报记成一条条「目标小时」记录，再由 obs.js 用
 * 真观测（Open-Meteo Archive API）回填 actual_prcp，供 tools/accuracy_report.js
 * 计算 POD / FAR / CSI / Brier。这是《算法准确率提升 Agent 文档》R0 在
 * 公告栏真实运行环境里的内嵌实现——教室机没有 cron、没有 Python，只能
 * 由插件自己的定时器来攒样本。
 *
 * 纪律（沿用文档 §3 红线）：
 *   - actual_prcp 只允许写观测源；模式值一律不写进 actual_prcp（#36）。
 *   - 只记录「未来小时」的预报（target_hour > fetched_at），过去的再报不算预报。
 *   - 同一目标小时保留 fetched_at 最新的那次预测（幂等，重启/重载不重复记账）。
 *   - 滚动保留 MAX_DAYS 天，防止文件无限膨胀。
 *   - 只做纯计算与 JSON 读写，不联网、不碰 DOM。
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const C = require("./core.js");

const HISTORY_PATH = path.join(os.homedir(), ".class_rain_forecast_plugin_history.json");
const VERSION = 1;
const MAX_DAYS = 45;

function defaultPath(fp) { return fp || HISTORY_PATH; }

function isoMs(s) {
  const t = Date.parse(String(s || "").replace(" ", "T"));
  return Number.isFinite(t) ? t : null;
}

function load(fp) {
  try {
    const d = JSON.parse(fs.readFileSync(defaultPath(fp), "utf8"));
    if (!d || d.version !== VERSION || !Array.isArray(d.records)) return [];
    return d.records;
  } catch (e) { return []; }
}

function save(recs, fp) {
  const p = defaultPath(fp);
  const tmp = p + ".tmp";
  try {
    fs.writeFileSync(tmp, JSON.stringify({ version: VERSION, updated_at: new Date().toISOString(), records: recs }), "utf8");
    fs.renameSync(tmp, p);
    return true;
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (e2) { /* ignore */ }
    return false;
  }
}

function prune(recs) {
  const cutoff = Date.now() - MAX_DAYS * 24 * 3600 * 1000;
  return (recs || []).filter(r => {
    const t = isoMs(r && r.target_hour);
    return Number.isFinite(t) && t >= cutoff;
  });
}

function targetHourOf(dayKey, hour) {
  return String(dayKey || "") + "T" + String(hour).padStart(2, "0") + ":00";
}

/** 该小时落在哪场雨段里（不在任何段 → "none"） */
function periodTypeOf(day, hour) {
  if (!day || !Array.isArray(day.segments)) return "none";
  for (const s of day.segments) {
    if (hour >= Math.floor(s.start) && hour < Math.ceil(s.end)) return s.period_type;
  }
  return "none";
}

function inSchoolOf(cfg, hour) {
  const wins = (cfg && cfg._school_hours) || C.schoolHoursOf(cfg);
  for (const w of wins) { if (hour >= w[0] && hour < w[1]) return true; }
  return false;
}

/**
 * 把 days[0..1] 的未来小时预报写进历史。返回新增（或刷新）条数。
 * meta = { model, source, fetchedAt }
 */
function recordDay(days, cfg, meta, fp) {
  if (!Array.isArray(days)) return 0;
  const fetchedMs = isoMs(meta && meta.fetchedAt);
  if (!Number.isFinite(fetchedMs)) return 0;
  const recs = load(fp);
  const byKey = new Map(recs.map(r => [r.target_hour, r]));
  let changed = 0;

  for (const day of days) {
    if (!day || !day.valid || !Array.isArray(day.slots)) continue;
    for (let h = 0; h < day.slots.length; h++) {
      const s = day.slots[h];
      if (!s) continue;
      const th = targetHourOf(day.date_key, h);
      const thMs = isoMs(th);
      if (!Number.isFinite(thMs) || thMs <= fetchedMs) continue; // 过去的再报不算预报
      const entry = {
        target_hour: th,
        predicted_prob: (typeof s.prob === "number" && isFinite(s.prob)) ? s.prob : null,
        predicted_prcp: (typeof s.prcp === "number" && isFinite(s.prcp)) ? s.prcp : null,
        predicted_code: (typeof s.code === "number" && isFinite(s.code)) ? s.code : null,
        period_type: periodTypeOf(day, h),
        in_school: inSchoolOf(cfg, h),
        watch_threshold: Number(cfg && cfg.watch_threshold) || 40,
        fetched_at: String(meta.fetchedAt || ""),
        model: String(meta.model || ""),
        source: String(meta.source || ""),
        actual_prcp: null,
        actual_source: "",
        obs_valid: false,
      };
      const prev = byKey.get(th);
      const prevMs = prev ? isoMs(prev.fetched_at) : null;
      if (!prev || !Number.isFinite(prevMs) || prevMs < fetchedMs) {
        // 已回填的观测跟着保留，不被新预报覆盖
        if (prev && prev.obs_valid) {
          entry.actual_prcp = prev.actual_prcp;
          entry.actual_source = prev.actual_source;
          entry.obs_valid = true;
        }
        byKey.set(th, entry);
        changed++;
      }
    }
  }
  save(prune(Array.from(byKey.values())), fp);
  return changed;
}

/**
 * 用真观测回填 actual_prcp。obsList = [{ target_hour, mm, source }]。
 * 已有观测的记录不覆盖。返回新回填条数。
 */
function mergeObs(obsList, fp) {
  if (!Array.isArray(obsList) || !obsList.length) return 0;
  const recs = load(fp);
  const byKey = new Map(recs.map(r => [r.target_hour, r]));
  let n = 0;
  for (const o of obsList) {
    const th = String(o && o.target_hour || "");
    const mm = Number(o && o.mm);
    if (!th || !Number.isFinite(mm) || mm < 0) continue;
    const rec = byKey.get(th);
    if (!rec || rec.obs_valid) continue;
    rec.actual_prcp = mm;
    rec.actual_source = String(o.source || "archive");
    rec.obs_valid = true;
    n++;
  }
  save(prune(Array.from(byKey.values())), fp);
  return n;
}

function stats(fp) {
  const recs = load(fp);
  return {
    total: recs.length,
    observed: recs.filter(r => r.obs_valid).length,
    inSchool: recs.filter(r => r.in_school).length,
  };
}

module.exports = {
  HISTORY_PATH, VERSION, MAX_DAYS,
  load, save, prune, recordDay, mergeObs, stats,
  targetHourOf, periodTypeOf, inSchoolOf, isoMs,
};
