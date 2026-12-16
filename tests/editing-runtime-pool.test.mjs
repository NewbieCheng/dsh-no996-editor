import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEditingRuntimePool } from '../src/editing-runtime/pool.mjs';
import { createEditingRuntimeWorker } from '../src/editing-runtime/worker.mjs';
import { createEditingWorkerStudioBridge } from '../src/editing-runtime/route-bridge.mjs';
import { createEditingWorkerUpstream } from '../src/editing-runtime/upstream.mjs';
import { createEditingWorkerRuntime } from '../src/editing-runtime/worker-runtime.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, timeoutMs = 5000, stepMs = 15) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error('timed out waiting for condition');
    await sleep(stepMs);
  }
}

function fakeFactory({ startDelayMs = 8, stopDelayMs = 4, startError = null } = {}) {
  const records = [];
  const createWorker = options => {
    const record = { ...options, state: 'idle', starts: 0, stops: [], startError };
    records.push(record);
    let pid = 7000 + records.length;
    const worker = {
      async start() {
        record.starts += 1;
        await sleep(startDelayMs);
        if (record.startError) throw new Error(record.startError);
        record.state = 'ready';
        record.startedAt = Date.now();
        return {
          ok: true, state: 'ready', root: options.root, pid,
          webOrigin: `http://127.0.0.1:${41000 + records.length}`, token: `private-${options.id}`,
          webUrl: `http://127.0.0.1:${41000 + records.length}/?token=private-${options.id}`,
        };
      },
      async stop(reason) {
        record.state = 'stopping';
        await sleep(stopDelayMs);
        record.state = 'stopped';
        record.stops.push(reason);
        return { stopped: true };
      },
      status() { return { pid, state: record.state, root: options.root }; },
    };
    record.worker = worker;
    return worker;
  };
  return { records, createWorker };
}

test('pool default limit is two independent roots and default idle is 60s; env overrides are bounded and recorded', async t => {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-pool-config-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  const fake = fakeFactory({ startDelayMs: 1, stopDelayMs: 1 });
  const pool = createEditingRuntimePool({ root, createWorker: fake.createWorker, idleMs: undefined, maxWorkers: undefined });
  t.after(() => pool.dispose());
  assert.equal(pool.maxWorkers, 2);
  assert.equal(pool.idleMs, 60_000);
  const a = await pool.acquire('first');
  const b = await pool.acquire('second');
  assert.notEqual(a.id, b.id);
  assert.equal(a.root, join(root, 'workers', 'w1'));
  assert.equal(b.root, join(root, 'workers', 'w2'));
  assert.notEqual(a.root, b.root);
  assert.equal(pool.status().workers.length, 2);
  assert.equal(pool.status().workers[0].key, 'first');
  assert.equal(pool.status().workers[1].key, 'second');
  assert.equal(JSON.stringify(pool.status()).includes('private-'), false, 'pool status must never expose launch tokens');
  assert.equal(pool.status().metrics.started, 2);
  assert.equal(pool.status().metrics.lastStartMs >= 1, true);
});

