/** 7 天列表：行、图标、概率、温度范围条（原 APPLE_UI_CSS 第 1668–1680 行，原样拆出未改一字） */
export const css = `#cr-panel .crp-weekdays{display:flex;flex-direction:column}
#cr-panel .crp-wd{display:grid;grid-template-columns:3.4em 3.3em 2.6em 1fr 2.6em;align-items:center;gap:.35em;min-height:2.8em;padding:.3em 0;border-bottom:1px solid rgba(255,255,255,.10)}
#cr-panel .crp-wd:last-child{border-bottom:0}
#cr-panel .crp-wd.today{background:rgba(255,255,255,.06);border-radius:.6em;padding-left:.4em;padding-right:.4em}
#cr-panel .crp-wd .d{font-size:.95em;font-weight:500;color:#fff;white-space:nowrap}
#cr-panel .crp-wd .ic{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;line-height:1.1}
#cr-panel .crp-wd .ic .bi{font-size:1.35em;display:block}
#cr-panel .crp-wd .ic .p{font-size:.62em;font-weight:600;color:#77d5f5;margin-top:.15em;white-space:nowrap}
#cr-panel .crp-wd .lo{font-size:1em;font-weight:500;color:rgba(224,232,255,.62);text-align:right;white-space:nowrap}
#cr-panel .crp-wd .hi{font-size:1em;font-weight:500;color:#fff;text-align:right;white-space:nowrap}
#cr-panel .crp-wd .range{position:relative;height:.28em;border-radius:99em;background:rgba(5,12,29,.35);margin:0 .25em}
#cr-panel .crp-wd .range i{position:absolute;top:0;height:100%;border-radius:99em;background:linear-gradient(90deg,#69cfa5,#e2d94e,#ff9f2e)}
#cr-panel .crp-wd .range i.today::after{content:"";position:absolute;right:-.15em;top:50%;width:.42em;height:.42em;border-radius:50%;background:#fff;transform:translateY(-50%)}`;
