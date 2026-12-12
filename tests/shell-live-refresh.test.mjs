import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { transformSync } from 'esbuild';

const read = path => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');
const series = JSON.parse(read('patches/series.json'));
const patchBySource = source => {
  const entry = series.patches.find(item => item.source === source);
  assert.ok(entry, `missing patch entry in series.json for ${source}`);
  return read(`patches/${entry.file}`);
};
const app = patchBySource('apps/desktop/chat/src/App.tsx');
const store = patchBySource('apps/desktop/chat/src/lib/chat-store.ts');

test('the chat page re-reads the conversation list while it is open', () => {
  assert.match(app, /\+import \{[^}]*\brefreshChatSessions\b[^}]*\} from '(?:@|\.)\/lib\/chat-store'/);
  assert.match(app, /\+    const timer = window\.setInterval\(check, 4000\);/);
  assert.match(app, /\+    document\.addEventListener\('visibilitychange', check\);/);
});

test('a missing or archived summary cannot enable the composer or select another session', () => {
  assert.ok(app.includes('summary && !summary.unavailable && !summary.archived'));
  assert.ok(app.includes('const summary = sessions.find(s => s.id === sessionId)'));
});

test('a stale native list response never replaces a newer result or embeds its turns', async () => {
  const first = Promise.withResolvers();
  let calls = 0;
  const fixture = requestFixture(() => ++calls === 1 ? first.promise : Promise.resolve({ sessions: [original] }));
  const stale = fixture.refresh();
  assert.equal(await fixture.refresh(), true);
  first.resolve({ sessions: [recent], turns: [{ private: true }] });
  assert.equal(await stale, false);
  assert.equal(await fixture.refresh(), false);
  assert.deepEqual(fixture.chat.sessions, [original]);
  assert.deepEqual(fixture.chat.turns, []);
});

test('an archive change elsewhere reaches the open page at once, not on the next poll', () => {
  assert.match(app, /no996-openfilm:sessions-changed/);
  assert.match(app, /addEventListener\('no996-openfilm:sessions-changed', onDeleted\)/);
  assert.match(app, /removeEventListener\('no996-openfilm:sessions-changed', onDeleted\)/);
});

// Exercise the executable function from the pinned source patch so the test
// also runs in CI without the ignored upstream checkout.
function requestFixture(load) {
  const start = store.indexOf('+export async function refreshChatSessions');
  const end = store.indexOf('\n }', store.indexOf('+export async function readRequestedConversation'));
  assert.ok(start >= 0 && end > start);
  const ts = store.slice(start, end + 3).split('\n').filter(line => !line.startsWith('-'))
    .map(line => line.slice(1)).join('\n').replace(/^export /gm, '');
  const chat = { sessions: [recent], turns: [], last: 'last' };
  const execute = new Function('app', 'readFor', 'record', 'revisions',
    transformSync(ts, { loader: 'ts' }).code + '\nreturn { refreshChatSessions, readRequestedConversation };');
  const api = execute({ chat: { load } }, new Map([['/film', 'project1']]), () => chat, new WeakMap());
  return { chat, refresh: () => api.refreshChatSessions('/film'),
    select: (id, current = () => true) => api.readRequestedConversation('/film', 'project1', id, current) };
}

const recent = { id: 'last' };
const original = { id: 'chosen', agentSessions: { deepseek: 'provider-id' } };
const keptTurn = (id, sessionId) => ({ turn: { id, sessionId }, items: [] });

test('a cold explicit handoff selects only its own summary, never the remembered last chat', async () => {

  const { chat, select } = requestFixture(async () => ({
    sessions: [recent, original], last: recent.id,
    turns: [keptTurn('last-turn', recent.id), keptTurn('chosen-turn', original.id)],
  }));
  assert.equal(await select('chosen'), 'ready');
  assert.deepEqual(chat.sessions.at(-1), original);
  assert.deepEqual(chat.turns, [], 'history is loaded separately');
});

test('missing, archived, unavailable, and late history cannot substitute another chat', async () => {
  let resolve;
  const deferred = new Promise(done => { resolve = done; });
  let live = true;
  const late = requestFixture(() => deferred);
  const earlier = late.select('chosen', () => live);
  live = false;
  resolve({ sessions: [original], turns: [keptTurn('chosen-turn', 'chosen')] });
  assert.equal(await earlier, 'superseded');
  assert.deepEqual(late.chat.turns, []);
  assert.equal(await requestFixture(async () => ({ sessions: [recent], last: recent.id })).select('chosen'), 'missing');
  assert.equal(await requestFixture(async () => ({ sessions: [{ ...original, archived: true }] })).select('chosen'), 'archived');
  await assert.rejects(requestFixture(async () => { throw new Error('offline'); }).select('chosen'), /offline/);
});

test('explicit handoff suppresses the last conversation and the composer until resolved', () => {
  assert.match(app, /if \(requestedForProject\(\)\) return ''/);
  assert.match(app, /const sessionId = requested \? '' : selectedSessionId/);
  assert.ok(app.includes('const canSend = followUpFilled && chatRestored && online && !running.has(sessionId)'));
  assert.match(app, /data-no996-editing-request/);
});
