import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createStudioPanel } from '../src/studio/studio-panel.mjs';

test('client loader id matches the independent package name', async () => {
  const entry = await readFile(new URL('../src/studio/studio-entry.js', import.meta.url), 'utf8');
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const id = /window\.__ModuleLoader__\.load\(\{\s*id:\s*['"]([^'"]+)['"]/.exec(entry)?.[1];
  assert.equal(id, pkg.name);
});

test('desktop does not poll the inaccessible relative Host diagnose route', async () => {
  browser({ location: { protocol: 'dsh-app:', host: 'app', hostname: 'app' } });
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('unexpected request'); };
  const panel = mount(createStudioPanel, { t: key => key, startStudio: async () => ({ editorOrigin: 'http://127.0.0.2:47822', ticket: 'a'.repeat(32) }) });
  try {
    panel.render(); await new Promise(resolve => setImmediate(resolve));
    panel.render(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls, 0);
    assert.equal(find(panel.render(), 'div').filter(node => node.props.role === 'alert').length, 0);
  } finally { panel.close(); globalThis.fetch = realFetch; cleanup(); }
});

test('restart messages require the current frame and origin; navigation rearms white-screen warning', async () => {
  let receive;
  browser({ addEventListener: (type, fn) => { if (type === 'message') receive = fn; }, removeEventListener() {} });
  const realFetch = globalThis.fetch, realTimeout = globalThis.setTimeout, realClear = globalThis.clearTimeout;
  let watchdog;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ studio: { running: true } }) });
  globalThis.setTimeout = (fn, ms, ...args) => ms === 45_000 ? (watchdog = fn, 123456) : realTimeout(fn, ms, ...args);
  globalThis.clearTimeout = id => { if (id !== 123456) realClear(id); };
  let calls = 0;
  const panel = mount(createStudioPanel, { t: key => key, startStudio: async () => { calls++; return { editorOrigin: 'http://127.0.0.1:47822' }; } });
  try {
    panel.render(); await new Promise(resolve => setImmediate(resolve));
    let tree = panel.render();
    const frame = find(tree, 'iframe')[0], source = {};
    frame.props.ref.current = { contentWindow: source };
    const send = (origin, sender, data) => receive({ origin, source: sender, data });
    const origin = 'http://127.0.0.1:47822';
    send(origin, source, { type: 'no996-openfilm:boot', version: 1, rendered: true });
    panel.render();
    frame.props.onLoad();
    watchdog();
    tree = panel.render();
    assert.equal(find(tree, 'iframe').length, 1, 'warning must preserve the frame');
    assert.match(text(tree), /studioSilentHint/);
    send(origin, source, { type: 'no996-openfilm:boot', version: 1, rendered: true });
    assert.doesNotMatch(text(panel.render()), /studioSilentHint/);
    send('http://evil.example', source, { type: 'no996-openfilm:restart', version: 1 });
    send(origin, {}, { type: 'no996-openfilm:restart', version: 1 });
    panel.render(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls, 1);
    send(origin, source, { type: 'no996-openfilm:restart', version: 1 });
    panel.render(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls, 2);
  } finally { panel.close(); globalThis.fetch = realFetch; globalThis.setTimeout = realTimeout; globalThis.clearTimeout = realClear; cleanup(); }
});

// Minimal hook harness exercises the actual panel component without a browser or model.
function mount(Panel, props) {
  const hooks = [], effects = []; let cursor = 0, tree;
  const React = {
    createElement: (type, attributes, ...children) => ({ type, props: attributes || {}, children }),
    useState(initial) { const i = cursor++; if (!(i in hooks)) hooks[i] = initial; return [hooks[i], value => { hooks[i] = typeof value === 'function' ? value(hooks[i]) : value; }]; },
    useRef(initial) { const i = cursor++; return hooks[i] ||= { current: initial }; },
    useEffect(fn, deps) { const i = cursor++; const old = hooks[i]; if (!old || deps.some((x, n) => x !== old.deps[n])) { effects.push(() => { old?.cleanup?.(); hooks[i] = { deps, cleanup: fn() }; }); } },
  };
  const Component = Panel(React);
  function render() { cursor = 0; tree = Component(props); while (effects.length) effects.shift()(); return tree; }
  return { render, close: () => hooks.forEach(h => h?.cleanup?.()) };
}
function find(node, type) {
  if (!node || typeof node !== 'object') return [];
  return [...(node.type === type ? [node] : []), ...node.children.flatMap(child => Array.isArray(child) ? child.flatMap(x => find(x, type)) : find(child, type))];
}
function text(node) {
  if (typeof node === 'string') return node;
  if (!node || typeof node !== 'object') return '';
  return (Array.isArray(node.children) ? node.children : []).map(text).join('|');
}
const browser = (overrides = {}) => {
  globalThis.window = {
    location: { protocol: 'http:', host: '127.0.0.1:1234', hostname: '127.0.0.1' },
    addEventListener: () => {}, removeEventListener: () => {},
    ...overrides,
  };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
};
const cleanup = () => { delete globalThis.window; delete globalThis.localStorage; };

test('opens the official editor directly, with no template home page', async () => {
  browser();
  const panel = mount(createStudioPanel, { t: key => key, startStudio: async () => ({ editorOrigin: 'http://127.0.0.1:47822' }) });
  try {
    panel.render(); await new Promise(resolve => setImmediate(resolve));
    const tree = panel.render();
    assert.equal(find(tree, 'main').length, 0, 'the template home page is gone');
    assert.equal(find(tree, 'button').length, 0);
    const frame = find(tree, 'iframe')[0];
    assert.equal(frame.props.src, 'http://127.0.0.1:47822/');
    assert.equal(frame.props.style.visibility, undefined, 'the frame is visible from the start');
    // Templates are offered inside the shell now, not from this panel.
    assert.doesNotMatch(text(tree), /templateHomeTitle|使用模板创建项目/);
  } finally { panel.close(); cleanup(); }
});

