import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { desktopLibrary } from '../src/editing-runtime/project-import.mjs';
import { createEditingModelBroker } from '../src/editing-runtime/model-broker.mjs';
import { createEditingRuntimeWorker } from '../src/editing-runtime/worker.mjs';
import { createEditingWorkerStudioBridge } from '../src/editing-runtime/route-bridge.mjs';
import { createEditingAssetIndex, renderAssetContext, scanProjectFiles, summarizeAssets } from '../src/editing-runtime/editing-assets.mjs';
import { createEditingWorkspaceCatalog } from '../src/editing-runtime/editing-workspaces.mjs';

function fakeLlm(answer = '收到') {
  const calls = [];
  return {
    calls,
    ctx: {
      agentDefaultModel: { currentSelection: () => ({ provider: 'mock-a', model: 'mock-chosen' }) },
      llm: {
        listProviders: () => [{ id: 'mock-a', name: 'Mock A' }],
        listModels: async () => [{ id: 'mock-chosen', name: 'Chosen' }],
        stream(options) {
          calls.push(options);
          return (async function* () {
            yield { type: 'text-delta', index: 0, text: answer };
            yield { type: 'block-end', index: 0, block: { type: 'text', text: answer } };
            yield { type: 'usage', usage: { inputTokens: 3, outputTokens: 2 } };
            yield { type: 'finish', reason: { kind: 'stop' } };
          })();
        },
      },
    },
  };
}

