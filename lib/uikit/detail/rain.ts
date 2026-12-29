/** 二级页 · 降水：今天 / 7 天累计 / 最大单日三个数 + 逐日降水量柱状图。 */
import type { PanelData } from "../../types";
import { esc, fmt1 } from "../util";

export function rainDetailMarkup(data: PanelData): string {
  const list = (data.outlook || []).slice(0, 7);
  if (!list.length) {
    return `<section class="crp-detail" id="crp-detail-rain" aria-label="近期降水详情">
      <div class="crp-dnav"><button class="crp-back" id="crp-back-rain" type="button"><i class="bi bi-chevron-left" aria-hidden="true"></i>天气</button></div>
      <h1>降水</h1><p class="crp-detail-desc">未来 7 天降水预报暂不可用。</p>
      <div class="crp-card"><div class="crp-empty">暂无降水数据</div></div>
    </section>`;
  }
  const totalVals = list.map(function (d) { return d.total_mm; }).filter(function (v): v is number { return v !== null; });
  const sum = totalVals.length ? totalVals.reduce(function (a, b) { return a + b; }, 0) : null;
  const max = totalVals.length ? Math.max.apply(null, totalVals) : null;
  const todayVal = list[0].total_mm;
  const todayTxt = todayVal !== null ? fmt1(todayVal) + ' <small>毫米</small>' : "—";
  const sumTxt = sum !== null ? fmt1(sum) + ' <small>毫米</small>' : "—";
  const maxTxt = max !== null ? fmt1(max) + ' <small>毫米</small>' : "—";
  const desc = sum !== null
    ? `未来 7 天预计累计降水 ${fmt1(sum)} 毫米，最大单日 ${fmt1(max === null ? 0 : max)} 毫米。`
    : "未来 7 天降水预报暂不可用。";
  const bars = list.map(function (d, i) {
    const v = d.total_mm;
    const pct = v !== null && max !== null && max > 0 ? Math.max(2, Math.round(v / max * 100)) : 2;
    const em = v !== null ? fmt1(v) : "—";
    return `<div class="b" style="--h:${pct}%;--bd:${i * 70}ms"><em>${esc(em)}</em><i></i><span>${esc(d.label)}</span></div>`;
  }).join("");
  return `<section class="crp-detail" id="crp-detail-rain" aria-label="近期降水详情">
    <div class="crp-dnav"><button class="crp-back" id="crp-back-rain" type="button"><i class="bi bi-chevron-left" aria-hidden="true"></i>天气</button></div>
    <h1>降水</h1>
    <p class="crp-detail-desc">${esc(desc)}</p>
    <div class="crp-card">
      <div class="crp-label"><i class="bi bi-droplet-fill" aria-hidden="true"></i>未来 7 天预计降水量（毫米）</div>
      <div class="crp-grid3">
        <div><div class="k">今天</div><div class="v">${todayTxt}</div></div>
        <div><div class="k">未来 7 天累计</div><div class="v">${sumTxt}</div></div>
        <div><div class="k">最大单日</div><div class="v">${maxTxt}</div></div>
      </div>
    </div>
    <div class="crp-card">
      <div class="crp-label"><i class="bi bi-bar-chart-line" aria-hidden="true"></i>逐日预计降水量（毫米）</div>
      <div class="crp-bars">${bars}</div>
      <div class="crp-detail-note">未来 7 天逐日累计降水量预报，单位毫米。</div>
    </div>
  </section>`;
}
