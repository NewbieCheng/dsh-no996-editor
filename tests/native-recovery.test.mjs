import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBindingRecovery } from '../src/native/session/recovery.mjs';
import { createDshSessionStore } from '../src/native/dsh-session-store.mjs';
import { createDiagnosticSnapshot } from '../src/host/diagnostic-snapshot.mjs';

test('legacy preview is read-only, confirmation rechecks owners and keeps archived ids', async t => {
  const cwd = await realpath(await mkdtemp(join(tmpdir(), 'no996-recovery-')));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const file = join(cwd, 'old.json');
  const raw = JSON.stringify({ version: 2, projects: {
    project1: { cwd, sessions: { '': 'original', alias: 'original', b: 'moved', c: 'missing', d: 'duplicate' } },
    project2: { sessions: { a: 'duplicate' } },
  } });
  await writeFile(file, raw);
  const bindings = createDshSessionStore({ file: join(cwd, 'new.json') });
  const summaries = new Map([['original', { cwd }], ['moved', { cwd: tmpdir() }]]);
  const recover = createBindingRecovery({ file, bindings, projects: async () => [{ id: 'project1', path: cwd }],
    gateway: { summaries: async () => summaries }, archive: { state: () => 'archived' }, changed: () => {} });
  const preview = await recover();
  assert.equal(preview.count, 1);
  assert.equal(preview.groups[0].archived, 1);
  assert.deepEqual(bindings.all(), []);
  summaries.delete('original');
  assert.equal((await recover(preview.token)).stale, true);
  summaries.set('original', { cwd });
  const { token } = await recover();
  assert.equal((await recover(token)).restored, 1);
  assert.equal((await recover(token)).stale, true);
  assert.equal((await recover()).count, 0);
  assert.deepEqual(bindings.all(), [{ projectId: 'project1', sessionId: 'original', conversation: 'original', cwd }]);
  assert.equal(await readFile(file, 'utf8'), raw);
});

test('diagnostic reasons are allowlisted and historical entries marked', async () => {
  const report = await createDiagnosticSnapshot({ runId: 'current', list: async () => ({ items: [
    { runId: 'current', pluginVersion: '0.30.1', code: 'JS_ERROR', detail: { message: 'Minified React error #310; private text' } },
    { code: 'JS_ERROR', summary: 'private' },
  ] }) }, { pluginVersion: '0.30.1' });
  assert.equal(report.entries[0].reason, 'React #310');
  assert.deepEqual(report.entries.map(e => e.current), [true, false]);
  assert.doesNotMatch(JSON.stringify(report), /private/);
});
