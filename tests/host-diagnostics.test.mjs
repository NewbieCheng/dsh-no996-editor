import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createDiagnosticSnapshot } from '../src/host/diagnostic-snapshot.mjs';
import { createDiagLogsController } from '../src/studio/studio-controller/routes/diag-logs.mjs';
import { createDiagnosticsStore, fetchHostDiagnostics } from '../src/ui/host-diagnostics.mjs';
import { startStudioProxy } from '../src/studio/studio-proxy.mjs';

const entry = { ts: '2026-12-07T10:00:00Z', level: 'warn', layer: 'studio-upstream', traceId: 'ui-trace1234', code: 'PROJECT_READ_CANCELLED', projectId: 'proj1234', durationMs: 8012, detail: { phase: 'before-headers', upstreamHeadersMs: null, path: 'F:/private-name/film.html' }, summary: 'very private prompt', conversation: 'private-message', sessionDigest: 'private-session' };
async function serve(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return `http://127.0.0.1:${server.address().port}`;
}

test('diagnostics preserve typed media failures, frame waits and recovery without paths or arbitrary metadata', async () => {
  const items = [
    { channel: 'project:media', detail: { projectId: 'project1', phase: 'probe', mediaType: 'page', factor: 'media-rejected', path: 'private.html' } },
    { channel: 'project:preview', detail: { projectId: 'project1', phase: 'first-frame', durationMs: 15001 } },
    { channel: 'stream:events', layer: 'sse', detail: { attempts: 3 } },
    { channel: 'project:media', detail: { phase: 'private', mediaType: 'private', factor: 'private', projectId: 'private.html' } },
  ];
  const report = await createDiagnosticSnapshot({ list: () => ({ items }) });
  const [media, preview, stream] = report.entries;
  assert.deepEqual([media.projectId, media.phase, media.mediaType, media.factor], ['project1', 'probe', 'page', 'media-rejected']);
  assert.deepEqual([preview.projectId, preview.phase, preview.durationMs], ['project1', 'first-frame', 15001]);
  assert.equal(stream.attempts, 3);
  assert.doesNotMatch(JSON.stringify(report), /private/);
});

test('host logs store works without any project or iframe', () => {
  const store = createDiagnosticsStore();
  const renders = [];
  const stop = store.subscribe(() => renders.push(store.get()));
  store.open(); store.open(); store.close(); stop(); store.open();
  assert.deepEqual(renders, [true, false]);
});

test('host diagnostics report falls back to safe memory when disk read stalls', async () => {
  const report = await createDiagnosticSnapshot({ list: () => new Promise(() => {}), tail: () => [entry] }, { waitMs: 10, pluginVersion: '0.26.1' });
  assert.equal(report.source, 'memory');
  assert.equal(report.entries[0].traceId, 'ui-trace1234');
  assert.equal(report.entries[0].durationMs, 8012);
  assert.equal(report.entries[0].phase, 'before-headers');
  assert.doesNotMatch(JSON.stringify(report), /private|film\.html/);
});

test('independent snapshot route needs Host browser authentication, never calls Studio', async t => {
  const browser = { id: 'browser' };
  let route;
  let calls = 0;
  createDiagLogsController({
    ctx: { connection: { browserPeer: browser, admit: ({ headers }) => headers.cookie === 'owner=mock' ? { peer: browser } : { rejection: 403 } } },
    register: spec => { if (spec.path.endsWith('/logs')) route = spec; return () => {}; }, track: dispose => dispose,
    diagLog: { list: () => ({ items: [entry] }) }, runtime: { health: () => { calls++; throw Error('Studio not running'); } },
    pluginVersion: '0.26.1', openfilmVersion: '0.5.2',
  });
  const origin = await serve(t, (req, res) => route.handler(req, res));
  const call = (path, init) => fetch(origin + path, init);
  await assert.rejects(fetchHostDiagnostics({ fetchImpl: call }), { status: 403 });
  const report = await fetchHostDiagnostics({ fetchImpl: (path, init) => call(path, { ...init, headers: { ...init.headers, cookie: 'owner=mock' } }) });
  assert.equal(report.pluginVersion, '0.26.1');
  assert.equal(report.entries[0].phase, 'before-headers');
  assert.equal(calls, 0);
});

test('project read transport records a correlated cancel before upstream headers', async t => {
  let reached, closed;
  const arrived = new Promise(resolve => { reached = resolve; });
  const stopped = new Promise(resolve => { closed = resolve; });
  const editor = await serve(t, (req, res) => { res.once('close', closed); reached(req.url); });
  const film = await serve(t, (_, res) => res.end(''));
  const rows = [];
  const proxy = await startStudioProxy({
    upstream: { origin: editor, filmOrigin: film.replace('127.0.0.1', 'localhost'), key: 'a'.repeat(48) },
    authenticateBrowser: () => true, webOrigin: 'http://127.0.0.1:5999', listenPort: 0,
    diagLog: { record: row => rows.push(row) },
  });
  t.after(() => proxy.close());
  const controller = new AbortController();
  const response = fetch(`${proxy.bootstrapData().editorOrigin}/api/projects/proj1234`, {
    headers: { 'sec-fetch-site': 'same-origin', 'x-no996-trace-id': 'ui-trace1234' }, signal: controller.signal,
  });
  const rejected = assert.rejects(response, { name: 'AbortError' });
  assert.equal(await arrived, '/api/projects/proj1234');
  controller.abort();
  await rejected;
  await stopped;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].traceId, 'ui-trace1234');
  assert.equal(rows[0].projectId, 'proj1234');
  assert.equal(rows[0].code, 'PROJECT_READ_CANCELLED');
  assert.equal(rows[0].detail.phase, 'before-headers');
});
