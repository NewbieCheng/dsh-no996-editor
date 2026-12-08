import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_RELEASE_MINUTES,
  backgroundIdleMs,
  describeBackground,
  getStudioBackground,
  keepStudioMounted,
  normalizeBackground,
  setStudioBackground,
  subscribeStudioBackground,
} from '../src/studio/background-policy.mjs';

test('the page starts on demand; keep preserves it and leave drops it only while hidden', () => {
  assert.equal(keepStudioMounted(false, false, 'keep'), false);
  assert.equal(keepStudioMounted(true, false, 'release'), true);
  assert.equal(keepStudioMounted(true, true, 'release'), true);
  assert.equal(keepStudioMounted(false, true, 'keep'), true);
  assert.equal(keepStudioMounted(false, true, 'release'), false);
  assert.equal(keepStudioMounted(false, true, { mode: 'auto', minutes: 5 }), true, 'auto releases on its own timer, not on leaving');
  assert.equal(keepStudioMounted(false, true, { mode: 'leave', minutes: 5 }), false);
  assert.equal(keepStudioMounted(false, false, { mode: 'auto', minutes: 5 }), false);
});

test('an older keep/release value still means what it meant', () => {
  assert.deepEqual(normalizeBackground('keep'), { mode: 'keep', minutes: DEFAULT_RELEASE_MINUTES });
  assert.deepEqual(normalizeBackground('release'), { mode: 'leave', minutes: DEFAULT_RELEASE_MINUTES });
  assert.deepEqual(normalizeBackground(undefined), { mode: 'keep', minutes: DEFAULT_RELEASE_MINUTES });
  assert.deepEqual(normalizeBackground({ mode: 'nonsense' }), { mode: 'keep', minutes: DEFAULT_RELEASE_MINUTES });
  assert.deepEqual(normalizeBackground({ mode: 'auto', minutes: 9 }), { mode: 'auto', minutes: DEFAULT_RELEASE_MINUTES }, 'only the offered minutes are accepted');
  assert.deepEqual(normalizeBackground({ mode: 'auto', minutes: 15 }), { mode: 'auto', minutes: 15 });
});

test('the three choices read as one plain line', () => {
  assert.equal(describeBackground({ mode: 'keep' }), '始终保留页面');
  assert.equal(describeBackground({ mode: 'auto', minutes: 5 }), '切走后 5 分钟后释放页面');
  assert.equal(describeBackground({ mode: 'leave' }), '切走立即释放页面');
  assert.equal(backgroundIdleMs({ mode: 'auto', minutes: 1 }), 60_000);
  assert.equal(backgroundIdleMs({ mode: 'keep' }), 0, 'keep has no timer');
  assert.equal(backgroundIdleMs({ mode: 'leave' }), 0, 'leave needs no timer');
});

test('the choice is local, persistent, and survives a legacy value in storage', () => {
  const old = globalThis.window;
  const storage = new Map();
  globalThis.window = Object.assign(new EventTarget(), {
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
  });
  try {
    assert.deepEqual(getStudioBackground(), { mode: 'keep', minutes: DEFAULT_RELEASE_MINUTES });

    // A value written by 0.26.x is read, not discarded.
    storage.set('no996.studio.background', 'release');
    assert.deepEqual(getStudioBackground(), { mode: 'leave', minutes: DEFAULT_RELEASE_MINUTES });

    const changes = [];
    const stop = subscribeStudioBackground(() => changes.push(getStudioBackground()));
    setStudioBackground({ mode: 'auto', minutes: 15 });
    assert.deepEqual(changes, [{ mode: 'auto', minutes: 15 }]);
    setStudioBackground('invalid');
    assert.deepEqual(changes[1], { mode: 'keep', minutes: DEFAULT_RELEASE_MINUTES }, 'anything unrecognized falls back to keep');

    // Stored as JSON now, and read back the same.
    assert.match(storage.get('no996.studio.background'), /"mode":"keep"/);
    assert.deepEqual(getStudioBackground(), { mode: 'keep', minutes: DEFAULT_RELEASE_MINUTES });

    stop();
    setStudioBackground({ mode: 'auto', minutes: 1 });
    assert.equal(changes.length, 2, 'an unsubscribed listener hears nothing more');
    assert.deepEqual(getStudioBackground(), { mode: 'auto', minutes: 1 });
  } finally { globalThis.window = old; }
});

test('a broken storage does not break the page', () => {
  const old = globalThis.window;
  globalThis.window = Object.assign(new EventTarget(), { localStorage: { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } } });
  try {
    // The in-memory value still works with no usable storage at all.
    setStudioBackground({ mode: 'auto', minutes: 15 });
    assert.deepEqual(getStudioBackground(), { mode: 'auto', minutes: 15 });
    setStudioBackground({ mode: 'leave' });
    assert.deepEqual(getStudioBackground(), { mode: 'leave', minutes: DEFAULT_RELEASE_MINUTES });
  } finally { globalThis.window = old; }
});
