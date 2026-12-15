import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { createBatchDocument, applyWorkChange } from '../src/batch/batch-document.mjs';
import { openBatchStore } from '../src/batch/batch-store.mjs';
import { createBatchService } from '../src/batch/service.mjs';
import { createEditingPrefs } from '../src/project/editing-prefs.mjs';
import { createProjectWorkTreeLoader } from '../src/project/work-tree-loader.mjs';
import { resolveWorkPreview } from '../src/project/work-preview.mjs';
import { createSessionGateway } from '../src/native/session/gateway.mjs';
import { createDshSessionStore } from '../src/native/dsh-session-store.mjs';
import { createOfficialChatRpc } from '../src/official/official-chat-rpc.mjs';
import { createBatchRoutes } from '../src/studio/studio-controller/routes/batch.mjs';
import { createDshNativeAgentService } from '../src/native/dsh-native-agent-service.mjs';
import { projectHistory } from '../src/native/session/history.mjs';

function makeDomainStorage() {
  return {
    async open(spec) {
      const tables = new Map();
      for (const [name, tableSpec] of Object.entries(spec.tables)) {
        tables.set(name, { spec: tableSpec, rows: new Map() });
      }
      return {
        name: spec.name,
        spec,
        close() {},
        table(name) {
          const table = tables.get(name);
          if (!table) throw new Error(`no such table ${name}`);
          const check = value => table.spec.valueSchema.parse(value);
          return {
            get: key => table.rows.get(key),
            keys: () => table.rows.keys(),
            get size() { return table.rows.size; },
            * entries() { yield* table.rows.entries(); },
            async put(key, value) { table.rows.set(key, check(value)); },
            async delete(key) { return table.rows.delete(key); },
            async update(key, fn) { const next = check(fn(table.rows.get(key))); table.rows.set(key, next); return next; },
          };
        },
      };
    },
  };
}

function makeReq(body) {
  const req = Readable.from([Buffer.from(JSON.stringify(body), 'utf8')]);
  req.method = 'POST';
  req.headers = { 'content-type': 'application/json' };
  return req;
}

function makeRes() {
  const state = { status: 200, body: '' };
  return {
    setHeader() {},
    writeHead(s) { state.status = s; return this; },
    end(c = '') { state.body += String(c); },
    json() { return JSON.parse(state.body); },
    get status() { return state.status; },
  };
}

