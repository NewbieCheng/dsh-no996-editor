// The editing area's own list: one label, one leading slot per folder row, and
// a header that keeps only the shipped search.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { EDITING_LABEL } from '../src/ui/sidebar-editing.mjs';

const source = readFileSync(new URL('../src/ui/sidebar-editing.mjs', import.meta.url), 'utf8');

test('the editing area is called 剪辑区 wherever the user can see it', () => {
  assert.equal(EDITING_LABEL, '剪辑区');
  assert.equal(source.includes('OpenFilm 素材剪辑区'), false);
  assert.equal(source.includes('OpenFilm 剪辑区'), false);
  assert.ok(source.includes("item(EDITING_LABEL, 'editing', 'clapper')"));
  assert.ok(source.includes("triggerLabel.textContent = mode === 'editing' ? EDITING_LABEL : '工作区'"));
});

test('a folder row uses one leading slot: folder at rest, chevron on hover', () => {
  assert.ok(source.includes('toggle.append(folderGlyph(folderOpen), chevron)'));
  assert.ok(source.includes('openFilm.append(name, count)'));
  assert.ok(source.includes('openProject(project);'));
  assert.ok(source.includes("launchStudio('new-chat', project.projectId)"));
  assert.ok(source.includes('.n996-folder-toggle:hover .n996-folder{display:none}'));
  assert.ok(source.includes('.n996-folder-toggle:hover .n996-chevron{display:inline-flex}'));
  assert.ok(source.includes('.n996-chevron{display:none'));
  assert.equal(source.includes("chevron.style.cssText = 'flex:none;width:10px"), false);
});

test('the editing header hides its action buttons and keeps the view options reachable', () => {
  assert.ok(source.includes("for (const button of header.querySelectorAll('button'))"));
  assert.ok(source.includes("button.style.display = editing ? 'none' : ''"));
  assert.ok(source.includes("menuButton(menu, '视图选项…'"));
  assert.ok(source.includes('ensureStyle();'));
});

test('the header reserves a slot so an expanding search cannot cover the switch', () => {
  assert.ok(source.includes("const SWITCH_HOST = 'data-no996-switch-host'"));
  assert.ok(source.includes('padding-left:calc(4px + var(--n996-switch-w, 56px))'));
  assert.ok(source.includes('header.setAttribute(SWITCH_HOST'));
  assert.ok(source.includes("header.style.setProperty('--n996-switch-w'"));
});

test('floating surfaces follow the host theme instead of hardcoding dark mode', () => {
  // The workspace/editing switcher menu, dialogs, toasts and popovers must
  // stay readable when DSH switches light/dark: their backgrounds and borders
  // resolve host alias tokens first, with the old dark values only as fallback.
  assert.equal(/var\(--bg-elevated[,)]/.test(source), false);
  assert.equal(/var\(--border-subtle[,)]/.test(source), false);
  assert.ok(source.includes('var(--dsw-alias-bg-overlay,'));
  assert.ok(source.includes('var(--dsw-alias-border-l1,'));
  assert.ok(source.includes('var(--dsw-alias-state-error-primary, #e07b5a)'));
});

test('project and conversation menus follow native workspace management', () => {
  for (const item of ['重命名…', '在文件夹中显示', '打开目录', '复制目录', '归档所有对话', '从导航列表移除（保留项目）', '删除项目…']) {
    assert.ok(source.includes(`'${item}'`), `project menu missing ${item}`);
  }
  for (const item of ['收藏', '置顶会话', '重命名…', '标为未读', '分叉会话', '复制会话 ID', '归档对话', '恢复对话', '删除对话…']) {
    assert.ok(source.includes(`'${item}'`) || source.includes(`? '${item}' :`), `conversation menu missing ${item}`);
  }
  assert.ok(source.includes('/api/no996-openfilm/editing-delete-project'));
  assert.ok(source.includes('/api/no996-openfilm/editing-session-action'));
  assert.ok(source.includes('/api/no996-openfilm/editing-archive-all'));
  assert.ok(source.includes('会把这个项目移出列表'));
  assert.ok(source.includes('移入回收站，可手动找回'));
  assert.equal(source.includes('彻底删除，不可恢复'), false, 'project deletion has one recoverable confirm action');
  assert.equal(source.includes('永久删除'), false, 'the modal no longer offers an extra destructive option');
});

test('archived conversations are hidden by default and grey without a text prefix when revealed', () => {
  assert.ok(source.includes("const VIEW_KEY = 'no996.openfilm.editingViewV2'"));
  assert.equal(source.includes("if (session.archived) title.append('已归档 · ')"), false);
  assert.ok(source.includes("if (archived) open.setAttribute('data-archived', 'true')"));
  assert.ok(source.includes("archived ? 'opacity:.55;' : ''"));
  assert.ok(source.includes('已归档并收进“显示已归档”'));
});

