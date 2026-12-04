import test from 'node:test';
import assert from 'node:assert/strict';
import { findSidebarFrame, focusSidebar, trackStudioReturn } from '../src/studio/focus-layout.mjs';

function fixture(initial = false) {
  let collapsed = initial;
  let listener;
  let pending = [];
  let toggles = 0;
  const frame = { isConnected: true, style: { gridTemplateColumns: '0px minmax(0px, 1fr)' }, hasAttribute: name => name === 'data-sidebar-collapsed' && collapsed };
  class Observer {
    constructor(fn) { listener = fn; }
    observe() {}
    takeRecords() { const records = pending; pending = []; return records; }
    disconnect() { listener = null; }
  }
  const toggle = () => {
    if (listener) pending.push({ oldValue: collapsed ? 'true' : null });
    toggles++;
    collapsed = !collapsed;
  };
  const flush = () => { const records = pending; pending = []; listener?.(records); };
  return { frame, Observer, toggle, flush, get toggles() { return toggles; }, get collapsed() { return collapsed; } };
}

test('uses the app frame, even when the drawer reserves no horizontal space', () => {
  const { frame } = fixture();
  const seat = { closest: name => name === '[data-global-panel]' ? { parentElement: frame } : null };
  assert.equal(findSidebarFrame(seat), frame);
  assert.equal(findSidebarFrame(null), null);
});

test('closes an expanded sidebar and restores it once on exit', () => {
  const f = fixture();
  const leave = focusSidebar(f);
  assert.equal(f.collapsed, true);
  leave(); leave();
  assert.equal(f.collapsed, false);
  assert.equal(f.toggles, 2);
});

test('does not change an already closed sidebar', () => {
  const f = fixture(true);
  focusSidebar(f)();
  assert.equal(f.toggles, 0);
});

test('keeps a manual reopen or manual reopen-and-reclose after leaving', () => {
  for (const closeAgain of [true, false]) {
    const f = fixture();
    const leave = focusSidebar(f);
    f.flush(); f.toggle();
    if (closeAgain) f.toggle();
    leave();
    assert.equal(f.collapsed, closeAgain);
    assert.equal(f.toggles, closeAgain ? 3 : 2);
  }
});

test('returns to the previous host panel without touching the session', () => {
  let current = 'plugins';
  let listener;
  const layout = { panelInfo: { getSnapshot: () => ({ activePanelId: current }), subscribe(fn) { listener = fn; return () => { listener = null; }; } },
    selectPanel(value) { current = value; listener?.(); } };
  const navigation = trackStudioReturn(layout, 'studio');
  layout.selectPanel('studio');
  navigation.returnToDsh();
  assert.equal(current, 'plugins');
  layout.selectPanel(null); layout.selectPanel('studio'); navigation.returnToDsh();
  assert.equal(current, null);
  navigation.dispose();
  assert.equal(listener, null);
});
