import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { desktopLibrary } from '../src/editing-runtime/project-import.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEditingModelBroker, anthropicRequestToLlm, editingModelKey } from '../src/editing-runtime/model-broker.mjs';
import { createEditingFederatedAdapter, EDITING_FEDERATED_PROVIDER } from '../src/editing-runtime/worker-model-provider.mjs';
import { createEditingRuntimeWorker } from '../src/editing-runtime/worker.mjs';
import { createEditingWorkerStudioBridge } from '../src/editing-runtime/route-bridge.mjs';

function fakeLlm(handler, extra = {}) {
  const calls = [];
  return {
    calls,
    ctx: {
      agentDefaultModel: { currentSelection: () => ({ provider: 'mock-a', model: 'mock-chosen' }) },
      llm: {
        secretProviderCredential: 'A_REAL_CREDENTIAL_MUST_STAY_IN_HOST',
        listProviders: () => [{ id: 'mock-a', name: 'Mock A' }, { id: 'other', name: 'Other' }],
        listModels: async provider => provider === 'mock-a'
          ? [{ id: 'mock-chosen', name: 'Chosen' }, { id: 'mock-other', name: 'Other' }]
          : [{ id: 'other-model', name: 'Other Model' }],
        stream(options) {
          calls.push(options);
          // A's real adapters (pi-ai/deepseek) dereference message.source while
          // converting history; a message without one fails the next turn.
          for (const message of options.messages) {
            if (message.role === 'assistant') assert.equal(message.source?.kind, 'model', 'assistant history must carry its model source');
            if (message.role === 'tool') assert.equal(message.source?.kind, 'tool', 'tool history must carry its call source');
          }
          return handler(options, calls.length);
        },
      },
    },
    ...extra,
  };
}

function parseSse(text) {
  return text.trim().split(/\n\n+/).map(frame => {
    const event = /^event: (.+)$/m.exec(frame)?.[1];
    const data = /^data: (.+)$/m.exec(frame)?.[1];
    return { event, data: JSON.parse(data) };
  });
}

const turnBody = overrides => ({
  model: editingModelKey('mock-a', 'mock-chosen'),
  stream: true,
  max_tokens: 1024,
  messages: [{ role: 'user', content: [{ type: 'text', text: '你好' }] }],
  ...overrides,
});