test('conversation preferences and native actions are wired to isolated editing routes', () => {
  assert.ok(source.includes('favorite: !favorite'));
  assert.ok(source.includes('unread: !unread'));
  assert.ok(source.includes('action: \'fork\''));
  assert.ok(source.includes('action: \'delete\''));
  assert.ok(source.includes("'editing:session-prefs'") === false, 'the sidebar speaks HTTP routes, the worker speaks RPC');
  assert.ok(source.includes('/api/no996-openfilm/editing-prefs'));
});

test('row glyphs are SVG icons, not text characters', () => {
  for (const glyph of ['▾', '▸', '✓', '⋯', '📌']) {
    assert.equal(source.includes(glyph), false, `the raw "${glyph}" glyph must not be rendered`);
  }
  assert.ok(source.includes("chevron.append(icon('chevron', 14))"));
  assert.ok(source.includes("chromeButton('剪辑区菜单', 'sliders'"));
  assert.ok(source.includes('button.append(icon(actionIcon, 16))'));
  assert.ok(source.includes("const dot = icon('dot', 10)"));
  assert.ok(source.includes("triggerCaret.classList.add('n996-trigger-chevron')"));
});

test('menus rise in place and refresh never flashes the list', () => {
  assert.ok(source.includes('@keyframes n996-rise'));
  assert.ok(source.includes('prefers-reduced-motion'));
  assert.ok(source.includes('void load(list, { quiet: true })'));
  assert.ok(source.includes('if (!quiet)'));
});

test('search matches visible conversation titles, not just folder names', () => {
  assert.ok(source.includes("import { filterEditing, matchRange, projectDisplayTitle, sessionDisplayTitle } from '../project/editing-filter.mjs'"));
  assert.ok(source.includes('filterEditing(projects, { query, archived: view.archived })'));
  assert.ok(source.includes('appendHighlight(title, sessionDisplayTitle(session), query)'));
  assert.ok(source.includes('const shown = query ? sessions'));
});

test('the list re-reads itself, so a delete on the other side shows up without a reload', () => {
  // A quiet reload with the same payload must not repaint: idle calibration runs at
  // <= 2 req/min and rebuilding rows under the pointer would eat clicks.
  assert.ok(source.includes('if (quiet && sidebarDataReady && key === lastKey && container.firstElementChild) return;'));
  assert.ok(source.includes('startPolling()'));
  assert.ok(source.includes('}, 30_000);'));
  assert.ok(source.includes("if (doc.visibilityState === 'hidden' || !list || !list.isConnected || list.offsetParent === null) return;"));
  // Cleanup stops the poll; a removed list must not keep a timer alive.
  assert.ok(source.includes('doc.defaultView?.clearInterval?.(pollTimer);'));
});

test('a missing header must not leave the switch dead', () => {
  // mount() used to call cleanup() when findHeader() missed even once, and only a
  // later DOM mutation could bring the chip back.
  assert.ok(source.includes("if (!found) { noteLoss('no-header'); return; }"));
  assert.ok(source.includes("pageLog('switch-remounted', lostReason)"));
  assert.ok(source.includes("pageLog('switch-lost', reason)"));
  assert.ok(source.includes('}, 1000);'));
  // After three misses in the editing area, hand the sidebar back instead of trapping it.
  assert.ok(source.includes("pageLog('switch-lost', 'reverted-workspaces')"));
  assert.ok(source.includes("if (lostTicks === 3 && mode === 'editing')"));
});

test('only the navigation entry switches the sidebar, not any button with that text', () => {
  assert.equal(source.includes("if (target && PANEL_LABELS.has(text(target.textContent)) && mode !== 'editing') setMode('editing');"), false);
  assert.ok(source.includes('if (target === entry || entry.contains(target)) setMode(\'editing\');'));
});

test('sidebar always boots into 工作区 even if localStorage had editing', () => {
  assert.equal(source.includes("localStorage?.getItem(MODE_KEY) === 'editing'"), false);
  assert.equal(source.includes('localStorage?.setItem(MODE_KEY'), false);
  assert.ok(source.includes('localStorage?.removeItem(MODE_KEY)'));
});

test('a replaced label span still gets the switch, and a lost header stays findable', () => {
  assert.ok(source.includes('else header.insertBefore(trigger, header.firstChild);'));
  assert.ok(source.includes('for (const header of doc.querySelectorAll(`[${SWITCH_HOST}]`))'));
});

test('the shipped label is hidden on every pass, so a recreated label cannot show twice', () => {
  // React recreates the label span; hiding it once at mount left "工作区 ⌄ 工作区".
  assert.ok(source.includes('if (LABELS.has(text(span.textContent))) span.style.display = \'none\';'));
  assert.ok(source.includes('if (trigger?.contains(span)) continue;'));
  assert.ok(source.includes('if (chip !== trigger) chip.remove();'));
  // A replaced span is followed, not treated as a reason to rebuild.
  assert.ok(source.includes('if (found.span) mounted.span = found.span;'));
  assert.equal(source.includes('mounted.span === found.span'), false);
});

test('clicking a child session row forwards its sessionId through areaBus.navigate', () => {
  assert.ok(source.includes('openProject(project, session.sessionId)'));
  assert.ok(source.includes("if (!areaBus.navigate(project.projectId, sessionId, 'cut')) return;"));
});
