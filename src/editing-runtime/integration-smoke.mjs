#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEditingRuntimeWorker } from './worker.mjs';
import { createEditingWorkerStudioBridge } from './route-bridge.mjs';

/**
 * Real integration proof for the original Studio bridge shape, with NO model
 * call: launch a real official worker, let route-bridge authenticate through
 * its one-time token and Studio bootstrap, call real official-rpc channels,
 * create a blank Studio project, and verify all resulting state is under the
 * disposable worker root. The test removes its own worker root on exit.
 */
export async function runEditingRuntimeIntegrationSmoke() {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-editing-integration-'));
  const worker = createEditingRuntimeWorker({ root, startTimeoutMs: 60000 });
  const evidence = { root };
  const bridge = createEditingWorkerStudioBridge({
    acquireWorker: async () => {
      const ready = await worker.start();
      evidence.pid = ready.pid;
      evidence.webOrigin = ready.webOrigin;
      evidence.studioOrigin = ready.studioOrigin;
      return { url: ready.webUrl };
    },
  });
  try {
    const version = await bridge.rpc('client:version', {});
    evidence.version = version.version;
    assert.match(version.version, /^\d+\.\d+\.\d+/);
    const prefs = await bridge.rpc('prefs:get', {});
    evidence.prefsOk = Boolean(prefs?.prefs && typeof prefs.prefs === 'object');
    assert.equal(evidence.prefsOk, true);
    const created = await bridge.rpc('project:create-blank', { ratio: '16:9', seconds: 30, language: '中文' });
    evidence.projectId = created.projectId;
    evidence.projectPath = created.path;
    const workerHome = resolve(root, 'home');
    assert.ok(resolve(created.path).toLowerCase().startsWith(workerHome.toLowerCase() + '\\'), 'blank project must stay inside the worker home, not user Videos');
    const session = await bridge.rpc('agent:session', { projectId: created.projectId, conversation: '' });
    evidence.session = session;
    assert.equal(session.ok, true);
    const skills = await bridge.rpc('skills:list', { projectId: created.projectId });
    evidence.skillsResponseType = Array.isArray(skills) ? 'array' : typeof skills;
    assert.ok(skills !== null && typeof skills === 'object');
    const manifest = JSON.parse(await readFile(join(root, 'dsh-home', 'profiles', 'web', 'package.json'), 'utf8'));
    evidence.workerProfileBundle = manifest?.dsh?.profile?.bundles?.includes('@newbiecheng/dsh-no996-editor') === true;
    evidence.workerProfileLink = manifest?.dependencies?.['@newbiecheng/dsh-no996-editor'];
    const studio = JSON.parse(await readFile(join(root, 'openfilm-home', 'studio.json'), 'utf8'));
    evidence.workerStudioRegisteredProject = JSON.stringify(studio).includes(created.projectId);
    assert.equal(evidence.workerProfileBundle, true);
    assert.equal(evidence.workerStudioRegisteredProject, true);
    assert.equal(bridge.connected, true);
  } finally {
    evidence.stopped = await worker.stop('integration-smoke-complete');
    evidence.postStopState = worker.status().state;
    await rm(root, { recursive: true, force: true, maxRetries: 30, retryDelay: 200 });
  }
  assert.equal(evidence.stopped.wasReady, true);
  assert.equal(evidence.postStopState, 'stopped');
  return evidence;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const started = Date.now();
  const result = await runEditingRuntimeIntegrationSmoke();
  process.stdout.write(`EDITING_RUNTIME_INTEGRATION_OK ${JSON.stringify({ ...result, root: '[disposable-removed]', elapsedMs: Date.now() - started })}\n`);
}
