import assert from 'node:assert/strict';
import test from 'node:test';
import { createAreaBus } from '../src/host/area-bus.mjs';
import { installStudioNavigation } from '../src/studio/studio-navigation.mjs';

const origin = 'http://127.0.0.1:9999';
const target = { projectId: 'project1', sessionId: 'chat-1', requestId: 1 };
const message = target => ({ type: 'no996-openfilm:navigate', version: 1, ...target });

function frame(path = '/', state = null) {
  const win = new EventTarget();
  const replies = [], reports = [];
  win.parent = { postMessage: (reply, to) => { assert.equal(to, origin); replies.push(reply); } };
  win.location = { pathname: path, assign: next => { win.location.pathname = next; } };
  win.CustomEvent = CustomEvent;
  win.Event = Event;
  win.PopStateEvent = Event;
  win.history = {
    state,
    replaceState(next, _title, path) { this.state = next; if (path) win.location.pathname = path; },
    pushState(next, title, path) { this.replaceState(next, title, path); },
  };
  installStudioNavigation({ win, parentOrigin: origin, targetOrigin: origin, desktop: false, reportProject: force => reports.push(force) });
  const send = (data, sender = win.parent, eventOrigin = origin) => {
    const event = new Event('message');
    Object.assign(event, { data, source: sender, origin: eventOrigin });
    win.dispatchEvent(event);
  };
  const shown = detail => win.dispatchEvent(new CustomEvent('no996-openfilm:editing-shown', { detail }));
  return { win, replies, reports, send, shown };
}

test('sidebar ownership and allowed actions are isolated from exact session navigation', () => {
  const bus = createAreaBus();
  bus.navigate(target.projectId, target.sessionId);
  bus.setSidebarMounted(true);
  bus.setArea('editing');
  bus.setStudioSidebar(true);
  assert.deepEqual(bus.sidebar(), { mounted: true, area: 'editing', useStudioSidebar: true });
  assert.equal(bus.command('new-chat', '../invalid'), false);
  assert.equal(bus.command('reload', 'project1'), false);
  assert.equal(bus.command('network-request'), false);
  assert.equal(bus.command('new-chat', 'project1'), true);
  const older = bus.pendingCommand();
  assert.equal(bus.command('library'), true);
  bus.clearCommand(older);
  assert.deepEqual(bus.pendingCommand(), { type: 'command', action: 'library' });
  bus.clearCommand(bus.pendingCommand());
  assert.equal(bus.pendingCommand(), null);
  assert.deepEqual(bus.pendingTarget(), target);
});

test('only the verified parent can change sidebar ownership or invoke a bounded UI action', () => {
  const studio = frame();
  const actions = [];
  studio.win.addEventListener('no996:chrome-command', event => actions.push(event.detail));
  const sidebar = { type: 'no996-openfilm:sidebar-state', version: 1, external: true };
  assert.equal(studio.win.__no996ExternalNavigation, true, 'embedded frame hides native navigation before handshake');
  studio.send({ ...sidebar, external: false }, {});
  studio.send({ ...sidebar, external: false }, studio.win.parent, 'https://other.invalid');
  assert.equal(studio.win.__no996ExternalNavigation, true);
  studio.send(sidebar);
  assert.equal(studio.win.__no996ExternalNavigation, true);
  studio.send({ ...sidebar, external: false });
  assert.equal(studio.win.__no996ExternalNavigation, false);
  const command = { type: 'no996-openfilm:chrome-command', version: 1 };
  studio.send({ ...command, action: 'reload', projectId: 'project1' });
  studio.send({ ...command, action: 'unlist', projectId: '../wrong' });
  studio.send({ ...command, action: 'library' }, {});
  studio.send({ ...command, action: 'new-chat', projectId: 'project1' });
  assert.deepEqual(actions, [{ action: 'new-chat', projectId: 'project1' }]);
  studio.win.dispatchEvent(new Event('no996:studio-chrome-ready'));
  studio.win.dispatchEvent(new CustomEvent('no996:workbench-summary', { detail: { points: 0, token: 'never forwarded' } }));
  assert.deepEqual(studio.replies, [{ type: 'no996-openfilm:chrome-ready', version: 1 }, { type: 'no996-openfilm:workbench-summary', version: 1, points: 0 }]);
});

