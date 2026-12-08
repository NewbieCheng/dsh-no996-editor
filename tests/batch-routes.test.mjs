import assert from 'node:assert/strict';
import test from 'node:test';
import { createBatchRoutes } from '../src/studio/studio-controller/routes/batch.mjs';

const BROWSER = { id: 'browser' };

function harness({ admit = () => ({ peer: BROWSER }), service } = {}) {
  const routes = [];
  const ctx = { connection: { admit, browserPeer: BROWSER } };
  const registered = createBatchRoutes({
    ctx,
    register: route => { routes.push(route); return () => {}; },
    track: disposer => disposer,
    getService: async () => service,
  });
  assert.equal(typeof registered, 'function', 'the route registers a disposer');
  assert.equal(routes.length, 1);
  return routes[0];
}

function req(method, body) {
  const text = body === undefined ? '' : JSON.stringify(body);
  return {
    method,
    async * [Symbol.asyncIterator]() { if (text) yield Buffer.from(text, 'utf8'); },
  };
}

function res() {
  return {
    headers: {}, status: 0, body: undefined,
    setHeader(name, value) { this.headers[name] = value; },
    writeHead(status, headers = {}) { this.status = status; Object.assign(this.headers, headers); return this; },
    end(body) { if (body !== undefined) this.body = body; },
  };
}

const call = async (route, method, body) => {
  const response = res();
  await route.handler(req(method, body), response);
  return { status: response.status, json: response.body ? JSON.parse(response.body) : undefined };
};

const okService = () => ({
  describe: () => ({ ok: true }),
  read: batchId => ({ batchId, revision: 0, works: [] }),
  binding: (batchId, workId) => ({ batchId, workId, childId: 'child-1' }),
  startBatch: async input => ({ view: { batchId: input.batchId, works: input.works.map(work => ({ workId: work.workId, state: 'making' })) } }),
});

test('only this window may speak to the batch route', async () => {
  const route = harness({ service: okService() });
  const notADshPeer = harness({ service: okService(), admit: () => ({ rejection: 403 }) });
  assert.deepEqual(await call(notADshPeer, 'POST', { action: 'capability' }), { status: 403, json: { code: 'DSH_ORIGIN_REJECTED' } });
  const otherPeer = harness({ service: okService(), admit: () => ({ peer: { id: 'someone-else' } }) });
  assert.deepEqual(await call(otherPeer, 'POST', { action: 'capability' }), { status: 403, json: { code: 'DSH_BROWSER_REQUIRED' } });
  assert.deepEqual(await call(route, 'POST', { action: 'capability' }), { status: 200, json: { ok: true } });
});

test('the route is POST only and names its actions', async () => {
  const route = harness({ service: okService() });
  const got = res();
  await route.handler({ method: 'GET' }, got);
  assert.equal(got.status, 405);
  assert.equal(got.headers.allow, 'POST');
  assert.deepEqual(await call(route, 'POST', {}), { status: 400, json: { code: 'BATCH_ACTION' } });
  assert.deepEqual(await call(route, 'POST', { action: 'nuke' }), { status: 400, json: { code: 'BATCH_ACTION' } });
});

test('starting a batch takes only ids, instructions and a policy', async () => {
  let seen;
  const route = harness({
    service: {
      ...okService(),
      async startBatch(input) { seen = input; return { view: { batchId: input.batchId, works: [] } }; },
    },
  });
  const started = await call(route, 'POST', {
    action: 'start',
    batchId: 'batch-abc123',
    projectId: 'proj123',
    sourceSessionId: 'session-1',
    deliveryPolicy: 'reviewFirst',
    works: [{ workId: 'work-a', title: '影片 A', prompt: '纪实风格', styleRef: 'style-1', path: 'C:/evil' }],
    cwd: 'C:/evil',
    agentPreset: 'root',
  });
  assert.equal(started.status, 200);
  assert.equal(started.json.batchId, 'batch-abc123');
  assert.deepEqual(Object.keys(seen).sort(), ['batchId', 'deliveryPolicy', 'projectId', 'sourceSessionId', 'works']);
  assert.equal(seen.works[0].workId, 'work-a');
  assert.equal(seen.works[0].prompt, '纪实风格');
  assert.equal('path' in seen.works[0], false, 'a browser cannot name a directory');
  assert.equal(seen.deliveryPolicy, 'reviewFirst');
});

