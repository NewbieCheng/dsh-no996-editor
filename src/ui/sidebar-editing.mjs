// The sidebar's Workspace header, turned into a two-way switch:
//
//   工作区（带下拉）  ──▶  工作区（默认，DSH 自己的列表）
//                 剪辑区（本项目绑定的剪辑会话）
//
// This is a narrow B2 injection, not a replacement of the shipped Workspace
// browser: it finds the section label by its text and by its parent (which holds
// the search input and the filter/add buttons), hides only that label, and puts
// a button in its place. In the editing area the shipped search field filters
// our list, the shipped list is hidden behind ours, and only the search button
// stays in the header: the view-options and add-workspace buttons step aside,
// with the view options moved into each folder row's more menu. Choosing the
// workspace area restores everything.
//
// Folder rows mirror DSH's own workspace rows: the folder glyph holds the one
// leading 16px slot and swaps to a chevron while the row is hovered, so the
// caret never occupies a second column.
//
// React re-renders this header (the label flips between "工作区" and "会话"), so
// every pass starts by removing all previously injected nodes. That is what
// keeps one trigger and one list: a stale trigger left in place is what made the
// header read "素材剪辑区 / 工作区" twice in 0.13.2.

import { areaBus } from '../host/area-bus.mjs';
import { filterEditing, matchRange, projectDisplayTitle, sessionDisplayTitle } from '../project/editing-filter.mjs';

const SWITCH = 'data-no996-workspace-switch';
const SWITCH_HOST = 'data-no996-switch-host';
const TOAST = 'data-no996-toast';
const POPOVER = 'data-no996-workspace-popover';
const LIST = 'data-no996-editing-list';
const VIEW_MENU = 'data-no996-view-menu';
const ROW_MENU = 'data-no996-row-menu';
const MODAL = 'data-no996-modal';
const STYLE = 'data-no996-editing-style';
const MODE_KEY = 'no996.openfilm.sidebarMode';
// V2 drops the old persisted "show archived" choice: archived conversations are
// hidden from the editing list by default, like native workspace removal.
const VIEW_KEY = 'no996.openfilm.editingViewV2';
const LABELS = new Set(['工作区', '会话']);
const PANEL_LABELS = new Set(['视频创作台', '视频创作', 'Video Workbench', 'Video studio']);
/** The editing area's name in the switch, its popover and its aria labels. */
export const EDITING_LABEL = '剪辑区';

const text = value => (typeof value === 'string' ? value.trim() : '');
const isId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(value);

/** Static inline icons (Lucide geometry, ISC). User text is never interpolated here. */
const ICONS = {
  chevron: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  folderPlus: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10v7M8.5 13.5h7"/>',
  folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/>',
  more: '<circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9A2 2 0 0 1 15 10.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  folderOpen: '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  pencil: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
  archive: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
  restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v6h6"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M21 14v7H3V3h7"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/>',
  eraser: '<path d="m7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="m9 10 6 6M15 10l-6 6"/>',
  sliders: '<path d="M4 8h10M18 8h2M4 16h4M12 16h8"/><circle cx="16" cy="8" r="2"/><circle cx="10" cy="16" r="2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  type: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
  dot: '<circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  clapper: '<path d="M20.2 6 3 11l-.9-2.4a2 2 0 0 1 1.3-2.5l13.5-4a2 2 0 0 1 2.5 1.3Z"/><path d="m6.2 5.3 3.1 3.9"/><path d="m12.4 3.4 3.1 4"/><path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  spinner: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
};


/** The Workspace header: a label whose parent also holds the search input and the
 *  filter/add buttons. Matching on structure keeps us off hashed CSS classes. */
function findHeader(doc) {
  const labelOk = span => LABELS.has(text(span.textContent));
  const usable = header => Boolean(header && header.querySelector('input') && header.querySelectorAll('button').length >= 2);
  /* 松条件会把某条会话行也当成"头部"：那样它会被加上约 60px 左内边距，并在最左侧
     留下一个孤立的小方块（侧栏里那个错位角标）。真正的头部一定带搜索框。 */
  const looksSearch = header => {
    const input = header?.querySelector('input');
    if (!input) return false;
    const type = (input.getAttribute('type') || '').toLowerCase();
    const role = (input.getAttribute('role') || '').toLowerCase();
    const hint = `${input.getAttribute('placeholder') || ''} ${input.getAttribute('aria-label') || ''}`;
    return type === 'search' || role === 'searchbox' || /搜索|search|筛选|filter/i.test(hint);
  };
  const usableStrict = header => usable(header) && looksSearch(header);
  const actionsOf = header => [...header.children].filter(element => element.tagName === 'DIV' && !element.hasAttribute('data-no996-editing-tools') && !element.querySelector('input')).pop() ?? null;

  // Pass 1: a header this script already occupied. The label is the fragile part —
  // it changes with the section, and React may replace the span — so the marker has
  // to outlive it. Kept while the header is lost; removed only on a real uninstall.
  for (const header of doc.querySelectorAll(`[${SWITCH_HOST}]`)) {
    if (!usable(header)) continue;
    const span = [...header.querySelectorAll('span')].find(labelOk) ?? null;
    return { span, header, input: header.querySelector('input'), actions: actionsOf(header) };
  }
  // Pass 2: the shipped section label (first install, or a header rebuilt from scratch).
  // 先按"像头部"严格匹配（必须带搜索框）；严格匹配不到，才退回原来的宽松条件，
  // 这样既不会把会话行当成头部，也不会在新版布局上完全找不到。
  for (const strict of [true, false]) {
    for (const span of doc.querySelectorAll('span')) {
      if (!labelOk(span)) continue;
      const header = span.parentElement;
      if (!(strict ? usableStrict(header) : usable(header))) continue;
      // 会话列表里的东西永远不是头部：宁可这次不挂，也不把行推开。
      if (header.closest?.(`[${LIST}]`)) continue;
      return { span, header, input: header.querySelector('input'), actions: actionsOf(header) };
    }
  }
  return null;
}

function findPanelEntry(doc) {
  for (const element of doc.querySelectorAll('button, [role="button"], a')) {
    if (PANEL_LABELS.has(text(element.textContent))) return element;
  }
  return null;
}

function readView(doc) {
  try {
    const value = JSON.parse(doc.defaultView?.localStorage?.getItem(VIEW_KEY) ?? 'null');
    if (!value || typeof value !== 'object') return { sort: 'recent', archived: false, path: true };
    return {
      sort: value.sort === 'name' ? 'name' : 'recent',
      archived: value.archived === true,
      path: value.path !== false,
    };
  } catch { return { sort: 'recent', archived: false, path: true }; }
}

