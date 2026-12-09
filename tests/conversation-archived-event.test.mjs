// 两侧一致的最后一环：Host 广播 kind='conversation_archived'，页面侧的 facade 必须把它
// 变成壳已经在监听的那一个事件（conversation-deleted），否则归档要等 10 秒轮询才一致。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const facade = readFileSync(new URL('../src/official/official-facade.mjs', import.meta.url), 'utf8');
const rpc = readFileSync(new URL('../src/official/official-chat-rpc.mjs', import.meta.url), 'utf8');

test('the facade turns an archive broadcast into the list-refresh event', () => {
  assert.match(facade, /value\.kind === 'conversation_archived'/);
  assert.match(facade, /no996-openfilm:conversation-deleted', \{ detail: \{ projectId: id, reason:/);
});

test('the chat rpc announces after archiving and restoring', () => {
  const calls = rpc.match(/await announce\(payload\.projectId, '(un)?archived'\)/g) ?? [];
  assert.equal(calls.length, 2, 'archive and unarchive each announce once');
});
