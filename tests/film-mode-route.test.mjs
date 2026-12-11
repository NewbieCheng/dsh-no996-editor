import assert from 'node:assert/strict';
import test from 'node:test';
import { createFilmModeRoutes } from '../src/studio/studio-controller/routes/film-mode.mjs';
import { mergeFilmMode } from '../src/native/film-mode.mjs';
import { createFilmModeStore } from '../src/host/film-mode-store.mjs';

// 输入框旁的按钮只有一个写入口：这条路由。真机事故的常见形态是"页面在、服务不认"，
// 所以这里钉住四件事：只 POST、只对剪辑预设的会话、只认本窗口、写进去要读得出来。

const PRESET = 'openfilm-video-editing';

function harness({ preset = PRESET, scope = 'native' } = {}) {
  const store = createFilmModeStore({ file: null });
  let handler;
  const ctx = {
    connection: { admit: () => ({ peer: { id: 'browser-1' } }), browserPeer: { id: 'browser-1' } },
    agents: { get: id => (id === 's1' && preset ? { session: { header: { agentPreset: preset } } } : undefined) },
  };
  createFilmModeRoutes({
    ctx,
    register: route => { handler = route.handler; return () => {}; },
    track: dispose => dispose,
    // The controller owns the "one answer per session" split; this harness
    // exercises the route against the plain session store.
    read: sessionId => store.get(sessionId),
    write: (sessionId, patch) => store.set(sessionId, mergeFilmMode(store.get(sessionId), patch)),
    toolNames: () => ['no996_guide', 'no996_storyboard', 'no996_batch', 'no996_sfx'],
    scopeOf: () => scope,
  });
  const call = async (body, { method = 'POST', peer = 'browser-1' } = {}) => {
    const request = Object.assign(
      (async function* () { yield Buffer.from(JSON.stringify(body)); })(),
      { method, headers: {} },
    );
    const result = { status: 0, body: '' };
    const response = {
      setHeader() {},
      writeHead(status) { result.status = status; return this; },
      end(chunk) { result.body = chunk ? String(chunk) : ''; return this; },
    };
    if (peer !== 'browser-1') {
      ctx.connection.admit = () => ({ rejection: 403 });
    }
    await handler(request, response);
    ctx.connection.admit = () => ({ peer: { id: 'browser-1' } });
    return { status: result.status, json: (() => { try { return JSON.parse(result.body); } catch { return null; } })() };
  };
  return { call, store, ctx };
}

test('a film-preset session can read its default mode and the tool budget', async () => {
  const { call } = harness();
  const answer = await call({ action: 'get', sessionId: 's1' });
  assert.equal(answer.status, 200);
  assert.equal(answer.json.visible, true);
  assert.equal(answer.json.state.mode, 'auto');
  assert.equal(answer.json.state.phase, 'chat');
  assert.deepEqual(answer.json.tools, { visible: 1, total: 4, measured: false, basis: 'mode-filtered-catalog' });
  assert.equal(answer.json.options.length, 5);
});

test('a session on another preset is answered as not visible and cannot be written', async () => {
  const { call, store } = harness({ preset: 'default' });
  const read = await call({ action: 'get', sessionId: 's1' });
  assert.equal(read.json.visible, false);
  const write = await call({ action: 'set', sessionId: 's1', mode: 'batch' });
  assert.equal(write.status, 403);
  assert.equal(write.json.code, 'FILM_PRESET_REQUIRED');
  assert.equal(store.get('s1'), undefined, 'nothing is stored for a conversation that cannot read it');
});

test('the Host live preset overrides a stale film-preset header', async () => {
  const { call, ctx, store } = harness();
  ctx.get = name => name === 'agentPresets' ? { presetForSession: () => 'default' } : undefined;
  assert.equal((await call({ action: 'get', sessionId: 's1' })).json.visible, false);
  assert.equal((await call({ action: 'set', sessionId: 's1', mode: 'produce' })).status, 403);
  assert.equal(store.get('s1'), undefined);
});

test('writing a mode answers with the new state and persists it', async () => {
  const { call, store } = harness();
  const written = await call({ action: 'set', sessionId: 's1', mode: 'batch' });
  assert.equal(written.status, 200);
  assert.equal(written.json.state.mode, 'batch');
  assert.equal(written.json.state.phase, 'chat', 'batch talks the scripts through first');
  assert.equal(written.json.tools.visible, 3, 'the mode-filtered catalog includes planning and batch');
  assert.equal(written.json.tools.measured, false, 'the estimate must not be confused with the actual request');
  assert.equal(store.get('s1').mode, 'batch');
  const read = await call({ action: 'get', sessionId: 's1' });
  assert.equal(read.json.state.mode, 'batch');
});

test('auto can move its phase, and a manual mode refuses to be moved from the server', async () => {
  const { call } = harness();
  const moved = await call({ action: 'set', sessionId: 's1', mode: 'auto', effective: 'produce' });
  assert.equal(moved.json.state.effective, 'produce');
  assert.equal(moved.json.tools.visible, 4);
  const manual = await call({ action: 'set', sessionId: 's1', mode: 'design', effective: 'produce' });
  assert.equal(manual.json.state.mode, 'design');
  assert.equal(manual.json.state.effective, 'design', 'the mode owns the phase when it is not auto');
});

test('the answer says which surface it is about, so the page never quotes tools it does not have', async () => {
  // 面板会话真的按模式裁 23 个工具；DSH 自己开的会话只有会话级工具，
  // 在那里显示「本轮发送 14 / 共 23」是在报它没有的东西。
  const native = harness({ scope: 'native' });
  const nativeAnswer = await native.call({ action: 'get', sessionId: 's1' });
  assert.equal(nativeAnswer.json.scope, 'native');
  const panel = harness({ scope: 'panel' });
  const panelAnswer = await panel.call({ action: 'get', sessionId: 's1' });
  assert.equal(panelAnswer.json.scope, 'panel');
  // 两种surface 都带同一份模式选项与工具预算，差别只在页面怎么念它
  assert.equal(panelAnswer.json.tools.total, 4);
  assert.equal(panelAnswer.json.options.length, 5);
});

test('the route refuses anything that is not a POST or has no session, and rejects a foreign peer', async () => {
  const { call } = harness();
  const get = await call({}, { method: 'GET' });
  assert.equal(get.status, 405);
  const anonymous = await call({ action: 'get' });
  assert.equal(anonymous.status, 400);
  assert.equal(anonymous.json.code, 'SESSION_REQUIRED');
  const foreign = await call({ action: 'get', sessionId: 's1' }, { peer: 'someone-else' });
  assert.equal(foreign.status, 403);
  const nonsense = await call({ action: 'dance', sessionId: 's1' });
  assert.equal(nonsense.status, 400);
});