export function installWorkspaceSwitch({ document: doc, fetchSessions, openStudio } = {}) {
  if (!doc || typeof doc.createElement !== 'function') return () => {};
  let mode = 'workspaces';
  // Always start DSH in the native 工作区 slot; clear any legacy persisted mode
  // so restarting DSH or reloading the plugin never lands in 剪辑区 unasked.
  try { doc.defaultView?.localStorage?.removeItem(MODE_KEY); } catch { /* private mode */ }
  let view = readView(doc);
  let query = '';
  let projects = [];
  const collapsed = new Set();
  const expanded = new Set();
  let mounted = null;
  let trigger = null;
  let list = null;
  let studioTools = null;
  let sidebarDataReady = false;
  let popover = null;
  let loading = null;
  let disposed = false;
  let observer = null;
  let hidden = [];
  let style = null;
  let onDocumentClick = null;
  let onSearch = null;
  let closeMenuListeners = null;
  let closeSwitcherListeners = null;
  let stopSearchWatch = null;

  /** One inline stroke icon; sized by the caller so rows and menus align. */
  const icon = (name, size = 16) => {
    const span = doc.createElement('span');
    span.className = 'n996-icon';
    span.setAttribute('aria-hidden', 'true');
    span.style.cssText = `display:inline-flex;flex:none;align-items:center;justify-content:center;width:${size}px;height:${size}px;`;
    span.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ''}</svg>`;
    return span;
  };

  const postJson = async (path, body) => {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      // The Host answers failures with a short code; keep it so the dialog can
      // say why instead of a bare HTTP number.
      const detail = await response.text().catch(() => '');
      const error = new Error(detail || `HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return response.json().catch(() => ({}));
  };

  /** Copy plain text through the native clipboard, with a selection fallback. */
  const copyText = async (value, what) => {
    const input = typeof value === 'string' ? value : '';
    if (!input) { toast(`没有可复制的${what}。`); return false; }
    let ok = false;
    try {
      if (doc.defaultView?.navigator?.clipboard?.writeText) {
        await doc.defaultView.navigator.clipboard.writeText(input);
        ok = true;
      }
    } catch { /* permission/insecure context: fall back below */ }
    if (!ok) {
      try {
        const area = doc.createElement('textarea');
        area.value = input;
        area.setAttribute('readonly', '');
        area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
        doc.body.append(area);
        area.select?.();
        ok = doc.execCommand?.('copy') === true;
        area.remove();
      } catch { ok = false; }
    }
    toast(ok ? `已复制${what}。` : `复制失败，请手动复制：${input}`);
    return ok;
  };

  // Page-side diagnostics go through the enum-only client-log route: a lost switch
  // must leave evidence, and the next occurrence should not need another guess.
  const pageLog = (event, detail) => {
    try {
      void fetch('/api/no996-openfilm/client-log', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event, ...(typeof detail === 'string' && detail ? { detail: detail.slice(0, 40) } : {}) }),
      }).catch(() => {});
    } catch { /* logging never breaks the list */ }
  };

  const restoreHidden = () => {
    for (const node of hidden) { try { node.style.display = ''; } catch { /* gone */ } }
    hidden = [];
  };

  const closePopover = () => {
    closeSwitcherListeners?.();
    closeSwitcherListeners = null;
    if (popover) { popover.remove(); popover = null; }
    trigger?.classList.remove('n996-open');
    trigger?.setAttribute('aria-expanded', 'false');
  };

  const closeMenus = () => {
    closeMenuListeners?.();
    closeMenuListeners = null;
    for (const node of doc.querySelectorAll(`[${VIEW_MENU}], [${ROW_MENU}], [${MODAL}]`)) node.remove();
  };

  /** Remove every injected node and undo every hide. Idempotent and cheap. */
  const cleanup = () => {
    stopSearchWatch?.();
    stopSearchWatch = null;
    stopRetry();
    lostReason = ''; lostTicks = 0;
    if (pollTimer !== null) {
      doc.defaultView?.clearInterval?.(pollTimer);
      doc.defaultView?.removeEventListener?.('focus', onVisibleRefresh);
      doc.removeEventListener?.('visibilitychange', onVisibleRefresh);
      pollTimer = null;
    }
    closePopover();
    closeMenus();
    sidebarDataReady = false;
    areaBus.setSidebarMounted(false);
    studioTools?.remove();
    studioTools = null;
    // MODAL：对话框若在侧栏卸载/重建时还开着，整屏遮罩会留在窗口上（黑屏）。
    // 收尾时一律移除，宁可关掉一个对话框，也不留一层盖住整个界面。
    for (const node of doc.querySelectorAll(`[${SWITCH}], [${POPOVER}], [${LIST}], [${MODAL}], [${VIEW_MENU}], [${ROW_MENU}], [${STYLE}], [${TOAST}]`)) node.remove();
    restoreHidden();
    if (mounted?.span) mounted.span.style.display = '';
    if (mounted?.header) {
      mounted.header.removeAttribute('data-no996-editing');
      mounted.header.removeAttribute(SWITCH_HOST);
      mounted.header.removeAttribute('data-no996-search-open');
      mounted.header.style.removeProperty('--n996-switch-w');
    }
    if (mounted?.header && onSearch) { try { mounted.header.removeEventListener('input', onSearch, true); } catch { /* gone */ } }
    if (onDocumentClick) { try { doc.removeEventListener('click', onDocumentClick, true); } catch { /* gone */ } }
    trigger = null; list = null; mounted = null; style = null; onSearch = null; onDocumentClick = null;
  };

  /** Rules that keep the header readable while the shipped search expands. */
  const ensureStyle = () => {
    if (style?.isConnected) return;
    style = doc.createElement('style');
    style.setAttribute(STYLE, '');
    style.textContent = [
      '[data-no996-switch-host][data-no996-search-open] [data-no996-editing-tools],[data-no996-editing]:has(input:focus) [data-no996-editing-tools]{display:none}',
      '[data-no996-editing] [data-no996-workspace-switch]{flex:none!important;min-width:max-content!important}',
      '[data-no996-editing] [class*="_searchSlot"]{min-width:0!important}',
      '[data-no996-editing-tools]{display:none;flex:none;align-items:center;gap:1px;margin-inline-start:2px}',
      '[data-no996-editing]:not([data-no996-search-open]) [data-no996-editing-tools]{display:flex}',
      '[data-no996-editing-tools]>button{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '[data-no996-editing-tools]>button:hover,[data-no996-editing-tools]>button[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '[data-no996-editing-tools]>button:focus-visible{outline:1px solid var(--dsw-alias-label-primary);outline-offset:-2px}',
      // One leading slot per folder row: folder at rest, chevron on hover.
      '[data-no996-editing-list] .n996-folder,.n996-folder{display:inline-flex;flex:none;align-items:center;justify-content:center;width:16px;height:16px;color:var(--dsw-alias-label-secondary, currentColor)}',
      '[data-no996-editing-list] .n996-chevron,.n996-chevron{display:none;flex:none;align-items:center;justify-content:center;width:16px;height:16px;opacity:.62;transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .12s ease}',
      '[data-no996-editing-list] .n996-folder-toggle:hover .n996-folder,.n996-folder-toggle:hover .n996-folder{display:none}',
      '[data-no996-editing-list] .n996-folder-toggle:hover .n996-chevron,.n996-folder-toggle:hover .n996-chevron{display:inline-flex}',
      '[data-no996-editing-list] .n996-folder-toggle,.n996-folder-toggle{transition:background-color .12s ease}',
      '[data-no996-editing-list] .n996-row-open{transition:background-color .12s ease}',
      '[data-no996-editing-list] .n996-row-action{transition:opacity .12s ease,background-color .12s ease}',
      '[data-no996-workspace-switch]{transition:background-color .12s ease,color .12s ease}',
      '[data-no996-workspace-switch] .n996-trigger-chevron{transition:transform .16s cubic-bezier(.2,.8,.2,1)}',
      '[data-no996-workspace-switch].n996-open .n996-trigger-chevron{transform:rotate(180deg)}',
      // Reserve a fixed slot for the mode switch: the switch floats over the
      // header's left edge and the header starts its content after it, so an
      // expanding search cannot cover it.
      '[data-no996-switch-host]{position:relative!important;padding-left:calc(4px + var(--n996-switch-w, 56px))!important}',
      '[data-no996-switch-host] [data-no996-workspace-switch]{position:absolute;left:4px;top:50%;transform:translateY(-50%);z-index:2}',
      // Menus and dialogs arrive in place instead of flashing: one short,
      // top-anchored rise; no bounce, no per-item cascade.
      '@keyframes n996-rise{from{opacity:0;transform:translateY(-4px) scale(.985)}to{opacity:1;transform:none}}',
      '@keyframes n996-fade{from{opacity:0}to{opacity:1}}',
      '@keyframes n996-pop{from{opacity:0;transform:translateY(6px) scale(.985)}to{opacity:1;transform:none}}',
      '@keyframes n996-toast{from{opacity:0;transform:translate(-50%,10px)}to{opacity:1;transform:translate(-50%,0)}}',
      '@keyframes n996-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}',
      '[data-no996-running-spinner]{display:inline-flex;flex:none;align-items:center;justify-content:center;width:14px;height:14px;color:var(--dsw-alias-brand-primary,var(--accent,#ff6400))}',
      '[data-no996-running-spinner] svg{animation:n996-spin .9s linear infinite}',
      '@media (prefers-reduced-motion: reduce){[data-no996-running-spinner] svg{animation:none;opacity:.85}}',
      '[data-no996-row-menu],[data-no996-view-menu],[data-no996-workspace-popover]{animation:n996-rise .13s cubic-bezier(.2,.8,.2,1);transform-origin:top left}',
      '[data-no996-modal]{animation:n996-fade .12s ease-out}',
      '[data-no996-modal] > div{animation:n996-pop .16s cubic-bezier(.2,.8,.2,1)}',
      '[data-no996-toast]{animation:n996-toast .18s cubic-bezier(.2,.8,.2,1)}',
      '@media (prefers-reduced-motion: reduce){[data-no996-row-menu],[data-no996-view-menu],[data-no996-workspace-popover],[data-no996-modal],[data-no996-modal] > div,[data-no996-toast],.n996-chevron,.n996-trigger-chevron{animation:none!important;transition:none!important}}',
    ].join('');
    (doc.head ?? doc.documentElement).append(style);
  };

  const launchStudio = (action, projectId) => {
    areaBus.command(action, projectId);
    if (openStudio) openStudio();
    else findPanelEntry(doc)?.click();
    // Creating a project or starting a conversation happens inside Studio. Its
    // result is written to the worker, so read that projection a few times
    // shortly after the command instead of waiting for the idle poll.
    if (action === 'new-project' || action === 'new-chat') {
      for (const ms of [1200, 3000, 6000]) {
        doc.defaultView?.setTimeout?.(() => { if (mounted && !disposed) refresh(); }, ms)?.unref?.();
      }
    }
  };
  const chromeButton = (title, iconName, action) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.append(icon(iconName, 17));
    button.addEventListener('click', event => { event.stopPropagation(); action(button); });
    return button;
  };
  const listContainer = header => {
    if (list) return list;
    list = doc.createElement('div');
    list.setAttribute(LIST, '');
    list.style.cssText = 'display:none;min-height:0;flex:1 1 auto;padding:2px 4px 6px;overflow:auto;';
    // The shipped list is a sibling after the header; ours joins the same parent
    // so it inherits the same width and scroll box.
    studioTools = doc.createElement('div');
    studioTools.setAttribute('data-no996-editing-tools', '');
    studioTools.setAttribute('role', 'group');
    studioTools.setAttribute('aria-label', '剪辑导航');
    const more = chromeButton('剪辑区菜单', 'sliders', anchor => {
      if (anchor.getAttribute('aria-expanded') === 'true') { closeMenus(); return; }
      closeMenus();
      const menu = openMenuAt(anchor, ROW_MENU);
      menu.setAttribute('role', 'menu');
      anchor.setAttribute('aria-expanded', 'true');
      menuButton(menu, '项目库', () => launchStudio('projects'), { icon: 'folder' });
      menuButton(menu, '资源库', () => launchStudio('library'), { icon: 'grid' });
      menuButton(menu, '完整搜索', () => launchStudio('search'), { icon: 'search' });
      menuButton(menu, '视图选项…', () => openViewMenu(anchor), { icon: 'sliders' });
      menuSeparator(menu);
      menuButton(menu, '整理剪辑历史', () => void organizeEditingHistory(), { icon: 'archive' });
      menu.querySelector('button')?.focus();
    });
    more.setAttribute('aria-haspopup', 'menu');
    more.setAttribute('aria-expanded', 'false');
    studioTools.append(more, chromeButton('新建项目', 'folderPlus', () => launchStudio('new-project')));
    header.append(studioTools);
    (header.parentElement ?? header).append(list);
    return list;
  };

  const filteredRows = () => {
    let rows = filterEditing(projects, { query, archived: view.archived });
    if (view.sort === 'name') {
      rows = [...rows].sort((left, right) => projectDisplayTitle(left.project).localeCompare(projectDisplayTitle(right.project), 'zh-CN'));
    }
    return rows;
  };

  /** Append a row label, marking the search hit in place. */
  const appendHighlight = (parent, label, needle) => {
    const range = matchRange(label, needle);
    if (!range) { parent.append(label); return; }
    parent.append(label.slice(0, range.start));
    const mark = doc.createElement('mark');
    mark.textContent = label.slice(range.start, range.end);
    mark.style.cssText = 'background:rgba(255,190,60,.28);color:inherit;border-radius:2px;padding:0 1px;';
    parent.append(mark, label.slice(range.end));
  };

  const relative = iso => {
    const time = typeof iso === 'string' ? Date.parse(iso) : NaN;
    if (!Number.isFinite(time)) return '';
    const minutes = Math.max(0, Math.round((Date.now() - time) / 60000));
    if (minutes < 1) return '刚刚';
    if (minutes < 60) return `${minutes}分钟前`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}小时前`;
    const days = Math.round(hours / 24);
    return `${days}天前`;
  };

  const folderGlyph = open => {
    const span = doc.createElement('span');
    span.className = 'n996-folder';
    // Closed folder for a collapsed row, open folder for an expanded one: the
    // same idle signal DSH's own workspace row gives.
    span.innerHTML = open
      ? '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M1.5 4.4A1 1 0 0 1 2.5 3.4h3l1.2 1.4h6.3a1 1 0 0 1 1 1v1.7H1.5z"/><path d="M1.8 7.5h12.9l-1.3 4.9a1 1 0 0 1-1 .7H3.6a1 1 0 0 1-1-.8z"/></svg>'
      : '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M1.5 4.5A1 1 0 0 1 2.5 3.5h3l1.2 1.4h5.8a1 1 0 0 1 1 1v6.6a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1z"/></svg>';
    return span;
  };

  const openProject = (project, sessionId) => {
    // Ask the panel to show the project (and select the clicked conversation
    // when opened from a session row); queued if the panel is not mounted yet.
    if (!areaBus.navigate(project.projectId, sessionId, 'cut')) return;
    try { doc.defaultView?.localStorage?.setItem('no996.openfilm.lastProject', project.projectId); } catch { /* private mode */ }
    if (openStudio) openStudio();
    else findPanelEntry(doc)?.click();
    closePopover();
    closeMenus();
  };

  const pinBadge = () => {
    const pin = icon('pin', 12);
    pin.style.cssText += ';opacity:.78;margin-right:2px;vertical-align:-1px;color:var(--dsw-alias-label-tertiary, currentColor)';
    return pin;
  };

  const starBadge = () => {
    const star = icon('star', 12);
    star.style.cssText += ';margin-right:2px;vertical-align:-1px;color:var(--dsw-alias-state-warning-primary, #f0a020);';
    star.querySelector('svg')?.setAttribute('fill', 'currentColor');
    return star;
  };

  const rowAction = (parent, label, onClick, actionIcon = 'more') => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'n996-row-action';
    button.setAttribute('aria-label', label);
    button.append(icon(actionIcon, 16));
    button.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:none;color:inherit;opacity:0;cursor:pointer;font:inherit;line-height:1;';
    parent.addEventListener('mouseenter', () => { button.style.opacity = '.75'; });
    parent.addEventListener('mouseleave', () => { button.style.opacity = '0'; });
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      onClick(button);
    });
    return button;
  };

  const renderRows = (container, next) => {
    projects = Array.isArray(next) ? next : [];
    container.replaceChildren();
    const rows = filteredRows();
    if (!rows.length) {
      const empty = doc.createElement('div');
      empty.textContent = query ? '没有匹配的项目或对话。' : '还没有剪辑项目：先在视频创作里建一个。';
      empty.style.cssText = 'padding:8px 10px 2px;font-size:12px;opacity:.6;';
      container.append(empty);
      // The header no longer carries the view-options button; an empty list
      // still needs a way to reveal archived projects (or hide them again).
      const viewLink = doc.createElement('button');
      viewLink.type = 'button';
      viewLink.textContent = '视图选项…';
      viewLink.style.cssText = 'display:block;margin:0 10px 4px;padding:2px 0;border:0;background:none;color:var(--dsw-alias-label-tertiary, inherit);font:inherit;font-size:12px;cursor:pointer;';
      viewLink.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        openViewMenu(viewLink);
      });
      container.append(viewLink);
      return;
    }
    for (const row of rows) {
      const project = row.project;
      const folderOpen = row.open || !collapsed.has(project.projectId);
      const sessions = row.sessions;
      const folder = doc.createElement('div');
      folder.style.cssText = 'display:flex;align-items:center;gap:2px;border-radius:6px;';
      const toggle = doc.createElement('button');
      toggle.type = 'button';
      toggle.className = 'n996-folder-toggle';
      toggle.setAttribute('aria-expanded', folderOpen ? 'true' : 'false');
      toggle.setAttribute('aria-label', `${folderOpen ? '收起' : '展开'} ${projectDisplayTitle(project)} 的对话`);
      toggle.style.cssText = 'display:flex;align-items:center;justify-content:center;flex:none;width:28px;min-height:34px;border:0;border-radius:6px;background:none;color:inherit;cursor:pointer;';
      const chevron = doc.createElement('span');
      chevron.className = 'n996-chevron';
      chevron.setAttribute('aria-hidden', 'true');
      chevron.append(icon('chevron', 14));
      // One glyph, rotated: the resting folder icon and the hover chevron stay
      // in the same 16px slot.
      chevron.style.transform = folderOpen ? 'none' : 'rotate(-90deg)';
      const name = doc.createElement('span');
      if (project.pinned) name.append(pinBadge());
      appendHighlight(name, projectDisplayTitle(project), query);
      name.style.cssText = 'flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500;';
      const count = doc.createElement('span');
      count.textContent = String(sessions.length);
      count.style.cssText = 'flex:none;font-size:11px;opacity:.45;';
      const openFilm = doc.createElement('button');
      openFilm.type = 'button';
      openFilm.title = projectDisplayTitle(project);
      openFilm.setAttribute('aria-label', `打开项目 ${projectDisplayTitle(project)}`);
      openFilm.style.cssText = 'display:flex;align-items:center;gap:5px;min-width:0;flex:1;min-height:34px;border:0;border-radius:6px;background:none;color:inherit;text-align:left;font:inherit;cursor:pointer;';
      openFilm.append(name, count);
      openFilm.addEventListener('click', event => { event.stopPropagation(); openProject(project); });
      toggle.append(folderGlyph(folderOpen), chevron);
      toggle.addEventListener('mouseenter', () => { toggle.style.background = 'var(--bg-hover, rgba(127,127,127,.12))'; });
      toggle.addEventListener('mouseleave', () => { toggle.style.background = 'none'; });
      toggle.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        // A search result is always open; collapsing it would hide the hit.
        if (query) return;
        if (collapsed.has(project.projectId)) collapsed.delete(project.projectId);
        else collapsed.add(project.projectId);
        renderRows(container, projects);
      });
      const more = rowAction(folder, '项目操作', anchor => openRowMenu(anchor, project, null));
      const newChat = rowAction(folder, '在此项目中新建对话', () => launchStudio('new-chat', project.projectId), 'plus');
      folder.append(toggle, openFilm, newChat, more);
      container.append(folder);
      if (!folderOpen) continue;
      if (project.sessionsUnavailable) {
        const notice = doc.createElement('div');
        notice.setAttribute('data-no996-sessions-unavailable', project.projectId);
        notice.textContent = '对话暂不可用';
        notice.style.cssText = 'margin-left:34px;padding:3px 6px;font-size:11.5px;opacity:.6;';
        container.append(notice);
      }
      const shown = query ? sessions : (expanded.has(project.projectId) ? sessions : sessions.slice(0, 5));
      for (const session of shown) {
        const archived = session.archived === true;
        const child = doc.createElement('div');
        child.style.cssText = 'display:flex;align-items:center;gap:2px;border-radius:6px;margin-left:26px;';
        const open = doc.createElement('button');
        open.type = 'button';
        open.style.cssText = 'display:flex;align-items:center;gap:8px;flex:1 1 auto;min-width:0;min-height:32px;padding:5px 8px;border:0;border-radius:8px;background:none;color:' + (archived ? 'var(--dsw-alias-label-tertiary, #8a8a8a)' : 'var(--dsw-alias-label-primary, inherit)') + ';text-align:left;cursor:pointer;font:inherit;font-size:14px;'
          + (archived ? 'opacity:.55;' : '') + (session.unread && !archived ? 'font-weight:600;' : '');
        if (archived) open.setAttribute('data-archived', 'true');
        if (session.unread && !archived) open.setAttribute('data-unread', 'true');
        open.title = sessionDisplayTitle(session);
        const title = doc.createElement('span');
        if (session.pinned) title.append(pinBadge());
        if (session.favorite) title.append(starBadge());
        if (session.unread && !archived) {
          const unreadDot = icon('dot', 8);
          unreadDot.setAttribute('data-no996-unread', '');
          unreadDot.style.cssText += ';margin-right:4px;vertical-align:1px;color:var(--dsw-alias-state-business-primary, #4b7bec);';
          title.append(unreadDot);
        }
        if (!archived && session.unavailable) title.append('待确认 · ');
        appendHighlight(title, sessionDisplayTitle(session), query);
        title.style.cssText = 'flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
        const statusSlot = doc.createElement('span');
        const waitingAuth = Boolean(session.waiting || (Array.isArray(session.pending) && session.pending.length > 0));
        if (waitingAuth) {
          statusSlot.setAttribute('data-no996-waiting-indicator', '');
          statusSlot.setAttribute('role', 'status');
          statusSlot.setAttribute('aria-label', '等待授权或输入');
          statusSlot.title = '等待授权或输入';
          statusSlot.textContent = '待确认';
          statusSlot.style.cssText = 'flex:none;font-size:11px;color:var(--dsw-alias-state-warning-primary,#d97706);';
        } else if (session.running && !session.archived && !session.unavailable) {
          statusSlot.setAttribute('data-no996-running-spinner', '');
          statusSlot.setAttribute('role', 'status');
          statusSlot.setAttribute('aria-label', '运行中');
          statusSlot.title = '正在执行';
          statusSlot.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${ICONS.spinner}</svg>`;
        } else {
          statusSlot.textContent = relative(session.updatedAt);
          statusSlot.style.cssText = 'flex:none;font-size:11px;opacity:.45;';
        }
        open.append(title, statusSlot);
        open.addEventListener('mouseenter', () => { open.style.background = 'var(--bg-hover, rgba(127,127,127,.12))'; });
        open.addEventListener('mouseleave', () => { open.style.background = 'none'; });
        open.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          if (session.archived) { toast('对话已归档，请从右侧菜单恢复。'); return; }
          if (session.unavailable) { toast('会话状态尚未确认，请刷新或在 DSH 中查看。'); return; }
          if (session.unread) {
            session.unread = false;
            void postJson('/api/no996-openfilm/editing-prefs', { projectId: project.projectId, sessionId: session.sessionId, unread: false }).catch(() => {});
          }
          openProject(project, session.sessionId);
        });
        const childMore = rowAction(child, '对话操作', anchor => openRowMenu(anchor, project, session));
        child.append(open, childMore);
        container.append(child);
      }
      if (!query && !expanded.has(project.projectId) && sessions.length > 5) {
        const moreButton = doc.createElement('button');
        moreButton.type = 'button';
        moreButton.textContent = `展开其余 ${sessions.length - 5} 个会话`;
        moreButton.style.cssText = 'display:block;margin-left:26px;padding:4px 8px;border:0;background:none;color:var(--dsw-alias-label-tertiary, inherit);font:inherit;font-size:12px;cursor:pointer;';
        moreButton.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          expanded.add(project.projectId);
          renderRows(container, projects);
        });
        container.append(moreButton);
      }
    }
  };

  const load = async (container, { quiet = false } = {}) => {
    if (disposed || loading === container) return;
    loading = container;
    // A quiet reload is what every pin/rename/archive/delete uses: the current
    // rows stay on screen until the new ones are ready, so the list never
    // flashes an empty "loading" frame.
    if (!quiet) {
      if (!sidebarDataReady) {
        const waiting = doc.createElement('div');
        waiting.textContent = '正在读取剪辑会话…';
        waiting.style.cssText = 'padding:8px 10px;font-size:12px;opacity:.6;';
        container.replaceChildren(waiting);
      }
    }
    let data;
    try {
      data = await fetchSessions?.();
      if (!Array.isArray(data?.projects)) throw new Error('Invalid edit sidebar payload');
    } catch (error) {
      // The Host route disappearing means the plugin is no longer serving this
      // page (stopped/disabled): put the shipped sidebar back instead of
      // leaving a dead switch behind.
      if (container !== list || !mounted || disposed) return;
      if (error?.code === 'ROUTE_MISSING') { cleanup(); return; }
      const unavailable = error?.code === 'EDITING_WORKSPACE_UNAVAILABLE';
      const failureText = unavailable ? '剪辑工作区暂不可用，请稍后重试。' : '读取失败，稍后再试。';
      if (sidebarDataReady && projects.length > 0) {
        toast(unavailable ? '剪辑工作区暂不可用，已保留上次列表。' : '刷新失败，已保留已加载项目。');
        if (loading === container) loading = null;
        return;
      }
      if (quiet) {
        if (lastKey !== null) toast(unavailable ? '剪辑工作区暂不可用，列表保持原样。' : '刷新失败，列表保持原样。');
        lastKey = null;
        if (loading === container) loading = null;
        return;
      }
      const failed = doc.createElement('div');
      failed.style.cssText = 'padding:8px 10px;font-size:12px;color:var(--dsw-alias-state-error-primary, #e07b5a);display:flex;align-items:center;gap:8px;';
      const message = doc.createElement('span');
      message.textContent = failureText;
      const retry = doc.createElement('button');
      retry.type = 'button';
      retry.textContent = '重试';
      retry.style.cssText = 'border:1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.2));border-radius:5px;background:none;color:inherit;font:inherit;padding:2px 8px;cursor:pointer;';
      retry.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); void load(container); });
      failed.append(message, retry);
      container.replaceChildren(failed);
      if (loading === container) loading = null;
      return;
    }
    try {
      if (container !== list || !mounted || disposed) return;
      if (data.waitingForStudio && !data.projects.length) {
        if (!sidebarDataReady) container.textContent = '等待剪辑工作台就绪，打开工作台后将自动刷新。';
        return;
      }
      const nextProjects = data.projects;
      // Never reuse a render receipt from a detached header or a failed render.
      const key = JSON.stringify([view, nextProjects]);
      if (quiet && sidebarDataReady && key === lastKey && container.firstElementChild) return;
      renderRows(container, nextProjects);
      sidebarDataReady = true;
      lastKey = key;
    } catch {
      if (container !== list || !mounted || disposed) return;
      toast('剪辑列表渲染异常，请重试。');
    } finally {
      if (loading === container) loading = null;
    }
  };

  const refresh = () => { if (list) void load(list, { quiet: true }); };
  // The other side of the panel (and Studio itself) can change the projects or
  // their conversations while this list is on screen; a plugin restart or a
  // folder deleted in Explorer used to need a manual reload. Cheap by design: the
  // payload is compared before anything is repainted.
  let lastKey = '';
  let pollTimer = null;
  const onVisibleRefresh = () => {
    if (doc.visibilityState === 'visible' && list && list.isConnected && list.offsetParent !== null) {
      refresh();
    }
  };
  const startPolling = () => {
    if (pollTimer !== null) return;
    const view = doc.defaultView;
    if (!view?.setInterval) return;
    // Foreground idle calibration <= 2 req/min; 0 req when hidden or outside editing area.
    pollTimer = view.setInterval(() => {
      if (doc.visibilityState === 'hidden' || !list || !list.isConnected || list.offsetParent === null) return;
      refresh();
    }, 30_000);
    view.addEventListener?.('focus', onVisibleRefresh);
    doc.addEventListener?.('visibilitychange', onVisibleRefresh);
  };

  const menuButton = (parent, label, onClick, { checked = false, danger = false, icon: iconName = '' } = {}) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'menuitem');
    button.style.cssText = 'display:flex;align-items:center;gap:8px;width:100%;padding:7px 9px;border:0;border-radius:6px;background:none;text-align:left;cursor:pointer;font:inherit;color:' + (danger ? 'var(--dsw-alias-state-error-primary, #e5484d)' : 'inherit') + ';transition:background-color .12s ease;';
    if (iconName) button.append(icon(iconName, 15));
    const textNode = doc.createElement('span');
    textNode.style.cssText = 'flex:1 1 auto;min-width:0;';
    textNode.textContent = label;
    button.append(textNode);
    if (checked) {
      // A radio dot reads as "this one is active" without the checkmark glyph
      // the outline menus used to draw.
      const dot = icon('dot', 10);
      dot.style.color = 'var(--dsw-alias-state-business-primary, #4b7bec)';
      button.append(dot);
    }
    button.addEventListener('mouseenter', () => { button.style.background = 'var(--bg-hover, rgba(127,127,127,.14))'; });
    button.addEventListener('mouseleave', () => { button.style.background = 'none'; });
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      closeMenus();
      onClick();
    });
    parent.append(button);
  };

  const menuSeparator = parent => {
    const line = doc.createElement('div');
    line.style.cssText = 'height:1px;margin:4px 6px;background:var(--dsw-alias-border-l1, rgba(255,255,255,.12));';
    parent.append(line);
  };

  const placeMenu = (menu, anchor) => {
    const view = doc.defaultView;
    const bounds = mounted?.header.getBoundingClientRect();
    const viewportWidth = view?.innerWidth ?? 1200;
    const viewportHeight = view?.innerHeight ?? 800;
    const left = Math.max(8, bounds?.left ?? 8);
    const right = Math.min(viewportWidth - 8, bounds?.right || viewportWidth - 8);
    const width = Math.max(0, right - left);
    const rect = anchor.getBoundingClientRect();
    const below = Math.max(0, viewportHeight - rect.bottom - 12);
    const above = Math.max(0, rect.top - 12);
    menu.style.minWidth = `${Math.min(width, menu.hasAttribute(POPOVER) ? 210 : 180)}px`;
    menu.style.maxWidth = `${width}px`;
    menu.style.maxHeight = `${Math.max(above, below)}px`;
    const natural = menu.scrollHeight;
    const up = natural > below && above > below;
    menu.style.maxHeight = `${up ? above : below}px`;
    // Layout dimensions are stable even during the opening scale animation.
    menu.style.left = `${Math.max(left, Math.min(rect.left, right - menu.offsetWidth))}px`;
    menu.style.top = `${Math.max(8, up ? rect.top - menu.offsetHeight - 4 : rect.bottom + 4)}px`;
  };

  const watchMenu = (menu, anchor, close) => {
    const dismiss = event => { if (!menu.contains(event.target) && !anchor.contains(event.target)) close(); };
    const escape = event => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); event.stopPropagation(); close(); anchor.focus();
    };
    const blur = () => close();
    const place = event => { if (event?.type === 'scroll' && menu.contains(event.target)) return; if (anchor.isConnected) placeMenu(menu, anchor); else close(); };
    doc.addEventListener('pointerdown', dismiss, true);
    doc.addEventListener('keydown', escape, true);
    doc.defaultView?.addEventListener('blur', blur);
    doc.defaultView?.addEventListener('resize', place);
    doc.addEventListener('scroll', place, true);
    return () => {
      doc.removeEventListener('pointerdown', dismiss, true);
      doc.removeEventListener('keydown', escape, true);
      doc.defaultView?.removeEventListener('blur', blur);
      doc.defaultView?.removeEventListener('resize', place);
      doc.removeEventListener('scroll', place, true);
    };
  };

  const openMenuAt = (anchor, attribute) => {
    const menu = doc.createElement('div');
    menu.setAttribute(attribute, '');
    menu.style.cssText = 'position:fixed;z-index:2147483000;min-width:180px;padding:4px;border-radius:8px;background:var(--dsw-alias-bg-overlay, #232325);border:1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.12));box-shadow:0 10px 30px rgba(0,0,0,.45);font:13px system-ui,sans-serif;color:inherit;';
    menu.style.boxSizing = 'border-box';
    menu.style.overflowY = 'auto';
    doc.body.append(menu);
    queueMicrotask(() => { if (menu.isConnected) placeMenu(menu, anchor); });
    const stop = watchMenu(menu, anchor, closeMenus);
    closeMenuListeners = () => {
      stop();
      if (anchor.hasAttribute('aria-expanded')) anchor.setAttribute('aria-expanded', 'false');
    };
    return menu;
  };

  const openViewMenu = anchor => {
    closeMenus();
    const menu = openMenuAt(anchor, VIEW_MENU);
    menu.setAttribute('role', 'menu');
    menuButton(menu, '排序：最近更新', () => { view = { ...view, sort: 'recent' }; saveView(); refresh(); }, { checked: view.sort === 'recent', icon: 'clock' });
    menuButton(menu, '排序：名称', () => { view = { ...view, sort: 'name' }; saveView(); refresh(); }, { checked: view.sort === 'name', icon: 'type' });
    menuButton(menu, '显示已归档', () => { view = { ...view, archived: !view.archived }; saveView(); refresh(); }, { checked: view.archived, icon: 'archive' });
    menuButton(menu, '显示路径', () => { view = { ...view, path: !view.path }; saveView(); refresh(); }, { checked: view.path, icon: 'eye' });
  };

  const saveView = () => {
    try { doc.defaultView?.localStorage?.setItem(VIEW_KEY, JSON.stringify(view)); } catch { /* private mode */ }
  };

  const archiveAllProject = async project => {
    try {
      const result = await postJson('/api/no996-openfilm/editing-archive-all', { projectId: project.projectId });
      refresh();
      const count = Number.isFinite(result?.archived) ? result.archived : 0;
      toast(count > 0 ? `已归档 ${count} 个对话，可在“显示已归档”中查看或恢复。` : '这个项目没有需要归档的对话。');
    } catch (error) {
      const message = String(error?.message ?? '');
      toast(message.includes('PROJECT_BUSY')
        ? '有对话正在运行或等待输入，请先停止后再归档全部。'
        : message.includes('EDITING_WORKSPACE_UNAVAILABLE') ? '剪辑工作区暂不可用，请稍后重试。' : '归档全部失败，请稍后重试。');
    }
  };

  const forkConversation = async (project, session) => {
    if (session.archived) { toast('已归档的对话不能分叉，请先恢复。'); return; }
    try {
      const result = await postJson('/api/no996-openfilm/editing-session-action', { projectId: project.projectId, sessionId: session.sessionId, action: 'fork' });
      if (typeof result?.id !== 'string') throw new Error('FORK_FAILED');
      toast('已分叉为新对话。');
      refresh();
      openProject(project, result.id);
    } catch (error) {
      const message = String(error?.message ?? '');
      toast(message.includes('FORK_UNAVAILABLE') ? '这个对话还没有可用的回复，暂时不能分叉。'
        : message.includes('SESSION_BUSY') ? '对话正在运行或等待输入，暂时不能分叉。'
          : message.includes('EDITING_WORKSPACE_UNAVAILABLE') ? '剪辑工作区暂不可用，请稍后重试。' : '分叉失败，请稍后重试。');
    }
  };

  const openRowMenu = (anchor, project, session) => {
    closeMenus();
    const menu = openMenuAt(anchor, ROW_MENU);
    menu.setAttribute('role', 'menu');
    const base = { projectId: project.projectId, ...(session ? { sessionId: session.sessionId } : {}) };
    // Folder = one OpenFilm project and its native Workspace. A single
    // conversation's menu only ever touches that conversation.
    if (!session) {
      menuButton(menu, '重命名…', () => openRename(project, null), { icon: 'pencil' });
      menuButton(menu, '在文件夹中显示', () => launchStudio('reveal', project.projectId), { icon: 'folderOpen' });
      menuButton(menu, '打开目录', () => launchStudio('reveal', project.projectId), { icon: 'folder' });
      menuButton(menu, '复制目录', () => void copyText(project.path, '目录路径'), { icon: 'copy' });
      menuSeparator(menu);
      menuButton(menu, '归档所有对话', () => void archiveAllProject(project), { icon: 'archive' });
      menuSeparator(menu);
      menuButton(menu, '从导航列表移除（保留项目）', () => launchStudio('unlist', project.projectId), { icon: 'eye' });
      menuButton(menu, '删除项目…', () => openDeleteProject(project), { icon: 'trash', danger: true });
      return;
    }
    const pinned = session.pinned === true;
    const favorite = session.favorite === true;
    const unread = session.unread === true;
    menuButton(menu, favorite ? '取消收藏' : '收藏', async () => {
      try { await postJson('/api/no996-openfilm/editing-prefs', { ...base, favorite: !favorite }); refresh(); }
      catch { toast('收藏状态未更新，请稍后重试。'); }
    }, { icon: 'star' });
    menuButton(menu, pinned ? '取消置顶' : '置顶会话', async () => {
      try { await postJson('/api/no996-openfilm/editing-prefs', { ...base, pinned: !pinned }); refresh(); }
      catch { toast('置顶状态未更新，请稍后重试。'); }
    }, { icon: 'pin' });
    menuButton(menu, '重命名…', () => openRename(project, session), { icon: 'pencil' });
    menuButton(menu, unread ? '标为已读' : '标为未读', async () => {
      try { await postJson('/api/no996-openfilm/editing-prefs', { ...base, unread: !unread }); refresh(); }
      catch { toast('未读状态未更新，请稍后重试。'); }
    }, { icon: 'dot' });
    menuButton(menu, '分叉会话', () => void forkConversation(project, session), { icon: 'copy' });
    menuButton(menu, '复制会话 ID', () => void copyText(session.sessionId, '会话 ID'), { icon: 'copy' });
    menuSeparator(menu);
    const archived = session.archived === true;
    menuButton(menu, archived ? '恢复对话' : '归档对话', async () => {
      try {
        await postJson('/api/no996-openfilm/editing-archive', { ...base, archived: !archived });
        refresh();
        if (!archived) toast('已归档并收进“显示已归档”，需要时可从那里恢复。');
      } catch (error) {
        toast(/BUSY/.test(error.message) ? '任务运行或等待输入中，请先停止任务再归档。' : '未能更新归档状态，请刷新后重试。');
      }
    }, { icon: archived ? 'restore' : 'archive' });
    menuButton(menu, '删除对话…', () => openDeleteSession(project, session), { icon: 'trash', danger: true });
  };

  const openModal = (title, body, actions) => {
    const overlay = doc.createElement('div');
    overlay.setAttribute(MODAL, '');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);';
    const card = doc.createElement('div');
    card.style.cssText = 'width:min(360px,calc(100vw - 32px));padding:16px;border-radius:10px;background:var(--dsw-alias-bg-overlay, #232325);border:1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.12));box-shadow:0 18px 50px rgba(0,0,0,.5);font:13px system-ui,sans-serif;color:inherit;';
    const heading = doc.createElement('div');
    heading.textContent = title;
    heading.style.cssText = 'font-weight:600;margin-bottom:8px;';
    const content = doc.createElement('div');
    content.style.cssText = 'opacity:.8;line-height:1.6;margin-bottom:12px;';
    content.append(body);
    const footer = doc.createElement('div');
    footer.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';
    const buttons = [];
    for (const [label, onClick, variant] of actions) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = label;
      const solid = variant === 'primary' || variant === 'danger';
      const background = variant === 'danger'
        ? 'var(--dsw-alias-state-error-primary, #e5484d)'
        : variant === 'primary' ? 'var(--dsw-alias-state-business-primary, #4b7bec)' : 'none';
      button.style.cssText = 'padding:6px 14px;border-radius:7px;border:1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.14));background:' + background + ';color:' + (solid ? '#fff' : 'inherit') + ';cursor:pointer;font:inherit;';
      button.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); void onClick(button); });
      footer.append(button);
      buttons.push(button);
    }
    card.append(heading, content, footer);
    overlay.append(card);
    doc.body.append(overlay);
    return { overlay, card, buttons };
  };

  const openRename = (project, session) => {
    closeMenus();
    const input = doc.createElement('input');
    input.value = session ? (session.title || '新对话') : (project.title || project.name || project.projectId);
    input.style.cssText = 'box-sizing:border-box;width:100%;padding:6px 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.16));background:transparent;color:inherit;font:inherit;';
    const field = doc.createElement('div');
    const errorLine = doc.createElement('div');
    errorLine.setAttribute('role', 'alert');
    errorLine.style.cssText = 'display:none;margin-top:8px;font-size:12px;line-height:1.5;color:var(--dsw-alias-state-error-primary, #e5484d);';
    field.append(input, errorLine);
    const fail = message => {
      errorLine.textContent = message;
      errorLine.style.display = 'block';
      input.focus();
    };
    const { overlay } = openModal(session ? '重命名对话' : '重命名项目', field, [
      ['取消', () => overlay.remove(), null],
      ['保存', async button => {
        const title = input.value.trim();
        button.disabled = true;
        errorLine.style.display = 'none';
        try {
          const result = await postJson('/api/no996-openfilm/editing-prefs', {
            projectId: project.projectId, ...(session ? { sessionId: session.sessionId } : {}), title,
          });
          if (result?.persisted === false) {
            // The list shows the new name, but it did not reach the file: say so
            // instead of closing as if it had been saved for good.
            button.disabled = false;
            fail('项目名称未能保存到磁盘，请检查写入权限后重试。');
            refresh();
            return;
          }
          overlay.remove();
          refresh();
        } catch (failure) {
          button.disabled = false;
          const code = String(failure?.message || `HTTP ${failure?.status ?? '?'}`).trim().slice(0, 60);
          fail(`改名失败（${code}），已保留这次输入。`);
        }
      }, 'primary'],
    ]);
    input.focus();
    input.select?.();
  };

  const openProjectId = () => {
    try {
      const id = doc.defaultView?.localStorage?.getItem('no996.openfilm.lastProject');
      return isId(id) ? id : '';
    } catch { return ''; }
  };

  const deleteMessage = error => {
    const message = String(error?.message ?? '');
    if (message.includes('PROJECT_BUSY')) return '项目正在被使用，先关掉视频创作或 Studio 再试。';
    if (message.includes('PROJECT_NOT_OPENFILM')) return '这个目录不像是 OpenFilm 项目，已取消。';
    if (message.includes('PROJECT_PATH_INVALID')) return '项目路径不合法，已取消。';
    if (message.includes('UNKNOWN_PROJECT')) return 'Studio 里找不到这个项目，也没有它的会话绑定，已取消。先刷新一次列表再试。';
    if (message.includes('DSH_SESSION_REQUIRED')) return '登录状态过期了，刷新页面再试。';
    if (message.includes('DSH_ORIGIN_REJECTED')) return '请求来源不被信任，刷新页面再试。';
    if (message.includes('DSH_BROWSER_REQUIRED')) return '这个操作只能在浏览器窗口里做，已取消。';
    if (message.includes('DELETE_FAILED')) return '删除时出错了（Host 返回 DELETE_FAILED），详情已写进 plugin.log。';
    // Never swallow the code: "删除失败，请稍后再试" cost a whole debugging round.
    const detail = message.trim().slice(0, 80) || (error?.status ? `HTTP ${error.status}` : '未知原因');
    return `删除失败（${detail}），详情已写进 plugin.log。`;
  };

  const toast = message => {
    const node = doc.createElement('div');
    node.setAttribute(TOAST, '');
    node.textContent = message;
    node.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483002;max-width:min(560px,calc(100vw - 32px));padding:8px 12px;border-radius:8px;background:var(--dsw-alias-bg-overlay,#232325);border:1px solid var(--dsw-alias-border-l1,rgba(255,255,255,.14));box-shadow:0 10px 30px rgba(0,0,0,.4);font:12px/1.5 system-ui,sans-serif;color:inherit;word-break:break-all;';
    doc.body.append(node);
    doc.defaultView?.setTimeout?.(() => node.remove(), 8000);
  };

  const openDeleteSession = (project, session) => {
    closeMenus();
    const title = sessionDisplayTitle(session);
    const body = doc.createElement('div');
    body.textContent = '会删除这个对话的聊天记录；项目文件、素材和其他对话不受影响。删除后可在回收站中找回。';
    body.style.cssText = 'white-space:pre-wrap;word-break:break-all;';
    const { overlay } = openModal(`删除对话「${title}」？`, body, [
      ['取消', () => overlay.remove(), null],
      ['删除对话', async button => {
        if (button.disabled) return;
        const original = button.textContent;
        button.disabled = true;
        button.textContent = '正在删除…';
        try {
          await postJson('/api/no996-openfilm/editing-session-action', {
            projectId: project.projectId, sessionId: session.sessionId, action: 'delete',
          });
          overlay.remove();
          refresh();
          toast(`已删除对话「${title}」，聊天记录已移入回收站。`);
        } catch (failure) {
          button.disabled = false;
          button.textContent = original;
          const message = String(failure?.message ?? '');
          toast(message.includes('SESSION_BUSY')
            ? '这个对话正在运行或等待输入，请先停止后再删除。'
            : message.includes('SESSION_ARCHIVED') ? '这个对话已归档，请先恢复后再删除。' : '删除对话失败，请稍后重试。');
        }
      }, 'danger'],
    ]);
  };

  const openDeleteProject = project => {
    closeMenus();
    const title = projectDisplayTitle(project);
    const count = Array.isArray(project.sessions) ? project.sessions.length : 0;
    const body = doc.createElement('div');
    const details = doc.createElement('div');
    const lines = [];
    if (typeof project.path === 'string' && project.path) lines.push(`位置：${project.path}`);
    lines.push(count
      ? `会把这个项目移出列表，${count} 个对话也不再归到这里。`
      : '会把这个项目移出列表。');
    lines.push('项目文件夹（film、素材等）会一起移入回收站，可手动找回；不会彻底删除文件。');
    details.textContent = lines.join('\n');
    details.style.cssText = 'white-space:pre-wrap;word-break:break-all;';
    body.append(details);
    const note = doc.createElement('div');
    note.hidden = true;
    note.style.cssText = 'color:var(--dsw-alias-state-error-primary, #e5484d);margin-top:8px;';
    body.append(note);
    const { overlay } = openModal(`删除项目「${title}」？`, body, [
      ['取消', () => overlay.remove(), null],
      ['删除', async button => {
        if (button.disabled) return;
        const original = button.textContent;
        button.disabled = true;
        button.textContent = '正在删除…';
        note.hidden = true;
        try {
          const result = await postJson('/api/no996-openfilm/editing-delete-project', {
            projectId: project.projectId, permanent: false,
          });
          overlay.remove();
          try {
            if (openProjectId() === project.projectId) doc.defaultView?.localStorage?.removeItem('no996.openfilm.lastProject');
          } catch { /* private mode */ }
          refresh();
          toast(result?.trashPath
            ? `已删除项目「${title}」，文件已移入回收站：${result.trashPath}`
            : `已删除项目「${title}」。`);
        } catch (failure) {
          button.disabled = false;
          button.textContent = original;
          note.hidden = false;
          note.style.color = 'var(--dsw-alias-state-error-primary, #e5484d)';
          note.textContent = deleteMessage(failure);
        }
      }, 'danger'],
    ]);
  };

  /**
   * The editing area is a list, not a workspace browser: only the shipped search
   * stays in the header. Hide the view-options and add-workspace buttons one by
   * one — the button group is not always the same element across DSH versions,
   * and React may recreate a button after the first pass.
   */
  const syncSearch = () => {
    if (!mounted) return;
    const { header } = mounted;
    const input = header.querySelector('input');
    const open = Boolean(input && (doc.activeElement === input || input.value || header.querySelector('[class*="_headerActionsHidden"]')));
    header.toggleAttribute('data-no996-search-open', mode === 'editing' && open);
    const next = input?.value ?? '';
    if (mode === 'editing' && query !== next) {
      query = next;
      if (list) renderRows(list, projects);
    }
  };
  const syncHeaderActions = () => {
    if (!mounted) return;
    const { header, actions } = mounted;
    // Our chip carries the section name in both modes, so the shipped label must stay
    // hidden — but React recreates that label without telling anyone, and a fresh
    // node is visible again. Hide it on every pass (not once at mount), and drop any
    // duplicate chip an earlier mount may have left behind: two "工作区" side by side
    // is what a stale label looks like.
    for (const span of header.querySelectorAll('span')) {
      if (trigger?.contains(span)) continue;
      if (LABELS.has(text(span.textContent))) span.style.display = 'none';
    }
    for (const chip of header.querySelectorAll(`[${SWITCH}]`)) {
      if (chip !== trigger) chip.remove();
    }
    // Query the input each pass: React may replace the search element.
    let searchRoot = header.querySelector('input');
    while (searchRoot?.parentElement && searchRoot.parentElement !== header) {
      searchRoot = searchRoot.parentElement;
    }
    const editing = mode === 'editing';
    for (const button of header.querySelectorAll('button')) {
      if (button === trigger || studioTools?.contains(button)) continue;
      if (searchRoot?.contains(button)) continue;
      button.style.display = editing ? 'none' : '';
    }
    if (actions) actions.style.display = editing ? 'none' : '';
    syncSearch();
  };

  const applyMode = () => {
    if (!mounted || !trigger) return;
    const { span, header } = mounted;
    trigger.replaceChildren();
    const triggerLabel = doc.createElement('span');
    triggerLabel.textContent = mode === 'editing' ? EDITING_LABEL : '工作区';
    const triggerCaret = icon('chevron', 12);
    triggerCaret.classList.add('n996-trigger-chevron');
    trigger.append(triggerLabel, triggerCaret);
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', popover ? 'true' : 'false');
    trigger.setAttribute('aria-label', mode === 'editing' ? '切换到工作区列表' : `切换到${EDITING_LABEL}`);
    // A highlighted chip, not a bare label: the editing area is a mode, and the
    // box makes the current side visible at a glance.
    trigger.style.padding = '2px 6px';
    trigger.style.borderRadius = '6px';
    trigger.style.background = mode === 'editing' ? 'var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.16))' : 'none';
    // Our button carries the name in both modes; the shipped label stays hidden.
    if (span) span.style.display = 'none';
    if (mode === 'editing') header.setAttribute('data-no996-editing', '');
    else header.removeAttribute('data-no996-editing');
    // Reserve the chip's slot no matter whether the search is closed. Measure
    // after the text/padding settle, then again next frame in case a webfont
    // changed the label width.
    const measure = () => {
      const width = trigger.getBoundingClientRect().width;
      if (width > 0) header.style.setProperty('--n996-switch-w', `${Math.ceil(width) + 6}px`);
    };
    measure();
    doc.defaultView?.requestAnimationFrame?.(measure);
    syncHeaderActions();
    const container = listContainer(header);
    restoreHidden();
    if (mode === 'editing') {
      // Everything after the header is the shipped list (plus any wrappers the
      // version adds); hide all of it, then show ours as the only list.
      for (let node = header.nextElementSibling; node; node = node.nextElementSibling) {
        if (node === container) continue;
        hidden.push(node);
        node.style.display = 'none';
      }
      container.style.display = 'block';
      void load(container, { quiet: sidebarDataReady });
      startPolling();
    } else {
      container.style.display = 'none';
      closeMenus();
    }
    areaBus.setArea(mode);
  };

  const setMode = next => {
    mode = next === 'editing' ? 'editing' : 'workspaces';
    applyMode();
  };

  let organizing = false;
  const organizeEditingHistory = async () => {
    if (organizing) return;
    organizing = true;
    const view = doc.defaultView;
    const call = (action, confirmed = false) => postJson('/api/no996-openfilm/editing-archive-batch', { action, confirmed });
    try {
      const preview = await call('preview');
      if (!preview.available) { view?.alert('当前 DSH 不支持归档。'); return; }
      let action;
      if (preview.eligible && view?.confirm(`归档 ${preview.eligible} 个空闲剪辑会话？不会删除历史或停止任务。取消可查看恢复选项。`)) action = 'archive';
      else if (preview.recoverable && view?.confirm(`恢复之前通过整理入口归档的剪辑历史（最多 ${preview.recoverable} 个）？`)) action = 'restore';
      if (!action) return;
      const result = await call(action, true);
      view?.alert(`已处理 ${result.changed} 个，跳过 ${result.skipped} 个，失败 ${result.failed} 个。`);
      refresh();
    } catch { view?.alert('历史整理未完成，请刷新后查看状态再重试。'); }
    finally { organizing = false; }
  };

  const openPopover = () => {
    closePopover();
    if (!trigger) return;
    trigger.classList.add('n996-open');
    trigger.setAttribute('aria-expanded', 'true');
    popover = doc.createElement('div');
    popover.setAttribute(POPOVER, '');
    popover.setAttribute('role', 'menu');
    popover.style.cssText = 'position:fixed;z-index:2147483000;min-width:210px;padding:4px;border-radius:8px;background:var(--dsw-alias-bg-overlay, #232325);border:1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.12));box-shadow:0 10px 30px rgba(0,0,0,.45);font:13px system-ui,sans-serif;color:inherit;';
    const item = (label, value, iconName) => {
      const button = doc.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'menuitemradio');
      button.setAttribute('aria-checked', mode === value ? 'true' : 'false');
      button.style.cssText = 'display:flex;align-items:center;gap:8px;width:100%;padding:7px 9px;border:0;border-radius:6px;background:none;color:inherit;text-align:left;cursor:pointer;font:inherit;transition:background-color .12s ease;';
      if (iconName) button.append(icon(iconName, 15));
      const textNode = doc.createElement('span');
      textNode.style.cssText = 'flex:1 1 auto;min-width:0;';
      textNode.textContent = label;
      button.append(textNode);
      if (mode === value) {
        const dot = icon('dot', 10);
        dot.style.color = 'var(--dsw-alias-state-business-primary, #4b7bec)';
        button.append(dot);
      }
      button.addEventListener('mouseenter', () => { button.style.background = 'var(--bg-hover, rgba(127,127,127,.14))'; });
      button.addEventListener('mouseleave', () => { button.style.background = 'none'; });
      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        setMode(value);
        closePopover();
      });
      popover.append(button);
    };
    item('工作区', 'workspaces', 'grid');
    item(EDITING_LABEL, 'editing', 'clapper');
    popover.style.boxSizing = 'border-box';
    popover.style.overflowY = 'auto';
    doc.body.append(popover);
    placeMenu(popover, trigger);
    closeSwitcherListeners = watchMenu(popover, trigger, closePopover);
  };

  // A lost header used to mean a dead switch: mount() called cleanup() and only a
  // later DOM mutation could bring it back, which some transitions never produce
  // (a collapse, a CSS-only change, a section whose header keeps its nodes). Keep
  // the chip instead, retry, and if it stays gone hand the sidebar back to the
  // shipped list so the user is never stranded in an area they cannot leave.
  let lostReason = '';
  let lostTicks = 0;
  let retryTimer = null;

  const stopRetry = () => {
    if (retryTimer === null) return;
    doc.defaultView?.clearInterval?.(retryTimer);
    doc.defaultView?.removeEventListener?.('resize', mount);
    retryTimer = null;
  };

  const startRetry = () => {
    if (retryTimer !== null) return;
    const view = doc.defaultView;
    if (!view?.setInterval) return;
    retryTimer = view.setInterval(() => {
      if (doc.visibilityState === 'hidden') return;
      mount();
    }, 1000);
    view.addEventListener?.('resize', mount);
  };

  const noteLoss = reason => {
    if (!lostReason) { lostReason = reason; pageLog('switch-lost', reason); }
    lostTicks += 1;
    // No header owns the list right now: show the shipped one rather than leaving a
    // hidden list with nothing to switch back with.
    restoreHidden();
    areaBus.setSidebarMounted(false);
    if (list) list.style.display = 'none';
    mounted?.header.removeAttribute('data-no996-editing');
    if (lostTicks === 3 && mode === 'editing') {
      mode = 'workspaces';
      if (mounted?.header) mounted.header.removeAttribute('data-no996-editing');
      pageLog('switch-lost', 'reverted-workspaces');
    }
    startRetry();
  };

  // The editing-bound conversations stay visible in the workspace list: they are
  // real DSH sessions of the film project, and both doors — the workspace row and
  // the editing section — open the same conversation, so the two views always
  // agree without any copying. (An earlier build hid these rows to avoid two
  // entries for one conversation; that sent people looking for their own chat
  // into copying it, which forked the history. Showing it is the honest state.)
  const mount = () => {
    if (disposed) return;
    const found = findHeader(doc);
    if (!found) { noteLoss('no-header'); return; }
    if (lostReason) {
      pageLog('switch-remounted', lostReason);
      lostReason = ''; lostTicks = 0;
      stopRetry();
      if (mounted?.header === found.header) {
        areaBus.setSidebarMounted(true);
        applyMode();
      }
    }
    if (mounted && mounted.header === found.header && trigger?.isConnected && list?.isConnected) {
      // A re-render may recreate the label span or a header button; follow the new
      // span (it is the one to hide now) instead of tearing the whole chip down.
      if (found.span) mounted.span = found.span;
      syncHeaderActions();
      return;
    }
    // A re-render may have replaced the label without removing our nodes; start
    // from a clean slate so exactly one trigger and one list exist.
    cleanup();
    ensureStyle();
    const { span, header, actions } = found;
    header.setAttribute(SWITCH_HOST, '');
    trigger = doc.createElement('button');
    trigger.type = 'button';
    trigger.setAttribute(SWITCH, '');
    trigger.style.cssText = 'display:inline-flex;align-items:center;gap:4px;flex:none;min-width:max-content;padding:0 2px;margin:0;border:0;background:none;color:inherit;font:inherit;font-size:inherit;line-height:inherit;cursor:pointer;white-space:nowrap;';
    trigger.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      if (popover) closePopover(); else openPopover();
    });
    trigger.addEventListener('mouseenter', () => {
      trigger.style.background = mode === 'editing'
        ? 'var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.22))'
        : 'var(--bg-hover, rgba(127,127,127,.12))';
    });
    trigger.addEventListener('mouseleave', () => {
      trigger.style.background = mode === 'editing' ? 'var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.16))' : 'none';
    });
    // The label span may be gone (React replaced it): fall back to the header's
    // start rather than silently failing to insert, which is how the switch used to
    // vanish while the header itself was still there.
    if (span && span.isConnected && span.parentElement) span.parentElement.insertBefore(trigger, span);
    else header.insertBefore(trigger, header.firstChild);
    if (span) span.style.display = 'none';
    mounted = { span: span ?? null, header, actions };
    listContainer(header);
    areaBus.setSidebarMounted(true);
    // The shipped search filters our list while the editing area is showing.
    onSearch = event => {
      if (mode !== 'editing') return;
      const value = event.target?.value;
      if (typeof value !== 'string') return;
      query = value;
      if (list) renderRows(list, projects);
    };
    header.addEventListener('input', onSearch, true);
    const queueSearch = () => queueMicrotask(() => { if (mounted?.header === header) syncSearch(); });
    for (const event of ['focusin', 'focusout', 'input', 'click']) header.addEventListener(event, queueSearch, true);
    const HeaderObserver = doc.defaultView?.MutationObserver ?? MutationObserver;
    const searchObserver = new HeaderObserver(queueSearch);
    searchObserver.observe(header, { attributes: true, attributeFilter: ['class', 'aria-expanded', 'hidden'], subtree: true });
    stopSearchWatch = () => {
      searchObserver.disconnect();
      for (const event of ['focusin', 'focusout', 'input', 'click']) header.removeEventListener(event, queueSearch, true);
    };
    // Choosing the video tab is the same intent as choosing the editing area.
    onDocumentClick = event => {
      // Only the navigation entry for the studio counts. Matching any button whose
      // text happens to be "视频创作" made unrelated clicks jump the sidebar.
      if (mode === 'editing') return;
      const entry = findPanelEntry(doc);
      const target = event.target?.closest?.('button, [role="button"], a');
      if (!entry || !target) return;
      if (target === entry || entry.contains(target)) setMode('editing');
    };
    doc.addEventListener('click', onDocumentClick, true);
    applyMode();
  };

  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    const run = () => { scheduled = false; mount(); };
    if (typeof doc.defaultView?.requestAnimationFrame === 'function') doc.defaultView.requestAnimationFrame(run);
    else setTimeout(run, 50);
  };
  observer = new (doc.defaultView?.MutationObserver ?? MutationObserver)(schedule);
  observer.observe(doc.body ?? doc.documentElement, { childList: true, subtree: true });
  mount();
  const stopArea = areaBus.subscribe(event => {
    if (event.type === 'show-editing') {
      setMode('editing');
      doc.defaultView?.requestAnimationFrame?.(() => trigger?.focus?.());
    }
  });

  return () => {
    stopArea();
    areaBus.setArea('workspaces');
    disposed = true;
    observer?.disconnect();
    cleanup();
  };
}
