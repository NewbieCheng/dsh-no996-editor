import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { openBatchStore } from '../src/batch/batch-store.mjs';
import { createBatchService } from '../src/batch/service.mjs';
import { createStudioBatchPort } from '../src/batch/studio-port.mjs';
import { createExportDeliveryTracker, createExportTool } from '../src/tools/export-tool.mjs';
import { resolveWorkPreview } from '../src/project/work-preview.mjs';

function makeDomainStorage() {
  const domains = new Map();
  return {
    async open(spec) {
      let tables = domains.get(spec.name);
      if (!tables) {
        tables = new Map();
        for (const [name, tableSpec] of Object.entries(spec.tables)) {
          tables.set(name, { spec: tableSpec, rows: new Map() });
        }
        domains.set(spec.name, tables);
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

test('S03: export-tool -> createExportDeliveryTracker -> batchService.recordDelivery freezes start-time draftRev, is idempotent, ignores failed/cancelled/running, and persists across reload', async (t) => {
  const storeDir = mkdtempSync(join(tmpdir(), 'no996-s03-batch-'));
  t.after(() => rmSync(storeDir, { recursive: true, force: true }));

  const rev1 = '1111111111111111';
  const rev2 = '2222222222222222';
  let liveFilmRev = rev1;
  let exportJobs = [];

  const storageDomain = makeDomainStorage();
  const store = await openBatchStore({ storageDomain, z });
  const seedDoc = {
    schemaVersion: 1,
    batchId: 'batch_s03_1',
    projectId: 'proj_parent_1',
    revision: 0,
    deliveryPolicy: 'autoDeliver',
    sourceConversation: 'conv_lead_1',
    sourceSessionId: 'sess_lead_1',
    works: [
      {
        workId: 'work_b',
        title: '作品 B',
        state: 'making',
        workProjectId: 'proj_part_b',
        partFolder: 'parts/work-b',
        childId: 'child_b',
        conversation: 'conv_b',
        draftRev: rev1,
        deliveryIds: [],
        deliveryRevisions: {},
        createdAt: 1000,
        updatedAt: 1000,
      },
    ],
    createdAt: 1000,
    updatedAt: 1000,
  };
  await store.create(seedDoc);

  const svc = createBatchService({
    store,
    studio: createStudioBatchPort({
      verifyProject: async projectId => ({ projectId, path: storeDir }),
      http: { get: async () => ({ exports: exportJobs }), post: async () => ({}), head: async () => ({ ok: true }) },
    }),
    subagents: null,
  });

  const tracker = createExportDeliveryTracker({
    readFilmRev: async () => liveFilmRev,
    getBatchService: async () => svc,
  });

  const http = () => ({
    async get() {
      return {
        folder: 'parts/work-b',
        can: { h264: true },
        exports: exportJobs,
      };
    },
    async post(_path, { body }) {
      const job = { id: 'exp_job_1', kind: body.kind, status: 'running' };
      exportJobs = [job];
      return { export: job };
    },
  });

  const turnToken = {};
  const tool = createExportTool({
    isProjectAgent: () => true,
    projectOf: () => ({ projectId: 'proj_part_b', path: storeDir, conversation: 'conv_b' }),
    http,
    onExportStarted: info => tracker.onExportStarted(info),
    onExportStatus: info => tracker.onExportStatus(info),
    getWorkMode: () => 'edit',
    activeTurn: () => ({ projectId: 'proj_part_b', conversation: 'conv_b', key: 'k', agentId: 'a', token: turnToken }),
    verifyAutomatic: () => true,
    confirm: async () => 'allowed-once',
  });

  // 1. Start export while film is at rev1
  const startRes = await tool.execute({ action: 'start', kind: 'video' }, { agent: {}, callId: 'c1' });
  assert.ok(startRes.text.includes('exp_job_1'));

  // 2. While export is running, check status -> must NOT record delivery yet
  let statusRes = await tool.execute({ action: 'status' }, { agent: {}, callId: 'c2' });
  assert.ok(statusRes.text.includes('running'));
  assert.equal(store.get('batch_s03_1').works[0].deliveryIds.length, 0);

  // 3. Timeline edits advance liveFilmRev to rev2 BEFORE export finishes
  liveFilmRev = rev2;

  // 4. Failed / cancelled jobs must NOT record delivery
  exportJobs = [
    { id: 'exp_fail_1', kind: 'video', status: 'failed', error: 'codec error' },
    { id: 'exp_cancel_1', kind: 'video', status: 'cancelled' },
    { id: 'exp_job_1', kind: 'video', status: 'done', outputs: ['exports/final.mp4'] },
  ];

  // 5. Concurrent duplicate status polls must be idempotent and freeze rev1 (not rev2!)
  await Promise.all([
    tool.execute({ action: 'status' }, { agent: {}, callId: 'c3' }),
    tool.execute({ action: 'status' }, { agent: {}, callId: 'c4' }),
  ]);

  const afterSave = store.get('batch_s03_1');
  assert.deepEqual(afterSave.works[0].deliveryIds, ['exp_job_1']);
  assert.equal(afterSave.works[0].deliveryRevisions.exp_job_1, rev1, 'must freeze export-start rev1, not rev2');
  assert.equal(afterSave.works[0].state, 'delivered');

  // 6. Reloading store preserves deliveryRevisions
  await store.close();
  const reloadedStore = await openBatchStore({ storageDomain, z });
  const reloaded = reloadedStore.get('batch_s03_1');
  assert.equal(reloaded.works[0].deliveryRevisions.exp_job_1, rev1);

  // 7. Because live film is now rev2 while exp_job_1 was rev1, resolveWorkPreview does NOT falsely claim current playable
  const studioPort = createStudioBatchPort({
    verifyProject: async pid => ({ projectId: pid, path: storeDir }),
    http: {
      async get(path) {
        if (path.endsWith('/exports')) return { exports: exportJobs };
        return {
          rev: rev2,
          folder: 'parts/work-b',
          value: { stage: { w: 1920, h: 1080 }, tracks: [{ clips: [{ id: 'c1', src: 'a.mp4', at: 0, time: [0, 3] }] }] },
        };
      },
      async post() { return {}; },
      async head() { return { ok: true, status: 200 }; },
    },
  });
  const preview = await resolveWorkPreview({
    projectId: 'proj_parent_1',
    batchId: 'batch_s03_1',
    workId: 'work_b',
    batchService: createBatchService({ store: reloadedStore, studio: studioPort, subagents: null }),
    studio: studioPort,
  });
  assert.equal(preview.status, 'timeline_render');
  assert.equal(preview.playable, false);
  assert.equal(preview.historicalDeliverables.length, 1);
  assert.equal(preview.historicalDeliverables[0].revision, rev1);
  await reloadedStore.close();
});

test('S03: WorkPreviewPane falls back to OpenFilm VersionPreview when playable video fails to decode', () => {
  const pane = readFileSync(resolve('.dev/native-v30/packages/openfilm/studio/ui/src/components/WorkPreviewPane.tsx'), 'utf8');
  assert.ok(
    pane.includes("(preview.status === 'timeline_render' || (preview.status === 'playable' && Boolean(videoError))) && preview.openfilmPreviewTarget"),
    'WorkPreviewPane must fall back to VersionPreview when videoError occurs on a playable preview',
  );
  assert.ok(pane.includes('onError={() => setVideoError('), 'video element must set videoError on decode failure');
});

test('S02: ProjectView.tsx and App.tsx wire projectId-scoped __no996EditorSnapshot / __no996RestoreEditorSnapshot and pending restore', () => {
  const projectView = readFileSync(resolve('.dev/native-v30/plugins/cut/src/components/ProjectView.tsx'), 'utf8');
  const appTsx = readFileSync(resolve('.dev/native-v30/apps/desktop/chat/src/App.tsx'), 'utf8');
  assert.ok(projectView.includes('win.__no996EditorSnapshot = snapshot'), 'ProjectView must register __no996EditorSnapshot');
  assert.ok(projectView.includes('win.__no996RestoreEditorSnapshot = restore'), 'ProjectView must register __no996RestoreEditorSnapshot');
  assert.ok(projectView.includes('if (snap.projectId !== projectId) return false'), 'restore must enforce projectId ownership');
  assert.ok(projectView.includes('if (win.__no996EditorSnapshot === snapshot) delete win.__no996EditorSnapshot'), 'unmount cleanup must not clobber newer instance');
  assert.ok(projectView.includes('win.__no996PendingEditorRestore'), 'ProjectView must apply pending restore on mount');
  assert.ok(appTsx.includes('win.__no996PendingEditorRestore = payload'), 'App.tsx must stash pending restore for cross-project return');
});
