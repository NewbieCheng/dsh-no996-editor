import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createExecutionPort } from '../src/collaboration/execution-port.mjs';
import { createTeamPort, mapTaskAndWorkToBusinessStatus } from '../src/collaboration/team-port.mjs';
import { resolveLiveSessionIdentity } from '../src/collaboration/session-identity.mjs';
import { createSessionGateway } from '../src/native/session/gateway.mjs';
import { createOfficialChatRpc } from '../src/official/official-chat-rpc.mjs';

test('team is off by default; only an opted-in draft enables its own root without dispatch', async () => {
  const enabled = new Set();
  const port = createTeamPort({ getAgentTeams: () => ({
    isEnabled: a => enabled.has(a.id), setEnabled: (a, on) => on ? enabled.add(a.id) : enabled.delete(a.id),
  }) });
  const init = id => port.initializeRoot({projectId:'p', draft:`draft-${id}`, sessionId:id, resolveAgent: id => ({id})});
  assert.equal((await port.getState({projectId:'p', conversation:'draft-a'})).enabled, false);
  assert.equal(enabled.size, 0);
  await port.setEnabled({draftKey:'p:draft-a', enabled:true});
  await init('a'); await init('b');
  assert.deepEqual([...enabled], ['a']);
  assert.equal((await port.getState({liveAgent:{id:'old'}})).enabled, false);
});

function makeFakeDshRuntime() {
  const enabledByRoot = new Map();
  const tasksByRoot = new Map();
  const childrenByRoot = new Map();
  let seq = 0;

  const rootOf = caller => caller?.root ?? caller;

  const agentTeams = {
    isEnabled(caller) {
      return enabledByRoot.get(rootOf(caller).id) === true;
    },
    async setEnabled(agent, enabled) {
      if (rootOf(agent) !== agent) {
        throw Object.assign(new Error('change Team mode from the root Session'), { code: 'TEAM_LEAD_REQUIRED' });
      }
      enabledByRoot.set(agent.id, Boolean(enabled));
    },
    listTasks(caller) {
      return [...(tasksByRoot.get(rootOf(caller).id) ?? [])];
    },
    getTask(caller, id) {
      return (tasksByRoot.get(rootOf(caller).id) ?? []).find(t => t.id === id);
    },
    async createTask(caller, req) {
      const rootId = rootOf(caller).id;
      const list = tasksByRoot.get(rootId) ?? [];
      const task = {
        id: `task-${++seq}`,
        revision: 1,
        subject: req.subject,
        description: req.description ?? '',
        status: 'pending',
        blockedBy: req.blockedBy ?? [],
        ready: (req.blockedBy ?? []).length === 0,
      };
      list.push(task);
      tasksByRoot.set(rootId, list);
      return task;
    },
    async updateTask(caller, req) {
      const rootId = rootOf(caller).id;
      const list = tasksByRoot.get(rootId) ?? [];
      const idx = list.findIndex(t => t.id === req.taskId);
      if (idx < 0) throw Object.assign(new Error('not found'), { code: 'TEAM_TASK_NOT_FOUND' });
      const cur = list[idx];
      if (cur.revision !== req.expectedRevision) {
        throw Object.assign(new Error('stale'), { code: 'TEAM_TASK_STALE_REVISION' });
      }
      if (req.action === 'reassign' && rootOf(caller) !== caller) {
        throw Object.assign(new Error('lead required'), { code: 'TEAM_LEAD_REQUIRED' });
      }
      if (req.action === 'reassign' && cur.blockedBy.some(id => list.find(x => x.id === id)?.status !== 'completed')) {
        throw Object.assign(new Error('blocked'), { code: 'TEAM_TASK_BLOCKED' });
      }
      const next = {
        ...cur,
        revision: cur.revision + 1,
        status: req.action === 'complete' ? 'completed' : req.action === 'reassign' ? 'in_progress' : cur.status,
        ...(req.owner ? { ownerId: req.owner, ownerName: req.owner } : {}),
      };
      list[idx] = next;
      return next;
    },
  };

  const interrupted = [];
  const subagents = {
    capacityOf: () => ({ running: 1, limit: 3 }),
    getProvider: () => ({ ok: true }),
    startActivation: async () => ({}),
    listDescendants: async rootSessionId => childrenByRoot.get(rootSessionId) ?? [],
    interruptByUser: async childId => { interrupted.push(childId); },
  };

  return { agentTeams, subagents, childrenByRoot, interrupted, enabledByRoot };
}

