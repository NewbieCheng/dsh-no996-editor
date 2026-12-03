import test from 'node:test';
import assert from 'node:assert/strict';
import { startDesktopStudio } from '../src/studio/panel-failure.mjs';

test('desktop bootstrap preserves Host failures instead of masking them with console 503', async () => {
  for (const error of [Object.assign(new Error('host'), { code: 'STUDIO_START', httpStatus: 503 }), Object.assign(new Error('host'), { httpStatus: 503 }), Object.assign(new Error('denied'), { code: 'DSH_ORIGIN_REJECTED', httpStatus: 403 })]) {
    let called = false;
    await assert.rejects(startDesktopStudio(async () => { throw error; }, async () => { called = true; }), actual => actual === error);
    assert.equal(called, false);
  }
});

test('desktop fallback is reserved for missing route and transport failure', async () => {
  for (const error of [Object.assign(new Error('missing'), { httpStatus: 404 }), new TypeError('network')]) {
    assert.equal(await startDesktopStudio(async () => { throw error; }, async () => 'legacy'), 'legacy');
  }
  assert.equal(await startDesktopStudio(async () => 'host', async () => 'legacy'), 'host');
});

test('an aborted bootstrap never starts a console fallback', async () => {
  const controller = new AbortController();
  controller.abort();
  let called = false;
  await assert.rejects(startDesktopStudio(async () => { throw new Error('aborted'); }, async () => { called = true; }, controller.signal));
  assert.equal(called, false);
});