test('R07 (1,2,3,4,5,10): real gateway + batchStore + batchService + buildWorkTree + editingPrefs + dual entry consistency + 105 batches', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'no996-stage1-int-'));
  const projPath = join(dir, 'proj-a');
  const partPath = join(dir, 'part1234');
  const projBPath = join(dir, 'proj-b');
  mkdirSync(projPath, { recursive: true });
  mkdirSync(partPath, { recursive: true });
  mkdirSync(projBPath, { recursive: true });
  const storageDomain = makeDomainStorage();
  const store = await openBatchStore({ storageDomain, z });
  const prefs = createEditingPrefs({ file: join(dir, 'prefs.json') });

  // Bind real sessions in DSH session store & gateway
  const sessionStore = createDshSessionStore();
  sessionStore.setSession('projA_1', 'lead1111', { sessionId: 'lead1111', cwd: projPath });
  sessionStore.setSession('projA_1', 'conv_main2', { sessionId: 'conv_main2', cwd: projPath });
  sessionStore.setChildSession('projA_1', 'work-w1', { sessionId: 'child-111', parentSessionId: 'lead1111', mode: 'continuable', cwd: projPath });
  sessionStore.setSession('part1234', 'sub_discuss_1', { sessionId: 'sub_discuss_1', cwd: partPath });
  sessionStore.setSession('projB_2', 'sess_other', { sessionId: 'sess_other', cwd: projBPath });

  prefs.setDirector('projA_1', 'lead1111');

  const controller = {
    async list() {
      return {
        items: [
          { sessionId: 'lead1111', cwd: projPath, origin: 'user', updatedAt: Date.now(), projections: { values: { title: '总导演' } } },
          { sessionId: 'conv_main2', cwd: projPath, origin: 'user', updatedAt: Date.now(), projections: { values: { title: '主片讨论' } } },
          { sessionId: 'sub_discuss_1', cwd: partPath, origin: 'user', updatedAt: Date.now(), projections: { values: { title: '子片讨论' } } },
          { sessionId: 'sess_other', cwd: projBPath, origin: 'user', updatedAt: Date.now(), projections: { values: { title: 'B项目' } } },
        ],
      };
    },
  };
  const archive = { state: () => 'active' };
  const gateway = createSessionGateway({
    controller,
    bindings: sessionStore,
    archive,
    verify: async (id) => ({ projectId: id, path: id === 'projA_1' ? projPath : (id === 'part1234' ? partPath : projBPath) }),
    create: async () => 'unused',
    changed: () => {},
  });

  // Real batchStore: 1 attributed batch with bound part+child, 1 unattributed legacy batch, plus 103 more batches (total 105)
  let b1 = createBatchDocument({
    batchId: 'batch-001',
    projectId: 'projA_1',
    sourceSessionId: 'lead1111',
    sourceConversation: 'lead1111',
    works: [{ workId: 'w-alpha01', title: '片一' }],
  });
  b1 = await store.create(b1);
  b1 = applyWorkChange(b1, {
    workId: 'w-alpha01',
    expectedRevision: b1.revision,
    state: 'making',
    patch: { workProjectId: 'part1234', partFolder: 'parts/w-alpha01', childId: 'child-111', conversation: 'work-w1' },
  });
  await store.save(b1, { expectedRevision: 0 });

  const bLegacy = await store.create(createBatchDocument({
    batchId: 'batch-legacy',
    projectId: 'projA_1',
    works: [{ workId: 'w-old01', title: '旧作品' }],
  }));
  assert.ok(bLegacy);

  for (let i = 3; i <= 105; i++) {
    await store.create(createBatchDocument({
      batchId: `batch-${String(i).padStart(3, '0')}`,
      projectId: 'projA_1',
      sourceSessionId: 'lead1111',
      sourceConversation: 'lead1111',
      works: [{ workId: `w-${String(i).padStart(5, '0')}`, title: `片 ${i}` }],
    }));
  }

  let studioOpenCalls = 0;
  const studio = {
    verifyProject: async (id) => ({ projectId: id, path: projPath }),
    readFilm: async (_wpId) => ({
      rev: 'rev-1',
      value: {
        duration: 15,
        stage: { poster: 'p.png' },
        tracks: [{ id: 'v1', kind: 'video', clips: [{ id: 'c1', src: 'a.mp4' }, { id: 'c2', src: 'b.mp4' }] }],
      },
      doc: {},
    }),
    createPart: async () => { throw new Error('createPart forbidden'); },
    openPart: async () => { studioOpenCalls += 1; return { projectId: 'part1234', path: projPath }; },
  };
  const svc = createBatchService({ store, studio });

  // Production shared workTree loader (synchronous officialStore().load(), no .then()!)
  const officialStore = () => gateway;
  const { loadProjectWorkTree, setProjectDirector } = createProjectWorkTreeLoader({
    verifyProject: async (id) => ({ projectId: id, name: id === 'projA_1' ? '项目 A' : '项目 B', path: projPath }),
    getSessionGateway: officialStore,
    getBatchService: async () => svc,
    editingPrefs: prefs,
  });

  // Wire BOTH official-chat-rpc and batch route to the SAME production loader
  const rpc = createOfficialChatRpc(gateway, {}, {
    workTree: loadProjectWorkTree,
    setDirector: setProjectDirector,
    workPreview: (pid, bid, wid, expectedRevision) => resolveWorkPreview({ batchService: svc, studio, projectId: pid, batchId: bid, workId: wid, expectedRevision }),
  });
  let routeHandler;
  const batchRoute = createBatchRoutes({
    ctx: { connection: { browserPeer: { id: 'p1', principal: { kind: 'owner' }, interactions: 'answer' }, admit: () => ({ peer: { id: 'p1', principal: { kind: 'owner' }, interactions: 'answer' } }) } },
    register: ({ handler }) => { routeHandler = handler; return () => {}; },
    track: (d) => d,
    getService: async () => svc,
    getStudio: async () => studio,
    getWorkTree: loadProjectWorkTree,
    setDirector: setProjectDirector,
  });
  assert.ok(batchRoute);

  try {
    // Compare page 1 from RPC vs Batch Route -> must be identical!
    const rpcPage1 = await rpc('chat:work-tree', { projectId: 'projA_1', cursor: 0, limit: 50 });
    const req1 = makeReq({ action: 'workTree', projectId: 'projA_1', cursor: 0, limit: 50 });
    const res1 = makeRes();
    await routeHandler(req1, res1);
    assert.equal(res1.status, 200);
    assert.deepEqual(res1.json(), rpcPage1);

    // Director & mainFilm & cross-project isolation
    assert.equal(rpcPage1.director.sessionId, 'lead1111');
    assert.equal(rpcPage1.mainFilm.length, 1);
    assert.equal(rpcPage1.mainFilm[0].sessionId, 'conv_main2');
    assert.equal(rpcPage1.totalBatches, 105);
    assert.equal(rpcPage1.nextCursor, 50);

    // Page 2 & Page 3 reach all 105 batches (101st+ reachable!)
    const rpcPage2 = await rpc('chat:work-tree', { projectId: 'projA_1', cursor: rpcPage1.nextCursor, limit: 50 });
    const rpcPage3 = await rpc('chat:work-tree', { projectId: 'projA_1', cursor: rpcPage2.nextCursor, limit: 50 });
    assert.equal(rpcPage3.nextCursor, null);
    const allBatches = [...rpcPage1.batches, ...rpcPage2.batches, ...rpcPage3.batches];
    const allUnattributed = [...rpcPage1.unattributed, ...rpcPage2.unattributed, ...rpcPage3.unattributed];
    assert.equal(allBatches.length + allUnattributed.length, 105);

    const boundBatch = allBatches.find(b => b.batchId === 'batch-001');
    assert.ok(boundBatch, 'Attributed batch-001 must stay in batches, not unattributed');
    assert.equal(boundBatch.teamRoot, 'lead1111');
    assert.equal(boundBatch.works[0].readOnly, false);
    assert.equal(boundBatch.works[0].editTarget.projectId, 'part1234');
    assert.equal(boundBatch.works[0].chatTarget.conversationAlias, 'work-w1');
    assert.equal(boundBatch.works[0].chatTarget.sessionId, 'child-111');
    assert.equal(boundBatch.works[0].conversations.length >= 2, true, 'work must aggregate >= 2 real bound conversations');
    assert.equal(boundBatch.works[0].conversations.some(c => c.sessionId === 'sub_discuss_1'), true);

    // Director set/change/clear & ownership validation via RPC + HTTP route
    await assert.rejects(rpc('chat:director-set', { projectId: 'projA_1', sessionId: 'sess_other' }));
    await assert.rejects(rpc('chat:director-set', { projectId: 'projA_1', sessionId: 'work-w1' }));
    const setRes = await rpc('chat:director-set', { projectId: 'projA_1', sessionId: 'conv_main2' });
    assert.equal(setRes.directorSessionId, 'conv_main2');
    const clearReq = makeReq({ action: 'setDirector', projectId: 'projA_1', sessionId: null });
    const clearRes = makeRes();
    await routeHandler(clearReq, clearRes);
    assert.equal(clearRes.status, 200);
    assert.equal(clearRes.json().directorSessionId, null);

    // Unattributed legacy batch stays in unattributed (readOnly: true)
    assert.equal(allUnattributed.some(b => b.batchId === 'batch-legacy'), true);

    // Preview does NOT call studio.openPart and uses OpenFilm timeline target for multi-clip film
    const prev = await rpc('work:preview', { projectId: 'projA_1', batchId: 'batch-001', workId: 'w-alpha01' });
    assert.equal(prev.status, 'timeline_render');
    assert.equal(prev.previewKind, 'openfilm_timeline');
    assert.equal(prev.playable, false);
    assert.equal(prev.mediaRef, null);
    assert.equal(prev.openfilmPreviewTarget.workProjectId, 'part1234');
    assert.equal(studioOpenCalls, 0);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('R07 (8): child stop fails closed with OFFICIAL_AGENT_UNAVAILABLE when subagents lacks interruptByUser/interrupt', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'no996-stop-'));
  const projPath = join(dir, 'proj');
  mkdirSync(projPath, { recursive: true });
  const store = createDshSessionStore();

  let endFollow;
  const ctx = {
    sessionController: {
      cancel: async () => {},
      follow: () => (async function* () {
        yield { type: 'snapshot', cursor: 0, records: [] };
        await new Promise(resolve => { endFollow = resolve; });
      })(),
    },
    events: { on: () => () => {} },
    get(name) {
      if (name === 'subagents') {
        return {
          follow: () => () => {},
          prompt: async () => ({ ok: true }),
          // Only internal interrupt(targetSessionId, authority) exists, no interruptByUser!
          interrupt: async () => { throw new Error('must not call unauthorized single-arg interrupt'); },
        };
      }
      return null;
    },
  };
  const service = createDshNativeAgentService({
    ctx,
    store,
    verifier: async () => ({ projectId: 'proj_1', path: projPath }),
    emit: async () => true,
    defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-chat' }),
  });

  try {
    service.bindChildSession('proj_1', 'work-c1', { childId: 'child-1', parentSessionId: 'parent-1' });
    const running = service.send('proj_1', { conversation: 'work-c1', turnId: 'turn-1', text: '测试' });
    await new Promise(r => setTimeout(r, 20));
    await assert.rejects(
      service.cancel('proj_1', 'work-c1', 'turn-1'),
      err => err.code === 'OFFICIAL_AGENT_UNAVAILABLE',
    );
    assert.equal(service.turnState('proj_1', { conversation: 'work-c1' }).active, true, 'must not mark cancelled when interrupt failed');
    endFollow?.();
    await running.catch(() => {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('R07 (9): projectHistory projects native tool & approval events into turn.activitySummary', () => {
  const records = [
    { event: { seq: 1, type: 'turn/start', time: 1000 } },
    { event: { seq: 2, type: 'user/message', time: 1000, data: { source: { kind: 'user', rpcId: 'rpc-1' }, content: '剪辑' } } },
    { event: { seq: 3, type: 'tool/call', time: 2000, data: { callId: 'c1', name: 'read', arguments: {} } } },
    { event: { seq: 4, type: 'approval/request', time: 3000, data: { approvalId: 'app-1', title: '确认导出' } } },
    { event: { seq: 5, type: 'approval/resolved', time: 5000, data: { approvalId: 'app-1', approved: true } } },
    { event: { seq: 6, type: 'tool/result', time: 6000, data: { message: { toolCallId: 'c1', content: 'ok' } } } },
    { event: { seq: 7, type: 'turn/end', time: 6500, data: { stopReason: 'completed' } } },
  ];
  const turns = projectHistory(records, 'proj_1', 'sess-1', { running: false });
  assert.equal(turns.length, 1);
  assert.equal(turns[0].turn.activitySummary.stepCount, 1);
  assert.equal(turns[0].turn.activitySummary.pendingApprovals.length, 0);
  assert.equal(turns[0].turn.activitySummary.running, false);
  assert.equal(turns[0].turn.activitySummary.elapsedMs, 4000);
});


test('M1-Stage1-Cleanup: live dsh-native-agent-service activitySummary matches projectHistory across tool/approval/end', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'no996-live-act-'));
  const projPath = join(dir, 'proj');
  mkdirSync(projPath, { recursive: true });
  const store = createDshSessionStore();
  const emitted = [];

  let releaseEvents;
  let sentRpcId = 'rpc-live-1';
  const sendReady = new Promise(resolve => { releaseEvents = resolve; });

  const nativeEvents = [
    { type: 'event', event: { seq: 1, type: 'turn/start', time: 1000 } },
    { type: 'event', event: { seq: 2, type: 'user/message', time: 1000, data: { source: { kind: 'user', rpcId: sentRpcId }, content: '剪辑' } } },
    { type: 'event', event: { seq: 3, type: 'tool/call', time: 2000, data: { callId: 'c1', name: 'read', arguments: {} } } },
    { type: 'event', event: { seq: 4, type: 'approval/request', time: 3000, data: { approvalId: 'app-1', title: '确认导出' } } },
    { type: 'event', event: { seq: 5, type: 'approval/resolved', time: 5000, data: { approvalId: 'app-1', approved: true } } },
    { type: 'event', event: { seq: 6, type: 'tool/result', time: 6000, data: { message: { toolCallId: 'c1', content: 'ok' } } } },
    { type: 'event', event: { seq: 7, type: 'turn/end', time: 6500, data: { stopReason: 'completed' } } },
  ];

  const ctx = {
    sessionController: {
      create: async () => ({ sessionId: 'sess-live-1' }),
      projections: async () => ({ values: {} }),
      state: async () => ({ running: false }),
      prompt: async (req) => {
        sentRpcId = req?.requestId || sentRpcId;
        nativeEvents[1].event.data.source.rpcId = sentRpcId;
        setTimeout(() => releaseEvents(), 10);
        return { accepted: true, rpcId: sentRpcId };
      },
      cancel: async () => {},
      follow: () => (async function* () {
        yield { type: 'snapshot', cursor: 0, records: [] };
        await sendReady;
        for (const ev of nativeEvents) yield ev;
      })(),
    },
    events: { on: () => () => {} },
    get: () => null,
  };

  const service = createDshNativeAgentService({
    ctx,
    store,
    verifier: async () => ({ projectId: 'proj_live', path: projPath }),
    emit: async (_pid, frame) => { emitted.push(frame); return true; },
    defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-chat' }),
  });

  try {
    store.setSession('proj_live', 'sess-live-1', { sessionId: 'sess-live-1', cwd: projPath });
    await service.send('proj_live', { conversation: 'sess-live-1', turnId: 'turn-live-1', requestId: 'rpc-live-1', text: '剪辑' });
    await new Promise(r => setTimeout(r, 40));

    const liveSummaries = emitted
      .map(f => f?.update?.activitySummary)
      .filter(Boolean);
    assert.ok(liveSummaries.length >= 4, 'expected live activitySummary emissions on tool/approval/end');
    const finalLive = liveSummaries[liveSummaries.length - 1];

    const historyTurns = projectHistory(nativeEvents.map(e => ({ event: e.event })), 'proj_live', 'sess-live-1', { running: false });
    const finalHistory = historyTurns[0].turn.activitySummary;

    assert.equal(finalLive.stepCount, finalHistory.stepCount);
    assert.equal(finalLive.pendingApprovals.length, finalHistory.pendingApprovals.length);
    assert.equal(finalLive.running, finalHistory.running);
    assert.equal(finalLive.elapsedMs, finalHistory.elapsedMs);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
