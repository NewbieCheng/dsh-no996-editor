/**
 * 「制片模式」按钮：输入框工具行里的一块紧凑控件，只在运行剪辑预设的会话出现。
 *
 * 它不拥有状态：Host 的 `/api/no996-openfilm/film-mode` 是唯一真相（会话级、
 * 可持久、模型每步都读它）。这里只做三件事：问一次当前状态、画出来、把一次
 * 选择写回去。预设判定也交给 Host —— 页面的过期状态不能决定谁能切模式。
 *
 * 座位是公开列表槽 `conversation.input.left`（追加，不替换任何官方控件），
 * owner 会传入 sessionId；没有该槽的宿主不会渲染任何东西，也不会报错。
 */

const ICON = ['M3 10h18', 'M6 10V6l4 2 2-4 4 2V10', 'M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9', 'M8 14h3', 'M14 14h2'];

export function createFilmModeControl(React) {
  const h = React.createElement;

  async function post(payload) {
    const response = await fetch('/api/no996-openfilm/film-mode', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) throw new Error(data?.code || `HTTP ${response.status}`);
    return data;
  }

  return function FilmModeControl({ sessionId }) {
    const [data, setData] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [open, setOpen] = React.useState(false);
    const anchor = React.useRef(null);
    const menu = React.useRef(null);

    React.useEffect(() => {
      if (typeof sessionId !== 'string' || !sessionId) return undefined;
      let live = true;
      post({ action: 'get', sessionId })
        .then(value => { if (live) setData(value); })
        .catch(() => { if (live) setData({ ok: false, visible: false }); });
      return () => { live = false; };
    }, [sessionId]);

    const choose = React.useCallback(async (patch) => {
      if (busy) return;
      setBusy(true);
      try {
        const next = await post({ action: 'set', sessionId, ...patch });
        setData(next);
      } catch { /* keep the old label; the next open retries */ }
      finally { setBusy(false); }
    }, [busy, sessionId]);

    const toggle = () => {
      const popup = menu.current;
      if (!popup) return;
      if (popup.matches(':popover-open')) { popup.hidePopover(); return; }
      const rect = anchor.current?.getBoundingClientRect();
      popup.showPopover();
      if (!rect) return;
      const box = popup.getBoundingClientRect();
      const above = rect.top - box.height - 6;
      popup.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - box.width - 8))}px`;
      popup.style.top = `${Math.max(8, Math.min(above >= 8 ? above : rect.bottom + 6, window.innerHeight - box.height - 8))}px`;
    };

    if (!data?.visible) return null; // 不是剪辑预设：这块位置什么都不占
    const state = data.state ?? {};
    const options = Array.isArray(data.options) ? data.options : [];
    const tools = data.tools ?? {};

    return h(React.Fragment, null,
      h('button', {
        ref: anchor, type: 'button', className: 'no996-fm-trigger', 'data-no996-film-mode': state.mode || '',
        title: `${state.label || '制片模式'}：${state.description || ''}`,
        'aria-haspopup': 'menu', 'aria-expanded': open, onClick: toggle,
      },
        h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
          ICON.map(d => h('path', { key: d, d }))),
        h('span', { className: 'no996-fm-label' }, state.shortLabel || state.label || '制片模式'),
      ),
      h('div', {
        ref: menu, className: 'no996-fm-menu', popover: 'auto', role: 'menu', 'aria-label': '制片模式',
        onToggle: event => setOpen(event.newState === 'open'),
      },
        options.map(option => h('button', {
          key: option.id, type: 'button', role: 'menuitemradio',
          'aria-checked': option.id === state.mode ? 'true' : 'false',
          className: 'no996-fm-option', disabled: busy,
          onClick: () => { menu.current?.hidePopover?.(); void choose({ mode: option.id }); },
        },
          h('span', { className: 'no996-fm-option-main' },
            h('span', { className: 'no996-fm-option-label' }, option.label),
            option.id === state.mode ? h('span', { className: 'no996-fm-current' }, '当前') : null,
          ),
          h('span', { className: 'no996-fm-option-hint' }, option.description),
        )),
        h('label', { className: 'no996-fm-toggle' },
          h('input', {
            type: 'checkbox', checked: state.autoExport === true, disabled: busy,
            onChange: event => void choose({ autoExport: event.target.checked }),
          }),
          h('span', null, '完成后自动导出'),
        ),
        h('p', { className: 'no996-fm-note' },
          data.scope === 'panel'
            ? `本轮发送 ${tools.visible ?? 0} / 共 ${tools.total ?? 0} 个剪辑工具`
            /* 原生会话里这些工具还没注册（要绑影片项目），报个 14/23 是在报它没有的东西 */
            : '剪辑工具随剪辑区项目启用',
        ),
      ),
    );
  };
}

export function installFilmModeStyle(doc) {
  const style = doc.createElement('style');
  style.textContent = `
  .no996-fm-trigger{display:inline-flex;align-items:center;gap:6px;height:28px;max-width:200px;padding:0 8px;border:0;border-radius:var(--dsw-radius-sm,6px);background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:500;line-height:20px;white-space:nowrap;cursor:pointer}
  .no996-fm-trigger:hover,.no996-fm-trigger[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
  .no996-fm-trigger:focus-visible{outline:1px solid var(--dsw-alias-label-primary);outline-offset:-2px}
  .no996-fm-trigger>svg{flex:none}
  .no996-fm-label{overflow:hidden;text-overflow:ellipsis}
  @container (width<=560px){.no996-fm-label{display:none}.no996-fm-trigger{padding:0 6px}}
  .no996-fm-menu{position:fixed;inset:auto;z-index:1100;margin:0;box-sizing:border-box;width:248px;padding:4px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-specific-menu,var(--dsw-alias-bg-overlay,#242428));color:var(--dsw-alias-label-primary);font-size:12px;box-shadow:var(--dsw-elevation-prominent);backdrop-filter:none}
  .no996-fm-option{display:flex;width:100%;flex-direction:column;gap:1px;padding:6px 8px;border:0;border-radius:6px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
  .no996-fm-option:hover{background:var(--dsw-alias-interactive-bg-hover)}
  .no996-fm-option:focus-visible{outline:1px solid var(--dsw-alias-label-primary);outline-offset:-2px}
  .no996-fm-option-main{display:flex;align-items:center;gap:6px}
  .no996-fm-option-label{color:var(--dsw-alias-label-primary);font-size:13px}
  .no996-fm-current{padding:0 5px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover-solid,var(--dsw-alias-interactive-bg-hover));color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:16px}
  .no996-fm-option-hint{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.35}
  .no996-fm-toggle{display:flex;align-items:center;gap:8px;margin-top:2px;padding:6px 8px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:12px;cursor:pointer}
  .no996-fm-note{margin:0;padding:2px 8px 4px;color:var(--dsw-alias-label-tertiary);font-size:11px}
  `;
  doc.head.append(style);
  return () => style.remove();
}
