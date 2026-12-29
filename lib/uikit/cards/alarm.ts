/**
 * 卡片 · 气象预警：只置顶级别最高的一条，其余折成「另有 N 条」；
 * 整卡可点进二级页看正文。取数失败时单独显示一条提示。
 */
import AL = require("../../alarm");
import type { PanelData } from "../../types";
import { esc } from "../util";

export function alarmCardMarkup(data: PanelData): string {
  const items = data.alarm || [];
  let html = "";
  if (items.length) {
    const rank = function (lv?: string): number {
      const map: Record<string, number> = { "红色": 4, "橙色": 3, "黄色": 2, "蓝色": 1 };
      return map[lv || ""] || 0;
    };
    const top = items.slice().sort(function (a, b) { return rank(b.level) - rank(a.level); })[0];
    const tm = top.time ? AL.alarmTimeText(top.time) : "";
    const sigLine = items.slice(0, 3).map(function (a) {
      return a.signal || a.title || (a.level ? a.level + "预警" : "气象预警");
    }).join("、");
    const more = items.length > 1 ? `<span class="crp-alarm-count">另有 ${items.length - 1} 条</span>` : "";
    html += `<button class="crp-card crp-tap crp-alert-card" id="crp-alert-open" type="button" aria-label="查看气象预警正文">
      <div class="crp-alert-title">${esc(top.signal || top.title || "气象预警")}${more}</div>
      <div class="crp-alert-line"><i class="bi bi-exclamation-triangle-fill" aria-hidden="true"></i><span>预警生效中：${esc(sigLine)}</span></div>
      <div class="crp-source">${esc(top.issuer || "国家预警信息发布中心")}${tm ? " · " + esc(tm) : ""}</div>
      <div class="crp-alert-more">查看预警正文 ›</div>
    </button>`;
  }
  if (data.alarmNote) {
    html += `<div class="crp-card crp-alarmnote"><i class="bi bi-exclamation-triangle-fill" aria-hidden="true"></i><span>${esc(data.alarmNote)}</span></div>`;
  }
  return html;
}
