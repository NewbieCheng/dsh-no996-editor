import test from 'node:test';
import assert from 'node:assert/strict';
import { createDshSessionStore } from '../src/native/dsh-session-store.mjs';

test('exact binding checks never fall back across projects or conversations', () => {
  const store = createDshSessionStore();
  store.set('project1', { sessionId: 'legacy-session' });
  store.setSession('project1', 'conversation-a', { sessionId: 'session-a' });
  store.setSession('project2', 'conversation-b', { sessionId: 'session-b' });
  assert.equal(store.hasExactSession('project1', ''), true);
  assert.equal(store.hasExactSession('project1', 'conversation-a'), true);
  assert.equal(store.hasExactSession('project1', 'conversation-b'), false);
  assert.equal(store.hasExactSession('project2', 'conversation-a'), false);
  for (const invalid of [undefined, null, 'bad space', '../bad', 'x'.repeat(65)]) {
    assert.equal(store.hasExactSession('project1', invalid), false);
  }
  assert.equal(store.hasExactSession('bad id', 'conversation-a'), false);
  store.removeSession('project1', 'conversation-a');
  assert.equal(store.hasExactSession('project1', 'conversation-a'), false);
  assert.equal(store.hasExactSession('project1', ''), true);
});

test('session store remembers per-conversation model selection', () => {
  const store = createDshSessionStore();
  store.setSession('proj_abc123', 'conv-a', {
    sessionId: 'sess-1',
    cwd: 'C:\\film',
    selection: { provider: 'deepseek-official', model: 'deepseek-chat', reasoningEffort: 'high' },
  });
  store.setSession('proj_abc123', 'conv-b', {
    sessionId: 'sess-2',
    selection: { provider: 'deepseek-official', model: 'muse-spark', reasoningEffort: 'off' },
  });

  assert.deepEqual(store.getSession('proj_abc123', 'conv-a')?.selection, {
    provider: 'deepseek-official',
    model: 'deepseek-chat',
    reasoningEffort: 'high',
  });
  assert.equal(store.getSession('proj_abc123', 'conv-b')?.selection?.model, 'muse-spark');

  store.setSelection('proj_abc123', 'conv-a', {
    provider: 'deepseek-official',
    model: 'deepseek-chat',
    reasoningEffort: 'low',
  });
  assert.equal(store.getSession('proj_abc123', 'conv-a')?.selection?.reasoningEffort, 'low');
  assert.equal(store.getSession('proj_abc123', 'conv-a')?.sessionId, 'sess-1');
});

test('legacy project-level model string still hydrates the default conversation', () => {
  const store = createDshSessionStore();
  store.set('proj_abc123', { sessionId: 'sess-legacy', model: 'deepseek-official/deepseek-chat' });
  const known = store.get('proj_abc123');
  assert.equal(known?.sessionId, 'sess-legacy');
  assert.deepEqual(known?.selection, { provider: 'deepseek-official', model: 'deepseek-chat' });
});

test('a child session is remembered as its own binding, never as an ordinary one', () => {
  const store = createDshSessionStore();
  store.setChildSession('proj123', 'conv-a', { sessionId: 'child-1', parentSessionId: 'parent-1' });
  assert.deepEqual(store.childOf('proj123', 'conv-a'), { parentSessionId: 'parent-1', mode: 'continuable' });
  assert.equal(store.childOf('proj123', 'conv-b'), undefined);
  assert.deepEqual(store.getSession('proj123', 'conv-a'), {
    sessionId: 'child-1', child: true, parentSessionId: 'parent-1', mode: 'continuable',
  });
  // An ordinary session in the same project has no child flag at all.
  store.setSession('proj123', 'conv-b', { sessionId: 'session-b' });
  assert.equal('child' in store.getSession('proj123', 'conv-b'), false);
  // Removing the conversation drops both halves of the binding.
  store.removeSession('proj123', 'conv-a');
  assert.equal(store.childOf('proj123', 'conv-a'), undefined);
  assert.equal(store.getSession('proj123', 'conv-a'), undefined);
  assert.equal(store.getSession('proj123', 'conv-b').sessionId, 'session-b');
});

test('a child binding without a parent, or with a bad id, is refused', () => {
  const store = createDshSessionStore();
  store.setChildSession('proj123', 'conv-a', { sessionId: 'child-1' });
  assert.equal(store.childOf('proj123', 'conv-a'), undefined, 'no parent means no child binding');
  store.setChildSession('proj123', 'conv-a', { parentSessionId: 'parent-1' });
  assert.equal(store.childOf('proj123', 'conv-a'), undefined, 'no session id means nothing bound');
  store.setChildSession('bad id', 'conv-a', { sessionId: 'child-1', parentSessionId: 'parent-1' });
  assert.equal(store.childOf('bad id', 'conv-a'), undefined);
});
