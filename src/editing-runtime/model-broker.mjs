import { createServer } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';

/**
 * Host-owned, loopback-only model gateway for the original Studio's isolated
 * editing worker.
 *
 * The worker speaks the Anthropic Messages streaming wire format. This module
 * accepts that format with a per-worker random token and calls A's existing
 * `ctx.llm.stream()` with a model selected from A's own advertised directory.
 * Provider credentials never leave A. No third-party HTTP dependencies.
 */
const DEFAULT_MAX_BODY = 16 * 1024 * 1024;
const DEFAULT_MAX_OUTPUT_CHARS = 8 * 1024 * 1024;
const DEFAULT_CATALOG_TTL_MS = 30_000;

function reasoningFor(entry, selected) {
  const raw = entry.raw?.reasoning;
  if (!Array.isArray(raw?.efforts)) return undefined;
  // The worker llm core validates efforts as {id, name} objects; providers
  // variously publish bare ids or objects, so normalize once here.
  const seen = new Set();
  const efforts = [];
  for (const v of raw.efforts) {
    const id = typeof v === 'string' ? v : v?.id ?? v?.value ?? v?.effort;
    if (typeof id !== 'string' || !id || seen.has(id)) continue;
    seen.add(id);
    const name = typeof v === 'object' && typeof v?.name === 'string' && v.name ? v.name : id;
    efforts.push({ id, name });
  }
  if (!efforts.length) return undefined;
  const ids = efforts.map(e => e.id);
  const active = selected?.provider === entry.provider && selected.model === entry.id ? selected.reasoningEffort : null;
  const defaultEffort = ids.includes(active) ? active : raw.defaultEffort;
  return { efforts, ...(ids.includes(defaultEffort) ? { defaultEffort } : {}) };
}

function fail(code, message, status = 502) {
  return Object.assign(new Error(message), { code, httpStatus: status });
}

function digest(value) {
  return createHash('sha256').update(String(value || '')).digest();
}

function sameSecret(candidate, expected) {
  if (typeof candidate !== 'string' || !candidate) return false;
  return timingSafeEqual(digest(candidate), digest(expected));
}

function bearerToken(req) {
  const auth = req.headers?.authorization;
  if (typeof auth === 'string' && /^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
  const key = req.headers?.['x-api-key'];
  return typeof key === 'string' ? key.trim() : '';
}

function normalizeSystem(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) throw fail('EDITING_BROKER_BAD_INPUT', 'system must be a string or content-block array', 400);
  return value.map(block => {
    if (typeof block === 'string') return block;
    if (block?.type !== 'text' || typeof block.text !== 'string') {
      throw fail('EDITING_BROKER_BAD_INPUT', 'only text system blocks are supported', 400);
    }
    return block.text;
  }).join('\n\n');
}

function inputText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text).join('\n');
}

/**
 * Reverse the Messages API body produced by the worker's DeepSeek provider into
 * the provider-neutral request consumed by A's `ctx.llm`. Thinking/replay
 * signatures are not needed to continue a conversation; plain text and tool
 * call/result blocks are preserved.
 */
