import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

async function readPatchFor(sourceSuffix) {
  const series = JSON.parse(await readFile(new URL('../patches/series.json', import.meta.url), 'utf8'));
  const entry = series.patches.find((p) => p.source.endsWith(sourceSuffix));
  assert.ok(entry, `missing patch entry for ${sourceSuffix} in patches/series.json`);
  return readFile(new URL(`../patches/${entry.file}`, import.meta.url), 'utf8');
}

test('live model selection fails closed without scope and only updates the requested conversation', async () => {
  const patch = await readPatchFor('apps/desktop/chat/src/lib/local-agent-run.ts');
  const body = patch.match(/^\+export async function applyLiveSessionOption\([\s\S]*?^[+ ]\}/m)?.[0];
  assert.ok(body, 'the shipped source patch includes the scoped selector');
  const js = body.replace(/^\+/gm, '').replace(/export async function applyLiveSessionOption\([\s\S]*?\)[:\s\S]*?\{\n/, 'async function applyLiveSessionOption(agent, configId, value, scope) {\n');
  const calls = [];
  const allowed = [{ id: 'model', options: [{ value: 'new' }] }];
  const sessions = new Map([['p:a:deepseek', { key: 'target-a', info: { configOptions: allowed } }], ['p:b:deepseek', { key: 'target-b', info: { configOptions: allowed } }]]);
  const apply = vm.runInNewContext(`${js}\napplyLiveSessionOption`, {
    sessions, attaching: new Map(),
    desktopBridge: () => ({ localAgents: { setOption: async (...args) => { calls.push(args); return { ok: true, result: { configOptions: allowed } }; } } }),
  });
  assert.equal(await apply('deepseek', 'model', 'new'), null);
  assert.equal(await apply('deepseek', 'model', 'new', { projectId: 'p', conversation: 'missing' }), null);
  assert.equal(await apply('deepseek', 'model', 'old', { projectId: 'p', conversation: 'b' }), null);
  assert.equal(await apply('deepseek', 'model', 'new', { projectId: 'p', conversation: 'b' }), allowed);
  assert.deepEqual(calls, [['target-b', 'model', 'new']]);
  const app = await readPatchFor('apps/desktop/chat/src/App.tsx');
  // 0.5.5 起，作用域的下游调用（applyLiveSessionOption / setPref）已在上游代码里，
  // 我们只需要保证：App 把会话作用域交给 ModelPopover，且上面那段真实函数验证了它按会话生效。
  assert.match(app, /sessionScope={{ projectId: projectKey, conversation: sessionId }}/);
});

test('switching a model inside one conversation applies to its live session at once', async () => {
  // 用户反馈：选完模型要"先发一句话"才生效。原因是 setPref 只存偏好、没把作用域交给活动会话。
  const series = JSON.parse(await readFile(new URL('../patches/series.json', import.meta.url), 'utf8'));
  const entry = series.patches.find((patch) => patch.source.endsWith('state/local-agent-store.ts'));
  assert.ok(entry, 'the store patch is recorded');
  const store = await readFile(new URL('../patches/' + entry.file, import.meta.url), 'utf8');
  assert.match(store, /setPref\(agent, configId, value, scope\)/, 'setPref takes the conversation scope');
  assert.match(store, /applyLiveSessionOption\(agent, configId, value, scope\)/, 'and applies it to that session');
});
