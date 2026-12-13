"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WX_ICON = void 0;
exports.weatherIconOf = weatherIconOf;
exports.wxIconHtml = wxIconHtml;
/** 天气大类 → 默认图标与颜色 */
exports.WX_ICON = {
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
function weatherIconOf(wx) {
    const fam = wx && wx.family;
    const code = wx && wx.code;
    if (code === 66 || code === 67)
        return { name: "cloud-hail", color: "#4a95e6" };
    if (code === 51 || code === 53 || code === 55 || code === 56 || code === 57) {
        return { name: "cloud-drizzle", color: "#4a95e6" };
    }
    if (code === 63 || code === 65)
        return { name: "cloud-rain-heavy", color: "#2465d6" };
    if (code === 71 || code === 73 || code === 75 || code === 77 || code === 85 || code === 86) {
        return { name: "cloud-snow", color: "#5aa7d6" };
    }
    return exports.WX_ICON[fam || ""] || exports.WX_ICON["多云"];
}
/**
 * 图标 HTML。字号用 em 交给调用方（面板内字号会整页缩放）。
 * 颜色走内联 style——公告页的 `.bi::before` 只管字体，颜色不被它管。
 */
function wxIconHtml(wx) {
    const ic = weatherIconOf(wx);
    return `<i class="bi bi-${ic.name} cr-wx" aria-hidden="true" style="color:${ic.color}"></i>`;
}
