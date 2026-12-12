"use strict";
/**
 * obs.js —— 观测真值取数（R0 第二环）
 *
 * 用 Open-Meteo Archive API（历史小时 precipitation，基于再分析/观测融合）
 * 回填真实降水量。只做「取回过去 72~24 小时」这件事，绝不写预报值。
 *
 * 真实环境要点：
 *   - archive-api 主机在本机走系统 DNS 直连会超时，必须像 net.js 一样
 *     「公共 DNS 解析出 IP 后直连、证书仍按域名校验」（已实测 200）。
 *   - 只取到「昨天」为止（更近的再分析可能还没出全），漏的小时下次再补。
 *   - 失败静默：观测回填绝不能影响降水主流程。
 */
const N = require("./net.js");

const ARCHIVE_HOST = "archive-api.open-meteo.com";
const ARCHIVE_PATH = "/v1/archive";

function dateKey(d) {
  return d.toISOString().slice(0, 10);
}

/** 回填窗口：过去 3 天 到 昨天（含） */
function backfillWindowDays(now) {
  const base = (now instanceof Date && !isNaN(now)) ? now : new Date();
  return {
    start: dateKey(new Date(base.getTime() - 3 * 86400000)),
    end: dateKey(new Date(base.getTime() - 1 * 86400000)),
  };
}

/**
 * 纯函数：把 archive 原始响应解析成 [{ target_hour, mm, source }]。
 * 缺测 null / 9999 哨兵 / 非数字一律跳过（空数据 ≠ 无雨）。
 */
function mergeArchivePayload(raw) {
  if (!raw || typeof raw !== "object") return [];
  const h = raw.hourly;
  if (!h || !Array.isArray(h.time) || !Array.isArray(h.precipitation)) return [];
  const out = [];
  const n = Math.min(h.time.length, h.precipitation.length);
  for (let i = 0; i < n; i++) {
    const t = String(h.time[i] || "");
    if (t.length < 16) continue;
    const v = h.precipitation[i];
    if (typeof v !== "number" || !isFinite(v) || v < 0 || v === 9999) continue;
    out.push({ target_hour: t.slice(0, 16), mm: v, source: "archive" });
  }
  return out;
}

function buildArchiveUrl(cfg, start, end) {
  return ARCHIVE_PATH + "?latitude=" + encodeURIComponent(cfg.latitude) +
    "&longitude=" + encodeURIComponent(cfg.longitude) +
    "&start_date=" + encodeURIComponent(start) +
    "&end_date=" + encodeURIComponent(end) +
    "&hourly=precipitation&timezone=" + encodeURIComponent(cfg.timezone || "Asia/Shanghai");
}

/**
 * 取回过去 72~24 小时观测。返回 [{ target_hour, mm, source }]。
 * 失败抛错，由调用方静默处理。
 */
async function backfillArchive(cfg, opts) {
  const win = backfillWindowDays((opts && opts.now) || new Date());
  const timeoutMs = Math.max(4000, Math.min(15000, Number(cfg && cfg.fetch_timeout_seconds || 6) * 1000));
  const pq = buildArchiveUrl(cfg, win.start, win.end);
  const got = await N.raceGet(ARCHIVE_HOST, pq, timeoutMs);
  if (!got || !got.body) throw new Error("archive 接口无响应");
  let raw;
  try { raw = JSON.parse(got.body); } catch (e) { throw new Error("archive 解析失败"); }
  if (!raw || typeof raw !== "object" || !raw.hourly) throw new Error("archive 结构不合法");
  return mergeArchivePayload(raw);
}

module.exports = {
  ARCHIVE_HOST, ARCHIVE_PATH,
  backfillWindowDays, mergeArchivePayload, buildArchiveUrl, backfillArchive,
};
