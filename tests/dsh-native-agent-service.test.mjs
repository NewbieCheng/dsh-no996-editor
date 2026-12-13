import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDshNativeAgentService } from '../src/native/dsh-native-agent-service.mjs';
import { createDshSessionStore } from '../src/native/dsh-session-store.mjs';

function makeProject() {
  const path = mkdtempSync(join(tmpdir(), 'no996-native-film-'));
  return { projectId: 'proj_abc123', path };
}

function createFakeCtx({ holdTurn = false, models } = {}) {
  const catalogModels = models ?? [{
    id: 'deepseek-chat',
    name: 'DeepSeek Chat',
    reasoning: { defaultEffort: 'medium', efforts: ['low', 'medium', 'high'] },
  }];
  const created = [];
  const prompts = [];
  const selectedModels = [];
  const cancelled = [];
  const listeners = new Map();
  let nextSeq = 0;

  // Each session gets a queue of follow frames pushed by prompt()
  const queues = new Map();
  const waiters = new Map();
  const existing = new Set();

  const pushFrame = (sessionId, frame) => {
    const wait = waiters.get(sessionId);
    if (wait) {
      waiters.delete(sessionId);
      wait(frame);
      return;
    }
    const q = queues.get(sessionId) ?? [];
    q.push(frame);
    queues.set(sessionId, q);
  };

  const sessionController = {
    async state() { return { running: false, queue: [], pendingInput: [] }; },
    async events() { return { records: [] }; },
    async list() { return { items: created.map(({sessionId}) => ({ sessionId, projections: { values: {
      modelSelection: { next: selectedModels.findLast(m => m.sessionId === sessionId) },
    } } })) }; },
    async create(req) {
      const sessionId = `sess-${++nextSeq}`;
      created.push({ ...req, sessionId });
      existing.add(sessionId);
      return { sessionId, agentPreset: req.agentPreset };
    },
    async projections({ sessionId }) {
      return existing.has(sessionId)
        ? { kind: 'sequenced', asOfSeq: 1, values: { contextPressure: { contextWindow: 128000, projectedTokens: 16000 } } }
        : null;
    },
    async modelCatalog() {
      return {
        groups: [{ id: 'deepseek-official', name: 'DeepSeek', models: catalogModels }],
        default: { provider: 'deepseek-official', model: catalogModels[0].id },
      };
    },
    async selectModel(req) {
      selectedModels.push(req);
      return { selected: req };
    },
    async prompt(req) {
      prompts.push(req);
      queueMicrotask(() => {
        const sid = req.sessionId;
        pushFrame(sid, { type: 'event', event: { type: 'user/message', data: { source: { rpcId: req.requestId } } } });
        pushFrame(sid, { type: 'assistant-stream', frame: { type: 'start', attemptId: 'att-1', turn: 1, step: 1 } });
        pushFrame(sid, { type: 'assistant-stream', frame: { type: 'chunk', attemptId: 'att-1', index: 0, chunk: { type: 'reasoning-delta', text: '先看分镜' } } });
        pushFrame(sid, { type: 'assistant-stream', frame: { type: 'chunk', attemptId: 'att-1', index: 1, chunk: { type: 'text-delta', text: '好的，开始剪辑。' } } });
        pushFrame(sid, { type: 'assistant-stream', frame: { type: 'end', attemptId: 'att-1', index: 2, outcome: { kind: 'committed' } } });
        pushFrame(sid, { type: 'event', event: { type: 'tool/call', data: { callId: 'call-1', name: 'openfilm_film', arguments: '{"op":"read"}' } } });
        pushFrame(sid, { type: 'event', event: { type: 'tool/call', data: { callId: 'call-2', name: 'pwsh', arguments: '{"command":"Get-Date"}' } } });
        pushFrame(sid, { type: 'event', event: { type: 'tool/result', data: { message: { toolCallId: 'call-1', isError: false, content: [{ type: 'text', text: '{"ok":true}' }] } } } });
        pushFrame(sid, { type: 'event', event: { type: 'tool/result', data: { message: { toolCallId: 'call-2', isError: false, content: [{ type: 'text', text: '2026-11-17' }] } } } });
        pushFrame(sid, {
          type: 'event',
          event: {
            type: 'assistant/message',
            data: { message: { id: 'msg-1', content: [{ type: 'reasoning', text: '先看分镜' }, { type: 'text', text: '好的，开始剪辑。' }] } },
          },
        });
        for (const [id, status, isError] of [['todo-1', 'in_progress', false], ['todo-2', 'completed', true]]) {
          pushFrame(sid, { type: 'event', event: { type: 'tool/call', data: { callId: id, name: 'todo_write', arguments: JSON.stringify({ todos: [{ content: '核查分镜', status }] }) } } });
          pushFrame(sid, { type: 'event', event: { type: 'tool/result', data: { message: { toolCallId: id, isError } } } });
        }
        pushFrame(sid, { type: 'event', event: { type: 'compaction/start' } });
        pushFrame(sid, { type: 'event', event: { type: 'compaction/end' } });
        // A held turn is still running: only cancel() ends it.
        if (!holdTurn) pushFrame(sid, { type: 'event', event: { type: 'turn/end', data: { stopReason: 'end_turn' } } });
      });
      return { accepted: true };
    },
    cancel(req) {
      cancelled.push(req);
      pushFrame(req.sessionId, { type: 'turn/end', data: { stopReason: 'cancelled' } });
      return { accepted: true };
    },
    async *follow(req, signal) {
      assert.equal(req.assistantStream, true, 'follow must opt into assistantStream');
      const sid = req.address.sessionId;
      yield {
        type: 'snapshot',
        cursor: 0,
        records: [],
        hasMore: false,
        projections: { asOfSeq: 0, values: { contextPressure: { contextWindow: 128000, projectedTokens: 4096 } } },
      };
      while (!signal.aborted) {
        const q = queues.get(sid);
        if (q && q.length > 0) {
          yield q.shift();
          continue;
        }
        const frame = await new Promise(resolve => {
          const onAbort = () => resolve(null);
          signal.addEventListener('abort', onAbort, { once: true });
          waiters.set(sid, next => {
            signal.removeEventListener('abort', onAbort);
            resolve(next);
          });
        });
        if (!frame) break;
        yield frame;
      }
    },
  };

  return {
    ctx: {
      sessionController,
      llm: {
        async resolveModelInfo(provider, model) {
          const catalog = await sessionController.modelCatalog();
          const group = catalog.groups.find(g => g.id === provider);
          const hit = group?.models.find(m => m.id === model);
          return {
            id: model,
            name: hit?.name ?? model,
            context: { contextWindow: 128000 },
            ...(hit?.reasoning ? { reasoning: hit.reasoning } : {}),
          };
        },
      },
      on(event, fn) {
        const set = listeners.get(event) ?? new Set();
        set.add(fn);
        listeners.set(event, set);
        return () => set.delete(fn);
      },
    },
    created,
    prompts,
    selectedModels,
    cancelled,
    async emitLifecycle(event, agent, next, payload = {}) {
      for (const listener of listeners.get(event) ?? []) await listener({ ...payload, agent }, next);
    },
  };
}

