// 「切批量制片」曾经 503：官方聊天门面暂时不可用时，agent:mode-set 直接失败。
// 现在它有一条兜底——写同一份会话模式存储。这条测试钉住三个前提：
// 没 agent 也能写、兜底和正式的读法一致、不认识的 mode 仍然被拒。
import assert from 'node:assert/strict';
import test from 'node:test';
import { createOfficialChatRpc } from '../src/official/official-chat-rpc.mjs';

const store = {
  async load() { return { sessions: [], last: '' }; },
  async saveSessions() { return 1; },
  async saveTurn() { return 1; },
};

function rpcWith(agent, workMode) {
  return createOfficialChatRpc(store, agent, {
    state: async () => ({ archived: false, available: true }),
    workMode,
  });
}

test('without an agent, the fallback store still takes a mode change', async () => {
  const calls = [];
  let state = { mode: 'chat', effective: 'chat' };
  const rpc = rpcWith(null, {
    get: async () => state,
    set: async (projectId, conversation, patch) => { calls.push([projectId, conversation, patch]); return (state = { ...patch, effective: 'chat' }); },
  });
  const result = await rpc('agent:mode-set', { projectId: 'pj123456', conversation: 'c1', mode: 'batch' });
  assert.deepEqual(calls, [['pj123456', 'c1', { mode: 'batch' }]]);
  assert.deepEqual(result, { mode: 'batch', effective: 'chat' });
  assert.deepEqual(await rpc('agent:mode', { projectId: 'pj123456', conversation: 'c1' }), result);
});

test('a live agent is still preferred over the fallback', async () => {
  const seen = [];
  const agent = { setWorkMode: async (p, c, patch) => { seen.push('agent'); return { mode: patch.mode }; }, getWorkMode: async () => ({ mode: 'design' }) };
  const rpc = rpcWith(agent, { set: async () => { seen.push('fallback'); return {}; }, get: async () => ({}) });
  await rpc('agent:mode-set', { projectId: 'pj123456', mode: 'design' });
  assert.deepEqual(seen, ['agent']);
});

test('an unknown mode is refused rather than guessed', async () => {
  const rpc = rpcWith(null, { set: async () => ({ mode: 'chat' }), get: async () => ({}) });
  await assert.rejects(() => rpc('agent:mode-set', { projectId: 'pj123456', mode: 'turbo' }), { code: 'OFFICIAL_AGENT_INPUT' });
  await assert.rejects(() => rpc('agent:mode-set', { projectId: 'pj123456', effective: 'batch' }), { code: 'OFFICIAL_AGENT_INPUT' });
});

test('with neither an agent nor a fallback, the failure names the surface', async () => {
  const rpc = rpcWith(null, null);
  await assert.rejects(() => rpc('agent:mode-set', { projectId: 'pj123456', mode: 'produce' }), /unavailable/i);
});

test('archiving and restoring announce once each, so both surfaces re-read', async () => {
  const announced = [];
  const store2 = {
    async load() { return { sessions: [], last: '' }; },
    async saveSessions() { return 1; },
    async saveTurn() { return 1; },
  };
  let archived = false;
  const rpc = createOfficialChatRpc(store2, null, {
    state: async () => ({ archived, available: true }),
    archive: async () => { archived = true; },
    unarchive: async () => { archived = false; },
    changed: (projectId, reason) => { announced.push([projectId, reason]); },
  });
  await rpc('chat:archive', { projectId: 'pj123456' });
  await rpc('chat:unarchive', { projectId: 'pj123456' });
  assert.deepEqual(announced, [['pj123456', 'archived'], ['pj123456', 'unarchived']]);
});

test('an archived project withholds its history from the chat surface', async () => {
  const rpc = createOfficialChatRpc(store, null, { state: async () => ({ archived: true, available: true }) });
  const loaded = await rpc('chat:load', { projectId: 'pj123456' });
  assert.equal(loaded.archived, true);
  assert.deepEqual(loaded.sessions, []);
});
