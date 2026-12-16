import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createEditingRuntimeWorker } from '../src/editing-runtime/worker.mjs';
import { createEditingWorkerStudioBridge } from '../src/editing-runtime/route-bridge.mjs';
import { createEditingWorkerUpstream } from '../src/editing-runtime/upstream.mjs';
import { startStudioProxy } from '../src/studio/studio-proxy.mjs';

async function listen(handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, origin: `http://127.0.0.1:${server.address().port}`, port: server.address().port };
}

test('worker upstream rewrites only its own origins, keeps worker cookie internal, and fails closed', async t => {
  let cookieSeen = '';
  let originSeen = '';
  let keySeen = '';
  const worker = await listen((req, res) => {
    cookieSeen = req.headers.cookie;
    originSeen = req.headers.origin;
    keySeen = req.headers['x-studio-key'];
    if (req.url === '/api/projects') {
      res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': 'worker-only=secret; Path=/' });
      res.end(JSON.stringify({ editor: worker.origin, pages: worker.origin, web: 'http://127.0.0.1:41003', cookie: 'never returned' }));
      return;
    }
    res.writeHead(404).end();
  });
  t.after(() => worker.server.close());
  let cookie = 'dsh_worker=private-cookie';
  const fakeBridge = {
    async connection() { return { generation: 1, cookie, studioOrigin: worker.origin, webOrigin: 'http://127.0.0.1:41003' }; },
    reconnect() { return this.connection(); },
  };
  // Health advertises the actual pages origin on a separate listener; use a
  // small loopback server on the worker origin only for this rewrite unit.
  const originalFetch = globalThis.fetch;
  const tunnel = createEditingWorkerUpstream({
    bridge: fakeBridge,
    fetchImpl: async () => ({ ok: true, async json() { return { pagesOrigin: worker.origin }; } }),
  });
  t.after(() => { globalThis.fetch = originalFetch; });
  await tunnel.start();
  t.after(() => tunnel.close());
  assert.match(tunnel.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.match(tunnel.filmOrigin, /^http:\/\/localhost:\d+$/);
  tunnel.setPublicOrigins({ editorOrigin: 'http://127.0.0.1:42001', filmOrigin: 'http://localhost:42002', webOrigin: 'http://127.0.0.1:42003' });
  const wrong = await fetch(`${tunnel.origin}/api/projects`, { headers: { 'x-studio-key': '0'.repeat(48) } });
  assert.equal(wrong.status, 403);
  const reply = await fetch(`${tunnel.origin}/api/projects`, { headers: { 'x-studio-key': tunnel.key, cookie: 'browser-cookie=must-not-forward' } });
  assert.equal(reply.status, 200);
  assert.equal(cookieSeen, 'dsh_worker=private-cookie');
  assert.equal(originSeen, worker.origin);
  assert.equal(keySeen, undefined);
  assert.equal(reply.headers.get('set-cookie'), null);
  assert.deepEqual(await reply.json(), {
    editor: 'http://127.0.0.1:42001', pages: 'http://127.0.0.1:42001', web: 'http://127.0.0.1:42003', cookie: 'never returned',
  });
  cookie = '';
  const broken = createEditingWorkerUpstream({ bridge: { async connection() { throw Object.assign(new Error('secret worker stderr'), { code: 'EDITING_WORKER_EXITED' }); } } });
  await broken.start();
  t.after(() => broken.close());
  const unavailable = await fetch(`${broken.origin}/api/projects`, { headers: { 'x-studio-key': broken.key } });
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { code: 'EDITING_WORKER_UNAVAILABLE' });
});

