import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { officialFacadeSource } from '../src/official/official-facade.mjs';
import { projectHistory } from '../src/native/session/history.mjs';
import { CHAT_DIAG_EVENTS, createFilmTrace } from '../src/host/film-trace.mjs';
import { resolveOpenFilmCheckout } from '../scripts/resolve-openfilm-checkout.mjs';

const ROOT = new URL('../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function readCheckoutFile(relPath) {
  const { realpath } = resolveOpenFilmCheckout({ root: ROOT });
  return readFileSync(join(realpath, relPath), 'utf8');
}

function makeFakeEventSource() {
  const created = [];
  class FakeEventSource {
    constructor(url) {
      this.url = url;
      this.readyState = 1;
      this.listeners = new Map();
      this.closed = false;
      created.push(this);
      queueMicrotask(() => {
        for (const fn of this.listeners.get('ready') || []) fn();
      });
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    close() { this.closed = true; this.readyState = 2; }
  }
  return { FakeEventSource, created };
}

test('01: concurrent bridge.start() for the same session coalesces into one agent:attach RPC', async () => {
  const { FakeEventSource, created } = makeFakeEventSource();
  const prevES = globalThis.EventSource;
  const prevFetch = globalThis.fetch;
  globalThis.EventSource = FakeEventSource;

  let attachCalls = 0;
  let resolveAttach;
  const attachGate = new Promise((r) => { resolveAttach = r; });

  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    if (body.channel === 'agent:attach') {
      attachCalls += 1;
      await attachGate;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          key: body.payload.key,
          sessionId: body.payload.conversation,
          usage: { used: 1200, size: 128000 },
          workMode: { mode: 'auto', effective: 'chat', autoExport: false, revision: 'v2:1:abc' },
        }),
      };
    }
    if (body.channel === 'agent:models') return { ok: true, status: 200, json: async () => ({ id: 'model', options: [] }) };
    if (body.channel === 'agent:thinking') return { ok: true, status: 200, json: async () => ({ id: 'thinking', options: [] }) };
    if (body.channel === 'agent:permission') return { ok: true, status: 200, json: async () => ({ preset: 'standard' }) };
    if (body.channel === 'agent:session') return { ok: true, status: 200, json: async () => ({ model: 'deepseek-chat' }) };
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };

  const facadeFactory = new Function(`return ${officialFacadeSource}`)();
  try {
    const facade = facadeFactory({
      invoke: async (channel, payload) => {
        if (channel === 'agent:attach') {
          attachCalls += 1;
          await attachGate;
          return {
            ok: true,
            key: payload.key,
            sessionId: payload.conversation,
            usage: { used: 1200, size: 128000 },
            workMode: { mode: 'auto', effective: 'chat', autoExport: false, revision: 'v2:1:abc' },
          };
        }
        if (channel === 'agent:models') return { id: 'model', options: [] };
        if (channel === 'agent:thinking') return { id: 'thinking', options: [] };
        if (channel === 'agent:permission') return { preset: 'standard' };
        if (channel === 'agent:session') return { model: 'deepseek-chat' };
        return { ok: true };
      },
    });
    const p1 = facade.localAgents.start('deepseek', '/tmp/proj', 'sess-100', { projectId: 'proj1234', sessionId: 'sess-100' });
    const p2 = facade.localAgents.start('deepseek', '/tmp/proj', 'sess-100', { projectId: 'proj1234', sessionId: 'sess-100' });
    resolveAttach();
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.equal(r1.key, r2.key, 'both callers receive the same attached key');
    assert.equal(attachCalls, 1, 'agent:attach RPC is sent exactly once');
    assert.equal(created.length, 1, 'only one EventSource is opened for the project');
    assert.ok((globalThis.__no996FacadeHealth?.duplicateAttachBlocked ?? 0) >= 1, 'duplicate attach is counted in health metrics');
  } finally {
    globalThis.EventSource = prevES;
    globalThis.fetch = prevFetch;
  }
});

test('05 & 10: consecutive identical prompts are preserved as distinct turns with stable identity', () => {
  const records = [
    { event: { seq: 1, time: 1000, type: 'turn/start', data: {} } },
    { event: { seq: 2, time: 1001, type: 'user/message', data: { source: { kind: 'user', rpcId: 'req-1' }, content: [{ type: 'text', text: '你好' }] } } },
    { event: { seq: 3, time: 1002, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '你好！' }] } } } },
    { event: { seq: 4, time: 1003, type: 'turn/end', data: { reason: { kind: 'completed' } } } },
    { event: { seq: 5, time: 2000, type: 'turn/start', data: {} } },
    { event: { seq: 6, time: 2001, type: 'user/message', data: { source: { kind: 'user', rpcId: 'req-2' }, content: [{ type: 'text', text: '你好' }] } } },
    { event: { seq: 7, time: 2002, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '再次你好！' }] } } } },
    { event: { seq: 8, time: 2003, type: 'turn/end', data: { reason: { kind: 'completed' } } } },
  ];
  const turns = projectHistory(records, 'proj1234', 'sess-1');
  assert.equal(turns.length, 2, 'two identical prompts produce two distinct turns');
  assert.equal(turns[0].turn.id, 'local:req-1');
  assert.equal(turns[0].turn.requestId, 'req-1');
  assert.equal(turns[0].turn.nativeSeq, 2);
  assert.equal(turns[1].turn.id, 'local:req-2');
  assert.equal(turns[1].turn.requestId, 'req-2');
  assert.equal(turns[1].turn.nativeSeq, 6);
});