export function anthropicRequestToLlm(body, { provider, model } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail('EDITING_BROKER_BAD_INPUT', 'JSON object required', 400);
  if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 10_000) {
    throw fail('EDITING_BROKER_BAD_INPUT', 'messages must be a non-empty array', 400);
  }
  const messages = [];
  const system = normalizeSystem(body.system);
  if (system) messages.push({ role: 'system', content: [{ type: 'text', text: system }] });
  for (const raw of body.messages) {
    if (!raw || !['user', 'assistant', 'developer'].includes(raw.role)) throw fail('EDITING_BROKER_BAD_INPUT', 'unsupported message role', 400);
    const parts = typeof raw.content === 'string' ? [{ type: 'text', text: raw.content }] : raw.content;
    if (!Array.isArray(parts) || parts.length > 20_000) throw fail('EDITING_BROKER_BAD_INPUT', 'message content must be blocks', 400);
    if (raw.role === 'developer') {
      if (parts.some(part => part?.type !== 'text')) throw fail('EDITING_BROKER_BAD_INPUT', 'invalid developer context', 400);
      messages.push({ role: 'developer', content: [{ type: 'text', text: inputText(parts) }] });
      continue;
    }
    if (raw.role === 'assistant') {
      const content = [];
      for (const part of parts) {
        if (part?.type === 'text' && typeof part.text === 'string') {
          if (part.text) content.push({ type: 'text', text: part.text });
        } else if (part?.type === 'thinking' && typeof part.thinking === 'string') {
          if (part.thinking) content.push({ type: 'reasoning', text: part.thinking });
        } else if (part?.type === 'tool_use') {
          if (typeof part.id !== 'string' || !part.id || typeof part.name !== 'string' || !part.name) throw fail('EDITING_BROKER_BAD_INPUT', 'invalid tool_use block', 400);
          let argumentsText;
          try { argumentsText = JSON.stringify(part.input && typeof part.input === 'object' && !Array.isArray(part.input) ? part.input : {}); }
          catch { throw fail('EDITING_BROKER_BAD_INPUT', 'tool_use input must be a JSON object', 400); }
          content.push({ type: 'tool-call', id: part.id, name: part.name, arguments: argumentsText });
        } else if (part?.type === 'redacted_thinking') {
          continue;
        } else {
          throw fail('EDITING_BROKER_UNSUPPORTED', `unsupported assistant block: ${String(part?.type)}`, 400);
        }
      }
      // A's real provider adapters read `message.source.replayState` while
      // converting history (dsh-llm-pi-ai `toPiAssistant`, dsh-llm-deepseek
      // `validateReplay`). A missing source is a TypeError on the second turn,
      // so every assistant message carries the route that answers it. No
      // replay state is forwarded: the worker's wire format has none.
      if (content.length) messages.push({
        role: 'assistant', content,
        ...(typeof provider === 'string' && typeof model === 'string'
          ? { source: { kind: 'model', provider, model } } : {}),
      });
      continue;
    }
    const userParts = [];
    for (const part of parts) {
      if (part?.type === 'text' && typeof part.text === 'string') {
        if (part.text) userParts.push({ type: 'text', text: part.text });
      } else if (part?.type === 'tool_result') {
        if (typeof part.tool_use_id !== 'string' || !part.tool_use_id) throw fail('EDITING_BROKER_BAD_INPUT', 'tool_result requires tool_use_id', 400);
        if (Array.isArray(part.content) && part.content.some(block => block?.type === 'image')) {
          throw fail('EDITING_BROKER_UNSUPPORTED', 'image tool results are not supported', 400);
        }
        const text = inputText(part.content);
        if (userParts.length) { messages.push({ role: 'user', content: userParts.splice(0) }); }
        messages.push({
          role: 'tool', toolCallId: part.tool_use_id,
          source: { kind: 'tool', callId: part.tool_use_id },
          content: [{ type: 'text', text }],
          ...(part.is_error === true ? { isError: true } : {}),
        });
      } else if (part?.type === 'image') {
        throw fail('EDITING_BROKER_UNSUPPORTED', 'image input is not supported by this local text gateway', 400);
      } else {
        throw fail('EDITING_BROKER_UNSUPPORTED', `unsupported user block: ${String(part?.type)}`, 400);
      }
    }
    if (userParts.length) messages.push({ role: 'user', content: userParts });
  }
  if (!messages.some(message => message.role !== 'system')) throw fail('EDITING_BROKER_BAD_INPUT', 'conversation has no user, assistant or tool message', 400);
  if (body.tools !== undefined && !Array.isArray(body.tools)) throw fail('EDITING_BROKER_BAD_INPUT', 'tools must be an array', 400);
  const tools = (body.tools || []).slice(0, 512).map(tool => {
    if (!tool || typeof tool.name !== 'string' || !tool.name || typeof tool.input_schema !== 'object' || tool.input_schema === null) {
      throw fail('EDITING_BROKER_BAD_INPUT', 'invalid tool declaration', 400);
    }
    return {
      name: tool.name,
      description: typeof tool.description === 'string' ? tool.description : '',
      parameters: tool.input_schema,
      ...(tool.defer_loading === true ? { deferLoading: true } : {}),
    };
  });
  return {
    messages,
    ...(tools.length ? { tools } : {}),
    ...(Number.isSafeInteger(body.max_tokens) && body.max_tokens > 0 ? { maxTokens: body.max_tokens } : {}),
    ...(typeof body.temperature === 'number' && Number.isFinite(body.temperature) ? { temperature: body.temperature } : {}),
    ...(Array.isArray(body.stop_sequences) ? { stop: body.stop_sequences.filter(value => typeof value === 'string').slice(0, 32) } : {}),
  };
}

