#!/usr/bin/env node
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from 'node:net';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zstdDecompressSync } from 'node:zlib';
import { createEditingRuntimeWorker } from './worker.mjs';
import { createEditingWorkerStudioBridge } from './route-bridge.mjs';

/**
 * Real proof that the original Studio's native agent conversation belongs only
 * to the official worker process.
 *
 * No real provider or user key is involved. A loopback server implements the
 * two responses the official DeepSeek Messages stream parser consumes; the
 * worker's own disposable profile opts its llm-deepseek row into a fake value
 * name present only in this test subprocess environment. The test drives the
 * original official-rpc channels (chat:create, agent:prompt, agent:session),
 * observes both turns in the worker's zstd native session and projection cache,
 * restarts the worker for turn two, and checks A's storage paths for leaks.
 */

const REPLY_ONE = '模拟回复甲：剪辑会话只在独立运行时';
const REPLY_TWO = '续聊模拟回复乙：恢复后仍在独立运行时';
const TURN_ONE = '你好，请只回复模拟文本';
const TURN_TWO = '第二轮续聊：继续沿同一会话回答';
const FAKE_VALUE = 'disposable-local-mock-not-a-credential';

function waitFor(ms) { return new Promise(resolveWait => setTimeout(resolveWait, ms)); }

async function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

function startMockMessages() {
  const calls = [];
  const sse = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const server = http.createServer(async (request, response) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    let body = {};
    try { body = JSON.parse(raw || '{}'); } catch { /* recorded as malformed below */ }
    const priorAssistant = (Array.isArray(body.messages) ? body.messages : [])
      .filter(message => message?.role === 'assistant')
      .map(message => JSON.stringify(message.content)).join(' ');
    const reply = priorAssistant.includes('模拟回复甲') ? REPLY_TWO : REPLY_ONE;
    calls.push({
      url: request.url,
      method: request.method,
      apiKey: request.headers['x-api-key'],
      model: body.model,
      priorAssistant: priorAssistant.slice(0, 500),
      hasSecondPrompt: raw.includes('第二轮续聊'),
    });
    if (request.url !== '/anthropic/v1/messages') { response.writeHead(404); response.end('mock only serves /anthropic/v1/messages'); return; }
    const text = reply;
    const events = [
      ['message_start', { type: 'message_start', message: { id: `msg_mock_${calls.length}`, type: 'message', role: 'assistant', model: body.model || 'deepseek-flash', content: [], stop_reason: null, usage: { input_tokens: 12, output_tokens: 0 } } }],
      ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
      ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }],
      ['content_block_stop', { type: 'content_block_stop', index: 0 }],
      ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 10 } }],
      ['message_stop', { type: 'message_stop' }],
    ];
    response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    for (const [event, data] of events) response.write(sse(event, data));
    response.end();
  });
  return { server, calls };
}

async function decodeZstdFrames(path) {
  const bytes = await readFile(path);
  let offset = 0;
  let output = '';
  while (offset + 4 <= bytes.length) {
    if (bytes.readUInt32LE(offset) !== 0xFD2FB528) break;
    let next = -1;
    for (let end = offset + 5; end <= bytes.length; end += 1) {
      try {
        const part = zstdDecompressSync(bytes.subarray(offset, end));
        if (part.length) { output += part.toString('utf8'); next = end; break; }
      } catch { /* incomplete zstd frame; extend boundary */ }
    }
    if (next < 0) break;
    offset = next;
  }
  return { bytes: bytes.length, output };
}

async function snapshotDsh(dshHome) {
  const paths = [];
  async function walk(path) {
    let metadata;
    try { metadata = await stat(path); } catch { return; }
    if (metadata.isDirectory()) {
      for (const entry of await readdir(path)) await walk(join(path, entry));
    } else paths.push(path.slice(dshHome.length + 1));
  }
  for (const top of ['sessions', 'storages/session_projcache', 'storages/workspace.json', 'no996-openfilm']) await walk(join(dshHome, top));
  return paths;
}

async function pollProjection(path, expected, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await readFile(path, 'utf8')).includes(expected)) return;
    } catch { /* file not created yet */ }
    await waitFor(120);
  }
  throw new Error('worker projection did not persist the expected mock response');
}

