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
  assert.equal(sent.at(-1), false, 'a truly missing header restores Studio navigation');
  handoff.update(embedded);
  assert.equal(sent.at(-1), false, 'other sidebar state updates must not restart the grace period');
  handoff.update({ ...embedded, useStudioSidebar: true, mounted: true });
  assert.equal(sent.at(-1), false, 'manual fallback is immediate');
  handoff.update({ ...embedded, embedded: false, mounted: true });
  assert.equal(sent.at(-1), false, 'immersive mode keeps Studio navigation');
  handoff.update(embedded);
  handoff.dispose();
  assert.equal(timers.size, 0);
});
