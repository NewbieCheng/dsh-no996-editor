// The injected page code, executed for real in a VM with a minimal browser
// surface. This is the layer below the React shell: `globalThis.openfilmNative`
// is the exact expression the proxy embeds, and its menu/prompt/terminal logic is
// what the official shell calls. No browser and no real model.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { officialFacadeSource } from '../src/official/official-facade.mjs';

const PROJECT = 'film123';
// Values cross the VM realm boundary, so their prototypes are not this realm's.
const plain = value => JSON.parse(JSON.stringify(value));

function createPage() {
  const calls = [];
  const events = [];
  let source = null;
  const modelValue = Buffer.from(JSON.stringify(['deepseek-official', 'deepseek-chat'])).toString('base64url');
  const invoke = async (channel, payload) => {
    calls.push({ channel, payload });
    if (channel === 'agent:models') {
      return {
        id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: modelValue,
        options: [{ name: 'DeepSeek / deepseek-chat', value: modelValue }, { name: 'DeepSeek / pro', value: Buffer.from(JSON.stringify(['deepseek-official', 'deepseek-v4-pro'])).toString('base64url') }],
      };
    }
    if (channel === 'agent:thinking') {
      return { id: 'thinking', name: 'Thinking', currentValue: 'high', options: [{ value: 'off', name: 'Off' }, { value: 'high', name: 'High' }] };
    }
    if (channel === 'agent:attach') {
      return { ok: true, sessionId: 'session-1', resumed: true, key: payload.key, usage: { used: 4096, size: 128000 } };
    }
    if (channel === 'agent:session') return { ok: true, sessionId: 'session-1', resumed: true };
    if (channel === 'agent:permission') {
      return { available: true, decided: true, remembered: 'danger-full-access', current: 'danger-full-access', names: [], fullAccess: 'danger-full-access', workspace: 'workspace-write' };
    }
    if (channel === 'agent:select-model' || channel === 'agent:select-thinking' || channel === 'agent:permission-set') return { ok: true };
    if (channel === 'agent:prompt') {
      setTimeout(() => {
        source.push({ key: payload.key, kind: 'update', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'hi' } } });
        source.push({ key: payload.key, kind: 'done', turnId: payload.turnId, ok: true, stopReason: 'end_turn' });
      }, 1);
      return { ok: true, stopReason: 'end_turn' };
    }
    return { ok: true };
  };

  class FakeEventSource {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.listeners = new Map();
      this.onmessage = null;
      this.onerror = null;
      source = this;
      setTimeout(() => {
        this.readyState = 1;
        for (const listener of this.listeners.get('ready') ?? []) listener();
      }, 0);
    }
    addEventListener(name, listener) {
      if (!this.listeners.has(name)) this.listeners.set(name, []);
      this.listeners.get(name).push(listener);
    }
    close() { this.readyState = 2; }
    push(value) { this.onmessage?.({ data: JSON.stringify(value) }); }
  }

  const context = vm.createContext({
    console, setTimeout, clearTimeout, Promise, JSON, Math, Date, Array, Object, String, Number, Error, Map, Set, RegExp,
    location: { pathname: '/projects/' + PROJECT },
    localStorage: { getItem: () => null, setItem: () => {} },
    dispatchEvent: () => {},
    CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    openfilmDesktop: { hello: async () => ({ project: { id: PROJECT, path: 'C:\\fake' } }) },
    EventSource: FakeEventSource,
    __invoke: invoke,
    __upload: async () => ({ ok: false }),
  });
  vm.runInContext(`globalThis.openfilmNative = ${officialFacadeSource}({ invoke: globalThis.__invoke, upload: globalThis.__upload });`, context);
  const native = context.openfilmNative;
  native.localAgents.onEvent(event => events.push(event));
  return { native, calls, events };
}

test('the embedded desktop contract answers the boot calls the 0.5 shell makes', () => {
  // 0.5 的 main bundle 在模块初始化时就读 zoomFactor()/zoomed()；缺一个就抛错，
  // #root 保持空白，最终表现为 BOOT_RENDER_TIMEOUT → IFRAME_SILENT_TIMEOUT。
  const { native } = createPage();
  assert.equal(typeof native.zoomFactor, 'function', 'zoomFactor is read at boot');
  assert.equal(typeof native.zoomed, 'function', 'zoomed is subscribed at boot');
  const factor = native.zoomFactor();
  assert.equal(typeof factor, 'number');
  assert.ok(factor > 0, 'a zoom factor of 0 would collapse the layout');
  assert.doesNotThrow(() => native.zoomed());
});

test('OpenFilm 0.4 can register its command listener without an OS link or a Host RPC', async () => {
  const { native, calls } = createPage();
  assert.equal(await native.takeLink(), null);
  const stop = native.onOpenLink(() => assert.fail('embedded shell must not receive OS protocol events'));
  assert.equal(typeof stop, 'function');
  stop();
  assert.deepEqual(calls, []);
});

