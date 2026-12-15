import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createStudioRuntime, installedAfterStart, loadPinnedStudio, OPENFILM_KERNEL_VERSION, OPENFILM_VERSION } from '../src/studio/studio-runtime.mjs';

const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

test('pinned Studio classifies failed checks and only a source tree permits same-base build drift', async () => {
  const fail = () => { throw new Error('secret path'); };
  const defaults = {
    resolveManifest: () => 'package.json', readVersion: () => '0.5.5-no996.5',
    expected: '0.5.5-no996.5', checkout: false, configure() {},
    renderer: () => ({ chromium: { launch: fail } }), loadEntry: async () => ({ startStudio: fail }),
  };
  const drift = { readVersion: () => '0.5.5-no996.2' };
  assert.equal(await loadPinnedStudio({ ...defaults, ...drift, checkout: true }), fail);
  for (const [code, overrides] of [
    ['STUDIO_KERNEL_MISSING', { resolveManifest() { throw Object.assign(new Error('secret'), { code: 'MODULE_NOT_FOUND' }); } }],
    ['STUDIO_KERNEL_INVALID', { readVersion: fail }],
    ['STUDIO_KERNEL_INVALID', { readVersion: () => 'secret' }],
    ['STUDIO_KERNEL_MISMATCH', drift],
    ['STUDIO_KERNEL_MISMATCH', { checkout: true, readVersion: () => '0.5.2' }],
    ['STUDIO_RENDERER_UNAVAILABLE', { renderer: fail }],
    ['STUDIO_RENDERER_UNAVAILABLE', { renderer: () => ({}) }],
    ['STUDIO_ENTRY_UNAVAILABLE', { loadEntry: fail }],
    ['STUDIO_ENTRY_UNAVAILABLE', { loadEntry: () => ({}) }],
    ['STUDIO_DEPENDENCY', { configure: fail }],
  ]) {
    const runtime = createStudioRuntime({ replacedSinceStart: () => false, loadStudio: () => loadPinnedStudio({ ...defaults, ...overrides }) });
    await assert.rejects(runtime.ensureStarted(), error => error.code === code && !error.message.includes('secret'), code);
  }
});

test('startup reports safe dependency and shell failures without revealing raw errors', async () => {
  const dependency = createStudioRuntime({ loadStudio: async () => { throw new Error('secret dependency path'); } });
  await assert.rejects(dependency.ensureStarted(), error => error.code === 'STUDIO_DEPENDENCY' && !error.message.includes('secret'));
  const shell = createStudioRuntime({ loadStudio: async () => async () => ({}), resolveEditorDir: async () => { throw Object.assign(new Error('secret shell path'), { code: 'OFFICIAL_SHELL_UNAVAILABLE' }); } });
  await assert.rejects(shell.ensureStarted(), error => error.code === 'OFFICIAL_SHELL_UNAVAILABLE' && !error.message.includes('secret'));
  const upstream = createStudioRuntime({ loadStudio: async () => async () => { throw new Error('secret keyed URL'); } });
  await assert.rejects(upstream.ensureStarted(), error => error.code === 'STUDIO_START' && !error.message.includes('secret'));
});

test('a shell-run OpenFilm CLI cannot open the person a browser', async () => {
  const previous = process.env.OPENFILM_NO_BROWSER;
  const previousStats = process.env.OPENFILM_NO_STATS;
  delete process.env.OPENFILM_NO_STATS;
  process.env.OPENFILM_NO_BROWSER = '0';
  const runtime = createStudioRuntime({
    loadStudio: async () => {
      assert.equal(process.env.OPENFILM_NO_BROWSER, '1', 'guard even before upstream import');
      assert.equal(process.env.OPENFILM_NO_STATS, '1', 'disable community telemetry before upstream import');
      return async options => {
        assert.equal(options.advertise, false, 'do not advertise upstream Studio');
        assert.equal(typeof options.openBrowser, 'function');
        assert.equal(options.openBrowser('http://127.0.0.1:4747/'), undefined, 'the upstream browser callback does nothing');
        return { port: 12345, filmOrigin: 'http://127.0.0.1:12345/', pagesOrigin: 'http://127.0.0.1:12345/', close() {} };
      };
    },
  });
  try {
    assert.equal(process.env.OPENFILM_NO_BROWSER, '1', 'guard shell inheritance before lazy startup');
    await runtime.ensureStarted();
  } finally {
    await runtime.close();
    if (previous === undefined) delete process.env.OPENFILM_NO_BROWSER;
    else process.env.OPENFILM_NO_BROWSER = previous;
    if (previousStats === undefined) delete process.env.OPENFILM_NO_STATS;
    else process.env.OPENFILM_NO_STATS = previousStats;
  }
});

