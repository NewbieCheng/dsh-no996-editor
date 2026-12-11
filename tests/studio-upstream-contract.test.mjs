import test from 'node:test';
import assert from 'node:assert/strict';
import { studioContract, adaptStudioInstance, matchesStudioHealth } from '../src/studio/studio-upstream-contract.mjs';

test('upstream entry and page origin are selected only for verified versions', () => {
  assert.deepEqual(studioContract('0.4.0'), { entry: 'openfilm/studio', originField: 'filmOrigin', filmRoutePrefix: '/api' });
  for (const version of ['0.5.2', '0.5.5']) {
    assert.deepEqual(studioContract(version), { entry: 'openfilm/server', originField: 'pagesOrigin', filmRoutePrefix: '/api/plugins/film' });
  }
  assert.throws(() => studioContract('0.6.0'), /Unsupported/);
});

test('0.5.2 adapts pages origin for the existing proxy without mutating the instance', () => {
  const original = { pagesOrigin: 'http://localhost:1234', close() { assert.equal(this, original); return 42; } };
  const adapted = adaptStudioInstance(original, '0.5.2');
  assert.equal(adapted.filmOrigin, original.pagesOrigin);
  assert.equal(original.filmOrigin, undefined);
  assert.equal(adapted.close(), 42);
  assert.throws(() => adaptStudioInstance({ close() {} }, '0.5.2'), /Missing/);
});

test('health requires exact version, app marker, and matching version-specific origin', () => {
  const instance = { filmOrigin: 'http://localhost:1234' };
  const base = { product: 'openfilm-studio', version: '0.5.2', app: true, pagesOrigin: instance.filmOrigin };
  assert.equal(matchesStudioHealth(instance, base, '0.5.2'), true);
  assert.equal(matchesStudioHealth(instance, { ...base, pagesOrigin: 'http://localhost:9999' }, '0.5.2'), false);
  assert.equal(matchesStudioHealth(instance, { ...base, version: '0.4.0' }, '0.5.2'), false);
  assert.equal(matchesStudioHealth(instance, { ...base, pagesOrigin: undefined, filmOrigin: instance.filmOrigin }, '0.5.2'), false);
  assert.equal(matchesStudioHealth(instance, { ...base, version: '0.4.0', filmOrigin: instance.filmOrigin }, '0.4.0'), true);
});
