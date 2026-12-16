#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEditingRuntimeWorker } from './worker.mjs';

/**
 * Real official DSH Web smoke. It authenticates with the one-time worker token,
 * confirms that the worker serves this plugin's client bundle, confirms the
 * worker's own Studio listener exists, then stops the process tree. It never
 * sends a prompt, so no model or user credentials are used.
 */
export async function runEditingRuntimeSmoke() {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-editing-worker-smoke-'));
  const worker = createEditingRuntimeWorker({ root, startTimeoutMs: 60000 });
  const evidence = {};
  try {
    const ready = await worker.start();
    evidence.pid = ready.pid;
    evidence.webOrigin = ready.webOrigin;
    evidence.studioOrigin = ready.studioOrigin;
    evidence.ports = ready.ports;
    evidence.hasToken = Boolean(ready.token);
    assert.equal(ready.ok, true);
    assert.ok(ready.pid > 0);
    assert.ok(ready.token && ready.token.length >= 16);
    assert.ok(ready.studioOrigin.startsWith('http://127.0.0.1:'));
    assert.equal(ready.probes.web.reachable, true);
    assert.ok(ready.probes.web.status < 500);
    assert.equal(ready.probes.studio.reachable, true);

    const auth = await fetch(ready.webUrl, { redirect: 'manual' });
    evidence.authStatus = auth.status;
    assert.ok([200, 302, 303].includes(auth.status));
    const cookie = auth.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie, 'official worker must issue its own browser session cookie');
    const page = await fetch(`${ready.webOrigin}/`, { headers: { cookie } });
    const html = await page.text();
    evidence.pageStatus = page.status;
    evidence.pageBytes = Buffer.byteLength(html);
    assert.equal(page.status, 200);
    assert.ok(html.includes('@newbiecheng/dsh-no996-editor/client.js'), 'worker must load the current plugin client');
    const manifest = JSON.parse(await readFile(join(ready.dshHome, 'profiles', 'web', 'package.json'), 'utf8'));
    evidence.bundleEnabled = manifest?.dsh?.profile?.bundles?.includes('@newbiecheng/dsh-no996-editor') === true;
    evidence.pluginLink = manifest.dependencies['@newbiecheng/dsh-no996-editor'];
    assert.equal(evidence.bundleEnabled, true);
    assert.ok(evidence.pluginLink.startsWith('link:'), 'worker profile should link the current plugin source, not copy the desktop profile');
    // The Studio listener uses an allocated worker-only port and its own
    // browser-origin auth, so an unauthenticated probe is a 403, not a public UI.
    const studio = await fetch(`${ready.studioOrigin}/api/health`, { redirect: 'manual' });
    evidence.studioStatus = studio.status;
    assert.equal(studio.status, 403);
    const status = worker.status();
    assert.equal(status.state, 'ready');
    assert.equal(status.pid, ready.pid);
    assert.equal(status.ports.studio, ready.ports.studio);
  } finally {
    const stopped = await worker.stop('smoke-complete');
    evidence.stopped = stopped.stopped;
    evidence.wasReady = stopped.wasReady;
    evidence.postStopState = worker.status().state;
    // Ensure the official process and its Studio children are actually gone
    // before removing the worker's disposable DSH_HOME.
    await rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 });
  }
  assert.equal(evidence.postStopState, 'stopped');
  assert.equal(evidence.wasReady, true);
  return evidence;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const started = Date.now();
  const evidence = await runEditingRuntimeSmoke();
  process.stdout.write(`EDITING_RUNTIME_SMOKE_OK ${JSON.stringify({ ...evidence, elapsedMs: Date.now() - started })}\n`);
}
