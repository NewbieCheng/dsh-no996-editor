import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createNo996LlmAdapter, registerNo996LlmProvider } from '../src/native/no996-llm-provider.mjs';

test('No996 uses verified tiers, drops stale Auto effort, and explains an upstream tier rejection', async () => {
  const requests = [];
  let rejectUpstream = false;
  const adapter = createNo996LlmAdapter({
    auth: { baseUrl: 'http://127.0.0.1', status: async () => ({ loggedIn: true }), accessToken: async () => 'mock-token' },
    fetchImpl: async (url, init) => {
      if (new URL(url).pathname === '/v1/models') {
        assert.equal(new URL(url).searchParams.get('include'), 'reasoning');
        return Response.json({ data: [
          { id: 'auto', reasoning_efforts: ['low', 'high', 'max'], default_effort: 'high', context_window: 500000 },
          { id: 'fixed', reasoning_efforts: ['low', 'high', 'high', 'invalid'], context_window: 1000000 },
          { id: 'with-medium', reasoning_efforts: ['medium'] },
          { id: 'unknown' },
        ] });
      }
      requests.push(JSON.parse(init.body));
      if (rejectUpstream) return Response.json({ error: { param: 'reasoning_effort', message: 'reasoning effort is not allowed for this model' } }, {
        status: 400, headers: { 'x-request-id': 'mock-request-id' },
      });
      return new Response('data: [DONE]\n\n');
    },
  });
  await adapter.listModels('no996');
  const auto = await adapter.resolveModel('no996', 'auto');
  assert.deepEqual(auto.reasoning.efforts.map(e => e.id), ['low', 'high', 'max']);
  assert.equal(auto.reasoning.defaultEffort, 'high');
  assert.equal(auto.context.contextWindow, 500000);
  const unknown = await adapter.resolveModel('no996', 'unknown');
  assert.equal(unknown.reasoning, undefined);
  assert.equal(unknown.context, undefined);
  const fixed = await adapter.resolveModel('no996', 'fixed');
  assert.equal(fixed.context.contextWindow, 1000000);
  const { reasoning } = fixed;
  assert.deepEqual(reasoning.efforts.map(e => e.id), ['low', 'high']);
  assert.equal(reasoning.defaultEffort, undefined);
  const run = async (model, reasoningEffort) => {
    for await (const _ of adapter.stream({ model, reasoningEffort, messages: [] })) { /* drain */ }
  };
  await run('auto', 'medium');
  await run('fixed');
  await run('fixed', 'low');
  await run('fixed', 'high');
  await run('with-medium', 'medium');
  assert.deepEqual(requests.map(body => body.reasoning?.effort), [undefined, undefined, 'low', 'high', 'medium']);
  await assert.rejects(run('fixed', 'medium'), error => error.status === 400 && error.code === 'REASONING_EFFORT_UNSUPPORTED' && /中.*默认/.test(error.message));
  assert.equal(requests.length, 5);
  rejectUpstream = true;
  await assert.rejects(run('fixed', 'high'), error => error.code === 'REASONING_EFFORT_UNSUPPORTED' && /高.*手动发送.*mock-request-id/.test(error.message));
  assert.equal(requests.length, 6, 'an unsupported explicit tier is never silently retried');
});

test('No996 refreshes the window for an existing adapter and never invents a missing window', async () => {
  let clock = 0;
  let window = 1_000_000;
  let lookups = 0;
  const adapter = createNo996LlmAdapter({
    now: () => clock,
    auth: { baseUrl: 'http://127.0.0.1', status: async () => ({ loggedIn: true }), accessToken: async () => 'mock-token' },
    fetchImpl: async () => { lookups++; return Response.json({ data: [{ id: 'auto', context_window: window }] }); },
  });
  const info = () => adapter.resolveModel('no996', 'auto');
  const results = await Promise.all([info(), info()]);
  assert.deepEqual(results.map(row => row.context.contextWindow), [1_000_000, 1_000_000]);
  assert.equal(lookups, 1);
  clock += 31_000;
  window = 500_000;
  assert.equal((await adapter.prepareCall('no996', 'auto')).model.context.contextWindow, 500_000);
  clock += 31_000;
  window = undefined;
  assert.equal((await info()).context, undefined);
});

