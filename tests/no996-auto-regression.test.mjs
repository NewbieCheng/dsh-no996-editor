import test from 'node:test';
import assert from 'node:assert/strict';
import { createNo996LlmAdapter } from '../src/native/no996-llm-provider.mjs';

const auth = { baseUrl: 'http://127.0.0.1', accessToken: async () => 'mock', status: async () => ({ loggedIn: true }) };
const drain = async (adapter, options) => {
  const out = [];
  for await (const chunk of adapter.stream(options)) out.push(chunk);
  return out;
};

const streamFrames = (...frames) => new Response(frames.map(([type, data]) =>
  `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`).join(''));

test('Auto tool streaming accepts split arguments, excludes undefined, and keeps two tool IDs', async () => {
  let request;
  const adapter = createNo996LlmAdapter({ auth, fetchImpl: async (url, init) => {
    if (new URL(url).pathname === '/v1/models') return Response.json({ data: [{ id: 'auto', reasoning_efforts: ['low', 'high', 'max'], default_effort: 'high' }] });
    request = JSON.parse(init.body);
    return streamFrames(
      ['response.output_item.added', { output_index: 0, item: { type: 'function_call', call_id: 'a', name: 'read' } }],
      ['response.function_call_arguments.delta', { output_index: 0, delta: '{' }],
      ['response.function_call_arguments.delta', { output_index: 1, call_id: 'b', delta: '{}' }],
      ['response.function_call_arguments.delta', { output_index: 0, delta: '}' }],
      ['response.output_item.done', { output_index: 1, item: { type: 'function_call', call_id: 'b', name: 'frame', arguments: '{}' } }],
      ['response.completed', { response: { status: 'completed' } }],
    );
  } });
  await adapter.listModels('no996');
  const chunks = await drain(adapter, { model: 'auto', reasoningEffort: 'max', messages: [] });
  assert.equal(request.reasoning.effort, 'max');
  for (const chunk of chunks) assert.deepEqual(JSON.parse(JSON.stringify(chunk)), chunk);
  const calls = chunks.filter(chunk => chunk.type === 'block-end').map(chunk => chunk.block);
  assert.deepEqual(calls.sort((a, b) => a.id.localeCompare(b.id)), [
    { type: 'tool-call', id: 'a', name: 'read', arguments: '{}' },
    { type: 'tool-call', id: 'b', name: 'frame', arguments: '{}' },
  ]);
});

test('Auto does not submit a text-only request when a selected image cannot be loaded', async () => {
  let dispatched = false;
  const adapter = createNo996LlmAdapter({ auth,
    resolveAttachments: () => ({ readImageRequest: async () => { throw new Error('missing fixture'); } }),
    fetchImpl: async () => { dispatched = true; throw new Error('should not dispatch'); },
  });
  await assert.rejects(drain(adapter, { model: 'auto', messages: [
    { role: 'user', content: [{ type: 'text', text: '看图' }, { type: 'image', attachment: { attachmentId: 'mock' } }] },
  ] }), /无法读取图片附件/);
  assert.equal(dispatched, false);
});
