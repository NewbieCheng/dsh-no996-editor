// Serialized into the trusted Studio document. No dependencies or raw error text.
export function createEditorNotice(host) {
  let card, timer, lastKey, lastAt = 0;
  const trace = value => typeof value === 'string' && /^(?:ui|rpc|req|http|project|sse)-[a-z0-9-]{4,48}$/i.test(value) ? value : '';
  const clearTimer = () => { host.clearTimeout(timer); timer = undefined; };
  const close = () => { clearTimer(); card?.remove(); card = undefined; };
  const show = (entry = {}) => {
    const { code, channel, httpStatus: status } = entry;
    const market = channel === 'template:market-refresh' || code === 'RECIPE_MARKET_UNAVAILABLE';
    const key = market ? 'market-refresh' : `${channel || code}:${status || ''}`;
    const now = Date.now();
    if (lastKey === key && now - lastAt < 6000) return;
    lastKey = key; lastAt = now;
    close();
    const doc = host.document;
    const zh = /^(zh|yue)\b/i.test(doc.documentElement.lang || host.navigator?.language || '');
    const t = (a,b) => zh ? a : b;
    const text = market ? t('暂时无法刷新模板市场，请稍后重试。', 'Could not refresh the template market. Try again shortly.')
      : code === 'NETWORK_ERROR' ? t('连接暂时中断，请稍后重试。', 'Connection interrupted. Try again shortly.')
        : status === 401 || status === 403 ? t('当前操作未获授权，请检查登录或权限。', 'This action is not authorized. Check your sign-in or permissions.')
          : status === 429 ? t('请求太频繁，请稍后重试。', 'Too many requests. Try again shortly.')
            : code === 'BOOT_RENDER_TIMEOUT' ? t('剪辑台加载较慢，请查看诊断。', 'The workbench is taking longer than expected.')
              : t('这次操作未完成。可重试或查看详情。', 'This action did not complete. Try again or view details.');
    const node = card = doc.createElement('div');
    node.setAttribute('data-no996-editor-notice', '');
    node.style.cssText = 'position:fixed;top:max(16px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:2147483647;box-sizing:border-box;max-width:calc(100vw - 24px);width:max-content;display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:var(--bg-raised,Canvas);color:var(--text,CanvasText);box-shadow:var(--shadow-lg);font:inherit;font-size:13px';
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
    doc.documentElement.appendChild(node);
    arm();
  };
  return show;
}
