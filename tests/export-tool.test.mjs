import assert from 'node:assert/strict';
import test from 'node:test';
import { createExportTool } from '../src/tools/export-tool.mjs';

function makeAgentEnv({ autoExport = false, phase = 'produce', confirm, verified = true, noTurn = false } = {}) {
  const posts = [];
  const token = {};
  const tool = createExportTool({
    isProjectAgent: () => true,
    projectOf: () => ({ projectId: 'proj1234', conversation: 'tab-a' }),
    activeTurn: () => noTurn ? undefined : ({ token, projectId: 'proj1234', conversation: 'tab-a' }),
    getWorkMode: () => ({ effective: phase, autoExport }),
    verifyAutomatic: () => verified,
    confirm,
    http: () => ({
      async get() {
        return {
          can: { h264: true, mp3: true },
          folder: 'F:/films/demo/exports',
          exports: [{ id: 'exp-1', kind: 'video', status: 'done', outputs: ['exports/demo.mp4'] }],
        };
      },
      async post(url, opts) {
        posts.push({ url, opts });
        return { export: { id: 'exp-2', kind: opts?.body?.kind, status: 'queued' } };
      },
      async del() { return { ok: true }; },
    }),
  });
  return { tool, posts };
}

test('export tool blocks automatic final renders when autoExport is off', async () => {
  const { tool, posts } = makeAgentEnv({ autoExport: false });
  const res = await tool.execute({ action: 'start', kind: 'video' }, { agent: {} });
  assert.equal(posts.length, 0, 'must not queue Studio video export when autoExport is off');
  assert.match(res.text, /未获得本轮导出确认/);
});

test('inspection stills need no approval; model self-report cannot authorize a final export', async () => {
  const { tool, posts } = makeAgentEnv({ confirm: () => 'rejected' });
  const stills = await tool.execute({ action: 'start', kind: 'stills', at: [1, 2] }, { agent: {} });
  assert.equal(posts.length, 1);
  assert.match(stills.text, /stills 导出/);
  const explicit = await tool.execute({ action: 'start', kind: 'video', explicitUserRequest: true }, { agent: {} });
  assert.equal(posts.length, 1);
  assert.match(explicit.text, /未获得本轮导出确认/);
});

test('one panel approval queues at most one identical export per turn', async () => {
  let asked = 0;
  const { tool, posts } = makeAgentEnv({ confirm: ({ turn, ask }) => {
    assert.equal(turn.conversation, 'tab-a');
    assert.deepEqual(ask, { kind: 'video', fps: 30 });
    asked++;
    return 'allowed-once';
  } });
  const execute = () => tool.execute({ kind: 'video', fps: 30 }, { agent: {} });
  const messages = (await Promise.all([execute(), execute()])).map(result => result.text);
  assert.equal(asked, 1);
  assert.equal(posts.length, 1);
  assert.ok(messages.some(text => text.includes('不重复提交')));
});

test('unverified production, other phases and lost turns do not auto-export', async () => {
  for (const opts of [{ phase: 'design' }, { verified: false }, { noTurn: true }]) {
    const { tool, posts } = makeAgentEnv({ autoExport: true, ...opts });
    await tool.execute({ kind: 'video' }, { agent: {} });
    assert.equal(posts.length, 0);
  }
});

test('export tool runs final video export automatically when autoExport is enabled', async () => {
  const { tool, posts } = makeAgentEnv({ autoExport: true });
  const res = await tool.execute({ action: 'start', kind: 'video', preset: 'tiktok' }, { agent: {} });
  assert.equal(posts.length, 1);
  assert.equal(posts[0].opts.body.kind, 'video');
  assert.match(res.text, /已排队：video 导出/);
});
