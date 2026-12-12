import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createDshNativeAgentService } from '../src/native/dsh-native-agent-service.mjs';
import { createDshSessionStore } from '../src/native/dsh-session-store.mjs';
import { normalizeWorkModeState, promptPrefixForWorkMode } from '../src/native/work-mode.mjs';
import { createModeTool } from '../src/tools/mode-tool.mjs';

test('normalizeWorkModeState and promptPrefixForWorkMode enforce phase and autoExport contracts', () => {
  const auto = normalizeWorkModeState({ mode: 'auto', effective: 'design', reason: '需先出设计卡' });
  assert.equal(auto.mode, 'auto');
  assert.equal(auto.effective, 'design');
  assert.equal(auto.autoExport, false, 'autoExport defaults to false');
  assert.equal(promptPrefixForWorkMode(auto), '会话模式：智能自动（auto）｜当前阶段 design｜自动导出：关闭');

  const autoWithExport = normalizeWorkModeState({ mode: 'produce', autoExport: true });
  assert.equal(autoWithExport.autoExport, true);
  assert.match(promptPrefixForWorkMode(autoWithExport), /自动导出：开启/);

  const explicitChat = normalizeWorkModeState({ mode: 'chat', effective: 'produce' });
  assert.equal(explicitChat.effective, 'chat', 'explicit non-auto mode locks its effective phase');
  assert.match(promptPrefixForWorkMode(explicitChat), /快速对话（chat）/);
  assert.match(promptPrefixForWorkMode({ mode: 'design' }), /当前阶段 design/);
  assert.match(promptPrefixForWorkMode({ mode: 'produce' }), /制片执行（produce）/);
});

