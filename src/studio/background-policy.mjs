/**
 * How long the editing page stays mounted after the person leaves it.
 *
 * Three choices, one stored value:
 *   keep  — always keep it (the original default)
 *   auto  — keep it for N minutes after leaving, then release the page
 *   leave — release as soon as the person leaves
 *
 * "Release" only drops the page: the Host keeps running, no job stops, no draft
 * is deleted. A page that is still showing is never released.
 *
 * Values written by 0.26.x are plain `keep` / `release` strings and keep working;
 * `release` is read as `leave`, which is what it meant.
 */

const key = 'no996.studio.background';
const eventName = 'no996:studio-background';

export const BACKGROUND_MODES = Object.freeze(['keep', 'auto', 'leave']);
export const RELEASE_MINUTES = Object.freeze([1, 5, 15]);
export const DEFAULT_RELEASE_MINUTES = 5;

let transient = Object.freeze({ mode: 'keep', minutes: DEFAULT_RELEASE_MINUTES });
/** Last stored string we parsed, and what it parsed to — see getStudioBackground. */
let cachedRaw = null;
let cached = transient;

/** Anything stored, written by hand, or passed by an older caller, as one shape. */
export function normalizeBackground(raw) {
  if (typeof raw === 'string') {
    // 0.26.x: `release` meant "drop it when I leave".
    return Object.freeze({ mode: raw === 'release' ? 'leave' : 'keep', minutes: DEFAULT_RELEASE_MINUTES });
  }
  const mode = BACKGROUND_MODES.includes(raw?.mode) ? raw.mode : 'keep';
  const asked = Number(raw?.minutes);
  const minutes = RELEASE_MINUTES.includes(asked) ? asked : DEFAULT_RELEASE_MINUTES;
  return Object.freeze({ mode, minutes });
}

/** The stored choice; never throws, never returns something a caller must re-check.
 *
 * The same stored string must give back the **same object**, not an equal one.
 * `useSyncExternalStore` compares snapshots with `Object.is`, so returning a fresh
 * (even frozen) object on every call makes React believe the store changed on
 * every render — an infinite update loop, "Maximum update depth exceeded".
 */
export function getStudioBackground() {
  let raw;
  try { raw = window.localStorage.getItem(key); }
  catch { return transient; }
  if (raw === null || raw === '') return transient;
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      cached = raw === 'keep' || raw === 'release' ? normalizeBackground(raw) : normalizeBackground(JSON.parse(raw));
    } catch {
      cached = transient;
    }
  }
  return cached;
}

export function setStudioBackground(value) {
  const next = normalizeBackground(value);
  transient = next;
  try { window.localStorage.setItem(key, JSON.stringify({ version: 1, ...next })); } catch { /* this window still keeps the choice */ }
  window.dispatchEvent(new Event(eventName));
}

export function subscribeStudioBackground(listener) {
  const changed = event => { if (event.type !== 'storage' || event.key === key || event.key === null) listener(); };
  window.addEventListener(eventName, changed);
  window.addEventListener('storage', changed);
  return () => { window.removeEventListener(eventName, changed); window.removeEventListener('storage', changed); };
}

/** Whether the page should still be in the document: shown, or kept per the choice. */
export function keepStudioMounted(shown, visited, policy) {
  const { mode } = normalizeBackground(policy);
  if (shown) return true;
  if (!visited) return false;
  return mode !== 'leave';
}

/** How long a hidden page may stay before auto-release; 0 means "no timer". */
export function backgroundIdleMs(policy) {
  const { mode, minutes } = normalizeBackground(policy);
  return mode === 'auto' ? minutes * 60_000 : 0;
}

/** One short line for the settings row, so the choice reads without jargon. */
export function describeBackground(policy) {
  const { mode, minutes } = normalizeBackground(policy);
  if (mode === 'auto') return `切走后 ${minutes} 分钟后释放页面`;
  if (mode === 'leave') return '切走立即释放页面';
  return '始终保留页面';
}

export const BACKGROUND_STORAGE_KEY = key;
