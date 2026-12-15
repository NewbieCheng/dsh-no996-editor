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

test('the same stored value gives back the same object, or React re-renders forever', () => {
  // React 现场事故：设置页用 useSyncExternalStore 读这份快照，快照每次调用都返回新的
  // 冻结对象 → Object.is 永远不等 → "Maximum update depth exceeded"（minified #185）。
  const old = globalThis.window;
  const storage = new Map([
    ['no996.studio.background', JSON.stringify({ version: 1, mode: 'auto', minutes: 5 })],
  ]);
  globalThis.window = Object.assign(new EventTarget(), {
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
  });
  try {
    const first = getStudioBackground();
    assert.deepEqual(first, { mode: 'auto', minutes: 5 });
    assert.equal(getStudioBackground(), first, '两次读到的必须是同一个对象');
    assert.equal(getStudioBackground(), getStudioBackground(), '连续渲染也一样');

    // 存的值变了，才允许换一个新的（并且立刻稳定下来）。
    storage.set('no996.studio.background', JSON.stringify({ version: 1, mode: 'keep', minutes: 5 }));
    const changed = getStudioBackground();
    assert.notEqual(changed, first);
    assert.equal(getStudioBackground(), changed);

    // 坏数据也要稳定：回落到"这个窗口最后选的"（transient），但不是每次一个新对象。
    setStudioBackground({ mode: 'keep', minutes: 5 });
    storage.set('no996.studio.background', '{not json');
    const broken = getStudioBackground();
    assert.deepEqual(broken, { mode: 'keep', minutes: DEFAULT_RELEASE_MINUTES });
    assert.equal(getStudioBackground(), broken, '坏数据同样不能每帧换新对象');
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