test('only verified parent updates visibility and invalidates account; repeats do not wake the frame', () => {
  const studio = frame();
  const observed = [];
  studio.win.addEventListener('no996:surface-visible', () => observed.push(studio.win.__no996SurfaceVisible));
  studio.win.addEventListener('no996-auth-changed', () => observed.push('account'));
  const state = { type: 'no996-openfilm:surface-visible', version: 1, visible: false };
  const account = { type: 'no996-openfilm:account-changed', version: 1 };
  studio.send(state, {});
  studio.send(account, studio.win.parent, 'https://foreign.invalid');
  studio.send(state);
  studio.send(state);
  studio.send({ ...state, visible: true });
  studio.send(account);
  assert.deepEqual(observed, [false, true, 'account']);
});

test('embedded theme is accepted only from the verified parent and cleared on immersive mode', () => {
  const studio = frame();
  const themes = [];
  studio.win.addEventListener('no996:host-theme', () => themes.push(studio.win.__no996HostTheme));
  const state = { type: 'no996-openfilm:presentation-state', version: 1, mode: 'embedded', theme: 'dark' };
  studio.send(state, {});
  studio.send(state, studio.win.parent, 'https://foreign.invalid');
  studio.send(state);
  studio.send(state);
  studio.send({ ...state, theme: 'light' });
  studio.send({ ...state, mode: 'focus' });
  assert.deepEqual(themes, ['dark', 'light', null]);
});

test('a stale project report or ACK cannot overtake the current exact target', () => {
  const bus = createAreaBus();
  const events = [];
  bus.subscribe(event => events.push(event));
  assert.equal(bus.navigate('project1', 'chat-1'), true);
  assert.deepEqual(bus.pendingTarget(), target);
  assert.equal(bus.reportProject('project1'), false, 'URL is not a chat ACK');
  assert.equal(bus.navigate('project2', 'chat-2'), true);
  const newest = bus.pendingTarget();
  assert.equal(bus.acknowledge({ ...target, status: 'ready' }), false);
  assert.equal(bus.acknowledge({ ...newest, sessionId: 'chat-1', status: 'ready' }), false);
  assert.equal(bus.reportProject('project1'), false);
  assert.equal(bus.pendingTarget(), newest, 'the target can be replayed on the next frame boot');
  assert.equal(bus.acknowledge({ ...newest, status: 'ready' }), true);
  assert.equal(bus.pendingTarget(), null);
  assert.deepEqual(events.at(-1), { type: 'project', projectId: 'project2' });
});

test('batch work stays in the same document and selects exactly its child with cut requested', () => {
  const studio = frame('/projects/parent1');
  const selected = [];
  studio.win.addEventListener('no996-openfilm:select-session', event => selected.push(event.detail));
  studio.win.location.assign = () => { assert.fail('batch open must not reload'); };
  const open = (projectId, conversation) => studio.win.dispatchEvent(new CustomEvent('no996-openfilm:open-work', { cancelable: true, detail: { projectId, conversation } }));
  assert.equal(open('partAAA', 'work-a'), false);
  assert.equal(open('partBBB', 'work-b'), false);
  assert.equal(open('partAAA', '../wrong'), true);
  assert.equal(studio.win.location.pathname, '/projects/partBBB');
  assert.deepEqual(selected.map(row => [row.projectId, row.sessionId, row.editor]), [['partAAA', 'work-a', 'cut'], ['partBBB', 'work-b', 'cut']]);
  const retained = frame(studio.win.location.pathname, structuredClone(studio.win.history.state));
  retained.shown(retained.win.__no996PendingSession);
  assert.equal(retained.replies.length, 0, 'local work does not impersonate a Host ACK');
  studio.send(message({ projectId: 'partAAA', sessionId: 'work-a', editor: 'cut', requestId: 3 }));
  studio.shown(studio.win.__no996PendingSession);
  assert.equal(studio.replies.at(-1)?.requestId, 3, 'the actual DSH header handoff gets its own ACK');
});

test('invalid session input does not turn into a project-only navigation', () => {
  const bus = createAreaBus();
  assert.equal(bus.navigate('project1', '../bad'), false);
  assert.equal(bus.pendingTarget(), null);
  assert.equal(bus.navigate('project1'), true);
  assert.equal(bus.reportProject('project2'), false);
  assert.equal(bus.reportProject('project1'), true);
  assert.equal(bus.pendingTarget(), null);
});

