import { areaBus } from '../host/area-bus.mjs';

const icons = {
  account: ['M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2', 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'],
  settings: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z', 'M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.55V21a2 2 0 1 1-4 0v-.08A1.7 1.7 0 0 0 9 19.37a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.63 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.08A1.7 1.7 0 0 0 4.63 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.63a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.08A1.7 1.7 0 0 0 15 4.63a1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.37 9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.08a1.7 1.7 0 0 0-1.52 1Z'],
};
const icon = (h, name) => h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, icons[name].map(d => h('path', { key: d, d })));
const command = (openStudio, action) => { areaBus.command(action); openStudio(); };

// All editing actions share the borrowed launcher row, never the workspace footer.
export function createEditingFooter(React, { openStudio, DiagnosticsButton }) {
  const h = React.createElement;
  const SettingsMenu = createStudioSettingsMenu(React, openStudio);
  return function EditingFooter({ wide, openSettings }) {
    const points = React.useSyncExternalStore(listener => areaBus.subscribe(event => { if (event.type === 'workbench') listener(); }), areaBus.points);
    const button = (name, label, onClick, content) => h('button', { type: 'button', 'aria-label': label, title: label, 'data-no996-footer-button': name, onClick }, icon(h, name), content);
    return h('div', { 'data-no996-account-footer': wide ? 'wide' : 'rail' },
      button('account', '创作账号', () => command(openStudio, 'account'), wide && h('span', { 'data-no996-account-label': '' }, '创作账号', points === null ? null : h('small', { title: '可用积分' }, new Intl.NumberFormat('zh-CN').format(points)))),
      h(SettingsMenu, { openSettings }),
      h(DiagnosticsButton),
    );
  };
}

function createStudioSettingsMenu(React, openStudio) {
  const h = React.createElement;
  return function StudioSettingsMenu({ openSettings }) {
    const anchor = React.useRef(null);
    const menu = React.useRef(null);
    const [expanded, setExpanded] = React.useState(false);
    const toggle = () => {
      const popup = menu.current;
      if (popup.matches(':popover-open')) { popup.hidePopover(); return; }
      const rect = anchor.current.getBoundingClientRect();
      popup.showPopover();
      const { width, height } = popup.getBoundingClientRect();
      const above = rect.top - height - 6;
      const top = above >= 8 ? above : rect.bottom + 6;
      popup.style.left = `${Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))}px`;
      popup.style.top = `${Math.max(8, Math.min(top, window.innerHeight - height - 8))}px`;
    };
    const item = (label, action) => h('button', { type: 'button', onClick: () => { menu.current.hidePopover(); action(); } }, label);
    return h(React.Fragment, null,
      h('button', { ref: anchor, type: 'button', title: '视频创作台设置', 'aria-label': '视频创作台设置', 'aria-expanded': expanded, 'aria-controls': 'no996-settings-menu', 'data-no996-footer-button': 'gear', onClick: toggle }, icon(h, 'settings')),
      h('div', { ref: menu, id: 'no996-settings-menu', popover: 'auto', onToggle: event => setExpanded(event.newState === 'open'), 'data-no996-footer-menu': '', 'aria-label': '视频创作台菜单' },
        item('视频创作台设置', () => openSettings('no996-openfilm')),
        item('剪辑工具设置', () => command(openStudio, 'settings')),
        item('重新加载剪辑台…', () => command(openStudio, 'reload')),
        item('DSH 设置', () => openSettings()),
      ),
    );
  };
}

export function installEditingFooterStyle(doc) {
  const style = doc.createElement('style');
  style.textContent = `
  [data-no996-account-footer]{width:100%;min-width:0;display:flex;align-items:center;gap:2px;color:var(--dsw-alias-label-primary)}
  [data-no996-account-footer=rail]{gap:0;justify-content:space-between}
  [data-no996-account-footer=rail]>[data-no996-footer-button]{flex:1 1 0;min-width:0;width:auto}
  [data-no996-account-footer=rail]>[data-no996-footer-button] svg{width:13px;height:13px}
  [data-no996-footer-button],[data-no996-footer-menu]>button{border:0;border-radius:6px;background:none;color:inherit;font:inherit;cursor:pointer}
  [data-no996-footer-button]{display:inline-flex;flex:none;align-items:center;justify-content:center;gap:6px;width:28px;height:30px;padding:0;color:var(--dsw-alias-label-secondary)}
  [data-no996-account-footer=wide]>[data-no996-footer-button=account]{width:auto;min-width:0;flex:1;justify-content:flex-start;padding:0 4px;color:inherit}
  [data-no996-account-label]{display:flex;min-width:0;gap:5px;align-items:center;font-size:12px;white-space:nowrap;overflow:hidden}
  [data-no996-account-label]>small{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
  [data-no996-footer-button]:hover,[data-no996-footer-menu]>button:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
  [data-no996-footer-button]:focus-visible,[data-no996-footer-menu]>button:focus-visible{outline:1px solid var(--dsw-alias-label-primary);outline-offset:-2px}
  [data-no996-footer-menu]{position:fixed;inset:auto;z-index:1100;margin:0;box-sizing:border-box;width:184px;padding:4px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary);font-size:12px}
  [data-no996-footer-menu]>button{display:block;width:100%;text-align:left;padding:7px 9px}
  `;
  doc.head.append(style);
  return () => style.remove();
}
