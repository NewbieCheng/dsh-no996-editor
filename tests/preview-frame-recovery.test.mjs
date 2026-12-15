import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';

const source = readFileSync('patches/1400-ProjectView.patch', 'utf8').split('\n')
  .filter(line => /^[+ ]/.test(line)).map(line => line.slice(1)).join('\n');

test('P02: managed preview timeout counts foreground time only and releases every timer', () => {
  const body = source.slice(source.indexOf('function watchPreviewFrame('), source.indexOf('function reportPreviewWait('));
  let now = 0;
  const timers = new Map();
  const listeners = new Set();
  const document = {
    hidden: false,
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn),
  };
  const window = {
    setTimeout(fn, ms) { timers.set(fn, now + ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  };
  const tick = ms => {
    now += ms;
    for (const [fn, end] of [...timers]) if (end <= now) fn();
  };
  const hide = hidden => { document.hidden = hidden; for (const fn of listeners) fn(); };
  const watch = runInNewContext(transformSync(body, { loader: 'ts' }).code + '\nwatchPreviewFrame', { window, document, performance: { now: () => now } });
  const elapsed = [];
  const cancel = watch(ms => elapsed.push(ms));
  tick(5000);
  hide(true);
  tick(60000);
  hide(false);
  tick(9999);
  assert.deepEqual(elapsed, []);
  tick(1);
  tick(30000);
  assert.deepEqual(elapsed, [15000]);
  assert.equal(listeners.size, 0);
  assert.equal(timers.size, 0);
  cancel();
  const cleanup = watch(() => assert.fail('unmounted or recovered preview timed out'));
  tick(14999);
  cleanup();
  hide(true);
  hide(false);
  tick(20000);
  assert.equal(listeners.size + timers.size, 0);
});

test('P02: uncommitted timeline is read-only; retry refreshes the revision without publishing or writing', () => {
  assert.match(source, /!film\.film && <div data-timeline-pending/);
  assert.match(source, /\{film\.film && <div [^>]*data-timeline-scope="main"/);
  assert.doesNotMatch(source, /\(film\.film \|\| previewError\) &&/);
  const retry = source.slice(source.indexOf('const retryFrame ='), source.indexOf('const offerRetry ='));
  assert.match(retry, /film\.refresh\(\)/);
  assert.doesNotMatch(retry, /present\(|\.edit\(|\.reload\(|\.export\(/);
  assert.match(source, /const onInfo = [\s\S]{0,250}PREVIEW_FRAME_RECOVERED/);
});
