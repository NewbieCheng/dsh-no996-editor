// Mode changes use the same ownership gate with or without a live agent.
import assert from 'node:assert/strict';
import test from 'node:test';
import { nativeFixture } from './native-gateway-fixture.mjs';

function rpcWith(agent, workMode) {
  return nativeFixture({ agent, workMode }).dispatch;
}

test('without an agent, the fallback store still takes a mode change', async () => {
  const calls = [];
  let state = { mode: 'chat', effective: 'chat' };
  const rpc = rpcWith(null, {
    get: async () => state,
    set: async (projectId, conversation, patch) => { calls.push([projectId, conversation, patch]); return (state = { ...patch, effective: 'chat' }); },
  });
  const result = await rpc('agent:mode-set', { projectId: 'project1', conversation: 's1', mode: 'chat' });
  assert.deepEqual(calls, [['project1', 's1', { choice: 'chat', mode: 'chat' }]]);
  assert.deepEqual(result, { choice: 'chat', mode: 'chat', effective: 'chat' });
  assert.deepEqual(await rpc('agent:mode', { projectId: 'project1', conversation: 's1' }), result);
});

test('a live agent is still preferred over the fallback', async () => {
  const seen = [];
  const agent = { setWorkMode: async (p, c, patch) => { seen.push('agent'); return { mode: patch.mode }; }, getWorkMode: async () => ({ mode: 'design' }) };
  const rpc = rpcWith(agent, { set: async () => { seen.push('fallback'); return {}; }, get: async () => ({}) });
  await rpc('agent:mode-set', { projectId: 'project1', conversation: 's1', mode: 'design' });
  assert.deepEqual(seen, ['agent']);
});

test('an unknown mode is refused rather than guessed', async () => {
  const rpc = rpcWith(null, { set: async () => ({ mode: 'chat' }), get: async () => ({}) });
  await assert.rejects(() => rpc('agent:mode-set', { projectId: 'project1', conversation: 's1', mode: 'turbo' }), { code: 'OFFICIAL_AGENT_INPUT' });
  await assert.rejects(() => rpc('agent:mode-set', { projectId: 'project1', conversation: 's1', effective: 'batch' }), { code: 'OFFICIAL_AGENT_INPUT' });
});

test('with neither an agent nor a fallback, the failure names the surface', async () => {
  const rpc = rpcWith(null, null);
  await assert.rejects(() => rpc('agent:mode-set', { projectId: 'project1', conversation: 's1', mode: 'produce' }), /unavailable/i);
});

test('an archived binding blocks fallback writes before the mode adapter runs', async () => {
  let calls = 0;
  const { dispatch } = nativeFixture({ archived: true, workMode: { set: () => calls++ } });
  await assert.rejects(dispatch('agent:mode-set', { projectId: 'project1', conversation: 's1', mode: 'design' }),
    { code: 'OFFICIAL_CHAT_ARCHIVED' });
  assert.equal(calls, 0);
});

test('no missing identity falls back to another conversation', async () => {
  const dispatch = rpcWith(null, { set: () => assert.fail('implicit mode change') });
  await assert.rejects(dispatch('agent:mode-set', { projectId: 'project1', mode: 'design' }), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
});
