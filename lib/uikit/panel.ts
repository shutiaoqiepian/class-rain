"use strict";
/**
 * uikit/panel.ts —— 苹果天气风格面板的装配
 *
 * 只做三件事：拼顶栏、拼底部 Dock、按固定顺序把各卡片与二级页摆进容器。
 * 每张卡片自己一个文件（cards/），每个二级页自己一个文件（detail/）。
 *
 * 输出的 HTML 与 2.5.1 的 applePanelMarkup 逐字一致（tools/uikit-verify.js 会校验），
 * 交互 id 也保持不变，main.ts 的点击绑定不用改。
 */
import type { Banner, Health, PanelData, PluginConfig } from "../types";
import { beijingText, esc } from "./util";
import { heroMarkup, heroNow } from "./cards/hero";
import { rainCardMarkup } from "./cards/rain";
import { alarmCardMarkup } from "./cards/alarm";
import { aqiCardMarkup } from "./cards/aqi";
import { hourlyCardMarkup } from "./cards/hourly";
import { metricsCardMarkup } from "./cards/metrics";
import { alertDetailMarkup } from "./detail/alert";
import { windDetailMarkup } from "./detail/wind";
import { rainDetailMarkup } from "./detail/rain";
import { weatherDetailMarkup } from "./detail/weather";
import { aqiDetailMarkup } from "./detail/aqi";

/** 顶栏：标题 + 数据状态 + 刷新按钮（标题栏固定在面板最上方） */
function headMarkup(health: Health): string {
  return `<div class="crp-head">
      <div class="crp-titlebox"><div class="crp-title">班级降水预报</div></div>
      <div class="crp-hspace"></div>
      <div class="crp-state" title="${esc(health.label || "")}"><i style="background:${esc(health.color || "#7c8fa3")}"></i><span>${esc(health.short || "实时")}</span></div>
      <button class="crp-x" id="crp-reload" type="button" title="重新加载" aria-label="重新加载"><i class="bi bi-arrow-repeat" aria-hidden="true"></i></button>
    </div>`;
}

/** 底部 Dock：免责声明 + 时间戳 + 署名，以及倒计时 / 关于 / 关闭 */
function footMarkup(): string {
  const stamp = beijingText().replace(/^(\d+)月(\d+)日\s*/, function (_m, a, b) { return a + "-" + b + " "; });
  return `<div class="crp-foot">
      <div class="crp-credit"><b>降水预报非气象局官方预警，以学校通知为准</b><span class="sep">·</span><span class="crp-stamp">${esc(stamp)}</span><span class="sep">·</span><span class="author">2027届10班 薯条切片</span></div>
      <div class="crp-actions">
        <span class="crp-auto" id="crp-auto">10:00 后自动关闭</span>
        <button class="crp-infobtn" id="crp-info" type="button">关于此插件</button>
        <button class="crp-close" id="crp-close" type="button" aria-label="关闭">✕</button>
      </div>
    </div>`;
}

/**
 * 面板主体。cfg 目前只用于接口对齐（苹果风格面板不读配置），
 * 保留形参是为了让 main.ts 换用本库时不用改调用。
 */
export function panelMarkup(data: PanelData, cfg: PluginConfig, nowH?: number): string {
  const nh = typeof nowH === "number" ? nowH : new Date(Date.now() + 8 * 3600 * 1000).getUTCHours();
  const day0 = data.days && data.days[0] ? data.days[0] : null;
  const day1 = data.days && data.days[1] ? data.days[1] : null;
  const b = data.banner || ({} as Banner);
  const health = data.health || ({} as Health);

  const { tempNow, feelsNow } = heroNow(day0, nh);
  const firstOutlook = data.outlook && data.outlook[0] ? data.outlook[0] : null;
  const gust = firstOutlook ? firstOutlook.gust_max : null;
  const uv = firstOutlook ? firstOutlook.uv_max : null;
  const metrics = `<div class="crp-metrics">${metricsCardMarkup(gust, uv, tempNow, feelsNow)}</div>`;

  return `<div class="crp-app">
    ${headMarkup(health)}
    <div class="crp-body">
      ${heroMarkup(day0, nh)}
      ${rainCardMarkup(b, day0)}
      ${alarmCardMarkup(data)}
      ${aqiCardMarkup(data.airQuality || null)}
      ${hourlyCardMarkup(day0, day1, nh)}
      ${metrics}
    </div>
    ${footMarkup()}
    ${windDetailMarkup(data)}
    ${rainDetailMarkup(data)}
    ${weatherDetailMarkup(data)}
    ${aqiDetailMarkup(data)}
    ${alertDetailMarkup(data)}
  </div>`;
}

/** 没有数据时点开面板：只有原因 + 一个重试按钮 */
export function errorPanelMarkup(reason?: string): string {
  return `<div class="crp-app">
    <div class="crp-head">
      <div class="crp-titlebox"><div class="crp-title">班级降水预报</div></div>
      <div class="crp-hspace"></div>
      <div class="crp-state"><i style="background:#a85000"></i><span>失败</span></div>
      <button class="crp-x" id="crp-reload" type="button" title="重新加载">⟳</button>
    </div>
    <div class="crp-body">
      <div class="crp-errbox">
        <div class="et">暂时取不到数据</div>
        <div class="ed">${esc(reason || "没有取到数据，也没有可用缓存")}</div>
        <button class="crp-retry" id="crp-retry" type="button">重新加载</button><button class="crp-close" id="crp-close" type="button">关闭</button>
      </div>
    </div>
  </div>`;
}
