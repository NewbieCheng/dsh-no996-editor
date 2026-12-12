import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDshNativeAgentService } from '../src/native/dsh-native-agent-service.mjs';
import { createDshSessionStore } from '../src/native/dsh-session-store.mjs';

// A work's conversation is a DSH child session. Everything it does must go
// through the subagent seam; the Session controller owns only ordinary Sessions.

const project = () => ({ projectId: 'proj_abc123', path: mkdtempSync(join(tmpdir(), 'no996-child-')) });

function createCtx(record) {
  const subagents = {
    async prompt(request) { record.prompts.push(request); return { ok: true }; },
    async interrupt(request) { record.interrupts.push(request); return { ok: true }; },
  };
  return {
    get(key) { return key === 'subagents' ? subagents : undefined; },
    sessionController: {
      async create() { record.violations.push('create'); throw new Error('a child conversation never creates a Session'); },
      async prompt() { record.violations.push('prompt'); throw new Error('a child conversation never prompts the Session controller'); },
      async cancel() { record.violations.push('cancel'); throw new Error('no ordinary session to cancel'); },
      follow(request) {
        record.follows.push(request);
        // One long-lived subscription, like a real agent that stays busy.
        return (async function* () {
          yield { type: 'snapshot', cursor: 0, records: [] };
          await new Promise(resolve => { record.end = resolve; });
          yield { type: 'event', event: { type: 'turn/end', data: { reason: { kind: 'aborted' } } } };
        })();
      },
    },
    agents: { get(id) { return record.agents?.get(id); } },
    events: { on() { return () => {}; } },
  };
}

function makeService(record) {
  const film = project();
  const store = createDshSessionStore();
  const service = createDshNativeAgentService({
    ctx: createCtx(record),
    verifier: async id => (id === film.projectId ? film : null),
    store,
    emit: async () => true,
    defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-chat' }),
  });
  return { film, store, service };
}

const emptyRecord = () => ({ prompts: [], interrupts: [], follows: [], violations: [] });

test('a work conversation reads and continues its child session, never an ordinary Session', async () => {
  const record = emptyRecord();
  const { film, store, service } = makeService(record);
  const bound = service.bindChildSession(film.projectId, 'work-cut', { childId: 'child-1', parentSessionId: 'parent-1' });
  assert.deepEqual(bound, { sessionId: 'child-1', parentSessionId: 'parent-1' });
  assert.deepEqual(store.childOf(film.projectId, 'work-cut'), { parentSessionId: 'parent-1', mode: 'continuable' });

  const running = service.send(film.projectId, { conversation: 'work-cut', turnId: 'turn-1', text: '把 B 的节奏改快一点' });
  for (let i = 0; i < 200 && record.prompts.length === 0; i++) await new Promise(resolve => setImmediate(resolve));

  assert.equal(record.prompts.length, 1, 'the message reached the subagent seam');
  assert.equal(record.prompts[0].childSessionId, 'child-1');
  assert.equal(record.prompts[0].delivery, 'queue');
  assert.deepEqual(record.prompts[0].content, [{ type: 'text', text: '把 B 的节奏改快一点' }]);
  assert.equal(record.follows.length, 1);
  assert.deepEqual(record.follows[0].address, {
    kind: 'subagent', parentSessionId: 'parent-1', childSessionId: 'child-1', mode: 'continuable',
  });
  const childAgent = { id: 'child-1', session: { id: 'child-1', header: { agentPreset: 'openfilm-video-editing' } } };
  record.agents = new Map([['child-1', childAgent]]);
  assert.deepEqual(service.projectOfAgent(childAgent), {
    projectId: film.projectId, path: film.path, conversation: 'work-cut',
  }, 'the child resolves back to the work project');
  assert.deepEqual(record.violations, [], 'no ordinary Session was created, prompted or cancelled');

  await service.cancel(film.projectId, 'work-cut', 'turn-1');
  assert.deepEqual(record.interrupts, [{ childSessionId: 'child-1' }]);
  const outcome = await running;
  assert.deepEqual(outcome, { accepted: true, turnId: 'turn-1' });
  assert.equal(service.turnState(film.projectId, { conversation: 'work-cut' }).active, true, 'interrupt is not a terminal');
  record.end();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(service.turnState(film.projectId, { conversation: 'work-cut' }).active, false);
  await service.close();
});

test('an unknown child without a parent is refused, not silently made ordinary', async () => {
  const record = emptyRecord();
  const { film, store, service } = makeService(record);
  assert.throws(() => service.bindChildSession(film.projectId, 'work-cut', { childId: 'child-1' }), { code: 'OFFICIAL_AGENT_INPUT' });
  assert.equal(store.childOf(film.projectId, 'work-cut'), undefined);

  // A record that somehow lost its parent must not fall back to creating a Session.
  store.setChildSession(film.projectId, 'work-lost', { sessionId: 'child-2', parentSessionId: '' });
  assert.equal(store.getSession(film.projectId, 'work-lost'), undefined, 'a parentless binding is not a child binding');
});
