import test from 'node:test';
import assert from 'node:assert/strict';
import { createOfficialChatRpc } from '../src/official/official-chat-rpc.mjs';

function store() {
  const loaded = { revision: 2, sessions: [{ id: 's1' }], last: 's1', turns: [{ turn: { id: 't1' }, items: [] }] };
  const writes = [];
  return {
    writes,
    load: async () => loaded,
    saveSessions: async (...args) => { writes.push(['sessions', ...args]); return 3; },
    saveTurn: async (...args) => { writes.push(['turn', ...args]); return 3; },
  };
}

function rpc({ archived = false, available = true, fail, turnLog, starters } = {}) {
  const fake = store();
  const dispatch = createOfficialChatRpc(fake, null, {
    ...(turnLog ? { turnLog } : {}),
    ...(starters ? { starters } : {}),
    state: async projectId => {
      if (fail) throw new Error('unavailable');
      return { projectId, archived, available, sessionId: 'session-a' };
    },
    archive: async () => { archived = true; },
    unarchive: async () => { archived = false; },
  });
  return { fake, dispatch, isArchived: () => archived };
}

test('sidebar navigation exposes titles only, suppresses archived history and never writes', async () => {
  const fake = store();
  let archived = false;
  fake.load = async () => ({ last: 's1', sessions: [{ id: 's1', title: 'First', hidden: 'private' }, { id: 's2', title: 'Archived', archived: true }], turns: [{ private: true }] });
  const dispatch = createOfficialChatRpc(fake, null, { state: async () => ({ archived }) });
  const args = {projectId:'project1'};
  assert.deepEqual(await dispatch('chat:navigation', args), { sessions:[{ id:'s1', title:'First', pinned:false, unread:false }], last:'s1', archived:false });
  archived = true;
  assert.deepEqual(await dispatch('chat:navigation', args), { sessions:[],last:null,archived:true });
  assert.deepEqual(fake.writes, []);
});

