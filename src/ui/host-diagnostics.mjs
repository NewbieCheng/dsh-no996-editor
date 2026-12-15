const endpoint = '/api/no996-openfilm/logs';

export function installHostDiagnosticsStyle(doc) {
  const style = doc.createElement('style');
  style.textContent = `
  [data-no996-host-diagnostics]{box-sizing:border-box;width:min(720px,calc(100vw - 24px));max-height:min(640px,calc(100dvh - 32px));padding:0;overflow:hidden;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-base,Canvas);color:var(--dsw-alias-label-primary,CanvasText);font:inherit;font-size:13px;line-height:1.45;box-shadow:0 16px 48px color-mix(in srgb,CanvasText 18%,transparent);pointer-events:auto}
  [data-no996-host-diagnostics][open]{display:grid;grid-template-rows:auto auto minmax(0,1fr) auto}
  [data-no996-host-diagnostics]::backdrop{background:var(--dsw-alias-mask,color-mix(in srgb,CanvasText 25%,transparent))}
  [data-no996-host-diagnostics] [data-log-head]{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:19px 20px 14px}
  [data-no996-host-diagnostics] h2{margin:0;font-size:17px;font-weight:650}
  [data-no996-host-diagnostics] p{margin:4px 0 0;color:var(--dsw-alias-label-secondary)}
  [data-no996-host-diagnostics] button{cursor:pointer;white-space:nowrap;color:inherit;background:none;border:1px solid transparent;border-radius:7px;padding:6px 9px;font:inherit;line-height:1.3}
  [data-no996-host-diagnostics] button:hover:not(:disabled),[data-no996-host-diagnostics] button[aria-pressed=true]{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-1));border-color:var(--dsw-alias-border-l1)}
  [data-no996-host-diagnostics] button:focus-visible,[data-no996-host-diagnostics] summary:focus-visible{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:-1px}
  [data-no996-host-diagnostics] button:disabled{opacity:.48;cursor:default}
  [data-no996-host-diagnostics] [data-log-close]{display:grid;place-items:center;padding:6px}
  [data-no996-host-diagnostics] [data-log-controls]{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:0 20px 12px;border-bottom:1px solid var(--dsw-alias-border-l1)}
  [data-no996-host-diagnostics] [data-log-filters]{display:flex;gap:2px;max-width:100%;overflow:auto}
  [data-no996-host-diagnostics] input,[data-no996-host-diagnostics] textarea{flex:1 1 190px;min-width:0;padding:6px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1,Canvas);color:inherit;font:inherit;box-sizing:border-box}
  [data-no996-host-diagnostics] textarea{width:100%}
  [data-no996-host-diagnostics] [data-log-list]{min-height:120px;overflow:auto;padding:4px 20px 8px;overscroll-behavior:contain}
  [data-no996-host-diagnostics] [data-log-state]{padding:24px 0;text-align:center}
  [data-no996-host-diagnostics] details+details{border-top:1px solid var(--dsw-alias-border-l1)}
  [data-no996-host-diagnostics] summary{display:grid;grid-template-columns:auto minmax(0,1fr) auto 9px;align-items:center;gap:9px;padding:10px 2px;cursor:pointer;list-style:none}
  [data-no996-host-diagnostics] summary::-webkit-details-marker{display:none}
  [data-no996-host-diagnostics] [data-log-badge]{padding:2px 6px;border-radius:5px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:600}
  [data-no996-host-diagnostics] [data-level=error] [data-log-badge]{color:var(--dsw-alias-state-error-primary,var(--dsw-alias-label-primary))}
  [data-no996-host-diagnostics] [data-level=warn] [data-log-badge]{color:var(--dsw-alias-state-warning-primary,var(--dsw-alias-label-primary))}
  [data-no996-host-diagnostics] [data-log-caption]{font-weight:550;overflow-wrap:anywhere}
  [data-no996-host-diagnostics] small{margin-inline-start:6px;font-weight:400;color:var(--dsw-alias-brand-primary)}
  [data-no996-host-diagnostics] time,[data-no996-host-diagnostics] [data-log-expand]{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
  [data-no996-host-diagnostics] details[open] [data-log-expand]{transform:rotate(90deg)}
  [data-no996-host-diagnostics] dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:6px 12px;margin:0 0 9px;padding:9px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-1,Canvas)}
  [data-no996-host-diagnostics] dt{color:var(--dsw-alias-label-secondary);font-size:11px}
  [data-no996-host-diagnostics] dd{margin:1px 0 0;overflow-wrap:anywhere;font:11px/1.5 ui-monospace,monospace}
  [data-no996-host-diagnostics] [data-log-factor]{margin:0 0 7px;padding-inline-start:2px}
  [data-no996-host-diagnostics] footer{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:10px 20px;border-top:1px solid var(--dsw-alias-border-l1)}
  [data-no996-host-diagnostics] [data-log-meta]{color:var(--dsw-alias-label-secondary);font-size:11px}
  [data-no996-host-diagnostics] [data-log-actions]{display:flex;gap:5px;margin-inline-start:auto}
  [data-no996-host-diagnostics] [data-action=primary]{border-color:var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1,Canvas)}
  @media(max-width:420px){[data-no996-host-diagnostics] [data-log-head],[data-no996-host-diagnostics] [data-log-controls],[data-no996-host-diagnostics] [data-log-list],[data-no996-host-diagnostics] footer{padding-inline:12px}[data-no996-host-diagnostics] time{max-width:72px;text-align:right}}
  `;
  doc.head.append(style);
  return () => style.remove();
}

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
  let trace = '';
  const listeners = new Set();
  const set = (value, nextTrace = '') => {
    const safeTrace = typeof nextTrace === 'string' && /^(?:ui|rpc|req|http|project|sse|bind)-[a-z0-9-]{4,48}$/i.test(nextTrace) ? nextTrace : '';
    if (open === value && trace === safeTrace) return;
    trace = safeTrace;
    open = value;
    for (const listener of listeners) listener();
  };
  return {
    get: () => open,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    trace: () => trace,
    open: traceId => set(true, traceId), close: () => set(false),
  };
}

