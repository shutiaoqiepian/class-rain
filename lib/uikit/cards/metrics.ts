/**
 * 卡片 · 指标组：风力（可点进二级页）、体感温度、紫外线指数。
 * 紫外线缺测时整张卡不出现，不显示成 0。
 */
import C = require("../../core");
import { beaufortNumber, uvWord } from "../util";

export function metricsCardMarkup(gust: number | null, uv: number | null, temp: number | null, feels: number | null): string {
  const gustVal = gust !== null ? C.pyRound(gust).toFixed(0) : "—";
  const bf = gust !== null ? beaufortNumber(gust) : null;
  const windCard = `<button class="crp-card crp-tap crp-metric" id="crp-wind-open" type="button" aria-label="查看风力详情">
    <div class="crp-label"><i class="bi bi-wind" aria-hidden="true"></i>风力</div>
    <div class="crp-metric-value">${bf !== null ? bf + ' <span class="unit">级</span>' : "—"}</div>
    <div class="crp-metric-note">${gust !== null ? "今日最大阵风 " + gustVal + " km/h<br>蒲福风级约 " + bf + " 级" : "今日最大阵风暂无数据"}</div>
  </button>`;
  const feelsVal = feels !== null ? C.pyRound(feels).toFixed(0) + "°" : "—";
  const tempVal = temp !== null ? C.pyRound(temp).toFixed(0) + "°" : "—";
  const feelNote = feels !== null && temp !== null ? (feels < temp ? "风使体感温度更低" : "体感与气温接近") : "当前体感暂无数据";
  const feelsCard = `<div class="crp-card crp-metric">
    <div class="crp-label"><i class="bi bi-thermometer-half" aria-hidden="true"></i>体感温度</div>
    <div class="crp-metric-value">${feelsVal}</div>
    <div class="crp-metric-note">实际气温 ${tempVal}<br>${feelNote}</div>
  </div>`;
  const uvCard = uv !== null
    ? `<div class="crp-card crp-metric">
      <div class="crp-label"><i class="bi bi-brightness-high" aria-hidden="true"></i>紫外线指数</div>
      <div class="crp-metric-value">${C.pyRound(uv).toFixed(0)} <span class="unit">${uvWord(uv)}</span></div>
      <div class="crp-metric-note">今日最高紫外线指数</div>
    </div>`
    : "";
  return windCard + feelsCard + uvCard;
}