async function awaitIdle(service, projectId, conversation = 'sess-1') {
  for (let i = 0; i < 100 && service.turnState(projectId, { conversation }).active; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(service.turnState(projectId, { conversation }).active, false, 'the native terminal must settle the turn');
}

test('a reloaded page adopts the turn still running instead of prompting it again', async () => {
  const project = makeProject();
  const { ctx, prompts } = createFakeCtx({ holdTurn: true });
  const events = [];
  const service = createDshNativeAgentService({
    ctx,
    verifier: async id => (id === project.projectId ? project : null),
    store: createDshSessionStore(),
    emit: async (projectId, event) => { events.push({ projectId, event }); return true; },
    defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-chat' }),
  });
  await service.createSession(project.projectId, 'draft-175');
  const running = service.send(project.projectId, {
    conversation: 'sess-1', key: 'page-1', turnId: 'turn-9', text: '剪一支片',
    meta: { turnId: 'turn-9', projectTitle: '示例片', sessionId: 'sess-1', agent: 'deepseek', prompt: '剪一支片', turnNo: 2, startedAt: 1, turn: { id: 'turn-9', status: 'generating' } },
  });
  // The page reloads: a new page key attaches while the turn is still running.
  // Wait for the turn to be running, so this asserts the reload case rather than
  // whichever coroutine happened to reach the prompt first.
  for (let i = 0; i < 200 && service.running(project.projectId).length === 0; i++) {
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.equal(service.running(project.projectId).length, 1);
  const attached = await service.attach(project.projectId, 'sess-1', { key: 'page-2' });
  assert.equal(attached.key, 'page-1', 'the running turn keeps the key its events carry');
  assert.equal(attached.activeTurn?.turnId, 'turn-9');
  const listed = service.running(project.projectId);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].key, 'page-1');
  assert.equal(listed[0].cwd, project.path);
  assert.equal(listed[0].meta.turnId, 'turn-9');
  assert.equal(listed[0].meta.turn?.status, 'generating', 'the saved row rides along so the page can rebuild it');
  await assert.rejects(service.send(project.projectId, { conversation: 'sess-1', key: 'page-2', turnId: 'turn-10', text: '再改一下' }), { code: 'OFFICIAL_AGENT_BUSY' });
  assert.equal(prompts.length, 1, 'adoption never sends a second prompt');

  await service.cancel(project.projectId, 'sess-1', 'turn-9');
  assert.deepEqual(await running, { accepted: true, turnId: 'turn-9' });
  await awaitIdle(service, project.projectId);
  assert.equal(service.running(project.projectId).length, 0, 'a settled turn is no longer adopted');
  const after = await service.attach(project.projectId, 'sess-1', { key: 'page-3' });
  assert.equal(after.activeTurn, null);
  assert.equal(after.key, 'page-3', 'a settled conversation takes the new page key back');
  assert.ok(events.some(item => item.event.kind === 'done'));
});

test('replacing a live Agent with the same session id does not erase its project binding', async () => {
  const project = makeProject();
  const { ctx, created, emitLifecycle } = createFakeCtx();
  const service = createDshNativeAgentService({
    ctx, verifier: async id => id === project.projectId ? project : null,
    store: createDshSessionStore(), emit: async () => true,
  });
  try {
    await service.createSession(project.projectId, 'draft-215');
    await service.send(project.projectId, { turnId: 't215', conversation: 'sess-1', key: 'key', text: '查看项目' });
    await awaitIdle(service, project.projectId);
    const sessionId = created[0].sessionId;
    const oldAgent = { id: sessionId, session: { id: sessionId, header: { agentPreset: 'openfilm-video-editing' } } };
    const newAgent = { id: sessionId, session: { id: sessionId, header: { agentPreset: 'openfilm-video-editing' } } };
    await emitLifecycle('agent/disposed', oldAgent);
    await emitLifecycle('agent/created', newAgent);
    assert.equal(service.isProjectAgent(newAgent), true);
    assert.deepEqual(service.projectOfAgent(newAgent), { projectId: project.projectId, path: project.path, conversation: 'sess-1' });
    assert.equal(service.isProjectAgent({ id: 'other', session: { id: 'other' } }), false);
  } finally { await service.close(); }
});

