/** Styles for the two Studio status surfaces (starting / failed).
 *
 * The starting view is deliberately minimal: the product mark, one elastic
 * progress bar and the live connection line. The failed view follows the
 * "cute" reference: a soft glass card, a floating unhappy-warning mark, one
 * dashed advice box, an orange primary action, quiet text actions and an
 * inline collapsible log. Colors are DSH theme aliases plus one fixed product
 * orange, so light and dark themes both read correctly.
 */
export const STUDIO_STATUS_CSS = `
.n996s-stage{--n996s-accent:#f18427;--n996s-text:var(--dsw-alias-label-primary);--n996s-muted:var(--dsw-alias-label-secondary);--n996s-ease:cubic-bezier(.25,.1,.25,1);position:relative;isolation:isolate;display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:clamp(16px,4vh,40px);box-sizing:border-box;overflow:auto;color:var(--n996s-text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
.n996s-stage::before,.n996s-stage::after{content:"";position:absolute;z-index:-1;border-radius:50%;pointer-events:none;opacity:.65}
.n996s-stage::before{width:min(420px,70vw);aspect-ratio:1;top:-14%;left:-8%;background:radial-gradient(circle at center,rgba(241,132,39,.17),transparent 68%);animation:n996s-drift 14s ease-in-out infinite alternate}
.n996s-stage::after{width:min(480px,76vw);aspect-ratio:1;right:-10%;bottom:-20%;background:radial-gradient(circle at center,rgba(10,132,255,.12),transparent 70%);animation:n996s-drift 17s ease-in-out -6s infinite alternate-reverse}
.n996s-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.n996s-loading{display:flex;flex-direction:column;align-items:center;width:min(100%,440px);padding:8px 0 20px;text-align:center;animation:n996s-rise .5s var(--n996s-ease) both}
.n996s-loader-wrap{position:relative;width:104px;height:104px;margin-bottom:36px;animation:n996s-float 3.2s ease-in-out infinite}
.n996s-loader-box{position:relative;display:grid;place-items:center;width:100%;height:100%;overflow:hidden;border-radius:30px;border:1px solid color-mix(in srgb,var(--n996s-accent) 24%,transparent);background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-bg-base) 92%,#fff) 0%,color-mix(in srgb,var(--n996s-accent) 12%,var(--dsw-alias-bg-base)) 100%);box-shadow:0 18px 36px -10px rgba(241,132,39,.3),inset 0 2px 4px color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent);animation:n996s-breathe 3.2s ease-in-out infinite}
.n996s-loader-box::after{content:"";position:absolute;inset:-60%;background:linear-gradient(to bottom right,rgba(255,255,255,0) 42%,rgba(255,255,255,.5) 50%,rgba(255,255,255,0) 58%);transform:rotate(45deg);animation:n996s-shimmer 3.2s linear infinite}
.n996s-loader-box>span{position:relative;z-index:2;display:inline-flex;filter:drop-shadow(0 2px 4px rgba(241,132,39,.22))}
.n996s-progress{position:relative;width:min(320px,78%);height:4px;margin:0 auto 16px;overflow:hidden;border-radius:99px;background:color-mix(in srgb,var(--n996s-text) 6%,transparent)}
.n996s-progress>span{position:absolute;top:0;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--n996s-accent),#ffb340);box-shadow:0 0 10px rgba(241,132,39,.55);animation:n996s-progress 1.9s var(--n996s-ease) infinite}
.n996s-loading-status{margin:0;font-size:12.5px;font-weight:600;letter-spacing:.5px;background:linear-gradient(90deg,var(--n996s-muted) 0%,var(--n996s-text) 50%,var(--n996s-muted) 100%);background-size:200% auto;-webkit-background-clip:text;background-clip:text;color:transparent;animation:n996s-text 2.2s linear infinite}
.n996s-recover{margin-top:18px;padding:9px 18px;border-radius:11px;border:1px dashed color-mix(in srgb,var(--n996s-text) 22%,transparent);background:transparent;color:var(--n996s-text);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;transition:background .18s ease,border-color .18s ease,transform .18s ease}
.n996s-recover:hover{background:color-mix(in srgb,var(--n996s-accent) 8%,transparent);border-color:color-mix(in srgb,var(--n996s-accent) 55%,transparent);transform:translateY(-1px)}
.n996s-preset{max-width:420px;margin:14px 0 0;font-size:12px;line-height:1.6;color:var(--n996s-muted)}
.n996s-card{position:relative;width:min(100%,460px);margin:auto;padding:40px 32px 28px;overflow:hidden;box-sizing:border-box;border-radius:24px;border:1px solid color-mix(in srgb,var(--dsw-alias-border-l1) 72%,transparent);background:color-mix(in srgb,var(--dsw-alias-bg-base) 80%,transparent);backdrop-filter:blur(24px) saturate(170%);-webkit-backdrop-filter:blur(24px) saturate(170%);box-shadow:0 24px 48px -18px rgba(0,0,0,.28),inset 0 1px 0 rgba(255,255,255,.28);text-align:center;animation:n996s-pop .4s cubic-bezier(.16,1,.3,1) both}
.n996s-card::before{content:"";position:absolute;top:-70px;left:50%;width:260px;height:180px;transform:translateX(-50%);border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--n996s-accent) 13%,transparent),transparent);pointer-events:none}
.n996s-cute-icon{position:relative;display:grid;place-items:center;width:80px;height:80px;margin:0 auto 20px;border-radius:50%;color:var(--n996s-accent);background:linear-gradient(135deg,color-mix(in srgb,var(--n996s-accent) 16%,transparent),color-mix(in srgb,var(--n996s-accent) 5%,transparent));animation:n996s-float 3s ease-in-out infinite}
.n996s-cute-icon svg{width:46px;height:46px}
.n996s-title{position:relative;margin:0 0 12px;font-size:20px;line-height:1.4;font-weight:650;letter-spacing:.2px;color:var(--n996s-text)}
.n996s-sub{position:relative;margin:0 0 24px;font-size:14px;line-height:1.65;color:var(--n996s-muted)}
.n996s-advice{display:flex;align-items:flex-start;gap:12px;margin-bottom:28px;padding:16px;text-align:left;border-radius:16px;border:1px dashed color-mix(in srgb,var(--n996s-text) 14%,transparent);background:color-mix(in srgb,var(--n996s-text) 3%,transparent)}
.n996s-advice-icon{flex:none;margin-top:2px;color:var(--n996s-accent)}
.n996s-advice-icon svg{width:20px;height:20px}
.n996s-advice-text{font-size:13px;line-height:1.65;color:var(--n996s-muted)}
.n996s-advice-text p{margin:0}
.n996s-advice-text p+p{margin-top:4px}
.n996s-advice-text strong{color:var(--n996s-accent);font-weight:600}
.n996s-actions{display:flex;flex-direction:column;gap:16px}
.n996s-btn{appearance:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:48px;padding:14px 24px;border-radius:12px;border:0;font:inherit;font-size:15px;font-weight:500;line-height:1.2;transition:background-color .2s ease,box-shadow .2s ease,transform .2s ease}
.n996s-btn svg{flex:none}
.n996s-btn:focus-visible,.n996s-text-btn:focus-visible,.n996s-log-toggle:focus-visible,.n996s-recover:focus-visible{outline:2px solid color-mix(in srgb,var(--n996s-accent) 80%,transparent);outline-offset:2px}
.n996s-btn--primary{color:#fff;background:var(--n996s-accent);box-shadow:0 4px 12px rgba(241,132,39,.22)}
.n996s-btn--primary:hover{background:#ea6f0c;transform:translateY(-1px);box-shadow:0 6px 16px rgba(241,132,39,.32)}
.n996s-btn--primary:active{transform:translateY(1px)}
.n996s-secondary{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:24px}
.n996s-text-btn{display:inline-flex;align-items:center;gap:6px;padding:2px;border:0;background:none;color:var(--n996s-muted);font:inherit;font-size:13px;cursor:pointer;text-decoration:none;transition:color .2s ease}
.n996s-text-btn:hover{color:var(--n996s-text)}
.n996s-text-btn[data-copied]{color:var(--dsw-alias-state-success-primary)}
.n996s-text-btn svg{width:16px;height:16px}
.n996s-copied{min-height:0;margin:10px 0 0;font-size:11px;line-height:1.5;font-weight:600;color:var(--n996s-muted)}
.n996s-log-panel{margin-top:18px;padding-top:2px;border-top:1px solid color-mix(in srgb,var(--n996s-text) 6%,transparent);text-align:left}
.n996s-log-toggle{display:flex;align-items:center;gap:6px;width:100%;padding:16px 0 10px;border:0;background:none;color:var(--n996s-muted);font:inherit;font-size:12px;cursor:pointer;transition:color .2s ease}
.n996s-log-toggle:hover{color:var(--n996s-text)}
.n996s-log-toggle svg{width:14px;height:14px;transition:transform .3s ease}
.n996s-log-toggle[aria-expanded=true] svg{transform:rotate(90deg)}
.n996s-log{display:grid;grid-template-rows:0fr;opacity:0;visibility:hidden;transition:grid-template-rows .34s var(--n996s-ease),opacity .24s ease,visibility 0s linear .34s}
.n996s-log[data-open]{grid-template-rows:1fr;opacity:1;visibility:visible;transition:grid-template-rows .34s var(--n996s-ease),opacity .24s ease,visibility 0s}
.n996s-log-clip{min-height:0;overflow:hidden}
.n996s-pre{max-height:200px;margin:0 0 8px;padding:12px;overflow:auto;border-radius:8px;border:1px solid color-mix(in srgb,var(--n996s-text) 8%,transparent);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#09090b) 88%,transparent);font:11px/1.6 ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;white-space:pre-wrap;word-break:break-word;color:var(--n996s-muted)}
.n996s-footer-code{display:flex;justify-content:space-between;gap:12px;margin-top:16px;font-size:11px;color:color-mix(in srgb,var(--n996s-muted) 72%,transparent);text-align:left}
.n996s-brand{font-weight:700;letter-spacing:.5px}
@media(max-width:520px){.n996s-card{padding:30px 20px 22px;border-radius:20px}.n996s-secondary{gap:18px}}
@media(prefers-reduced-motion:reduce){.n996s-stage::before,.n996s-stage::after,.n996s-loading,.n996s-loader-wrap,.n996s-loader-box,.n996s-loader-box::after,.n996s-progress>span,.n996s-loading-status,.n996s-card,.n996s-cute-icon{animation:none!important}.n996s-log,.n996s-log-toggle svg,.n996s-btn,.n996s-text-btn{transition:none!important}}
@keyframes n996s-rise{from{opacity:0;transform:translateY(14px) scale(.99)}to{opacity:1;transform:none}}
@keyframes n996s-pop{from{opacity:0;transform:scale(.95) translateY(10px)}to{opacity:1;transform:none}}
@keyframes n996s-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes n996s-breathe{0%,100%{box-shadow:0 18px 36px -10px rgba(241,132,39,.3),inset 0 2px 4px color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent)}50%{box-shadow:0 26px 44px -12px rgba(241,132,39,.45),inset 0 2px 4px color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent)}}
@keyframes n996s-shimmer{0%{transform:translateX(-80%) rotate(45deg)}100%{transform:translateX(80%) rotate(45deg)}}
@keyframes n996s-progress{0%{left:-20%;width:20%}40%{left:20%;width:60%}80%{left:80%;width:20%}100%{left:100%;width:20%}}
@keyframes n996s-text{0%{background-position:200% center}100%{background-position:-200% center}}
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
