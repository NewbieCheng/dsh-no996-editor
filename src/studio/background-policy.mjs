const key = 'no996.studio.background';
const eventName = 'no996:studio-background';
let transient = 'keep';

export function getStudioBackground() {
  try { return window.localStorage.getItem(key) === 'release' ? 'release' : 'keep'; }
  catch { return transient; }
}

export function setStudioBackground(value) {
  if (value !== 'keep' && value !== 'release') return;
  transient = value;
  try { window.localStorage.setItem(key, value); } catch { /* current window still keeps the choice */ }
  window.dispatchEvent(new Event(eventName));
}

export function subscribeStudioBackground(listener) {
  const changed = event => { if (event.type !== 'storage' || event.key === key || event.key === null) listener(); };
  window.addEventListener(eventName, changed);
  window.addEventListener('storage', changed);
  return () => { window.removeEventListener(eventName, changed); window.removeEventListener('storage', changed); };
}

export const keepStudioMounted = (shown, visited, policy) => shown || (visited && policy === 'keep');
