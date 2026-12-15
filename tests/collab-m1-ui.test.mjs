import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createBatchDocument, applyWorkChange, recordDelivery } from '../src/batch/batch-document.mjs';
import { openBatchStore } from '../src/batch/batch-store.mjs';
import { createBatchService } from '../src/batch/service.mjs';
import { createStudioBatchPort } from '../src/batch/studio-port.mjs';
import { createStudioHttp } from '../src/studio/studio-http.mjs';
import { createEditingPrefs } from '../src/project/editing-prefs.mjs';
import { createProjectWorkTreeLoader } from '../src/project/work-tree-loader.mjs';
import { resolveWorkPreview } from '../src/project/work-preview.mjs';
import { createOfficialChatRpc } from '../src/official/official-chat-rpc.mjs';
import { createDshSessionStore } from '../src/native/dsh-session-store.mjs';
import { createSessionGateway } from '../src/native/session/gateway.mjs';
import { createWorkNavigationCoordinator } from '../.dev/native-v30/apps/desktop/chat/src/lib/work-navigation.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const CHECKOUT = join(ROOT, '.dev', 'native-v30');
const SHELL_UI_ASSETS = join(ROOT, 'vendor', 'official-shell', 'ui', 'assets');

function makeStorageDomain() {
  return {
    async open(spec) {
      const tables = new Map();
      for (const [name, tableSpec] of Object.entries(spec.tables)) {
        tables.set(name, { spec: tableSpec, rows: new Map() });
      }
      return {
        name: spec.name,
        spec,
        close() {},
        table(name) {
          const table = tables.get(name);
          if (!table) throw new Error(`no such table ${name}`);
          const check = value => table.spec.valueSchema.parse(value);
          return {
            get: key => table.rows.get(key),
            keys: () => table.rows.keys(),
            get size() { return table.rows.size; },
            * entries() { yield* table.rows.entries(); },
            async put(key, value) { table.rows.set(key, check(value)); },
            async delete(key) { return table.rows.delete(key); },
            async update(key, fn) { const next = check(fn(table.rows.get(key))); table.rows.set(key, next); return next; },
          };
        },
      };
    },
  };
}

test('F07 & M1 Smoke: clean ModelPopover (no P6 placeholder) and official-shell snapshot contains M1-C components', () => {
  const modelPopover = readFileSync(join(CHECKOUT, 'apps/desktop/chat/src/components/ModelPopover.tsx'), 'utf8');
  assert.equal(modelPopover.includes('P6 即将接入'), false, 'F07: must not expose internal milestone copy');
  assert.equal(modelPopover.includes('data-no996-team-reserved'), false);

  const previewPane = readFileSync(join(CHECKOUT, 'packages/openfilm/studio/ui/src/components/WorkPreviewPane.tsx'), 'utf8');
  assert.equal(previewPane.includes("usePart('history.preview')"), true, 'F04: must reuse OpenFilm VersionPreview');
  assert.equal(previewPane.includes('VersionPreview'), true);

  assert.equal(existsSync(SHELL_UI_ASSETS), true);
  const combined = readdirSync(SHELL_UI_ASSETS)
    .filter(f => f.endsWith('.js'))
    .map(f => readFileSync(join(SHELL_UI_ASSETS, f), 'utf8'))
    .join('\n');
  assert.equal(combined.includes('no996-work-preview'), true);
  assert.equal(combined.includes('no996-work-tree'), true);
  assert.equal(combined.includes('no996-version-preview'), true);
});