test('dshSessionStore and nativeAgentService persist workMode and emit mode_update without changing user content', async t => {
  const root = mkdtempSync(join(tmpdir(), 'openfilm-workmode-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const storeFile = join(root, 'sessions.json');
  const store = createDshSessionStore({ file: storeFile });

  const prompts = [];
  const modelRequests = [];
  let registrations = 0;
  let modeContext;
  const scopedAgent = { id: 'sess-1', session: { header: { agentPreset: 'openfilm-video-editing' } },
    ctx: { get: key => key === 'systemPrompt' ? { context: entry => { registrations++; modeContext = entry; return () => { modeContext = null; }; } } : undefined } };
  // Simulate a lazily resolved Agent with no creation notification to this Host.
  const ctx = {
    agents: { list: () => [], get: () => undefined },
    sessionController: {
      async create() { return { sessionId: 'sess-1' }; },
      async state() { return { running: false, pendingInput: [], queue: [] }; },
      async events() { return { records: [] }; },
      async *follow(_request, signal) {
        signal.addEventListener('abort', () => nextTurn.resolve(null), { once: true });
        yield { type: 'snapshot', records: [], cursor: 0 };
        while (!signal.aborted) {
          const requestId = await nextTurn.promise;
          if (!requestId) return;
          nextTurn = Promise.withResolvers();
          yield { type: 'event', event: { type: 'user/message', data: { source: { rpcId: requestId } } } };
          yield { type: 'event', event: { type: 'turn/end', data: { reason: { kind: 'completed' } } } };
        }
      },
      async resolveAgent(id) { return id === scopedAgent.id ? { agent: scopedAgent } : undefined; },
      async prompt(arg) {
        prompts.push(arg);
        assert.equal(modeContext?.required, true);
        modelRequests.push(modeContext.text());
        if (arg.content[0]?.text === '模拟自动切换') {
          service.setWorkMode(project.projectId, 'sess-1', { effective: 'design', autoExport: false });
          modelRequests.push(modeContext.text());
        }
        nextTurn.resolve(arg.requestId);
        return { accepted: true };
      },
      async modelCatalog() { return { default: { provider: 'deepseek-official', model: 'deepseek-chat' }, providers: [] }; },
      async projections() { return { values: {} }; },
    },
  };
  let nextTurn = Promise.withResolvers();

  const events = [];
  const project = { projectId: 'proj1234', path: root };
  const service = createDshNativeAgentService({
    ctx,
    verifier: async id => (id === project.projectId ? project : null),
    store,
    emit: async (projectId, event) => { events.push({ projectId, event }); return true; },
  });

  try {
    await service.createSession(project.projectId, 'draft-a');
    const attached = await service.attach(project.projectId, 'sess-1', { key: 'k-sess-1' });
    assert.equal(attached.workMode.mode, 'auto');
    assert.equal(attached.workMode.effective, 'chat');
    assert.ok(events.some(e => e.event.update?.sessionUpdate === 'mode_update' && e.event.key === 'k-sess-1'));

    const updated = service.setWorkMode(project.projectId, 'sess-1', { mode: 'design', reason: '复杂新片' });
    assert.equal(updated.mode, 'design');
    assert.equal(updated.effective, 'design');
    assert.equal(updated.autoExport, false);

    const exportEnabled = service.setWorkMode(project.projectId, 'sess-1', { autoExport: true });
    assert.equal(exportEnabled.mode, 'design');
    assert.equal(exportEnabled.autoExport, true);

    const persistedStore = createDshSessionStore({ file: storeFile });
    assert.equal(persistedStore.getWorkMode(project.projectId, 'sess-1')?.mode, 'design');
    assert.equal(persistedStore.getWorkMode(project.projectId, 'sess-1')?.autoExport, true);

    await service.send(project.projectId, { conversation: 'sess-1', key: 'k-sess-1', turnId: 't1', text: '做个科普短片' });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(prompts.length, 1);
    assert.deepEqual(prompts[0].content, [{ type: 'text', text: '做个科普短片' }]);
    assert.match(modeContext.text(), /会话模式：导演设计/);
    await service.send(project.projectId, { conversation: 'sess-1', turnId: 't2', text: '', images: [{ mediaType: 'image/png', data: 'mock' }] });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(prompts[1].content, [{ type: 'image', mediaType: 'image/png', data: 'mock' }]);

    const modeTool = createModeTool({
      isProjectAgent: () => true,
      projectOf: () => ({ projectId: project.projectId, path: root, conversation: 'sess-1' }),
      getMode: (pid, conv) => service.getWorkMode(pid, conv),
      setMode: (pid, conv, next) => service.setWorkMode(pid, conv, next),
    });
    const exec = { agent: { session: { id: 'sess-1' } } };
    await assert.rejects(() => modeTool.execute({ mode: 'produce', phase: 'produce' }, exec), /请由用户/);
    await assert.rejects(() => modeTool.execute({ phase: 'produce' }, exec), /手动工作模式/);
    assert.equal(service.getWorkMode(project.projectId, 'sess-1').mode, 'design');
    assert.match(modeContext.text(), /会话模式：导演设计/);
    const auto = service.setWorkMode(project.projectId, 'sess-1', { mode: 'auto' });
    assert.deepEqual([auto.mode, auto.effective, auto.reason], ['auto', 'chat', '']);
    await service.send(project.projectId, { conversation: 'sess-1', turnId: 't3', text: '模拟自动切换' });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(modelRequests, [
      '会话模式：导演设计（design）｜当前阶段 design｜自动导出：开启',
      '会话模式：导演设计（design）｜当前阶段 design｜自动导出：开启',
      '会话模式：智能自动（auto）｜当前阶段 chat｜自动导出：开启',
      '会话模式：智能自动（auto）｜当前阶段 design｜自动导出：关闭',
    ]);
    assert.deepEqual(prompts[2].content, [{ type: 'text', text: '模拟自动切换' }]);
    assert.equal(registrations, 1);
  } finally {
    await service.close();
  }
  assert.equal(modeContext, null);
});

test('a film-preset conversation outside the panel gets the mode line and /film-mode', async t => {
  const root = mkdtempSync(join(tmpdir(), 'openfilm-filmmode-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createDshSessionStore({ file: join(root, 'sessions.json') });

  let modeContext;
  let command;
  const modes = new Map();
  const agent = {
    id: 'film-session-1',
    session: { id: 'film-session-1', header: { agentPreset: 'openfilm-video-editing' } },
    ctx: {
      get: key => {
        if (key === 'systemPrompt') return { context: entry => { modeContext = entry; return () => { modeContext = undefined; }; } };
        if (key === 'commands') return { register: definition => { command = definition; return () => { command = undefined; }; } };
        return undefined;
      },
    },
  };
  const setFilmMode = (sessionId, patch) => {
    const next = normalizeWorkModeState({ ...(modes.get(sessionId) ?? {}), ...patch, updatedAt: Date.now() });
    modes.set(sessionId, next);
    return next;
  };
  const ctx = {
    agents: { list: () => [agent], get: id => (id === agent.id ? agent : undefined) },
    sessionController: { async *follow() { /* idle */ }, async prompt() { return { ok: true }; } },
    on: () => () => {},
  };
  createDshNativeAgentService({
    ctx,
    verifier: async () => null,
    store,
    emit: async () => true,
    filmModeOf: scoped => modes.get(scoped?.id),
    setFilmMode,
  });

  // 非项目会话：面板没有绑定，模式来自会话级那份，而不是空字符串。
  assert.ok(modeContext, 'the mode context is registered on the agent itself');
  assert.equal(modeContext.text(), '', 'no mode chosen yet means no line at all');
  modes.set(agent.id, normalizeWorkModeState({ mode: 'batch', effective: 'chat' }));
  assert.equal(modeContext.text(), '会话模式：批量制片（batch）｜当前阶段 chat｜自动导出：关闭');

  // /film-mode 注册在同一个 agent 上下文上：先报状态，再切模式。
  assert.ok(command, 'the command is registered on the agent context');
  assert.equal(command.name, 'film-mode');
  assert.match(command.handler({ rawInput: '' }).text, /制片模式：批量制片（batch）/);
  assert.match(command.handler({ rawInput: 'design' }).text, /导演设计/);
  assert.equal(modes.get(agent.id).mode, 'design', 'the command writes the same state the prompt reads');
  assert.match(modeContext.text(), /会话模式：导演设计（design）/);
  assert.match(command.handler({ rawInput: 'nonsense' }).text, /未知的制片模式/);
});

test('batch is a mode, not a phase: it always starts by talking and writing scripts', async () => {
  const { WORK_MODES, WORK_MODE_META, normalizeWorkModeState, promptPrefixForWorkMode } = await import('../src/native/work-mode.mjs');
  assert.equal(WORK_MODES.includes('batch'), true);
  assert.equal(WORK_MODES.indexOf('batch'), WORK_MODES.indexOf('design') + 1, 'batch sits between design and produce');
  assert.equal(WORK_MODE_META.batch.label, '批量制片');
  assert.deepEqual(
    (({ mode, effective }) => ({ mode, effective }))(normalizeWorkModeState({ mode: 'batch' })),
    { mode: 'batch', effective: 'chat' },
    'a batch conversation begins in the chat phase',
  );
  // A stale phase from another mode must not leak into batch.
  assert.equal(normalizeWorkModeState({ mode: 'batch', effective: 'produce' }).effective, 'chat');
  assert.match(promptPrefixForWorkMode({ mode: 'batch' }), /批量制片（batch）/);
  // The other four modes keep their own phase.
  assert.equal(normalizeWorkModeState({ mode: 'design' }).effective, 'design');
  assert.equal(normalizeWorkModeState({ mode: 'produce' }).effective, 'produce');
  assert.equal(normalizeWorkModeState({ mode: 'chat' }).effective, 'chat');
});

test('no996_mode also serves a film-preset conversation that no panel created', async () => {
  const { createModeTool } = await import('../src/tools/mode-tool.mjs');
  const { mergeFilmMode, defaultFilmMode } = await import('../src/native/film-mode.mjs');
  const memory = new Map();
  const read = agent => memory.get(agent.id);
  const modeTool = createModeTool({
    isProjectAgent: () => false,
    isFilmSession: agent => agent?.session?.header?.agentPreset === 'openfilm-video-editing',
    getSessionMode: agent => read(agent) ?? defaultFilmMode(),
    setSessionMode: (agent, patch) => {
      const next = mergeFilmMode(read(agent) ?? defaultFilmMode(), patch);
      memory.set(agent.id, next);
      return next;
    },
  });
  const film = { id: 'film-1', session: { header: { agentPreset: 'openfilm-video-editing' } } };

  const status = await modeTool.execute({}, { agent: film });
  assert.match(status.text, /智能自动/);
  assert.match(status.text, /阶段：chat/);

  const moved = await modeTool.execute({ phase: 'design', reason: '先出设计卡' }, { agent: film });
  assert.match(moved.text, /design/);
  assert.match(moved.text, /先出设计卡/);
  assert.equal(read(film).effective, 'design', 'auto may move its own phase');

  // A manual mode is the person's: the tool reports it and refuses to move it.
  memory.set(film.id, mergeFilmMode(read(film), { mode: 'batch' }));
  await assert.rejects(() => modeTool.execute({ phase: 'produce' }, { agent: film }), /手动工作模式/);
  await assert.rejects(() => modeTool.execute({ mode: 'produce' }, { agent: film }), /请由用户/);

  // Something that is neither a panel conversation nor a film one gets nothing.
  const plain = { id: 'plain', session: { header: { agentPreset: 'default' } } };
  await assert.rejects(() => modeTool.execute({}, { agent: plain }), /film conversation/);
});
