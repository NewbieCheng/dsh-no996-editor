import { areaBus } from '../host/area-bus.mjs';

const icons = {
  account: ['M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2', 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'],
  settings: ['M4 6h16M4 12h16M4 18h16', 'M8 3v6M16 9v6M10 15v6'],
  logs: ['M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z', 'M14 3v5h4M9 12h5M9 16h5'],
  more: ['M5 12h.01M12 12h.01M19 12h.01'],
};

// The owner still controls geometry and Settings. On leaving the editing area
// the registration is disposed, restoring DSH's launcher and notification slot.
export function createEditingFooter(React, openStudio) {
  const h = React.createElement;
  return function EditingFooter({ wide, openSettings }) {
    const points = React.useSyncExternalStore(
      listener => areaBus.subscribe(event => { if (event.type === 'workbench') listener(); }),
      areaBus.points,
    );
    const more = React.useRef(null);
    const menu = React.useRef(null);
    const icon = name => h('svg', { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: name === 'more' ? 3 : 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, icons[name].map(d => h('path', { key: d, d })));
    const studio = action => { areaBus.command(action); openStudio(); };
    const button = (name, label, onClick, content = null, ref = undefined) => h('button', { ref, type: 'button', 'aria-label': label, title: label, 'data-no996-footer-button': name, onClick }, icon(name), content);
    const toggleMore = () => {
      const element = menu.current;
      if (!element) return;
      const anchor = more.current?.getBoundingClientRect();
      if (anchor) { element.style.left = `${Math.max(8, anchor.right - 172)}px`; element.style.bottom = `${window.innerHeight - anchor.top + 6}px`; }
      if (typeof element.togglePopover === 'function') element.togglePopover();
      else element.hidden = !element.hidden;
    };
    const item = (label, action) => h('button', { type: 'button', onClick: () => { if (typeof menu.current?.hidePopover === 'function') menu.current.hidePopover(); else if (menu.current) menu.current.hidden = true; action(); } }, label);
    return h('div', { 'data-no996-account-footer': wide ? 'wide' : 'rail' },
      button('account', '创作账号', () => studio('account'), wide ? h('span', { 'data-no996-account-label': '' }, '创作账号', points === null ? null : h('small', { title: '可用积分' }, new Intl.NumberFormat('zh-CN').format(points))) : null),
      wide && button('settings', '剪辑设置', () => studio('settings')),
      wide && button('logs', '诊断日志', () => studio('diagnostics')),
      button('more', '更多剪辑台操作', toggleMore, null, more),
      h('div', { ref: menu, popover: 'auto', 'data-no996-footer-menu': '', 'aria-label': '剪辑台操作' },
        !wide && item('剪辑设置', () => studio('settings')),
        !wide && item('诊断日志', () => studio('diagnostics')),
        item('重新加载剪辑台…', () => studio('reload')),
        item('DSH 设置', () => openSettings?.()),
      ),
    );
  };
}

export function installEditingFooterStyle(doc) {
  const style = doc.createElement('style');
  style.textContent = `
  [data-no996-account-footer]{width:100%;min-width:0;display:flex;align-items:center;gap:2px;color:var(--dsw-alias-label-primary)}
  [data-no996-account-footer=rail]{flex-direction:column}
  [data-no996-footer-button],[data-no996-footer-menu]>button{border:0;border-radius:6px;background:none;color:inherit;font:inherit;cursor:pointer}
  [data-no996-footer-button]{display:inline-flex;flex:none;align-items:center;justify-content:center;gap:6px;width:28px;height:30px;padding:0;color:var(--dsw-alias-label-secondary)}
  [data-no996-account-footer=wide]>[data-no996-footer-button=account]{width:auto;min-width:0;flex:1;justify-content:flex-start;padding:0 4px;color:inherit}
  [data-no996-account-label]{display:flex;min-width:0;gap:5px;align-items:center;font-size:12px;white-space:nowrap;overflow:hidden}
  [data-no996-account-label]>small{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
  [data-no996-footer-button]:hover,[data-no996-footer-menu]>button:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
  [data-no996-footer-button]:focus-visible,[data-no996-footer-menu]>button:focus-visible{outline:1px solid var(--dsw-alias-label-primary);outline-offset:-2px}
  [data-no996-footer-menu]{position:fixed;inset:auto;z-index:1100;margin:0;width:172px;padding:4px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary);font-size:12px}
  [data-no996-footer-menu]>button{display:block;width:100%;text-align:left;padding:7px 9px}
  `;
  doc.head.append(style);
  return () => style.remove();
}
