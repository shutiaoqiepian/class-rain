/**
 * 二级页 · 天气预警：按级别从高到低列出每条预警的完整正文；
 * 取不到正文的如实写「范围未核实」，不编内容。
 */
import AL = require("../../alarm");
import type { PanelData } from "../../types";
import { esc } from "../util";

export function alertDetailMarkup(data: PanelData): string {
  const items = data.alarm || [];
  if (!items.length) return "";
  const rank = function (lv?: string): number {
    const map: Record<string, number> = { "红色": 4, "橙色": 3, "黄色": 2, "蓝色": 1 };
    return map[lv || ""] || 0;
  };
  const sorted = items.slice().sort(function (a, b) { return rank(b.level) - rank(a.level); });
  const cards = sorted.map(function (a) {
    const tm = a.time ? AL.alarmTimeText(a.time) : "";
    const title = a.signal || a.title || (a.level ? a.level + "预警" : "气象预警");
    const body = a.body
      ? `<div class="crp-alert-fulltext">${esc(a.body)}</div>`
      : `<div class="crp-alert-empty">${a.scope === "unverified" ? "范围未核实（未取到预警正文）" : "暂无预警正文"}</div>`;
    return `<div class="crp-card crp-alert-item">
      <div class="crp-alert-title">${a.level ? `<span class="crp-alert-level">${esc(a.level)}</span>` : ""}${esc(title)}</div>
      <div class="crp-source">${esc(a.issuer || "")}${tm ? " · " + esc(tm) : ""}</div>
      ${body}
    </div>`;
  }).join("");
  return `<section class="crp-detail" id="crp-detail-alert" aria-label="气象预警详情">
    <div class="crp-dnav"><button class="crp-back" id="crp-back-alert" type="button"><i class="bi bi-chevron-left" aria-hidden="true"></i>天气</button></div>
    <h1>天气预警</h1>
    <p class="crp-detail-desc">共 ${items.length} 条气象预警正文。</p>
    ${cards}
  </section>`;
}