test('model broker authenticates, pins to A directory, and streams multiple Messages chunks', async t => {
  let signalSeen;
  const fake = fakeLlm(options => {
    signalSeen = options.signal;
    return (async function* () {
      yield { type: 'reasoning-delta', index: 0, text: '想' };
      yield { type: 'reasoning-delta', index: 0, text: '一下' };
      yield { type: 'block-end', index: 0, block: { type: 'reasoning', text: '想一下' } };
      yield { type: 'text-delta', index: 1, text: '你' };
      yield { type: 'text-delta', index: 1, text: '好呀' };
      yield { type: 'block-end', index: 1, block: { type: 'text', text: '你好呀' } };
      yield { type: 'usage', usage: { inputTokens: 17, outputTokens: 4, cacheReadTokens: 3 } };
      yield { type: 'finish', reason: { kind: 'stop' } };
    })();
  });
  const broker = createEditingModelBroker({ ctx: fake.ctx });
  t.after(() => broker.close());
  const { url, token } = await broker.start();
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.ok(token.length >= 64);
  assert.equal(JSON.stringify(broker.status()).includes(token), false);
  const denied = await fetch(`${url}/anthropic/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': 'x'.repeat(token.length) }, body: '{}' });
  assert.equal(denied.status, 401);
  assert.equal((await fetch(`${url}/anthropic/v1/messages`, { headers: { 'x-api-key': token } })).status, 404);
  const reply = await fetch(`${url}/anthropic/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': token },
    body: JSON.stringify(turnBody({ model: editingModelKey('other', 'other-model'), tools: [{ name: 'no996_get', description: 'Read', input_schema: { type: 'object', properties: {} } }] })),
  });
  assert.equal(reply.status, 200);
  assert.match(reply.headers.get('content-type'), /text\/event-stream/);
  const frames = parseSse(await reply.text());
  assert.equal(frames[0].event, 'message_start');
  assert.equal(frames.filter(frame => frame.event === 'content_block_delta' && frame.data.delta.type === 'text_delta').map(frame => frame.data.delta.text).join(''), '你好呀');
  assert.equal(frames.filter(frame => frame.event === 'content_block_delta' && frame.data.delta.type === 'thinking_delta').map(frame => frame.data.delta.thinking).join(''), '想一下');
  const delta = frames.find(frame => frame.event === 'message_delta');
  assert.equal(delta.data.delta.stop_reason, 'end_turn');
  assert.equal(delta.data.usage.output_tokens, 4);
  assert.equal(delta.data.usage.input_tokens, 17);
  assert.equal(frames.at(-1).event, 'message_stop');

  assert.equal(fake.calls.length, 1);
  const request = fake.calls[0];
  assert.equal(request.provider, 'other');
  assert.equal(request.model, 'other-model');
  assert.deepEqual(request.messages, [{ role: 'user', content: [{ type: 'text', text: '你好' }] }]);
  assert.equal(request.tools[0].name, 'no996_get');
  assert.ok(signalSeen instanceof AbortSignal);
  assert.equal(fake.ctx.llm.secretProviderCredential.includes(token), false);
  const unknown = await fetch(`${url}/anthropic/v1/messages`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': token },
    body: JSON.stringify(turnBody({ model: editingModelKey('mock-a', 'not-in-directory') })),
  });
  assert.equal(unknown.status, 403);
  assert.equal(fake.calls.length, 1, 'unknown model must never fall back to a default or invoke A');
  const catalogReply = await fetch(`${url}/v1/catalog`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(catalogReply.status, 200);
  const catalog = await catalogReply.json();
  assert.deepEqual(catalog.models.map(row => row.key).sort(), [editingModelKey('mock-a', 'mock-chosen'), editingModelKey('mock-a', 'mock-other'), editingModelKey('other', 'other-model')].sort());
  assert.equal(catalog.default.key, editingModelKey('mock-a', 'mock-chosen'));
  assert.equal(catalog.capabilities.desktopPluginTools, false);
  assert.equal((await fetch(`${url}/v1/catalog`, { headers: { authorization: 'Bearer wrong' } })).status, 401);
});

test('model broker maps tools and rejects invalid/oversized input without invoking A', async t => {
  const fake = fakeLlm(() => (async function* () { yield { type: 'finish', reason: { kind: 'stop' } }; })());
  const broker = createEditingModelBroker({ ctx: fake.ctx, maxBodyBytes: 4096 });
  t.after(() => broker.close());
  const { url, token } = await broker.start();
  const mapped = anthropicRequestToLlm({
    system: 'be precise',
    messages: [
      { role: 'user', content: '查一下' },
      { role: 'assistant', content: [{ type: 'thinking', thinking: '先调用' }, { type: 'tool_use', id: 'toolu_1', name: 'no996_get', input: { projectId: 'p1' } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: [{ type: 'text', text: 'ok' }] }] },
    ],
    tools: [{ name: 'no996_get', input_schema: { type: 'object' } }],
  });
  assert.equal(mapped.messages[0].role, 'system');
  assert.deepEqual(mapped.messages[2].content[1], { type: 'tool-call', id: 'toolu_1', name: 'no996_get', arguments: '{"projectId":"p1"}' });
  assert.equal(mapped.messages[3].role, 'tool');
  assert.equal(mapped.messages[3].toolCallId, 'toolu_1');
  assert.deepEqual(mapped.messages[3].source, { kind: 'tool', callId: 'toolu_1' });
  assert.equal(mapped.messages[3].content[0].text, 'ok');
  const routed = anthropicRequestToLlm({ messages: [{ role: 'assistant', content: '上一轮' }, { role: 'user', content: '继续' }] }, { provider: 'mock-a', model: 'mock-chosen' });
  assert.deepEqual(routed.messages[0].source, { kind: 'model', provider: 'mock-a', model: 'mock-chosen' });
  const unsupported = await fetch(`${url}/anthropic/v1/messages`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(turnBody({ messages: [{ role: 'user', content: [{ type: 'image', source: {} }] }] })),
  });
  assert.equal(unsupported.status, 400);
  assert.equal((await unsupported.json()).error.code, 'EDITING_BROKER_UNSUPPORTED');
  const large = await fetch(`${url}/anthropic/v1/messages`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': token },
    body: JSON.stringify(turnBody({ padding: 'x'.repeat(5000) })),
  });
  assert.equal(large.status, 413);
  assert.equal(fake.calls.length, 0);
});

