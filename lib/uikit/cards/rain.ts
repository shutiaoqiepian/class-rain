/**
 * 卡片 · 降水结论：一句话结论 + 副标题（概率 / 气温）。
 * 概率数据不完整时把「下雨概率最高 X%」降级成「下雨概率暂无」，不用 0% 冒充。
 */
import type { Banner, Day } from "../../types";
import { esc, hasCompleteRainProbability } from "../util";

export function rainCardMarkup(b: Banner, day0: Day | null): string {
  let rainSub = String(b.sub || "");
  if (day0 && day0.valid && !hasCompleteRainProbability(day0)) {
    rainSub = rainSub.replace(/下雨概率最高\s*\d+%/g, "下雨概率暂无");
  }
  return `<button class="crp-card crp-tap crp-rain-card" id="crp-rain-open" type="button" aria-label="查看近期降水详情">
      <div class="crp-label"><i class="bi bi-droplet-fill" aria-hidden="true"></i>降水</div>
      <div class="crp-rain-title">${esc(b.title || "降水预报")}</div>
      ${rainSub ? `<div class="crp-rain-sub">${esc(rainSub)}</div>` : ""}
    </button>`;
}