function readBody(req, limit) {
  return new Promise((resolveBody, rejectBody) => {
    const encoding = req.headers?.['content-encoding'];
    if (encoding && String(encoding).toLowerCase() !== 'identity') {
      rejectBody(fail('EDITING_BROKER_BAD_INPUT', 'compressed request bodies are not accepted', 415));
      return;
    }
    const declared = Number(req.headers?.['content-length']);
    if (Number.isFinite(declared) && declared > limit) {
      rejectBody(fail('EDITING_BROKER_BODY_TOO_LARGE', 'Request body is too large', 413));
      return;
    }
    const chunks = [];
    let size = 0;
    let done = false;
    const finish = (error, value) => {
      if (done) return;
      done = true;
      if (error) rejectBody(error); else resolveBody(value);
    };
    req.on('data', chunk => {
      if (done) return;
      size += chunk.length;
      if (size > limit) { finish(fail('EDITING_BROKER_BODY_TOO_LARGE', 'Request body is too large', 413)); req.resume?.(); return; }
      chunks.push(chunk);
    });
    req.once('error', error => finish(error));
    req.once('aborted', () => finish(fail('EDITING_BROKER_ABORTED', 'Request was aborted', 499)));
    req.once('end', () => {
      if (done) return;
      let parsed;
      try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { finish(fail('EDITING_BROKER_BAD_JSON', 'Invalid JSON body', 400)); return; }
      finish(null, parsed);
    });
  });
}

function providerRows(value) {
  const rows = Array.isArray(value) ? value : Array.isArray(value?.providers) ? value.providers : Array.isArray(value?.models) ? value.models : [];
  return rows;
}

function modelRows(value) {
  return Array.isArray(value) ? value : Array.isArray(value?.models) ? value.models : Array.isArray(value?.data) ? value.data : [];
}

/** Opaque stable wire id for one model in A's own directory. */
export function editingModelKey(provider, id) {
  return Buffer.from(JSON.stringify([provider, id]), 'utf8').toString('base64url');
}

function decodeEditingModelKey(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    return Array.isArray(parsed) && parsed.length === 2 && typeof parsed[0] === 'string' && typeof parsed[1] === 'string' ? { provider: parsed[0], id: parsed[1] } : null;
  } catch { return null; }
}

/**
 * @param {object} options
 * @param {object} options.ctx DSH Host context; only `ctx.llm` and optional `ctx.agentDefaultModel` are read.
 * @param {string} [options.provider]
 * @param {string} [options.model]
 * @param {AbortSignal} [options.signal]
 */
