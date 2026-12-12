import assert from 'node:assert/strict';
import test from 'node:test';
import { createDshSessionStore } from '../src/native/dsh-session-store.mjs';
import { createDshNativeAgentService } from '../src/native/dsh-native-agent-service.mjs';
import { createSessionGateway } from '../src/native/session/gateway.mjs';
import { projectHistory, requestOutcome } from '../src/native/session/history.mjs';
import { createOfficialChatRpc } from '../src/official/official-chat-rpc.mjs';

const projectId = 'studio01', sessionId = 'native01', requestId = 'abc123';
const rec = (seq, type, data) => ({ event: { seq, time: seq, type, data } });
const user = rec(2, 'user/message', { source: { kind: 'user', rpcId: requestId }, content: '你好' });
const end = rec(4, 'turn/end', { reason: { kind: 'blocked' } });
const records = [end, user, user, rec(3, 'assistant/message', { message: { content: [{ type: 'text', text: '已收到' }] } }), rec(1, 'turn/start', {})];
const verify = async () => ({ path: process.cwd() });

test('native replay sorts and deduplicates, and never settles an unrelated request', () => {
  const rows = projectHistory(records, projectId, sessionId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].turn.id, 'local:abc123');
  assert.equal(rows[0].turn.status, 'error');
  assert.equal(rows[0].items[0].text, '已收到');
  assert.equal(requestOutcome(records, 'another'), null);
  assert.equal(requestOutcome(records, requestId).ok, false);
});

test('draft admission is scoped, exact ownership and workspace archive state gate writes', async () => {
  const bindings = createDshSessionStore();
  let count = 0, status = 'live';
  const controller = { list: async () => ({ items: [{ sessionId, cwd: process.cwd() }] }), state: async () => ({ running: false }), events: async () => ({ records }) };
  const gateway = createSessionGateway({ bindings, controller, verify, archive: { state: () => status }, changed() {}, create() {
    count++; bindings.setSession(projectId, sessionId, { sessionId, cwd: process.cwd() }); return sessionId;
  } });
  const rpc = createOfficialChatRpc(gateway, {});
  await Promise.all([1,2].map(() => rpc('chat:create', { projectId, draft: 'draft-one' })));
  assert.equal(count, 1);
  assert.equal((await rpc('chat:load', { projectId })).sessions[0].id, sessionId);
  await assert.rejects(gateway.history(projectId, 'missing'));
  status = 'archived';
  assert.equal((await gateway.history(projectId, sessionId)).archived, true);
  await assert.rejects(gateway.resolve(projectId, sessionId, true));
  status = 'unknown';
  await assert.rejects(gateway.resolve(projectId, sessionId, true));
  bindings.setSession('studio02', sessionId, { sessionId });
  await assert.rejects(gateway.resolve(projectId, sessionId));
  assert.deepEqual((await gateway.load(projectId)).sessions, [], 'ambiguous ownership must also hide the summary');
  assert.equal(count, 1);
});

test('receipt is not completion; a matched native error terminates once without resending', { timeout: 5000 }, async t => {
  const gate = Promise.withResolvers(), done = Promise.withResolvers();
  const store = createDshSessionStore();
  let sends = 0;
  const controller = {
    create: async () => ({ sessionId }), projections: async () => ({}), list: async () => ({ items: [] }),
    async *follow(_, signal) {
      yield { type: 'snapshot', cursor: 0, records: [] };
      await gate.promise;
      for (const r of [rec(1, 'turn/start', {}), user, rec(3, 'turn/end', end.event.data)]) yield { type: 'event', ...r };
      if (!signal.aborted) await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
    },
    state: async () => ({ running: sends > 0 }), prompt: async r => { assert.equal(r.requestId, requestId); sends++; return { accepted: true }; },
  };
  const service = createDshNativeAgentService({ ctx: { sessionController: controller }, store, verifier: verify, emit(_, e) { if (e.kind === 'done') done.resolve(e); } });
  t.after(() => { gate.resolve(); return service.close(); });
  await service.createSession(projectId, 'draft-one');
  const input = { conversation: sessionId, key: 'page', turnId: 'local:abc123', text: '你好' };
  await assert.rejects(service.send(projectId, { ...input, conversation: 'other' }));
  assert.equal((await service.send(projectId, input)).accepted, true);
  await service.send(projectId, input);
  assert.equal(sends, 1);
  assert.equal(service.turnState(projectId, input).active, true);
  gate.resolve();
  assert.equal((await done.promise).ok, false);
  assert.equal(service.turnState(projectId, input).active, false);
});
