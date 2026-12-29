"use strict";
/**
 * uikit/index.ts —— 苹果天气风格面板 UI 库的入口
 *
 * 用法（main.ts 只需改一行 require）：
 *   import U = require("./lib/uikit");
 *   await panelEl.setInnerHTML(U.panelMarkup(data, cfg, nowHour()));
 *
 * 拆出来的目的：原来 2129 行的 lib/ui.ts 里叠着两套界面（旧的已停用），
 * 这里只保留真正在跑的那一套，并按「一张卡片一个文件」分开。
 *
 * 与 lib/ui.ts 的关系：ui.ts 仍然负责浮动按钮与「关于此插件」，
 * 本库只负责点开后的面板；两者互不影响，可以随时切回。
 */
import { appleCss } from "./style";
import { panelMarkup, errorPanelMarkup } from "./panel";

/** 面板样式：16 段按固定顺序拼接（与原 APPLE_UI_CSS 逐字一致）+ 关于弹层的字号 */
function panelCss(): string {
  return appleCss() + "\n#cr-info{font-size:16px}";
}

export = {
  panelCss,
  panelMarkup,
  errorPanelMarkup,
};
