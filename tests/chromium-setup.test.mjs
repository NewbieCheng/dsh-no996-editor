import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createChromiumSetup } from '../src/host/chromium-setup.mjs';
import { augmentPath } from '../src/host/download-sources.mjs';

test('Chromium setup starts only on click and uses the private cache for both sources', async t => {
  const cache = await mkdtemp(join(tmpdir(), 'no996-chromium-'));
  t.after(() => rm(cache, { recursive: true, force: true }));
  const called = [];
  const setup = createChromiumSetup({ cache, platform: 'darwin', arch: 'arm64', env: {}, async launch() { throw Error('Not installed'); }, spawnImpl(exec, args, options) {
    called.push({ args, options });
    const child = new EventEmitter();
    queueMicrotask(() => child.emit('close', called.length === 1 ? 1 : 0));
    return child;
  } });
  assert.equal((await setup.check()).phase, 'missing');
  assert.equal(called.length, 0);
  assert.equal(setup.install().phase, 'installing');
  for (let i = 0; i < 30 && (await setup.check()).phase === 'installing'; i++) await new Promise(resolve => setTimeout(resolve, 4));
  assert.equal((await setup.check()).phase, 'restart-required');
  assert.equal(called.length, 2);
  assert.ok(called.every(e => e.options.env.PLAYWRIGHT_BROWSERS_PATH === cache && e.options.windowsHide && e.args.includes('--only-shell')));
  assert.match(called[0].options.env.PLAYWRIGHT_DOWNLOAD_HOST, /npmmirror/);
  assert.equal(called[1].options.env.PLAYWRIGHT_DOWNLOAD_HOST, undefined);
});

test('media tools are prepended only to the selected process environment', () => {
  const win = { Path: 'C:\\existing' };
  const mac = { PATH: '/custom' };
  augmentPath({ platform: 'win32', env: win, first: ['C:\\user tools'] });
  augmentPath({ platform: 'darwin', env: mac, first: ['/user tools'] });
  assert.ok(win.Path.startsWith('C:\\user tools;'));
  assert.ok(mac.PATH.startsWith('/user tools:'));
});
