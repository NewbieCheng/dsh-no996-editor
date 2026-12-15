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

test('desktop retries an empty 400 through loopback but preserves explicit refusals', async () => {
  const fail = fields => async () => { throw Object.assign(new Error('host'), fields); };
  const bare = { httpStatus: 400, emptyResponse: true };
  assert.equal(await startDesktopStudio(fail(bare), async () => 'ready'), 'ready');
  for (const fields of [{ ...bare, emptyResponse: false }, { ...bare, code: 'DSH_SESSION_REQUIRED' }, { ...bare, httpStatus: 401 }, { ...bare, httpStatus: 403 }]) {
    await assert.rejects(startDesktopStudio(fail(fields), async () => 'unexpected'), /host/);
  }
  await assert.rejects(startDesktopStudio(fail(bare), fail({ message: 'HTTP 503 (console)' })), /503/);
  await assert.rejects(startDesktopStudio(fail(bare), fail({ message: 'offline' })), /host/);
});

test('desktop fallback handles missing route and transport failure', async () => {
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
