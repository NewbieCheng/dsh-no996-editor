/**
 * 「制片模式」按钮：输入框工具行里的一块紧凑控件，只在运行剪辑预设的会话出现。
 *
 * Protocol 2：
 * - 不拥有状态：Host `/api/no996-openfilm/film-mode` 是唯一真相；
 * - 切会话自增 epoch 并中止旧 GET；SET 携带 expectedRevision + operationId，
 *   晚到的旧会话回包被忽略，409 冲突自动同步最新视图并提示重选；
 * - 固定宽度标签，切换不引起邻近控件跳位；浮层随滚动/缩放重算锚点，关闭释放监听。
 */

const ICON = ['M3 10h18', 'M6 10V6l4 2 2-4 4 2V10', 'M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9', 'M8 14h3', 'M14 14h2'];

function makeOpId() {
  return `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createFilmModeControl(React) {
  const h = React.createElement;

  async function post(payload, signal) {
    const response = await fetch('/api/no996-openfilm/film-mode', {
      method: 'POST',
      credentials: 'same-origin',
      signal,
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => null);
    if (response.status === 409 && data) {
      return { conflict: true, data };
    }
    if (!response.ok || !data?.ok) {
      throw Object.assign(new Error(data?.code || `HTTP ${response.status}`), { code: data?.code || `HTTP_${response.status}` });
    }
    return { conflict: false, data };
  }

  return function FilmModeControl({ sessionId }) {
    const [data, setData] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState('');
    const [open, setOpen] = React.useState(false);
    const anchor = React.useRef(null);
    const menu = React.useRef(null);
    const epochRef = React.useRef(0);
    const activeSessionRef = React.useRef('');

    const positionMenu = React.useCallback(() => {
      const popup = menu.current;
      const rect = anchor.current?.getBoundingClientRect();
      if (!popup || !rect || !popup.matches?.(':popover-open')) return;
      const box = popup.getBoundingClientRect();
      const above = rect.top - box.height - 6;
      popup.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - box.width - 8))}px`;
      popup.style.top = `${Math.max(8, Math.min(above >= 8 ? above : rect.bottom + 6, window.innerHeight - box.height - 8))}px`;
    }, []);

    React.useEffect(() => {
      setData(null);
      if (typeof sessionId !== 'string' || !sessionId) return undefined;
      epochRef.current += 1;
      const myEpoch = epochRef.current;
      activeSessionRef.current = sessionId;
      setError('');
      setBusy(false);
      try { menu.current?.hidePopover?.(); } catch { /* ignore */ }
      const controller = new AbortController();

      post({ action: 'get', sessionId }, controller.signal)
        .then(({ data: value }) => {
          if (epochRef.current !== myEpoch || activeSessionRef.current !== sessionId) return;
          setData(value ? { ...value, sessionId } : null);
        })
        .catch(() => {
          if (controller.signal.aborted || epochRef.current !== myEpoch) return;
          setData({ ok: false, visible: false });
        });

      const onFocus = () => {
        if (epochRef.current !== myEpoch || activeSessionRef.current !== sessionId) return;
        post({ action: 'get', sessionId })
          .then(({ data: value }) => {
            if (epochRef.current !== myEpoch || activeSessionRef.current !== sessionId) return;
            setData(value ? { ...value, sessionId } : null);
          })
          .catch(() => {});
      };
      window.addEventListener('focus', onFocus);
      return () => {
        controller.abort();
        window.removeEventListener('focus', onFocus);
      };
    }, [sessionId]);

    React.useEffect(() => {
      if (!open) return undefined;
      positionMenu();
      const onRelayout = () => positionMenu();
      window.addEventListener('resize', onRelayout);
      window.addEventListener('scroll', onRelayout, true);
      return () => {
        window.removeEventListener('resize', onRelayout);
        window.removeEventListener('scroll', onRelayout, true);
      };
    }, [open, positionMenu]);

    const choose = React.useCallback(async (patch, closeAfter = false) => {
      if (busy || !sessionId) return;
      const myEpoch = epochRef.current;
      const targetSession = sessionId;
      const expectedRevision = typeof data?.state?.revision === 'string' ? data.state.revision : undefined;
      setBusy(true);
      setError('');
      try {
        const res = await post({
          action: 'set',
          sessionId: targetSession,
          ...patch,
          ...(expectedRevision ? { expectedRevision } : {}),
          operationId: makeOpId(),
        });
        if (epochRef.current !== myEpoch || activeSessionRef.current !== targetSession) return;
        if (res.conflict) {
          if (res.data?.latest) {
            setData((prev) => (prev ? { ...prev, state: res.data.latest } : prev));
          }
          setError('状态已在另一端更新，已同步最新值，请重选。');
          return;
        }
        setData(res.data ? { ...res.data, sessionId: targetSession } : null);
        if (closeAfter) {
          try { menu.current?.hidePopover?.(); } catch { /* ignore */ }
          anchor.current?.focus?.();
        }
      } catch {
        if (epochRef.current === myEpoch && activeSessionRef.current === targetSession) {
          setError('未保存 · 请重试');
        }
      } finally {
        if (epochRef.current === myEpoch && activeSessionRef.current === targetSession) {
          setBusy(false);
        }
      }
    }, [busy, sessionId, data?.state?.revision]);

    const toggle = () => {
      const popup = menu.current;
      if (!popup) return;
      if (popup.matches(':popover-open')) {
        popup.hidePopover();
        anchor.current?.focus?.();
        return;
      }
      popup.showPopover();
      positionMenu();
    };

    if (data?.sessionId !== sessionId || !data?.visible) return null; // 不是剪辑预设或切换了会话：不占任何空间
    const state = data.state ?? {};
    const currentChoice = state.choice || state.mode || 'auto';
    const options = Array.isArray(data.options) ? data.options : [];
    const bound = data.scope === 'bound' || data.scope === 'work' || data.scope === 'panel';

    return h(React.Fragment, null,
      h('button', {
        ref: anchor,
        type: 'button',
        className: 'no996-fm-trigger',
        'data-no996-film-mode': currentChoice,
        'data-no996-film-phase': state.effective || 'chat',
        title: `${state.label || '制片模式'}：${state.description || ''}`,
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        disabled: busy,
        onClick: toggle,
      },
        h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
          ICON.map(d => h('path', { key: d, d }))),
        h('span', { className: 'no996-fm-label' }, state.shortLabel || state.label || '自动'),
      ),
      h('div', {
        ref: menu,
        className: 'no996-fm-menu',
        popover: 'auto',
        role: 'menu',
        'aria-label': '制片模式',
        onToggle: (event) => {
          const isOpen = event.newState === 'open';
          setOpen(isOpen);
          if (!isOpen) anchor.current?.focus?.();
        },
        onKeyDown: (event) => {
          if (event.key === 'Escape') {
            try { menu.current?.hidePopover?.(); } catch { /* ignore */ }
            anchor.current?.focus?.();
          }
        },
      },
        error ? h('p', { className: 'no996-fm-error', role: 'alert' }, error) : null,
        options.map(option => h('button', {
          key: option.id,
          type: 'button',
          role: 'menuitemradio',
          'aria-checked': option.id === currentChoice ? 'true' : 'false',
          className: 'no996-fm-option',
          disabled: busy,
          onClick: () => void choose({ choice: option.id }, true),
        },
          h('span', { className: 'no996-fm-option-main' },
            h('span', { className: 'no996-fm-option-label' }, option.label),
            option.id === currentChoice ? h('span', { className: 'no996-fm-current' }, '当前') : null,
          ),
          h('span', { className: 'no996-fm-option-hint' }, option.description),
        )),
        h('label', { className: 'no996-fm-toggle' },
          h('input', {
            type: 'checkbox',
            checked: state.autoExport === true,
            disabled: busy,
            onChange: event => void choose({ autoExport: event.target.checked }, false),
          }),
          h('span', null, '完成后自动导出'),
        ),
        h('p', { className: 'no996-fm-note' },
          bound
            ? `已关联影片 · 当前阶段 ${state.effective || 'chat'} · 下次准备工具时生效`
            : '剪辑预设 · 未关联影片，打开影片项目后启用项目工具。',
        ),
      ),
    );
  };
}