test('project-only Cut handoff stays out of chat and ignores late or invalid navigation', () => {
  const bus = createAreaBus();
  const studio = frame();
  const cuts = [];
  studio.win.addEventListener('no996-openfilm:cut-request', () => cuts.push(studio.win.__no996PendingCut));
  assert.equal(bus.navigate('project1', undefined, 'cut'), true);
  const first = bus.pendingTarget();
  assert.equal(bus.navigate('project2', undefined, 'cut'), true);
  const second = bus.pendingTarget();
  studio.send(message(second));
  studio.send(message(first));
  studio.send(message(second));
  studio.send(message({ ...first, requestId: 3, sessionId: '../bad' }));
  studio.send(message({ ...first, requestId: 4, editor: 'unknown' }));
  studio.send(message({ ...first, requestId: undefined }));
  assert.equal(studio.win.location.pathname, '/projects/project2');
  assert.deepEqual(cuts, [{ projectId: 'project2', requestId: 2 }]);
  assert.equal(studio.win.__no996PendingSession, undefined);
  assert.equal(studio.win.history.state.__no996EditingTarget, undefined);
  assert.equal(bus.reportProject('project2'), true);
  assert.equal(bus.navigate('project1', '../bad', 'cut'), false);
  assert.equal(bus.navigate('project1', undefined, 'unknown'), false);
  studio.win.location.pathname = '/projects/project1';
  studio.win.dispatchEvent(new Event('popstate'));
  assert.equal(studio.win.__no996PendingCut, undefined);
});

test('Cut waits for the exact session ACK and persists beyond chat consuming the request', () => {
  const studio = frame();
  const first = { ...target, editor: 'cut' };
  const next = { ...first, sessionId: 'chat-2', requestId: 2 };
  studio.send(message(first));
  studio.send(message(next));
  studio.shown(first);
  assert.equal(studio.win.__no996PendingCut, undefined);
  studio.win.__no996PendingSession = undefined;
  studio.shown(next);
  studio.shown(first);
  assert.deepEqual(studio.win.__no996PendingCut, next);
  assert.equal(studio.replies.length, 1);
  studio.win.__no996PendingCut = undefined;
  studio.send(message(next));
  assert.equal(studio.win.__no996PendingCut, undefined, 'replay cannot override a later manual tab choice');
  studio.send(message({ ...first, requestId: 3 }));
  studio.shown(next);
  assert.equal(studio.win.__no996PendingCut, undefined);
});

test('reload reopens the exact target, duplicates do not reset it, and user selection clears it', () => {
  const old = frame();
  old.send(message(target));
  assert.deepEqual(old.win.__no996PendingSession, target);
  assert.equal(old.win.location.pathname, '/projects/project1');
  const fresh = frame(old.win.location.pathname, structuredClone(old.win.history.state));
  assert.deepEqual(fresh.win.__no996PendingSession, target);
  const retained = fresh.win.__no996PendingSession;
  fresh.send(message(target));
  assert.equal(fresh.win.__no996PendingSession, retained);
  fresh.shown({ ...target, requestId: 2 });
  assert.equal(fresh.replies.length, 0);
  fresh.shown(target);
  assert.deepEqual(fresh.replies[0], { type: 'no996-openfilm:navigation-result', version: 1, ...target, status: 'ready' });
  fresh.shown({ projectId: target.projectId, sessionId: 'other-chat' });
  assert.equal(frame(fresh.win.location.pathname, fresh.win.history.state).win.__no996PendingSession, undefined);
});

test('foreign messages are ignored and leaving the route cancels an unresolved handoff', () => {
  const testFrame = frame();
  testFrame.send(message(target), testFrame.win.parent, 'https://foreign.invalid');
  testFrame.send(message(target), {});
  assert.equal(testFrame.win.__no996PendingSession, undefined);
  testFrame.send(message(target));
  testFrame.win.history.pushState({}, '', '/projects/project2');
  testFrame.win.dispatchEvent(new Event('popstate'));
  assert.equal(testFrame.win.__no996PendingSession, undefined);
  assert.equal(testFrame.replies[0]?.status, 'cancelled');
  assert.deepEqual(testFrame.reports, [true]);
});