export async function runEditingSessionIsolationSmoke({ actualDshHome = process.env.DSH_HOME || join(homedir(), '.dsh') } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-editing-session-proof-'));
  const mock = startMockMessages();
  const mockPort = await freePort();
  const evidence = { root };
  let worker = null;
  let preparation = null;
  const aBefore = await snapshotDsh(actualDshHome);
  try {
    await new Promise((resolveListen, reject) => { mock.server.once('error', reject); mock.server.listen(mockPort, '127.0.0.1', resolveListen); });
    const mockUrl = `http://127.0.0.1:${mockPort}/anthropic`;
    const env = { ...process.env, DEEPSEEK_BASE_URL: mockUrl, MOCK_VALUE: FAKE_VALUE };
    // First launch creates the worker's private official profile. Only that
    // disposable profile is patched; A's profile and credentials are untouched.
    preparation = createEditingRuntimeWorker({ root, env, startTimeoutMs: 60000 });
    await preparation.start();
    await preparation.stop('session-proof-prepared');
    preparation = null;
    const patchPath = join(root, 'dsh-home', 'profiles', 'web', 'cordis.patch.yml');
    await writeFile(patchPath, '- id: llm-deepseek\n  config:\n    apiKeyEnv: MOCK_VALUE\n');

    worker = createEditingRuntimeWorker({ root, env, startTimeoutMs: 60000 });
    const ready1 = await worker.start();
    evidence.process1 = ready1.pid;
    evidence.web1 = ready1.webOrigin;
    evidence.studio1 = ready1.studioOrigin;
    const bridge = createEditingWorkerStudioBridge({ acquireWorker: async () => ({ url: ready1.webUrl }) });
    evidence.version = (await bridge.rpc('client:version', {})).version;
    const created = await bridge.rpc('project:create-blank', { ratio: '16:9', seconds: 30, language: '中文' });
    evidence.projectId = created.projectId;
    evidence.projectPath = created.path;
    assert.ok(resolve(created.path).toLowerCase().startsWith(resolve(root, 'home').toLowerCase() + '\\'));
    const createdSession = await bridge.rpc('chat:create', { projectId: created.projectId, draft: 'draft-session-proof' });
    evidence.sessionId = createdSession.id;
    assert.match(createdSession.id, /^session-[\w-]+$/);
    const accepted1 = await bridge.rpc('agent:prompt', {
      projectId: created.projectId, conversation: createdSession.id, key: 'session-proof-key-1', turnId: 'session-proof-turn-1', text: TURN_ONE,
      meta: { turnId: 'session-proof-turn-1', projectId: created.projectId, projectTitle: '隔离探针', turnNo: 1, startedAt: Date.now() },
    });
    evidence.accepted1 = accepted1.accepted === true;
    assert.equal(accepted1.accepted, true);
    const projection = join(root, 'dsh-home', 'storages', 'session_projcache', 'sessions', `${createdSession.id}.json`);
    await pollProjection(projection, REPLY_ONE);
    const firstCalls = mock.calls.length;
    evidence.firstMockCalls = firstCalls;
    assert.ok(firstCalls >= 1);
    assert.ok(mock.calls.every(call => call.url === '/anthropic/v1/messages' && call.apiKey === FAKE_VALUE));
    evidence.firstCache = JSON.parse(await readFile(projection, 'utf8')).record.rows.turnOutline.val.turns;
    assert.equal(evidence.firstCache[0].prompt, TURN_ONE);
    assert.equal(evidence.firstCache[0].response, REPLY_ONE);
    const stopped1 = await worker.stop('session-proof-first-worker-stop');
    evidence.stopped1 = stopped1.wasReady;
    worker = null;

    // Fresh official process, same worker-owned DSH_HOME. Only the worker gets
    // the mock endpoint; the resumed turn must carry the first reply as history.
    worker = createEditingRuntimeWorker({ root, env, startTimeoutMs: 60000 });
    const ready2 = await worker.start();
    evidence.process2 = ready2.pid;
    assert.notEqual(ready2.pid, ready1.pid);
    const resumedBridge = createEditingWorkerStudioBridge({ acquireWorker: async () => ({ url: ready2.webUrl }) });
    const accepted2 = await resumedBridge.rpc('agent:prompt', {
      projectId: created.projectId, conversation: createdSession.id, key: 'session-proof-key-2', turnId: 'session-proof-turn-2', text: TURN_TWO,
      meta: { turnId: 'session-proof-turn-2', projectId: created.projectId, projectTitle: '隔离探针', turnNo: 2, startedAt: Date.now() },
    });
    evidence.accepted2 = accepted2.accepted === true;
    assert.equal(accepted2.accepted, true);
    await pollProjection(projection, REPLY_TWO);
    const resumedState = await resumedBridge.rpc('agent:session', { projectId: created.projectId, conversation: createdSession.id });
    evidence.resumedSessionId = resumedState.sessionId;
    evidence.resumed = resumedState.resumed === true;
    assert.equal(resumedState.sessionId, createdSession.id);
    assert.equal(resumedState.resumed, true);
    const secondCalls = mock.calls.slice(firstCalls);
    evidence.secondMockCalls = secondCalls.length;
    assert.ok(secondCalls.length >= 1);
    assert.ok(secondCalls.some(call => call.priorAssistant.includes('模拟回复甲') && call.hasSecondPrompt));
    evidence.mockAllUseLocalFakeValue = mock.calls.every(call => call.apiKey === FAKE_VALUE && call.url === '/anthropic/v1/messages');

    const cache = JSON.parse(await readFile(projection, 'utf8')).record.rows;
    evidence.turnsPersisted = cache.turnOutline.val.turns.map(turn => ({ turn: turn.turn, prompt: turn.prompt, response: turn.response }));
    assert.equal(evidence.turnsPersisted.length, 2);
    assert.equal(evidence.turnsPersisted[1].prompt, TURN_TWO);
    assert.equal(evidence.turnsPersisted[1].response, REPLY_TWO);
    const sessionRoot = join(root, 'dsh-home', 'sessions');
    const projectDir = (await readdir(sessionRoot))[0];
    const transcriptPath = join(sessionRoot, projectDir, createdSession.id, 'session.v4.jsonl.zstd');
    const raw = await decodeZstdFrames(transcriptPath);
    evidence.nativeTranscript = {
      compressedBytes: raw.bytes,
      decodedChars: raw.output.length,
      hasTurnOne: raw.output.includes(TURN_ONE),
      hasReplyOne: raw.output.includes(REPLY_ONE),
      hasTurnTwo: raw.output.includes(TURN_TWO),
      hasReplyTwo: raw.output.includes(REPLY_TWO),
      assistantMessages: (raw.output.match(/assistant\/message/g) || []).length,
      turnEnds: (raw.output.match(/turn\/end/g) || []).length,
    };
    assert.ok(raw.output.includes(TURN_ONE) && raw.output.includes(REPLY_ONE));
    assert.ok(raw.output.includes(TURN_TWO) && raw.output.includes(REPLY_TWO));
    assert.ok(evidence.nativeTranscript.assistantMessages >= 2 && evidence.nativeTranscript.turnEnds >= 2);
    const stopped2 = await worker.stop('session-proof-second-worker-stop');
    evidence.stopped2 = stopped2.wasReady;
    worker = null;

    const aAfter = await snapshotDsh(actualDshHome);
    evidence.aStoragePaths = { before: aBefore.length, after: aAfter.length };
    evidence.aNewPaths = aAfter.filter(path => !aBefore.includes(path));
    evidence.aMentionsWorkerIds = aAfter.filter(path => path.includes(createdSession.id) || path.includes(created.projectId));
    assert.equal(evidence.aMentionsWorkerIds.length, 0, 'A storage must not contain a path owned by the worker session/project');
    // A can legitimately write its own active UI session during this wall-clock
    // test; unrelated additions are reported, but never attributed to the worker.
    let ownershipLeak = false;
    try {
      ownershipLeak = (await readFile(join(actualDshHome, 'no996-openfilm', 'session-ownership-v3.json'), 'utf8')).includes(created.projectId);
    } catch { /* A may not have this file */ }
    assert.equal(ownershipLeak, false, 'worker project must not appear in A ownership registry');
    evidence.aOwnershipLeak = ownershipLeak;
  } finally {
    if (worker) await worker.stop('session-proof-finally').catch(() => {});
    if (preparation) await preparation.stop('session-proof-preparation-finally').catch(() => {});
    mock.server.close();
    await rm(root, { recursive: true, force: true, maxRetries: 40, retryDelay: 200 });
  }
  return evidence;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const started = Date.now();
  const result = await runEditingSessionIsolationSmoke();
  process.stdout.write(`EDITING_SESSION_ISOLATION_OK ${JSON.stringify({ ...result, root: '[disposable-removed]', elapsedMs: Date.now() - started })}\n`);
}