test('a bound project Agent loses access immediately when its live preset changes', async () => {
  const project = makeProject();
  const { ctx, created } = createFakeCtx();
  let livePreset = 'openfilm-video-editing';
  ctx.get = name => name === 'agentPresets' ? { presetForSession: () => livePreset } : undefined;
  const service = createDshNativeAgentService({ ctx, verifier: async () => project, store: createDshSessionStore(), emit: async () => true });
  try {
    await service.createSession(project.projectId, 'draft-234');
    await service.send(project.projectId, { turnId: 't234', conversation: 'sess-1', key: 'key', text: '查看项目' });
    await awaitIdle(service, project.projectId);
    const id = created[0].sessionId;
    const agent = { id, session: { id, header: { agentPreset: 'openfilm-video-editing', cwd: project.path } } };
    ctx.agents = { get: value => value === id ? agent : undefined };
    assert.equal(service.isProjectAgent(agent), true);
    livePreset = 'other-preset';
    assert.equal(service.isProjectAgent(agent), false, 'stale header cannot retain project access');
    assert.equal(service.projectOfAgent(agent), undefined);
    assert.equal(await service.ensureAgentBinding(agent), false);
    livePreset = null;
    assert.equal(service.isProjectAgent(agent), false, 'an explicitly empty current selection fails closed');
    livePreset = 'openfilm-video-editing';
    assert.equal(service.isProjectAgent(agent), true, 'the verified original binding remains usable on returning');
    ctx.get = () => ({ presetForSession: () => { throw new Error('unavailable'); } });
    assert.equal(service.isProjectAgent(agent), false, 'a failing live projection never falls back to the stale header');
  } finally { await service.close(); }
});

test('a stored binding is not hydrated until its project conversation is opened', async () => {
  const project = makeProject();
  const { ctx, created, emitLifecycle } = createFakeCtx();
  const store = createDshSessionStore();
  const options = { ctx, verifier: async id => id === project.projectId ? project : null, store, emit: async () => true };
  const first = createDshNativeAgentService(options);
  await first.createSession(project.projectId, 'draft-258');
  await first.send(project.projectId, { turnId: 't258', conversation: 'sess-1', key: 'key', text: '查看项目' });
  await awaitIdle(first, project.projectId);
  const sessionId = created[0].sessionId;
  await first.close();
  const second = createDshNativeAgentService(options);
  try {
    const agent = { id: sessionId, session: { id: sessionId, header: { agentPreset: 'openfilm-video-editing' } } };
    await emitLifecycle('agent/created', agent);
    assert.equal(second.isProjectAgent(agent), false, 'without verified live-agent and archive state, the stored binding is not trusted');
    await second.attach(project.projectId, 'sess-1', { key: 'new-key' });
    assert.equal(second.isProjectAgent(agent), true, 'opening the exact project conversation hydrates it');
    assert.equal(created.length, 1, 'hydration does not create a duplicate session');
  } finally { await second.close(); }
});

test('a verified live native session restores its exact project binding before a step', async () => {
  const project = makeProject();
  const { ctx, created, emitLifecycle } = createFakeCtx();
  const store = createDshSessionStore();
  let ready = true;
  const options = { ctx, verifier: async id => ready && id === project.projectId ? project : null,
    store, emit: async () => true, canRestoreAgent: () => true };
  const first = createDshNativeAgentService(options);
  await first.createSession(project.projectId, 'draft-280');
  await first.send(project.projectId, { turnId: 't280', conversation: 'sess-1', key: 'key', text: '查看项目' });
  await awaitIdle(first, project.projectId);
  const sessionId = created[0].sessionId;
  await first.close();
  const agent = { id: sessionId, session: { id: sessionId, header: { cwd: project.path, agentPreset: 'openfilm-video-editing' } } };
  ctx.agents = { get: id => id === sessionId ? agent : undefined, list: () => [] };
  ready = false;
  const second = createDshNativeAgentService(options);
  try {
    await emitLifecycle('agent/created', agent);
    assert.equal(second.isProjectAgent(agent), false, 'an unavailable project remains unbound');
    ready = true;
    assert.equal(await second.ensureAgentBinding(agent), true);
    assert.deepEqual(second.projectOfAgent(agent), { projectId: project.projectId, path: await (await import('node:fs/promises')).realpath(project.path), conversation: 'sess-1' });
    assert.equal(created.length, 1, 'no new native session is created');
  } finally { await second.close(); }
});

test('native binding restoration refuses wrong cwd, archived state and ambiguous mappings', async () => {
  const project = makeProject();
  const other = makeProject();
  const { ctx, emitLifecycle } = createFakeCtx();
  const store = createDshSessionStore();
  const id = 'session-existing';
  store.setSession(project.projectId, id, { sessionId: id, cwd: project.path });
  const agent = { id, session: { id, header: { cwd: other.path, agentPreset: 'openfilm-video-editing' } } };
  ctx.agents = { get: () => agent, list: () => [] };
  let allowed = true;
  const service = createDshNativeAgentService({ ctx, verifier: async () => project, store,
    emit: async () => true, canRestoreAgent: () => allowed });
  try {
    await emitLifecycle('agent/created', agent);
    assert.equal(service.isProjectAgent(agent), false, 'a foreign cwd cannot claim the binding');
    agent.session.header.cwd = project.path;
    allowed = false;
    await service.ensureAgentBinding(agent);
    assert.equal(service.isProjectAgent(agent), false, 'unavailable or archived sessions remain unbound');
    allowed = true;
    store.setSession('proj_other', id, { sessionId: id, cwd: other.path });
    await service.ensureAgentBinding(agent);
    assert.equal(service.isProjectAgent(agent), false, 'ambiguous session ids never pick a project');
  } finally { await service.close(); }
});

