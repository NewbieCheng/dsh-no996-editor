// 「重启后台」必须真的重启后端，而不是只刷新页面：
// 关掉 runtime 与代理、再 ensureStarted；且只能由已鉴权的本窗口触发。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const controller = readFileSync(new URL('../src/studio/studio-controller.mjs', import.meta.url), 'utf8');
const footer = readFileSync(new URL('../src/ui/editing-footer.mjs', import.meta.url), 'utf8');

test('the route closes the runtime and every proxy before starting again', () => {
  assert.match(controller, /path: '\/api\/no996-openfilm\/restart-backend'/);
  const body = controller.slice(controller.indexOf('/api/no996-openfilm/restart-backend'));
  assert.match(body, /await runtime\.close\(\)/, 'the studio process is stopped');
  assert.match(body, /proxies\.clear\(\)/, 'the proxies are dropped so the shell reconnects');
  assert.match(body, /await runtime\.ensureStarted\(\)/, 'and it is started again');
  assert.match(body, /admission\.peer\.id !== ctx\.connection\.browserPeer\.id/, 'only this window may do it');
});

test('the footer item restarts the backend, then reloads only the editing frame', () => {
  assert.match(footer, /重启后台/);
  assert.match(footer, /restart-backend', \{ method: 'POST'/);
  assert.match(footer, /finally\(\(\) => command\(openStudio, 'reload'\)\)/, 'a failed restart still reloads the frame');
  assert.match(footer, /刷新剪辑台/, 'the plain reload stays available');
});

test('the account footer is registered in the editing area even when Studio owns the sidebar', () => {
  const entry = readFileSync(new URL('../src/studio/studio-entry.js', import.meta.url), 'utf8');
  const line = entry.split('\n').find(l => l.includes('const enabled = mounted')) || '';
  assert.match(line, /area === 'editing'/, 'only the editing area borrows the seat');
  assert.doesNotMatch(line, /useStudioSidebar/, 'which sidebar draws itself must not decide whether the strip exists');
});

test('the workspace switch never mounts on a row inside the editing list', () => {
  const src = readFileSync(new URL('../src/ui/sidebar-editing.mjs', import.meta.url), 'utf8');
  assert.match(src, /looksSearch/, 'a real header is recognised by its search field');
  assert.match(src, /closest\?\.\(`\[\$\{LIST\}\]`\)/, 'rows in the editing list are refused even when they look like a header');
  assert.match(src, /for \(const strict of \[true, false\]\)/, 'the strict match is tried before the loose one');
});

test('folder and chevron glyphs are styled outside the editing list too', () => {
  const src = readFileSync(new URL('../src/ui/sidebar-editing.mjs', import.meta.url), 'utf8');
  assert.match(src, /\.n996-chevron\{display:none/, 'the chevron waits for hover in both sidebar modes');
  assert.match(src, /\.n996-folder-toggle:hover \.n996-folder\{display:none/, 'one glyph at a time, not two stacked');
});

test('the account footer mounts in the editing area regardless of presentation', () => {
  const entry = readFileSync(new URL('../src/studio/studio-entry.js', import.meta.url), 'utf8');
  const line = entry.split('\n').find(l => l.includes('const enabled = mounted')) || '';
  assert.match(line, /area === 'editing'/);
  assert.doesNotMatch(line, /getStudioPresentation/, 'focus presentation must not hide the strip');
});

test('an open dialog overlay is removed when the sidebar is torn down', () => {
  const src = readFileSync(new URL('../src/ui/sidebar-editing.mjs', import.meta.url), 'utf8');
  const line = src.split('\n').find(l => l.includes('querySelectorAll(`[${SWITCH}]')) || '';
  assert.ok(line.includes('${MODAL}'), 'a dialog left open must not keep a full-window scrim');
  assert.ok(line.includes('${TOAST}'), 'and a stale toast goes with it');
});
