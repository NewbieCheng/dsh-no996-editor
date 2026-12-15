import test from 'node:test';
import assert from 'node:assert/strict';
import { inject as PLUGIN_INJECT } from '../index.js';
import { createLiveActivityTracker, summarizeActivityRun } from '../src/native/dsh-event-map.mjs';
import { createOfficialChatRpc } from '../src/official/official-chat-rpc.mjs';

test('P0: index.js declares connection.authentication alongside connection and core services', () => {
  assert.equal(PLUGIN_INJECT.includes('connection'), true);
  assert.equal(PLUGIN_INJECT.includes('connection.authentication'), true);
  assert.equal(PLUGIN_INJECT.includes('webServer'), true);
  assert.equal(PLUGIN_INJECT.includes('sessionController'), true);
});

test('P0: strict Cordis Proxy throws on undeclared ctx property access', () => {
  const allowed = new Set([...PLUGIN_INJECT, 'get', 'effect', 'logger']);
  const strictCtx = new Proxy({ get: () => null }, {
    get(target, prop) {
      if (!allowed.has(prop)) throw new Error(`cannot get property "${String(prop)}" without inject`);
      return target[prop];
    },
  });
  assert.throws(() => strictCtx.scope, /cannot get property "scope" without inject/);
  assert.throws(() => strictCtx.agentPresets, /cannot get property "agentPresets" without inject/);
  assert.equal(strictCtx.get('agentTeams'), null);
});

test('P3: official-chat-rpc rejects unregistered Stage 1 channels and bad payloads (fail closed)', async () => {
  const store = { load: async () => ({ sessions: [] }), resolve: async () => ({}) };
  const rpc = createOfficialChatRpc(store, {});

  // Handler not wired -> fail closed
  await assert.rejects(
    rpc('chat:work-tree', { projectId: 'proj_123456' }),
    err => err.code === 'OFFICIAL_CHAT_UNAVAILABLE',
  );
  await assert.rejects(
    rpc('work:preview', { projectId: 'proj_123456', batchId: 'b1', workId: 'w1' }),
    err => err.code === 'OFFICIAL_CHAT_UNAVAILABLE',
  );

  // Bad payload (extra field) -> fail closed
  const rpcWithHandlers = createOfficialChatRpc(store, {}, {
    workTree: async (projectId) => ({ project: { projectId } }),
  });
  await assert.rejects(
    rpcWithHandlers('chat:work-tree', { projectId: 'proj_123456', extra: 1 }),
    err => err.code === 'OFFICIAL_CHAT_UNAVAILABLE',
  );
  const ok = await rpcWithHandlers('chat:work-tree', { projectId: 'proj_123456' });
  assert.equal(ok.project.projectId, 'proj_123456');
});

test('P4: summarizeActivityRun deduplicates by callId, omits elapsedMs while running, updates approvals', () => {
  // While approval is pending or tool is running, elapsedMs MUST be null
  const runningSummary = summarizeActivityRun([
    { callId: 'c1', title: 'read', status: 'running', ts: 1000 },
    { kind: 'approval', approvalId: 'app-1', title: '确认导出', status: 'pending', ts: 2000 },
  ]);
  assert.equal(runningSummary.running, true);
  assert.equal(runningSummary.elapsedMs, null);
  assert.equal(runningSummary.pendingApprovals.length, 1);

  // Once approved and completed, pendingApprovals is empty and elapsedMs is computed
  const doneSummary = summarizeActivityRun([
    { callId: 'c1', title: 'read', status: 'completed', ts: 4000 },
    { callId: 'c1', title: 'read', status: 'running', ts: 1000 }, // out-of-order late running
    { callId: 'c2', title: 'bash', status: 'completed', ts: 8000 },
    { kind: 'approval', approvalId: 'app-1', title: '确认导出', status: 'pending', ts: 2000 },
    { kind: 'approval', approvalId: 'app-1', status: 'approved', ts: 3000 },
  ]);
  assert.equal(doneSummary.running, false);
  assert.equal(doneSummary.stepCount, 2);
  assert.equal(doneSummary.steps[0].status, 'completed');
  assert.equal(doneSummary.elapsedMs, 7000);
  assert.equal(doneSummary.pendingApprovals.length, 0);

  const noTs = summarizeActivityRun([
    { callId: 'c1', title: 'read', status: 'completed' },
  ]);
  assert.equal(noTs.stepCount, 1);
  assert.equal(noTs.elapsedMs, null);
});

test('R04-2: terminal approval dominance, missing start timestamp => elapsedMs null, and live tracker parity', () => {
  // Out-of-order: approved @ 51 arrives before late pending @ 12
  const approvalOrder = summarizeActivityRun([
    { kind: 'approval', approvalId: 'a', title: '导出确认', status: 'approved', ts: 51 },
    { kind: 'approval', approvalId: 'a', title: '导出确认', status: 'pending', ts: 12 },
  ]);
  assert.equal(approvalOrder.pendingApprovals.length, 0);

  // Completion-only event without start timestamp must NOT fabricate elapsedMs = 0
  const endOnly = summarizeActivityRun([
    { callId: 'a', title: 'render', status: 'completed', ts: 321 },
  ]);
  assert.equal(endOnly.stepCount, 1);
  assert.equal(endOnly.running, false);
  assert.equal(endOnly.elapsedMs, null);

  // Live tracker parity with summarizeActivityRun
  const tracker = createLiveActivityTracker();
  tracker.push({ callId: 'c1', title: 'cut', status: 'running', ts: 100 });
  assert.equal(tracker.snapshot().elapsedMs, null);
  const finalSnap = tracker.push({ callId: 'c1', title: 'cut', status: 'completed', ts: 250 });
  assert.equal(finalSnap.elapsedMs, 150);
  assert.deepEqual(finalSnap, summarizeActivityRun([
    { callId: 'c1', title: 'cut', status: 'running', ts: 100 },
    { callId: 'c1', title: 'cut', status: 'completed', ts: 250 },
  ]));
});
