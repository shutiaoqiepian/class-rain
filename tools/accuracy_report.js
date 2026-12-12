#!/usr/bin/env node
"use strict";
/**
 * accuracy_report.js —— 命中率 / 可靠性评分（R0 第三环）
 *
 * 用法：
 *   node tools/accuracy_report.js                  # 读默认历史文件，打印摘要
 *   node tools/accuracy_report.js <history.json>   # 指定文件
 *   node tools/accuracy_report.js --json           # 输出 JSON（便于存档基线）
 *
 * 口径（《算法准确率提升 Agent文档》§8，不许各写各的）：
 *   - 有雨事件（在校时段主口径）：观测小时 precipitation ≥ 0.1 mm；
 *     带伞事件：≥ 0.5 mm。
 *   - 预报有雨判定：校准后 prob ≥ watch_threshold 或 prcp ≥ 0.5 mm。
 *   - 只统计 obs_valid（真观测回填）的记录；模式回填一律不算。
 *   - 样本门槛：至少 30 天、且 ≥3 次有雨事件；不满足只做参考，不上线。
 */
const H = require("../lib/history.js");

const MM_RAIN = 0.5;
const OBS_RAIN_THRESHOLDS = [0.1, 0.5];

function rainPred(r) {
  const p = r.predicted_prob;
  const mm = r.predicted_prcp;
  return (typeof p === "number" && isFinite(p) && p >= (Number(r.watch_threshold) || 40)) ||
    (typeof mm === "number" && isFinite(mm) && mm >= MM_RAIN);
}

function scored(records) {
  return (records || []).filter(r => r && r.obs_valid &&
    typeof r.actual_prcp === "number" && isFinite(r.actual_prcp) &&
    typeof r.predicted_prob === "number" && isFinite(r.predicted_prob));
}

function filterBy(records, f) { return scored(records).filter(f); }

/** 对一组记录计算 POD / FAR / CSI / Brier 与可靠性表 */
function compute(records) {
  const recs = scored(records);
  const out = { n: recs.length, thresholds: {}, reliability: [], sampleOk: null };

  for (const th of OBS_RAIN_THRESHOLDS) {
    let hits = 0, misses = 0, fa = 0, cn = 0, brier = 0, brierN = 0;
    for (const r of recs) {
      const t = r.actual_prcp >= th ? 1 : 0;
      const pred = rainPred(r);
      if (pred && t) hits++;
      else if (pred && !t) fa++;
      else if (!pred && t) misses++;
      else cn++;
      const p = r.predicted_prob / 100;
      if (isFinite(p)) { brier += (p - t) * (p - t); brierN++; }
    }
    const obsRain = hits + misses;
    const predRain = hits + fa;
    out.thresholds[String(th)] = {
      threshold: th,
      hits, misses, false_alarms: fa, correct_neg: cn,
      obs_rain: obsRain, pred_rain: predRain,
      POD: obsRain ? hits / obsRain : null,
      FAR: predRain ? fa / predRain : null,
      CSI: (hits + misses + fa) ? hits / (hits + misses + fa) : null,
      Brier: brierN ? brier / brierN : null,
      BrierN: brierN,
    };
  }

  // 可靠性表：prob 分 10 档（0–10% … 90–100%），对照实况有雨频率（0.1 口径）
  for (let b = 0; b < 10; b++) {
    const lo = b * 10, hi = lo + 10;
    let n = 0, sum = 0, obs = 0;
    for (const r of recs) {
      const p = r.predicted_prob;
      if (p >= lo && p < hi) { n++; sum += p; obs += (r.actual_prcp >= 0.1 ? 1 : 0); }
    }
    out.reliability.push({
      bin: lo + "–" + hi + "%", n,
      meanProb: n ? sum / n : null,
      obsFreq: n ? obs / n : null,
    });
  }

  const daySpan = recs.length ? (() => {
    const ts = recs.map(r => H.isoMs(r.target_hour)).filter(Number.isFinite);
    return ts.length ? (Math.max.apply(null, ts) - Math.min.apply(null, ts)) / 86400000 : 0;
  })() : 0;
  out.sampleOk = daySpan >= 30 && (out.thresholds["0.1"].obs_rain || 0) >= 3;
  return out;
}

function fmtPct(x, digits) {
  if (x === null || x === undefined || !isFinite(x)) return "  — ";
  return (x * 100).toFixed(digits === undefined ? 1 : digits) + "%";
}

function summarize(records) {
  const all = compute(records);
  const school = compute(filterBy(records, r => r.in_school));
  const byType = {};
  for (const r of scored(records)) {
    const t = r.period_type || "none";
    (byType[t] = byType[t] || []).push(r);
  }
  return { all, school, byType: Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, compute(v)])) };
}

function renderText(summary, records) {
  const lines = [];
  const head = (name, c) => {
    lines.push("== " + name + "（n=" + c.n + (c.sampleOk ? "，样本达标" : "，样本未达标（≥30天且≥3次有雨）") + "） ==");
    for (const th of OBS_RAIN_THRESHOLDS) {
      const t = c.thresholds[String(th)];
      lines.push("  阈值 " + th + " mm：POD " + fmtPct(t.POD) + "  FAR " + fmtPct(t.FAR) +
        "  CSI " + fmtPct(t.CSI) + "  Brier " + (t.Brier === null ? "—" : t.Brier.toFixed(4)));
    }
  };
  head("全部", summary.all);
  head("在校时段", summary.school);
  for (const [k, v] of Object.entries(summary.byType)) head("period_type=" + k, v);
  lines.push("== 可靠性表（全部，0.1 mm 口径） ==");
  for (const b of summary.all.reliability) {
    lines.push("  " + b.bin + "：样本 " + b.n +
      (b.meanProb === null ? "" : "  预报均值 " + b.meanProb.toFixed(1) + "%  实况频率 " + fmtPct(b.obsFreq)));
  }
  const st = H.stats();
  lines.push("== 历史文件 ==");
  lines.push("  总记录 " + st.total + " / 已回填观测 " + st.observed + " / 在校时段 " + st.inSchool);
  return lines.join("\n");
}

function main() {
  const args = process.argv.slice(2);
  const jsonMode = args.includes("--json");
  const pathArg = args.find(a => a && !a.startsWith("--"));
  const fp = pathArg || H.HISTORY_PATH;
  const records = H.load(fp);
  const summary = summarize(records);
  if (jsonMode) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(renderText(summary, records));
  }
  process.exit(0);
}

if (require.main === module) main();

module.exports = { compute, summarize, rainPred, scored, filterBy, OBS_RAIN_THRESHOLDS, MM_RAIN };