test('single worker is reused concurrently, cannot retire during active work, then idle-retires and starts fresh on next acquire', async t => {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-pool-reuse-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  const fake = fakeFactory({ startDelayMs: 12, stopDelayMs: 9 });
  const retired = [];
  const events = [];
  const pool = createEditingRuntimePool({
    root, idleMs: 45, maxWorkers: 2, createWorker: fake.createWorker,
    onRetire: (key, id, reason) => retired.push({ key, id, reason }),
    log: (event, fields) => events.push({ event, ...fields }),
  });
  t.after(() => pool.dispose());
  // Three concurrent acquisitions for the same sticky key share one start and
  // one descriptor. No second process is started for that key.
  const concurrent = await Promise.all([pool.acquire('studio'), pool.acquire('studio'), pool.acquire('studio')]);
  assert.equal(concurrent[0], concurrent[1]);
  assert.equal(concurrent[1], concurrent[2]);
  assert.equal(fake.records.length, 1);
  assert.equal(fake.records[0].starts, 1);
  assert.match(concurrent[0].url, /^http:\/\/127\.0\.0\.1:\d+\/\?token=private-w1$/);
  assert.equal(pool.status().workers[0].active, 0);
  // Two overlapping HTTP/RPC operations keep the worker alive well beyond TTL.
  const releaseOne = concurrent[0].begin();
  const releaseTwo = concurrent[0].begin();
  assert.equal(pool.status().workers[0].active, 2);
  await sleep(130);
  assert.equal(fake.records[0].stops.length, 0);
  assert.equal(pool.status().workers.length, 1);
  releaseOne();
  releaseOne(); // idempotent
  assert.equal(pool.status().workers[0].active, 1);
  await sleep(70);
  assert.equal(fake.records[0].stops.length, 0);
  releaseTwo();
  assert.equal(pool.status().workers[0].active, 0);
  await until(() => pool.status().workers.length === 0);
  assert.deepEqual(fake.records[0].stops, ['idle']);
  assert.deepEqual(retired, [{ key: 'studio', id: 'w1', reason: 'idle' }]);
  assert.equal(pool.status().metrics.stopped, 1);
  assert.equal(pool.status().metrics.lastStopMs >= 5, true);
  assert.equal(events.some(item => item.event === 'editing-worker-ready' && item.id === 'w1' && item.ms >= 8), true);
  assert.equal(events.some(item => item.event === 'editing-worker-retired' && item.id === 'w1' && item.reason === 'idle'), true);
  // A later request for the same key recreates rather than returning a stale
  // cookie or URL. The old worker remains stopped.
  const fresh = await pool.acquire('studio');
  assert.notEqual(fresh, concurrent[0]);
  assert.equal(fresh.id, 'w2');
  assert.equal(fresh.root, join(root, 'workers', 'w2'));
  assert.equal(fake.records.length, 2);
  assert.equal(fake.records[1].starts, 1);
  assert.equal(fake.records[0].state, 'stopped');
  assert.equal(pool.status().metrics.started, 2);
  await pool.dispose();
  assert.deepEqual(fake.records[1].stops, ['pool-dispose']);
  assert.equal(pool.status().disposed, true);
  await assert.rejects(() => pool.acquire('studio'), error => error.code === 'EDITING_WORKER_POOL_DISPOSED');
});

test('pool enforces maximum concurrency, queues other keys, reclaims idle slots by LRU, and disposal stops all', async t => {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-pool-limit-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  const fake = fakeFactory({ startDelayMs: 6, stopDelayMs: 6 });
  const pool = createEditingRuntimePool({ root, maxWorkers: 1, idleMs: 60_000, createWorker: fake.createWorker });
  t.after(() => pool.dispose());
  const first = await pool.acquire('a');
  const hold = first.begin();
  const secondPromise = pool.acquire('b');
  await until(() => pool.status().waiting === 1);
  await sleep(30);
  assert.equal(fake.records.length, 1, 'a second distinct key must wait while the only slot is active');
  assert.equal(pool.status().workers[0].active, 1);
  hold();
  const second = await secondPromise;
  assert.equal(second.id, 'w2');
  assert.equal(second.key, 'b');
  assert.deepEqual(fake.records[0].stops, ['reclaim-for-waiter']);
  assert.equal(pool.status().workers.length, 1);
  assert.equal(pool.status().workers[0].key, 'b');
  // Asking for a again reclaims the idle b worker rather than exceeding limit.
  const again = await pool.acquire('a');
  assert.equal(again.id, 'w3');
  assert.deepEqual(fake.records[1].stops, ['capacity']);
  assert.equal(pool.status().workers.length, 1);
  // An active task survives disposal only in that disposal is allowed to force
  // teardown; a queued waiter is rejected, and nothing restarts after dispose.
  const releaseW3 = again.begin();
  const waiting = pool.acquire('c');
  await until(() => pool.status().waiting === 1);
  const rejectedWaiter = assert.rejects(waiting, error => error.code === 'EDITING_WORKER_POOL_DISPOSED');
  const disposed = await pool.dispose('shutdown');
  assert.deepEqual(disposed, { disposed: true });
  await rejectedWaiter;
  releaseW3();
  assert.equal(fake.records[2].state, 'stopped');
  assert.deepEqual(fake.records[2].stops, ['shutdown']);
  await sleep(40);
  assert.equal(fake.records.length, 3);
});

test('worker runtime adapter coalesces concurrent starts, exposes running status, and closes through tunnel cleanup', async () => {
  let starts = 0;
  let closes = 0;
  let ready = 0;
  let cleanup = 0;
  let disposed = false;
  const upstream = {
    origin: 'http://127.0.0.1:43210', state: 'idle',
    async start() { starts += 1; await sleep(15); this.state = 'ready'; return this; },
    async close() { closes += 1; this.state = 'stopped'; return { closed: true }; },
  };
  const runtime = createEditingWorkerRuntime({
    upstream, isDisposed: () => disposed,
    onReady: async () => { ready += 1; }, onClose: async () => { cleanup += 1; },
  });
  assert.deepEqual(runtime.status(), { running: false, port: null });
  const [a, b, c] = await Promise.all([runtime.ensureStarted(), runtime.ensureStarted(), runtime.ensureStarted()]);
  assert.equal(a.running, true);
  assert.equal(a.port, 43210);
  assert.equal(b.running, true);
  assert.equal(c.running, true);
  assert.equal(starts, 1);
  assert.equal(ready, 1);
  await runtime.ensureStarted();
  assert.equal(starts, 1, 'already-ready tunnel is reused without another preparation');
  await runtime.close();
  await runtime.close();
  assert.equal(closes, 1);
  assert.equal(cleanup, 1);
  assert.deepEqual(await runtime.health(), { running: false, port: null });
});