function startMockServer(handler) {
  const server = http.createServer(handler);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('no996-llm-provider: advertises auto with image modality and streams Responses SSE + images via JWT', async () => {
  let capturedHeaders = null;
  let capturedBody = null;

  const { server, url } = await startMockServer(async (req, res) => {
    if (req.url === '/v1/models?include=reasoning') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        data: [{ id: 'auto', name: 'Auto Router', input_modalities: ['text', 'image'], reasoning_efforts: ['high'] }],
      }));
      return;
    }
    if (req.url === '/v1/responses') {
      capturedHeaders = req.headers;
      const chunks = [];
      for await (const c of req) chunks.push(c);
      capturedBody = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const sendEvt = (evt, data) => res.write(`event: ${evt}\ndata: ${JSON.stringify(data)}\n\n`);
      sendEvt('response.reasoning_summary_text.delta', { delta: 'thinking...' });
      sendEvt('response.output_text.delta', { delta: 'Hello ' });
      sendEvt('response.output_text.delta', { delta: 'vision!' });
      sendEvt('response.completed', {
        response: {
          status: 'completed',
          usage: { input_tokens: 120, output_tokens: 15, total_tokens: 135, input_tokens_details: { cached_tokens: 20 } },
        },
      });
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }
    res.writeHead(404).end();
  });

  try {
    let dirty = 0;
    const adapter = createNo996LlmAdapter({
      auth: {
        baseUrl: url,
        dev: false,
        status: async () => ({ loggedIn: true, guest: false }),
        accessToken: async () => 'jwt-live-token',
      },
      resolveAttachments: () => ({
        readImageRequest: async () => ({
          bytes: Uint8Array.from([1, 2, 3, 4]),
          mediaType: 'image/png',
        }),
      }),
      onWalletDirty: () => { dirty++; },
    });

    const models = await adapter.listModels('no996');
    assert.equal(models[0].id, 'auto');
    assert.deepEqual(models[0].inputModalities, ['text', 'image']);

    const chunks = [];
    for await (const chunk of adapter.stream({
      provider: 'no996',
      model: 'auto',
      reasoningEffort: 'high',
      system: 'Be helpful',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', attachment: { attachmentId: 'att-1', width: 64, height: 64, bytes: 4, mediaType: 'image/png' } },
            { type: 'text', text: 'What is in this frame?' },
          ],
        },
      ],
    })) {
      chunks.push(chunk);
    }

    assert.equal(capturedHeaders.authorization, 'Bearer jwt-live-token');
    assert.ok(String(capturedHeaders['user-agent'] || '').includes('deepseek-harness'));
    assert.equal(capturedBody.model, 'auto');
    assert.equal(capturedBody.reasoning.effort, 'high');
    assert.equal(capturedBody.input[0].content[0].type, 'input_image');
    assert.ok(capturedBody.input[0].content[0].image_url.startsWith('data:image/png;base64,'));

    assert.ok(chunks.some(c => c.type === 'reasoning-delta' && c.text === 'thinking...'));
    assert.ok(chunks.some(c => c.type === 'text-delta' && c.text === 'Hello '));
    const usage = chunks.find(c => c.type === 'usage');
    assert.equal(usage?.usage?.inputTokens, 100);
    assert.equal(usage?.usage?.outputTokens, 15);
    assert.equal(dirty, 1);

    // Signed-out adapter still advertises `no996/auto` with a sign-in hint so DSH keeps the group visible
    const signedOutAdapter = createNo996LlmAdapter({
      auth: {
        baseUrl: url,
        dev: false,
        status: async () => ({ loggedIn: false }),
        accessToken: async () => null,
      },
    });
    const signedOutModels = await signedOutAdapter.listModels('no996');
    assert.equal(signedOutModels.length, 1);
    assert.equal(signedOutModels[0].id, 'auto');
    assert.match(signedOutModels[0].name, /需先登录/);
    await assert.rejects(
      async () => {
        for await (const _ of signedOutAdapter.stream({ provider: 'no996', model: 'auto', messages: [] })) {
          // drain
        }
      },
      (err) => err?.code === 'INVALID_CREDENTIAL',
    );

    // Registration refresh triggers handle.replace(['no996']) so DSH re-lists models on login
    let replaced = null;
    const reg = registerNo996LlmProvider({
      llm: {
        registerAdapter(_routes, _adapter) {
          const fn = () => {};
          fn.replace = (next) => { replaced = next; };
          return fn;
        },
      },
    }, { auth: { baseUrl: url } });
    reg.refresh();
    assert.deepEqual(replaced, ['no996']);
  } finally {
    await new Promise(r => server.close(r));
  }
});
