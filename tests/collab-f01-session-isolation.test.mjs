import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspaceEditingAction } from '../src/ui/workspace-editing-action.mjs';
import { createFilmModeControl } from '../src/ui/film-mode-control.mjs';

function makeReactHarness() {
  const states = [];
  const refs = [];
  const effects = [];
  const cleanups = [];
  let stateIdx = 0;
  let refIdx = 0;
  let effectIdx = 0;

  const React = {
    createElement(type, props, ...children) {
      return { type, props: props || {}, children };
    },
    useState(init) {
      const idx = stateIdx++;
      if (!(idx in states)) states[idx] = typeof init === 'function' ? init() : init;
      const setState = (next) => {
        states[idx] = typeof next === 'function' ? next(states[idx]) : next;
      };
      return [states[idx], setState];
    },
    useRef(init) {
      const idx = refIdx++;
      if (!(idx in refs)) refs[idx] = { current: init };
      return refs[idx];
    },
    useCallback(fn) {
      return fn;
    },
    useEffect(fn, deps) {
      const idx = effectIdx++;
      effects[idx] = { fn, deps };
    },
  };

  let lastDeps = [];
  function render(Component, props) {
    stateIdx = 0;
    refIdx = 0;
    effectIdx = 0;
    const tree = Component(props);
    for (let i = 0; i < effects.length; i++) {
      const { fn, deps } = effects[i];
      const prev = lastDeps[i];
      const changed = !prev || !deps || deps.length !== prev.length || deps.some((d, j) => d !== prev[j]);
      if (changed) {
        if (typeof cleanups[i] === 'function') cleanups[i]();
        cleanups[i] = fn();
        lastDeps[i] = deps;
      }
    }
    return tree;
  }

  function unmount() {
    for (const c of cleanups) {
      if (typeof c === 'function') c();
    }
  }

  return { React, render, unmount };
}

const dict = {
  editingTargetOpen: '在剪辑区续聊',
  editingTargetEditor: '剪辑编辑器',
  editingTargetRetry: '重试定位剪辑会话',
  editingTargetArchived: '已归档',
  editingTargetOpening: '正在定位会话…',
};