test('P6 / A12: root isolation, toggle read-back, child cannot toggle, close preserves tasks/children, draft has zero side effects', async () => {
  const { agentTeams, subagents, childrenByRoot, interrupted } = makeFakeDshRuntime();
  const executionPort = createExecutionPort({ getSubagents: () => subagents });
  const teamPort = createTeamPort({ getAgentTeams: () => agentTeams, executionPort });

  const rootA = { id: 'root-A' };
  const rootB = { id: 'root-B' };
  const childA1 = { id: 'child-A1', root: rootA };
  childrenByRoot.set('root-A', [{ sessionId: 'child-A1', parentSessionId: 'root-A', rootSessionId: 'root-A', status: 'running' }]);

  // 1. Draft session toggling stores preference only, never creates sessions/tasks
  const draftRes = await teamPort.setEnabled({ liveAgent: null, isChild: false, enabled: true, draftKey: 'proj1:draft-1' });
  assert.equal(draftRes.isDraft, true);
  assert.equal(draftRes.enabled, true);
  assert.equal(agentTeams.isEnabled(rootA), false);

  // 2. Enable on rootA reads back true; rootB stays isolated false
  const enableA = await teamPort.setEnabled({ liveAgent: rootA, isChild: false, enabled: true, operationId: 'op-1' });
  assert.equal(enableA.enabled, true);
  assert.equal((await teamPort.getState({ liveAgent: rootA, rootSessionId: 'root-A' })).enabled, true);
  assert.equal((await teamPort.getState({ liveAgent: rootB, rootSessionId: 'root-B' })).enabled, false);
  await teamPort.setEnabled({ liveAgent: rootB, enabled: true, operationId: 'op-1' });
  assert.equal(agentTeams.isEnabled(rootB), true, 'same operation id in another root is independent');
  await agentTeams.setEnabled(rootB, false);
  assert.equal((await teamPort.setEnabled({ liveAgent: rootB, enabled: true, operationId: 'op-1' })).enabled, false, 'duplicate returns latest official selection');

  // 3. Child cannot toggle team
  await assert.rejects(
    () => teamPort.setEnabled({ liveAgent: childA1, isChild: true, enabled: false }),
    err => err.code === 'TEAM_LEAD_REQUIRED',
  );

  // 4. Create task on rootA, then disable team -> existing tasks and running children remain intact
  const task = await teamPort.createTask(rootA, { subject: '抖音版剪辑' });
  await teamPort.setEnabled({ liveAgent: rootA, isChild: false, enabled: false, operationId: 'op-2' });
  assert.equal((await teamPort.getBoard({ liveAgent: rootA, rootSessionId: 'root-A' })).tasks.length, 1);
  assert.equal(interrupted.length, 0);

  // 5. Explicit stop calls authorized interruptByUser and reports stopState: 'requested'
  const stopRes = await executionPort.stopChild('child-A1');
  assert.equal(stopRes.ok, true);
  assert.equal(stopRes.stopState, 'requested');
  assert.deepEqual(interrupted, ['child-A1']);
});

test('A21: reject diagnostic rows, one-shot members, missing/wrong parent and foreign roots', async () => {
  for (const invalid of [{ kind: 'diagnostic' }, { mode: 'one-shot' }, { parentId: null }, { parentId: 'other' }, { rootSessionId: 'other' }]) {
    const port = createExecutionPort({ getSubagents: () => ({ listDescendants: async () => [
      { kind: 'child', mode: 'continuable', id: 'child-a', parentId: 'root-a', ...invalid },
    ] }) });
    assert.equal((await port.verifyDescendant('root-a', 'child-a', 'root-a')).ok, false);
  }
});