test('an explicit upstream statistics setting is not overwritten', async () => {
  const previous = process.env.OPENFILM_NO_STATS;
  process.env.OPENFILM_NO_STATS = '';
  const runtime = createStudioRuntime({ loadStudio: async () => {
    assert.equal(process.env.OPENFILM_NO_STATS, '');
    throw new Error('test stops before upstream startup');
  } });
  try { await assert.rejects(runtime.ensureStarted(), { code: 'STUDIO_DEPENDENCY' }); }
  finally {
    await runtime.close();
    if (previous === undefined) delete process.env.OPENFILM_NO_STATS;
    else process.env.OPENFILM_NO_STATS = previous;
  }
});

test('health observes a lost upstream and the next start cleans up and recovers', async () => {
  let server, starts = 0, closes = 0, disposals = 0;
  const previousUpdateCheck = process.env.OPENFILM_NO_UPDATE_CHECK;
  delete process.env.OPENFILM_NO_UPDATE_CHECK;
  const runtime = createStudioRuntime({
    loadStudio: async () => async () => {
      starts++;
      assert.equal(process.env.OPENFILM_NO_UPDATE_CHECK, '1', 'embedded Studio must not probe npm for updates');
      server = createServer((req, res) => {
        assert.equal(req.url, '/api/health');
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ product: 'openfilm-studio', version: OPENFILM_KERNEL_VERSION, app: true, filmOrigin: 'http://127.0.0.1:12345', pagesOrigin: 'http://127.0.0.1:12345' }));
      });
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      const current = server;
      return { port: server.address().port, filmOrigin: 'http://127.0.0.1:12345', pagesOrigin: 'http://127.0.0.1:12345', close: async () => { closes++; await new Promise(resolve => current.close(resolve)); } };
    },
    attach: () => () => { disposals++; },
  });
  try {
    await runtime.ensureStarted();
    assert.equal((await runtime.health()).running, true);
    await new Promise(resolve => server.close(resolve));
    assert.deepEqual(await runtime.health(), { running: false, port: null });
    assert.equal(starts, 1);
    const [one, two] = await Promise.all([runtime.ensureStarted(), runtime.ensureStarted()]);
    assert.equal(one.running, true);
    assert.deepEqual(one, two);
    assert.equal(starts, 2);
    assert.equal(closes, 1);
    assert.equal(disposals, 1);
  } finally {
    await runtime.close();
    if (previousUpdateCheck === undefined) delete process.env.OPENFILM_NO_UPDATE_CHECK;
    else process.env.OPENFILM_NO_UPDATE_CHECK = previousUpdateCheck;
  }
  assert.equal(closes, 2);
  assert.equal(disposals, 2);
});

test('failed cleanup blocks restart until explicit close succeeds', async () => {
  let starts = 0, attempts = 0, disposed = 0;
  const runtime = createStudioRuntime({
    checkHealth: async () => { throw new Error('secret'); },
    loadStudio: async () => async () => { starts++; return { port: 1, filmOrigin: 'http://127.0.0.1:1/', pagesOrigin: 'http://127.0.0.1:1/', close: async () => { if (++attempts === 1) throw new Error('secret'); } }; },
    attach: () => () => { disposed++; },
  });
  await runtime.ensureStarted();
  await assert.rejects(runtime.ensureStarted(), { code: 'STUDIO_CLOSE', message: 'OpenFilm Studio could not close' });
  await assert.rejects(runtime.ensureStarted(), { code: 'STUDIO_CLOSE' });
  assert.equal(starts, 1);
  assert.equal(disposed, 1);
  await runtime.close();
  await runtime.ensureStarted();
  assert.equal(starts, 2);
  await runtime.close();
});