test('binding removed while project verification is pending cannot be restored', async () => {
  const project = makeProject();
  const { ctx, emitLifecycle } = createFakeCtx();
  const store = createDshSessionStore();
  const id = 'session-existing';
  store.setSession(project.projectId, id, { sessionId: id, cwd: project.path });
  const agent = { id, session: { id, header: { cwd: project.path, agentPreset: 'openfilm-video-editing' } } };
  ctx.agents = { get: () => agent, list: () => [] };
  let resume;
  const gate = new Promise(resolve => { resume = resolve; });
  const service = createDshNativeAgentService({ ctx, verifier: async () => { await gate; return project; },
    store, emit: async () => true, canRestoreAgent: () => true });
  try {
    const pending = emitLifecycle('agent/created', agent);
    store.removeSession(project.projectId, id);
    resume();
    await pending;
    assert.equal(service.isProjectAgent(agent), false);
  } finally { await service.close(); }
});

test('explicit Auto requests prepare the right tool phase before the first prompt without altering user text', async () => {
  const project = makeProject();
  const { ctx, prompts } = createFakeCtx();
  const originalPrompt = ctx.sessionController.prompt;
  const seen = [];
  let service;
  ctx.sessionController.prompt = async request => {
    seen.push(await service.getWorkMode(project.projectId, 'sess-1'));
    return originalPrompt(request);
  };
  service = createDshNativeAgentService({ ctx, verifier: async () => project, store: createDshSessionStore(), emit: async () => true });
  try {
    await service.createSession(project.projectId, 'draft-356');
    await service.send(project.projectId, { turnId: 't356', conversation: 'sess-1', key: 'one', text: '帮我做一条视频' });
    await awaitIdle(service, project.projectId);
    assert.equal(seen[0].effective, 'produce');
    assert.equal(seen[0].autoExport, false, 'phase detection does not authorize export');
    assert.equal(prompts[0].content.at(-1).text, '帮我做一条视频');
    await service.setWorkMode(project.projectId, 'sess-1', { mode: 'design' });
    await service.send(project.projectId, { turnId: 't361', conversation: 'sess-1', key: 'two', text: '帮我做一条视频' });
    await awaitIdle(service, project.projectId);
    assert.equal(seen[1].mode, 'design', 'manual mode wins over text inference');
    assert.equal(seen[1].effective, 'design');
    await service.setWorkMode(project.projectId, 'sess-1', { mode: 'auto', effective: 'chat' });
    await service.send(project.projectId, { turnId: 't365', conversation: 'sess-1', key: 'three', text: '转写这段口播' });
    await awaitIdle(service, project.projectId);
    assert.equal(seen[2].effective, 'produce');
    assert.equal(prompts[2].content.at(-1).text, '转写这段口播');
    assert.equal(prompts.length, 3, 'each panel submission prompts the session controller exactly once');
  } finally { await service.close(); }
});

test('native inbox hints select phase before tool admission without trusting later or mixed messages', async () => {
  const project = makeProject();
  const { ctx, created, emitLifecycle, prompts } = createFakeCtx();
  const service = createDshNativeAgentService({ ctx, verifier: async () => project, store: createDshSessionStore(), emit: async () => true });
  try {
    await service.createSession(project.projectId, 'draft-377');
    await service.send(project.projectId, { turnId: 't377', conversation: 'sess-1', key: 'key', text: '看一下项目' });
    await awaitIdle(service, project.projectId);
    const id = created[0].sessionId;
    const agent = { id, session: { id, header: { cwd: project.path, agentPreset: 'openfilm-video-editing' } } };
    let boundary = { lastTurn: 1, openTurnStartSeq: 10, lastStepStartSeq: null };
    ctx.agents = { get: candidate => candidate === id ? agent : undefined, turnBoundaryOf: () => boundary };
    const user = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '帮我做一条视频' }] };
    const context = { ...user, source: { kind: 'runtime-context' } };
    const claim = message => emitLifecycle('agent/inbox/claimed', agent, undefined, { message, turn: boundary.lastTurn });
    await claim(context);
    await service.ensureAgentBinding(agent);
    assert.equal((await service.getWorkMode(project.projectId, 'sess-1')).effective, 'chat');
    boundary = { lastTurn: 2, openTurnStartSeq: 20, lastStepStartSeq: 21 };
    await claim(user);
    await service.ensureAgentBinding(agent);
    assert.equal((await service.getWorkMode(project.projectId, 'sess-1')).effective, 'chat', 'later steps do not select a phase');
    boundary = { lastTurn: 3, openTurnStartSeq: 30, lastStepStartSeq: 21 };
    await claim(user); await claim(user);
    await service.ensureAgentBinding(agent);
    assert.equal((await service.getWorkMode(project.projectId, 'sess-1')).effective, 'chat', 'multiple user messages are ambiguous');
    boundary = { lastTurn: 4, openTurnStartSeq: 40, lastStepStartSeq: 21 };
    await claim(context); await claim(user);
    assert.equal((await service.getWorkMode(project.projectId, 'sess-1')).effective, 'chat', 'capture alone does not mutate phase');
    await service.ensureAgentBinding(agent);
    assert.equal((await service.getWorkMode(project.projectId, 'sess-1')).effective, 'produce');
    boundary = { lastTurn: 5, openTurnStartSeq: 50, lastStepStartSeq: 45 };
    await claim({ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '什么是分镜？' }] });
    await service.ensureAgentBinding(agent);
    assert.equal((await service.getWorkMode(project.projectId, 'sess-1')).effective, 'chat');
    await service.setWorkMode(project.projectId, 'sess-1', { mode: 'chat' });
    boundary = { lastTurn: 6, openTurnStartSeq: 60, lastStepStartSeq: 55 };
    await claim(user); await service.ensureAgentBinding(agent);
    assert.equal((await service.getWorkMode(project.projectId, 'sess-1')).effective, 'chat', 'manual mode prevails');
    assert.equal(prompts.length, 1, 'no additional model call is introduced');
  } finally { await service.close(); }
});

