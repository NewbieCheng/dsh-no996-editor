import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { COMPONENT_CHECK_INTERVAL, createComponentUpdates } from '../src/host/component-updates.mjs';

const assets = '@newbiecheng/no996-assets-offline';
const path = '/' + assets + '/-/no996-assets-offline-0.1.0.tgz';
const bytes = Buffer.from('verified content');
const integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64');
const delay = () => new Promise(resolve => setImmediate(resolve));

test('checks only the three fixed npm packages daily; click downloads with digest and fallback', async () => {
  let now = 100;
  let installed = null;
  const calls = [];
  const manager = createComponentUpdates({ editorVersion: '0.24.0', now: () => now, installedAssetVersion: () => installed,
    async install(data, opts) { assert.deepEqual(data, bytes); assert.match(opts.expectedSha256, /^[a-f0-9]{64}$/); installed = opts.expectedVersion; },
    async fetchImpl(url) {
      calls.push(url);
      if (url.endsWith('/latest') || url.endsWith('/0.1.0')) {
        const name = decodeURIComponent(new URL(url).pathname.split('/')[1]);
        if (name === assets) return Response.json({ name, version: '0.1.0', dist: { tarball: 'https://registry.npmjs.org' + path, integrity }, no996Assets: { schema: 1, openfilm: '0.5.2' } });
        return Response.json({ name, version: name.endsWith('vision') ? '0.3.0' : '0.25.0' });
      }
      return new Response(url.includes('npmmirror') ? 'wrong' : bytes);
    },
  });
  assert.equal(calls.length, 0);
  const [result] = await Promise.all([manager.check(), manager.check()]);
  assert.equal(calls.length, 3);
  assert.equal(result.rows.editor.available, true);
  assert.equal(result.source, 'npmmirror');
  assert.ok(calls.every(url => url.startsWith('https://registry.npmmirror.com/')));
  assert.equal(result.rows.assets.available, true);
  assert.equal(result.rows.vision.requiresEditorUpdate, true);
  await manager.check();
  assert.equal(calls.length, 3);
  manager.startAssetInstall();
  for (let tries = 0; tries < 15 && installed === null; tries++) await delay();
  assert.equal(installed, '0.1.0');
  assert.equal(manager.snapshot().assets.phase, 'restart-required');
  assert.deepEqual(calls.slice(3), ['https://registry.npmjs.org/' + encodeURIComponent(assets) + '/0.1.0', 'https://registry.npmmirror.com' + path, 'https://registry.npmjs.org' + path]);
  now += COMPONENT_CHECK_INTERVAL;
  await manager.check();
  assert.equal(calls.length, 9);
});