test('model broker aborts the A model call when the worker disconnects mid-stream', async t => {
  let firstChunk;
  let abortedSignal;
  const firstSeen = new Promise(resolve => { firstChunk = resolve; });
  const aborted = new Promise(resolve => { abortedSignal = resolve; });
  const fake = fakeLlm(options => (async function* () {
    yield { type: 'text-delta', index: 0, text: '第一段' };
    firstChunk();
    await new Promise(resolve => {
      if (options.signal.aborted) resolve(); else options.signal.addEventListener('abort', resolve, { once: true });
    });
    abortedSignal(options.signal.aborted);
    yield { type: 'finish', reason: { kind: 'aborted' } };
  })());
  const broker = createEditingModelBroker({ ctx: fake.ctx });
  t.after(() => broker.close());
  const { url, token } = await broker.start();
  const controller = new AbortController();
  const request = await fetch(`${url}/anthropic/v1/messages`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': token }, body: JSON.stringify(turnBody()),
    signal: controller.signal,
  });
  assert.equal(request.status, 200);
  const reader = request.body.getReader();
  const first = await reader.read();
  assert.match(Buffer.from(first.value).toString(), /第一段/);
  await firstSeen;
  controller.abort();
  assert.equal(await Promise.race([aborted, new Promise(resolve => setTimeout(() => resolve(false), 3000))]), true);
  const released = Date.now() + 1000;
  while (broker.status().active !== 0 && Date.now() < released) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(broker.status().active, 0);
});

