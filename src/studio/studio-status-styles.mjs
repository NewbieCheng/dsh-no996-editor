/** Styles for the two Studio status surfaces (starting / failed).
 *
 * The visual language follows the Apple-HIG reference: frosted glass, a
 * floating product mark with a light sweep, one elastic progress bar and a
 * quiet numbered recovery list. Colors are DSH theme aliases plus one fixed
 * product orange, so light and dark themes both read correctly instead of
 * hard-coding a white page.
 */
export const STUDIO_STATUS_CSS = `
.n996s-stage{--n996s-accent:#f18427;--n996s-text:var(--dsw-alias-label-primary);--n996s-muted:var(--dsw-alias-label-secondary);--n996s-hairline:color-mix(in srgb,var(--n996s-text) 8%,transparent);--n996s-ease:cubic-bezier(.25,.1,.25,1);--n996s-spring:cubic-bezier(.175,.885,.32,1.275);position:relative;isolation:isolate;display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:clamp(16px,4vh,40px);box-sizing:border-box;overflow:auto;color:var(--n996s-text);font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
.n996s-stage::before,.n996s-stage::after{content:"";position:absolute;z-index:-1;border-radius:50%;pointer-events:none;opacity:.65}
.n996s-stage::before{width:min(420px,70vw);aspect-ratio:1;top:-14%;left:-8%;background:radial-gradient(circle at center,rgba(241,132,39,.17),transparent 68%);animation:n996s-drift 14s ease-in-out infinite alternate}
.n996s-stage::after{width:min(480px,76vw);aspect-ratio:1;right:-10%;bottom:-20%;background:radial-gradient(circle at center,rgba(10,132,255,.12),transparent 70%);animation:n996s-drift 17s ease-in-out -6s infinite alternate-reverse}
.n996s-loading{display:flex;flex-direction:column;align-items:center;width:min(100%,480px);padding:12px 0 24px;text-align:center;animation:n996s-rise .5s var(--n996s-ease) both}
.n996s-loader-wrap{position:relative;width:104px;height:104px;margin-bottom:34px;animation:n996s-float 3.2s ease-in-out infinite}
.n996s-loader-box{position:relative;display:grid;place-items:center;width:100%;height:100%;overflow:hidden;border-radius:30px;border:1px solid color-mix(in srgb,var(--n996s-accent) 24%,transparent);background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-bg-base) 92%,#fff) 0%,color-mix(in srgb,var(--n996s-accent) 12%,var(--dsw-alias-bg-base)) 100%);box-shadow:0 18px 36px -10px rgba(241,132,39,.3),inset 0 2px 4px color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent);animation:n996s-breathe 3.2s ease-in-out infinite}
.n996s-loader-box::after{content:"";position:absolute;inset:-60%;background:linear-gradient(to bottom right,rgba(255,255,255,0) 42%,rgba(255,255,255,.5) 50%,rgba(255,255,255,0) 58%);transform:rotate(45deg);animation:n996s-shimmer 3.2s linear infinite}
.n996s-loader-box>span{position:relative;z-index:2;display:inline-flex;filter:drop-shadow(0 2px 4px rgba(241,132,39,.22))}
.n996s-loading-title{margin:0 0 8px;font-size:24px;line-height:1.3;font-weight:700;letter-spacing:-.5px;color:var(--n996s-text)}
.n996s-loading-sub{margin:0 0 40px;font-size:14.5px;line-height:1.6;letter-spacing:.1px;color:var(--n996s-muted);animation:n996s-fade 2.4s ease-in-out infinite}
.n996s-progress{position:relative;width:min(320px,78%);height:4px;margin:0 auto 16px;overflow:hidden;border-radius:99px;background:color-mix(in srgb,var(--n996s-text) 6%,transparent)}
.n996s-progress>span{position:absolute;top:0;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--n996s-accent),#ffb340);box-shadow:0 0 10px rgba(241,132,39,.55);animation:n996s-progress 1.9s var(--n996s-ease) infinite}
.n996s-loading-status{margin:0;font-size:12.5px;font-weight:600;letter-spacing:.5px;background:linear-gradient(90deg,var(--n996s-muted) 0%,var(--n996s-text) 50%,var(--n996s-muted) 100%);background-size:200% auto;-webkit-background-clip:text;background-clip:text;color:transparent;animation:n996s-text 2.2s linear infinite}
.n996s-recover{margin-top:18px;padding:9px 18px;border-radius:11px;border:1px dashed color-mix(in srgb,var(--n996s-text) 22%,transparent);background:transparent;color:var(--n996s-text);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;transition:background .18s ease,border-color .18s ease,transform .18s ease}
.n996s-recover:hover{background:color-mix(in srgb,var(--n996s-accent) 8%,transparent);border-color:color-mix(in srgb,var(--n996s-accent) 55%,transparent);transform:translateY(-1px)}
.n996s-preset{max-width:420px;margin:14px 0 0;font-size:12px;line-height:1.6;color:var(--n996s-muted)}
.n996s-card{position:relative;width:min(100%,560px);margin:auto;padding:clamp(24px,4vw,38px);border-radius:28px;border:1px solid color-mix(in srgb,var(--dsw-alias-border-l1) 72%,transparent);background:color-mix(in srgb,var(--dsw-alias-bg-base) 74%,transparent);backdrop-filter:blur(30px) saturate(180%);-webkit-backdrop-filter:blur(30px) saturate(180%);box-shadow:0 24px 48px -16px rgba(0,0,0,.18),inset 0 1px 0 rgba(255,255,255,.32);animation:n996s-rise .45s var(--n996s-ease) both}
.n996s-badge{display:inline-flex;align-items:center;gap:6px;padding:6px 14px;border-radius:999px;background:color-mix(in srgb,var(--n996s-accent) 12%,transparent);color:color-mix(in srgb,var(--n996s-accent) 78%,var(--n996s-text));font-size:12.5px;font-weight:650;letter-spacing:.02em}
.n996s-badge svg{width:16px;height:16px;flex:none}
.n996s-title{margin:18px 0 10px;font-size:clamp(22px,3vw,26px);line-height:1.25;font-weight:700;letter-spacing:-.5px;color:var(--n996s-text)}
.n996s-sub{max-width:52ch;margin:0 0 24px;font-size:14.5px;line-height:1.6;color:var(--n996s-muted)}
.n996s-steps{display:grid;gap:14px;margin:0 0 28px;padding:20px 22px;list-style:none;border-radius:18px;border:1px solid color-mix(in srgb,var(--n996s-text) 6%,transparent);background:color-mix(in srgb,var(--n996s-text) 3%,transparent)}
.n996s-step{display:flex;gap:14px;font-size:13.5px;line-height:1.55;color:var(--n996s-text)}
.n996s-step-num{flex:none;display:grid;place-items:center;width:22px;height:22px;margin-top:1px;border-radius:50%;background:color-mix(in srgb,var(--n996s-text) 7%,transparent);color:var(--n996s-muted);font-size:11.5px;font-weight:700;font-variant-numeric:tabular-nums}
.n996s-actions{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:24px}
.n996s-btn{appearance:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:11px 20px;border-radius:13px;border:1px solid transparent;font:inherit;font-size:14px;font-weight:600;line-height:1.2;text-decoration:none;transition:transform .2s var(--n996s-ease),background-color .2s var(--n996s-ease),box-shadow .2s var(--n996s-ease),border-color .2s var(--n996s-ease),color .2s var(--n996s-ease)}
.n996s-btn svg{flex:none;transition:transform .35s var(--n996s-ease)}
.n996s-btn:focus-visible,.n996s-toggle:focus-visible,.n996s-log-copy:focus-visible,.n996s-recover:focus-visible{outline:2px solid color-mix(in srgb,var(--n996s-accent) 80%,transparent);outline-offset:2px}
.n996s-btn:active{transform:scale(.985)}
.n996s-btn--primary{flex:1 1 180px;color:var(--dsw-alias-bg-base);background:var(--n996s-text);box-shadow:0 6px 16px -8px rgba(0,0,0,.45)}
.n996s-btn--primary:hover{background:color-mix(in srgb,var(--n996s-text) 88%,var(--n996s-accent));transform:translateY(-1px);box-shadow:0 10px 22px -10px rgba(0,0,0,.5)}
.n996s-btn--primary:hover svg{transform:rotate(180deg)}
.n996s-btn--secondary{flex:1 1 160px;color:var(--n996s-text);background:color-mix(in srgb,var(--dsw-alias-bg-base) 88%,transparent);border-color:color-mix(in srgb,var(--n996s-text) 10%,transparent);box-shadow:0 2px 6px -3px rgba(0,0,0,.16)}
.n996s-btn--secondary:hover{background:var(--dsw-alias-bg-base);transform:translateY(-1px)}
.n996s-btn--tertiary{padding-inline:12px;color:var(--n996s-muted)}
.n996s-btn--tertiary:hover{color:var(--n996s-text);background:color-mix(in srgb,var(--n996s-text) 5%,transparent)}
.n996s-copied{min-height:16px;margin-top:8px;font-size:11px;font-weight:650;color:var(--dsw-alias-state-success-primary)}
.n996s-disclosure{margin-top:2px;padding-top:16px;border-top:1px solid var(--n996s-hairline)}
.n996s-toggle{display:flex;align-items:center;gap:8px;width:100%;padding:4px 0;border:0;background:transparent;color:var(--n996s-muted);font:inherit;font-size:13px;font-weight:600;cursor:pointer;transition:color .18s ease}
.n996s-toggle:hover{color:var(--n996s-text)}
.n996s-toggle svg{flex:none;transition:transform .26s var(--n996s-ease)}
.n996s-toggle[aria-expanded=true] svg{transform:rotate(90deg)}
.n996s-log{display:grid;grid-template-rows:0fr;opacity:0;visibility:hidden;transition:grid-template-rows .34s var(--n996s-ease),opacity .24s ease,visibility 0s linear .34s}
.n996s-log[data-open]{grid-template-rows:1fr;opacity:1;visibility:visible;transition:grid-template-rows .34s var(--n996s-ease),opacity .24s ease,visibility 0s}
.n996s-log-clip{min-height:0;overflow:hidden}
.n996s-log-card{margin-top:10px;overflow:hidden;border-radius:14px;border:1px solid color-mix(in srgb,var(--n996s-text) 8%,transparent);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base)) 74%,transparent)}
.n996s-log-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-bottom:1px solid var(--n996s-hairline);font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--n996s-muted)}
.n996s-log-copy{display:inline-flex;align-items:center;gap:5px;padding:3px 6px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:10.5px;letter-spacing:0;text-transform:none;cursor:pointer}
.n996s-log-copy:hover{color:var(--n996s-text);background:color-mix(in srgb,var(--n996s-text) 7%,transparent)}
.n996s-pre{max-height:190px;margin:0;padding:12px 14px;overflow:auto;font:11.5px/1.7 ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;white-space:pre-wrap;word-break:break-word;color:var(--n996s-text)}
.n996s-log-foot{padding:8px 12px;border-top:1px solid var(--n996s-hairline);font-size:10.5px;line-height:1.5;color:var(--n996s-muted)}
.n996s-card-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:22px;padding-top:18px;border-top:1px solid var(--n996s-hairline);font-size:11.5px;font-weight:500;color:var(--n996s-muted)}
.n996s-brand{font-weight:750;letter-spacing:.09em}
@media(max-width:520px){.n996s-card{padding:26px 20px;border-radius:22px}.n996s-actions{flex-direction:column;align-items:stretch}.n996s-btn{width:100%}.n996s-btn--tertiary{justify-content:center}}
@media(prefers-reduced-motion:reduce){.n996s-stage::before,.n996s-stage::after,.n996s-loading,.n996s-loader-wrap,.n996s-loader-box,.n996s-loader-box::after,.n996s-progress>span,.n996s-loading-status,.n996s-loading-sub,.n996s-card{animation:none!important}.n996s-log,.n996s-toggle svg,.n996s-btn,.n996s-btn svg{transition:none!important}}
@keyframes n996s-rise{from{opacity:0;transform:translateY(14px) scale(.99)}to{opacity:1;transform:none}}
@keyframes n996s-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}
@keyframes n996s-breathe{0%,100%{box-shadow:0 18px 36px -10px rgba(241,132,39,.3),inset 0 2px 4px rgba(255,255,255,.9)}50%{box-shadow:0 26px 44px -12px rgba(241,132,39,.45),inset 0 2px 4px rgba(255,255,255,.9)}}
@keyframes n996s-shimmer{0%{transform:translateX(-80%) rotate(45deg)}100%{transform:translateX(80%) rotate(45deg)}}
@keyframes n996s-progress{0%{left:-20%;width:20%}40%{left:20%;width:60%}80%{left:80%;width:20%}100%{left:100%;width:20%}}
@keyframes n996s-text{0%{background-position:200% center}100%{background-position:-200% center}}
@keyframes n996s-fade{0%,100%{opacity:.72}50%{opacity:1}}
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
