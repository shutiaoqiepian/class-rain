/**
 * 卡片 · 空气质量：US AQI 大数字 + 六色渐变条 + 指针。
 * 界面写明是 US AQI（不是中国 AQI）；没有数据时整张卡不出现。
 */
import type { AirQuality } from "../../types";
import { esc } from "../util";

export function aqiCardMarkup(aq: AirQuality | null): string {
  return aq && aq.aqi !== null
    ? `<button class="crp-card crp-tap crp-aqi-card" id="crp-aqi-open" type="button" aria-label="查看空气质量详情">
      <div class="crp-aqi-title">${esc(aq.aqi)} - ${esc(aq.level)}</div>
      <div class="crp-aqibar"><i class="crp-marker" style="left:${Math.max(0, Math.min(100, aq.aqi / 500 * 100)).toFixed(1)}%"></i></div>
      <div class="crp-aqi-copy">当前 US AQI 为 ${esc(aq.aqi)}。</div>
    </button>`
    : "";
}