test('native agent creates preset-bound sessions per conversation, streams frames, and authorizes project agents', async () => {
  const project = makeProject();
  const { ctx, created, prompts, selectedModels } = createFakeCtx();
  const store = createDshSessionStore();
  const events = [];

  const service = createDshNativeAgentService({
    ctx,
    verifier: async id => (id === project.projectId ? project : null),
    store,
    emit: async (projectId, event) => { events.push({ projectId, event }); return true; },
    defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-chat' }),
  });

  try {
    await service.createSession(project.projectId, 'draft-428');
    const res = await service.send(project.projectId, { conversation: 'sess-1', key: 'turn-1', turnId: 'turn-1', text: '帮我剪一下' });
    assert.deepEqual(res, { accepted: true, turnId: 'turn-1' });
    await awaitIdle(service, project.projectId);
    assert.equal(created.length, 1);
    assert.equal(created[0].cwd, project.path);
    assert.equal(created[0].agentPreset, 'openfilm-video-editing');
    assert.equal(prompts.length, 1);
    assert.equal(selectedModels.length, 1);

    // Native agent authorization without MCP
    assert.equal(service.isProjectAgent({ id: created[0].sessionId, session: { id: created[0].sessionId, header: { agentPreset: 'openfilm-video-editing' } } }), true);
    assert.deepEqual(service.projectOfAgent({ id: created[0].sessionId, session: { id: created[0].sessionId, header: { agentPreset: 'openfilm-video-editing' } } }), {
      projectId: project.projectId,
      path: project.path,
      conversation: 'sess-1',
    });
    assert.equal(service.isProjectAgent({ session: { id: 'unrelated' } }), false);

    // Stream + tool + done events (seal carries seal: true, and agent_message_chunk arrives for claimAttempt)
    const kinds = events.map(e => e.event.kind);
    assert.ok(kinds.includes('stream'));
    assert.ok(kinds.includes('update'));
    assert.equal(kinds[kinds.length - 1], 'done');
    const seals = events.filter(e => e.event.kind === 'stream' && e.event.stream?.t === 'seal');
    assert.ok(seals.length >= 1);
    assert.ok(seals.every(e => e.event.stream.seal === true), 'seal frames must carry seal: true');
    assert.equal(events.some(e => e.event.update?.sessionUpdate === 'agent_message_chunk'), true);
    assert.equal(events.some(e => e.event.update?.sessionUpdate === 'agent_thought_chunk'), true);
    const plans = events.flatMap(({ event }) => event.update?.sessionUpdate === 'plan' ? [event.update.entries] : []);
    assert.deepEqual(plans, [[{ content: '核查分镜', status: 'in_progress', priority: 'medium' }]], 'only the successful task update changes the checklist');
    assert.ok(events.some(e => e.event.update?.sessionUpdate === 'tool_call' && e.event.update?.toolName === 'openfilm_film'));
    assert.ok(events.some(e => e.event.update?.sessionUpdate === 'tool_call' && e.event.update?.toolName === 'pwsh' && e.event.update?.kind === 'execute' && e.event.update?.title === 'bash'));
    assert.ok(events.some(e => e.event.update?.sessionUpdate === 'tool_call' && e.event.update?.toolName === 'compaction'));
    assert.ok(events.some(e => e.event.update?.sessionUpdate === 'usage_update' && e.event.update?.used === 4096 && e.event.update?.size === 128000));
    assert.ok(events.some(e => e.event.update?.sessionUpdate === 'usage_update' && e.event.update?.used === 16000 && e.event.update?.size === 128000));
    assert.ok(events.some(e => e.event.update?.sessionUpdate === 'tool_call_update' && e.event.update?.status === 'completed' && e.event.update?.rawOutput));

    // Second conversation opens a distinct DSH session
    await service.createSession(project.projectId, 'draft-465');
    await service.send(project.projectId, { conversation: 'sess-2', key: 'turn-2', turnId: 'turn-2', text: '另一条对话' });
    await awaitIdle(service, project.projectId, 'sess-2');
    assert.equal(created.length, 2);
    assert.notEqual(created[0].sessionId, created[1].sessionId);
    assert.equal(store.all().length, 2);

    // Thinking & model switching
    // A fresh video-creation conversation prefers the deepest advertised tier.
    const thinking = await service.thinkingOption(project.projectId, 'sess-1');
    assert.equal(thinking?.currentValue, 'high');
    assert.equal(thinking?.options[0].name, 'Default (Medium)');
    assert.equal(selectedModels[0].reasoningEffort, 'high');
    await service.selectThinking(project.projectId, 'high', 'sess-1');
    await service.selectModel(project.projectId, { provider: 'deepseek-official', model: 'deepseek-chat' }, 'sess-1');
    assert.equal(selectedModels.at(-1).reasoningEffort, 'high');
  } finally {
    await service.close();
  }
});