test('asset index is bounded, ignores caches and emits only relative project paths', async () => {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-assets-index-'));
  try {
    await mkdir(join(root, 'assets', 'video'), { recursive: true });
    await mkdir(join(root, 'assets', 'audio'), { recursive: true });
    await mkdir(join(root, '.openfilm', 'cache'), { recursive: true });
    await mkdir(join(root, 'node_modules', 'pkg'), { recursive: true });
    await writeFile(join(root, 'film.html'), '<html>film</html>');
    await writeFile(join(root, 'assets', 'video', 'intro.mp4'), Buffer.alloc(2048));
    await writeFile(join(root, 'assets', 'audio', 'voice.mp3'), Buffer.alloc(512));
    await writeFile(join(root, 'assets', 'cover.png'), Buffer.alloc(128));
    await writeFile(join(root, '.openfilm', 'cache', 'render-preview.json'), '{}');
    await writeFile(join(root, 'node_modules', 'pkg', 'index.js'), 'x');
    await writeFile(join(root, '.hidden.png'), 'x');
    let clock = 1_000;
    const storageDir = join(root, '..', `openfilm-assets-store-${process.pid}`);
    const index = createEditingAssetIndex({ storageDir, ttlMs: 50, now: () => clock });
    const projectId = 'project-assets-1';
    const first = await index.contextFor(projectId, root);
    assert.match(first, /<project-assets project="project-assets-1">/);
    assert.match(first, /assets\/video\/intro\.mp4/);
    assert.match(first, /assets\/audio\/voice\.mp3/);
    assert.match(first, /assets\/cover\.png/);
    assert.equal(first.includes('render-preview'), false);
    assert.equal(first.includes('node_modules'), false);
    assert.equal(first.includes('.hidden.png'), false);
    assert.equal(first.includes(root), false, 'prompt context must never disclose absolute paths');
    assert.equal(first.includes(storageDir), false);
    assert.ok(first.length <= 1900);
    const cached = await index.contextFor(projectId, root);
    assert.equal(cached, first, 'a fresh index is reused within the TTL');
    await writeFile(join(root, 'assets', 'new-shot.webp'), Buffer.alloc(64));
    clock += 100;
    const refreshed = await index.contextFor(projectId, root);
    assert.match(refreshed, /assets\/new-shot\.webp/);
    // Disk cache is private to the worker state directory, never the project.
    const persisted = JSON.parse(await readFile(join(storageDir, `${projectId}.json`), 'utf8'));
    assert.equal(persisted.files.some(file => file.path.startsWith('.openfilm')), false);
    const scanned = await scanProjectFiles(root, { maxFiles: 2 });
    assert.equal(scanned.files.length, 2);
    assert.equal(scanned.complete, false);
    assert.equal(renderAssetContext(null), '');
    assert.equal(summarizeAssets(scanned.files).files, 2);
    await rm(storageDir, { recursive: true, force: true });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('workspace catalog reconciles once, attaches sessions, keeps stable ids and hides by deregistration', async () => {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-workspaces-unit-'));
  try {
    const firstPath = join(root, 'first'); const secondPath = join(root, 'second');
    await mkdir(firstPath); await mkdir(secondPath);
    let workspaceCounter = 0;
    const records = [];
    const registry = {
      list: () => [...records],
      create: async (path, title) => {
        const canonical = await realpath(path);
        const existing = records.find(record => record.path === canonical);
        if (existing) return existing;
        const record = {
          id: `workspace-${++workspaceCounter}`, path: canonical, title, sessionIds: [],
          attachCalls: 0,
          async setTitle(next) { this.title = next; },
          async attachSession(sessionId) { this.attachCalls += 1; if (!this.sessionIds.includes(sessionId)) this.sessionIds.push(sessionId); },
        };
        records.unshift(record);
        return record;
      },
      delete: async id => { const index = records.findIndex(record => record.id === id); if (index >= 0) records.splice(index, 1); },
    };
    const prefsData = {};
    const sessionPrefs = {};
    const prefs = {
      get: id => prefsData[id], all: () => prefsData,
      set: (id, patch) => { prefsData[id] = { ...(prefsData[id] ?? {}), ...patch }; return { ok: true, ...prefsData[id] }; },
      setProjectTitle: (id, title) => { (prefsData[id] ??= {}).title = title; return { ok: true }; },
      getSession: (projectId, sessionId) => sessionPrefs[`${projectId}:${sessionId}`] ? { pinned: false, ...sessionPrefs[`${projectId}:${sessionId}`] } : undefined,
      setSession: (projectId, sessionId, patch) => {
        const key = `${projectId}:${sessionId}`;
        sessionPrefs[key] = { ...(sessionPrefs[key] ?? {}), ...patch };
        for (const field of ['favorite', 'unread']) if (!sessionPrefs[key][field]) delete sessionPrefs[key][field];
        return { pinned: false, ok: true, ...sessionPrefs[key] };
      },
    };
    const studio = [{ id: 'proj-first', path: firstPath, name: '第一部' }, { id: 'proj-second', path: secondPath, name: '第二部' }];
    const canonicalFirst = await realpath(firstPath); const canonicalSecond = await realpath(secondPath);
    const native = [{ sessionId: 'session-one', cwd: canonicalFirst, title: '新会话' }, { sessionId: 'session-two', cwd: canonicalFirst, title: '另一个' }, { sessionId: 'session-other', cwd: canonicalSecond, title: '第二部对话' }];
    const gatewayCalls = [];
    const gateway = {
      listSessions: async (projectId, index, project) => ({ sessions: native.filter(row => row.cwd === project.path).map(row => ({ id: row.sessionId, title: row.title, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', pinned: false, archived: false, running: false, unavailable: false })) }),
      resolve: async (projectId, sessionId) => {
        const project = studio.find(item => item.id === projectId);
        const row = native.find(item => item.sessionId === sessionId);
        if (!project || !row || row.cwd !== await realpath(project.path)) throw Object.assign(new Error('not owned'), { code: 'OFFICIAL_CHAT_SCOPE_MISMATCH' });
        return { sessionId, archived: false, available: true };
      },
    };
    const archiveCalls = [];
    const archive = { archiveAll: async workspaceId => { archiveCalls.push(workspaceId); return { newlyArchivedIds: ['session-one'], archivedIds: ['session-one'] }; } };
    const catalog = createEditingWorkspaceCatalog({ getRegistry: () => registry, gateway, archive, prefs, listStudioProjects: async () => studio, listNativeSessions: async () => native });
    const first = await catalog.snapshot();
    assert.equal(first.native, true);
    assert.deepEqual(first.projects.map(row => row.projectId), ['proj-first', 'proj-second']);
    assert.equal(first.projects[0].name, '第一部');
    assert.deepEqual(first.projects[0].sessions.map(row => row.sessionId), ['session-one', 'session-two']);
    assert.deepEqual(first.projects[1].sessions.map(row => row.sessionId), ['session-other']);
    const ids = first.projects.map(row => row.workspaceId);
    const second = await catalog.snapshot();
    assert.deepEqual(second.projects.map(row => row.workspaceId), ids, 'repeat snapshots reuse the same native workspaces');
    assert.equal(registry.list().length, 2);
    assert.equal(records.reduce((sum, record) => sum + record.attachCalls, 0), 3, 'sessions attach once');
    await catalog.updateProjectPrefs('proj-first', { title: '改名', pinned: true });
    const third = await catalog.snapshot();
    assert.equal(third.projects.find(row => row.projectId === 'proj-first').name, '改名');
    assert.equal(third.projects.find(row => row.projectId === 'proj-first').pinned, true);
    const marked = await catalog.updateSessionPrefs('proj-first', 'session-one', { favorite: true, unread: true });
    assert.equal(marked.persisted, true);
    assert.equal(marked.pref.favorite, true);
    assert.equal(marked.pref.unread, true);
    const markedRow = (await catalog.snapshot()).projects.find(row => row.projectId === 'proj-first').sessions.find(row => row.sessionId === 'session-one');
    assert.equal(markedRow.favorite, true);
    assert.equal(markedRow.unread, true);
    assert.equal((await catalog.snapshot()).projects.find(row => row.projectId === 'proj-first').sessions.find(row => row.sessionId === 'session-two').favorite, false);
    await assert.rejects(catalog.updateSessionPrefs('proj-second', 'session-one', { favorite: true }), /not owned/);
    const allArchived = await catalog.archiveAll('proj-first');
    assert.equal(allArchived.archived, 1);
    assert.deepEqual(archiveCalls, [ids[0]], 'archive-all asks the native workspace of exactly this project');
    studio[1] = { ...studio[1], offSidebar: true };
    const fourth = await catalog.snapshot();
    assert.deepEqual(fourth.projects.map(row => row.projectId), ['proj-first']);
    assert.equal(registry.list().length, 1, 'removing from navigation deregisters only the workspace');
    studio[1] = { id: 'proj-second', path: secondPath, name: '第二部' };
    const fifth = await catalog.snapshot();
    assert.deepEqual(fifth.projects.map(row => row.projectId), ['proj-second', 'proj-first']);
    await catalog.removeProjectRegistration('proj-second');
    assert.equal(registry.list().length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('real worker exposes film projects as native workspaces, counts new conversations and injects a bounded material index', async () => {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-editing-workspaces-proof-'));
  let worker;
  let broker;
  const startWorker = async fake => {
    broker = createEditingModelBroker({ ctx: fake.ctx });
    const librarySource = desktopLibrary({ OPENFILM_LIBRARY: join(root, 'library'), OPENFILM_HOME: join(root, 'desktop-studio') }, root);
    await mkdir(librarySource.desktop, { recursive: true });
    worker = createEditingRuntimeWorker({ root, librarySource, modelBroker: broker, startTimeoutMs: 60000 });
    const ready = await worker.start();
    return createEditingWorkerStudioBridge({ acquireWorker: async () => ({ url: ready.webUrl }) });
  };
  try {
    const fake = fakeLlm('素材已收到');
    let bridge = await startWorker(fake);
    assert.deepEqual((await bridge.rpc('editing:workspaces', {})).projects, [], 'a fresh editing profile starts with no projects');
    const created = await bridge.rpc('project:create-blank', { ratio: '16:9', seconds: 30, language: '中文' });
    await mkdir(join(created.path, 'assets'), { recursive: true });
    await mkdir(join(created.path, '.openfilm', 'cache'), { recursive: true });
    await writeFile(join(created.path, 'assets', 'hero.png'), Buffer.alloc(256));
    await writeFile(join(created.path, '.openfilm', 'cache', 'generated-preview.bin'), 'internal');
    const first = await bridge.rpc('editing:workspaces', {});
    const row = first.projects.find(item => item.projectId === created.projectId);
    assert.ok(row?.workspaceId, 'the new project has a native DSH workspace id');
    assert.equal(row.path, await realpath(created.path));
    assert.deepEqual(row.sessions, []);
    const chat = await bridge.rpc('chat:create', { projectId: created.projectId, draft: 'draft-workspace-proof' });
    assert.match(chat.id, /^session-/);
    const afterChat = await bridge.rpc('editing:workspaces', {});
    const chatRow = afterChat.projects.find(item => item.projectId === created.projectId);
    assert.equal(chatRow.workspaceId, row.workspaceId, 'the native workspace identity is stable');
    assert.deepEqual(chatRow.sessions.map(item => item.sessionId), [chat.id], 'the new native conversation is counted under its project');
    assert.equal(chatRow.sessions[0].archived, false);
    const menu = await bridge.rpc('agent:models', { projectId: created.projectId, conversation: chat.id });
    assert.equal(menu.options.length, 1);
    assert.equal(menu.options[0].name, 'Chosen', 'only the model leaf name is shown, never its provider parent');
    const turn = await bridge.rpc('agent:prompt', { projectId: created.projectId, conversation: chat.id, key: 'workspace-proof-key', turnId: `turn-${Date.now()}`, text: '看看项目里有哪些素材', meta: { projectId: created.projectId, projectTitle: row.name, turnNo: 1, startedAt: Date.now() } });
    assert.equal(turn.accepted, true);
    const projectionPath = join(root, 'dsh-home', 'storages', 'session_projcache', 'sessions', `${chat.id}.json`);
    let projection = '';
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      try { projection = await readFile(projectionPath, 'utf8'); if (projection.includes('素材已收到')) break; } catch { /* wait for flush */ }
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    assert.ok(projection.includes('素材已收到'), 'the mock model reply is persisted in the worker');
    assert.ok(fake.calls.length >= 1);
    const modelInput = (fake.calls[0].messages ?? []).map(message => typeof message.content === 'string' ? message.content
      : (Array.isArray(message.content) ? message.content.map(part => typeof part?.text === 'string' ? part.text : '').join('\n') : '')).join('\n\n');
    assert.match(modelInput, /<project-assets project="[^"]+">/);
    const assetBlock = /<project-assets[^>]*>[^<]*<\/project-assets>/.exec(modelInput)?.[0] ?? '';
    assert.match(assetBlock, /assets\/hero\.png/);
    assert.equal(modelInput.includes('generated-preview.bin'), false, 'OpenFilm internal cache files never enter the model context');
    assert.equal(assetBlock.includes(created.path), false, 'only relative material paths are injected');
    assert.equal(assetBlock.includes(await realpath(created.path)), false, 'the canonical absolute project path is not part of the asset block');
    const secondChat = await bridge.rpc('chat:create', { projectId: created.projectId, draft: 'draft-workspace-proof-2' });
    const afterSecond = await bridge.rpc('editing:workspaces', {});
    assert.equal(afterSecond.projects.find(item => item.projectId === created.projectId).sessions.length, 2);
    assert.ok(afterSecond.projects.find(item => item.projectId === created.projectId).sessions.some(item => item.sessionId === secondChat.id));

    // Conversation management runs on the worker's real native sessions.
    const marked = await bridge.rpc('editing:session-prefs', { projectId: created.projectId, sessionId: secondChat.id, patch: { favorite: true, unread: true } });
    assert.equal(marked.persisted, true);
    const afterMark = await bridge.rpc('editing:workspaces', {});
    const markedRow = afterMark.projects.find(item => item.projectId === created.projectId).sessions.find(item => item.sessionId === secondChat.id);
    assert.equal(markedRow.favorite, true);
    assert.equal(markedRow.unread, true);
    assert.equal(afterMark.projects.find(item => item.projectId === created.projectId).sessions.find(item => item.sessionId === chat.id).favorite, false);
    const forked = await bridge.rpc('chat:mutate', { projectId: created.projectId, conversation: chat.id, action: 'fork' });
    assert.match(forked.id, /^session-/);
    assert.notEqual(forked.id, chat.id);
    const withFork = await bridge.rpc('editing:workspaces', {});
    assert.equal(withFork.projects.find(item => item.projectId === created.projectId).sessions.length, 3, 'fork creates a new native conversation in the same project');
    assert.ok(withFork.projects.find(item => item.projectId === created.projectId).sessions.some(item => item.sessionId === forked.id));
    const archived = await bridge.rpc('chat:mutate', { projectId: created.projectId, conversation: secondChat.id, action: 'archive' });
    assert.deepEqual(archived, { id: secondChat.id, ok: true });
    const quiet = await bridge.rpc('agent:collaboration', { projectId: created.projectId, conversation: secondChat.id });
    assert.equal(quiet.available, false);
    assert.equal(quiet.enabled, false);
    assert.equal(quiet.reason, '会话已归档或不可用');
    const archivedSnap = await bridge.rpc('editing:workspaces', {});
    assert.equal(archivedSnap.projects.find(item => item.projectId === created.projectId).sessions.find(item => item.sessionId === secondChat.id).archived, true);
    const logNames = await readdir(join(root, 'dsh-home', 'no996-openfilm', 'logs')).catch(() => []);
    const logText = (await Promise.all(logNames.filter(name => name.endsWith('.jsonl')).map(name => readFile(join(root, 'dsh-home', 'no996-openfilm', 'logs', name), 'utf8')))).join('\n');
    assert.equal(logText.includes('OFFICIAL_CHAT_UNAVAILABLE'), false, 'polling an archived conversation must not write a 503 error into the worker diagnostics');
    await bridge.rpc('chat:mutate', { projectId: created.projectId, conversation: secondChat.id, action: 'restore' });
    const archivedChildCache = forked.id;
    const removed = await bridge.rpc('chat:mutate', { projectId: created.projectId, conversation: forked.id, action: 'delete' });
    assert.equal(removed.ok, true);
    assert.ok(removed.moved >= 1 && String(removed.trashPath).includes('session-trash'), 'deleted conversation files move to the worker recycle bin');
    const afterDelete = await bridge.rpc('editing:workspaces', {});
    assert.deepEqual(afterDelete.projects.find(item => item.projectId === created.projectId).sessions.map(item => item.sessionId).sort(), [chat.id, secondChat.id].sort());
    assert.equal(existsSync(join(root, 'dsh-home', 'storages', 'session_projcache', 'sessions', `${archivedChildCache}.json`)), false, 'the deleted fork projection cache is gone from active storage');
    assert.equal(existsSync(join(root, 'dsh-home', 'storages', 'session_projcache', 'sessions', `${chat.id}.json`)), true, 'deleting one conversation keeps the others');
    const allArchived = await bridge.rpc('editing:archive-all', { projectId: created.projectId });
    assert.equal(allArchived.ok, true);
    assert.equal(allArchived.archived, 2);
    const allArchivedSnap = await bridge.rpc('editing:workspaces', {});
    assert.ok(allArchivedSnap.projects.find(item => item.projectId === created.projectId).sessions.every(item => item.archived === true));
    const quietAfterAll = await bridge.rpc('agent:collaboration', { projectId: created.projectId, conversation: chat.id });
    assert.equal(quietAfterAll.available, false);
    for (const sessionId of [chat.id, secondChat.id]) await bridge.rpc('chat:mutate', { projectId: created.projectId, conversation: sessionId, action: 'restore' });

    const other = await bridge.rpc('project:create-blank', { ratio: '9:16', seconds: 15, language: '中文' });
    const afterOther = await bridge.rpc('editing:workspaces', {});
    assert.equal(afterOther.projects.length, 2);
    assert.notEqual(afterOther.projects.find(item => item.projectId === other.projectId).workspaceId, row.workspaceId);
    assert.equal(afterOther.projects.find(item => item.projectId === created.projectId).sessions.length, 2, 'another project does not steal conversations');
    await worker.stop('workspace-restart-proof');
    worker = null;
    await broker.close().catch(() => {});
    // Restart against the same worker root: native workspace ids, membership and counts survive.
    const fakeAgain = fakeLlm('重启后仍在');
    bridge = await startWorker(fakeAgain);
    const restarted = await bridge.rpc('editing:workspaces', {});
    const restartedRow = restarted.projects.find(item => item.projectId === created.projectId);
    assert.equal(restartedRow.workspaceId, row.workspaceId);
    assert.equal(restartedRow.sessions.length, 2);
    assert.deepEqual(restartedRow.sessions.map(item => item.sessionId).sort(), [chat.id, secondChat.id].sort());
    assert.equal(restartedRow.sessions.find(item => item.sessionId === secondChat.id).favorite, true, 'favorite marker survives a worker restart');
    assert.equal(restartedRow.sessions.find(item => item.sessionId === secondChat.id).unread, true, 'unread marker survives a worker restart');
    assert.ok(restarted.projects.some(item => item.projectId === other.projectId));
  } finally {
    if (worker) await worker.stop('workspace-proof-finally').catch(() => {});
    await broker?.close?.().catch(() => {});
    await rm(root, { recursive: true, force: true, maxRetries: 40, retryDelay: 200 }).catch(() => {});
  }
});
