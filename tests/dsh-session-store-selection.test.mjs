import test from 'node:test';
import assert from 'node:assert/strict';
import { createDshSessionStore } from '../src/native/dsh-session-store.mjs';

test('exact binding checks never fall back across projects or conversations', () => {
  const store = createDshSessionStore();
  store.setSession('project1', 'session-a', { sessionId: 'session-a' });
  store.setSession('project2', 'session-b', { sessionId: 'session-b' });
  assert.equal(store.hasExactSession('project1', ''), false);
  assert.equal(store.hasExactSession('project1', 'session-a'), true);
  assert.equal(store.hasExactSession('project1', 'session-b'), false);
  assert.equal(store.hasExactSession('project2', 'session-a'), false);
  for (const invalid of [undefined, null, 'bad space', '../bad', 'x'.repeat(65)]) {
    assert.equal(store.hasExactSession('project1', invalid), false);
  }
  assert.equal(store.hasExactSession('bad id', 'session-a'), false);
  store.removeSession('project1', 'session-a');
  assert.equal(store.hasExactSession('project1', 'session-a'), false);
  assert.equal(store.hasExactSession('project1', ''), false);
});

test('ownership never persists a second model catalog or a foreign session alias', () => {
  const store = createDshSessionStore();
  assert.throws(() => store.setSession('proj_abc123', 'alias', { sessionId: 'sess-1' }), /Invalid native ownership/);
  assert.equal(store.all().length, 0);
  store.setSession('proj_abc123', 'sess-1', { sessionId: 'sess-1', selection: { model: 'ignored' } });
  assert.deepEqual(store.getSession('proj_abc123', 'sess-1'), {sessionId:'sess-1'});
});

test('removing a binding clears its mode and cannot change another session', () => {
  const store = createDshSessionStore();
  for (const id of ['one', 'two']) {
    store.setSession('project1', id, {sessionId:id});
    store.setWorkMode('project1', id, {mode:'produce'});
  }
  store.removeSession('project1','one');
  assert.equal(store.getWorkMode('project1','one'), undefined);
  assert.deepEqual(store.getWorkMode('project1','two'), {mode:'produce'});
});

test('a child session is remembered as its own binding, never as an ordinary one', () => {
  const store = createDshSessionStore();
  store.setChildSession('proj123', 'work-a', { sessionId: 'child-1', parentSessionId: 'parent-1' });
  assert.deepEqual(store.childOf('proj123', 'work-a'), { parentSessionId: 'parent-1', mode: 'continuable' });
  assert.equal(store.childOf('proj123', 'session-b'), undefined);
  assert.deepEqual(store.getSession('proj123', 'work-a'), {
    sessionId: 'child-1', child: true, parentSessionId: 'parent-1', mode: 'continuable',
  });
  // An ordinary session in the same project has no child flag at all.
  store.setSession('proj123', 'session-b', { sessionId: 'session-b' });
  assert.equal('child' in store.getSession('proj123', 'session-b'), false);
  // Removing the conversation drops both halves of the binding.
  store.removeSession('proj123', 'work-a');
  assert.equal(store.childOf('proj123', 'work-a'), undefined);
  assert.equal(store.getSession('proj123', 'work-a'), undefined);
  assert.equal(store.getSession('proj123', 'session-b').sessionId, 'session-b');
});

test('a child binding without a parent, or with a bad id, is refused', () => {
  const store = createDshSessionStore();
  store.setChildSession('proj123', 'work-a', { sessionId: 'child-1' });
  assert.equal(store.childOf('proj123', 'work-a'), undefined, 'no parent means no child binding');
  store.setChildSession('proj123', 'work-a', { parentSessionId: 'parent-1' });
  assert.equal(store.childOf('proj123', 'work-a'), undefined, 'no session id means nothing bound');
  store.setChildSession('bad id', 'work-a', { sessionId: 'child-1', parentSessionId: 'parent-1' });
  assert.equal(store.childOf('bad id', 'work-a'), undefined);
});