test('bad input is refused before the service is asked', async () => {
  let asked = 0;
  const route = harness({ service: { ...okService(), async startBatch() { asked += 1; return { view: {} }; } } });
  assert.deepEqual(await call(route, 'POST', { action: 'start', batchId: 'batch-abc123', projectId: 'proj123' }), { status: 400, json: { code: 'BATCH_INPUT', message: 'works is required' } });
  const missingWorks = await call(route, 'POST', { action: 'start', batchId: 'batch-abc123', projectId: 'proj123', works: [] });
  assert.equal(missingWorks.status, 400);
  const badWorkId = await call(route, 'POST', { action: 'start', batchId: 'batch-abc123', projectId: 'proj123', works: [{ workId: '__' }] });
  assert.equal(badWorkId.status, 400);
  assert.equal(asked, 0, 'nothing reaches the producer until the request is well formed');
});

test('service refusals keep their own status and code', async () => {
  const conflict = harness({ service: { ...okService(), startBatch: async () => { throw Object.assign(new Error('stale'), { code: 'BATCH_REVISION_CONFLICT' }); } } });
  assert.deepEqual(await call(conflict, 'POST', { action: 'start', batchId: 'batch-abc123', projectId: 'proj123', works: [{ workId: 'work-a' }] }), { status: 409, json: { code: 'BATCH_REVISION_CONFLICT', message: 'stale' } });
  const notFound = harness({ service: { ...okService(), read: () => { throw Object.assign(new Error('gone'), { code: 'BATCH_NOT_FOUND' }); } } });
  assert.equal((await call(notFound, 'POST', { action: 'read', batchId: 'batch-abc123' })).status, 404);
  const broken = harness({ service: { ...okService(), startBatch: async () => { throw new Error('kaboom'); } } });
  const failure = await call(broken, 'POST', { action: 'start', batchId: 'batch-abc123', projectId: 'proj123', works: [{ workId: 'work-a' }] });
  assert.equal(failure.status, 500);
  assert.equal(failure.json.code, 'BATCH_FAILED');
});

test('a service that cannot be opened is a 503, not a crash', async () => {
  const routes = [];
  createBatchRoutes({
    ctx: { connection: { admit: () => ({ peer: BROWSER }), browserPeer: BROWSER } },
    register: route => { routes.push(route); return () => {}; },
    track: disposer => disposer,
    getService: async () => { throw new Error('storage unavailable'); },
  });
  const answer = await call(routes[0], 'POST', { action: 'capability' });
  assert.equal(answer.status, 503);
  assert.equal(answer.json.code, 'BATCH_UNAVAILABLE');
});

test('reading a batch and one work binding are separate, and both need ids', async () => {  const route = harness({ service: okService() });
  assert.deepEqual(await call(route, 'POST', { action: 'read', batchId: 'batch-abc123' }), { status: 200, json: { batchId: 'batch-abc123', revision: 0, works: [] } });
  assert.deepEqual(await call(route, 'POST', { action: 'binding', batchId: 'batch-abc123', workId: 'work-a' }), { status: 200, json: { batchId: 'batch-abc123', workId: 'work-a', childId: 'child-1' } });
  assert.deepEqual(await call(route, 'POST', { action: 'binding', batchId: 'batch-abc123' }), { status: 400, json: { code: 'BATCH_INPUT', message: 'workId is required' } });
});

test('the panel can list batches with or without a project', async () => {
  let asked;
  const route = harness({
    service: {
      ...okService(),
      list(projectId) { asked = projectId; return [{ batchId: 'batch-abc123', revision: 1, works: [] }]; },
    },
  });
  const all = await call(route, 'POST', { action: 'list' });
  assert.equal(all.status, 200);
  assert.equal(asked, undefined, 'no project means the panel asked for everything');
  assert.deepEqual(all.json.batches.map(batch => batch.batchId), ['batch-abc123']);
  const one = await call(route, 'POST', { action: 'list', projectId: 'proj123' });
  assert.equal(one.status, 200);
  assert.equal(asked, 'proj123');
});

test('opening a work returns its own project and child, and refuses an unready one', async () => {
  const route = harness({
    service: {
      ...okService(),
      binding: (batchId, workId) => ({ batchId, workId, workProjectId: 'partproj1', childId: 'child-1', state: 'making' }),
    },
  });
  const opened = await call(route, 'POST', { action: 'open', batchId: 'batch-abc123', workId: 'work-a' });
  assert.deepEqual(opened, { status: 200, json: { projectId: 'partproj1', childId: 'child-1', conversation: null, state: 'making' } });

  const unready = harness({ service: { ...okService(), binding: () => ({ workId: 'work-a', state: 'queued' }) } });
  const refused = await call(unready, 'POST', { action: 'open', batchId: 'batch-abc123', workId: 'work-a' });
  assert.equal(refused.status, 409);
  assert.equal(refused.json.code, 'BATCH_WORK_NOT_READY');
});
