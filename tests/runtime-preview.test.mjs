import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOfficialEventHub } from '../src/official/official-event-hub.mjs';
import { createRuntimePreview, createRuntimePreviewTool } from '../src/studio/runtime-preview.mjs';

const A = 'runtimeA', B = 'regularB';
async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'no996-live-demo-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const hub = createOfficialEventHub();
  t.after(() => hub.close());
  const allowed = new Set([A, B]);
  const archived = new Set();
  const opts = { root, verifyProject: async id => { if (!allowed.has(id)) throw new Error('missing project'); },
    canWrite: async id => { if (archived.has(id)) throw new Error('archived'); },
    onCommit: (id, revision) => hub.publish(id, { type: 'runtime_revision', revision }, { replay: false }) };
  const preview = createRuntimePreview(opts);
  await preview.initialize(A);
  return { opts, preview, hub, archived, allowed };
}

test('runtime edits notify the project only after commit and survive a fresh Host instance', async t => {
  const { opts, preview, hub } = await setup(t);
  const seen = [];
  hub.subscribe(A, frame => { seen.push(JSON.parse(frame).revision); return true; });
  const other = [];
  hub.subscribe(B, frame => { other.push(frame); return true; });
  assert.equal(await preview.read(B), null);
  const agent = { projectId: A, path: '/temp/a', conversation: '' };
  const tool = createRuntimePreviewTool({ preview, projectOf: value => value });
  const read = JSON.parse((await tool.execute({ action: 'read' }, { agent })).text);
  assert.equal(read.title, '文字实验室');
  await tool.execute({ action: 'set_title', revision: read.revision, title: '需求又改了' }, { agent });
  await preview.edit(A, { action: 'set_playback_rate', revision: 1, speed: 1.25 });
  const after = await preview.edit(A, { action: 'set_caption', revision: 2, caption: { start: 1, end: 2, text: '字幕测试' } });
  assert.deepEqual(seen, [1, 2, 3]);
  assert.deepEqual(other, []);
  assert.equal(after.duration, 9.6);
  assert.equal(after.title, '需求又改了');
  assert.deepEqual(await createRuntimePreview(opts).read(A), after);
  assert.equal((await preview.edit(A, { action: 'undo', revision: 3 })).caption, null);
});

test('rejects stale writes, out-of-bounds edits, ordinary projects and archived writes', async t => {
  const { preview, archived, allowed } = await setup(t);
  const titleEdit = { action: 'set_title', revision: 0, title: '第一条' };
  const results = await Promise.allSettled([preview.edit(A, titleEdit), preview.edit(A, { ...titleEdit, title: '第二条' })]);
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[1].reason.code, 'RUNTIME_CONFLICT');
  await assert.rejects(async () => preview.edit(A, { ...titleEdit, revision: 1, title: '老板又改需求了' }), { code: 'RUNTIME_EDIT_INVALID' });
  await assert.rejects(preview.edit(A, { action: 'set_caption', revision: 1, caption: { start: 9, end: 13, text: '超出' } }), { code: 'RUNTIME_CAPTION_RANGE' });
  await assert.rejects(preview.edit(B, titleEdit), { code: 'RUNTIME_NOT_DEMO' });
  archived.add(A);
  await assert.rejects(preview.edit(A, { ...titleEdit, revision: 1 }), /archived/);
  assert.equal((await preview.read(A)).revision, 1);
  allowed.delete(A);
  await assert.rejects(preview.read(A), /missing project/);
});

test('agent mutation checks the same conversation binding again before accepting writes', async t => {
  const { preview } = await setup(t);
  const tool = createRuntimePreviewTool({ preview, projectOf: agent => agent.current });
  const agent = { current: { projectId: A, path: '/temp/a', conversation: 'test' } };
  const operation = tool.execute({ action: 'set_title', revision: 0, title: '不应保存' }, { agent });
  agent.current = { ...agent.current, conversation: 'other' };
  await assert.rejects(operation, { code: 'RUNTIME_PROJECT' });
  assert.equal((await preview.read(A)).revision, 0);
});
