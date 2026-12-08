/**
 * The batch progress the person can always see: one chip over the editing area
 * and a small list behind it.
 *
 * It reads only, through the Host's own panel route, and it never starts a batch
 * from the browser — how many films to make is decided in the conversation. The
 * chip is absent until a batch exists, so a normal editing session looks exactly
 * as it did before.
 */

export const BATCH_STATE_LABELS = Object.freeze({
  queued: '排队中',
  making: '制作中',
  checking: '检查中',
  reviewable: '待你看',
  renderQueued: '开始导出',
  rendering: '导出中',
  delivered: '已交付',
  needsAttention: '需要你处理',
});

const STALLED = new Set(['needsAttention']);

/** What the chip says, and what its list shows, from the batches the Host returned. */
export function summarizeBatches(batches) {
  const list = Array.isArray(batches) ? batches.filter(batch => batch && typeof batch.batchId === 'string') : [];
  if (!list.length) return { count: 0, batches: [], done: 0, total: 0, stalled: 0, label: '' };
  let done = 0;
  let total = 0;
  let stalled = 0;
  for (const batch of list) {
    const works = Array.isArray(batch.works) ? batch.works : [];
    total += works.length;
    for (const work of works) {
      if (work?.state === 'delivered') done += 1;
      if (STALLED.has(work?.state)) stalled += 1;
    }
  }
  const latest = list[0];
  const latestWorks = Array.isArray(latest.works) ? latest.works : [];
  const latestDone = latestWorks.filter(work => work?.state === 'delivered').length;
  return {
    count: list.length,
    batches: list,
    done,
    total,
    stalled,
    label: `制片 ${latestDone}/${latestWorks.length}`,
  };
}

/** The plain sentence under a work: what happened, or what is happening. */
export function workDetail(work) {
  if (!work) return '';
  const state = BATCH_STATE_LABELS[work.state] ?? work.state ?? '';
  if (work.lastError?.message) return `${state}：${work.lastError.message}`;
  if (work.deliveryIds?.length) return `${state}（${work.deliveryIds.length} 个成片）`;
  return state;
}

export function createBatchPanel(React, { endpoint = '/api/no996-openfilm/batch', intervalMs = 20000, fetchImpl } = {}) {
  const h = React.createElement;
  const call = fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);

  return function BatchPanel(props) {
    const [batches, setBatches] = React.useState([]);
    const [error, setError] = React.useState('');
    const dialog = React.useRef(null);

    /** Open one work: the Host says which project and child, the page navigates. */
    const openWork = async (batchId, workId) => {
      if (!call) return;
      try {
        const response = await call(endpoint, {
          method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ action: 'open', batchId, workId }),
        });
        const value = await response.json().catch(() => null);
        if (!response?.ok || !value?.projectId) { setError(value?.message || '这条影片还没准备好'); return; }
        if (typeof props?.openWork === 'function') props.openWork({ projectId: value.projectId, childId: value.childId ?? null });
        dialog.current?.hidePopover?.();
      } catch {
        setError('打不开这条影片');
      }
    };

    React.useEffect(() => {
      if (!call) return undefined;
      let live = true;
      let timer = null;
      const load = async () => {
        try {
          const response = await call(endpoint, {
            method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ action: 'list' }),
          });
          if (!response?.ok) throw new Error(`HTTP ${response?.status ?? '?'}`);
          const value = await response.json();
          if (!live) return;
          setBatches(Array.isArray(value?.batches) ? value.batches : []);
          setError('');
        } catch {
          if (live) setError('读不到制片进度');
        }
      };
      void load();
      timer = setInterval(load, Math.max(5000, intervalMs));
      return () => { live = false; if (timer) clearInterval(timer); };
    }, []);

    const summary = summarizeBatches(batches);
    if (!summary.count) return null;

    const open = () => {
      const popup = dialog.current;
      if (!popup || typeof popup.showPopover !== 'function') return;
      if (popup.matches(':popover-open')) { popup.hidePopover(); return; }
      popup.showPopover();
    };

    return h(React.Fragment, null,
      h('button', {
        type: 'button', 'data-no996-batch-chip': '', onClick: open,
        style: { top: `${Math.max(8, Number(props?.insetTop) || 0) + 8}px` },
        title: error || `这次制片：${summary.done}/${summary.total} 个成片`,
        'aria-label': `制片进度 ${summary.label}`,
      }, h('span', { 'data-no996-batch-chip-label': '' }, summary.label),
      summary.stalled ? h('span', { 'data-no996-batch-chip-alert': '', title: `${summary.stalled} 条需要处理` }, '!') : null),
      h('div', { ref: dialog, popover: 'auto', 'data-no996-batch-list': '',
        'aria-label': '制片进度' },
      error ? h('p', { 'data-no996-batch-error': '', role: 'status' }, error) : null,
      ...summary.batches.map(batch => h('section', { key: batch.batchId, 'data-no996-batch': batch.batchId },
        h('header', { 'data-no996-batch-head': '' },
          h('span', null, batch.batchId.slice(0, 12)),
          h('small', null, batch.deliveryPolicy === 'reviewFirst' ? '先看草稿' : '自动交付')),
        ...(batch.works ?? []).map(work => h('div', { key: work.workId, 'data-no996-batch-work': work.state },
          h('span', { 'data-no996-batch-title': '' }, work.title ?? work.workId),
          h('small', { 'data-no996-batch-detail': '' }, workDetail(work)),
          work.state === 'queued'
            ? null
            : h('button', { type: 'button', 'data-no996-batch-open': work.workId, onClick: () => openWork(batch.batchId, work.workId) }, '打开'))),
      )),
      ));
  };
}

export const NO996_BATCH_CSS = `
[data-no996-batch-chip]{position:absolute;right:12px;z-index:40;display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;box-shadow:0 4px 14px color-mix(in srgb,CanvasText 16%,transparent)}
[data-no996-batch-chip]:hover{background:var(--dsw-alias-interactive-bg-hover)}
[data-no996-batch-chip]:focus-visible{outline:1px solid var(--dsw-alias-label-primary);outline-offset:2px}
[data-no996-batch-chip-alert]{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;border-radius:50%;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);font-size:10px;font-weight:600}
[data-no996-batch-list]{position:fixed;inset:auto;z-index:1100;margin:0;box-sizing:border-box;width:min(320px,calc(100vw - 24px));max-height:min(60vh,420px);overflow:auto;padding:8px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary);font-size:12px}
[data-no996-batch]{padding:6px 4px}
[data-no996-batch]+[data-no996-batch]{border-top:1px solid var(--dsw-alias-border-l1)}
[data-no996-batch-head]{display:flex;justify-content:space-between;gap:8px;color:var(--dsw-alias-label-secondary)}
[data-no996-batch-work]{display:flex;justify-content:space-between;gap:8px;padding:3px 0}
[data-no996-batch-title]{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-no996-batch-detail]{flex:none;color:var(--dsw-alias-label-secondary)}
[data-no996-batch-error]{margin:0 0 6px;color:var(--dsw-alias-brand-primary)}
`;

export function installBatchPanelStyle(doc) {
  if (doc.getElementById?.('no996-batch-style')) return () => {};
  const style = doc.createElement('style');
  style.id = 'no996-batch-style';
  style.textContent = NO996_BATCH_CSS;
  doc.head.append(style);
  return () => style.remove();
}
