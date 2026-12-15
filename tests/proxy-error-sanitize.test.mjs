import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { startStudioProxy } from '../src/studio/studio-proxy.mjs';

const KEY = 'c'.repeat(48);

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

async function boot(handler, options = {}) {
  const editorUp = createServer(handler);
  const filmUp = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(''); });
  const editorPort = await listen(editorUp);
  const filmPort = await listen(filmUp);
  const previous = process.env.NO996_OPENFILM_EDITOR_PORT;
  process.env.NO996_OPENFILM_EDITOR_PORT = '0';
  const proxy = await startStudioProxy({
    upstream: { origin: `http://127.0.0.1:${editorPort}`, filmOrigin: `http://localhost:${filmPort}`, key: KEY },
    authenticateBrowser: () => true,
    webOrigin: 'http://127.0.0.1:5999',
    officialShell: true,
    officialRpc: async () => ({}),
    authorizeOfficialProject: async () => true,
    attachOfficialEvents: async () => {},
    ...options,
  });
  if (previous === undefined) delete process.env.NO996_OPENFILM_EDITOR_PORT;
  else process.env.NO996_OPENFILM_EDITOR_PORT = previous;
  return {
    origin: proxy.bootstrapData().editorOrigin,
    proxy,
    async close() {
      await proxy.close();
      await Promise.all([new Promise((r) => editorUp.close(r)), new Promise((r) => filmUp.close(r))]);
    },
  };
}

test('a raw child-process failure is replaced with a clear, non-retryable answer', async (t) => {
  const raw = JSON.stringify({ error: "Command failed: powershell.exe -NoProfile -NonInteractive -Command $ErrorActionPreference = 'Stop'" });
  const studio = await boot((req, res) => {
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
    res.end(raw);
  });
  t.after(() => studio.close());
  const response = await fetch(studio.origin + '/api/projects/abc123', {
    method: 'DELETE',
    headers: { 'sec-fetch-site': 'same-origin', origin: studio.origin },
  });
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.code, 'no996-command-failed');
  assert.match(body.error, /无法移入/);
  assert.doesNotMatch(JSON.stringify(body), /powershell|Command failed/);
});

test('the same-origin batch handler owns the request even when it answers slowly', async (t) => {
  const path = '/api/no996-openfilm/batch';
  let upstream = 0;
  let local = 0;
  const studio = await boot((req, res) => { upstream++; res.writeHead(404).end(); }, {
    pluginApi: { [path]: async (req, res) => {
      local++;
      let body = '';
      for await (const chunk of req) body += chunk;
      await new Promise(resolve => setTimeout(resolve, 25));
      res.writeHead(200).end(body);
    } },
  });
  t.after(() => studio.close());
  const headers = { 'sec-fetch-site': 'same-origin', origin: studio.origin };
  const reply = await fetch(studio.origin + path, { method: 'POST', headers, body: '{"action":"list"}' });
  assert.equal(reply.status, 200);
  assert.deepEqual(await reply.json(), { action: 'list' });
  const denied = await fetch(studio.origin + path, { method: 'POST', headers: { 'sec-fetch-site': 'cross-site', origin: 'https://example.invalid' }, body: '{}' });
  assert.equal(denied.status, 403);
  assert.equal(local, 1);
  assert.equal(upstream, 0);
});

test('an ordinary upstream error keeps its own message and status', async (t) => {
  const studio = await boot((req, res) => {
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'the disk is full' }));
  });
  t.after(() => studio.close());
  const response = await fetch(studio.origin + '/api/projects/abc123', {
    method: 'DELETE',
    headers: { 'sec-fetch-site': 'same-origin', origin: studio.origin },
  });
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'the disk is full' });
});

