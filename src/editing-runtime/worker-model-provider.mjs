/**
 * Worker-only ctx.llm adapter for models advertised by A's broker.
 *
 * This is the only model provider exposed in an isolated worker profile. The
 * worker never reads A's provider configuration or credentials. A missing or
 * revoked model key is an error; there is no local/default-model fallback.
 */
export const EDITING_FEDERATED_PROVIDER = 'editing-federated';

function fail(message, code = 'EDITING_FEDERATED_MODEL_FAILED') {
  return Object.assign(new Error(message), { code });
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text).join('\n');
}

/** Convert provider-neutral DSH messages back to the broker's Messages shape. */
export function llmRequestToAnthropic(options) {
  const system = [];
  const messages = [];
  for (const raw of options.messages || []) {
    if (!raw || typeof raw !== 'object') continue;
    if (raw.role === 'system') { const value = textOf(raw.content); if (value) system.push(value); continue; }
    if (raw.role === 'tool') {
      messages.push({ role: 'user', content: [{
        type: 'tool_result', tool_use_id: String(raw.toolCallId || raw.tool_call_id || ''),
        content: [{ type: 'text', text: textOf(raw.content) }],
        ...(raw.isError === true ? { is_error: true } : {}),
      }] });
      continue;
    }
    if (!['user', 'assistant', 'developer'].includes(raw.role)) throw fail('Unsupported conversation role', 'EDITING_FEDERATED_UNSUPPORTED_INPUT');
    const source = typeof raw.content === 'string' ? [{ type: 'text', text: raw.content }] : (raw.content || []);
    const blocks = [];
    for (const part of source) {
      if (part?.type === 'text' && typeof part.text === 'string') {
        if (part.text) blocks.push({ type: 'text', text: part.text });
      } else if (raw.role === 'assistant' && part?.type === 'reasoning' && typeof part.text === 'string') {
        if (part.text) blocks.push({ type: 'thinking', thinking: part.text });
      } else if (raw.role === 'assistant' && part?.type === 'tool-call') {
        let input = {};
        try { input = typeof part.arguments === 'string' && part.arguments ? JSON.parse(part.arguments) : (part.arguments || {}); }
        catch { throw fail('Invalid tool call arguments', 'EDITING_FEDERATED_UNSUPPORTED_INPUT'); }
        blocks.push({ type: 'tool_use', id: String(part.id || ''), name: String(part.name || ''), input });
      } else if (part?.type === 'image' || part?.type === 'file') {
        throw fail('Image and file input is not available through the text model gateway', 'EDITING_FEDERATED_UNSUPPORTED_INPUT');
      } else {
        throw fail(`Unsupported ${raw.role} content block: ${String(part?.type)}`, 'EDITING_FEDERATED_UNSUPPORTED_INPUT');
      }
    }
    if (blocks.length) messages.push({ role: raw.role, content: blocks });
  }
  const tools = [];
  for (const tool of options.tools || []) {
    const schema = tool?.parameters || tool?.inputSchema || tool?.input_schema;
    if (!tool?.name || !schema) continue;
    tools.push({ name: tool.name, description: tool.description || '', input_schema: schema });
  }
  return {
    model: options.model,
    stream: true,
    max_tokens: Number.isSafeInteger(options.maxTokens) && options.maxTokens > 0 ? options.maxTokens : 4096,
    ...(system.length ? { system: system.join('\n\n') } : {}),
    messages,
    ...(tools.length ? { tools } : {}),
    ...(typeof options.temperature === 'number' ? { temperature: options.temperature } : {}),
    ...(options.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}),
  };
}

function parseFrame(frame) {
  let event = '';
  const data = [];
  for (const line of frame.split(/\r?\n/)) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
  }
  if (!data.length) return null;
  let parsed;
  try { parsed = JSON.parse(data.join('\n')); } catch { return null; }
  return { event: event || parsed?.type || '', data: parsed };
}

