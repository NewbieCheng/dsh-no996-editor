import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

// 性能页的三个动作（读策略 / 存策略 / 消费一次自动重建）直接决定面板会不会重载，
// 所以除了纯函数，还要把路由这一层钉住：谁准入、哪些动作存在、自动判断会不会真的翻转。
const sandbox = mkdtempSync(join(tmpdir(), 'no996-perf-route-'));
process.env.NO996_STUDIO_PREFS = join(sandbox, 'studio-prefs.json');

const { createPerfRoutes } = await import('../src/studio/studio-controller/routes/perf.mjs');

const BROWSER = { id: 'browser' };
const makeCtx = (peer = BROWSER) => ({ connection: { admit: () => ({ peer }), browserPeer: BROWSER } });

function fakeRes() {
  return {
    status: 0,
    body: '',
    setHeader() {},
    writeHead(status) { this.status = status; return this; },
    end(chunk = '') { this.body = chunk; return this; },
  };
}

const request = (payload) => ({
  method: 'POST',
  headers: {},
  async *[Symbol.asyncIterator]() {
    if (payload !== undefined) yield Buffer.from(JSON.stringify(payload));
  },
});

function mount(metrics = { snapshot: () => ({ ok: true }), recordResident: () => true }) {
  const route = createPerfRoutes({ ctx: makeCtx(), register: (spec) => spec, track: (spec) => spec, metrics });
  return route.handler;
}

const call = async (handler, payload) => {
  const res = fakeRes();
  await handler(request(payload), res);
  return { status: res.status, body: res.body ? JSON.parse(res.body) : null };
};

test('preferences start adaptive and the auto judge has real thresholds', async () => {
  const { status, body } = await call(mount(), { action: 'preferences' });
  assert.equal(status, 200);
  assert.equal(body.prefs.resident, 'auto');
  assert.equal(body.prefs.advanced.memoryMb, 900);
  assert.equal(body.decide.reload, false, 'no sample yet, so nothing to reload');
});

test('a saved policy comes back on the next read', async () => {
  const handler = mount();
  const saved = await call(handler, { action: 'preferences-save', prefs: { resident: 'off', advanced: { jankMs: 40, memoryMb: 1000, cooldownSec: 60 } } });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.prefs.resident, 'off');
  const readBack = await call(handler, { action: 'preferences' });
  assert.equal(readBack.body.prefs.resident, 'off');
  assert.equal(readBack.body.prefs.advanced.jankMs, 40);
  // 回到自动，给后面的判断用
  await call(handler, { action: 'preferences-save', prefs: { resident: 'auto' } });
});

test('a heavy resident sample makes the next visit ask for one reload, then the cooldown applies', async () => {
  const handler = mount();
  await handler(request({ action: 'sample', kind: 'resident', memoryMb: 2000, jankMs: 12 }), fakeRes());
  const decide = await call(handler, { action: 'preferences' });
  assert.equal(decide.body.decide.reload, true, 'memory above threshold should trigger a rebuild');

  const consumed = fakeRes();
  await handler(request({ action: 'consumed' }), consumed);
  assert.equal(consumed.status, 204);

  const afterCooldown = await call(handler, { action: 'preferences' });
  assert.equal(afterCooldown.body.decide.reload, false, 'cooldown suppresses a second rebuild');
});

test('unknown actions, foreign peers and non-POST are refused', async () => {
  const handler = mount();
  assert.equal((await call(handler, { action: 'optimize-everything' })).status, 400);

  const foreign = createPerfRoutes({ ctx: makeCtx({ id: 'other' }), register: (spec) => spec, track: (spec) => spec, metrics: { snapshot: () => ({}) } });
  const foreignRes = fakeRes();
  await foreign.handler(request({ action: 'preferences' }), foreignRes);
  assert.equal(foreignRes.status, 403);

  const res = fakeRes();
  await handler({ method: 'GET', headers: {} }, res);
  assert.equal(res.status, 405);
});

test.after(() => rmSync(sandbox, { recursive: true, force: true }));
