import assert from 'node:assert/strict';
import test from 'node:test';
import { createSidebarHandoff } from '../src/studio/sidebar-handoff.mjs';

test('embedded starts without a native drawer; transient header replacement does not re-open it', () => {
  const sent = [];
  const timers = new Map();
  let sequence = 0;
  const handoff = createSidebarHandoff(value => sent.push(value), { later: fn => (timers.set(++sequence, fn), sequence), cancel: id => timers.delete(id) });
  const embedded = { embedded: true, mounted: false, useStudioSidebar: false };
  const expire = () => { for (const [id, fn] of timers) { timers.delete(id); fn(); } };
  handoff.update(embedded);
  handoff.update({ ...embedded, mounted: true });
  expire();
  assert.deepEqual(sent, [true, true]);
  handoff.update(embedded);
  expire();
  assert.equal(sent.at(-1), true, 'loading must not introduce a second drawer');
  handoff.update({ ...embedded, useStudioSidebar: true, mounted: true });
  assert.equal(sent.at(-1), true, 'legacy preference cannot override embedded mode');
  handoff.update({ ...embedded, embedded: false, mounted: true });
  assert.equal(sent.at(-1), false, 'immersive mode keeps Studio navigation');
  handoff.update(embedded);
  handoff.dispose();
  assert.equal(timers.size, 0);
});