test('the injected page code builds the three menu rows from the RPC layer', async () => {
  const page = createPage();
  const early = await page.native.localAgents.probe('deepseek', 'preview-model-val');
  assert.equal(early.ok, true);
  assert.deepEqual(plain(early.info.configOptions.map(option => option.id)), ['permission'], 'before attach, probe skips session-scoped model/thinking RPCs');

  const started = await page.native.localAgents.start('deepseek', 'C:\\fake', 'session-1', { projectId: PROJECT });
  assert.equal(started.ok, true);
  assert.ok(started.key.startsWith('dsh-'));
  assert.deepEqual(plain(started.info.configOptions.map(option => option.id)), ['model', 'thinking', 'permission']);
  assert.deepEqual(plain(started.info.usage), { used: 4096, size: 128000 });
  assert.ok(page.events.some(e => e.kind === 'update' && e.update?.sessionUpdate === 'usage_update' && e.update?.used === 4096));

  const probed = await page.native.localAgents.probe('deepseek', 'preview-model-val');
  assert.equal(probed.ok, true);
  assert.deepEqual(plain(probed.info.configOptions.map(option => option.id)), ['model', 'thinking', 'permission']);
  const probeModels = page.calls.findLast(call => call.channel === 'agent:models');
  const probeThinking = page.calls.findLast(call => call.channel === 'agent:thinking');
  assert.equal(probeModels?.payload?.model, 'preview-model-val');
  assert.equal(probeThinking?.payload?.model, 'preview-model-val');
  const permission = probed.info.configOptions.at(-1);
  assert.equal(permission.currentValue, 'danger-full-access');
  assert.deepEqual(plain(permission.options.map(option => option.value)), ['danger-full-access', 'workspace-write']);
  // The Host said this conversation continues: the shell must not show its
  // "could not open the previous session" hand-over.
  assert.equal(started.info.resumed, true);
  assert.equal(started.info.sessionId, 'session-1');
  const attach = page.calls.find(call => call.channel === 'agent:attach');
  assert.ok(attach, 'start must attach the page key before menus');
  assert.equal(attach.payload.key, started.key);

  // A reload asks to resume the conversation it already knows; the answer must
  // carry that same id, or the shell reports a failed resume every time.
  const reopened = await page.native.localAgents.start('deepseek', 'C:\\fake', 'conversation-1', { projectId: PROJECT });
  assert.equal(reopened.info.sessionId, 'conversation-1');
});

test('setOption returns refreshed configOptions so thinking tiers follow the model', async () => {
  const page = createPage();
  const started = await page.native.localAgents.start('deepseek', 'C:\\fake', 'session-1', { projectId: PROJECT });
  const modelValue = started.info.configOptions[0].options[1].value;
  const result = plain(await page.native.localAgents.setOption(started.key, 'model', modelValue));
  assert.equal(result.ok, true);
  assert.ok(Array.isArray(result.result?.configOptions));
  assert.deepEqual(result.result.configOptions.map(option => option.id), ['model', 'thinking', 'permission']);
});

test('the page sends a turn, forwards the chosen options and finishes on the terminal event', async () => {
  const page = createPage();
  const started = await page.native.localAgents.start('deepseek', 'C:\\fake', 'session-1', { projectId: PROJECT });
  const modelValue = started.info.configOptions[0].options[1].value;
  await page.native.localAgents.setOption(started.key, 'model', modelValue);
  await page.native.localAgents.setOption(started.key, 'thinking', 'off');
  await page.native.localAgents.setOption(started.key, 'permission', 'workspace-write');

  const sent = await page.native.localAgents.prompt(started.key, 'hello', { turnId: 'turn-1' });
  assert.deepEqual(plain(sent), { ok: true, stopReason: 'end_turn' });

  const channels = page.calls.map(call => call.channel);
  assert.ok(channels.includes('agent:select-model'));
  assert.ok(channels.includes('agent:select-thinking'));
  assert.ok(channels.includes('agent:permission-set'));
  const prompt = page.calls.find(call => call.channel === 'agent:prompt');
  assert.equal(prompt.payload.projectId, PROJECT);
  assert.equal(prompt.payload.key, started.key);
  assert.equal(prompt.payload.turnId, 'turn-1');
  assert.equal(prompt.payload.text, 'hello');

  const updates = page.events.filter(event => event.kind === 'update');
  const done = page.events.find(event => event.kind === 'done');
  assert.equal(updates.filter(event => event.update?.sessionUpdate === 'agent_message_chunk').length, 1);
  assert.equal(updates.filter(event => event.update?.sessionUpdate === 'usage_update').length, 1);
  assert.equal(done.turnId, 'turn-1');
  assert.equal(done.ok, true);
});

test('a prompt for a key this page never started is refused by name', async () => {
  const page = createPage();
  await assert.rejects(page.native.localAgents.prompt('dsh-unknown', 'hi', { turnId: 't' }), error => /unavailable/i.test(String(error.message)));
  assert.equal(page.calls.length, 0);
});