test('close waits for concurrent health and recovery without duplicate starts', async () => {
  const probe = deferred();
  const entered = deferred();
  let starts = 0, closes = 0;
  const runtime = createStudioRuntime({
    checkHealth: async () => { entered.resolve(); return probe.promise; },
    loadStudio: async () => async () => ({ port: ++starts, filmOrigin: 'http://127.0.0.1:1/', pagesOrigin: 'http://127.0.0.1:1/', close: () => { closes++; } }),
  });
  await runtime.ensureStarted();
  const restart = runtime.ensureStarted();
  const another = runtime.ensureStarted();
  await entered.promise;
  const closing = runtime.close();
  probe.resolve(false);
  await Promise.all([restart, another, closing]);
  assert.equal(starts, 2);
  assert.equal(closes, 2);
  assert.deepEqual(runtime.status(), { running: false, port: null });
});

test('late failed health probe cannot invalidate a replacement instance', async () => {  const probe = deferred();
  let starts = 0;
  const runtime = createStudioRuntime({
    checkHealth: () => probe.promise,
    loadStudio: async () => async () => ({ port: ++starts, filmOrigin: 'http://127.0.0.1:1/', pagesOrigin: 'http://127.0.0.1:1/', close() {} }),
  });
  await runtime.ensureStarted();
  const oldHealth = runtime.health();
  await runtime.close();
  await runtime.ensureStarted();
  probe.resolve(false);
  assert.deepEqual(await oldHealth, { running: true, port: 2 });
  await runtime.close();
});

test('a package that appeared on disk after this process started is an install, not a normal start', () => {
  const base = 1_700_000_000_000;
  const at = (ctimeMs, mtimeMs = ctimeMs) => ({ ctimeMs, mtimeMs });
  // A tarball keeps its build mtime; only ctime (set when the installer unpacked the file) says when it arrived.
  assert.equal(installedAfterStart({ files: ['a'], startedAt: base, now: base + 120_000, stat: () => at(base + 60_000, base - 86_400_000) }), true, 'unpacked after the process started');
  assert.equal(installedAfterStart({ files: ['a'], startedAt: base + 120_000, now: base + 180_000, stat: () => at(base + 60_000) }), false, 'unpacked before it started');
  assert.equal(installedAfterStart({ files: ['a'], startedAt: base, now: base + 120_000, stat: () => at(base + 3_600_000) }), false, 'a timestamp in the future is a clock, not an install');
  assert.equal(installedAfterStart({ files: ['a'], startedAt: base, now: base + 120_000, stat: () => at(0, base) }), false, 'no ctime and an older mtime is not evidence');
  assert.equal(installedAfterStart({ files: ['missing'], startedAt: base, now: base + 120_000, stat: () => { throw new Error('ENOENT'); } }), false, 'an absent file is not evidence');
});

test('an install under a running DSH asks for a restart instead of starting Studio', async () => {
  let loads = 0;
  const runtime = createStudioRuntime({
    replacedSinceStart: () => true,
    loadStudio: async () => { loads += 1; return async () => ({ port: 1, filmOrigin: 'http://127.0.0.1:1/', pagesOrigin: 'http://127.0.0.1:1/', close() {} }); },
  });
  await assert.rejects(runtime.ensureStarted(), error => error.code === 'RESTART_REQUIRED' && !/package\.json|node_modules/.test(error.message));
  assert.equal(loads, 0, 'upstream is not imported from a half replaced tree');
  await runtime.close();
});

test('a start from the code on disk still runs', async () => {
  let closes = 0;
  const runtime = createStudioRuntime({
    replacedSinceStart: () => false,
    loadStudio: async () => async () => ({ port: 4321, filmOrigin: 'http://127.0.0.1:4321/', pagesOrigin: 'http://127.0.0.1:4321/', close() { closes += 1; } }),
  });
  assert.deepEqual(await runtime.ensureStarted(), { running: true, port: 4321 });
  await runtime.close();
  assert.equal(closes, 1);
});
