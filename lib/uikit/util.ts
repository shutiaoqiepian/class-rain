"use strict";
/**
 * uikit/util.ts —— 苹果天气风格面板用到的纯工具函数
 *
 * 全部从 2.5.1 的 lib/ui.ts 原样搬来，行为未改；这里不碰 DOM、不碰网络。
 * 拆出来的原因：面板的每张卡片都依赖这几个函数，而它们与「旧界面」无关。
 */
import type { Day } from "../types";

/** 任意值 → 可安全放进 innerHTML 的文本（& < > " ' 全部转义） */
export function esc(s: unknown): string {
  return String(s === null || s === undefined ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** 北京时间文本：12月03日 22:41（固定 UTC+8，与本机时区无关） */
export function beijingText(): string {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const p = function (n: number) { return String(n).padStart(2, "0"); };
  return (d.getUTCMonth() + 1) + "月" + p(d.getUTCDate()) + "日 " +
    p(d.getUTCHours()) + ":" + p(d.getUTCMinutes());
}

/** 保留 1 位小数的文本（0.6 → "0.6"，3 → "3.0"） */
export function fmt1(v: number): string {
  return (Math.round(v * 10) / 10).toFixed(1);
}

/** WMO 天气码 → bootstrap-icons 图标名；夜间用月相图标 */
export function wxNameOf(code: number | null, night: boolean): string {
  if (code === null) return "";
  if (code === 0 || code === 1) return night ? "moon-stars" : "sun";
  if (code === 2) return night ? "cloud-moon" : "cloud-sun";
  if (code === 3) return "cloud";
  if (code === 45 || code === 48) return "cloud-fog2";
  if (code >= 51 && code <= 57) return "cloud-drizzle";
  if (code >= 61 && code <= 67) return "cloud-rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "cloud-snow";
  if (code >= 80 && code <= 82) return "cloud-rain-heavy";
  if (code >= 95 && code <= 99) return "cloud-lightning-rain";
  return "cloud";
}

/** 天气码 → 图标标签；无码时给「—」占位，不留空 */
export function wxIconTag(code: number | null, night: boolean): string {
  const name = wxNameOf(code, night);
  return name
    ? `<i class="bi bi-${name}" aria-hidden="true"></i>`
    : `<span class="crp-wx-na" aria-hidden="true">—</span>`;
}

/** km/h → 蒲福风级（0–12） */
export function beaufortNumber(kmh: number): number {
  const v = Math.abs(kmh);
  const limits = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
  for (let i = 0; i < limits.length; i++) if (v < limits[i]) return i;
  return 12;
}

/** 紫外线指数 → 档位词 */
export function uvWord(uv: number): string {
  if (uv < 3) return "低";
  if (uv < 6) return "中等";
  if (uv < 8) return "高";
  if (uv < 11) return "很高";
  return "极高";
}

/**
 * 指定时段的原始概率是否完整；任一降雨小时缺测都不能把其他小时的 0 当成真实概率。
 */
export function hasRawProbability(day: Day | null, start?: number, end?: number): boolean {
  if (!day) return false;
  let count = 0;
  for (let i = Math.max(0, Math.floor(start || 0)); i < Math.min(24, Math.ceil(end === undefined ? 24 : end)); i++) {
    const s = day.slots[i];
    if (!s || s.prob_raw === null) return false;
    count++;
  }
  return count > 0;
}

/** 当天所有降雨时段的原始概率是否都拿到了（用于把「概率最高 X%」降级成「暂无」） */
export function hasCompleteRainProbability(day: Day | null): boolean {
  if (!day) return false;
  let found = false;
  for (const seg of day.segments) {
    found = true;
    if (!hasRawProbability(day, Math.floor(seg.start), Math.ceil(seg.end))) return false;
  }
  const drizzle = day.drizzle && day.drizzle.hours ? day.drizzle.hours : [];
  for (const hour of drizzle) {
    found = true;
    const s = day.slots[hour];
    if (!s || s.prob_raw === null) return false;
  }
  return found;
}
