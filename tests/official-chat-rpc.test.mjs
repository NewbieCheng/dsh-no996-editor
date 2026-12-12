import test from 'node:test';
import assert from 'node:assert/strict';
import { createOfficialChatRpc } from '../src/official/official-chat-rpc.mjs';

import { nativeFixture as rpc } from './native-gateway-fixture.mjs';

test('navigation exposes native summaries, never private projections, history or writes', async () => {
  const { dispatch, writes } = rpc({ archived: true });
  const result = await dispatch('chat:navigation', { projectId: 'project1' });
  assert.equal(result.sessions[0].title, 'First');
  assert.equal(result.sessions[0].archived, true);
  assert.doesNotMatch(JSON.stringify(result), /secret/);
  assert.deepEqual(result.turns, []);
  assert.deepEqual(writes, []);
});

test('cover handoff authorizes only the exact active bound conversation without writes', async () => {
  const { dispatch: check, bindings, writes } = rpc();
  const request = { projectId: 'project1', conversation: 's1', requestId: 'request-123' };
  assert.deepEqual(await check('cover:authorize-draft', request), { ok: true, requestId: 'request-123' });
  for (const payload of [
    { ...request, conversation: '' }, { ...request, conversation: '../s1' },
    { ...request, requestId: 'bad' }, { ...request, sessionId: 'client-supplied' },
  ]) await assert.rejects(check('cover:authorize-draft', payload), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
  for (const payload of [{ ...request, projectId: 'project2' }, { ...request, conversation: 's2' }]) {
    await assert.rejects(check('cover:authorize-draft', payload), { code: 'OFFICIAL_CHAT_SESSION_NOT_FOUND' });
  }
  bindings.removeSession('project1', 's1');
  await assert.rejects(check('cover:authorize-draft', request), { code: 'OFFICIAL_CHAT_SESSION_NOT_FOUND' });
  await assert.rejects(rpc({ archived: true }).dispatch('cover:authorize-draft', request), { code: 'OFFICIAL_CHAT_ARCHIVED' });
  await assert.rejects(rpc({ available: false }).dispatch('cover:authorize-draft', request), { code: 'OFFICIAL_CHAT_ARCHIVE_UNKNOWN' });
  assert.deepEqual(writes, []);
});

test('starters come from the Host or not at all', async () => {
  const refused = rpc();
  await assert.rejects(refused.dispatch('chat:starters', { projectId: 'project1' }), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
  const served = rpc({ starters: async () => ['start-brief', 'explore-kinds', 'from-template'] });
  assert.deepEqual(await served.dispatch('chat:starters', { projectId: 'project1' }), { ids: ['start-brief', 'explore-kinds', 'from-template'] });
  const broken = rpc({ starters: async () => ['../etc/passwd'] });
  await assert.rejects(broken.dispatch('chat:starters', { projectId: 'project1' }), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
  await assert.rejects(served.dispatch('chat:starters', { projectId: 'project1', extra: 1 }), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
});

test('archived summaries stay visible without embedding turn history', async () => {
  const { dispatch } = rpc({ archived: true });
  const value = await dispatch('chat:load', { projectId: 'project1' });
  assert.equal(value.sessions[0].archived, true);
  assert.equal(value.last, null);
  assert.deepEqual(value.turns, []);
});

test('an open conversation loads untouched and is marked not archived', async () => {
  const { dispatch } = rpc();
  const value = await dispatch('chat:load', { projectId: 'project1' });
  assert.equal(value.sessions.length, 1);
  assert.equal(value.sessions[0].archived, false);
});

test('writing to an archived conversation is refused with an actionable code', async () => {
  const { dispatch, writes } = rpc({ archived: true });
  await assert.rejects(dispatch('chat:mutate', { projectId: 'project1', conversation: 's1', action: 'rename', value: 'Change' }),
    { code: 'OFFICIAL_CHAT_ARCHIVED' });
  for (const channel of ['chat:save-turn', 'chat:save-sessions']) {
    await assert.rejects(dispatch(channel, { projectId: 'project1' }), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
  }
  assert.deepEqual(writes, []);
});

test('archive and unarchive go through the Host state, not renderer input', async () => {
  const { dispatch, isArchived } = rpc();
  const target = { projectId: 'project1', conversation: 's1' };
  await assert.rejects(dispatch('chat:mutate', { ...target, action: 'archive', archived: false }));
  await dispatch('chat:mutate', { ...target, action: 'archive' });
  assert.equal(isArchived(), true);
  await dispatch('chat:mutate', { ...target, action: 'restore' });
  assert.equal(isArchived(), false);
});

test('untrusted payloads and broken state never expose details', async () => {
  const { dispatch } = rpc();
  await assert.rejects(dispatch('chat:load', {}), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
  await assert.rejects(dispatch('chat:save-turn', { projectId: 'project1', turn: 'x' }), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
  await assert.rejects(dispatch('chat:archive', { projectId: 'project1', sessionId: 'session-b' }), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
  const broken = rpc({ fail: true });
  await assert.rejects(broken.dispatch('chat:load', { projectId: 'project1' }), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
});
// The panel's trace tab reads a turn's log through this channel. It used to be
// refused outright (the tab existed but could never show a line).
test('a turn log comes back for a turn the Host watched, and nothing otherwise', async () => {
  const events = [
    { t: 1, kind: 'tool_call', title: 'openfilm_film', rawInput: { view: 'summary' } },
    { t: 2, kind: 'agent_message_chunk', content: { text: '你好' } },
  ];
  const seen = [];
  const watched = rpc({ turnLog: async (projectId, turnId) => { seen.push([projectId, turnId]); return turnId === 'local:1' ? { file: 'dsh-turn', cut: false, whole: true, events, calls: [], callsWhole: true, callsCut: false, at: { events: 2, calls: 0, callsFile: 0 } } : null; } });
  const log = await watched.dispatch('chat:log', { projectId: 'film123', turnId: 'local:1' });
  assert.equal(log.events.length, 2);
  assert.equal(log.whole, true);
  assert.deepEqual(seen[0], ['film123', 'local:1']);
  assert.equal(await watched.dispatch('chat:log', { projectId: 'film123', turnId: 'local:9' }), null);
});

test('without a turn log the channel stays refused rather than inventing one', async () => {
  const { dispatch } = rpc();
  await assert.rejects(() => dispatch('chat:log', { projectId: 'film123', turnId: 'local:1' }));
});
// A menu is not a reason to fail the whole panel.
//
// agent:thinking feeds the thinking menu only. When the Host could not answer —
// a project whose session was not open yet, a catalog that had just changed — the
// throw used to be masked into OFFICIAL_CHAT_UNAVAILABLE and the person got a red
// 503 toast for a menu they never opened (seen in the panel: "OFFICIAL_CHAT_UNAVAILABLE
// (agent:thinking)"). It degrades to null now, and says why in the log.
test('the thinking menu degrades to null instead of failing the panel', async () => {
  const logged = [];
  const dispatch = createOfficialChatRpc(rpc().gateway, {
    thinkingOption: async () => { throw Object.assign(new Error('nope'), { code: 'OFFICIAL_AGENT_UNVERIFIED' }); },
  }, {
    log: (event, fields) => logged.push([event, fields]),
  });
  assert.equal(await dispatch('agent:thinking', { projectId: 'project1', conversation: 's1' }), null);
  assert.deepEqual(logged, [['agent-thinking-unavailable', { reason: 'OFFICIAL_AGENT_UNVERIFIED' }]]);
});

test('the thinking menu still answers when the Host can build it', async () => {
  const option = { id: 'thinking', name: 'Thinking', category: 'thought_level', type: 'select', options: [] };
  const seen = [];
  const dispatch = createOfficialChatRpc(rpc().gateway, { thinkingOption: async (projectId, conv, model) => { seen.push({ projectId, conv, model }); return option; } });
  assert.equal(await dispatch('agent:thinking', { projectId: 'project1', conversation: 's1', model: 'm1' }), option);
  assert.deepEqual(seen, [{ projectId: 'project1', conv: 's1', model: 'm1' }]);
});

test('agent:attach binds the page key through the Host agent', async () => {
  const seen = [];
  const dispatch = createOfficialChatRpc(rpc().gateway, {
    attach: async (projectId, conversation, opts) => {
      seen.push({ projectId, conversation, key: opts?.key });
      return { ok: true, key: opts.key, usage: { used: 100, size: 1000 } };
    },
  });
  const result = await dispatch('agent:attach', { projectId: 'project1', conversation: 's1', key: 'dsh-abc' });
  assert.equal(result.ok, true);
  assert.equal(result.key, 'dsh-abc');
  assert.deepEqual(seen, [{ projectId: 'project1', conversation: 's1', key: 'dsh-abc' }]);
});

test('our own failure codes survive instead of being flattened', async () => {
  const dispatch = createOfficialChatRpc({
    load: async () => { throw Object.assign(new Error('x'), { code: 'OFFICIAL_CHAT_RECOVERY_REQUIRED' }); },
  });
  await assert.rejects(
    () => dispatch('chat:load', { projectId: 'project1' }),
    error => error.code === 'OFFICIAL_CHAT_RECOVERY_REQUIRED',
  );
});