export function createEditingModelBroker(options = {}) {
  const ctx = options.ctx;
  const llm = options.llm || ctx?.llm;
  if (!llm || typeof llm.stream !== 'function' || typeof llm.listProviders !== 'function') {
    throw new TypeError('A ctx.llm with listProviders and stream is required');
  }
  const token = options.token || randomBytes(32).toString('hex');
  if (typeof token !== 'string' || token.length < 24 || /[\r\n]/.test(token)) throw new TypeError('Model broker token must be at least 24 printable characters');
  const maxBody = Number.isSafeInteger(options.maxBodyBytes) && options.maxBodyBytes > 0 ? options.maxBodyBytes : DEFAULT_MAX_BODY;
  const maxOutputChars = Number.isSafeInteger(options.maxOutputChars) && options.maxOutputChars > 0 ? options.maxOutputChars : DEFAULT_MAX_OUTPUT_CHARS;
  const catalogTtlMs = Number.isFinite(options.catalogTtlMs) && options.catalogTtlMs >= 0 ? options.catalogTtlMs : DEFAULT_CATALOG_TTL_MS;
  const log = typeof options.log === 'function' ? options.log : () => {};
  let server = null;
  let starting = null;
  let origin = '';
  let started = false;
  let closed = false;
  let catalogCache = null;
  let catalogAt = 0;
  const active = new Set();
  const sockets = new Set();

  async function loadDirectory() {
    const rawProviders = providerRows(await llm.listProviders());
    const entries = [];
    for (const rawProvider of rawProviders.slice(0, 128)) {
      const provider = typeof rawProvider === 'string' ? rawProvider : rawProvider?.id || rawProvider?.provider;
      if (typeof provider !== 'string' || !provider) continue;
      const rawModels = typeof llm.listModels === 'function'
        ? await llm.listModels(provider)
        : typeof llm.resolveModel === 'function' ? [await llm.resolveModel(provider, '')] : [];
      for (const rawModel of modelRows(rawModels).slice(0, 2048)) {
        const id = typeof rawModel === 'string' ? rawModel : rawModel?.id || rawModel?.model;
        if (typeof id !== 'string' || !id) continue;
        if (!entries.some(entry => entry.provider === provider && entry.id === id)) entries.push({ provider, id, key: editingModelKey(provider, id), raw: rawModel });
      }
    }
    if (!entries.length) throw fail('EDITING_BROKER_NO_MODEL', 'A has no available model for the editing worker', 503);
    return entries;
  }

  async function directory() {
    if (Array.isArray(options.models) && options.catalogTtlMs === undefined) {
      const entries = options.models.map(entry => ({ provider: entry.provider, id: entry.id || entry.model, key: editingModelKey(entry.provider, entry.id || entry.model), raw: entry })).filter(entry => typeof entry.provider === 'string' && typeof entry.id === 'string');
      if (!entries.length) throw fail('EDITING_BROKER_NO_MODEL', 'No broker model is configured', 503);
      return entries;
    }
    if (catalogCache && Date.now() - catalogAt < catalogTtlMs) return catalogCache;
    catalogCache = await loadDirectory();
    catalogAt = Date.now();
    return catalogCache;
  }

  async function chooseModel(requested) {
    const entries = await directory();
    const find = selection => selection && typeof selection.provider === 'string' && typeof selection.model === 'string'
      ? entries.find(entry => entry.provider === selection.provider && entry.id === selection.model) : null;
    const configured = options.provider !== undefined && options.model !== undefined ? { provider: options.provider, model: options.model } : null;
    if (configured && !find(configured)) throw fail('EDITING_BROKER_MODEL_DENIED', 'Configured editing model is not in A model directory', 403);
    if (requested !== undefined) {
      const decoded = decodeEditingModelKey(requested);
      const hit = decoded ? entries.find(entry => entry.provider === decoded.provider && entry.id === decoded.id) : null;
      if (!hit) throw fail('EDITING_BROKER_MODEL_DENIED', 'Requested model is not in A model directory', 403);
      if (configured && (hit.provider !== configured.provider || hit.id !== configured.model)) throw fail('EDITING_BROKER_MODEL_DENIED', 'Requested model is not the configured editing model', 403);
      return hit;
    }
    let hit = configured ? find(configured) : null;
    if (!hit) {
      let current = null;
      try { current = ctx?.agentDefaultModel?.currentSelection?.(); } catch { current = null; }
      hit = find(current);
    }
    if (!hit) hit = entries.find(entry => !Array.isArray(entry.raw?.inputModalities) || entry.raw.inputModalities.includes('text')) || entries[0];
    if (!hit) throw fail('EDITING_BROKER_MODEL_DENIED', 'No permitted editing model is available', 403);
    return hit;
  }

  function sse(res, event, data) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  async function writeSse(res, event, data) {
    if (res.destroyed || res.writableEnded) throw fail('EDITING_BROKER_ABORTED', 'Response closed', 499);
    if (!res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)) {
      await Promise.race([once(res, 'drain'), once(res, 'close').then(() => { throw fail('EDITING_BROKER_ABORTED', 'Response closed', 499); })]);
    }
  }

  async function relayMessages(req, res, body) {
    if (body.stream !== true) throw fail('EDITING_BROKER_UNSUPPORTED', 'Only Messages streaming responses are supported', 400);
    const target = await chooseModel(typeof body.model === 'string' ? body.model : undefined);
    const request = anthropicRequestToLlm(body, { provider: target.provider, model: target.id });
    if (body.reasoning_effort !== undefined) {
      if (!reasoningFor(target)?.efforts.some(e => e.id === body.reasoning_effort)) throw fail('EDITING_BROKER_BAD_INPUT', 'Unsupported reasoning effort', 400);
      request.reasoningEffort = body.reasoning_effort;
    }
    const controller = new AbortController();
    const context = { controller, res };
    active.add(context);
    const onClose = () => { if (!res.writableEnded) controller.abort(); };
    res.once('close', onClose);
    const abortFromParent = () => controller.abort();
    options.signal?.addEventListener?.('abort', abortFromParent, { once: true });
    let startedResponse = false;
    let outputChars = 0;
    try {
      if (options.signal?.aborted) controller.abort();
      const stream = llm.stream({ provider: target.provider, model: target.id, ...request, signal: controller.signal });
      let iterator;
      try {
        iterator = stream[Symbol.asyncIterator]();
      } catch { throw stream; }
      let pull;
      try {
        pull = await iterator.next();
        if (pull.done) throw fail('EDITING_BROKER_EMPTY_RESPONSE', 'A model returned an empty stream', 502);
      } catch (error) {
        if (error?.httpStatus === undefined) throw fail('EDITING_BROKER_MODEL_FAILED', 'A model request failed before streaming started', 502);
        throw error;
      }
      // Delay committing SSE headers until the provider produced its first
      // event, so authentication/model/availability failures stay normal HTTP
      // errors and can never look like a successful empty answer.
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      startedResponse = true;
      const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
      let usageSeen = false;
      await writeSse(res, 'message_start', {
        type: 'message_start',
        message: { id: `msg_edit_${randomBytes(8).toString('hex')}`, type: 'message', role: 'assistant', model: target.id, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } },
      });
      let nextIndex = 0;
      let activeBlock = null;
      let finishReason = null;
      const closeBlock = async () => {
        if (!activeBlock) return;
        await writeSse(res, 'content_block_stop', { type: 'content_block_stop', index: activeBlock.wire });
        activeBlock = null;
      };
      const startBlock = async (kind, wireContent, key) => {
        await closeBlock();
        activeBlock = { kind, wire: nextIndex++, key: key ?? null, ...wireContent };
        await writeSse(res, 'content_block_start', {
          type: 'content_block_start', index: activeBlock.wire,
          content_block: kind === 'text' ? { type: 'text', text: '' }
            : kind === 'thinking' ? { type: 'thinking', thinking: '' }
              : { type: 'tool_use', id: activeBlock.id, name: activeBlock.name, input: {} },
        });
      };
      const addText = async text => {
        if (typeof text !== 'string' || !text) return;
        outputChars += text.length;
        if (outputChars > maxOutputChars) throw fail('EDITING_BROKER_OUTPUT_TOO_LARGE', 'Model output exceeded the editing broker limit', 502);
      };
      let done = false;
      while (!done) {
        const chunk = pull.value;
        if (!chunk || typeof chunk !== 'object') { done = Boolean(pull.done); }
        else {
          switch (chunk.type) {
            case 'text-delta': {
              const text = chunk.text;
              if (typeof text === 'string' && text) {
                await addText(text);
                if (!activeBlock || activeBlock.kind !== 'text' || activeBlock.internalIndex !== chunk.index) {
                  await startBlock('text', {}, `text:${chunk.index ?? 0}`);
                  activeBlock.internalIndex = chunk.index;
                }
                await writeSse(res, 'content_block_delta', { type: 'content_block_delta', index: activeBlock.wire, delta: { type: 'text_delta', text } });
              }
              break;
            }
            case 'reasoning-delta': {
              const text = chunk.text;
              if (typeof text === 'string' && text) {
                await addText(text);
                if (!activeBlock || activeBlock.kind !== 'thinking' || activeBlock.internalIndex !== chunk.index) {
                  await startBlock('thinking', {}, `thinking:${chunk.index ?? 0}`);
                  activeBlock.internalIndex = chunk.index;
                }
                await writeSse(res, 'content_block_delta', { type: 'content_block_delta', index: activeBlock.wire, delta: { type: 'thinking_delta', thinking: text } });
              }
              break;
            }
            case 'tool-call-delta': {
              const delta = typeof chunk.argumentsDelta === 'string' ? chunk.argumentsDelta : '';
              const key = `tool:${chunk.index ?? chunk.id ?? nextIndex}`;
              if (!activeBlock || activeBlock.kind !== 'tool' || activeBlock.key !== key) {
                const id = typeof chunk.id === 'string' && chunk.id ? chunk.id : `toolu_${randomBytes(6).toString('hex')}`;
                const name = typeof chunk.name === 'string' && chunk.name ? chunk.name : '';
                await startBlock('tool', { id, name, key, sent: false }, key);
              }
              if (!activeBlock.name && typeof chunk.name === 'string' && chunk.name) activeBlock.name = chunk.name;
              if (delta) {
                await addText(delta);
                activeBlock.sent = true;
                await writeSse(res, 'content_block_delta', { type: 'content_block_delta', index: activeBlock.wire, delta: { type: 'input_json_delta', partial_json: delta } });
              }
              break;
            }
            case 'block-end': {
              const block = chunk.block;
              if (block?.type === 'text' && (!activeBlock || activeBlock.kind !== 'text' || activeBlock.internalIndex !== chunk.index)) {
                if (typeof block.text === 'string' && block.text) {
                  await addText(block.text);
                  await startBlock('text', {}, `text:${chunk.index ?? 0}`);
                  activeBlock.internalIndex = chunk.index;
                  await writeSse(res, 'content_block_delta', { type: 'content_block_delta', index: activeBlock.wire, delta: { type: 'text_delta', text: block.text } });
                }
              } else if (block?.type === 'reasoning' && (!activeBlock || activeBlock.kind !== 'thinking' || activeBlock.internalIndex !== chunk.index)) {
                if (typeof block.text === 'string' && block.text) {
                  await addText(block.text);
                  await startBlock('thinking', {}, `thinking:${chunk.index ?? 0}`);
                  activeBlock.internalIndex = chunk.index;
                  await writeSse(res, 'content_block_delta', { type: 'content_block_delta', index: activeBlock.wire, delta: { type: 'thinking_delta', thinking: block.text } });
                }
              } else if (block?.type === 'tool-call') {
                const key = `tool:${chunk.index ?? block.id ?? nextIndex}`;
                if (!activeBlock || activeBlock.kind !== 'tool' || activeBlock.key !== key) {
                  await startBlock('tool', { id: String(block.id || `toolu_${randomBytes(6).toString('hex')}`), name: String(block.name || ''), key, sent: false }, key);
                }
                if (!activeBlock.sent && typeof block.arguments === 'string' && block.arguments) {
                  await addText(block.arguments);
                  await writeSse(res, 'content_block_delta', { type: 'content_block_delta', index: activeBlock.wire, delta: { type: 'input_json_delta', partial_json: block.arguments } });
                }
              }
              if (activeBlock && (!block || activeBlock.kind === 'tool' || activeBlock.kind === (block.type === 'reasoning' ? 'thinking' : block.type)) && chunk.index === activeBlock.internalIndex) await closeBlock();
              else if (activeBlock && block?.type === 'tool-call' && activeBlock.key === `tool:${chunk.index ?? block.id ?? nextIndex}`) await closeBlock();
              else if (activeBlock && block?.type === 'text' && activeBlock.kind === 'text') await closeBlock();
              else if (activeBlock && block?.type === 'reasoning' && activeBlock.kind === 'thinking') await closeBlock();
              break;
            }
            case 'usage': {
              const u = chunk.usage || {};
              if (Number.isFinite(u.inputTokens)) usage.inputTokens = Math.max(0, Math.trunc(u.inputTokens));
              if (Number.isFinite(u.outputTokens)) usage.outputTokens = Math.max(0, Math.trunc(u.outputTokens));
              if (Number.isFinite(u.cacheReadTokens)) usage.cacheReadTokens = Math.max(0, Math.trunc(u.cacheReadTokens));
              if (Number.isFinite(u.cacheWriteTokens)) usage.cacheWriteTokens = Math.max(0, Math.trunc(u.cacheWriteTokens));
              usageSeen = true;
              break;
            }
            case 'finish': finishReason = chunk.reason || { kind: 'stop' }; break;
            case 'error': throw fail('EDITING_BROKER_MODEL_FAILED', typeof chunk.message === 'string' ? chunk.message.slice(0, 500) : 'A model stream reported an error', 502);
            default: break;
          }
        }
        if (pull.done) break;
        pull = await iterator.next();
        if (pull.done && chunk && chunk.type !== 'finish' && finishReason === null) finishReason = { kind: 'stop' };
      }
      await closeBlock();
      const kind = finishReason?.kind || 'stop';
      if (kind === 'error' || kind === 'aborted') {
        const message = typeof finishReason?.failure?.message === 'string' && finishReason.failure.message
          ? finishReason.failure.message.slice(0, 500) : kind === 'aborted' ? 'Model request was aborted' : 'A model request failed';
        const code = typeof finishReason?.failure?.code === 'string' ? finishReason.failure.code : kind === 'aborted' ? 'ABORTED' : 'PROVIDER_ERROR';
        await writeSse(res, 'error', { type: 'error', error: { type: 'api_error', code, message } });
        res.end();
        return;
      }
      const stopReason = kind === 'tool-calls' ? 'tool_use' : kind === 'max-tokens' ? 'max_tokens' : 'end_turn';
      await writeSse(res, 'message_delta', {
        type: 'message_delta', delta: { stop_reason: stopReason, stop_sequence: null },
        usage: {
          output_tokens: usage.outputTokens,
          ...(usageSeen ? {
            input_tokens: usage.inputTokens,
            ...(usage.cacheReadTokens ? { cache_read_input_tokens: usage.cacheReadTokens } : {}),
            ...(usage.cacheWriteTokens ? { cache_creation_input_tokens: usage.cacheWriteTokens } : {}),
          } : {}),
        },
      });
      await writeSse(res, 'message_stop', { type: 'message_stop' });
      res.end();
    } catch (error) {
      if (!startedResponse && !res.headersSent) {
        const status = Number.isInteger(error?.httpStatus) ? error.httpStatus : 502;
        const code = typeof error?.code === 'string' && /^EDITING_BROKER_/.test(error.code) ? error.code : 'EDITING_BROKER_MODEL_FAILED';
        const message = status >= 500 ? (error?.code === 'EDITING_BROKER_MODEL_FAILED' ? 'A model request failed' : String(error?.message || 'A model request failed').slice(0, 300)) : String(error?.message || 'Invalid model request').slice(0, 300);
        if (!res.destroyed) res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify({ type: 'error', error: { type: status < 500 ? 'invalid_request_error' : 'api_error', code, message } }));
      } else if (!res.destroyed && !res.writableEnded) {
        try {
          sse(res, 'error', { type: 'error', error: { type: 'api_error', code: 'EDITING_BROKER_MODEL_FAILED', message: 'A model request failed while streaming' } });
        } catch { /* socket already gone */ }
        res.end();
      }
    } finally {
      res.off?.('close', onClose);
      options.signal?.removeEventListener?.('abort', abortFromParent);
      active.delete(context);
    }
  }

  async function handle(req, res) {
    res.setHeader('x-content-type-options', 'nosniff');
    if (!sameSecret(bearerToken(req), token)) {
      res.writeHead(401, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'Invalid model broker token' } }));
      return;
    }
    if (req.method === 'GET' && req.url === '/v1/catalog') {
      try {
        const entries = await directory();
        let selected = null;
        try { selected = ctx?.agentDefaultModel?.currentSelection?.(); } catch { selected = null; }
        const models = entries.map(entry => ({
          id: entry.key,
          key: entry.key,
          provider: entry.provider,
          model: entry.id,
          name: typeof entry.raw?.name === 'string' && entry.raw.name ? `${entry.raw.name}` : entry.id,
          providerName: typeof entry.raw?.providerName === 'string' ? entry.raw.providerName : entry.provider,
          reasoning: reasoningFor(entry, selected),
          ...(Array.isArray(entry.raw?.inputModalities) ? { inputModalities: entry.raw.inputModalities.filter(value => typeof value === 'string') } : {}),
        }));
        const preferred = models.find(model => selected && model.provider === selected.provider && model.model === selected.model) || models[0];
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify({
          models,
          default: preferred ? { provider: preferred.provider, model: preferred.model, key: preferred.key } : null,
          // The federated adapter only forwards normalized chat/stream
          // capabilities. Other desktop-plugin tools never become visible to
          // the worker merely because their provider is listed here.
          capabilities: { models: true, messagesStream: true, desktopPluginTools: false },
        }));
      } catch (error) {
        const status = Number.isInteger(error?.httpStatus) ? error.httpStatus : 503;
        res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify({ error: { code: String(error?.code || 'EDITING_BROKER_CATALOG_FAILED'), message: String(error?.message || 'Catalog unavailable').slice(0, 300) } }));
      }
      return;
    }
    if (req.method !== 'POST' || req.url !== '/anthropic/v1/messages') {
      res.writeHead(404, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'Not found' } }));
      return;
    }
    let body;
    try { body = await readBody(req, maxBody); }
    catch (error) {
      if (!res.headersSent) res.writeHead(error.httpStatus || 400, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(error.httpStatus === 413 ? { connection: 'close' } : {}) }).end(JSON.stringify({ type: 'error', error: { type: error.httpStatus === 413 ? 'request_too_large' : 'invalid_request_error', message: String(error.message || 'Bad request').slice(0, 300) } }));
      return;
    }
    try { await relayMessages(req, res, body); }
    catch (error) {
      if (res.headersSent || res.destroyed) return;
      const status = Number.isInteger(error?.httpStatus) ? error.httpStatus : typeof error?.code === 'string' && error.code.startsWith('EDITING_BROKER_') ? 400 : 502;
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify({
        type: 'error',
        error: { type: status < 500 ? 'invalid_request_error' : 'api_error', ...(error?.code ? { code: String(error.code) } : {}), message: String(error?.message || 'Model request rejected').slice(0, 300) },
      }));
    }
  }

  function start() {
    if (closed) return Promise.reject(fail('EDITING_BROKER_CLOSED', 'Model broker is closed', 503));
    if (started && server) return Promise.resolve({ url: origin, origin, token });
    if (starting) return starting;
    starting = new Promise((resolveStart, rejectStart) => {
      const candidate = createServer((req, res) => { void handle(req, res).catch(() => { if (!res.headersSent) { try { res.writeHead(500); } catch { /* closed */ } } try { res.end(); } catch { /* closed */ } }); });
      candidate.on('connection', socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });
      candidate.once('error', error => { rejectStart(fail('EDITING_BROKER_LISTEN_FAILED', 'Model broker could not listen on loopback', 503)); });
      candidate.listen(0, '127.0.0.1', () => {
        server = candidate;
        origin = `http://127.0.0.1:${server.address().port}`;
        started = true;
        log('editing-model-broker-started', { port: server.address().port });
        resolveStart({ url: origin, origin, token });
      });
    }).finally(() => { starting = null; });
    return starting;
  }

  async function close() {
    if (closed) return { closed: true };
    closed = true;
    for (const context of active) { try { context.controller.abort(); } catch { /* ignore */ } }
    active.clear();
    const current = server;
    server = null; started = false;
    if (current) {
      await new Promise(resolveClose => { current.close(() => resolveClose()); current.closeAllConnections?.(); for (const socket of sockets) socket.destroy?.(); });
    }
    log('editing-model-broker-stopped', {});
    return { closed: true };
  }

  return Object.freeze({
    start, close, handle,
    async catalog() {
      if (!started || closed) throw fail('EDITING_BROKER_NOT_STARTED', 'Model broker is not running', 503);
      const entries = await directory();
      let selected = null;
      try { selected = ctx?.agentDefaultModel?.currentSelection?.(); } catch { selected = null; }
      const preferred = entries.find(entry => selected && entry.provider === selected.provider && entry.id === selected.model) || entries[0];
      return {
        origin,
        models: entries.map(entry => ({ key: entry.key, id: entry.key, provider: entry.provider, model: entry.id, name: entry.raw?.name || entry.id })),
        default: preferred?.key || null,
        reasoningEffort: preferred && reasoningFor(preferred, selected)?.defaultEffort,
      };
    },
    get origin() { return origin; },
    get url() { return origin; },
    credentials() { if (!started || closed) throw fail('EDITING_BROKER_NOT_STARTED', 'Model broker is not running', 503); return { url: origin, token }; },
    status() { return Object.freeze({ state: closed ? 'closed' : started ? 'ready' : 'idle', active: active.size }); },
  });
}