test('F02, F03, F06: real production createWorkNavigationCoordinator blocks ready=false, rejects wrong discussion, prevents B->C race, and restores full snapshot', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'no996-m1c-nav-'));
  const projPath = join(dir, 'proj-a');
  const partBPath = join(dir, 'part-b');
  const partCPath = join(dir, 'part-c');
  mkdirSync(projPath, { recursive: true });
  mkdirSync(partBPath, { recursive: true });
  mkdirSync(partCPath, { recursive: true });

  const storageDomain = makeStorageDomain();
  const store = await openBatchStore({ storageDomain, z });
  const prefs = createEditingPrefs({ file: join(dir, 'prefs.json') });
  const sessionStore = createDshSessionStore();

  sessionStore.setSession('projA_1', 'lead1111', { sessionId: 'lead1111', cwd: projPath });
  sessionStore.setChildSession('projA_1', 'work-b1', { sessionId: 'child-b1', parentSessionId: 'lead1111', mode: 'continuable', cwd: projPath });
  sessionStore.setChildSession('projA_1', 'work-c1', { sessionId: 'child-c1', parentSessionId: 'lead1111', mode: 'continuable', cwd: projPath });
  sessionStore.setSession('partB_1', 'b_discuss2', { sessionId: 'b_discuss2', cwd: partBPath });
  sessionStore.setSession('partC_1', 'c_discuss2', { sessionId: 'c_discuss2', cwd: partCPath });

  const gateway = createSessionGateway({
    controller: {
      async list() {
        return {
          items: [
            { sessionId: 'lead1111', cwd: projPath, origin: 'user', updatedAt: Date.now(), projections: { values: { title: '总导演' } } },
            { sessionId: 'b_discuss2', cwd: partBPath, origin: 'user', updatedAt: Date.now(), projections: { values: { title: 'B 第二讨论' } } },
            { sessionId: 'c_discuss2', cwd: partCPath, origin: 'user', updatedAt: Date.now(), projections: { values: { title: 'C 第二讨论' } } },
          ],
        };
      },
    },
    bindings: sessionStore,
    archive: { state: () => 'active' },
    verify: async (id) => ({ projectId: id, path: id === 'partB_1' ? partBPath : (id === 'partC_1' ? partCPath : projPath) }),
    create: async () => 'unused',
    changed: () => {},
  });

  let b1 = createBatchDocument({
    batchId: 'batch-nav1',
    projectId: 'projA_1',
    sourceSessionId: 'lead1111',
    sourceConversation: 'lead1111',
    works: [
      { workId: 'w-b1', title: '作品 B' },
      { workId: 'w-c1', title: '作品 C' },
      { workId: 'w-unready', title: '未就绪作品' },
    ],
  });
  b1 = await store.create(b1);
  b1 = await store.save(applyWorkChange(b1, { workId: 'w-b1', expectedRevision: b1.revision, state: 'making', patch: { workProjectId: 'partB_1', partFolder: 'parts/w-b1', childId: 'child-b1', conversation: 'work-b1' } }), { expectedRevision: b1.revision });
  b1 = await store.save(applyWorkChange(b1, { workId: 'w-c1', expectedRevision: b1.revision, state: 'making', patch: { workProjectId: 'partC_1', partFolder: 'parts/w-c1', childId: 'child-c1', conversation: 'work-c1' } }), { expectedRevision: b1.revision });

  const svc = createBatchService({
    store,
    studio: {
      verifyProject: async (id) => ({ projectId: id, path: projPath }),
      readFilm: async () => null,
      openPart: async (_pid, folder) => ({ projectId: folder === 'parts/w-b1' ? 'partB_1' : 'partC_1', path: partBPath }),
    },
  });

  const rpc = createOfficialChatRpc(gateway, {}, {
    workEnter: async (pid, bid, wid, navigationEpoch, requestedConversation) => {
      const batch = svc.read(bid);
      if (!batch || batch.projectId !== pid) throw new Error('WRONG_PROJECT');
      const binding = await svc.open(bid, wid);
      const ready = Boolean(binding.workProjectId && binding.conversation && !binding.chatUnbound);
      if (!ready) {
        return { ok: false, ready: false, projectId: binding.workProjectId ?? null, workProjectId: binding.workProjectId ?? null, conversation: binding.conversation ?? null, reason: 'WORK_NOT_READY', navigationEpoch };
      }
      let conv = binding.conversation;
      if (requestedConversation && requestedConversation !== binding.conversation) {
        const sub = await gateway.load(binding.workProjectId);
        const found = sub.sessions.find(s => (s.id ?? s.conversation) === requestedConversation);
        if (!found) return { ok: false, ready: false, projectId: binding.workProjectId, workProjectId: binding.workProjectId, conversation: null, reason: 'WORK_CONVERSATION_NOT_FOUND', navigationEpoch };
        conv = requestedConversation;
      }
      return { ok: true, ready: true, projectId: binding.workProjectId, workProjectId: binding.workProjectId, conversation: conv, navigationEpoch };
    },
  });

  const navigated = [];
  let savedSnapshot = null;
  let savedReturnTarget = null;
  let previewClosedCount = 0;
  let currentProjectId = 'projA_1';
  let currentSessionId = 'lead1111';
  let draftText = '帮我把开头改成';
  let draftRefs = [{ id: 'ref-1', label: 'clip-01' }];
  let editorState = { playhead: 4.5, selectedClip: 'clip-01' };

  const coordinator = createWorkNavigationCoordinator({
    getContext: () => ({ projectId: currentProjectId, sessionId: currentSessionId, isDirector: true }),
    callEnterWork: async ({ projectId, batchId, workId, navigationEpoch, conversation }) => {
      if (workId === 'w-b1' && conversation === 'b_discuss2') {
        await new Promise(r => setTimeout(r, 40));
      }
      if (workId === 'w-unready-fake-fields') {
        // Even if Host returned workProjectId & conversation with ready: false, coordinator MUST block!
        return { ok: false, ready: false, workProjectId: 'partB_1', conversation: 'work-b1', reason: 'WORK_NOT_READY' };
      }
      return rpc('work:enter', { projectId, batchId, workId, navigationEpoch, ...(conversation ? { conversation } : {}) });
    },
    dispatchOpenWork: ({ projectId, conversation }) => {
      navigated.push({ projectId, conversation });
      currentProjectId = projectId;
      currentSessionId = conversation;
      return true;
    },
    getSnapshot: () => ({
      draft: draftText,
      references: draftRefs,
      scrollTop: 320,
      workbench: 'cut',
      editorState,
    }),
    saveReturnState: (rt, snap) => { savedReturnTarget = rt; savedSnapshot = snap; },
    clearReturnState: () => { savedReturnTarget = null; },
    onReturnStateChange: (rt) => { savedReturnTarget = rt; },
    onPreviewClose: () => { previewClosedCount += 1; },
  });

  try {
    // 1. ready=false MUST reject even when workProjectId & conversation are present
    const blocked = await coordinator.enterWork({ batchId: 'batch-nav1', workId: 'w-unready-fake-fields', title: '未就绪' });
    assert.equal(blocked.ok, false);
    assert.equal(navigated.length, 0);
    assert.equal(savedSnapshot, null);
    assert.equal(previewClosedCount, 0);

    // 2. Cross-work invalid discussion MUST reject
    const wrongConv = await coordinator.enterWork({ batchId: 'batch-nav1', workId: 'w-b1', title: '作品 B', conversation: 'c_discuss2' });
    assert.equal(wrongConv.ok, false);
    assert.equal(navigated.length, 0);

    // 3. Rapid B (40ms) -> C (fast): B resolving late MUST NOT overwrite C!
    const pB = coordinator.enterWork({ batchId: 'batch-nav1', workId: 'w-b1', title: '作品 B', conversation: 'b_discuss2' });
    const pC = coordinator.enterWork({ batchId: 'batch-nav1', workId: 'w-c1', title: '作品 C', conversation: 'c_discuss2' });
    const [resB, resC] = await Promise.all([pB, pC]);
    assert.equal(resB.stale, true);
    assert.equal(resC.ok, true);
    assert.deepEqual(navigated, [{ projectId: 'partC_1', conversation: 'c_discuss2' }]);
    assert.equal(currentSessionId, 'c_discuss2');

    // 4. Return to Director cancels any pending enter and restores snapshot fields
    const returned = coordinator.returnToSource({
      target: savedReturnTarget,
      currentProjectId,
      selectSameProjectSession: (sid) => { currentSessionId = sid; },
      dispatchOpen: ({ projectId, conversation }) => {
        currentProjectId = projectId;
        currentSessionId = conversation;
      },
    });
    assert.equal(returned, true);
    assert.equal(currentProjectId, 'projA_1');
    assert.equal(currentSessionId, 'lead1111');
    assert.equal(savedSnapshot.draft, '帮我把开头改成');
    assert.equal(savedSnapshot.references[0].id, 'ref-1');
    assert.equal(savedSnapshot.workbench, 'cut');
    assert.equal(savedSnapshot.editorState.playhead, 4.5);
    assert.equal(savedSnapshot.editorState.selectedClip, 'clip-01');
  } finally {
    coordinator.dispose();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('F05: real OpenFilm exports.mjs shape (no job.rev, status done, Host deliveryRevisions, outside-project output)', async (t) => {
  const storageDomain = makeStorageDomain();
  const store = await openBatchStore({ storageDomain, z });

  let headStatus = 200;
  let exportPayload = {
    exports: [{ id: 'del-exp-1', status: 'done', outputs: ['exports/sub.mp4'] }], // real exports.mjs has no job.rev!
  };

  const server = createServer((req, res) => {
    if (req.url === '/api/projects/wp_exp1') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        rev: 'aaaaaaaa1111',
        folder: '/p/tok-exp/',
        value: { tracks: [{ id: 'v1', kind: 'video', clips: [{ id: 'c1', src: 'a.mp4' }] }] },
        doc: {},
      }));
      return;
    }
    if (req.url === '/api/projects/wp_exp1/exports') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(exportPayload));
      return;
    }
    if (req.url === '/api/projects/wp_exp1/files/exports/sub.mp4') {
      res.writeHead(headStatus).end();
      return;
    }
    res.writeHead(404).end();
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  t.after(async () => {
    store.close();
    await new Promise(resolve => server.close(resolve));
  });

  const http = createStudioHttp({ studio: () => ({ origin: `http://127.0.0.1:${port}`, key: 'k'.repeat(32) }) });
  const studio = createStudioBatchPort({ http, verifyProject: async (id) => ({ projectId: id, path: `/tmp/${id}` }) });
  const svc = createBatchService({ store, studio });

  let doc = createBatchDocument({
    batchId: 'batch-exp1',
    projectId: 'proj_exp',
    sourceSessionId: 'lead-1',
    sourceConversation: 'lead-1',
    works: [{ workId: 'w-e1', title: '导出作品' }],
  });
  doc = await store.create(doc);
  const saveStep = async (next) => { doc = await store.save(next, { expectedRevision: next.revision - 1 }); };
  await saveStep(applyWorkChange(doc, { workId: 'w-e1', expectedRevision: doc.revision, state: 'making', patch: { workProjectId: 'wp_exp1', partFolder: 'parts/w-e1', draftRev: 'aaaaaaaa1111' } }));
  await saveStep(applyWorkChange(doc, { workId: 'w-e1', expectedRevision: doc.revision, state: 'checking' }));
  await saveStep(applyWorkChange(doc, { workId: 'w-e1', expectedRevision: doc.revision, state: 'renderQueued' }));
  await saveStep(applyWorkChange(doc, { workId: 'w-e1', expectedRevision: doc.revision, state: 'rendering' }));
  await saveStep(recordDelivery(doc, { workId: 'w-e1', deliveryId: 'del-exp-1', draftRev: 'aaaaaaaa1111', expectedRevision: doc.revision }));

  // 1. No job.rev on export, but Host deliveryRevisions maps del-exp-1 -> aaaaaaaa1111 -> playable!
  const matched = await resolveWorkPreview({ batchService: svc, studio, projectId: 'proj_exp', batchId: 'batch-exp1', workId: 'w-e1' });
  assert.equal(matched.playable, true);
  assert.equal(matched.status, 'playable');
  assert.equal(matched.mediaRef, '/api/projects/wp_exp1/files/exports/sub.mp4');

  // 2. Deleted file (HEAD 404) degrades to timeline_render
  headStatus = 404;
  const deleted = await resolveWorkPreview({ batchService: svc, studio, projectId: 'proj_exp', batchId: 'batch-exp1', workId: 'w-e1' });
  assert.equal(deleted.playable, false);
  assert.equal(deleted.status, 'timeline_render');

  // 3. Absolute desktop output outside project root degrades cleanly instead of fabricating broken /files URL
  headStatus = 200;
  exportPayload = {
    exports: [{ id: 'del-exp-1', status: 'done', outputs: ['C:/Users/Administrator/Desktop/out.mp4'] }],
  };
  const outside = await resolveWorkPreview({ batchService: svc, studio, projectId: 'proj_exp', batchId: 'batch-exp1', workId: 'w-e1' });
  assert.equal(outside.playable, false);
  assert.equal(outside.status, 'timeline_render');
});