test('PR1-PR4 source contracts: unified ensureAttached, decoupled history effect, identity merge & health UI', () => {
  const localRun = readCheckoutFile('apps/desktop/chat/src/lib/local-agent-run.ts');
  assert.ok(localRun.includes('export async function ensureAttached('), 'ensureAttached is exported');
  assert.ok(localRun.includes("source: 'send'"), 'runLocalAgentTurn routes through ensureAttached');
  assert.ok(localRun.includes('consumeSeq(seq: unknown)'), 'SSE sequence deduplication exists on LocalAgentTurn');
  assert.ok(localRun.includes('seenMessageIds'), 'committed messageId deduplication exists on LocalAgentTurn');
  assert.ok(localRun.includes('export function getChatHealthSnapshot()'), 'health snapshot is exported');

  const chatStore = readCheckoutFile('apps/desktop/chat/src/lib/chat-store.ts');
  assert.ok(chatStore.includes('export function isSameTurnIdentity('), 'canonical identity matcher exists');
  assert.ok(chatStore.includes('CHAT_HISTORY_MERGE'), 'history merge diagnostic is emitted');
  assert.ok(chatStore.includes('CHAT_DUPLICATE_DROP'), 'duplicate drop diagnostic is emitted');

  const appTsx = readCheckoutFile('apps/desktop/chat/src/App.tsx');
  assert.ok(appTsx.includes('sessionSwitchGen'), 'App.tsx tracks monotonic session switch generation');
  assert.ok(appTsx.includes('loadedSessions'), 'App.tsx separates first load from silent background refresh');
  assert.equal(appTsx.includes('[projectKey, sessionId, isDraft, summary?.updatedAt, summary?.running, summary?.archived, reload]'), false,
    'history effect no longer resets pageFor on summary.updatedAt or summary.running');
  assert.ok(appTsx.includes('editingHost.__no996PendingSession = undefined;'), 'manual switch clears stuck pending session request');
  assert.ok(appTsx.includes('CHAT_UI_STALL'), 'longtask UI stall diagnostic is wired');

  const drawer = readCheckoutFile('packages/openfilm/studio/ui/src/components/DiagnosticLogsDrawer.tsx');
  assert.ok(drawer.includes('data-no996-session-health'), 'session health panel is integrated into DiagnosticLogsDrawer');
  assert.ok(drawer.includes('会话健康状态'), 'session health heading is rendered');
  assert.ok(drawer.includes('重复连接拦截'), 'duplicate attach counter is displayed');
  assert.ok(drawer.includes('重复消息拦截'), 'duplicate message counter is displayed');
});

test('13: film-trace accepts all 17 CHAT_* events and redacts sensitive fields', () => {
  const logged = [];
  const trace = createFilmTrace({ diagLog: { info: (e) => logged.push(e), warn: (e) => logged.push(e), error: (e) => logged.push(e) } });
  assert.equal(CHAT_DIAG_EVENTS.length, 17);
  for (const ev of CHAT_DIAG_EVENTS) {
    const rec = trace.emit(ev, {
      sessionHash: 'a71c90',
      requestHash: 'f93201',
      source: 'C:\\Users\\secret\\file.txt',
      reason: 'Bearer sk-123456',
      durationMs: 42.6,
      beforeCount: 2,
      incomingCount: 2,
      duplicateCount: 1,
      afterCount: 2,
      // Prompt text is NOT in ALLOWED_FIELDS and must be dropped.
      prompt: 'secret user message',
      reply: 'secret assistant reply',
    });
    assert.ok(rec, `${ev} should be accepted`);
    assert.equal(rec.detail.prompt, undefined, 'user prompt must never be recorded');
    assert.equal(rec.detail.reply, undefined, 'assistant reply must never be recorded');
    assert.equal(rec.detail.source, '[redacted]', 'absolute Windows paths must be redacted');
    assert.equal(rec.detail.reason, '[redacted]', 'tokens/credentials must be redacted');
  }
  assert.equal(logged.length, 17);
});
