import { areaBus } from '../host/area-bus.mjs';
import { requestBackendRestart, STUDIO_WAIT_SECONDS } from '../studio/restart-backend.mjs';

const icons = {
  account: ['M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2', 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'],
  sliders: ['M4 7h10', 'M18 7h2', 'M14 5v4', 'M4 17h6', 'M14 17h6', 'M10 15v4'],
  clapperboard: ['M3 10h18', 'M6 10V6l4 2 2-4 4 2V10', 'M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9', 'M8 14h3', 'M14 14h2'],
  refresh: ['M21 12a9 9 0 1 1-3-6.7', 'M21 4v5h-5'],
  settings: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z', 'M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.55V21a2 2 0 1 1-4 0v-.08A1.7 1.7 0 0 0 9 19.37a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.63 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.08A1.7 1.7 0 0 0 4.63 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.63a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.08A1.7 1.7 0 0 0 15 4.63a1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.37 9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.08a1.7 1.7 0 0 0-1.52 1Z'],
};
const iconOf = (h, name, size = 16) => h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, icons[name].map(d => h('path', { key: d, d })));
const command = (openStudio, action) => { areaBus.command(action); openStudio(); };

// All editing actions share the borrowed launcher row, never the workspace footer.
export function createEditingFooter(React, { openStudio, DiagnosticsButton }) {
  const h = React.createElement;
  const SettingsMenu = createStudioSettingsMenu(React, openStudio);
  return function EditingFooter({ wide, openSettings }) {
    const points = React.useSyncExternalStore(listener => areaBus.subscribe(event => { if (event.type === 'workbench') listener(); }), areaBus.points);
    const button = (name, label, onClick, content) => h('button', { type: 'button', 'aria-label': label, title: label, 'data-no996-footer-button': name, onClick }, iconOf(h, name), content);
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
    const [restartState, setRestartState] = React.useState(null);
    const restartDialog = React.useRef(null);
    const restarting = React.useRef(false);
    const restart = async () => {
      if (restarting.current) return;
      restarting.current = true;
      setRestartState({ busy: true });
      restartDialog.current?.showModal();
      try {
        const result = await requestBackendRestart();
        if (!restartDialog.current) return;
        if (result.ok) {
          restartDialog.current.close();
          setRestartState(null);
          command(openStudio, 'reload');
        } else setRestartState(result);
      } finally { restarting.current = false; }
    };
    const restartError = restartState?.code === 'RESTART_REQUIRED' ? '插件已更新，请完全退出 DSH 后重新打开。'
      : restartState?.code === 'RESTART_TIMEOUT' ? `${STUDIO_WAIT_SECONDS} 秒内未确认重启完成。后台可能仍在关闭，请勿反复重启。`
      : restartState?.code === 'RESTART_IN_PROGRESS' ? '后台仍在重启，请稍后再查看。'
      : '后台重启失败，剪辑页面未刷新。请查看诊断日志。';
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
    // The menu, in the order people reach for it. Every item says what it changes,
    // so nobody has to open it twice to find out. "Reload" is a page action: it
    // restarts the editing page, not the Host, and the page keeps the draft.
    const item = (iconName, label, hint, action) => h('button', { type: 'button',
      onClick: () => { menu.current.hidePopover(); action(); } },
      iconOf(h, iconName, 15),
      h('span', { 'data-no996-footer-item': '' }, h('span', { 'data-no996-footer-label': '' }, label), h('small', { 'data-no996-footer-hint': '' }, hint)));
    return h(React.Fragment, null,
      h('button', { ref: anchor, type: 'button', title: '设置与剪辑工具', 'aria-label': '设置与剪辑工具', 'aria-expanded': expanded, 'aria-controls': 'no996-settings-menu', 'data-no996-footer-button': 'gear', onClick: toggle }, iconOf(h, 'settings')),
      h('div', { ref: menu, id: 'no996-settings-menu', popover: 'auto', onToggle: event => setExpanded(event.newState === 'open'), 'data-no996-footer-menu': '', 'aria-label': '剪辑台菜单' },
        item('sliders', '剪辑工具设置', '字幕、轨道与导出参数', () => command(openStudio, 'settings')),
        item('clapperboard', '视频创作台设置', '显示、后台保留、账号与模型', () => openSettings('no996-openfilm')),
        item('refresh', '重启后台', '重启剪辑后台；请先保存未保存的编辑', () => { void restart(); }),
        item('refresh', '刷新剪辑台', '重新加载页面，不重启后台', () => command(openStudio, 'reload')),
        item('settings', 'DSH 设置', '工作区、外观与账号', () => openSettings()),
      ),
      h('dialog', { ref: restartDialog, 'data-no996-restart': '', 'aria-label': '剪辑后台重启',
        onCancel: event => { if (restarting.current) event.preventDefault(); },
      }, h('div', { role: 'status' },
        restartState?.busy && h('span', { 'data-no996-restart-spinner': '', 'aria-hidden': true }),
        h('strong', null, restartState?.busy ? '剪辑后台重启中…' : '未确认重启成功'),
        h('p', null, restartState?.busy ? `正在关闭并重新启动后台，最多等待 ${STUDIO_WAIT_SECONDS} 秒。` : restartError),
      ), !restartState?.busy && h('button', { type: 'button', onClick: () => restartDialog.current?.close() }, '关闭')),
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
  [data-no996-footer-menu]{position:fixed;inset:auto;z-index:1100;margin:0;box-sizing:border-box;width:232px;padding:4px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary);font-size:12px}
  [data-no996-footer-menu]>button{display:flex;width:100%;gap:8px;align-items:flex-start;text-align:left;padding:6px 8px}
  [data-no996-footer-menu]>button>svg{flex:none;margin-top:1px;color:var(--dsw-alias-label-secondary)}
  [data-no996-footer-item]{display:flex;min-width:0;flex-direction:column;gap:1px}
  [data-no996-footer-label]{color:var(--dsw-alias-label-primary)}
  [data-no996-footer-hint]{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.3}
  [data-no996-restart]{box-sizing:border-box;width:min(360px,calc(100% - 32px));padding:24px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary);text-align:center}
  [data-no996-restart]::backdrop{background:rgb(0 0 0 / .35)}
  [data-no996-restart] p{margin:8px 0;color:var(--dsw-alias-label-secondary)}
  [data-no996-restart-spinner]{display:block;width:24px;height:24px;margin:0 auto 12px;border:2px solid var(--dsw-alias-border-l1);border-top-color:currentColor;border-radius:50%;animation:no996-restart-spin .9s linear infinite}
  @keyframes no996-restart-spin{to{transform:rotate(360deg)}}
  @media(prefers-reduced-motion:reduce){[data-no996-restart-spinner]{animation:none}}
  `;
  doc.head.append(style);
  return () => style.remove();
}