const labels = {
  HTTP_404: ['找不到请求的文件或资源', 'File or resource not found'],
  HTTP_400: ['请求参数不正确', 'Invalid request parameters'],
  WORKBENCH_ACTION_FAILED: ['剪辑操作未完成', 'Workbench action failed'],
  RECIPE_MARKET_UNAVAILABLE: ['模板市场刷新失败', 'Template market unavailable'],
  RECIPE_MARKET: ['模板市场地址不受支持', 'Unsupported market address'],
  RESOURCE_LOAD_FAILED: ['页面资源加载失败', 'Page resource failed to load'],
  NETWORK_ERROR: ['网络请求失败或超时', 'Connection failed or timed out'],
  JS_ERROR: ['剪辑页面脚本异常', 'Workbench script error'],
  UI_LONG_TASK: ['界面长时间阻塞（多半是渲染死循环）', 'The page blocked its own thread'],
  UI_FROZEN: ['主线程完全冻住（看门狗从 Worker 报告）', 'The page stopped answering'],
  CANVAS_RENDER_STORM: ['画板渲染次数异常（附节点/连线数）', 'Canvas re-rendered far too often'],
  UNHANDLED_REJECTION: ['剪辑任务异常结束', 'Workbench task failed'],
  REACT_ERROR: ['剪辑界面组件异常', 'Workbench component error'],
  SSE_ERROR: ['实时连接中断或正在重连', 'Live connection interrupted or reconnecting'],
  SSE_RECONNECTING: ['正在恢复实时连接', 'Reconnecting'],
  SSE_RECOVERED: ['实时连接已恢复', 'Reconnected'],
  SSE_RECOVERY_FAILED: ['实时连接未恢复，请先核对任务进度', 'Reconnect failed. Check task progress first.'],
  PREVIEW_FRAME_TIMEOUT: ['第一帧仍未绘制，可在预览区重试', 'First frame delayed. Retry in the viewer.'],
  PREVIEW_FRAME_RETRY: ['重新加载预览', 'Retrying preview'],
  PREVIEW_FRAME_RECOVERED: ['预览已恢复', 'Preview recovered'],
  MEDIA_PROBE_TIMEOUT: ['读取素材信息超时', 'Media check timed out'],
  MEDIA_PROBE_FAILED: ['无法读取素材信息', 'Media check failed'],
  MEDIA_WAVE_FAILED: ['无法读取音频波形', 'Waveform unavailable'],
  BOOT_RENDER_TIMEOUT: ['剪辑页面渲染超时', 'Workbench render timed out'],
  MEDIA_PROBE_MISSING: ['项目素材未找到', 'Project media not found'],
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
      type: 'button', title: label, 'aria-label': label, 'aria-haspopup': 'dialog', 'data-no996-host-logs': '', 'data-no996-footer-button': 'logs', onClick: () => store.open(),
    }, h('svg', { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      h('path', { d: 'M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM14 3v5h4M9 12h5m-5 4h5' })));
  }
  function Overlay() {
    const t = useLabels();
    const shown = React.useSyncExternalStore(store.subscribe, store.get);
    const traceId = React.useSyncExternalStore(store.subscribe, store.trace);
    const dialog = React.useRef(null);
    const [revision, refresh] = React.useReducer(n => n + 1, 0);
    const [state, setState] = React.useState({ busy: false, data: null, error: '' });
    const [copy, setCopy] = React.useState('');
    const [filter, setFilter] = React.useState('all');
    const [history, setHistory] = React.useState(false);
    const [query, setQuery] = React.useState('');
    React.useEffect(() => { if (shown) { setFilter('all'); setQuery(''); setHistory(false); } }, [shown, traceId]);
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
    const entries = data?.entries.filter(item => history || item.current !== false).sort((a,b) => Number(b.traceId === traceId && !!traceId) - Number(a.traceId === traceId && !!traceId));
    const report = data ? JSON.stringify({ ...data, entries }, null, 2) : '';
    const factors = { unconfigured: ['未配置市场地址','Market address not configured'], timeout: ['市场响应超时','Market request timed out'], transport: ['无法连接市场','Could not reach the market'], 'upstream-status': ['市场返回异常状态','Market returned an error status'], 'body-read': ['无法读取市场目录','Could not read the market catalog'], 'size-limit': ['目录超出大小限制','Catalog size limit exceeded'], 'invalid-json': ['市场响应不是 JSON','Market returned invalid JSON'], 'invalid-catalog': ['市场目录格式不兼容','Market catalog format is incompatible'] };
    const names = { error: t('错误', 'Error'), warn: t('警告', 'Warning'), info: t('信息', 'Info') };
    Object.assign(factors, {
      'media-rejected': ['服务无法解析此素材，请检查文件及其引用资源。', 'Could not process this file. Check its linked resources.'],
      'media-timeout': ['素材检查超时，可在项目中重试。', 'Media check timed out. Retry in the project.'],
      'media-http': ['素材服务返回错误。', 'Media service returned an error.'],
      'media-transport': ['未收到素材服务响应。', 'Media service did not respond.'],
    });
    const caption = item => Object.hasOwn(labels,item.code) ? t(...labels[item.code]) : t('剪辑诊断事件', 'Workbench event');
    const counts = (entries ?? []).reduce((out, item) => { if (item.level in names) out[item.level]++; return out; }, { error: 0, warn: 0, info: 0 });
    const needle = query.trim().toLowerCase();
    const shownEntries = (entries ?? []).filter(item => (filter === 'all' || item.level === filter) && (!needle || [caption(item), item.code, item.reason, item.channel, item.traceId, item.httpStatus, item.projectId].some(value => String(value ?? '').toLowerCase().includes(needle))));
    const button = (name, onClick, disabled = false, primary = false) => h('button', { type: 'button', 'data-action': primary ? 'primary' : '', onClick, disabled }, name);
    const stamp = timestamp => {
      const date = new Date(timestamp);
      return timestamp && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(date) : '—';
    };
    const status = copy === 'ok' ? t('已复制脱敏诊断。', 'Redacted report copied.') : busy ? t('正在读取宿主日志…', 'Reading host logs…') : '';
    return h('dialog', { ref: dialog, 'aria-labelledby': 'no996-logs-heading', 'data-no996-host-diagnostics': '', onCancel: event => { event.preventDefault(); store.close(); } },
      h('header', { 'data-log-head': '' },
        h('div', null, h('h2', { id: 'no996-logs-heading' }, title), h('p', null, t('查看最近的剪辑事件，不影响正在编辑的项目。', 'Review recent events without changing the project.'))),
        h('button', { type: 'button', 'data-log-close': '', 'aria-label': t('关闭', 'Close'), onClick: store.close }, h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', 'aria-hidden': true }, h('path', { d: 'm6 6 12 12M18 6 6 18', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' })))),
      h('div', { 'data-log-controls': '' },
        h('div', { 'data-log-filters': '', role: 'group', 'aria-label': t('日志级别', 'Event severity') }, ['all', 'error', 'warn', 'info'].map(level => h('button', { key: level, type: 'button', 'aria-pressed': filter === level, onClick: () => setFilter(level) }, level === 'all' ? t('全部', 'All') : names[level], ' ', level === 'all' ? entries?.length ?? 0 : counts[level]))),
        h('input', { type: 'search', 'aria-label': t('搜索诊断日志', 'Search events'), placeholder: t('搜索错误码、关键词或编号', 'Search keywords, codes or trace ID'), value: query, onChange: event => setQuery(event.target.value) })),
      h('section', { 'data-log-list': '', 'aria-label': t('最近事件', 'Recent events'), 'aria-busy': busy },
        error && h('p', { role: 'alert', 'data-log-state': '' }, t('暂时读不到宿主日志，请刷新重试。', 'Could not read host logs. Try refreshing.')),
        !busy && !error && !shownEntries.length && h('p', { 'data-log-state': '' }, entries?.length ? t('没有符合条件的记录。', 'No matching events.') : t('没有近期诊断记录。', 'No recent diagnostic records.')),
        shownEntries.map((item, index) => {
          const selected = Boolean(traceId && traceId === item.traceId);
          const fields = [[t('错误码','Code'), item.code], [t('原因','Reason'), item.reason === 'React #310' ? t('React #310：组件渲染时 Hook 数量增加', 'React #310: more hooks rendered') : item.reason], [t('记录版本','Recorded version'), item.pluginVersion || t('旧记录，版本未知','Unknown version')], [t('操作','Operation'), item.channel], [t('关联编号','Trace ID'), item.traceId], [t('状态','Status'), item.httpStatus && 'HTTP ' + item.httpStatus], [t('上游状态','Upstream status'), item.upstreamStatus && 'HTTP ' + item.upstreamStatus], [t('耗时','Time spent'), item.durationMs != null && item.durationMs + ' ms'], [t('阶段','Phase'), item.phase], [t('等待响应头','Response headers'), item.upstreamHeadersMs != null && item.upstreamHeadersMs + ' ms'], [t('项目','Project'), item.projectId], [t('原始时间','Timestamp'), item.ts]].filter(([, value]) => Boolean(value));
          return h('details', { key: [item.ts, item.code, item.traceId, index].join(':'), open: selected || undefined },
            h('summary', { 'data-level': item.level }, h('span', { 'data-log-badge': '' }, names[item.level] ?? names.info), h('span', { 'data-log-caption': '' }, caption(item), selected && h('small', null, t('本次问题', 'Selected issue'))), h('time', { dateTime: item.ts }, stamp(item.ts)), h('span', { 'aria-hidden': true, 'data-log-expand': '' }, '›')),
            item.mediaType && h('p', null, t('素材类型：', 'Media type: ') + item.mediaType),
            item.attempts != null && h('p', null, t('重连次数：', 'Reconnect attempts: ') + item.attempts),
            item.factor && Object.hasOwn(factors,item.factor) && h('p', { 'data-log-factor': '' }, t(...factors[item.factor])),
            h('dl', null, fields.map(([label, value]) => h('div', { key: label }, h('dt', null, label), h('dd', null, value)))));
        }),
        copy === 'manual' && h('textarea', { readOnly: true, rows: 5, 'aria-label': t('手动复制诊断', 'Copy report manually'), value: report, ref: element => { if (element) { element.focus(); element.select(); } } })),
      h('footer', null,
        h('div', { 'data-log-meta': '' }, status ? h('span', { role: 'status' }, status) : data && h('span', null, 'No996 ', data.pluginVersion, ' · ', !history || data.source === 'memory' ? t('本次运行记录', 'Current run only') : t('最近 24 小时', 'Last 24 hours'))),
        h('div', { 'data-log-actions': '' }, data?.source === 'recent' && button(history ? t('仅本次运行','Current run') : t('含历史记录','Include history'), () => { setHistory(!history); setCopy(''); }), button(t('刷新日志', 'Refresh'), refresh, busy), button(t('复制脱敏诊断', 'Copy redacted report'), async () => {
          try { await navigator.clipboard.writeText(report); setCopy('ok'); }
          catch { setCopy('manual'); }
        }, !report, true))));
  }
  return { FooterAction, Overlay };
}
