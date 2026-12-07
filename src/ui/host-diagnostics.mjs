const endpoint = '/api/no996-openfilm/logs';

export async function fetchHostDiagnostics({ fetchImpl = globalThis.fetch, signal } = {}) {
  const response = await fetchImpl(endpoint, {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'snapshot' }),
  });
  if (!response.ok) throw Object.assign(new Error('DIAGNOSTICS_UNAVAILABLE'), { status: response.status });
  const result = await response.json();
  if (result?.schema !== 1 || !Array.isArray(result.entries)) throw new Error('DIAGNOSTICS_FORMAT');
  return result;
}

export function createDiagnosticsStore() {
  let open = false;
  const listeners = new Set();
  const set = value => {
    if (open === value) return;
    open = value;
    for (const listener of listeners) listener();
  };
  return {
    get: () => open,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    open: () => set(true), close: () => set(false),
  };
}

const dialogStyle = {
  width: 'min(680px, calc(100vw - 24px))', maxHeight: 'calc(100dvh - 48px)', boxSizing: 'border-box',
  padding: 16, borderRadius: 12, border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-base))', color: 'var(--dsw-alias-label-primary)',
  pointerEvents: 'auto', zIndex: 1090,
};
const actionStyle = {
  font: 'inherit', cursor: 'pointer', padding: '5px 10px', borderRadius: 6, color: 'inherit',
  background: 'var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base))', border: '1px solid var(--dsw-alias-border-l1)',
};
const labels = {
  PROJECT_READ_TIMEOUT: ['项目读取超时', 'Project read timed out'],
  PROJECT_READ_FAILED: ['项目读取失败', 'Project read failed'],
  PROJECT_READ_TRANSPORT: ['项目读取传输异常', 'Project read transport failed'],
  PROJECT_READ_SLOW: ['项目读取较慢', 'Project read was slow'],
  PROJECT_READ_CANCELLED: ['浏览器结束了项目读取', 'Browser stopped waiting for the project read'],
  PROJECT_READ_RETRY_OK: ['重试读取成功', 'Project read retry succeeded'],
  PANEL_BOOTSTRAP_FAILED: ['工作台启动失败', 'Workbench startup failed'],
  IFRAME_SILENT_TIMEOUT: ['未收到工作台页面就绪信号', 'No workbench ready signal'],
};

export function createHostDiagnostics(React, store) {
  const h = React.createElement;
  const useLabels = () => {
    const zh = /^(zh|yue)\b/i.test(document.documentElement.lang || navigator.language || '');
    return (a, b) => zh ? a : b;
  };
  function FooterAction() {
    const t = useLabels();
    const label = t('剪辑诊断日志', 'Video Workbench diagnostics');
    return h('button', {
      type: 'button', title: label, 'aria-label': label, 'aria-haspopup': 'dialog', 'data-no996-host-logs': '', onClick: store.open,
      style: { ...actionStyle, border: 0, background: 'transparent', width: 28, height: 30, padding: 0, display: 'inline-grid', placeItems: 'center' },
    }, h('svg', { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      h('path', { d: 'M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM14 3v5h4M9 12h5m-5 4h5' })));
  }
  function Overlay() {
    const t = useLabels();
    const shown = React.useSyncExternalStore(store.subscribe, store.get);
    const dialog = React.useRef(null);
    const [revision, refresh] = React.useReducer(n => n + 1, 0);
    const [state, setState] = React.useState({ busy: false, data: null, error: '' });
    const [copy, setCopy] = React.useState('');
    const title = t('剪辑诊断日志', 'Video Workbench diagnostics');
    React.useLayoutEffect(() => {
      const element = dialog.current;
      if (!shown || !element) return;
      const focus = document.activeElement;
      if (typeof element.showModal === 'function') element.showModal();
      else element.setAttribute('open', '');
      return () => { if (typeof element.close === 'function' && element.open) element.close(); else element.removeAttribute('open'); focus?.focus?.(); };
    }, [shown]);
    React.useEffect(() => {
      if (!shown) return;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(new Error('DIAGNOSTICS_TIMEOUT')), 5000);
      let live = true;
      setCopy('');
      setState(previous => ({ ...previous, busy: true, error: '' }));
      fetchHostDiagnostics({ signal: controller.signal }).then(data => {
        if (live) setState({ busy: false, data, error: '' });
      }, error => {
        if (live) setState(previous => ({ ...previous, busy: false, error: controller.signal.aborted ? 'timeout' : (error.status || 'unavailable') }));
      }).finally(() => clearTimeout(timeout));
      return () => { live = false; clearTimeout(timeout); controller.abort(); };
    }, [shown, revision]);
    if (!shown) return null;
    const { busy, data, error } = state;
    const report = data ? JSON.stringify(data, null, 2) : '';
    const button = (name, onClick, disabled = false) => h('button', { type: 'button', style: actionStyle, onClick, disabled }, name);
    return h('dialog', { ref: dialog, style: dialogStyle, 'aria-label': title, 'data-no996-host-diagnostics': '', onCancel: event => { event.preventDefault(); store.close(); } },
      h('header', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } }, h('strong', null, title), button(t('关闭', 'Close'), store.close)),
      h('p', null, t('由 DSH 外壳读取。项目或剪辑页面加载失败时也可打开；不会启动工作台或修改项目。', 'Read by the DSH shell, even when the project or workbench page fails. This does not start the workbench or change the project.')),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8 } },
        button(t('刷新日志', 'Refresh'), refresh, busy),
        button(t('复制脱敏诊断', 'Copy redacted report'), async () => {
          try { await navigator.clipboard.writeText(report); setCopy('ok'); }
          catch { setCopy('manual'); }
        }, !report)),
      busy && h('p', { role: 'status' }, t('正在读取宿主日志…', 'Reading host logs…')),
      error && h('p', { role: 'alert' }, `${t('暂时读不到宿主日志，可以刷新。', 'Host logs are unavailable. Try refreshing.')} (${error})`),
      copy === 'ok' && h('p', { role: 'status' }, t('已复制。', 'Copied.')),
      copy === 'manual' && h('textarea', { readOnly: true, rows: 6, style: { width: '100%', boxSizing: 'border-box' }, 'aria-label': t('手动复制诊断', 'Copy report manually'), value: report, ref: element => { if (element) { element.focus(); element.select(); } } }),
      data && h('p', null, `No996 ${data.pluginVersion} · OpenFilm ${data.openfilmVersion} · ${data.platform} · ${data.entries.length}${data.source === 'memory' ? t(' · 仅本次运行内存日志', ' · Current-process logs only') : ''}`),
      data && (data.entries.length ? h('ol', { style: { maxHeight: '48dvh', overflow: 'auto', paddingInlineStart: 24, overflowWrap: 'anywhere' } }, data.entries.map((item, index) => h('li', { key: index, style: { marginBlockEnd: 8 } },
        h('strong', null, labels[item.code] ? t(...labels[item.code]) : item.code), ' · ', item.level, ' · ', item.layer,
        h('div', null, [item.ts, item.projectId && `project ${item.projectId}`, item.traceId && `trace ${item.traceId}`, item.httpStatus && `HTTP ${item.httpStatus}`, item.durationMs != null && `${item.durationMs} ms`, item.phase, item.upstreamHeadersMs != null && `headers ${item.upstreamHeadersMs} ms`].filter(Boolean).join(' · '))))) : h('p', null, t('没有近期诊断记录。', 'No recent diagnostic records.'))));
  }
  return { FooterAction, Overlay };
}
