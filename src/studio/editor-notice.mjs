// Serialized into the trusted Studio document. No dependencies or raw error text.
export function createEditorNotice(host) {
  let card, timer, lastKey, lastAt = 0;
  const trace = value => typeof value === 'string' && /^(?:ui|rpc|req|http|project|sse)-[a-z0-9-]{4,48}$/i.test(value) ? value : '';
  const clearTimer = () => { host.clearTimeout(timer); timer = undefined; };
  const close = () => { clearTimer(); card?.remove(); card = undefined; };
  const show = (entry = {}) => {
    const { code, channel, httpStatus: status } = entry;
    const market = channel === 'template:market-refresh' || code === 'RECIPE_MARKET_UNAVAILABLE';
    const stream = ['SSE_RECONNECTING', 'SSE_RECOVERED', 'SSE_RECOVERY_FAILED'].includes(code);
    const key = stream ? code : market ? 'market-refresh' : `${channel || code}:${status || ''}`;
    const now = Date.now();
    if (lastKey === key && now - lastAt < 6000) return;
    lastKey = key; lastAt = now;
    close();
    const doc = host.document;
    const zh = /^(zh|yue)\b/i.test(doc.documentElement.lang || host.navigator?.language || '');
    const t = (a,b) => zh ? a : b;
    const text = code === 'SSE_RECONNECTING' ? t('实时连接中断，正在恢复。请勿重复发送。', 'Reconnecting to live updates. Please do not resend.')
      : code === 'SSE_RECOVERED' ? t('实时连接已恢复，正在核对任务状态。', 'Live updates restored. Checking task status.')
      : code === 'SSE_RECOVERY_FAILED' ? t('实时连接未恢复，任务可能仍在运行。请查看原生会话，不要重复发送。', 'Live updates unavailable. The task may still be running. Check the original session; do not resend.')
      : market ? t('暂时无法刷新模板市场，请稍后重试。', 'Could not refresh the template market. Try again shortly.')
      : code === 'NETWORK_ERROR' ? t('连接暂时中断，请稍后重试。', 'Connection interrupted. Try again shortly.')
        : status === 401 || status === 403 ? t('当前操作未获授权，请检查登录或权限。', 'This action is not authorized. Check your sign-in or permissions.')
          : status === 429 ? t('请求太频繁，请稍后重试。', 'Too many requests. Try again shortly.')
            : code === 'BOOT_RENDER_TIMEOUT' ? t('剪辑台加载较慢，请查看诊断。', 'The workbench is taking longer than expected.')
              : t('这次操作未完成。可重试或查看详情。', 'This action did not complete. Try again or view details.');
    const node = card = doc.createElement('div');
    node.setAttribute('data-no996-editor-notice', '');
    node.style.cssText = 'position:fixed;inset:auto;top:calc(56px + env(safe-area-inset-top,0px));left:50%;margin:0;transform:translateX(-50%);z-index:2147483647;box-sizing:border-box;max-width:calc(100vw - 24px);width:max-content;display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:var(--bg-raised,Canvas);color:var(--text,CanvasText);box-shadow:var(--shadow-lg);font:inherit;font-size:13px;pointer-events:auto;-webkit-app-region:no-drag';
    const line = doc.createElement('span');
    line.setAttribute('role', 'status');
    line.textContent = text;
    node.appendChild(line);
    const button = (label, action) => {
      const element = doc.createElement('button');
      element.type = 'button'; element.textContent = label;
      element.style.cssText = 'background:transparent;color:var(--accent,LinkText);border:0;border-radius:6px;padding:4px 6px;font:inherit;cursor:pointer';
      element.onclick = action;
      node.appendChild(element);
    };
    button(t('查看详情', 'View details'), () => {
      const traceId = trace(entry.traceId);
      if (!host.__no996OpenHostDiagnostics?.(traceId)) host.dispatchEvent(new CustomEvent('no996:open-diagnostics', { detail: { traceId } }));
      close();
    });
    button(t('关闭', 'Dismiss'), close);
    const arm = () => { clearTimer(); timer = host.setTimeout(close, 5500); };
    let hover = false, focus = false;
    node.onmouseenter = () => { hover = true; clearTimer(); };
    node.onmouseleave = () => { hover = false; if (!focus) arm(); };
    node.onfocusin = () => { focus = true; clearTimer(); };
    node.onfocusout = event => { if (!node.contains(event.relatedTarget)) { focus = false; if (!hover) arm(); } };
    // A z-index alone cannot clear the native popover layer. A manual
    // popover keeps the export tray open and doesn't take keyboard focus.
    (doc.body || doc.documentElement).appendChild(node);
    if (typeof node.showPopover === 'function') {
      node.popover = 'manual';
      try { node.showPopover(); } catch { node.removeAttribute('popover'); }
    }
    arm();
  };
  return show;
}
