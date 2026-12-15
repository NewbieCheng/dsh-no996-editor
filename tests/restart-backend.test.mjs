import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackendRestart, requestBackendRestart, STUDIO_WAIT_MS } from '../src/studio/restart-backend.mjs';

test('restart closes then starts and reports success only when ready', async () => {
  const steps = [];
  const restart = createBackendRestart({ close: async () => steps.push('close'), start: async () => steps.push('start') });
  assert.deepEqual(await restart(), { ok: true });
  assert.deepEqual(steps, ['close', 'start']);
});

test('timed-out teardown keeps restart locked until it settles', async () => {
  let release;
  let starts = 0;
  const close = new Promise(resolve => { release = resolve; });
  const restart = createBackendRestart({ close: () => close, start: () => { starts++; }, timeoutMs: 5 });
  const first = restart();
  assert.equal((await restart()).code, 'RESTART_IN_PROGRESS');
  assert.equal((await first).code, 'RESTART_TIMEOUT');
  assert.equal((await restart()).code, 'RESTART_IN_PROGRESS');
  assert.equal(starts, 0);
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(starts, 1);
  assert.equal((await restart()).ok, true);
});

test('a failed close never starts Studio and client requires explicit success', async () => {
  const restart = createBackendRestart({ close: () => { throw Object.assign(new Error(), { code: 'STUDIO_CLOSE' }); }, start: () => assert.fail('must not start') });
  assert.deepEqual(await restart(), { ok: false, code: 'STUDIO_CLOSE' });
  assert.equal(STUDIO_WAIT_MS, 45_000);
  assert.deepEqual(await requestBackendRestart(async (_url, options) => {
    assert.equal(options.method, 'POST');
    assert.ok(options.signal);
    return { ok: false, json: async () => ({ ok: false, code: 'STUDIO_CLOSE' }) };
  }), { ok: false, code: 'STUDIO_CLOSE' });
  assert.deepEqual(await requestBackendRestart(async () => { throw new DOMException('timeout', 'TimeoutError'); }), { ok: false, code: 'RESTART_TIMEOUT' });
});
