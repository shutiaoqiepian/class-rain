/** 二级详情页通用：容器、返回键、标题、网格、柱状、污染物条（原 APPLE_UI_CSS 第 1691–1717 行，原样拆出未改一字） */
export const css = `#cr-panel .crp-detail{position:absolute;inset:0;z-index:40;display:none;overflow-y:auto;overflow-x:hidden;padding:1.2em 1.75em 2em;
  background:radial-gradient(ellipse 90% 35% at 14% 0%,rgba(96,110,176,.30),transparent 60%),linear-gradient(180deg,#0d1324 0%,#141c36 55%,#1d2a49 100%);scrollbar-width:none}
#cr-panel .crp-detail::-webkit-scrollbar{display:none}
#cr-panel .crp-detail.open{display:block;animation:crpSlide .28s cubic-bezier(.2,.8,.25,1) both}
@keyframes crpSlide{from{opacity:0;transform:translateX(1em)}to{opacity:1;transform:none}}
#cr-panel .crp-dnav{display:flex;align-items:center;margin-bottom:.5em}
#cr-panel .crp-back{display:inline-flex;align-items:center;gap:.2em;font-size:.92em;font-weight:500;color:#79b8ff;padding:.25em 0}
#cr-panel .crp-back .bi{font-size:1em}
#cr-panel .crp-detail h1{font-size:2.05em;font-weight:600;line-height:1.25;letter-spacing:-.02em;color:#fff;margin-bottom:.25em}
#cr-panel .crp-detail-desc{font-size:.92em;font-weight:400;line-height:1.6;color:rgba(232,238,255,.82);margin-bottom:1em}
#cr-panel .crp-detail .crp-card{margin-bottom:.8em}
#cr-panel .crp-grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.6em;margin-top:.4em}
#cr-panel .crp-grid3 .k{font-size:.74em;font-weight:500;color:rgba(224,232,255,.62);line-height:1.4}
#cr-panel .crp-grid3 .v{font-size:1.25em;font-weight:600;color:#fff;line-height:1.35;margin-top:.2em;white-space:nowrap}
#cr-panel .crp-grid3 .v small{font-size:.56em;font-weight:400;color:rgba(224,232,255,.68);margin-left:.2em}
#cr-panel .crp-bars{display:flex;align-items:flex-end;gap:.45em;height:9em;margin-top:.7em;padding-top:.4em}
#cr-panel .crp-bars .b{flex:1 1 0;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;min-width:0}
#cr-panel .crp-bars .b i{display:block;width:70%;max-width:3em;height:var(--h);border-radius:.28em .28em 0 0;background:linear-gradient(180deg,#91c2ff,#4775ca);min-height:.12em}
#cr-panel .crp-bars .b em{font-style:normal;font-size:.8em;font-weight:600;color:#fff;margin-bottom:.35em;white-space:nowrap}
#cr-panel .crp-bars .b span{font-size:.72em;color:rgba(224,232,255,.68);margin-top:.35em;white-space:nowrap}
#cr-panel .crp-detail-note{font-size:.72em;color:rgba(224,232,255,.6);line-height:1.5;margin-top:.4em}
#cr-panel .crp-big{font-size:2.1em;font-weight:300;line-height:1.25;color:#fff}
#cr-panel .crp-big small{font-size:.42em;font-weight:400;color:rgba(224,232,255,.68);margin-left:.3em}
#cr-panel .crp-poll{display:grid;grid-template-columns:1fr auto;gap:.35em .8em;padding:.55em 0;border-top:1px solid rgba(255,255,255,.1);font-size:.86em}
#cr-panel .crp-poll:first-of-type{border-top:0}
#cr-panel .crp-poll-bar{grid-column:1/-1;height:.25em;border-radius:99em;background:rgba(255,255,255,.12)}
#cr-panel .crp-poll-bar i{display:block;height:100%;width:var(--w);border-radius:99em;background:#7fb9ff}`;