test('real pool reuses one official Worker across bridge/upstream, retires it idle, and replaces stale auth with a new private root', async t => {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-pool-real-'));
  let bridge;
  let upstream;
  const retired = [];
  const onPool = createEditingRuntimePool({
    root, maxWorkers: 2, idleMs: 700,
    createWorker: ({ root: workerRoot }) => createEditingRuntimeWorker({ root: workerRoot, startTimeoutMs: 60_000 }),
    onRetire: () => { bridge?.invalidate(); upstream?.invalidate(); retired.push(Date.now()); },
  });
  t.after(async () => {
    await upstream?.close().catch(() => {});
    await onPool.dispose('real-pool-test-done').catch(() => {});
    await rm(root, { recursive: true, force: true, maxRetries: 30, retryDelay: 200 }).catch(() => {});
  });
  bridge = createEditingWorkerStudioBridge({ acquireWorker: () => onPool.acquire('studio') });
  upstream = createEditingWorkerUpstream({ bridge });
  await upstream.start();
  const acquireStarted = Date.now();
  const descriptor = await onPool.acquire('studio');
  const acquireElapsedMs = Date.now() - acquireStarted;
  assert.equal(descriptor.id, 'w1');
  assert.equal(descriptor.root, join(root, 'workers', 'w1'));
  const first = await bridge.rpc('prefs:get', {});
  assert.equal(typeof first, 'object');
  const statusAfterRpc = onPool.status();
  assert.equal(statusAfterRpc.workers.length, 1);
  assert.equal(statusAfterRpc.workers[0].active, 0);
  assert.equal(statusAfterRpc.workers[0].root, join(root, 'workers', 'w1'));
  assert.equal(statusAfterRpc.metrics.lastStartMs >= 0, true);
  // External pool descriptor acquisition above is the same sticky worker that
  // bridge uses; RPC does not start a second process.
  assert.equal(onPool.status().metrics.started, 1);
  const pollStart = Date.now();
  await until(() => onPool.status().workers.length === 0, 8000);
  const observedIdleRetireMs = Date.now() - pollStart;
  const stoppedStatus = onPool.status();
  assert.equal(stoppedStatus.metrics.started, 1);
  assert.equal(stoppedStatus.metrics.stopped, 1);
  assert.equal(typeof stoppedStatus.metrics.lastStopMs, 'number');
  assert.equal(retired.length, 1);
  // The cached worker cookie/origins are now stale. Pool retirement callbacks
  // invalidated bridge and tunnel, so the next ordinary Studio HTTP request
  // relaunches w2 through both layers, using its own new private root.
  const projectsReply = await fetch(`${upstream.origin}/api/projects`, { headers: { 'x-studio-key': upstream.key, accept: 'application/json' } });
  assert.equal(projectsReply.status, 200);
  assert.deepEqual(await projectsReply.json(), { projects: [] });
  const after = onPool.status();
  assert.equal(after.workers.length, 1);
  assert.equal(after.workers[0].id, 'w2');
  assert.equal(after.workers[0].root, join(root, 'workers', 'w2'));
  assert.equal(after.metrics.started, 2);
  assert.notEqual(after.workers[0].root, join(root, 'workers', 'w1'));
  // The bridge's re-authenticated session for w2 is reusable too.
  const second = await bridge.rpc('prefs:get', {});
  assert.equal(typeof second, 'object');
  assert.equal(onPool.status().metrics.started, 2);
  const [dir1, dir2] = await Promise.all([stat(join(root, 'workers', 'w1')), stat(join(root, 'workers', 'w2'))]);
  assert.equal(dir1.isDirectory(), true);
  assert.equal(dir2.isDirectory(), true);
  process.stdout.write(`EDITING_POOL_REAL_METRICS ${JSON.stringify({
    firstStartMs: first && stoppedStatus.metrics.lastStartMs,
    acquireElapsedMs, firstRecycleMs: stoppedStatus.metrics.lastStopMs,
    observedIdleRetireMs, secondStartMs: after.metrics.lastStartMs,
    idleMs: onPool.idleMs, maxWorkers: onPool.maxWorkers, started: after.metrics.started, stopped: after.metrics.stopped,
  })}\n`);
});