test('video creation prefers High only when the model advertises it', async () => {
  const project = makeProject();
  const { ctx, selectedModels } = createFakeCtx({ models: [{
    id: 'mid-only', name: 'Mid only', reasoning: { defaultEffort: 'medium', efforts: ['low', 'medium'] },
  }] });
  const service = createDshNativeAgentService({
    ctx,
    verifier: async id => (id === project.projectId ? project : null),
    store: createDshSessionStore(),
    emit: async () => true,
    defaultSelection: () => ({ provider: 'deepseek-official', model: 'mid-only' }),
  });
  try {
    await service.createSession(project.projectId, 'draft-497');
    await service.send(project.projectId, { turnId: 't497', conversation: 'sess-1', key: 'k', text: '剪一下' });
    await awaitIdle(service, project.projectId);
    assert.equal(selectedModels[0].reasoningEffort, undefined, 'an unsupported High is never invented');
    const thinking = await service.thinkingOption(project.projectId, 'sess-1');
    assert.equal(thinking?.currentValue, '__no996_default__');
  } finally {
    await service.close();
  }
});

test('an explicit follow choice survives a later model switch without persisting a duplicate model', async () => {
  const project = makeProject();
  const { ctx, selectedModels } = createFakeCtx();
  const store = createDshSessionStore();
  const service = createDshNativeAgentService({
    ctx,
    verifier: async id => (id === project.projectId ? project : null),
    store,
    emit: async () => true,
    defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-chat' }),
  });
  try {
    await service.createSession(project.projectId, 'draft-518');
    await service.send(project.projectId, { turnId: 't518', conversation: 'sess-1', key: 'k1', text: '第一条' });
    await awaitIdle(service, project.projectId);
    assert.equal(selectedModels.at(-1).reasoningEffort, 'high');
    await service.selectThinking(project.projectId, '__no996_default__', 'sess-1');
    assert.equal((await service.thinkingOption(project.projectId, 'sess-1')).currentValue, '__no996_default__');
    await service.selectModel(project.projectId, { provider: 'deepseek-official', model: 'deepseek-chat' }, 'sess-1');
    assert.equal(selectedModels.at(-1).reasoningEffort, undefined, 'follow is a choice, not a missing value');
    assert.equal(store.getSession(project.projectId, 'sess-1').selection, undefined);
  } finally {
    await service.close();
  }
});

test('native agent resumes existing sessionId from store when projections finds it', async () => {
  const project = makeProject();
  const { ctx, created } = createFakeCtx();
  // Seed session via create first
  const seeded = await ctx.sessionController.create({ cwd: project.path, agentPreset: 'openfilm-video-editing' });
  const store = createDshSessionStore();
  store.setSession(project.projectId, seeded.sessionId, { sessionId: seeded.sessionId, cwd: project.path });

  const service = createDshNativeAgentService({
    ctx,
    verifier: async () => project,
    store,
    emit: async () => true,
  });

  try {
    await service.send(project.projectId, { conversation: seeded.sessionId, key: 'k1', turnId: 't1', text: '继续' });
    assert.equal(created.length, 1, 'should not create a second session when stored session exists');
    const state = service.sessionState(project.projectId, seeded.sessionId);
    assert.equal(state?.sessionId, seeded.sessionId);
    assert.equal(state?.resumed, true);
  } finally {
    await service.close();
  }
});

test('physically moved projects keep the old session binding but cannot execute in a stale folder', async t => {
  const project = makeProject();
  const moved = makeProject();
  const { ctx, created, prompts } = createFakeCtx();
  const seeded = await ctx.sessionController.create({ cwd: project.path, agentPreset: 'openfilm-video-editing' });
  const store = createDshSessionStore();
  store.setSession(project.projectId, seeded.sessionId, { sessionId: seeded.sessionId, cwd: project.path });
  let folder = moved.path;
  const service = createDshNativeAgentService({ ctx, verifier: async () => ({ ...project, path: folder }), store, emit: async () => true });
  t.after(() => service.close());
  await assert.rejects(service.attach(project.projectId, seeded.sessionId, { key: 'k1' }), { code: 'OFFICIAL_AGENT_PROJECT_FOLDER_CHANGED' });
  await assert.rejects(service.send(project.projectId, { turnId: 't574', conversation: seeded.sessionId, text: '续聊' }), { code: 'OFFICIAL_AGENT_PROJECT_FOLDER_CHANGED' });
  assert.equal(prompts.length, 0);
  assert.equal(created.length, 1);
  assert.equal(store.getSession(project.projectId, seeded.sessionId).sessionId, seeded.sessionId);
  assert.equal(store.getSession(project.projectId, seeded.sessionId).cwd, project.path);
  folder = project.path;
  await service.send(project.projectId, { turnId: 't580', conversation: seeded.sessionId, text: '恢复原目录后续聊' });
  assert.equal(prompts[0].sessionId, seeded.sessionId);
  assert.equal(created.length, 1);
});

