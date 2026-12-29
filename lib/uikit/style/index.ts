/**
 * 苹果天气风格面板样式：按固定顺序拼接各段。
 * 顺序与原 APPLE_UI_CSS 完全一致（层叠结果不变）；改顺序前先跑 tools/uikit-verify.js。
 */
import { css as baseCss } from "./base";
import { css as heroCss } from "./hero";
import { css as cardCss } from "./card";
import { css as rainCss } from "./rain";
import { css as alarmCss } from "./alarm";
import { css as aqiCss } from "./aqi";
import { css as hourlyCss } from "./hourly";
import { css as iconsCss } from "./icons";
import { css as metricsCss } from "./metrics";
import { css as weekCss } from "./week";
import { css as emptyCss } from "./empty";
import { css as footCss } from "./foot";
import { css as detailCss } from "./detail";
import { css as errorCss } from "./error";
import { css as motionCss } from "./motion";
import { css as infoCss } from "./info";

export function appleCss(): string {
  /* 首尾各补一个换行：原 APPLE_UI_CSS 是模板字符串，内容本身就带着这两个换行。
     保留它们是为了让 tools/uikit-verify.js 能做逐字节比对，证明拆分没有改动任何样式。 */
  return "\n" + [baseCss, heroCss, cardCss, rainCss, alarmCss, aqiCss, hourlyCss, iconsCss, metricsCss, weekCss, emptyCss, footCss, detailCss, errorCss, motionCss, infoCss].join("\n") + "\n";
}