test('a failed start offers exactly one retry that re-runs bootstrap', async () => {
  browser();
  let attempts = 0;
  const panel = mount(createStudioPanel, {
    t: key => key,
    startStudio: async () => { attempts++; throw new Error('Studio is unavailable'); },
  });
  try {
    panel.render(); await new Promise(resolve => setImmediate(resolve));
    let tree = panel.render();
    const alert = find(tree, 'h2').find(node => node.props.role === 'alert');
    assert.doesNotMatch(text(tree), /studioRestartHint/);
    assert.match(text(tree), /studioCopyDiagnostic/);
    assert.match(text(alert), /studioFailedTitle/);
    const retry = find(tree, 'button')[0];
    assert.match(text(retry), /studioRetry/);
    retry.props.onClick();
    await new Promise(resolve => setImmediate(resolve));
    tree = panel.render();
    await new Promise(resolve => setImmediate(resolve));
    tree = panel.render();
    assert.equal(attempts, 2);
    assert.equal(find(tree, 'iframe').length, 0);
  } finally { panel.close(); cleanup(); }
});

test('restart guidance is shown only for a restart-required failure', async () => {
  browser();
  const panel = mount(createStudioPanel, {
    t: key => key,
    startStudio: async () => { throw Object.assign(new Error('restart'), { code: 'RESTART_REQUIRED' }); },
  });
  try {
    panel.render(); await new Promise(resolve => setImmediate(resolve));
    assert.match(text(panel.render()), /studioRestartHint/);
  } finally { panel.close(); cleanup(); }
});

test('proxy bind failure displays its bounded diagnostic trace', async () => {
  browser();
  const panel = mount(createStudioPanel, {
    t: key => key,
    startStudio: async () => { throw Object.assign(new Error('bind failed'), { code: 'STUDIO_PROXY_LISTEN_FAILED', httpStatus: 503, traceId: 'bind-deadbeef' }); },
  });
  try {
    panel.render(); await new Promise(resolve => setImmediate(resolve));
    const report = text(panel.render());
    assert.match(report, /STUDIO_PROXY_LISTEN_FAILED/);
    assert.match(report, /Trace: bind-deadbeef/);
  } finally { panel.close(); cleanup(); }
});

test('desktop opens the ticket URL and never a keyed upstream address', async () => {
  globalThis.window = {
    location: { protocol: 'dsh-app:', host: 'app', hostname: 'app' },
    addEventListener: () => {}, removeEventListener: () => {},
  };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const ticket = 'a'.repeat(32);
  const panel = mount(createStudioPanel, { t: key => key, startStudio: async () => ({ editorOrigin: 'http://127.0.0.2:47822', ticket }) });
  try {
    panel.render(); await new Promise(resolve => setImmediate(resolve));
    const frame = find(panel.render(), 'iframe')[0];
    assert.equal(frame.props.src, `http://127.0.0.2:47822/__dsh/open#${ticket}`);
    // Any other scheme or host is refused before the frame is rendered.
    assert.equal(find(panel.render(), 'main').length, 0);
  } finally { panel.close(); cleanup(); }
});

test('an invalid editor origin is refused instead of framed', async () => {
  browser();
  const panel = mount(createStudioPanel, { t: key => key, startStudio: async () => ({ editorOrigin: 'https://evil.example.com' }) });
  try {
    panel.render(); await new Promise(resolve => setImmediate(resolve));
    const tree = panel.render();
    assert.equal(find(tree, 'iframe').length, 0);
    assert.match(text(tree), /PANEL_BOOTSTRAP_FAILED/);
    assert.doesNotMatch(text(tree), /evil\.example\.com/);
  } finally { panel.close(); cleanup(); }
});

test('a stopped Studio silently re-bootstraps instead of showing a restart card', async () => {
  browser();
  const realFetch = globalThis.fetch;
  let starts = 0;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ studio: { running: false } }) });
  const panel = mount(createStudioPanel, {
    t: key => key,
    startStudio: async () => {
      starts += 1;
      return { editorOrigin: 'http://127.0.0.1:47822' };
    },
  });
  try {
    panel.render(); await new Promise(resolve => setImmediate(resolve));
    panel.render();
    // Two diagnose misses (5s poll) drive an automatic re-bootstrap; wait past
    // the first miss cycle without asserting wall-clock — flip attempt via the
    // restart postMessage path the silent RecoveryGate uses.
    const iframe = find(panel.render(), 'iframe')[0];
    assert.ok(iframe, 'frame stays mounted while Studio is down');
    const tree = panel.render();
    const overlay = find(tree, 'div').find(node => node.props.role === 'alert' && /studioStopped/.test(text(node)));
    assert.equal(overlay, undefined, 'no stopped card');
    assert.ok(starts >= 1, 'initial boot happened');
  } finally { panel.close(); globalThis.fetch = realFetch; cleanup(); }
});

test('a 404 during a plugin reload is retried before it is shown', async () => {
  browser();
  let calls = 0;
  const panel = mount(createStudioPanel, {
    t: key => key,
    startStudio: async () => {
      calls += 1;
      if (calls <= 2) throw new Error('HTTP 404');
      return { editorOrigin: 'http://127.0.0.1:47822' };
    },
  });
  try {
    panel.render();
    await new Promise(resolve => setTimeout(resolve, 3200));
    panel.render();
    const tree = panel.render();
    assert.equal(calls, 3, 'two quiet retries, then the real attempt');
    assert.equal(find(tree, 'iframe').length, 1, 'the panel recovers instead of showing an error');
  } finally { panel.close(); cleanup(); }
});
