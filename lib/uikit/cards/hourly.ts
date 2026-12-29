/**
 * 卡片 · 天气状况（逐小时 8 格）。三套数据（气温 / 概率 / 雨量）一次生成，
 * 由 CSS 按当前选中的模式显示其中一套；跨零点时自动取第二天的小时。
 */
import C = require("../../core");
import type { Day, Slot } from "../../types";
import { esc, fmt1, wxIconTag } from "../util";

function hourSetsMarkup(day0: Day | null, day1: Day | null, nh: number): string {
  const modes = ["temp", "prob", "prcp"];
  const sets: string[] = [];
  for (const mode of modes) {
    let cells = "";
    for (let i = 0; i < 8; i++) {
      const total = nh + i;
      const hour = ((total % 24) + 24) % 24;
      const target = total >= 24 ? day1 : day0;
      const s: Slot | null = target && target.slots ? (target.slots[hour] || null) : null;
      const night = hour < 6 || hour >= 18;
      const ico = s ? wxIconTag(s.code === undefined ? null : s.code, night) : `<span class="crp-wx-na" aria-hidden="true">—</span>`;
      let val = "—";
      if (mode === "temp" && s && s.temp !== null) val = C.pyRound(s.temp).toFixed(0) + "°";
      else if (mode === "prob" && s) val = s.prob_raw === null ? "—" : Math.round(s.prob) + "%";
      else if (mode === "prcp" && s) val = s.prcp === null ? "—" : fmt1(s.prcp).replace(/\.0$/, "");
      cells += `<div class="crp-hour"><span class="crp-hour-time">${i === 0 ? "现在" : hour + "时"}</span><span class="crp-hour-ico">${ico}</span><span class="crp-hour-val">${esc(val)}</span></div>`;
    }
    sets.push(`<div class="crp-hour-set" data-set="${mode}">${cells}</div>`);
  }
  return sets.join("");
}
/** 卡片 · 天气状况（逐小时）：右上角三个按钮切换 气温 / 降水概率 / 降水量。
 *  切换纯靠 CSS（radio + :has），不占任何事件订阅；整卡可点进二级页。 */
export function hourlyCardMarkup(day0: Day | null, day1: Day | null, nh: number): string {
  return `<section class="crp-card crp-hourly" aria-label="天气状况">
      <button class="crp-hour-open" id="crp-hourly-open" type="button" aria-label="查看天气状况与未来 7 天预报"></button>
      <div class="crp-hour-head">
        <div>
          <div class="crp-hour-title">天气状况</div>
          <div class="crp-hour-sub"><span data-sub="temp">气温 (°C)</span><span data-sub="prob">降水概率 (%)</span><span data-sub="prcp">降水量 (毫米)</span></div>
        </div>
        <div class="crp-seg" aria-label="逐小时数据类型">
          <input class="crp-mode" type="radio" name="crp-hm" id="crp-hm-temp" checked>
          <label for="crp-hm-temp" title="气温"><i class="bi bi-cloud-sun" aria-hidden="true"></i></label>
          <input class="crp-mode" type="radio" name="crp-hm" id="crp-hm-prob">
          <label for="crp-hm-prob" title="降水概率"><i class="bi bi-droplet" aria-hidden="true"></i></label>
          <input class="crp-mode" type="radio" name="crp-hm" id="crp-hm-prcp">
          <label for="crp-hm-prcp" title="降水量"><i class="bi bi-droplet-fill" aria-hidden="true"></i></label>
        </div>
      </div>
      <div class="crp-hours">${hourSetsMarkup(day0, day1, nh)}</div>
    </section>`;
}

