/**
 * 二级页 · 空气质量：US AQI 大数字 + 渐变条 + PM2.5 / PM10 浓度条。
 * 界面明确写「US AQI（不是中国 AQI）」，避免被当成国标数值。
 */
import type { PanelData } from "../../types";
import { esc, fmt1 } from "../util";

export function aqiDetailMarkup(data: PanelData): string {
  const aq = data.airQuality || null;
  if (!aq || aq.aqi === null) return "";
  const pct = Math.max(0, Math.min(100, aq.aqi / 500 * 100));
  const pm25 = aq.pm25 !== null ? fmt1(aq.pm25) : "—";
  const pm10 = aq.pm10 !== null ? fmt1(aq.pm10) : "—";
  const w25 = aq.pm25 !== null ? Math.min(100, aq.pm25 / 250 * 100) : 0;
  const w10 = aq.pm10 !== null ? Math.min(100, aq.pm10 / 350 * 100) : 0;
  return `<section class="crp-detail" id="crp-detail-aqi" aria-label="空气质量详情">
    <div class="crp-dnav"><button class="crp-back" id="crp-back-aqi" type="button"><i class="bi bi-chevron-left" aria-hidden="true"></i>天气</button></div>
    <h1>空气质量</h1>
    <p class="crp-detail-desc">当前 US AQI 为 ${esc(aq.aqi)}，${esc(aq.level)}。${esc(aq.tip || "")}</p>
    <div class="crp-card">
      <div class="crp-aqi-title">${esc(aq.aqi)} - ${esc(aq.level)} · US AQI</div>
      <div class="crp-aqibar"><i class="crp-marker" style="left:${pct.toFixed(1)}%"></i></div>
      <div class="crp-aqi-copy">标准：US AQI（不是中国 AQI） · Open-Meteo Air Quality API</div>
    </div>
    <div class="crp-card">
      <div class="crp-label"><i class="bi bi-lungs" aria-hidden="true"></i>颗粒物浓度（实时）</div>
      <div class="crp-poll"><span>PM2.5</span><span>${esc(pm25)} µg/m³</span><div class="crp-poll-bar"><i style="--w:${w25.toFixed(1)}%"></i></div></div>
      <div class="crp-poll"><span>PM10</span><span>${esc(pm10)} µg/m³</span><div class="crp-poll-bar"><i style="--w:${w10.toFixed(1)}%"></i></div></div>
    </div>
  </section>`;
}
