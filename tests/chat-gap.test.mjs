import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

const src = new URL('../.upstream/export-fix/apps/desktop/chat/src/', import.meta.url);
const hook = new URL('components/useStickToBottom.ts', src);
const hasCheckout = existsSync(hook);

test('chat uses the measured last turn rather than a viewport or peak-height spacer', () => {
  const source = hasCheckout
    ? ['App.tsx', 'components/ProjectConversation.tsx', 'components/useStickToBottom.ts']
      .map(file => readFileSync(new URL(file, src), 'utf8')).join('\n')
    : readFileSync(new URL('../vendor/official-shell/patch.diff', import.meta.url), 'utf8')
      .split('\n').filter(line => line.startsWith('+')).join('\n');
  assert.doesNotMatch(source, /useTailSpacer|lastTurnRef|tallest\.current/);
  assert.match(source, /isLast \|\| live \|\| near/);
  assert.match(source, /pt-8 pb-8/);
});

test('chat follows growth and collapse, respects wheel up, resumes when all content fits', { skip: !hasCheckout }, () => {
  const listeners = {};
  let top = 0;
  const viewport = {
    clientHeight: 500, scrollHeight: 1200,
    get scrollTop() { return top; },
    set scrollTop(y) { top = Math.max(0, Math.min(y, this.scrollHeight - this.clientHeight)); },
    addEventListener(name, fn) { listeners[name] = fn; },
  };
  let resize, atBottom;
  class Observer {
    constructor(fn) { resize = fn; }
    observe() {}
  }
  // Simulate a mounted viewport and run the actual scroll listeners and resize observer.
  const react = {
    createContext: () => null, useRef: current => ({ current }), useCallback: fn => fn,
    useMemo: fn => fn(), useLayoutEffect: fn => fn(),
    useState: initial => initial === null ? [viewport, () => {}] : [initial, value => { atBottom = value; }],
  };
  const mod = { exports: {} };
  const { code } = transformSync(readFileSync(hook, 'utf8'), { loader: 'ts', format: 'cjs' });
  new Function('module', 'require', 'ResizeObserver', code)(mod, () => react, Observer);
  const thread = mod.exports.useStickToBottom();
  thread.viewportRef(viewport);
  const size = height => { viewport.scrollHeight = height; resize(); };
  size(1700);
  assert.equal(top, 1200);
  size(900);
  assert.equal(top, 400);
  listeners.wheel({ deltaY: -100 });
  viewport.scrollTop = 300;
  listeners.scroll();
  size(1500);
  assert.equal(top, 300);
  assert.equal(atBottom, false);
  size(500);
  assert.equal(atBottom, true);
  size(1000);
  assert.equal(top, 500);
});
