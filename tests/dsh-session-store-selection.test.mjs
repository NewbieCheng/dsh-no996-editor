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
