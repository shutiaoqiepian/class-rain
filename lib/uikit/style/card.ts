/** 玻璃卡片通用规则：底、边框、模糊、按压、标签（原 APPLE_UI_CSS 第 1590–1599 行，原样拆出未改一字） */
export const css = `#cr-panel .crp-card{position:relative;flex:0 0 auto;display:block;width:100%;padding:1em 1.15em;border-radius:1.15em;
  background:linear-gradient(145deg,rgba(255,255,255,.06),rgba(255,255,255,.015) 48%,rgba(255,255,255,.035)),rgba(46,51,77,.10);
  border:1px solid rgba(255,255,255,.10);color:#f5f7ff;font-family:inherit;text-align:left;
  -webkit-backdrop-filter:blur(32px) saturate(165%);backdrop-filter:blur(32px) saturate(165%);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.14),inset 1px 0 0 rgba(255,255,255,.045),inset -1px 0 0 rgba(255,255,255,.035),inset 0 -1px 0 rgba(255,255,255,.035),0 8px 26px rgba(3,6,24,.10)}
#cr-panel button.crp-card{display:block;width:100%;font:inherit;color:inherit;text-align:left}
#cr-panel .crp-card.crp-tap{cursor:pointer}
#cr-panel .crp-card.crp-tap:active{transform:scale(.985);background-color:rgba(255,255,255,.08)}
#cr-panel .crp-label{display:flex;align-items:center;gap:.35em;font-size:.8em;font-weight:500;line-height:1.3;color:rgba(224,232,255,.64);margin-bottom:.25em}
#cr-panel .crp-label .bi{font-size:1em}`;
