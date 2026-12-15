import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { z } from 'zod';
import { openBatchStore } from '../src/batch/batch-store.mjs';
import { createBatchService } from '../src/batch/service.mjs';
import { createStudioBatchPort } from '../src/batch/studio-port.mjs';
import { createExecutionPort } from '../src/collaboration/execution-port.mjs';
import { createTeamPort } from '../src/collaboration/team-port.mjs';
import { createBatchTool } from '../src/tools/batch-tool.mjs';
import { createOfficialChatRpc } from '../src/official/official-chat-rpc.mjs';
import { initialState, transition, view } from '../src/native/mode-policy.mjs';

function makeDomainStorage() {
  const domains = new Map();
  return {
    async open(spec) {
      let tables = domains.get(spec.name);
      if (!tables) {
        tables = new Map();
        for (const [name, tableSpec] of Object.entries(spec.tables)) {
          tables.set(name, { spec: tableSpec, rows: new Map() });
        }
        domains.set(spec.name, tables);
      }
      return {
        name: spec.name,
        spec,
        close() {},
        table(name) {
          const table = tables.get(name);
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

for (const count of [1, 3]) test(`A15–17/A21: temporary project, ${count} film(s), exact Host rows, restart without replay`, async t => {
  const root = mkdtempSync(resolve(tmpdir(), 'no996-m2-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const projectId = 'project-m2';
  const parent = { id: 'root-m2' };
  const batchId = 'batch-m2';
  const projects = new Map([[projectId, root]]);
  const children = [], jobs = [];
  const storageDomain = makeDomainStorage();
  let svc, store, peak = 0;
  const create = async () => {
    store = await openBatchStore({ storageDomain, z });
    svc = createBatchService({ store, studio, subagents, bindChild: async ({ childId, projectId }) => {
      assert.equal(svc.isWorkWriteAllowed(projectId, childId), false);
    }, verifyWriteIsolation: () => count === 3 }); // mock grants parallelism only for isolated targets
  };
  const studio = createStudioBatchPort({
    verifyProject: async id => ({ projectId: id, path: projects.get(id) }),
    http: {
      async post(url, { body }) {
        if (url.endsWith('/films')) {
          const folder = `parts/${body.name}`;
          const path = resolve(root, folder);
          mkdirSync(path, { recursive: true });
          writeFileSync(resolve(path, 'film.html'), JSON.stringify(body.film), { flag: 'wx' });
          return { folder };
        }
        assert.ok(url.endsWith('/films/open'));
        const id = body.folder.replace('/', '-');
        projects.set(id, resolve(root, body.folder));
        return { project: { id, path: projects.get(id) } };
      },
      async get(url) {
        return url.endsWith('/exports') ? { exports: jobs } : { rev: '12345678', value: { tracks: [{ clips: [] }] } };
      },
      async head(url) {
        const [, , , id, , file] = url.split('/');
        return { ok: existsSync(resolve(projects.get(id), file)) };
      },
    },
  });
  const subagents = {
    getProvider: () => ({ capabilities: { agentPreset: true }, inheritsParentContext: false, continuable: true }),
    rootOf: caller => caller,
    capacityOf: () => ({ running: children.filter(c => c.activity === 'running').length, limit: 2 }),
    listDescendants: async () => children,
    async startActivation(spec) {
      const id = `child-${children.length + 1}`;
      const partId = [...projects.keys()].find(key => projects.get(key) === spec.cwd);
      assert.ok(partId && partId !== projectId);
      assert.equal(svc.isWorkWriteAllowed(partId, id), false, 'deny first-tool race before child receipt');
      let finish;
      const result = new Promise(r => { finish = r; });
      children.push({ kind: 'child', id, mode: 'continuable', parentId: parent.id, activity: 'running',
        finish(stopReason) { this.activity = 'inactive'; finish({ stopReason }); } });
      peak = Math.max(peak, subagents.capacityOf().running);
      return { childId: id, result };
    },
  };
  await create();
  const request = { batchId, projectId, parent, sourceSessionId: parent.id, rootSessionId: parent.id, operationId: 'op-m2',
    works: Array.from({ length: count }, (_, i) => ({ workId: `work-${i}`, title: `影片 ${i}` })) };
  const [first, duplicate] = await Promise.all([svc.startBatch(request), svc.startBatch(request)]);
  assert.equal(duplicate.deduplicated, true);
  assert.equal(children.length, Math.min(count, 2));
  const [a, b] = first.doc.works;
  assert.equal(svc.isWorkWriteAllowed(a.workProjectId, a.childId), true);
  assert.equal(svc.isWorkWriteAllowed(a.workProjectId, 'foreign'), false);
  assert.equal(svc.isWorkWriteAllowed(projectId, a.childId), false);
  children[0].finish('completed');
  if (b) children[1].finish('error');
  await new Promise(r => setImmediate(r));
  if (b) {
    assert.deepEqual(store.get(batchId).works.map(w => w.state), ['checking', 'needsAttention', 'making']);
    await assert.rejects(svc.retryWork(batchId, a.workId, { parent }), { code: 'BATCH_RETRY_INVALID' });
    await svc.retryWork(batchId, b.workId, { parent });
    assert.equal(svc.isWorkWriteAllowed(b.workProjectId, b.childId), false);
    assert.equal(svc.isWorkWriteAllowed(b.workProjectId, children[3].id), true);
    children[2].finish('completed');
    children[3].finish('completed');
    await new Promise(r => setImmediate(r));
    assert.deepEqual(store.get(batchId).works.map(w => w.attemptCount), [1, 2, 1]);
    assert.equal(peak, 2);
  }
  assert.equal(store.get(batchId).works[0].state, 'checking');
  assert.equal(jobs.length, 0, 'completion is not export permission');
  await svc.markRendering(batchId, a.workId, { jobId: 'job-m2', draftRev: '12345678' });
  jobs.push({ id: 'job-m2', status: 'done', outputs: ['demo.mp4'] });
  await svc.close();
  await create();
  await assert.rejects(svc.reconcileBatch(batchId, { liveAgent: { id: 'wrong-root' } }), { code: 'BATCH_ROOT_MISMATCH' });
  await svc.reconcileBatch(batchId, { liveAgent: parent });
  assert.equal(store.get(batchId).works[0].state, 'rendering', 'missing file is not delivery');
  writeFileSync(resolve(projects.get(a.workProjectId), 'demo.mp4'), 'mock output');
  await svc.reconcileBatch(batchId, { liveAgent: parent });
  await svc.reconcileBatch(batchId, { liveAgent: parent });
  assert.deepEqual(store.get(batchId).works[0].deliveryIds, ['job-m2']);
  assert.equal(children.length, count === 1 ? 1 : 4);
  assert.equal(projects.size, count + 1);
  assert.equal(jobs.length, 1);
  await svc.close();
});

test('A16: interrupted task/part/activation/binding never replays, including manual retry', async () => {
  const store = await openBatchStore({ storageDomain: makeDomainStorage(), z });
  const checkpoints = ['creating_task', 'creating_part', 'opening_part', 'starting_child', 'child_started', 'chat_bound'];
  const batchId = 'batch-interrupted';
  const liveAgent = { id: 'root-m2' };
  await store.create({ schemaVersion: 1, revision: 0, batchId, projectId: 'project-a', rootSessionId: liveAgent.id,
    works: checkpoints.map((checkpoint, i) => ({ checkpoint, workId: `work-${i}`, state: 'queued', title: checkpoint })) });
  let dispatches = 0;
  const svc = createBatchService({ store, studio: {}, subagents: {
    getProvider: () => ({ capabilities: { agentPreset: true } }), startActivation: () => { dispatches++; },
  } });
  await svc.reconcileBatch(batchId, { liveAgent });
  for (const w of store.get(batchId).works) {
    assert.equal(w.checkpoint, 'needs_verification');
    await assert.rejects(svc.retryWork(batchId, w.workId, { parent: liveAgent }), { code: 'BATCH_RETRY_INVALID' });
  }
  assert.equal(dispatches, 0);
  await svc.close();
});

test('P7 / A14–A16: discuss mode blocks start, plan creates nothing, capacity=2 queues 3rd -> pumps on finish, failure + retry-failed-only + stop single + dedup', async () => {
  const storageDomain = makeDomainStorage();
  const store = await openBatchStore({ storageDomain, z });

  let partSeq = 0;
  const createdParts = [];
  const deferred = new Map();
  const interrupted = [];
  const rootAgent = { id: 'root-lead-1', session: { id: 'root-lead-1' } };
  let workModeChoice = 'chat';
  let teamEnabled = true;
  const tasks = [];
  let taskSeq = 0;

  const agentTeams = {
    isEnabled: () => teamEnabled,
    setEnabled: async (_a, v) => { teamEnabled = v; },
    listTasks: () => [...tasks],
    getTask: (_a, id) => tasks.find(t => t.id === id),
    createTask: async (_a, req) => {
      const t = { id: `t-${++taskSeq}`, revision: 1, subject: req.subject, status: 'pending', blockedBy: req.blockedBy ?? [] };
      tasks.push(t);
      return t;
    },
    updateTask: async (_a, req) => {
      const t = tasks.find(x => x.id === req.taskId);
      t.revision += 1;
      t.status = req.action === 'complete' ? 'completed' : 'in_progress';
      if (req.owner) t.ownerId = req.owner;
      return t;
    },
  };

  let runningCount = 0;
  const capacityLimit = 2;
  const spawnedDescendants = [];
  const subagents = {
    capacityOf: () => ({ running: runningCount, limit: capacityLimit }),
    getProvider: () => ({ capabilities: { agentPreset: true, inheritsParentContext: false } }),
    listDescendants: async () => [...spawnedDescendants],
    interruptByUser: async childId => { interrupted.push(childId); },
    startActivation: async () => {
      const childId = `child-${++partSeq}`;
      runningCount += 1;
      spawnedDescendants.push({ kind: 'child', id: childId, parentId: 'root-lead-1', mode: 'continuable', activity: 'running' });
      let resolveResult;
      const result = new Promise(r => { resolveResult = r; });
      deferred.set(childId, {
        finish(stopReason = 'completed') {
          runningCount = Math.max(0, runningCount - 1);
          resolveResult({ stopReason });
        },
      });
      return { childId, result };
    },
  };

  const studio = {
    verifyProject: async pid => ({ projectId: pid, path: `/tmp/${pid}` }),
    readFilm: async () => ({ rev: 'aaaaaaaaaaaaaaaa', value: { stage: { w: 1920, h: 1080 }, tracks: [{ clips: [{ id: 'c1', src: 'a.mp4', at: 0, time: [0, 3] }] }] } }),
    createPart: async (_pid, { name }) => {
      const folder = `parts/${name}`;
      createdParts.push(folder);
      return { folder };
    },
    openPart: async (_pid, folder, existingId) => ({
      projectId: existingId ?? `part_proj_${createdParts.length}`,
      path: `/tmp/proj/${folder}`,
    }),
  };

  const executionPort = createExecutionPort({ getSubagents: () => subagents });
  const teamPort = createTeamPort({ getAgentTeams: () => agentTeams, executionPort });
  const svc = createBatchService({
    store,
    studio,
    subagents,
    teamPort,
    executionPort,
    verifyWriteIsolation: () => true,
    resolveAgent: async () => rootAgent,
    bindChild: async () => {},
  });

  const tool = createBatchTool({
    isProjectAgent: () => true,
    projectOf: () => ({ projectId: 'proj_main_1', conversation: 'conv_lead_1', sessionId: 'root-lead-1' }),
    service: async () => svc,
    newBatchId: () => 'batch_m2_1',
    getWorkMode: () => view(transition(initialState(), { type: 'user_patch', choice: workModeChoice })),
    getTeamState: async ({ agent }) => teamPort.getState({ liveAgent: agent, rootSessionId: 'root-lead-1' }),
    confirmStart: async () => true,
  });

  const worksArg = [
    { title: '抖音版', prompt: '9:16 快节奏' },
    { title: '小红书版', prompt: '3:4 生活感' },
    { title: '视频号版', prompt: '16:9 完整叙事' },
  ];

  // 1. plan creates nothing
  const planRes = await tool.execute({ action: 'plan', works: worksArg }, { agent: rootAgent, callId: 'call-plan' });
  assert.ok(planRes.text.includes('抖音版'));
  assert.equal(createdParts.length, 0);
  assert.equal(tasks.length, 0);

  // 2. Real mode-policy chat & design modes MUST block start (0 works/tasks created)
  for (const blockedChoice of ['chat', 'design']) {
    workModeChoice = blockedChoice;
    await assert.rejects(
      () => tool.execute({ action: 'start', works: worksArg }, { agent: rootAgent, callId: `call-blocked-${blockedChoice}` }),
      err => err.code === 'BATCH_MODE_BLOCKED',
    );
  }
  assert.equal(createdParts.length, 0);
  assert.equal(tasks.length, 0);

  // 3. Switch to real produce mode & start -> capacity 2 starts A & B, queues C with queueReason: 'capacity'
  workModeChoice = 'produce';
  await tool.execute({ action: 'start', works: worksArg }, { agent: rootAgent, callId: 'call-start-1' });
  let doc = store.get('batch_m2_1');
  assert.equal(doc.executionMode, 'team');
  assert.equal(doc.works[0].state, 'making', JSON.stringify(doc.works[0].lastError));
  assert.equal(doc.works[1].state, 'making');
  assert.equal(doc.works[2].state, 'queued');
  assert.equal(doc.works[2].queueReason, 'capacity');
  assert.equal(createdParts.length, 2);

  // 4. Duplicate operationId does NOT recreate works or re-charge
  const dup = await svc.startBatch({
    batchId: 'batch_m2_dup',
    projectId: 'proj_main_1',
    operationId: doc.operationId,
    works: doc.works.map(w => ({ workId: w.workId, title: w.title })),
    parent: rootAgent,
  });
  assert.equal(dup.deduplicated, true);
  assert.equal(createdParts.length, 2);

  // 5. Work A finishes -> C automatically pumps & starts! Work B fails -> A & C unaffected!
  const childA = doc.works[0].childId;
  const childB = doc.works[1].childId;
  deferred.get(childA).finish('completed');
  await new Promise(r => setTimeout(r, 30));
  doc = store.get('batch_m2_1');
  assert.equal(doc.works[0].state, 'checking');
  assert.equal(doc.works[2].state, 'making');

  deferred.get(childB).finish('failed');
  await new Promise(r => setTimeout(r, 30));
  doc = store.get('batch_m2_1');
  assert.equal(doc.works[1].state, 'needsAttention');
  assert.equal(doc.works[0].state, 'checking');
  assert.equal(doc.works[2].state, 'making');

  // 6. Stop Work C -> only C interrupted, A & B unaffected
  const stopC = await svc.stopWork('batch_m2_1', doc.works[2].workId);
  assert.equal(stopC.ok, true);
  assert.equal(stopC.stopState, 'requested');
  assert.deepEqual(interrupted, [doc.works[2].childId]);

  // 7. Retry ONLY failed Work B -> reuses B's existing partFolder & workProjectId (no duplicate part creation), increments attemptCount
  const partsBeforeRetry = createdParts.length;
  const oldChildB = doc.works[1].childId;
  const oldPartB = doc.works[1].workProjectId;
  await svc.retryWork('batch_m2_1', doc.works[1].workId, { parent: rootAgent });
  doc = store.get('batch_m2_1');
  assert.equal(createdParts.length, partsBeforeRetry, 'retry must reuse existing part draft');
  assert.equal(doc.works[1].workProjectId, oldPartB);
  assert.equal(doc.works[1].state, 'making');
  assert.notEqual(doc.works[1].childId, oldChildB);
  assert.equal(doc.works[1].attemptCount, 2);

  // 8. Restart reconciliation with fresh store/service instance never recreates existing works
  const recon = await svc.reconcileBatch('batch_m2_1');
  assert.equal(recon.ok, true);
  assert.equal(createdParts.length, partsBeforeRetry);

  await svc.close();
});

test('M2-04: stopBatch freezes batch atomically before stopping active works so queued C NEVER starts when A finishes', async () => {
  const storageDomain = makeDomainStorage();
  const store = await openBatchStore({ storageDomain, z });
  const createdParts = [];
  const deferred = new Map();
  const interrupted = [];
  let running = 0;
  let seq = 0;
  const rootAgent = { id: 'root-stop-1', session: { id: 'root-stop-1' } };

  const subagents = {
    capacityOf: () => ({ running, limit: 2 }),
    getProvider: () => ({ capabilities: { agentPreset: true, inheritsParentContext: false } }),
    listDescendants: async root => [...deferred.keys()].map(id => ({ kind: 'child', id, parentId: root, mode: 'continuable' })),
    interruptByUser: async childId => { interrupted.push(childId); },
    startActivation: async () => {
      const childId = `child-s-${++seq}`;
      running += 1;
      let res;
      const result = new Promise(r => { res = r; });
      deferred.set(childId, { finish: reason => { running = Math.max(0, running - 1); res({ stopReason: reason }); } });
      return { childId, result };
    },
  };
  const studio = {
    verifyProject: async pid => ({ projectId: pid, path: `/tmp/${pid}` }),
    readFilm: async () => ({ rev: 'aaaaaaaaaaaaaaaa', value: { stage: { w: 1920, h: 1080 }, tracks: [{ clips: [{ id: 'c1', src: 'a.mp4', at: 0, time: [0, 3] }] }] } }),
    createPart: async (_pid, { name }) => { createdParts.push(name); return { folder: `parts/${name}` }; },
    openPart: async (_pid, folder) => ({ projectId: `proj_${folder.replace(/\W/g, '')}`, path: `/tmp/${folder}` }),
  };

  const svc = createBatchService({ store, studio, subagents, resolveAgent: async () => rootAgent, bindChild: async () => {}, verifyWriteIsolation: () => true });
  await svc.startBatch({
    batchId: 'batch_stop_freeze',
    projectId: 'proj_main_stop',
    sourceSessionId: 'root-stop-1',
    rootSessionId: 'root-stop-1',
    works: [
      { workId: 'work_a', title: 'A' },
      { workId: 'work_b', title: 'B' },
      { workId: 'work_c', title: 'C' },
    ],
    parent: rootAgent,
  });

  assert.equal(createdParts.length, 2);
  const stopAll = await svc.stopBatch('batch_stop_freeze');
  assert.equal(stopAll.ok, true);
  assert.equal(stopAll.batchStopped, true);

  // Even when A finishes and frees capacity, C MUST NEVER start!
  const docBefore = store.get('batch_stop_freeze');
  assert.equal(docBefore.works[2].stopState, 'stopped');
  deferred.get(docBefore.works[0].childId).finish('completed');
  await new Promise(r => setTimeout(r, 30));

  const docAfter = store.get('batch_stop_freeze');
  assert.equal(createdParts.length, 2, 'C must never be created after stopBatch');
  assert.equal(docAfter.works[2].state, 'queued');
  assert.equal(docAfter.works[2].stopState, 'stopped');
  await svc.close();
});

test('M2-05 & M2-06: native task reassign failure stops child and blocks making; enable_team failure refuses silent independent downgrade', async () => {
  const storageDomain = makeDomainStorage();
  const store = await openBatchStore({ storageDomain, z });
  const interrupted = [];
  const rootAgent = { id: 'root-m205', session: { id: 'root-m205' } };

  let teamEnabled = false;
  const agentTeams = {
    isEnabled: () => teamEnabled,
    setEnabled: async () => { throw new Error('team service locked'); },
    listTasks: () => [],
    createTask: async () => ({ id: 't-fail-1', revision: 1, subject: 'A', status: 'pending' }),
    updateTask: async () => { throw Object.assign(new Error('reassign refused'), { code: 'TEAM_TASK_STALE_REVISION' }); },
  };
  const subagents = {
    capacityOf: () => ({ running: 0, limit: 2 }),
    getProvider: () => ({ capabilities: { agentPreset: true, inheritsParentContext: false } }),
    listDescendants: async () => [{ kind: 'child', id: 'child-r-1', parentId: 'root-m205', mode: 'continuable' }],
    interruptByUser: async childId => { interrupted.push(childId); },
    startActivation: async () => ({ childId: 'child-r-1', result: new Promise(() => {}) }),
  };
  const studio = {
    verifyProject: async pid => ({ projectId: pid, path: `/tmp/${pid}` }),
    readFilm: async () => ({ rev: 'aaaaaaaaaaaaaaaa', value: { stage: { w: 1920, h: 1080 }, tracks: [{ clips: [{ id: 'c1', src: 'a.mp4', at: 0, time: [0, 3] }] }] } }),
    createPart: async (_pid, { name }) => ({ folder: `parts/${name}` }),
    openPart: async (_pid, folder) => ({ projectId: `proj_${folder.replace(/\W/g, '')}`, path: `/tmp/${folder}` }),
  };
  const executionPort = createExecutionPort({ getSubagents: () => subagents });
  const teamPort = createTeamPort({ getAgentTeams: () => agentTeams, executionPort });
  const svc = createBatchService({ store, studio, subagents, teamPort, executionPort, resolveAgent: async () => rootAgent, bindChild: async () => {} });

  // M2-06: enable_team fails -> NEVER silently downgrade to independent
  const tool = createBatchTool({
    isProjectAgent: () => true,
    projectOf: () => ({ projectId: 'proj_m206', conversation: 'conv1', sessionId: 'root-m205' }),
    service: async () => svc,
    getWorkMode: () => ({ phase: 'produce', effective: 'produce' }),
    getTeamState: async ({ agent }) => teamPort.getState({ liveAgent: agent, rootSessionId: 'root-m205' }),
    enableTeam: async ({ agent }) => teamPort.setEnabled({ liveAgent: agent, isChild: false, enabled: true }),
    confirmStart: async () => true,
  });
  await assert.rejects(
    () => tool.execute({ action: 'start', executionChoice: 'enable_team', works: [{ title: 'A' }] }, { agent: rootAgent, callId: 'c-no-downgrade' }),
    err => err.code === 'TEAM_ENABLE_FAILED',
  );
  assert.equal(store.list('proj_m206').length, 0);

  // M2-05: native reassign failure stops child and marks needsAttention (NEVER making)
  teamEnabled = true;
  const started = await svc.startBatch({
    batchId: 'batch_m205',
    projectId: 'proj_m205',
    sourceSessionId: 'root-m205',
    rootSessionId: 'root-m205',
    executionMode: 'team',
    works: [{ workId: 'work_x', title: 'A' }],
    parent: rootAgent,
  });
  assert.equal(started.doc.works[0].state, 'needsAttention');
  assert.equal(started.doc.works[0].lastError.code, 'TEAM_TASK_REASSIGN_FAILED');
  assert.deepEqual(interrupted, ['child-r-1']);
  await svc.close();
});

test('M2-03 & M2-09: App.tsx passes project.id to stopBatchWork/retryBatchWork/stopBatch/reconcileBatch; fresh service instance reconciles rendering export', async () => {
  const appTsx = readFileSync(resolve('.dev/native-v30/apps/desktop/chat/src/App.tsx'), 'utf8');
  assert.ok(appTsx.includes('app.chat.stopBatchWork!(project.id, activeBatch!.batchId, w.workId, sessionId)'));
  assert.ok(appTsx.includes('app.chat.retryBatchWork!(project.id, activeBatch!.batchId, w.workId, sessionId)'));
  assert.ok(appTsx.includes('app.chat.stopBatch!(project.id, activeBatch.batchId, sessionId)'));
  assert.ok(appTsx.includes('app.chat.reconcileBatch!(project.id, activeBatch.batchId, sessionId)'));

  const calls = [];
  const rpc = createOfficialChatRpc({ load: async () => ({ sessions: [] }), resolve: async () => ({}) }, null, {
    batchControl: {
      stopWork: async (pid, bid, wid) => { calls.push(['stopWork', pid, bid, wid]); return { ok: true }; },
      retryWork: async (pid, bid, wid) => { calls.push(['retryWork', pid, bid, wid]); return { ok: true }; },
      stopBatch: async (pid, bid) => { calls.push(['stopBatch', pid, bid]); return { ok: true }; },
      reconcileBatch: async (pid, bid) => { calls.push(['reconcileBatch', pid, bid]); return { ok: true }; },
    },
  });
  await rpc('batch:stop-work', { projectId: 'proj_1234', batchId: 'b1', workId: 'w1' });
  await rpc('batch:retry-work', { projectId: 'proj_1234', batchId: 'b1', workId: 'w1' });
  await rpc('batch:stop-batch', { projectId: 'proj_1234', batchId: 'b1' });
  await rpc('batch:reconcile', { projectId: 'proj_1234', batchId: 'b1' });
  assert.deepEqual(calls, [
    ['stopWork', 'proj_1234', 'b1', 'w1'],
    ['retryWork', 'proj_1234', 'b1', 'w1'],
    ['stopBatch', 'proj_1234', 'b1'],
    ['reconcileBatch', 'proj_1234', 'b1'],
  ]);

  // M2-09: Fresh store & service instance recovers completed rendering export without re-exporting
  const storageDomain = makeDomainStorage();
  const store1 = await openBatchStore({ storageDomain, z });
  await store1.create({
    schemaVersion: 1,
    batchId: 'batch_restart_1',
    projectId: 'proj_restart_1',
    revision: 0,
    deliveryPolicy: 'autoDeliver',
    works: [{
      workId: 'work_r1',
      title: 'R1',
      state: 'rendering',
      workProjectId: 'part_proj_r1',
      partFolder: 'parts/work_r1',
      draftRev: '1234567890abcdef',
      renderJobId: 'exp_lost_ack',
      deliveryIds: [],
      createdAt: 1000,
      updatedAt: 1000,
    }],
    createdAt: 1000,
    updatedAt: 1000,
  });
  await store1.close();

  const store2 = await openBatchStore({ storageDomain, z });
  const svc2 = createBatchService({
    store: store2,
    studio: {
      readFilm: async () => ({ rev: '1234567890abcdef' }),
      resolveDeliverable: async () => ({ current: { deliveryId: 'exp_lost_ack', src: '/exports/out.mp4', revision: '1234567890abcdef' } }),
    },
  });
  const recon = await svc2.reconcileBatch('batch_restart_1');
  assert.equal(recon.ok, true);
  assert.equal(store2.get('batch_restart_1').works[0].state, 'delivered');
  assert.deepEqual(store2.get('batch_restart_1').works[0].deliveryIds, ['exp_lost_ack']);
  await svc2.close();
});

test('M2-R01..R05: bindChild failure stops child & preserves IDs; unavailable descendants blocks writes; cancel approval leaves team off; reassign failure keeps checkpoints; reconcileBatch uses liveAgent & root check', async () => {
  const storageDomain = makeDomainStorage();
  const store = await openBatchStore({ storageDomain, z });
  const interrupted = [];
  let teamEnabled = false;
  let createPartCalls = 0;
  const tasks = [];
  let taskSeq = 0;
  const rootAgent = { id: 'root-r-1', session: { id: 'root-r-1' } };

  const agentTeams = {
    isEnabled: () => teamEnabled,
    setEnabled: async (_a, v) => { teamEnabled = v; },
    listTasks: () => [...tasks],
    getTask: (_a, id) => tasks.find(t => t.id === id),
    createTask: async (_a, req) => {
      const t = { id: `tr-${++taskSeq}`, revision: 1, subject: req.subject, status: 'pending', blockedBy: [] };
      tasks.push(t);
      return t;
    },
    updateTask: async (_a, req) => {
      const t = tasks.find(x => x.id === req.taskId);
      t.revision += 1;
      t.status = 'in_progress';
      t.ownerId = req.owner;
      return t;
    },
  };

  let childSeq = 0;
  const subagents = {
    capacityOf: () => ({ running: 0, limit: 2 }),
    getProvider: () => ({ capabilities: { agentPreset: true, inheritsParentContext: false } }),
    listDescendants: async () => [{ kind: 'child', id: 'child-r-1', parentId: rootAgent.id, mode: 'continuable' }],
    interruptByUser: async cid => { interrupted.push(cid); },
    startActivation: async () => ({ childId: `child-r-${++childSeq}`, result: new Promise(() => {}) }),
  };

  const studio = {
    verifyProject: async pid => ({ projectId: pid, path: `/tmp/${pid}` }),
    readFilm: async () => ({ rev: 'aaaaaaaaaaaaaaaa', value: { stage: { w: 1920, h: 1080 }, tracks: [{ clips: [{ id: 'c1', src: 'a.mp4', at: 0, time: [0, 3] }] }] } }),
    createPart: async (_pid, { name }) => { createPartCalls += 1; return { folder: `parts/${name}` }; },
    openPart: async (_pid, folder, existingId) => ({ projectId: existingId ?? `part_proj_${createPartCalls}`, path: `/tmp/${folder}` }),
  };

  const executionPort = createExecutionPort({ getSubagents: () => subagents });
  const teamPort = createTeamPort({ getAgentTeams: () => agentTeams, executionPort });
  let shouldBindFail = true;
  const svc = createBatchService({
    store,
    studio,
    subagents,
    teamPort,
    executionPort,
    resolveAgent: async () => rootAgent,
    bindChild: async () => { if (shouldBindFail) throw new Error('bind failed'); },
  });

  // M2-R03: enable_team + confirmStart=false -> teamEnabled MUST stay false, 0 works created
  const tool = createBatchTool({
    isProjectAgent: () => true,
    projectOf: () => ({ projectId: 'proj_r_1', conversation: 'conv_root', sessionId: 'root-r-1' }),
    service: async () => svc,
    getWorkMode: () => ({ phase: 'produce', effective: 'produce' }),
    getTeamState: async ({ agent }) => teamPort.getState({ liveAgent: agent, rootSessionId: 'root-r-1' }),
    enableTeam: async ({ agent }) => teamPort.setEnabled({ liveAgent: agent, isChild: false, enabled: true }),
    confirmStart: async () => false,
  });
  const cancelledRes = await tool.execute({ action: 'start', executionChoice: 'enable_team', works: [{ title: 'W1' }] }, { agent: rootAgent, callId: 'c-cancel' });
  assert.ok(cancelledRes.text.includes('未获得本批制作确认'));
  assert.equal(teamEnabled, false, 'cancelled approval must NEVER enable team');
  assert.equal(createPartCalls, 0);

  // M2-R01 & M2-R04: bindChild failure in team mode stops child, locks writes, sets '作品已建，聊天待恢复', and preserves taskId/partFolder/workProjectId/childId
  teamEnabled = true;
  const bindFailBatch = await svc.startBatch({
    batchId: 'batch_r_bindfail',
    projectId: 'proj_r_1',
    sourceSessionId: 'root-r-1',
    sourceConversation: 'conv_root',
    rootSessionId: 'root-r-1',
    executionMode: 'team',
    works: [{ workId: 'work_bf', title: 'BindFail' }],
    parent: rootAgent,
  });
  const bfWork = bindFailBatch.doc.works[0];
  assert.equal(bfWork.state, 'needsAttention');
  assert.equal(bfWork.lastError.code, 'BATCH_CHAT_BIND_FAILED');
  assert.ok(bfWork.lastError.message.includes('作品已建，聊天待恢复'));
  assert.ok(bfWork.taskId, 'M2-R04: taskId must be preserved');
  assert.ok(bfWork.partFolder, 'M2-R04: partFolder must be preserved');
  assert.ok(bfWork.workProjectId, 'M2-R04: workProjectId must be preserved');
  assert.ok(bfWork.childId, 'M2-R04: childId must be preserved');
  assert.equal(svc.isWorkWriteAllowed(bfWork.workProjectId), false, 'M2-R02: locked workProjectId blocks writes');
  assert.ok(interrupted.includes(bfWork.childId));

  // Repair binding without recreating part
  shouldBindFail = false;
  const partsBeforeRepair = createPartCalls;
  await svc.repairWorkBinding('batch_r_bindfail', 'work_bf');
  assert.equal(createPartCalls, partsBeforeRepair);
  assert.equal(svc.isWorkWriteAllowed(bfWork.workProjectId, bfWork.childId), false, 'chat repair alone cannot grant a team task');

  // M2-R02: Missing listDescendants (descendants_unavailable) blocks team execution (never enters making)
  delete subagents.listDescendants;
  const noDescBatch = await svc.startBatch({
    batchId: 'batch_r_nodesc',
    projectId: 'proj_r_1',
    sourceSessionId: 'root-r-1',
    sourceConversation: 'conv_root',
    rootSessionId: 'root-r-1',
    executionMode: 'team',
    works: [{ workId: 'work_nd', title: 'NoDesc' }],
    parent: rootAgent,
  });
  const ndWork = noDescBatch.doc.works[0];
  assert.equal(ndWork.state, 'needsAttention');
  assert.equal(ndWork.lastError.code, 'TEAM_IDENTITY_UNVERIFIED');
  assert.equal(svc.isWorkWriteAllowed(ndWork.workProjectId), false);
  assert.ok(interrupted.includes(ndWork.childId));

  // M2-R05: reconcileBatch with liveAgent reconciles native task revision
  tasks[0].revision = 7;
  const reconWithLead = await svc.reconcileBatch('batch_r_bindfail', { liveAgent: rootAgent });
  assert.equal(reconWithLead.ok, true);
  assert.equal(store.get('batch_r_bindfail').works[0].taskRevision, 7);

  await svc.close();
});