test('cover handoff authorizes only the exact active bound conversation without writes', async () => {
  const fake = store();
  let available = true, archived = false, bound = true;
  const check = createOfficialChatRpc(fake, null, {
    state: async () => ({ available, archived }),
    hasExactSession: (projectId, conversation) => bound && projectId === 'project1' && conversation === 's1',
  });
  const request = { projectId: 'project1', conversation: 's1', requestId: 'request-123' };
  assert.deepEqual(await check('cover:authorize-draft', request), { ok: true, requestId: 'request-123' });
  for (const payload of [
    { ...request, conversation: '' }, { ...request, conversation: '../s1' },
    { ...request, requestId: 'bad' }, { ...request, sessionId: 'client-supplied' },
  ]) await assert.rejects(check('cover:authorize-draft', payload), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
  await assert.rejects(check('cover:authorize-draft', { ...request, projectId: 'project2' }), { code: 'OFFICIAL_CHAT_COVER_SESSION_UNAVAILABLE' });
  await assert.rejects(check('cover:authorize-draft', { ...request, conversation: 's2' }), { code: 'OFFICIAL_CHAT_COVER_CONTEXT_CHANGED' });
  const loaded = await fake.load();
  loaded.last = 's2';
  await assert.rejects(check('cover:authorize-draft', request), { code: 'OFFICIAL_CHAT_COVER_CONTEXT_CHANGED' });
  loaded.last = 's1'; loaded.sessions[0].archived = true;
  await assert.rejects(check('cover:authorize-draft', request), { code: 'OFFICIAL_CHAT_COVER_SESSION_UNAVAILABLE' });
  delete loaded.sessions[0].archived;
  bound = false;
  await assert.rejects(check('cover:authorize-draft', request), { code: 'OFFICIAL_CHAT_COVER_SESSION_UNAVAILABLE' });
  bound = true; archived = true;
  await assert.rejects(check('cover:authorize-draft', request), { code: 'OFFICIAL_CHAT_COVER_SESSION_UNAVAILABLE' });
  archived = false; available = false;
  await assert.rejects(check('cover:authorize-draft', request), { code: 'OFFICIAL_CHAT_COVER_SESSION_UNAVAILABLE' });
  assert.deepEqual(fake.writes, []);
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

test('an archived conversation hides history but keeps its revision', async () => {
  const { dispatch } = rpc({ archived: true });
  const value = await dispatch('chat:load', { projectId: 'project1' });
  assert.deepEqual(value.sessions, []);
  assert.equal(value.last, null);
  assert.deepEqual(value.turns, []);
  assert.equal(value.archived, true);
  assert.equal(value.revision, 2);
});

test('an open conversation loads untouched and is marked not archived', async () => {
  const { dispatch } = rpc();
  const value = await dispatch('chat:load', { projectId: 'project1' });
  assert.equal(value.sessions.length, 1);
  assert.equal(value.archived, false);
});

test('writing to an archived conversation is refused with an actionable code', async () => {
  const { dispatch, fake } = rpc({ archived: true });
  await assert.rejects(dispatch('chat:save-turn', { projectId: 'project1', turn: { id: 't1' }, items: [], expectedRevision: 2 }),
    { code: 'OFFICIAL_CHAT_ARCHIVED' });
  // The panel's chat syncs its session list on open; accepting that sync without
  // writing keeps the desktop panel from painting a 503, while messages stay out.
  assert.deepEqual(await dispatch('chat:save-sessions', { projectId: 'project1', sessions: [], last: null, expectedRevision: 2 }),
    { ok: true, revision: 2 });
  assert.equal(fake.writes.length, 0);
});

test('archive and unarchive go through the Host state, not renderer input', async () => {
  const { dispatch, isArchived } = rpc();
  assert.deepEqual(await dispatch('chat:archive-state', { projectId: 'project1' }), { archived: false, available: true, sessionId: 'session-a' });
  assert.deepEqual(await dispatch('chat:archive', { projectId: 'project1' }), { archived: true, available: true, sessionId: 'session-a' });
  assert.equal(isArchived(), true);
  assert.deepEqual(await dispatch('chat:unarchive', { projectId: 'project1' }), { archived: false, available: true, sessionId: 'session-a' });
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
  const dispatch = createOfficialChatRpc(store(), {
    thinkingOption: async () => { throw Object.assign(new Error('nope'), { code: 'OFFICIAL_AGENT_UNVERIFIED' }); },
  }, {
    state: async projectId => ({ projectId, archived: false, available: true, sessionId: 'session-a' }),
    log: (event, fields) => logged.push([event, fields]),
  });
  assert.equal(await dispatch('agent:thinking', { projectId: 'project1' }), null);
  assert.deepEqual(logged, [['agent-thinking-unavailable', { reason: 'OFFICIAL_AGENT_UNVERIFIED' }]]);
});

test('the thinking menu still answers when the Host can build it', async () => {
  const option = { id: 'thinking', name: 'Thinking', category: 'thought_level', type: 'select', options: [] };
  const seen = [];
  const dispatch = createOfficialChatRpc(store(), { thinkingOption: async (projectId, conv, model) => { seen.push({ projectId, conv, model }); return option; } }, {
    state: async projectId => ({ projectId, archived: false, available: true, sessionId: 'session-a' }),
  });
  assert.equal(await dispatch('agent:thinking', { projectId: 'project1', conversation: 'c1', model: 'm1' }), option);
  assert.deepEqual(seen, [{ projectId: 'project1', conv: 'c1', model: 'm1' }]);
});

test('agent:attach binds the page key through the Host agent', async () => {
  const seen = [];
  const dispatch = createOfficialChatRpc(store(), {
    attach: async (projectId, conversation, opts) => {
      seen.push({ projectId, conversation, key: opts?.key });
      return { ok: true, key: opts.key, usage: { used: 100, size: 1000 } };
    },
  }, {
    state: async projectId => ({ projectId, archived: false, available: true, sessionId: 'session-a' }),
  });
  const result = await dispatch('agent:attach', { projectId: 'project1', conversation: 'conv-1', key: 'dsh-abc' });
  assert.equal(result.ok, true);
  assert.equal(result.key, 'dsh-abc');
  assert.deepEqual(seen, [{ projectId: 'project1', conversation: 'conv-1', key: 'dsh-abc' }]);
});

test('our own failure codes survive instead of being flattened', async () => {
  const dispatch = createOfficialChatRpc(store(), null, {
    state: async () => { throw Object.assign(new Error('x'), { code: 'OFFICIAL_CHAT_RECOVERY_REQUIRED' }); },
  });
  await assert.rejects(
    () => dispatch('chat:load', { projectId: 'project1' }),
    error => error.code === 'OFFICIAL_CHAT_RECOVERY_REQUIRED',
  );
});