test('P6 / A13: stale revision, blocked dependency, non-lead reassign reject and reconcile latestTask; persistence unconfirmed reconciles without duplicate', async () => {
  const { agentTeams, subagents } = makeFakeDshRuntime();
  const executionPort = createExecutionPort({ getSubagents: () => subagents });
  const teamPort = createTeamPort({ getAgentTeams: () => agentTeams, executionPort });

  const root = { id: 'root-1' };
  const child = { id: 'child-1', root };
  const t1 = await teamPort.createTask(root, { subject: '先做主剪' });
  const t2 = await teamPort.createTask(root, { subject: '后做字幕', blockedBy: [t1.id] });

  // Blocked task cannot be reassigned
  await assert.rejects(
    () => teamPort.updateTask(root, { taskId: t2.id, expectedRevision: 1, action: 'reassign', owner: 'child-1' }),
    err => err.code === 'TEAM_TASK_BLOCKED' && err.latestTask?.id === t2.id,
  );

  // Non-lead cannot reassign
  await assert.rejects(
    () => teamPort.updateTask(child, { taskId: t1.id, expectedRevision: 1, action: 'reassign', owner: 'child-1' }),
    err => err.code === 'TEAM_LEAD_REQUIRED',
  );

  // Valid reassign -> rev 2; stale rev 1 update fails and returns latestTask at rev 2
  const t1Assigned = await teamPort.updateTask(root, { taskId: t1.id, expectedRevision: 1, action: 'reassign', owner: 'child-1' });
  assert.equal(t1Assigned.revision, 2);
  await assert.rejects(
    () => teamPort.updateTask(root, { taskId: t1.id, expectedRevision: 1, action: 'complete' }),
    err => err.code === 'TEAM_TASK_STALE_REVISION' && err.latestTask?.revision === 2,
  );

  // Business vs native status separation
  assert.equal(mapTaskAndWorkToBusinessStatus(t1Assigned, { state: 'making', stopState: 'requested' }), 'stop_requested');
  assert.equal(mapTaskAndWorkToBusinessStatus(t1Assigned, { state: 'queued', queueReason: 'capacity' }), 'waiting_capacity');
  assert.equal(mapTaskAndWorkToBusinessStatus(t1Assigned, { state: 'needsAttention' }), 'failed');
  assert.equal(mapTaskAndWorkToBusinessStatus({ status: 'completed' }, { state: 'checking' }), 'making');
});