test('F01: normal DSH sessions, errors, timeouts, offline, and session switches NEVER show editing resume or retry button', async () => {
  let mode = 'null';
  const pending = new Set();
  const track = fn => (...args) => {
    const p = Promise.resolve().then(() => fn(...args));
    pending.add(p);
    p.then(() => pending.delete(p), () => pending.delete(p));
    return p;
  };
  const flushRequests = async () => {
    await Promise.resolve();
    while (pending.size > 0) {
      await Promise.allSettled([...pending]);
      await Promise.resolve();
    }
    await new Promise(r => setImmediate(r));
  };
  const request = track(async (_url, opts) => {
    if (opts?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (mode === 'offline') throw new TypeError('fetch failed');
    if (mode === 'timeout') throw new DOMException('Timed out', 'TimeoutError');
    if (mode === 'http403') return { ok: false, status: 403, async json() { return { code: 'FORBIDDEN' }; } };
    if (mode === 'http404') return { ok: false, status: 404, async json() { return { code: 'NOT_FOUND' }; } };
    if (mode === 'http500') return { ok: false, status: 500, async json() { return { code: 'INTERNAL' }; } };
    if (mode === 'invalid') return { ok: true, status: 200, async json() { return { target: { projectId: 'bad' } }; } };
    if (mode === 'editing') {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            target: {
              projectId: 'proj_edit1',
              conversationId: 'sess-edit-1',
              archived: false,
              editor: 'cut',
            },
          };
        },
      };
    }
    return { ok: true, status: 200, async json() { return { target: null }; } };
  });

  const navigated = [];
  const harness = makeReactHarness();
  const Action = createWorkspaceEditingAction(harness.React, {
    t: k => dict[k] || k,
    layout: { beginNavigation: () => new AbortController().signal, selectPanel: () => {} },
    navigate: (pid, cid, ed) => navigated.push({ pid, cid, ed }),
    request,
  });

  // 1-5: Normal new/existing/coding/other-plugin/ordinary-subagent sessions -> target: null -> null
  for (const sid of ['new-chat-1', 'dev-coding-1', 'other-plugin-1', 'subagent-normal-1']) {
    mode = 'null';
    harness.render(Action, { sessionId: sid });
    await flushRequests();
    const rendered = harness.render(Action, { sessionId: sid });
    assert.equal(rendered, null, `normal session ${sid} must render null`);
  }

  // 6-8: Studio offline / timeout / 403 / 404 / 500 / invalid -> MUST stay null (NEVER render "重试定位剪辑会话")
  for (const errMode of ['offline', 'timeout', 'http403', 'http404', 'http500', 'invalid']) {
    mode = errMode;
    harness.render(Action, { sessionId: `err-${errMode}` });
    await flushRequests();
    const rendered = harness.render(Action, { sessionId: `err-${errMode}` });
    assert.equal(rendered, null, `error mode ${errMode} must stay hidden, never show retry`);
  }

  // 9-10: Verified editing session renders button, and switching back to normal session immediately clears it
  mode = 'editing';
  harness.render(Action, { sessionId: 'sess-edit-1' });
  await flushRequests();
  const editingBtn = harness.render(Action, { sessionId: 'sess-edit-1' });
  assert.ok(editingBtn, 'verified editing session should render action button');
  assert.equal(editingBtn.children[0], '剪辑编辑器');

  // Switch to normal session -> synchronous render BEFORE fetch completes MUST be null (no residual button!)
  mode = 'null';
  const immediateSwitch = harness.render(Action, { sessionId: 'dev-normal-2' });
  assert.equal(immediateSwitch, null, 'switching to normal session must immediately clear previous editing button');
  await flushRequests();
  assert.equal(harness.render(Action, { sessionId: 'dev-normal-2' }), null);

  harness.unmount();
});

test('F01: FilmModeControl immediately clears state on session switch and stays silent on non-film sessions', async () => {
  const prevFetch = globalThis.fetch;
  const prevWindow = globalThis.window;
  globalThis.window = { addEventListener() {}, removeEventListener() {}, innerWidth: 1280 };
  const pending = new Set();
  const flushFetch = async () => {
    await Promise.resolve();
    while (pending.size > 0) {
      await Promise.allSettled([...pending]);
      await Promise.resolve();
    }
    await new Promise(r => setImmediate(r));
  };
  globalThis.fetch = (_url, opts) => {
    const p = (async () => {
      const body = JSON.parse(opts.body);
      if (body.sessionId === 'film-1') {
        return {
          ok: true,
          status: 200,
          async json() { return { ok: true, visible: true, state: { phase: 'auto', autoExport: false }, revision: 1 }; },
        };
      }
      return { ok: true, status: 200, async json() { return { ok: true, visible: false }; } };
    })();
    pending.add(p);
    p.then(() => pending.delete(p), () => pending.delete(p));
    return p;
  };

  const harness = makeReactHarness();
  try {
    const Mode = createFilmModeControl(harness.React);
    harness.render(Mode, { sessionId: 'film-1' });
    await flushFetch();
    const filmTree = harness.render(Mode, { sessionId: 'film-1' });
    assert.ok(filmTree, 'film session renders FilmModeControl');

    // Switch to normal session -> immediately returns null on first render before fetch resolves
    const normalTree = harness.render(Mode, { sessionId: 'normal-dev-1' });
    assert.equal(normalTree, null, 'normal session must immediately clear FilmModeControl');
    await flushFetch();
    assert.equal(harness.render(Mode, { sessionId: 'normal-dev-1' }), null);
    harness.unmount();
  } finally {
    globalThis.fetch = prevFetch;
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});