test('real official worker reaches A only through broker, replies and persists inside worker root', async t => {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-editing-broker-proof-'));
  const replyOne = '受控模型代理回复甲：文字来自A所提供的目录模型';
  const replyTwo = '受控模型代理回复乙：续聊由Worker自己恢复历史';
  const seen = [];
  const fake = fakeLlm(options => (async function* () {
    const priorAssistant = JSON.stringify(options.messages.filter(message => message.role === 'assistant'));
    const answer = priorAssistant.includes('代理回复甲') ? replyTwo : replyOne;
    seen.push({ provider: options.provider, model: options.model, hasTools: Array.isArray(options.tools) && options.tools.length > 0, priorAssistant, promptText: JSON.stringify(options.messages) });
    // Several deltas emulate token streaming across the entire path.
    const cut = Math.max(1, Math.floor(answer.length / 3));
    yield { type: 'text-delta', index: 0, text: answer.slice(0, cut) };
    yield { type: 'text-delta', index: 0, text: answer.slice(cut, cut * 2) };
    yield { type: 'text-delta', index: 0, text: answer.slice(cut * 2) };
    yield { type: 'block-end', index: 0, block: { type: 'text', text: answer } };
    yield { type: 'usage', usage: { inputTokens: 21, outputTokens: 9 } };
    yield { type: 'finish', reason: { kind: 'stop' } };
  })());
  const broker = createEditingModelBroker({ ctx: fake.ctx });
  let worker;
  try {
    const librarySource = desktopLibrary({ OPENFILM_LIBRARY: join(root, 'library'), OPENFILM_HOME: join(root, 'desktop-studio') }, root);
    await mkdir(librarySource.desktop, { recursive: true });
    // Desktop global instructions must NOT leak into the editing worker;
    // the worker reads only its own profile-local instruction files.
    await writeFile(join(librarySource.desktop, 'AGENTS.md'), 'DESKTOP_RULE_MUST_NOT_LEAK');
    await mkdir(join(root, 'dsh-home'), { recursive: true });
    await writeFile(join(root, 'dsh-home', 'AGENTS.md'), 'WORKER_RULE_ALPHA');
    worker = createEditingRuntimeWorker({ root, librarySource, modelBroker: broker, startTimeoutMs: 60000 });
    const ready = await worker.start();
    const brokerCred = broker.credentials();
    assert.equal(brokerCred.url, broker.url);
    const patch = await readFile(join(root, 'dsh-home', 'profiles', 'web', 'cordis.patch.yml'), 'utf8');
    assert.match(patch, /provider: editing-federated/);
    assert.match(patch, /disabled: true/);
    assert.ok(patch.includes(editingModelKey('mock-a', 'mock-chosen')), 'worker default must be an id from A catalog');
    assert.equal(patch.includes('NO996_EDITING_MODEL_TOKEN'), false);
    assert.equal(patch.includes(fake.ctx.llm.secretProviderCredential), false);
    const status = JSON.stringify(worker.status());
    assert.equal(status.includes(brokerCred.token), false);
    assert.equal(status.includes(fake.ctx.llm.secretProviderCredential), false);
    const bridge = createEditingWorkerStudioBridge({ acquireWorker: async () => ({ url: ready.webUrl }) });
    const project = await bridge.rpc('project:create-blank', { ratio: '16:9', seconds: 30, language: '中文' });
    const session = await bridge.rpc('chat:create', { projectId: project.projectId, draft: 'draft-broker-proof' });
    assert.match(session.id, /^session-[\w-]+$/);
    const menu = await bridge.rpc('agent:models', { projectId: project.projectId, conversation: session.id });
    assert.equal(menu.options.length, 3, 'worker menu must contain exactly A directory models, not its own DeepSeek defaults');
    assert.equal(menu.options.some(option => /deepseek/i.test(option.name)), false);
    assert.ok(menu.options.some(option => option.name.includes('Other Model')));
    const otherChoice = menu.options.find(option => option.name.includes('Other Model'));
    assert.equal((await bridge.rpc('agent:select-model', { projectId: project.projectId, conversation: session.id, value: otherChoice.value })).ok, true);
    const prompt = text => ({ projectId: project.projectId, conversation: session.id, key: 'broker-proof-key', turnId: `turn-${Date.now()}`, text,
      meta: { turnId: `turn-${Date.now()}`, projectId: project.projectId, projectTitle: '代理隔离探针', turnNo: 1, startedAt: Date.now() } });
    const first = await bridge.rpc('agent:prompt', prompt('请通过代理回复第一轮'));
    assert.equal(first.accepted, true);
    const projectionPath = join(root, 'dsh-home', 'storages', 'session_projcache', 'sessions', `${session.id}.json`);
    let cache;
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      try {
        cache = JSON.parse(await readFile(projectionPath, 'utf8'));
        if (JSON.stringify(cache).includes(replyOne)) break;
      } catch { /* projection not flushed yet */ }
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    assert.ok(JSON.stringify(cache).includes(replyOne), 'worker projection must persist reply routed through A broker');
    assert.ok(seen.length >= 1, 'A ctx.llm.stream must be invoked');
    assert.ok(seen.every(call => call.provider === 'other' && call.model === 'other-model'), 'worker must honor the non-default A model chosen in its menu');
    assert.ok(seen.some(call => call.promptText.includes('请通过代理回复第一轮')));
    assert.ok(seen.some(call => call.promptText.includes('WORKER_RULE_ALPHA')));
    assert.equal(seen.some(call => call.promptText.includes('DESKTOP_RULE_MUST_NOT_LEAK')), false);
    // Second turn must send the prior assistant reply back into the model input.
    const second = await bridge.rpc('agent:prompt', prompt('请回复第二轮'));
    assert.equal(second.accepted, true);
    const secondDeadline = Date.now() + 30000;
    while (Date.now() < secondDeadline) {
      try { cache = JSON.parse(await readFile(projectionPath, 'utf8')); if (JSON.stringify(cache).includes(replyTwo)) break; } catch { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    assert.ok(JSON.stringify(cache).includes(replyTwo));
    assert.ok(seen.some(call => call.provider === 'other' && call.model === 'other-model' && call.priorAssistant.includes('代理回复甲')));
    assert.equal(fake.ctx.llm.secretProviderCredential.includes(brokerCred.token), false);
    assert.equal(broker.status().state, 'ready');
    await worker.stop('broker-test-stop');
    worker = null;
    assert.equal(broker.status().state, 'closed');
    const portReply = await fetch(`${brokerCred.url}/anthropic/v1/messages`, { method: 'POST', headers: { 'x-api-key': brokerCred.token }, body: '{}' }).catch(() => null);
    assert.equal(portReply, null, 'closed broker must not still be reachable');
  } finally {
    if (worker) await worker.stop('broker-test-finally').catch(() => {});
    await broker.close().catch(() => {});
    await rm(root, { recursive: true, force: true, maxRetries: 40, retryDelay: 200 }).catch(() => {});
  }
});

test('worker federated adapter lists exactly A providers/models and honors the selected non-default model', async t => {
  const fake = fakeLlm(options => (async function* () {
    yield { type: 'text-delta', index: 0, text: '由第三方模型回复' };
    yield { type: 'block-end', index: 0, block: { type: 'text', text: '由第三方模型回复' } };
    yield { type: 'finish', reason: { kind: 'stop' } };
  })());
  // Models can be added/removed/changed in A. Every call uses a fresh
  // directory rather than a static list baked into the worker profile.
  let thirdParty = [{ id: 'third-party-new-model', name: '第三方新模型', reasoning: { efforts: ['low', 'high'], defaultEffort: 'low' } }];
  fake.ctx.agentDefaultModel.currentSelection = () => ({ provider: 'other', model: 'third-party-new-model', reasoningEffort: 'high' });
  const originalListModels = fake.ctx.llm.listModels;
  fake.ctx.llm.listModels = async provider => {
    if (provider === 'other') return thirdParty;
    return originalListModels(provider);
  };
  const broker = createEditingModelBroker({ ctx: fake.ctx, catalogTtlMs: 0 });
  t.after(() => broker.close());
  const { url, token } = await broker.start();
  const adapter = createEditingFederatedAdapter({ origin: url, token });
  let rows = await adapter.listModels(EDITING_FEDERATED_PROVIDER);
  assert.deepEqual(rows.map(row => row.id).sort(), [
    editingModelKey('mock-a', 'mock-chosen'), editingModelKey('mock-a', 'mock-other'), editingModelKey('other', 'third-party-new-model'),
  ].sort());
  assert.equal(rows.some(row => /deepseek|mock-chosen/.test(row.name)), false);

  const selected = editingModelKey('other', 'third-party-new-model');
  assert.equal((await broker.catalog()).reasoningEffort, 'high');
  assert.equal(rows.find(row => row.id === selected).reasoning.defaultEffort, 'high');
  // Bare string efforts from providers must become {id, name} objects: the
  // worker llm core rejects string efforts during model resolution.
  assert.deepEqual(rows.find(row => row.id === selected).reasoning.efforts, [{ id: 'low', name: 'low' }, { id: 'high', name: 'high' }]);
  const chunks = [];
  for await (const chunk of adapter.stream({ provider: EDITING_FEDERATED_PROVIDER, model: selected, reasoningEffort: 'low', messages: [{ role: 'developer', content: 'shared context' }, { role: 'user', content: [{ type: 'text', text: '选第三方模型' }] }] })) chunks.push(chunk);
  assert.equal(fake.calls[0].reasoningEffort, 'low');
  assert.equal(fake.calls[0].messages[0].role, 'developer');
  assert.equal(chunks.filter(chunk => chunk.type === 'text-delta').map(chunk => chunk.text).join(''), '由第三方模型回复');
  assert.equal(chunks.at(-1).type, 'finish');
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0].provider, 'other');
  assert.equal(fake.calls[0].model, 'third-party-new-model');

  thirdParty = [{ id: 'third-party-removed-and-replaced', name: '另一模型' }];
  rows = await adapter.listModels(EDITING_FEDERATED_PROVIDER);
  assert.ok(rows.some(row => row.id === editingModelKey('other', 'third-party-removed-and-replaced')));
  assert.equal(rows.some(row => row.id === selected), false);
  await assert.rejects(async () => {
    for await (const chunk of adapter.stream({ provider: EDITING_FEDERATED_PROVIDER, model: selected, messages: [{ role: 'user', content: [{ type: 'text', text: '旧模型应拒绝' }] }] })) void chunk;
  }, error => error.code === 'EDITING_FEDERATED_MODEL_DENIED');
  assert.equal(fake.calls.length, 1, 'removed model must not invoke A or fallback to another model');
});
