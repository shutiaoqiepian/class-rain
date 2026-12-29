/** 二级页 · 天气状况：7 日预报（复用主页那张列表）。 */
import type { PanelData } from "../../types";
import { esc } from "../util";
import { weekMarkup } from "../cards/week";

export function weatherDetailMarkup(data: PanelData): string {
  return `<section class="crp-detail" id="crp-detail-weather" aria-label="天气状况与7日预报详情">
    <div class="crp-dnav"><button class="crp-back" id="crp-back-weather" type="button"><i class="bi bi-chevron-left" aria-hidden="true"></i>天气</button></div>
    <h1>天气状况</h1>
    <p class="crp-detail-desc">未来 7 天气温与降水概率。</p>
    <div class="crp-card crp-week">
      <div class="crp-label"><i class="bi bi-clock" aria-hidden="true"></i>7 日预报</div>
      ${weekMarkup(data)}
    </div>
  </section>`;
}
