import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createEditingWorkerStudioBridge } from '../src/editing-runtime/route-bridge.mjs';

async function listen(handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

test('worker route exchanges its token for worker cookies, discovers its Studio and relays RPC/SSE without leaking origin', async t => {
  let studioOrigin = '';
  const seen = [];
  const studio = await listen((req, res) => {
    seen.push({ kind: 'studio', method: req.method, url: req.url, cookie: req.headers.cookie, origin: req.headers.origin });
    if (req.url === '/__dsh/official-rpc') {
      let body = ''; req.on('data', c => body += c); req.on('end', () => {
        assert.equal(req.headers.cookie, 'dsh_worker=w1');
        assert.equal(req.headers.origin, studioOrigin);
        res.end(JSON.stringify({ echoed: JSON.parse(body), observedBy: 'worker' }));
      }); return;
    }
    if (req.url.startsWith('/__dsh/official-events?projectId=project-123')) {
      assert.equal(req.headers.cookie, 'dsh_worker=w1'); res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('data: {"type":"one"}\n\n'); res.end('data: {"type":"two"}\n\n'); return;
    }
    res.writeHead(404).end();
  });
  studioOrigin = studio.origin;
  t.after(() => studio.server.close());
  const host = await listen((req, res) => {
    seen.push({ kind: 'host', method: req.method, url: req.url, cookie: req.headers.cookie });
    if (req.url === '/?token=one-time-secret') { res.writeHead(302, { location: '/console', 'set-cookie': ['dsh_worker=w1; Path=/; HttpOnly'] }); res.end(); return; }
    if (req.url === '/console') { assert.equal(req.headers.cookie, 'dsh_worker=w1'); res.end('<html>worker</html>'); return; }
    if (req.url === '/api/no996-openfilm/bootstrap') {
      assert.equal(req.method, 'POST'); assert.equal(req.headers.cookie, 'dsh_worker=w1'); assert.equal(req.headers.origin, host.origin);
      res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ editorOrigin: studioOrigin, mode: 'official', webOrigin: host.origin })); return;
    }
    res.writeHead(404).end();
  });
  t.after(() => host.server.close());
  let acquired = 0;
  const bridge = createEditingWorkerStudioBridge({ acquireWorker: async () => { acquired += 1; return { url: `${host.origin}/?token=one-time-secret` }; } });
  const answer = await bridge.rpc('agent:session', { projectId: 'project-123' });
  assert.deepEqual(answer, { echoed: { channel: 'agent:session', payload: { projectId: 'project-123' } }, observedBy: 'worker' });
  assert.equal(acquired, 1); assert.equal(bridge.connected, true);
  const chunks = [];
  const response = { destroyed: false, writableEnded: false, writeHead(status, headers) { this.status = status; this.headers = headers; }, write(chunk) { chunks.push(Buffer.from(chunk)); return true; }, end() { this.writableEnded = true; }, once() {} };
  await bridge.events({ projectId: 'project-123', req: { url: '/__dsh/official-events?projectId=project-123&afterSeq=4' }, res: response });
  assert.equal(response.status, 200); assert.equal(response.headers['cache-control'], 'no-cache, no-transform');
  assert.equal(Buffer.concat(chunks).toString(), 'data: {"type":"one"}\n\ndata: {"type":"two"}\n\n');
  assert.equal(seen.filter(item => item.kind === 'studio').length, 2);
  assert.equal(seen.filter(item => item.kind === 'host' && item.url === '/api/no996-openfilm/bootstrap').length, 1);
});

test('worker RPC re-authenticates once after 403 but never falls back to a local service', async t => {
  let version = 1; let rpcCalls = 0; let acquires = 0; let studioOrigin = '';
  const studio = await listen((req, res) => {
    if (req.url === '/__dsh/official-rpc') {
      rpcCalls += 1;
      if (req.headers.cookie !== `dsh_worker=w${version}`) { res.writeHead(403).end(); return; }
      res.end(JSON.stringify({ version })); return;
    }
    res.writeHead(404).end();
  });
  t.after(() => studio.server.close()); studioOrigin = studio.origin;
  const host = await listen((req, res) => {
    if (req.url.startsWith('/?token=token-')) { const v = req.url.endsWith('2') ? 'w2' : 'w1'; res.writeHead(302, { location: '/console', 'set-cookie': `dsh_worker=${v}; Path=/` }); res.end(); return; }
    if (req.url === '/console') { res.end('ok'); return; }
    if (req.url === '/api/no996-openfilm/bootstrap') { res.end(JSON.stringify({ editorOrigin: studioOrigin, mode: 'official', webOrigin: host.origin })); return; }
    res.writeHead(404).end();
  });
  t.after(() => host.server.close());
  const bridge = createEditingWorkerStudioBridge({ acquireWorker: async () => { acquires += 1; return { url: `${host.origin}/?token=token-${acquires}` }; } });
  assert.deepEqual(await bridge.rpc('agent:session', {}), { version: 1 });
  version = 2; // Worker restarted and invalidated the old cookie.
  assert.deepEqual(await bridge.rpc('agent:session', {}), { version: 2 });
  assert.equal(acquires, 2); assert.equal(rpcCalls, 3);
  version = 3; // A new mismatch forces the single retry to fail, not loop or use A.
  await assert.rejects(bridge.rpc('agent:session', {}), error => error.code === 'EDITING_WORKER_RPC_FAILED' && error.upstreamStatus === 403);
  assert.equal(rpcCalls, 5);
});

test('worker bridge refuses non-loopback descriptors and missing workers without local fallback', async () => {
  const remote = createEditingWorkerStudioBridge({ acquireWorker: async () => ({ url: 'http://192.168.1.5:1234/?token=x' }) });
  await assert.rejects(remote.rpc('agent:session', {}), error => error.code === 'EDITING_WORKER_UNAVAILABLE');
  const absent = createEditingWorkerStudioBridge({ acquireWorker: async () => { throw new Error('spawn failed'); } });
  await assert.rejects(absent.rpc('agent:session', {}), error => error.code === 'EDITING_WORKER_UNAVAILABLE');
});
