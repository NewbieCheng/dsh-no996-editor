/** Styles for the two Studio status surfaces (starting / failed).
 *
 * The starting view is deliberately minimal: the product mark, one calm
 * traveling progress line and the live connection line set in a serif face
 * with a per-character wave. The failed view answers one question only:
 * quit DSH completely and reopen it. Everything else lives behind the inline
 * diagnostic disclosure. Colors are DSH theme aliases plus one fixed product
 * orange, so light and dark themes both read correctly.
 */
export const STUDIO_STATUS_CSS = `
.n996s-stage{--n996s-accent:#f18427;--n996s-text:var(--dsw-alias-label-primary);--n996s-muted:var(--dsw-alias-label-secondary);--n996s-ease:cubic-bezier(.25,.1,.25,1);position:relative;isolation:isolate;display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:clamp(16px,4vh,40px);box-sizing:border-box;overflow:auto;color:var(--n996s-text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
.n996s-stage::before,.n996s-stage::after{content:"";position:absolute;z-index:-1;border-radius:50%;pointer-events:none;opacity:.65}
.n996s-stage::before{width:min(420px,70vw);aspect-ratio:1;top:-14%;left:-8%;background:radial-gradient(circle at center,rgba(241,132,39,.17),transparent 68%);animation:n996s-drift 14s ease-in-out infinite alternate}
.n996s-stage::after{width:min(480px,76vw);aspect-ratio:1;right:-10%;bottom:-20%;background:radial-gradient(circle at center,rgba(10,132,255,.12),transparent 70%);animation:n996s-drift 17s ease-in-out -6s infinite alternate-reverse}
.n996s-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.n996s-loading{display:flex;flex-direction:column;align-items:center;width:min(100%,440px);padding:8px 0 20px;text-align:center;animation:n996s-rise .5s var(--n996s-ease) both}
.n996s-loader-wrap{position:relative;width:96px;height:96px;margin-bottom:30px;animation:n996s-float 3.2s ease-in-out infinite}
.n996s-loader-box{position:relative;display:grid;place-items:center;width:100%;height:100%;overflow:hidden;border-radius:28px;border:1px solid color-mix(in srgb,var(--n996s-accent) 24%,transparent);background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-bg-base) 92%,#fff) 0%,color-mix(in srgb,var(--n996s-accent) 12%,var(--dsw-alias-bg-base)) 100%);box-shadow:0 18px 36px -10px rgba(241,132,39,.3),inset 0 2px 4px color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent);animation:n996s-breathe 3.2s ease-in-out infinite}
.n996s-loader-box::after{content:"";position:absolute;inset:-60%;background:linear-gradient(to bottom right,rgba(255,255,255,0) 42%,rgba(255,255,255,.5) 50%,rgba(255,255,255,0) 58%);transform:rotate(45deg);animation:n996s-shimmer 3.2s linear infinite}
.n996s-loader-box>span{position:relative;z-index:2;display:inline-flex;filter:drop-shadow(0 2px 4px rgba(241,132,39,.22))}
.n996s-progress{position:relative;width:min(280px,72%);height:3px;margin:0 auto 16px;overflow:hidden;border-radius:99px;background:color-mix(in srgb,var(--n996s-text) 7%,transparent)}
.n996s-progress>span{position:absolute;top:0;height:100%;width:38%;border-radius:99px;background:linear-gradient(90deg,transparent,var(--n996s-accent) 45%,#ffc46b 70%,transparent);box-shadow:0 0 8px rgba(241,132,39,.45);animation:n996s-progress 2.6s cubic-bezier(.4,0,.2,1) infinite}
.n996s-loading-status{margin:0;color:var(--n996s-muted);font-family:"Songti SC","STSong","Noto Serif SC","Source Han Serif SC",SimSun,serif;font-size:13.5px;font-weight:600;letter-spacing:.16em}
.n996s-wave{display:inline-flex;flex-wrap:wrap;justify-content:center}
.n996s-wave-char{display:inline-block;animation:n996s-wave 2.6s ease-in-out infinite;will-change:opacity,transform}
.n996s-recover{margin-top:18px;padding:9px 18px;border-radius:11px;border:1px dashed color-mix(in srgb,var(--n996s-text) 22%,transparent);background:transparent;color:var(--n996s-text);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;transition:background .18s ease,border-color .18s ease,transform .18s ease}
.n996s-recover:hover{background:color-mix(in srgb,var(--n996s-accent) 8%,transparent);border-color:color-mix(in srgb,var(--n996s-accent) 55%,transparent);transform:translateY(-1px)}
.n996s-preset{max-width:420px;margin:14px 0 0;font-size:12px;line-height:1.6;color:var(--n996s-muted)}
.n996s-card{position:relative;width:min(100%,380px);margin:auto;padding:24px 22px 16px;overflow:hidden;box-sizing:border-box;border-radius:18px;border:1px solid color-mix(in srgb,var(--dsw-alias-border-l1) 72%,transparent);background:color-mix(in srgb,var(--dsw-alias-bg-base) 80%,transparent);backdrop-filter:blur(24px) saturate(170%);-webkit-backdrop-filter:blur(24px) saturate(170%);box-shadow:0 24px 48px -18px rgba(0,0,0,.28),inset 0 1px 0 rgba(255,255,255,.28);text-align:center;animation:n996s-pop .4s cubic-bezier(.16,1,.3,1) both}
.n996s-card::before{content:"";position:absolute;top:-60px;left:50%;width:200px;height:140px;transform:translateX(-50%);border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--n996s-accent) 13%,transparent),transparent);pointer-events:none}
.n996s-cute-icon{position:relative;display:grid;place-items:center;width:52px;height:52px;margin:0 auto 12px;border-radius:50%;color:var(--n996s-accent);background:linear-gradient(135deg,color-mix(in srgb,var(--n996s-accent) 16%,transparent),color-mix(in srgb,var(--n996s-accent) 5%,transparent));animation:n996s-float 3s ease-in-out infinite}
.n996s-cute-icon svg{width:28px;height:28px}
.n996s-title{position:relative;margin:0 0 6px;font-family:"Songti SC","STSong","Noto Serif SC","Source Han Serif SC",SimSun,serif;font-size:17px;line-height:1.4;font-weight:650;letter-spacing:.02em;color:var(--n996s-text)}
.n996s-restart{position:relative;margin:0 0 16px;font-size:12.5px;line-height:1.6;color:var(--n996s-muted)}
.n996s-restart strong{color:var(--n996s-text);font-weight:600}
.n996s-actions{display:flex;gap:8px;margin-top:14px}
.n996s-btn{appearance:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:1 1 0;min-width:0;min-height:36px;padding:8px 12px;border-radius:9px;border:1px solid transparent;font:inherit;font-size:12.5px;font-weight:550;line-height:1.2;transition:background-color .2s ease,border-color .2s ease,box-shadow .2s ease,transform .2s ease}
.n996s-btn svg{flex:none}
.n996s-btn:focus-visible,.n996s-text-btn:focus-visible,.n996s-recover:focus-visible{outline:2px solid color-mix(in srgb,var(--n996s-accent) 80%,transparent);outline-offset:2px}
.n996s-btn--glass{color:var(--n996s-text);background:color-mix(in srgb,var(--n996s-text) 5%,transparent);border-color:color-mix(in srgb,var(--n996s-text) 12%,transparent);box-shadow:inset 0 1px 0 color-mix(in srgb,#fff 12%,transparent);backdrop-filter:blur(10px)}
.n996s-btn--glass:hover{background:color-mix(in srgb,var(--n996s-text) 8%,transparent);border-color:color-mix(in srgb,var(--n996s-text) 18%,transparent)}
.n996s-btn--glass:active{transform:translateY(1px)}
.n996s-btn--accent{color:color-mix(in srgb,var(--n996s-accent) 72%,var(--n996s-text));background:color-mix(in srgb,var(--n996s-accent) 12%,transparent);border-color:color-mix(in srgb,var(--n996s-accent) 34%,transparent)}
.n996s-btn--accent:hover{background:color-mix(in srgb,var(--n996s-accent) 18%,transparent);border-color:color-mix(in srgb,var(--n996s-accent) 48%,transparent)}
.n996s-chev{display:inline-flex;margin-left:2px;transition:transform .28s var(--n996s-ease)}
.n996s-chev[data-open]{transform:rotate(180deg)}
.n996s-log{display:grid;grid-template-rows:0fr;opacity:0;visibility:hidden;transition:grid-template-rows .34s var(--n996s-ease),opacity .24s ease,visibility 0s linear .34s}
.n996s-log[data-open]{grid-template-rows:1fr;opacity:1;visibility:visible;transition:grid-template-rows .34s var(--n996s-ease),opacity .24s ease,visibility 0s}
.n996s-log-clip{min-height:0;overflow:hidden}
.n996s-log-body{padding:10px 0 8px}
.n996s-log-desc{margin:0 0 8px;font-size:11.5px;line-height:1.6;color:var(--n996s-muted);text-align:left;white-space:pre-line}
.n996s-pre{max-height:170px;margin:0;padding:10px;overflow:auto;border-radius:8px;border:1px solid color-mix(in srgb,var(--n996s-text) 8%,transparent);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#09090b) 88%,transparent);font:10.5px/1.6 ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;white-space:pre-wrap;word-break:break-word;color:var(--n996s-muted);text-align:left}
.n996s-log-actions{display:flex;align-items:center;flex-wrap:wrap;gap:16px;margin-top:8px}
.n996s-text-btn{display:inline-flex;align-items:center;gap:5px;padding:2px;border:0;background:none;color:var(--n996s-muted);font:inherit;font-size:11.5px;cursor:pointer;text-decoration:none;transition:color .2s ease}
.n996s-text-btn:hover{color:var(--n996s-text)}
.n996s-text-btn[data-copied]{color:var(--dsw-alias-state-success-primary)}
.n996s-text-btn svg{width:14px;height:14px}
.n996s-copied{min-height:0;margin:6px 0 0;font-size:10.5px;line-height:1.5;font-weight:600;color:var(--n996s-muted)}
.n996s-log-meta{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:10px;font-size:10px;color:color-mix(in srgb,var(--n996s-muted) 72%,transparent)}
.n996s-brand{font-weight:700;letter-spacing:.5px}
@media(max-width:520px){.n996s-card{padding:22px 16px 14px;border-radius:16px}}
@media(prefers-reduced-motion:reduce){.n996s-stage::before,.n996s-stage::after,.n996s-loading,.n996s-loader-wrap,.n996s-loader-box,.n996s-loader-box::after,.n996s-progress>span,.n996s-wave-char,.n996s-card,.n996s-cute-icon{animation:none!important}.n996s-log,.n996s-chev,.n996s-btn,.n996s-text-btn{transition:none!important}}
@keyframes n996s-rise{from{opacity:0;transform:translateY(14px) scale(.99)}to{opacity:1;transform:none}}
@keyframes n996s-pop{from{opacity:0;transform:scale(.95) translateY(10px)}to{opacity:1;transform:none}}
@keyframes n996s-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes n996s-breathe{0%,100%{box-shadow:0 18px 36px -10px rgba(241,132,39,.3),inset 0 2px 4px color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent)}50%{box-shadow:0 26px 44px -12px rgba(241,132,39,.45),inset 0 2px 4px color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent)}}
@keyframes n996s-shimmer{0%{transform:translateX(-80%) rotate(45deg)}100%{transform:translateX(80%) rotate(45deg)}}
@keyframes n996s-progress{0%{transform:translateX(-110%)}100%{transform:translateX(300%)}}
@keyframes n996s-wave{0%,100%{opacity:.4;transform:translateY(0)}45%{opacity:1;transform:translateY(-2px)}}
@keyframes n996s-drift{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(24px,30px,0) scale(1.06)}}
`;

/** Install the status stylesheet once into a document; returns its remover. */
export function installStudioStatusStyle(doc) {
  if (!doc || typeof doc.createElement !== 'function') return () => {};
  const style = doc.createElement('style');
  style.setAttribute('data-no996-status-style', '');
  style.textContent = STUDIO_STATUS_CSS;
  doc.head.append(style);
  return () => style.remove();
}
