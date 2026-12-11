import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createAgentExtensionSettings } from '../src/host/agent-extension-settings.mjs';

async function fixture(t, allowed = async id => id === 'verified.image') {
  const root = await mkdtemp(join(tmpdir(), 'no996-extensions-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'extensions.json');
  return { file, settings: createAgentExtensionSettings(file, { allowed }) };
}

test('third-party access defaults closed and only confirmed items persist', async t => {
  const { file, settings } = await fixture(t);
  assert.deepEqual(await settings.get(), { version: 1, revision: 0, enabled: false, selectedIds: [] });
  const saved = await settings.set({ expectedRevision: 0, enabled: true, selectedIds: ['verified.image'] });
  assert.equal(saved.revision, 1);
  assert.deepEqual(await createAgentExtensionSettings(file).get(), saved);
  assert.ok(Object.isFrozen(saved.selectedIds));
  const closed = await settings.set({ expectedRevision: 1, enabled: false, selectedIds: ['verified.image'] });
  assert.deepEqual(closed.selectedIds, [], 'closing clears selection for a future re-confirmation');
});

test('stale writers conflict and the queue survives invalid submissions', async t => {
  const { settings } = await fixture(t);
  const first = settings.set({ expectedRevision: 0, enabled: true, selectedIds: ['verified.image'] });
  const second = settings.set({ expectedRevision: 0, enabled: true, selectedIds: ['verified.image'] });
  await first;
  await assert.rejects(second, { code: 'EXTENSIONS_CONFLICT' });
  await assert.rejects(settings.set({ expectedRevision: 1, enabled: true, selectedIds: ['unknown'] }), { code: 'EXTENSIONS_UNAVAILABLE' });
  await assert.rejects(settings.set({ expectedRevision: 1, enabled: true, selectedIds: [] }), { code: 'EXTENSIONS_INPUT' });
  assert.equal((await settings.set({ expectedRevision: 1, enabled: false, selectedIds: [] })).revision, 2);
});

test('malformed storage and duplicate or injected fields are refused without rewriting', async t => {
  const { file, settings } = await fixture(t);
  await writeFile(file, '{broken', 'utf8');
  await assert.rejects(settings.get(), { code: 'EXTENSIONS_STORE_INVALID' });
  assert.equal(await readFile(file, 'utf8'), '{broken');
  const other = await fixture(t);
  await assert.rejects(other.settings.set({ expectedRevision: 0, enabled: true, selectedIds: ['verified.image', 'verified.image'] }), { code: 'EXTENSIONS_INPUT' });
  await assert.rejects(other.settings.set({ expectedRevision: 0, enabled: true, selectedIds: ['verified.image'], path: 'ignored' }), { code: 'EXTENSIONS_INPUT' });
  assert.equal((await other.settings.get()).revision, 0);
});
