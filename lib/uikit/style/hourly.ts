/** 逐小时卡：整卡热区、三模式切换、小时格（原 APPLE_UI_CSS 第 1620–1651 行，原样拆出未改一字） */
export const css = `#cr-panel .crp-hourly{position:relative}
#cr-panel .crp-hour-open{position:absolute;inset:0;z-index:1;border-radius:inherit;cursor:pointer;background:transparent}
#cr-panel .crp-hour-head{display:flex;align-items:flex-start;justify-content:space-between;gap:.6em;position:relative;z-index:2;pointer-events:none}
#cr-panel .crp-hour-title{font-size:1.15em;font-weight:600;line-height:1.3;color:#fff}
#cr-panel .crp-hour-sub{font-size:.78em;font-weight:500;line-height:1.4;color:rgba(224,232,255,.62);margin-top:.12em}
#cr-panel .crp-hour-sub span{display:none}
#cr-panel .crp-hour-sub span[data-sub="temp"]{display:inline}
#cr-panel .crp-app:has(#crp-hm-prob:checked) .crp-hour-sub span[data-sub="temp"],
#cr-panel .crp-app:has(#crp-hm-prcp:checked) .crp-hour-sub span[data-sub="temp"]{display:none}
#cr-panel .crp-app:has(#crp-hm-prob:checked) .crp-hour-sub span[data-sub="prob"]{display:inline}
#cr-panel .crp-app:has(#crp-hm-prcp:checked) .crp-hour-sub span[data-sub="prcp"]{display:inline}
#cr-panel .crp-seg{display:flex;align-items:center;gap:.15em;padding:.15em;border-radius:99em;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.08);flex:none;position:relative;z-index:2;pointer-events:auto}
#cr-panel .crp-mode{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
#cr-panel .crp-seg label{width:2em;height:1.75em;border-radius:99em;display:flex;align-items:center;justify-content:center;cursor:pointer;color:#fff}
#cr-panel .crp-seg label .bi{font-size:1em}
#cr-panel .crp-mode:checked + label{background:rgba(255,255,255,.18);box-shadow:inset 0 1px 0 rgba(255,255,255,.18)}
#cr-panel .crp-seg label[for="crp-hm-temp"] .bi{color:#e6efff}
#cr-panel .crp-seg label[for="crp-hm-prob"] .bi{color:#6bc5ff}
#cr-panel .crp-seg label[for="crp-hm-prcp"] .bi{color:#8fd3ff}
#cr-panel .crp-hours{margin-top:.4em;position:relative;z-index:0;pointer-events:none}
#cr-panel .crp-hour-set{display:flex;gap:.15em;width:100%}
#cr-panel .crp-hour-set[data-set="prob"],#cr-panel .crp-hour-set[data-set="prcp"]{display:none}
#cr-panel .crp-app:has(#crp-hm-prob:checked) .crp-hour-set[data-set="temp"]{display:none}
#cr-panel .crp-app:has(#crp-hm-prob:checked) .crp-hour-set[data-set="prob"]{display:flex}
#cr-panel .crp-app:has(#crp-hm-prcp:checked) .crp-hour-set[data-set="temp"]{display:none}
#cr-panel .crp-app:has(#crp-hm-prcp:checked) .crp-hour-set[data-set="prcp"]{display:flex}
#cr-panel .crp-hour{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:.28em}
#cr-panel .crp-hour-time{font-size:.76em;font-weight:500;line-height:1.3;color:rgba(232,238,255,.9);white-space:nowrap}
#cr-panel .crp-hour-ico{height:1.65em;display:flex;align-items:center;justify-content:center;font-size:1.32em;line-height:1;color:#dbe7ff}
#cr-panel .crp-hour-ico .bi{display:block}
#cr-panel .crp-hour-val{font-size:.98em;font-weight:500;line-height:1.3;color:#fff;white-space:nowrap;font-variant-numeric:tabular-nums}
#cr-panel .crp-wx-na{display:inline-block;font-style:normal;color:rgba(224,232,255,.55)}`;