test('M2-01 / M2-07: real gateway.listSessions (no sessionId field) -> resolveLiveSessionIdentity (async resolveAgent) -> teamPort -> officialChatRpc', async (t) => {
  const projDir = mkdtempSync(join(tmpdir(), 'no996-m201-proj-'));
  t.after(() => rmSync(projDir, { recursive: true, force: true }));

  const { agentTeams, subagents } = makeFakeDshRuntime();
  const executionPort = createExecutionPort({ getSubagents: () => subagents });
  const teamPort = createTeamPort({ getAgentTeams: () => agentTeams, executionPort });

  const rootAgent = { id: 'lead1111' };
  const childAgent = { id: 'child222', root: rootAgent };
  let resolveAgentCalls = 0;
  const resolveAgent = async sid => {
    resolveAgentCalls += 1;
    if (sid === 'lead1111') return rootAgent;
    if (sid === 'child222') return childAgent;
    return null;
  };

  const rows = [
    { projectId: 'proj_m2_1', conversation: 'lead1111', sessionId: 'lead1111', cwd: projDir, child: false },
    { projectId: 'proj_m2_1', conversation: 'work-part-1', sessionId: 'child222', parentSessionId: 'lead1111', cwd: projDir, child: true },
    { projectId: 'proj_m2_1', conversation: 'arch9999', sessionId: 'arch9999', cwd: projDir, child: false },
  ];
  const bindings = {
    all: () => rows,
    hasExactSession: (pid, conv) => rows.some(r => r.projectId === pid && r.conversation === conv),
    getSession: (pid, conv) => rows.find(r => r.projectId === pid && r.conversation === conv),
    childOf: () => false,
  };
  const gateway = createSessionGateway({
    controller: {
      list: async () => ({ items: [{ sessionId: 'lead1111', cwd: projDir, updatedAt: Date.now(), projections: { values: { title: '总导演' } } }, { sessionId: 'arch9999', cwd: projDir, updatedAt: Date.now() }] }),
      events: async () => ({ records: [], hasMore: false }),
      state: async () => ({}),
    },
    bindings,
    archive: { state: sid => (sid === 'arch9999' ? 'archived' : 'active') },
    verify: async pid => ({ projectId: pid, path: projDir }),
  });

  // Confirm gateway.load returns DTO without `.sessionId`
  const loaded = await gateway.load('proj_m2_1');
  assert.equal(loaded.sessions[0].id, 'lead1111');
  assert.equal(loaded.sessions[0].sessionId, undefined);

  // Real identity resolution awaits resolveAgent and distinguishes root vs child
  const rootId = await resolveLiveSessionIdentity({ gateway, resolveAgent, projectId: 'proj_m2_1', conversation: 'lead1111' });
  assert.equal(rootId.liveAgent, rootAgent);
  assert.equal(rootId.rootSessionId, 'lead1111');
  assert.equal(rootId.isChild, false);
  assert.equal(resolveAgentCalls, 1);

  const childId = await resolveLiveSessionIdentity({ gateway, resolveAgent, projectId: 'proj_m2_1', conversation: 'work-part-1' });
  assert.equal(childId.isChild, true);
  assert.equal(childId.rootSessionId, 'lead1111');
  assert.equal(childId.childId, 'child222');

  // Archived rejected
  await assert.rejects(
    () => resolveLiveSessionIdentity({ gateway, resolveAgent, projectId: 'proj_m2_1', conversation: 'arch9999' }),
    err => err.code === 'OFFICIAL_CHAT_UNAVAILABLE',
  );

  // Official RPC toggles real native team on root, rejects child
  const rpc = createOfficialChatRpc(gateway, null, {
    collaboration: {
      getState: async (pid, conv) => {
        const id = await resolveLiveSessionIdentity({ gateway, resolveAgent, projectId: pid, conversation: conv });
        return teamPort.getState({ projectId: pid, conversation: conv, ...id });
      },
      setEnabled: async (pid, conv, enabled, opId) => {
        const id = await resolveLiveSessionIdentity({ gateway, resolveAgent, projectId: pid, conversation: conv, write: true });
        return teamPort.setEnabled({ ...id, enabled, operationId: opId, draftKey: `${pid}:${conv}` });
      },
    },
  });

  const toggled = await rpc('agent:team-set', { projectId: 'proj_m2_1', conversation: 'lead1111', enabled: true, operationId: 'op-real-1' });
  assert.equal(toggled.enabled, true);
  assert.equal(agentTeams.isEnabled(rootAgent), true);

  await assert.rejects(() => rpc('agent:team-set', { projectId: 'proj_m2_1', conversation: 'work-part-1', enabled: false }));

  // M2-07: Draft preference applied on first send and fails closed if team unavailable
  teamPort.setDraftPreference('proj_m2_1:draft-1', true);
  await agentTeams.setEnabled(rootAgent, false);
  const applied = await teamPort.applyDraftPreferenceOnFirstSend({ liveAgent: rootAgent, draftKey: 'proj_m2_1:draft-1' });
  assert.equal(applied.ok, true);
  assert.equal(agentTeams.isEnabled(rootAgent), true);
  assert.equal(teamPort.getDraftPreference('proj_m2_1:draft-1'), false);
});
