import test from 'node:test';
import assert from 'node:assert/strict';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEditingRuntimeWorker } from '../src/editing-runtime/worker.mjs';
import { runEditingRuntimeSmoke } from '../src/editing-runtime/smoke.mjs';
import { runEditingRuntimeIntegrationSmoke } from '../src/editing-runtime/integration-smoke.mjs';

test('editing runtime refuses the user home as its private root', () => {
  assert.throws(() => createEditingRuntimeWorker({ root: homedir() }), /must not be the user home/);
  const worker = createEditingRuntimeWorker({ root: join(tmpdir(), 'openfilm-editing-runtime-unit-unused') });
  assert.equal(worker.status().state, 'idle');
  assert.equal(worker.status().ready, false);
  assert.equal(worker.status().hasToken, false);
});

test('official isolated worker starts Studio, serves the plugin client, and is reaped', { timeout: 90000 }, async () => {
  const evidence = await runEditingRuntimeSmoke();
  assert.equal(evidence.hasToken, true);
  assert.equal(evidence.bundleEnabled, true);
  assert.ok(evidence.studioStatus === 403, 'worker Studio must reject an unauthenticated browser');
  assert.equal(evidence.stopped, true);
  assert.equal(evidence.postStopState, 'stopped');
});

test('authenticated bridge calls real worker official-rpc and its project state stays under the worker root', { timeout: 120000 }, async () => {
  const evidence = await runEditingRuntimeIntegrationSmoke();
  assert.match(evidence.version, /^\d+\.\d+\.\d+/);
  assert.equal(evidence.workerProfileBundle, true);
  assert.equal(evidence.workerStudioRegisteredProject, true);
  assert.equal(evidence.workerProfileLink.startsWith('link:'), true);
  assert.equal(evidence.session.ok, true);
  assert.equal(evidence.stopped.wasReady, true);
  assert.equal(evidence.postStopState, 'stopped');
});