test('the project conversation is stopped before Studio is asked to delete', async (t) => {
  const order = [];
  const studio = await boot((req, res) => {
    order.push('upstream');
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end('{}');
  }, {
    beforeProjectDelete: async (id) => {
      order.push(`hook:${id}`);
      await new Promise((resolve) => setTimeout(resolve, 30));
    },
  });
  t.after(() => studio.close());
  const response = await fetch(studio.origin + '/api/projects/abc123', {
    method: 'DELETE',
    headers: { 'sec-fetch-site': 'same-origin', origin: studio.origin },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(order, ['hook:abc123', 'upstream']);
});

test('actionable recipe validation errors are scoped and do not expose raw exceptions', async (t) => {
  const studio = await boot(() => {}, { officialRpc: async (channel, payload) => {
    throw Object.assign(new Error('private path and token'), { code: payload.code });
  } });
  t.after(() => studio.close());
  const send = (channel, code) => fetch(studio.origin + '/__dsh/official-rpc', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: studio.origin, 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ channel, payload: { projectId: 'film123', code } }),
  });
  for (const code of ['RECIPE_TOO_MANY_SLOTS', 'RECIPE_PREVIEW_STALE', 'RECIPE_KIND']) {
    const response = await send('template:recipe-save', code);
    assert.equal(response.status, 422);
    const body = await response.text();
    assert.match(body, new RegExp('^' + code));
    assert.doesNotMatch(body, /private|token/);
  }
  assert.equal((await send('agent:prompt', 'RECIPE_TOO_MANY_SLOTS')).status, 503);
  assert.equal((await send('template:recipe-save', 'RECIPE_STORAGE_FAILURE')).status, 503);
});

test('binary motion upload is scoped, accepts more than the JSON cap and rejects duplicate or foreign submissions', async t => {
  let finish, entered;
  const received = new Promise(resolve => { entered = resolve; });
  const release = new Promise(resolve => { finish = resolve; });
  let calls = 0;
  const studio = await boot(() => {}, { officialRpc: async (channel, payload) => {
    calls++;
    entered();
    assert.equal(channel, 'template:local-import-motion');
    assert.ok(Buffer.isBuffer(payload.bytes));
    assert.equal(payload.bytes.length, 10 * 1024 * 1024);
    await release;
    return { id: 'template-id' };
  }, authorizeOfficialProject: () => { assert.fail('binary motion import does not receive a project scope'); } });
  t.after(() => { finish(); return studio.close(); });
  const send = (body, origin = studio.origin) => fetch(studio.origin + '/__dsh/official-rpc', {
    method: 'POST', headers: { origin, 'sec-fetch-site': 'same-origin', 'content-type': 'application/vnd.no996.motion' }, body,
  });
  assert.equal((await send(Buffer.from('x'), 'http://localhost:58000')).status, 403);
  const waiting = send(Buffer.alloc(10 * 1024 * 1024));
  await received;
  try {
    const duplicate = await send(Buffer.from('x'));
    assert.equal(duplicate.status, 409);
    assert.equal(await duplicate.text(), 'MOTION_IMPORT_BUSY');
  } finally { finish(); }
  assert.deepEqual(await (await waiting).json(), { id: 'template-id' });
  assert.equal((await send(Buffer.alloc(24 * 1024 * 1024 + 1))).status, 413);
  assert.equal(calls, 1);
});

test('cover context conflicts are actionable and stay scoped to the cover channel', async (t) => {
  const studio = await boot(() => {}, { officialRpc: async (_channel, payload) => {
    throw Object.assign(new Error('C:/private/secret'), { code: payload.code });
  } });
  t.after(() => studio.close());
  const send = (channel, code) => fetch(studio.origin + '/__dsh/official-rpc', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: studio.origin, 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ channel, payload: { projectId: 'film123', code } }),
  });
  for (const code of ['OFFICIAL_CHAT_COVER_CONTEXT_CHANGED', 'OFFICIAL_CHAT_COVER_SESSION_UNAVAILABLE']) {
    const response = await send('cover:authorize-draft', code);
    assert.equal(response.status, 409);
    const text = await response.text();
    assert.match(text, new RegExp('^' + code));
    assert.doesNotMatch(text, /private|secret/);
    assert.equal((await send('agent:prompt', code)).status, 503);
  }
});

