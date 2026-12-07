import assert from 'node:assert/strict';
import test from 'node:test';
import { getStudioBackground, setStudioBackground, subscribeStudioBackground, keepStudioMounted } from '../src/studio/background-policy.mjs';

test('the workbench starts on demand; keep preserves the page and release drops it only while hidden', () => {
  assert.equal(keepStudioMounted(false, false, 'keep'), false);
  assert.equal(keepStudioMounted(true, false, 'release'), true);
  assert.equal(keepStudioMounted(true, true, 'release'), true);
  assert.equal(keepStudioMounted(false, true, 'keep'), true);
  assert.equal(keepStudioMounted(false, true, 'release'), false);
});

test('background preference is local, persistent and subscription cleaned up', () => {
  const old = globalThis.window;
  const storage = new Map();
  globalThis.window = Object.assign(new EventTarget(), { localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) } });
  try {
    assert.equal(getStudioBackground(), 'keep');
    const changes = [];
    const stop = subscribeStudioBackground(() => changes.push(getStudioBackground()));
    setStudioBackground('release');
    setStudioBackground('invalid');
    assert.deepEqual(changes, ['release']);
    stop();
    setStudioBackground('keep');
    assert.equal(getStudioBackground(), 'keep');
    assert.deepEqual(changes, ['release']);
  } finally { globalThis.window = old; }
});