test('attach binds page key and pushes usage before any prompt', async () => {
  const project = makeProject();
  const { ctx } = createFakeCtx();
  const store = createDshSessionStore();
  const events = [];
  const service = createDshNativeAgentService({
    ctx,
    verifier: async () => project,
    store,
    emit: async (projectId, event) => { events.push({ projectId, event }); return true; },
    defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-chat', reasoningEffort: 'medium' }),
  });

  try {
    const attached = await service.attach(project.projectId, 'draft-new', { key: 'dsh-page-key' });
    assert.equal(attached.ok, true);
    assert.equal(attached.key, 'dsh-page-key');
    assert.ok(attached.usage?.size > 0, 'usage size must be known without a prompt');
    // Give follow() a tick to also emit its snapshot.
    await new Promise(resolve => setTimeout(resolve, 20));
    const usage = events.filter(e => e.event.update?.sessionUpdate === 'usage_update');
    assert.ok(usage.length >= 1, 'at least one usage_update must be emitted');
    assert.ok(usage.some(e => e.event.key === 'dsh-page-key'), 'usage must use the page key, not dsh-native');
    assert.equal(service.activeKey(project.projectId, 'draft-new'), 'dsh-page-key');
  } finally {
    await service.close();
  }
});

test('resume restores stored model/effort and thinking labels stay English transport', async () => {
  const project = makeProject();
  const { ctx, created } = createFakeCtx();
  const seeded = await ctx.sessionController.create({ cwd: project.path, agentPreset: 'openfilm-video-editing' });
  const store = createDshSessionStore();
  store.setSession(project.projectId, seeded.sessionId, {
    sessionId: seeded.sessionId,
    cwd: project.path,
  });
  await ctx.sessionController.selectModel({ sessionId: seeded.sessionId, provider: 'deepseek-official', model: 'deepseek-chat', reasoningEffort: 'high' });
  const service = createDshNativeAgentService({
    ctx,
    verifier: async () => project,
    store,
    emit: async () => true,
    defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-chat', reasoningEffort: 'low' }),
  });

  try {
    await service.attach(project.projectId, seeded.sessionId, { key: 'dsh-resume' });
    assert.equal(created.length, 1, 'must resume, not create');
    const state = service.sessionState(project.projectId, seeded.sessionId);
    assert.equal(state?.resumed, true);
    assert.equal(state?.model, 'deepseek-official/deepseek-chat');
    assert.equal(state?.effort, 'high');
    assert.equal(state?.modelSource, 'list');

    const catalog = await service.modelCatalog(project.projectId, seeded.sessionId);
    assert.equal(catalog.default.model, 'deepseek-chat');

    const thinking = await service.thinkingOption(project.projectId, seeded.sessionId);
    assert.equal(thinking?.currentValue, 'high');
    assert.deepEqual(thinking?.options.map(o => o.name).slice(1), ['Low', 'Medium', 'High']);

    const diag = service.diagnose(project.projectId, seeded.sessionId);
    assert.equal(diag.modelSource, 'list');
    assert.equal(diag.key, 'dsh-resume');
    assert.ok(diag.usage?.size > 0);
  } finally {
    await service.close();
  }
});

test('selectModel refreshes effort to a supported tier and refuses unsupported thinking', async () => {
  const project = makeProject();
  const { ctx } = createFakeCtx();
  // Extend catalog with a two-tier model.
  const baseCatalog = ctx.sessionController.modelCatalog;
  ctx.sessionController.modelCatalog = async () => {
    const catalog = await baseCatalog();
    catalog.groups[0].models.push({
      id: 'muse-spark',
      name: 'Muse Spark',
      reasoning: { defaultEffort: 'high', efforts: ['off', 'high'] },
    });
    return catalog;
  };

  const store = createDshSessionStore();
  const service = createDshNativeAgentService({
    ctx,
    verifier: async () => project,
    store,
    emit: async () => true,
    defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-chat', reasoningEffort: 'medium' }),
  });

  try {
    await service.createSession(project.projectId, 'draft-683');
    await service.send(project.projectId, { conversation: 'sess-1', key: 'dsh-switch', turnId: 't-switch', text: 'hi' });
    await awaitIdle(service, project.projectId);
    await service.selectThinking(project.projectId, 'medium', 'sess-1');
    await service.selectModel(project.projectId, { provider: 'deepseek-official', model: 'muse-spark' }, 'sess-1');
    const thinking = await service.thinkingOption(project.projectId, 'sess-1');
    assert.deepEqual(thinking?.options.map(o => ({ value: o.value, name: o.name })), [
      { value: '__no996_default__', name: 'Default (High)' },
      { value: 'off', name: 'Off' },
      { value: 'high', name: 'High' },
    ]);
    assert.equal(thinking?.currentValue, 'high', 'medium must drop to model default when unsupported');
    await assert.rejects(
      () => service.selectThinking(project.projectId, 'medium', 'sess-1'),
      error => error.code === 'OFFICIAL_AGENT_INPUT',
    );
    const remembered = (await ctx.sessionController.list()).items[0].projections.values.modelSelection.next;
    assert.equal(remembered?.model, 'muse-spark');
    assert.equal(remembered?.reasoningEffort, 'high');
  } finally {
    await service.close();
  }
});

test('DSH 0.3 reads models without sessionController.modelCatalog', async () => {
  const project = makeProject();
  const { ctx } = createFakeCtx();
  const models = { catalog: ctx.sessionController.modelCatalog };
  delete ctx.sessionController.modelCatalog;
  ctx.get = key => key === 'modelController' ? models : undefined;
  const service = createDshNativeAgentService({ ctx, verifier: async () => project, store: createDshSessionStore(), emit: async () => true });
  try { assert.ok((await service.modelCatalog(project.projectId, '')).groups.length); }
  finally { await service.close(); }
});