export function createEditingFederatedAdapter({ origin, token, fetchImpl = globalThis.fetch } = {}) {
  let parsed;
  try { parsed = new URL(origin); } catch { parsed = null; }
  if (!parsed || parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1' || !parsed.port || parsed.username || parsed.password) {
    throw new TypeError('Federated editing model provider requires a loopback broker origin');
  }
  if (typeof token !== 'string' || token.length < 24 || /[\r\n]/.test(token)) throw new TypeError('Federated editing model provider requires a strong worker token');
  const base = parsed.origin;
  const headers = { authorization: `Bearer ${token}`, accept: 'application/json' };

  async function catalog() {
    const response = await fetchImpl(`${base}/v1/catalog`, { headers, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw fail(`A model directory unavailable (HTTP ${response.status})`, 'EDITING_FEDERATED_CATALOG_UNAVAILABLE');
    const body = await response.json();
    if (!Array.isArray(body?.models)) throw fail('A returned an invalid model directory', 'EDITING_FEDERATED_CATALOG_INVALID');
    return body;
  }

  async function resolve(provider, model) {
    if (provider !== EDITING_FEDERATED_PROVIDER) throw fail('Unknown editing model provider', 'EDITING_FEDERATED_PROVIDER_UNKNOWN');
    const body = await catalog();
    const row = body.models.find(item => item && item.key === model && typeof item.provider === 'string' && typeof item.model === 'string');
    if (!row) throw fail('The selected model is not available in A model directory', 'EDITING_FEDERATED_MODEL_DENIED');
    return { provider, id: model, name: row.name || row.model, inputModalities: ['text'], reasoning: row.reasoning };
  }

  return {
    providerInfo(provider) {
      if (provider !== EDITING_FEDERATED_PROVIDER) throw fail('Unknown editing model provider', 'EDITING_FEDERATED_PROVIDER_UNKNOWN');
      return { id: provider, name: '桌面模型（受控共享）' };
    },
    providerRetryPolicy() { return undefined; },
    imageRequestPricing() { return undefined; },
    imageRequestTarget() { return undefined; },
    async listModels(provider) {
      if (provider !== EDITING_FEDERATED_PROVIDER) throw fail('Unknown editing model provider', 'EDITING_FEDERATED_PROVIDER_UNKNOWN');
      const body = await catalog();
      return body.models.map(row => ({
        // `key` already separates providers; the visible name is only the
        // model's own leaf name, never "provider · model".
        provider, id: row.key, name: row.name || row.model,
        inputModalities: ['text'], reasoning: row.reasoning,
      }));
    },
    async resolveModel(provider, model) { return resolve(provider, model); },
    async prepareCall(provider, model, signal) {
      const resolved = await resolve(provider, model);
      return { model: resolved, stream: request => this.stream({ ...request, provider, model, signal: signal || request.signal }) };
    },
    async * stream(options) {
      const resolved = await resolve(options.provider, options.model);
      const payload = llmRequestToAnthropic({ ...options, model: resolved.id });
      const response = await fetchImpl(`${base}/anthropic/v1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': token, accept: 'text/event-stream' },
        body: JSON.stringify(payload),
        signal: options.signal,
      });
      if (!response.ok) {
        let message = `A model request failed (HTTP ${response.status})`;
        let code = 'EDITING_FEDERATED_MODEL_FAILED';
        try { const body = await response.json(); message = body?.error?.message || message; code = body?.error?.code || code; } catch { /* bounded status */ }
        throw fail(message, code);
      }
      if (!response.body) throw fail('A model broker returned no response stream', 'EDITING_FEDERATED_EMPTY');
      let buffer = '';
      let usage = null;
      let finish = null;
      let hasTools = false;
      const blocks = new Map();
      const emit = (type, value) => ({ type, ...value });
      for await (const chunk of response.body) {
        buffer += Buffer.from(chunk).toString('utf8');
        let boundary;
        while ((boundary = buffer.search(/\r?\n\r?\n/)) >= 0) {
          const frame = buffer.slice(0, boundary).trim();
          buffer = buffer.slice(boundary + (buffer[boundary] === '\r' ? 4 : 2));
          if (!frame) continue;
          const parsedFrame = parseFrame(frame);
          if (!parsedFrame) continue;
          const { event, data } = parsedFrame;
          if (event === 'message_start') {
            const input = Number(data?.message?.usage?.input_tokens || 0);
            const cache = Number(data?.message?.usage?.cache_read_input_tokens || 0);
            usage = { ...(usage || {}), inputTokens: Math.max(0, input - cache), ...(cache > 0 ? { cacheReadTokens: cache } : {}), outputTokens: 0 };
          } else if (event === 'content_block_start') {
            const index = Number(data.index);
            const wire = data.content_block || {};
            if (wire.type === 'tool_use') {
              hasTools = true;
              const block = { kind: 'tool-call', id: String(wire.id || ''), name: String(wire.name || ''), args: '' };
              blocks.set(index, block);
              yield emit('block-start', { index, blockType: 'tool-call' });
            } else if (wire.type === 'thinking') {
              blocks.set(index, { kind: 'reasoning', text: '' });
              yield emit('block-start', { index, blockType: 'reasoning' });
            } else {
              blocks.set(index, { kind: 'text', text: '' });
              yield emit('block-start', { index, blockType: 'text' });
            }
          } else if (event === 'content_block_delta') {
            const index = Number(data.index);
            const delta = data.delta || {};
            const block = blocks.get(index);
            if (!block) continue;
            if (delta.type === 'text_delta' && typeof delta.text === 'string' && block.kind === 'text') {
              block.text += delta.text;
              if (delta.text) yield emit('text-delta', { index, text: delta.text });
            } else if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string' && block.kind === 'reasoning') {
              block.text += delta.thinking;
              if (delta.thinking) yield emit('reasoning-delta', { index, text: delta.thinking });
            } else if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string' && block.kind === 'tool-call') {
              block.args += delta.partial_json;
              if (delta.partial_json) yield emit('tool-call-delta', { index, id: block.id, name: block.name, argumentsDelta: delta.partial_json });
            }
          } else if (event === 'content_block_stop') {
            const index = Number(data.index);
            const block = blocks.get(index);
            if (!block) continue;
            blocks.delete(index);
            if (block.kind === 'text') yield emit('block-end', { index, block: { type: 'text', text: block.text } });
            else if (block.kind === 'reasoning') yield emit('block-end', { index, block: { type: 'reasoning', text: block.text } });
            else yield emit('block-end', { index, block: { type: 'tool-call', id: block.id, name: block.name, arguments: block.args || '{}' } });
          } else if (event === 'message_delta') {
            const reason = data.delta?.stop_reason;
            finish = hasTools || reason === 'tool_use' ? { kind: 'tool-calls' }
              : reason === 'max_tokens' ? { kind: 'max-tokens' } : { kind: 'stop' };
            if (data.usage && Number.isFinite(Number(data.usage.output_tokens))) usage = { ...(usage || {}), outputTokens: Math.max(0, Number(data.usage.output_tokens)) };
          } else if (event === 'error') {
            throw fail(String(data?.error?.message || 'A model request failed').slice(0, 500), String(data?.error?.code || 'EDITING_FEDERATED_MODEL_FAILED'));
          }
        }
      }
      if (usage) yield emit('usage', { usage });
      yield emit('finish', { reason: finish || { kind: hasTools ? 'tool-calls' : 'stop' } });
    },
  };
}

export function registerEditingFederatedModelProvider(ctx, { origin, token, fetchImpl } = {}) {
  if (!ctx?.llm || typeof ctx.llm.registerAdapter !== 'function') return { dispose() {} };
  const adapter = createEditingFederatedAdapter({ origin, token, fetchImpl });
  const handle = ctx.llm.registerAdapter([EDITING_FEDERATED_PROVIDER], adapter);
  return { dispose() { try { handle?.(); } catch { /* already disposed */ } } };
}
