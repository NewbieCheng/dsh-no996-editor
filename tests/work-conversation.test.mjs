import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createChatProjectState,
  ensureWorkConversation,
  isWorkConversation,
  workConversationId,
} from '../src/official/work-conversation.mjs';

function fakeChatStore(initial = {}) {
  const rows = new Map();
  if (initial.projectId) rows.set(initial.projectId, { sessions: initial.sessions ?? [], last: initial.last ?? null, revision: initial.revision ?? 1 });
  const saved = [];
  return {
    saved,
    async load(projectId) {
      return rows.get(projectId) ?? { version: 1, revision: 0, sessions: [], last: null, turns: [] };
    },
    async saveSessions(projectId, { sessions, last, expectedRevision }) {
      const current = rows.get(projectId) ?? { revision: 0 };
      if (current.revision !== expectedRevision) throw Object.assign(new Error('conflict'), { code: 'OFFICIAL_CHAT_CONFLICT' });
      const revision = current.revision + 1;
      rows.set(projectId, { sessions, last, revision });
      saved.push({ projectId, sessions, last });
      return revision;
    },
  };
}

test('a work conversation id is stable, prefixed and safe', () => {
  assert.equal(workConversationId('work-a'), 'work-work-a');
  assert.equal(workConversationId('work-1-影片 A'), 'work-work-1-A');
  assert.equal(workConversationId(''), 'work');
  assert.equal(workConversationId('x'.repeat(80)).length, 64);
  assert.equal(isWorkConversation('work-work-a'), true);
  assert.equal(isWorkConversation('work'), false, 'a bare prefix target is not a work conversation');
  assert.equal(isWorkConversation('conv-1'), false);
});

test('the work conversation appears in its own project and is selected, once', async () => {
  const store = fakeChatStore();
  const first = await ensureWorkConversation(store, { projectId: 'proj_abc123', conversation: 'work-work-a', title: '影片 A' });
  assert.deepEqual(first, { conversation: 'work-work-a', revision: 1, created: true, selected: true });
  assert.deepEqual(store.saved[0], { projectId: 'proj_abc123', sessions: [{ id: 'work-work-a', title: '影片 A' }], last: 'work-work-a' });

  const again = await ensureWorkConversation(store, { projectId: 'proj_abc123', conversation: 'work-work-a', title: '影片 A' });
  assert.equal(again.created, false);
  assert.equal(store.saved.length, 1, 'a second bind writes nothing');

  const renamed = await ensureWorkConversation(store, { projectId: 'proj_abc123', conversation: 'work-work-a', title: '影片 A（新版）' });
  assert.equal(renamed.created, false);
  assert.equal(store.saved[1].sessions[0].title, '影片 A（新版）');
  assert.equal(store.saved[1].last, 'work-work-a');
});

test('an existing project keeps its other conversations', async () => {
  const store = fakeChatStore({
    projectId: 'proj_abc123',
    sessions: [{ id: 'main', title: '主对话' }],
    last: 'main',
  });
  await ensureWorkConversation(store, { projectId: 'proj_abc123', conversation: 'work-work-b', title: '影片 B' });
  assert.deepEqual(store.saved[0].sessions.map(row => row.id), ['main', 'work-work-b']);
  assert.equal(store.saved[0].last, 'work-work-b', 'opening a work selects its chat');
});

test('bad ids are refused before anything is written', async () => {
  const store = fakeChatStore();
  await assert.rejects(ensureWorkConversation(store, { projectId: 'bad id', conversation: 'work-work-a' }), { code: 'WORK_CONVERSATION_INPUT' });
  await assert.rejects(ensureWorkConversation(store, { projectId: 'proj_abc123', conversation: 'conv-1' }), { code: 'WORK_CONVERSATION_INPUT' });
  assert.equal(store.saved.length, 0);
});

test('a known part project answers the chat surface, everything else defers to the Host', async () => {
  const asked = [];
  const archiveState = async projectId => { asked.push(projectId); return { sessionId: 's1', archived: true, available: true }; };
  const state = createChatProjectState({ isPartProject: id => id === 'part_1', archiveState, available: true });
  assert.deepEqual(await state('part_1'), { sessionId: null, archived: false, available: true });
  assert.deepEqual(asked, [], 'a part project never reaches the library check');
  assert.deepEqual(await state('proj_abc123'), { sessionId: 's1', archived: true, available: true });
  assert.deepEqual(asked, ['proj_abc123']);
});