test('probe/attach on blank conversation never creates ghost DSH session or workspace', async () => {
  const project = makeProject();
  const { ctx, created } = createFakeCtx();
  let workspaceCreated = 0;
  ctx.get = name => (name === 'workspaceRegistry'
    ? { list: async () => [], create: async () => { workspaceCreated += 1; return { id: 'ws-bad' }; } }
    : undefined);

  const baseCatalog = ctx.sessionController.modelCatalog;
  ctx.sessionController.modelCatalog = async () => {
    const catalog = await baseCatalog();
    catalog.groups[0].models.push({
      id: 'muse-spark',
      name: 'Muse Spark',
      reasoning: { defaultEffort: 'high', efforts: ['off', 'high'] },
    });
    return catalog;
  };

  const store = createDshSessionStore();
  const service = createDshNativeAgentService({
    ctx,
    verifier: async () => project,
    store,
    emit: async () => true,
    defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-chat', reasoningEffort: 'medium' }),
  });

  try {
    const previewValue = Buffer.from(JSON.stringify(['deepseek-official', 'muse-spark'])).toString('base64url');
    const catalog = await service.modelCatalog(project.projectId, '', previewValue);
    assert.equal(catalog.default.model, 'muse-spark');
    const previewThinking = await service.thinkingOption(project.projectId, '', previewValue);
    assert.deepEqual(previewThinking?.options.map(o => o.name), ['Default (High)', 'Off', 'High']);
    assert.equal(previewThinking?.currentValue, '__no996_default__');

    const attached = await service.attach(project.projectId, 'draft-blank', { key: 'dsh-blank-key' });
    assert.equal(attached.ok, true);
    assert.equal(attached.sessionId, null);
    assert.equal(attached.usage?.size, 128000);
    assert.equal(created.length, 0, 'preview and blank attach must not create ghost DSH sessions');
    assert.equal(store.all().length, 0);

    const conversation = await service.createSession(project.projectId, 'draft-blank');
    await service.send(project.projectId, { conversation, key: 'dsh-blank-key', turnId: 't1', text: '开工' });
    assert.equal(created.length, 1);
    assert.equal(created[0].cwd, project.path);
    assert.equal(workspaceCreated, 0, 'film sessions must never call workspaceRegistry.create');
  } finally {
    await service.close();
  }
});

test('selectThinking on blank conversation persists before first prompt and survives attach', async () => {
  const project = makeProject();
  const { ctx } = createFakeCtx();
  const store = createDshSessionStore();
  const service = createDshNativeAgentService({
    ctx,
    verifier: async () => project,
    store,
    emit: async () => true,
    defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-chat', reasoningEffort: 'high' }),
  });

  try {
    await service.attach(project.projectId, 'draft-new', { key: 'k-new' });
    await service.selectThinking(project.projectId, 'low', 'draft-new');
    assert.equal(store.all().length, 0);
    const conversation = await service.createSession(project.projectId, 'draft-new');
    const saved = (await ctx.sessionController.list()).items[0].projections.values.modelSelection.next;
    assert.equal(saved?.model, 'deepseek-chat');
    assert.equal(saved?.reasoningEffort, 'low');

    const thinking = await service.thinkingOption(project.projectId, conversation);
    assert.equal(thinking?.currentValue, 'low');
  } finally {
    await service.close();
  }
});

test('existing No996 conversation uses current catalog window, not the saved projection limit', async () => {
  const project = makeProject();
  const { ctx } = createFakeCtx();
  const store = createDshSessionStore();
  store.setSession(project.projectId, 'dsh-window', {
    sessionId: 'dsh-window', cwd: project.path,
  });
  ctx.sessionController.list = async () => ({ items: [{ sessionId: 'dsh-window', projections: { values: { modelSelection: { next: { provider: 'no996', model: 'auto' } } } } }] });
  ctx.sessionController.projections = async () => ({
    values: { contextPressure: { projectedTokens: 22000, contextWindow: 128000 } },
  });
  let window = 1_000_000;
  ctx.llm.resolveModelInfo = async () => ({ context: window ? { contextWindow: window } : undefined });
  const service = createDshNativeAgentService({ ctx, verifier: async () => project, store, emit: async () => true });
  try {
    const attach = () => service.attach(project.projectId, 'dsh-window', { key: 'k-window' });
    assert.deepEqual((await attach()).usage, { used: 22000, size: 1_000_000 });
    window = 500_000;
    assert.deepEqual((await attach()).usage, { used: 22000, size: 500_000 });
    window = undefined;
    assert.deepEqual((await attach()).usage, { used: 22000, size: 0 });
  } finally {
    await service.close();
  }
});

test('attach falls back to contextBreakdown when contextPressure tokens are zero', async () => {
  const project = makeProject();
  const { ctx } = createFakeCtx();
  const store = createDshSessionStore();
  store.setSession(project.projectId, 'dsh-bd-1', {
    sessionId: 'dsh-bd-1',
    cwd: project.path,
  });
  ctx.sessionController.list = async () => ({ items: [{ sessionId: 'dsh-bd-1', projections: { values: { modelSelection: { next: { provider: 'deepseek-official', model: 'deepseek-chat', reasoningEffort: 'medium' } } } } }] });
  ctx.sessionController.projections = async () => ({
    values: {
      contextPressure: { pressureTokens: 0, contextWindow: 128000 },
      contextBreakdown: { systemTokens: 800, toolsTokens: 400, messageTokens: 300 },
    },
  });
  const service = createDshNativeAgentService({
    ctx,
    verifier: async () => project,
    store,
    emit: async () => true,
  });

  try {
    const attached = await service.attach(project.projectId, 'dsh-bd-1', { key: 'k-bd' });
    assert.deepEqual(attached.usage, { used: 1500, size: 128000 });
  } finally {
    await service.close();
  }
});
