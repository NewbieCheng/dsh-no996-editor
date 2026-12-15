import assert from 'node:assert/strict';
import test from 'node:test';
import { createDshSessionStore } from '../src/native/dsh-session-store.mjs';
import { addressOf, createSessionGateway } from '../src/native/session/gateway.mjs';
import {
  isWorkConversation,
  workConversationId,
} from '../src/official/work-conversation.mjs';

test('a work conversation id is stable, prefixed and safe', () => {
  assert.equal(workConversationId('work-a'), 'work-work-a');
  assert.equal(workConversationId('work-1-影片 A'), 'work-work-1-A');
  assert.equal(workConversationId(''), 'work');
  assert.equal(workConversationId('x'.repeat(80)).length, 64);
  assert.equal(isWorkConversation('work-work-a'), true);
  assert.equal(isWorkConversation('work'), false, 'a bare prefix target is not a work conversation');
  assert.equal(isWorkConversation('conv-1'), false);
});

test('an existing work child is listed once, in its own project, without copying chat history', async () => {
  const bindings = createDshSessionStore();
  const id = workConversationId('cut1');
  const child = { sessionId: 'child1', parentSessionId: 'parent1' };
  for (let i = 0; i < 2; i++) bindings.setChildSession('projectA', id, child);
  const gateway = createSessionGateway({ bindings, verify: async () => ({ path: '/film' }),
    controller: { list: async () => ({ items: [] }) }, archive: { state: () => 'live' } });
  const listed = await gateway.load('projectA');
  assert.deepEqual(listed.sessions.map(row => row.id), [id]);
  assert.equal(listed.last, id);
  assert.deepEqual(listed.turns, []);
  assert.deepEqual((await gateway.load('projectB')).sessions, []);
  assert.deepEqual(addressOf(await gateway.resolve('projectA', id)), {
    kind: 'subagent', childSessionId: 'child1', parentSessionId: 'parent1', mode: 'continuable',
  });
  await assert.rejects(gateway.resolve('projectB', id), { code: 'OFFICIAL_CHAT_SESSION_NOT_FOUND' });
  await assert.rejects(gateway.mutate('projectA', id, 'archive'), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
});

test('work children coexist with ordinary sessions without choosing a default', async () => {
  const bindings = createDshSessionStore();
  const cwd = '/film';
  bindings.setSession('projectA', 'main', { sessionId: 'main', cwd });
  bindings.setChildSession('projectA', 'work-cut', { sessionId: 'child', parentSessionId: 'parent', cwd });
  const gateway = createSessionGateway({ bindings, verify: async () => ({ path: cwd }),
    controller: { list: async () => ({ items: [{ sessionId: 'main', cwd }] }) }, archive: { state: () => 'live' } });
  const { sessions, last } = await gateway.load('projectA');
  assert.deepEqual(sessions.map(s => s.id).sort(), ['main', 'work-cut']);
  assert.equal(last, null);
  assert.deepEqual(bindings.get('projectA'), { cwd });
});

test('invalid work identities cannot write an empty key or replace an ordinary session', () => {
  const bindings = createDshSessionStore();
  const child = { sessionId: 'child', parentSessionId: 'parent' };
  for (const id of ['', 'main', '../bad', 'work-', 'work-' + 'x'.repeat(60)]) bindings.setChildSession('projectA', id, child);
  assert.deepEqual(bindings.all(), []);
  bindings.setSession('projectA', 'work-main', { sessionId: 'work-main' });
  bindings.setChildSession('projectA', 'work-main', child);
  assert.deepEqual(bindings.getSession('projectA', 'work-main'), { sessionId: 'work-main' });
});

test('a child bound to a different folder is neither listed nor resolved', async () => {
  const bindings = createDshSessionStore();
  bindings.setChildSession('projectA', 'work-cut', { sessionId: 'child', parentSessionId: 'parent', cwd: process.cwd() });
  const gateway = createSessionGateway({ bindings, verify: async () => ({ path: '..' }),
    controller: { list: async () => ({ items: [] }) }, archive: { state: () => 'live' } });
  assert.deepEqual((await gateway.load('projectA')).sessions, []);
  await assert.rejects(gateway.resolve('projectA', 'work-cut'), { code: 'OFFICIAL_CHAT_SCOPE_MISMATCH' });
});
