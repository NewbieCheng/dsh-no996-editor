import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { projectHistory } from '../src/native/session/history.mjs';

test('native history preserves separate turns but ignores replayed message ids and uses turn timestamps', () => {
  const events = [];
  for (const start of [10000, 30000]) {
    const add = (type, ts, data) => events.push({ event: { type, ts, data, seq: events.length } });
    add('turn/start', start, {});
    add('user/message', start + 40, { source: { kind: 'user' }, content: 'again' });
    const message = { id: 'm', content: [{ type: 'text', text: 'A' }, { type: 'text', text: 'B' }] };
    add('assistant/message', start + 9300, { message });
    add('assistant/message', start + 9400, { message });
    add('turn/end', start + 9876, { stopReason: 'end_turn' });
  }
  const rows = projectHistory(events, 'project', 'session');
  assert.equal(rows.length, 2);
  for (const { turn, items } of rows) {
    assert.equal(Date.parse(turn.updatedAt) - Date.parse(turn.createdAt), 9876);
    assert.deepEqual(items.map(i => i.text), ['A', 'B']);
  }
});

const chat = resolve('.dev/native-v30/apps/desktop/chat');
test('live thought → text → both commits → history renders one answer', { skip: !existsSync(chat) }, async () => {
  const bundled = await build({
    stdin: { contents: `export {LocalAgentTurn} from './local-agent-run'; export {preferTranscript} from './agent-transcript';`, resolveDir: resolve(chat, 'src/lib') },
    bundle: true, write: false, format: 'cjs', platform: 'node', tsconfig: resolve(chat, 'tsconfig.json'),
    plugins: [{ name: 'isolate-host', setup(b) {
      b.onResolve({ filter: /app-bridge|desktop-bridge|chat-store|@\/i18n$/ }, () => ({ path: 'mock', namespace: 'host' }));
      b.onLoad({ filter: /.*/, namespace: 'host' }, () => ({ contents: 'module.exports={};' }));
    } }],
  });
  const mod = { exports: {} };
  new Function('module', bundled.outputFiles[0].text)(mod);
  const { LocalAgentTurn, preferTranscript } = mod.exports;
  const turn = new LocalAgentTurn('local:test', 'deepseek', 1);
  turn.streamDelta('a', 0, true, 'plan');
  turn.streamDelta('a', 1, false, 'partial');
  turn.streamDelta('a', 1, false, 'partial');
  assert.equal(turn.items[1].text, 'partial');
  for (const [kind, text] of [['thought', 'plan'], ['message', 'final']]) {
    turn.apply({ sessionUpdate: `agent_${kind}_chunk`, messageId: 'm', attempt: 'a', content: { type: 'text', text } });
  }
  assert.deepEqual(turn.items.map(i => i.text), ['plan', 'final']);
  const stored = [{ kind: 'text', text: 'final', id: 'msg-10-1', pending: false }];
  assert.deepEqual(preferTranscript(turn.items, stored), stored);
  assert.deepEqual(preferTranscript(stored, turn.items), stored);
});
