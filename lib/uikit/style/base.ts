/** 面板外壳：遮罩、容器、重置、星空背景、顶栏、正文滚动区（原 APPLE_UI_CSS 第 1538–1580 行，原样拆出未改一字） */
export const css = `#cr-mask{position:fixed;inset:0;z-index:9400;background:rgba(5,9,22,.55);-webkit-backdrop-filter:blur(.4em);backdrop-filter:blur(.4em)}
#cr-panel{position:fixed;left:50%;top:50%;z-index:9500;transform:translate(-50%,-50%);
  --cr-w:min(86vw,calc(86vh * 9 / 14));--cr-h:calc(var(--cr-w) * 14 / 9);
  width:var(--cr-w);height:var(--cr-h);font-size:clamp(18px,calc(var(--cr-w) * .03164),23px);
  display:flex;flex-direction:column;overflow:hidden;border-radius:1.15em;background:#0a0f1e;color:#f5f7ff;
  font-family:'SF Pro Display','SF Pro Text','PingFang SC','Microsoft YaHei','Noto Sans SC',sans-serif;
  -webkit-font-smoothing:antialiased;text-align:left;
  box-shadow:0 1.5em 4.5em rgba(3,7,22,.55),inset 0 1px 0 rgba(255,255,255,.10)}
#cr-panel *{box-sizing:border-box;margin:0;padding:0}
#cr-panel button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;text-align:left}
#cr-panel .bi{display:inline-block;font-style:normal;line-height:1}
#cr-panel .bi::before{line-height:normal}
#cr-panel .crp-app{position:relative;width:100%;height:100%;overflow:hidden;
  background:
    radial-gradient(circle at 10% 14%,rgba(255,255,255,.72) 0 1px,transparent 1.6px),
    radial-gradient(circle at 26% 21%,rgba(255,255,255,.5) 0 1px,transparent 1.6px),
    radial-gradient(circle at 44% 12%,rgba(255,255,255,.6) 0 1px,transparent 1.8px),
    radial-gradient(circle at 62% 9%,rgba(255,255,255,.45) 0 1px,transparent 1.5px),
    radial-gradient(circle at 78% 18%,rgba(255,255,255,.55) 0 1.2px,transparent 1.9px),
    radial-gradient(circle at 90% 28%,rgba(255,255,255,.42) 0 1px,transparent 1.6px),
    radial-gradient(circle at 16% 36%,rgba(255,255,255,.4) 0 1px,transparent 1.6px),
    radial-gradient(circle at 70% 34%,rgba(255,255,255,.5) 0 1px,transparent 1.6px),
    radial-gradient(circle at 34% 55%,rgba(255,255,255,.28) 0 1px,transparent 1.6px),
    radial-gradient(circle at 86% 62%,rgba(255,255,255,.34) 0 1px,transparent 1.6px),
    radial-gradient(circle at 8% 76%,rgba(255,255,255,.38) 0 1px,transparent 1.6px),
    radial-gradient(circle at 58% 82%,rgba(255,255,255,.3) 0 1px,transparent 1.6px),
    radial-gradient(circle at 94% 88%,rgba(255,255,255,.36) 0 1px,transparent 1.6px),
    radial-gradient(ellipse 88% 42% at 18% 4%,rgba(100,114,184,.58),transparent 62%),
    radial-gradient(ellipse 72% 30% at 86% 15%,rgba(72,88,158,.55),transparent 64%),
    radial-gradient(ellipse 92% 42% at 26% 66%,rgba(56,72,130,.40),transparent 66%),
    radial-gradient(ellipse 80% 40% at 88% 86%,rgba(72,82,150,.36),transparent 66%),
    linear-gradient(180deg,#050914 0%,#0c1329 30%,#17213f 60%,#223154 100%)}
#cr-panel .crp-head{position:absolute;top:0;left:0;right:0;height:2.7em;z-index:20;display:flex;align-items:center;gap:.45em;padding:0 1.9em}
#cr-panel .crp-titlebox{min-width:0}
#cr-panel .crp-title{font-size:.62em;font-weight:500;line-height:1.35;letter-spacing:.06em;color:rgba(224,232,255,.56);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#cr-panel .crp-hspace{flex:1 1 auto}
#cr-panel .crp-state{display:flex;align-items:center;gap:.3em;font-size:.6em;line-height:1.3;color:rgba(224,232,255,.62);white-space:nowrap}
#cr-panel .crp-state i{width:.6em;height:.6em;border-radius:50%;display:block;flex:none}
#cr-panel .crp-x{width:2.4em;height:2.4em;min-width:2.4em;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:.8em;color:#fff;background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.17);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);box-shadow:inset 0 1px 0 rgba(255,255,255,.18)}
#cr-panel .crp-x .bi{font-size:1.05em;display:block}
#cr-panel .crp-body{position:absolute;left:0;right:0;top:2.5em;bottom:6.2em;overflow-y:auto;
  padding:.25em 1.75em 1.2em;display:flex;flex-direction:column;gap:.7em;scrollbar-width:none}
#cr-panel .crp-body::-webkit-scrollbar{display:none}`;
