/**
 * 卡片 · 未来 7 天列表：每天一行（标签 / 图标 / 概率 / 最低 / 温度范围条 / 最高）。
 * 温度范围条按「本周最低~最高」归一化，今天那行多一个白点标记。
 */
import C = require("../../core");
import type { PanelData } from "../../types";
import { esc, wxIconTag } from "../util";

export function weekMarkup(data: PanelData): string {
  const list = (data.outlook || []).slice(0, 7);
  if (!list.length) return `<div class="crp-empty">未来 7 天预报暂不可用</div>`;
  let lo = Infinity, hi = -Infinity;
  for (const d of list) {
    if (d.tmin !== null) lo = Math.min(lo, d.tmin);
    if (d.tmax !== null) hi = Math.max(hi, d.tmax);
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = 0; hi = 1; }
  const span = Math.max(1, hi - lo);
  const rows = list.map(function (d) {
    const lowNum = d.tmin, highNum = d.tmax;
    const has = lowNum !== null && highNum !== null;
    const low = lowNum !== null ? C.pyRound(lowNum).toFixed(0) + "°" : "—";
    const high = highNum !== null ? C.pyRound(highNum).toFixed(0) + "°" : "—";
    const left = has ? Math.max(0, Math.min(100, (lowNum - lo) / span * 100)) : 0;
    const width = has ? Math.min(100 - left, Math.max(4, (highNum - lowNum) / span * 100)) : 0;
    const chance = d.max_prob !== null && d.max_prob > 0 ? `<span class="p">${esc(d.max_prob)}%</span>` : "";
    return `<div class="crp-wd${d.label === "今日" ? " today" : ""}" title="${esc(d.label + " " + d.trend)}">
      <span class="d">${esc(d.label)}</span>
      <span class="ic">${wxIconTag(d.code, false)}${chance}</span>
      <span class="lo">${esc(low)}</span>
      <span class="range"><i class="${d.label === "今日" ? "today" : ""}" style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%"></i></span>
      <span class="hi">${esc(high)}</span>
    </div>`;
  }).join("");
  return `<div class="crp-weekdays">${rows}</div>`;
}