export function installFilmModeStyle(doc) {
  const style = doc.createElement('style');
  style.textContent = `
  .no996-fm-trigger{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:28px;min-width:6.2em;max-width:7.5em;padding:0 8px;border:0;border-radius:var(--dsw-radius-sm,6px);background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:500;line-height:20px;white-space:nowrap;cursor:pointer;flex:none}
  .no996-fm-trigger:hover,.no996-fm-trigger[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
  .no996-fm-trigger:focus-visible{outline:1px solid var(--dsw-alias-label-primary);outline-offset:-2px}
  .no996-fm-trigger:disabled{opacity:.6;cursor:wait}
  .no996-fm-trigger>svg{flex:none}
  .no996-fm-label{overflow:hidden;text-overflow:ellipsis}
  @container (width<=560px){.no996-fm-label{display:none}.no996-fm-trigger{min-width:28px;padding:0 6px}}
  .no996-fm-menu{position:fixed;inset:auto;z-index:1100;margin:0;box-sizing:border-box;width:256px;padding:4px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-specific-menu,var(--dsw-alias-bg-overlay,#242428));color:var(--dsw-alias-label-primary);font-size:12px;box-shadow:var(--dsw-elevation-prominent);backdrop-filter:none}
  .no996-fm-error{margin:2px 4px 4px;padding:4px 6px;border-radius:6px;background:rgba(239,68,68,.12);color:var(--dsw-alias-label-primary);font-size:11px;line-height:1.35}
  .no996-fm-option{display:flex;width:100%;flex-direction:column;gap:1px;padding:6px 8px;border:0;border-radius:6px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
  .no996-fm-option:hover{background:var(--dsw-alias-interactive-bg-hover)}
  .no996-fm-option:focus-visible{outline:1px solid var(--dsw-alias-label-primary);outline-offset:-2px}
  .no996-fm-option-main{display:flex;align-items:center;gap:6px}
  .no996-fm-option-label{color:var(--dsw-alias-label-primary);font-size:13px}
  .no996-fm-current{padding:0 5px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover-solid,var(--dsw-alias-interactive-bg-hover));color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:16px}
  .no996-fm-option-hint{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.35}
  .no996-fm-toggle{display:flex;align-items:center;gap:8px;margin-top:2px;padding:6px 8px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:12px;cursor:pointer}
  .no996-fm-note{margin:0;padding:4px 8px 4px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.35}
  `;
  doc.head.append(style);
  return () => style.remove();
}