test('a failed agent turn names the cause without leaking the exception', async (t) => {
  const studio = await boot(() => {}, {
    officialRpc: async (channel) => {
      if (channel === 'agent:prompt') {
        throw Object.assign(new Error('ACP_SPAWN: cannot find C:\\Users\\Administrator\\secret\\dsh.cmd'), { code: 'OFFICIAL_AGENT_FAILED' });
      }
      return {};
    },
  });
  t.after(() => studio.close());
  const response = await fetch(studio.origin + '/__dsh/official-rpc', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: studio.origin, 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ channel: 'agent:prompt', payload: { projectId: 'film123', key: 'k', turnId: 't', text: 'hi' } }),
  });
  assert.equal(response.status, 503);
  const body = await response.text();
  assert.match(body, /^OFFICIAL_AGENT_FAILED: 对话请求未能完成/);
  assert.match(body, /\(agent:prompt\)$/);
  assert.doesNotMatch(body, /ACP_SPAWN|secret|dsh\.cmd/);
});

test('a lost event stream names the page connection, not the child process', async (t) => {
  const studio = await boot(() => {}, {
    officialRpc: async (channel) => {
      if (channel === 'agent:prompt') {
        throw Object.assign(new Error('no live event stream'), { code: 'OFFICIAL_AGENT_STREAM_LOST' });
      }
      return {};
    },
  });
  t.after(() => studio.close());
  const response = await fetch(studio.origin + '/__dsh/official-rpc', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: studio.origin, 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ channel: 'agent:prompt', payload: { projectId: 'film123', key: 'k', turnId: 't', text: 'hi' } }),
  });
  assert.equal(response.status, 503);
  const body = await response.text();
  assert.match(body, /^OFFICIAL_AGENT_STREAM_LOST: 页面连接断了/);
  assert.doesNotMatch(body, /对话子进程出错了/);
});

test('an unrecognized failure keeps the code-only body', async (t) => {
  const studio = await boot(() => {}, {
    officialRpc: async () => { throw Object.assign(new Error('boom'), { code: 'OFFICIAL_AGENT_NEW_CASE' }); },
  });
  t.after(() => studio.close());
  const response = await fetch(studio.origin + '/__dsh/official-rpc', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: studio.origin, 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ channel: 'agent:models', payload: { projectId: 'film123' } }),
  });
  assert.equal(response.status, 503);
  const body = await response.text();
  assert.equal(body, 'OFFICIAL_AGENT_NEW_CASE (agent:models)');
});

test('template RPC receives its own proxy even after a different surface fails to listen', async (t) => {
  const dispatch = async (channel, payload, { proxy }) => {
    assert.equal(channel, 'template:create');
    return await proxy.createProject(payload.folder);
  };
  const host = await boot((req, res) => {
    assert.equal(req.url, '/api/projects');
    res.end(JSON.stringify({ project: { id: 'healthy123' } }));
  }, { officialRpc: dispatch });
  t.after(() => host.close());
  const entries = [];
  const previous = process.env.NO996_OPENFILM_EDITOR_PORT;
  process.env.NO996_OPENFILM_EDITOR_PORT = 'invalid';
  try {
    await assert.rejects(startStudioProxy({
      upstream: { origin: 'http://127.0.0.1:9', filmOrigin: 'http://localhost:9', key: KEY },
      webOrigin: 'dsh-app://app', desktop: true, authenticateBrowser: () => false,
      diagLog: { record: entry => entries.push(entry) }, officialRpc: dispatch,
    }), { code: 'STUDIO_PROXY_LISTEN_FAILED' });
  } finally {
    if (previous === undefined) delete process.env.NO996_OPENFILM_EDITOR_PORT;
    else process.env.NO996_OPENFILM_EDITOR_PORT = previous;
  }
  assert.equal(entries[0].detail.systemCode, 'ERR_SOCKET_BAD_PORT');
  assert.equal(entries[0].detail.listener, 'editor');
  const response = await fetch(host.origin + '/__dsh/official-rpc', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: host.origin, 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ channel: 'template:create', payload: { folder: '/mock/project' } }),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).id, 'healthy123');
});
