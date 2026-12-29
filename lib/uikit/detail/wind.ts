/** 二级页 · 风力：今日最大阵风与蒲福风级。 */
import C = require("../../core");
import type { PanelData } from "../../types";
import { beaufortNumber, esc } from "../util";

export function windDetailMarkup(data: PanelData): string {
  const gust = data.outlook && data.outlook[0] ? data.outlook[0].gust_max : null;
  const gustVal = gust !== null ? C.pyRound(gust).toFixed(0) : "—";
  const bf = gust !== null ? beaufortNumber(gust) : null;
  const desc = gust !== null
    ? `今日最大阵风 ${gustVal} km/h，约 ${bf} 级。数据来自 Open-Meteo 逐日最大阵风。`
    : "今日最大阵风暂无数据。";
  return `<section class="crp-detail" id="crp-detail-wind" aria-label="风力详情">
    <div class="crp-dnav"><button class="crp-back" id="crp-back-wind" type="button"><i class="bi bi-chevron-left" aria-hidden="true"></i>天气</button></div>
    <h1>风力</h1>
    <p class="crp-detail-desc">${esc(desc)}</p>
    <div class="crp-card">
      <div class="crp-label"><i class="bi bi-wind" aria-hidden="true"></i>今日最大阵风</div>
      <div class="crp-big">${esc(gustVal)}<small>km/h</small></div>
      <div class="crp-metric-note">${bf !== null ? "蒲福风级约 " + bf + " 级" : "暂无风级数据"}</div>
    </div>
  </section>`;
}
