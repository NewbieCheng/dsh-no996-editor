import assert from 'node:assert/strict';
import test from 'node:test';
import { Readable } from 'node:stream';
import { createPerfMetrics } from '../src/host/perf-metrics.mjs';
import { createPerfRoutes } from '../src/studio/studio-controller/routes/perf.mjs';

function harness({ admit = { peer: { id: 'browser' } }, metrics = createPerfMetrics() } = {}) {
  const routes = [];
  const ctx = {
    connection: {
      browserPeer: { id: 'browser' },
      admit: () => admit,
    },
  };
  createPerfRoutes({ ctx, metrics, register: route => { routes.push(route); return route; }, track: route => route });
  const route = routes[0];
  return { route, metrics };
}

async function call(route, { method = 'POST', body = {} } = {}) {
  const payload = Buffer.from(JSON.stringify(body));
  const req = Readable.from([payload]);
  req.method = method;
  req.headers = { 'content-type': 'application/json', 'content-length': String(payload.length) };
  const chunks = [];
  const res = {
    status: 0,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    writeHead(status, extra) { this.status = status; if (extra) Object.assign(this.headers, extra); return this; },
    end(chunk) { if (chunk) chunks.push(Buffer.from(chunk)); this.done = true; return this; },
    json() { return JSON.parse(Buffer.concat(chunks).toString('utf8')); },
  };
  await route.handler(req, res);
  return res;
}

test('the perf route answers one read-only snapshot', async () => {
  const { route, metrics } = harness();
  metrics.recordEnter(420);
  metrics.recordRebuild(800, { reason: 'mode-switch' });
  const res = await call(route, { body: { action: 'snapshot' } });
  assert.equal(res.status, 200);
  const body = res.json();
  assert.equal(body.enter.last, 420);
  assert.equal(body.rebuild.reasons[0].reason, 'mode-switch');
  assert.deepEqual(body.slow, { enter: false, export: false, resident: false });
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('only a snapshot is allowed: no reset, no tuning', async () => {
  const { route } = harness();
  for (const action of ['', 'reset', 'optimize', 'clear', 'sample-junk']) {
    const res = await call(route, { body: { action } });
    assert.equal(res.status, 400, `${action || '(empty)'} is refused`);
    assert.equal(res.json().code, 'PERF_ACTION');
  }
});

test('another browser peer or a non-admitted connection gets nothing', async () => {
  const wrongPeer = harness({ admit: { peer: { id: 'other' } } });
  const peer = await call(wrongPeer.route, { body: { action: 'snapshot' } });
  assert.equal(peer.status, 403);
  assert.equal(peer.json().code, 'DSH_BROWSER_REQUIRED');

  const rejected = harness({ admit: { rejection: 401 } });
  const denied = await call(rejected.route, { body: { action: 'snapshot' } });
  assert.equal(denied.status, 401);
  assert.equal(denied.json().code, 'DSH_SESSION_REQUIRED');

  const { route } = harness();
  const get = await call(route, { method: 'GET' });
  assert.equal(get.status, 405);
});

test('the page may report its own samples, and only well-formed ones land', async () => {
  const { route, metrics } = harness();
  const sent = await call(route, { body: { action: 'sample', kind: 'rebuild', ms: 640, reason: 'mode-switch' } });
  assert.equal(sent.status, 204);
  const resident = await call(route, { body: { action: 'sample', kind: 'resident', memoryMb: 310, callbacksPerSecond: 42 } });
  assert.equal(resident.status, 204);
  const snap = await call(route, { body: { action: 'snapshot' } });
  assert.equal(snap.json().rebuild.count, 1);
  assert.equal(snap.json().rebuild.reasons[0].reason, 'mode-switch');
  assert.equal(snap.json().resident.memoryMb, 310);

  const bad = await call(route, { body: { action: 'sample', kind: 'rebuild', ms: -1 } });
  assert.equal(bad.status, 400);
  assert.equal(bad.json().code, 'PERF_SAMPLE');
  assert.equal(metrics.snapshot().rebuild.count, 1, 'a refused sample changes nothing');
});