test('real official worker serves original Studio HTML, assets, RPC and project state through A proxy and tunnel', async t => {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-editing-proxy-'));
  const worker = createEditingRuntimeWorker({ root, startTimeoutMs: 60000 });
  const bridge = createEditingWorkerStudioBridge({
    acquireWorker: async () => {
      const ready = await worker.start();
      return { url: ready.webUrl || `${ready.webOrigin}/?token=${ready.token}` };
    },
  });
  const tunnel = createEditingWorkerUpstream({ bridge });
  let proxy;
  t.after(async () => {
    await proxy?.close?.().catch(() => {});
    await tunnel.close().catch(() => {});
    await worker.stop('upstream-test-complete').catch(() => {});
    await rm(root, { recursive: true, force: true, maxRetries: 30, retryDelay: 200 }).catch(() => {});
  });
  await tunnel.start();
  proxy = await startStudioProxy({
    upstream: tunnel,
    authenticateBrowser: () => true,
    webOrigin: 'http://127.0.0.1:16490',
    listenPort: 0,
    officialShell: true,
    officialRpc: (channel, payload) => bridge.rpc(channel, payload),
    authorizeOfficialProject: async () => true,
    attachOfficialEvents: ({ projectId, req, res }) => bridge.events({ projectId, req, res }),
    log: { write() {}, info() {}, warn() {}, error() {} },
  });
  const workerConnection = await bridge.connection();
  // A's public origin is the proxy for the same listener; the tunnel rewrites
  // worker-private origins directly to it and to A's DSH web origin.
  tunnel.setPublicOrigins({ editorOrigin: proxy.editorOrigin, filmOrigin: proxy.filmOrigin, webOrigin: 'http://127.0.0.1:16490' });

  // The browser-facing page comes from the worker's original Studio, through
  // A's existing proxy and injections. No worker origin leaks to the page.
  const pageReply = await fetch(`${proxy.editorOrigin}/`, { headers: { accept: 'text/html', 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'none' } });
  assert.equal(pageReply.status, 200);
  assert.match(pageReply.headers.get('content-type') || '', /^text\/html/);
  const html = await pageReply.text();
  assert.equal(html.includes(workerConnection.studioOrigin), false, 'worker Studio origin must not reach browser HTML');
  assert.equal(html.includes(workerConnection.webOrigin), false, 'worker Web origin must not reach browser HTML');
  assert.equal(html.includes('http://127.0.0.1:16490'), true);
  assert.equal(html.includes('__no996Diag'), true);
  assert.ok(html.length > 100_000);
  // A real static asset referenced by the served page must also come back from
  // the worker through the same A proxy, not as a missing/forbidden route.
  const assetMatch = html.match(/(?:src|href)="([^"#]+\.(?:js|css)(?:\?[^"]*)?)"/);
  assert.ok(assetMatch, 'original Studio HTML should reference a JS/CSS asset');
  const assetUrl = new URL(assetMatch[1], proxy.editorOrigin);
  assert.equal(assetUrl.origin, proxy.editorOrigin, 'asset URL should stay on A public origin');
  const assetReply = await fetch(assetUrl, { headers: { accept: '*/*', 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': assetUrl.pathname.endsWith('.js') ? 'script' : 'style', referer: `${proxy.editorOrigin}/` } });
  assert.equal(assetReply.status, 200);
  assert.ok((await assetReply.arrayBuffer()).byteLength > 0);
  const headers = { origin: proxy.editorOrigin, accept: 'application/json', 'sec-fetch-site': 'same-origin' };
  const catalog = await (await fetch(`${proxy.editorOrigin}/api/plugins`, { headers })).json();
  const cut = catalog.plugins.find(item => item.id === 'cut');
  assert.ok(cut?.element, 'cut editor module must be advertised');
  const moduleUrl = new URL(cut.element);
  assert.ok(workerConnection.pluginOrigin && moduleUrl.origin !== workerConnection.pluginOrigin);
  assert.match(moduleUrl.pathname, /^\/s\/[\w-]+\/ui\.js$/);
  const script = await fetch(moduleUrl, { headers: { origin: proxy.editorOrigin, 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'script' } });
  assert.equal(script.status, 200, 'dynamic module must accept the public editor Origin');
  assert.equal(script.headers.get('access-control-allow-origin'), proxy.editorOrigin);
  assert.match(script.headers.get('content-type'), /javascript/);
  assert.ok((await script.text()).length > 0);
  assert.equal((await fetch(moduleUrl, { headers: { origin: 'https://untrusted.example' } })).status, 403);
  const before = await fetch(`${proxy.editorOrigin}/api/projects`, { headers });
  assert.equal(before.status, 200);
  assert.deepEqual((await before.json()).projects, []);

  // The original UI's post-create call to A official-rpc is forwarded to the
  // same worker; the resulting project belongs to worker state and is listed
  // by the original Studio API served through A's proxy.
  const rpcReply = await fetch(`${proxy.editorOrigin}/__dsh/official-rpc`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ channel: 'project:create-blank', payload: { ratio: '16:9', seconds: 30, language: '中文' } }),
  });
  assert.equal(rpcReply.status, 200);
  const created = await rpcReply.json();
  assert.match(created.projectId, /^[A-Za-z0-9_-]{6,40}$/);
  assert.ok(resolve(created.path).toLowerCase().startsWith(resolve(root, 'home').toLowerCase() + '\\'), 'project folder must stay under worker home');
  const after = await fetch(`${proxy.editorOrigin}/api/projects`, { headers });
  assert.equal(after.status, 200);
  const listed = (await after.json()).projects;
  assert.deepEqual(listed.map(item => item.id), [created.projectId]);
  if (process.env.NO996_TEST_CHROME) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.NO996_TEST_CHROME });
    try {
      const page = await browser.newPage();
      await page.goto(`${proxy.editorOrigin}/`, { waitUntil: 'domcontentloaded' });
      assert.equal(await page.evaluate(async url => typeof (await import(url)).default, moduleUrl.href), 'function');
      assert.equal(await page.getByText('这个编辑器的程序没有启动起来').count(), 0);
    } finally { await browser.close(); }
  }
  const registry = JSON.parse(await readFile(join(root, 'openfilm-home', 'studio.json'), 'utf8'));
  assert.equal(JSON.stringify(registry).includes(created.projectId), true);
  // Its SSE endpoint through A's official route is bound to the worker too.
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 1500);
  try {
    const events = await fetch(`${proxy.editorOrigin}/__dsh/official-events?projectId=${encodeURIComponent(created.projectId)}`, {
      headers: { origin: proxy.editorOrigin, accept: 'text/event-stream', 'sec-fetch-site': 'same-origin' }, signal: abort.signal,
    });
    assert.equal(events.status, 200);
    assert.match(events.headers.get('content-type') || '', /^text\/event-stream/);
    await events.body?.cancel?.().catch(() => {});
  } catch (error) {
    // Waiting for the first event may be aborted by the short controller; that
    // is expected only after the stream was accepted, never a failed route.
    assert.equal(error?.name, 'AbortError', `SSE route failed before headers: ${error}`);
  } finally { clearTimeout(timer); }
  // Raw WebSocket upgrade through A's authenticated proxy and the tunnel. The
  // worker must accept the forwarded handshake with the same nonce.
  const ws = await new Promise((resolveWs, rejectWs) => {
    const nonce = randomBytes(16).toString('base64');
    const req = httpRequest({ hostname: '127.0.0.1', port: proxy.editorOrigin ? Number(new URL(proxy.editorOrigin).port) : 0, path: '/api/events',
      headers: { connection: 'Upgrade', upgrade: 'websocket', origin: proxy.editorOrigin, 'sec-websocket-version': '13', 'sec-websocket-key': nonce } });
    const timeout = setTimeout(() => { req.destroy(); rejectWs(new Error('WebSocket upgrade timed out')); }, 5000);
    req.on('upgrade', (response, socket) => { clearTimeout(timeout); socket.destroy(); resolveWs(response); });
    req.on('response', response => { clearTimeout(timeout); response.resume(); rejectWs(new Error(`WebSocket refused: ${response.statusCode}`)); });
    req.on('error', error => { clearTimeout(timeout); rejectWs(error); });
    req.end();
  });
  assert.equal(ws.statusCode, 101);
  assert.match(ws.headers['sec-websocket-accept'] || '', /^[A-Za-z0-9+/]{27}=$/);
});
