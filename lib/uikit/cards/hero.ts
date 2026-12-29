/**
 * 卡片 · 大温度 Hero：定位、城市、超大号当前温度、最高/最低、体感。
 * 整个面板最醒目的一块，3 米外只看这里也能知道现在多少度。
 */
import C = require("../../core");
import type { Day } from "../../types";
import { esc } from "../util";

/** 当前小时的温度与体感（Hero 与指标卡共用同一份，避免两处算出不同值） */
export function heroNow(day0: Day | null, nh: number): { tempNow: number | null; feelsNow: number | null } {
  const slotNow = day0 && day0.valid ? (day0.slots[Math.max(0, Math.min(23, Math.floor(nh)))] || null) : null;
  return {
    tempNow: slotNow && slotNow.temp !== null ? slotNow.temp : null,
    feelsNow: slotNow && slotNow.feels !== null ? slotNow.feels : null,
  };
}

export function heroMarkup(day0: Day | null, nh: number): string {
  const { tempNow, feelsNow } = heroNow(day0, nh);
  const tempTxt = tempNow !== null ? C.pyRound(tempNow).toFixed(0) : "—";
  const tempHtml = tempTxt + (tempNow !== null ? "°" : "");
  const hiTxt = day0 && day0.tmax !== null ? C.pyRound(day0.tmax).toFixed(0) + "°" : "—";
  const loTxt = day0 && day0.tmin !== null ? C.pyRound(day0.tmin).toFixed(0) + "°" : "—";
  const feelsTxt = feelsNow !== null ? C.pyRound(feelsNow).toFixed(0) + "°" : "—";
  return `<header class="crp-hero" aria-label="当前天气">
      <div class="crp-home"><i class="bi bi-geo-alt-fill" aria-hidden="true"></i>海口四中</div>
      <h1 class="crp-city">美兰区</h1>
      <div class="crp-temp">${tempHtml}</div>
      <div class="crp-hilo"><span><small>最高</small>${esc(hiTxt)}</span><span><small>最低</small>${esc(loTxt)}</span></div>
      <div class="crp-feels">体感温度：${esc(feelsTxt)}</div>
    </header>`;
}
