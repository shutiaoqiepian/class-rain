"use strict";
/**
 * svgs.ts —— 天气图标
 *
 * 公告页自带 bootstrap-icons：它的 CSS 里有 `@font-face{font-family:bootstrap-icons}`
 * 和 `.bi::before,[class*=" bi-"]::before{font-family:bootstrap-icons!important}`，
 * 所以这里直接写 `<i class="bi bi-xxx">` 即可，图标由公告页的字体渲染。
 * 不再内联 path 数据——`HANDOFF.md` 要求删掉内联 SVG。
 *
 * 选图规则仍然住在这里：天气大类 / 天气码 → 图标名 + 颜色。
 */

export interface WxIcon {
  name: string;
  color: string;
}

/** 天气大类 → 默认图标与颜色 */
export const WX_ICON: Record<string, WxIcon> = {
  雷阵雨: { name: "cloud-lightning-rain", color: "#8a6a00" },
  阵雨: { name: "cloud-rain-heavy", color: "#2465d6" },
  雨: { name: "cloud-rain", color: "#2465d6" },
  雪: { name: "cloud-snow", color: "#3f8fc4" },
  雾: { name: "cloud-fog2", color: "#6b7f95" },
  阴: { name: "cloud", color: "#6b88a6" },
  多云: { name: "cloud-sun", color: "#4a95e6" },
  晴: { name: "sun", color: "#b9781a" },
};

/** 天气大类 + 天气码 → 图标名与颜色（更细的码优先，冻雨/毛毛雨等单独处理） */
export function weatherIconOf(wx: { family?: string; code?: number | null } | null | undefined): WxIcon {
  const fam = wx && wx.family;
  const code = wx && wx.code;
  if (code === 66 || code === 67) return { name: "cloud-hail", color: "#4a95e6" };
  if (code === 51 || code === 53 || code === 55 || code === 56 || code === 57) {
    return { name: "cloud-drizzle", color: "#4a95e6" };
  }
  if (code === 63 || code === 65) return { name: "cloud-rain-heavy", color: "#2465d6" };
  if (code === 71 || code === 73 || code === 75 || code === 77 || code === 85 || code === 86) {
    return { name: "cloud-snow", color: "#5aa7d6" };
  }
  return WX_ICON[fam || ""] || WX_ICON["多云"];
}

/**
 * 图标 HTML。字号用 em 交给调用方（面板内字号会整页缩放）。
 * 颜色走内联 style——公告页的 `.bi::before` 只管字体，颜色不被它管。
 */
export function wxIconHtml(wx: { family?: string; code?: number | null } | null | undefined): string {
  const ic = weatherIconOf(wx);
  return `<i class="bi bi-${ic.name} cr-wx" aria-hidden="true" style="color:${ic.color}"></i>`;
}
