import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { resolveWorkPreview } from '../src/project/work-preview.mjs';
import { createStudioBatchPort } from '../src/batch/studio-port.mjs';
import { openBatchStore } from '../src/batch/batch-store.mjs';
import { createBatchService } from '../src/batch/service.mjs';
import { createBatchDocument, applyWorkChange, recordDelivery } from '../src/batch/batch-document.mjs';
import { createEditingPrefs } from '../src/project/editing-prefs.mjs';
import { createProjectWorkTreeLoader } from '../src/project/work-tree-loader.mjs';

function makeBatchService(works, onOpen) {
  return {
    readSnapshot(batchId) {
      return {
        batchId,
        projectId: 'proj-A',
        works,
      };
    },
    async open() {
      onOpen?.();
      throw new Error('open() must never be called during preview');
    },
  };
}

test('R03-2: resolveWorkPreview separates waiting, timeline_render, verified playable, revision_mismatch, and unavailable', async () => {
  let openCalled = false;
  const batchService = makeBatchService([
    { workId: 'w-empty-delivery', title: '空时间轴带交付ID', state: 'making', workProjectId: 'wp-empty', draftRev: 1, deliveryIds: ['del-unverified'] },
    { workId: 'w-html-only', title: '仅HTML页面', state: 'making', workProjectId: 'wp-html', draftRev: 1 },
    { workId: 'w-multi-clip', title: '多片段时间轴', state: 'reviewable', workProjectId: 'wp-multi', draftRev: 3, deliveryIds: ['del-1'] },
    { workId: 'w-waiting', title: '等待中', state: 'queued', workProjectId: null },
  ], () => { openCalled = true; });

  const films = {
    'wp-empty': { tracks: [{ id: 'v1', kind: 'video', clips: [] }] },
    'wp-html': { pages: [{ id: 'intro', src: 'pages/intro.html' }], tracks: [] },
    'wp-multi': {
      duration: 60,
      tracks: [{ id: 'v1', kind: 'video', clips: [{ id: 'c1', src: 'a.mp4' }, { id: 'c2', src: 'b.mp4' }] }],
    },
  };
  const studio = {
    async readFilm(workProjectId) {
      return films[workProjectId] ?? null;
    },
  };

  // 1. Empty timeline + unverified deliveryId -> unavailable (never playable=true, mediaRef=null)
  const emptyDelivery = await resolveWorkPreview({ batchService, studio, projectId: 'proj-A', batchId: 'b1', workId: 'w-empty-delivery' });
  assert.equal(emptyDelivery.available, false);
  assert.equal(emptyDelivery.playable, false);
  assert.equal(emptyDelivery.status, 'unavailable');
  assert.equal(emptyDelivery.mediaRef, null);
  assert.equal(emptyDelivery.reason, 'unverified_delivery');

  // 2. HTML page only -> never marked as playable video
  const htmlOnly = await resolveWorkPreview({ batchService, studio, projectId: 'proj-A', batchId: 'b1', workId: 'w-html-only' });
  assert.equal(htmlOnly.available, false);
  assert.equal(htmlOnly.playable, false);
  assert.equal(htmlOnly.status, 'unavailable');
  assert.equal(htmlOnly.mediaRef, null);

  // 3. Multi-clip timeline without verified deliverable -> openfilm_timeline (never steals a.mp4)
  const multi = await resolveWorkPreview({ batchService, studio, projectId: 'proj-A', batchId: 'b1', workId: 'w-multi-clip' });
  assert.equal(multi.available, true);
  assert.equal(multi.playable, false);
  assert.equal(multi.status, 'timeline_render');
  assert.equal(multi.previewKind, 'openfilm_timeline');
  assert.equal(multi.mediaRef, null);
  assert.deepEqual(multi.openfilmPreviewTarget, { workProjectId: 'wp-multi', revision: 3, readOnly: true, playerUrl: null });

  // 4. Verified deliverable -> playable exported_video
  const exported = await resolveWorkPreview({
    batchService,
    studio,
    resolveDeliverable: async ({ deliveryIds }) => (deliveryIds.includes('del-1') ? { src: 'exports/final.mp4', revision: 3 } : null),
    projectId: 'proj-A',
    batchId: 'b1',
    workId: 'w-multi-clip',
    expectedRevision: 3,
  });
  assert.equal(exported.available, true);
  assert.equal(exported.playable, true);
  assert.equal(exported.status, 'playable');
  assert.equal(exported.previewKind, 'exported_video');
  assert.equal(exported.mediaRef, 'exports/final.mp4');

  // 5. expectedRevision mismatch -> revision_mismatch
  const stale = await resolveWorkPreview({
    batchService,
    studio,
    projectId: 'proj-A',
    batchId: 'b1',
    workId: 'w-multi-clip',
    expectedRevision: 2,
  });
  assert.equal(stale.available, false);
  assert.equal(stale.playable, false);
  assert.equal(stale.status, 'revision_mismatch');
  assert.equal(stale.revision, 3);

  // 6. Waiting work -> waiting
  const waiting = await resolveWorkPreview({ batchService, studio, projectId: 'proj-A', batchId: 'b1', workId: 'w-waiting' });
  assert.equal(waiting.available, false);
  assert.equal(waiting.playable, false);
  assert.equal(waiting.status, 'waiting');

  // 7. Cross-project fails closed
  const cross = await resolveWorkPreview({ batchService, studio, projectId: 'proj-OTHER', batchId: 'b1', workId: 'w-multi-clip' });
  assert.equal(cross.available, false);
  assert.equal(cross.playable, false);
  assert.equal(cross.reason, 'batch_not_found');

  assert.equal(openCalled, false);
});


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

test('Round-3: createStudioBatchPort -> createBatchService -> resolveWorkPreview handles real {rev, value, doc}, live rev, exports, and empty timelines', async () => {
  const storageDomain = makeStorageDomain();
  const store = await openBatchStore({ storageDomain, z });

  const httpState = {
    films: {
      wp_multi1: {
        rev: 'rev-live-2',
        value: { tracks: [{ id: 'v1', kind: 'video', clips: [{ id: 'c1', src: 'a.mp4' }, { id: 'c2', src: 'b.mp4' }] }] },
        doc: { title: '多素材' },
      },
      wp_empty1: {
        rev: 'rev-empty-1',
        value: { tracks: [{ id: 'v1', kind: 'video', clips: [] }] },
        doc: { title: '空时间轴' },
      },
    },
    exports: {
      wp_multi1: { exports: [] },
      wp_empty1: { exports: [] },
    },
  };

  const http = {
    async get(url) {
      const filmMatch = url.match(/^\/api\/projects\/([^/]+)$/);
      if (filmMatch) {
        const id = decodeURIComponent(filmMatch[1]);
        return httpState.films[id] ?? { filmMissing: true };
      }
      const expMatch = url.match(/^\/api\/projects\/([^/]+)\/exports$/);
      if (expMatch) {
        const id = decodeURIComponent(expMatch[1]);
        return httpState.exports[id] ?? { exports: [] };
      }
      throw new Error(`unexpected GET ${url}`);
    },
    async post() {
      throw new Error('post must not be called during preview');
    },
  };

  const studio = createStudioBatchPort({
    http,
    verifyProject: async (id) => ({ projectId: id, path: `/tmp/${id}` }),
  });
  const batchService = createBatchService({ store, studio });

  try {
    let doc = createBatchDocument({
      batchId: 'batch-r3',
      projectId: 'proj_r3',
      sourceSessionId: 'lead-1',
      sourceConversation: 'lead-1',
      works: [
        { workId: 'w-multi', title: '双素材' },
        { workId: 'w-empty', title: '空轴' },
        { workId: 'w-queue', title: '排队中' },
      ],
    });
    doc = await store.create(doc);
    const saveStep = async (next) => {
      doc = await store.save(next, { expectedRevision: next.revision - 1 });
    };
    await saveStep(applyWorkChange(doc, {
      workId: 'w-multi',
      expectedRevision: doc.revision,
      state: 'making',
      patch: { workProjectId: 'wp_multi1', partFolder: 'parts/w-multi', draftRev: 'aaaaaaaa' },
    }));
    await saveStep(applyWorkChange(doc, { workId: 'w-multi', expectedRevision: doc.revision, state: 'checking' }));
    await saveStep(applyWorkChange(doc, { workId: 'w-multi', expectedRevision: doc.revision, state: 'renderQueued' }));
    await saveStep(applyWorkChange(doc, { workId: 'w-multi', expectedRevision: doc.revision, state: 'rendering' }));
    await saveStep(recordDelivery(doc, { workId: 'w-multi', deliveryId: 'del-real-1', draftRev: 'aaaaaaaa', expectedRevision: doc.revision }));
    await saveStep(applyWorkChange(doc, {
      workId: 'w-empty',
      expectedRevision: doc.revision,
      state: 'making',
      patch: { workProjectId: 'wp_empty1', partFolder: 'parts/w-empty', draftRev: 'bbbbbbbb' },
    }));

    // 1. Real { rev, value: { tracks }, doc } with unverified delivery -> timeline_render, live rev-live-2
    const multiTimeline = await resolveWorkPreview({ batchService, studio, projectId: 'proj_r3', batchId: 'batch-r3', workId: 'w-multi' });
    assert.equal(multiTimeline.available, true);
    assert.equal(multiTimeline.playable, false);
    assert.equal(multiTimeline.status, 'timeline_render');
    assert.equal(multiTimeline.previewKind, 'openfilm_timeline');
    assert.equal(multiTimeline.revision, 'rev-live-2');
    assert.equal(multiTimeline.liveRevision, 'rev-live-2');
    assert.equal(multiTimeline.draftRevision, 'aaaaaaaa');
    assert.equal(multiTimeline.workState, 'delivered');

    // 2. expectedRevision checked against live rev (draftRev 'aaaaaaaa' is stale vs live 'rev-live-2')
    const staleRev = await resolveWorkPreview({
      batchService,
      studio,
      projectId: 'proj_r3',
      batchId: 'batch-r3',
      workId: 'w-multi',
      expectedRevision: 'aaaaaaaa',
    });
    assert.equal(staleRev.available, false);
    assert.equal(staleRev.playable, false);
    assert.equal(staleRev.status, 'revision_mismatch');
    assert.equal(staleRev.revision, 'rev-live-2');

    // 3. Verified export in /exports -> playable exported_video without custom resolveDeliverable
    httpState.exports.wp_multi1 = {
      exports: [
        { id: 'del-real-1', status: 'completed', rev: 'rev-live-2', outputs: ['exports/final.mp4'] },
      ],
    };
    const playable = await resolveWorkPreview({
      batchService,
      studio,
      projectId: 'proj_r3',
      batchId: 'batch-r3',
      workId: 'w-multi',
      expectedRevision: 'rev-live-2',
    });
    assert.equal(playable.available, true);
    assert.equal(playable.playable, true);
    assert.equal(playable.status, 'playable');
    assert.equal(playable.previewKind, 'exported_video');
    assert.equal(playable.mediaRef, '/api/projects/wp_multi1/files/exports/final.mp4');

    // 4. Real empty tracks -> unavailable
    const empty = await resolveWorkPreview({ batchService, studio, projectId: 'proj_r3', batchId: 'batch-r3', workId: 'w-empty' });
    assert.equal(empty.available, false);
    assert.equal(empty.playable, false);
    assert.equal(empty.status, 'unavailable');

    // 5. Queued work uses work.state -> waiting
    const waiting = await resolveWorkPreview({ batchService, studio, projectId: 'proj_r3', batchId: 'batch-r3', workId: 'w-queue' });
    assert.equal(waiting.status, 'waiting');
    assert.equal(waiting.workState, 'queued');
  } finally {
    store.close();
  }
});

test('Round-3: setProjectDirector fails closed on storage failure and editingPrefs rolls back', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'no996-dir-fail-'));
  try {
    // 1. editingPrefs rollback when target path is a directory (flush fails)
    const badPath = join(dir, 'as-dir');
    mkdirSync(badPath, { recursive: true });
    const prefs = createEditingPrefs({ file: badPath });
    const writeRes = prefs.setDirector('proj_A1', 'sess_1');
    assert.equal(writeRes.ok, false);
    assert.equal(prefs.getDirector('proj_A1'), null);

    // 2. setProjectDirector rejects both set and clear when editingPrefs.setDirector fails
    const failingPrefs = {
      getDirector: () => 'sess_1',
      setDirector: () => ({ ok: false, error: 'EACCES' }),
    };
    const { setProjectDirector } = createProjectWorkTreeLoader({
      verifyProject: async (id) => ({ projectId: id, name: 'P' }),
      getSessionGateway: () => ({
        load: async () => ({ sessions: [{ id: 'sess_1', child: false }] }),
      }),
      getBatchService: async () => ({}),
      editingPrefs: failingPrefs,
    });

    await assert.rejects(
      setProjectDirector('proj_A1', 'sess_1'),
      err => err.code === 'DIRECTOR_PERSIST_FAILED' && err.status === 500,
    );
    await assert.rejects(
      setProjectDirector('proj_A1', null),
      err => err.code === 'DIRECTOR_PERSIST_FAILED' && err.status === 500,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test('M1-Stage1-Cleanup: stale rev-live-1 export degrades rev-live-2 film to timeline_render with historicalDeliverables, and inaccessible export is skipped', async () => {
  const storageDomain = makeStorageDomain();
  const store = await openBatchStore({ storageDomain, z });

  let headAllow = true;
  const http = {
    async get(url) {
      if (/^\/api\/projects\/wp_rev2$/.test(url)) {
        return {
          rev: 'rev-live-2',
          value: { tracks: [{ id: 'v1', kind: 'video', clips: [{ id: 'c1', src: 'a.mp4' }, { id: 'c2', src: 'b.mp4' }] }] },
          doc: { title: '新版时间轴' },
        };
      }
      if (/^\/api\/projects\/wp_rev2\/exports$/.test(url)) {
        return {
          exports: [
            { id: 'del-old-1', status: 'completed', rev: 'rev-live-1', outputs: ['exports/old.mp4'] },
            ...(headAllow ? [] : [{ id: 'del-cur-2', status: 'completed', rev: 'rev-live-2', outputs: ['exports/missing.mp4'] }]),
          ],
        };
      }
      throw new Error(`unexpected GET ${url}`);
    },
    async head(src) {
      return headAllow && !src.includes('missing.mp4');
    },
    async post() { throw new Error('post forbidden'); },
  };

  const studio = createStudioBatchPort({
    http,
    verifyProject: async (id) => ({ projectId: id, path: `/tmp/${id}` }),
  });
  const batchService = createBatchService({ store, studio });

  try {
    let doc = createBatchDocument({
      batchId: 'batch-rev-check',
      projectId: 'proj_rev',
      sourceSessionId: 'lead-1',
      sourceConversation: 'lead-1',
      works: [{ workId: 'w-rev', title: '版本校验作品' }],
    });
    doc = await store.create(doc);
    const saveStep = async (next) => { doc = await store.save(next, { expectedRevision: next.revision - 1 }); };
    await saveStep(applyWorkChange(doc, {
      workId: 'w-rev',
      expectedRevision: doc.revision,
      state: 'making',
      patch: { workProjectId: 'wp_rev2', partFolder: 'parts/w-rev', draftRev: 'aaaaaaaa' },
    }));
    await saveStep(applyWorkChange(doc, { workId: 'w-rev', expectedRevision: doc.revision, state: 'checking' }));
    await saveStep(applyWorkChange(doc, { workId: 'w-rev', expectedRevision: doc.revision, state: 'renderQueued' }));
    await saveStep(applyWorkChange(doc, { workId: 'w-rev', expectedRevision: doc.revision, state: 'rendering' }));
    await saveStep(recordDelivery(doc, { workId: 'w-rev', deliveryId: 'del-old-1', draftRev: 'aaaaaaaa', expectedRevision: doc.revision }));

    // Even WITHOUT expectedRevision, rev-live-1 export MUST NOT be marked playable for rev-live-2 film
    const degraded = await resolveWorkPreview({ batchService, studio, projectId: 'proj_rev', batchId: 'batch-rev-check', workId: 'w-rev' });
    assert.equal(degraded.status, 'timeline_render');
    assert.equal(degraded.previewKind, 'openfilm_timeline');
    assert.equal(degraded.playable, false);
    assert.equal(degraded.mediaRef, null);
    assert.equal(degraded.reason, 'historical_export_only');
    assert.equal(degraded.historicalDeliverables.length, 1);
    assert.equal(degraded.historicalDeliverables[0].revision, 'rev-live-1');
    assert.equal(degraded.historicalDeliverables[0].isHistorical, true);
    assert.equal(degraded.historicalDeliverables[0].reason, 'older_revision');

    // Inaccessible file via http.head is skipped and never marked playable
    headAllow = false;
    const blocked = await resolveWorkPreview({ batchService, studio, projectId: 'proj_rev', batchId: 'batch-rev-check', workId: 'w-rev' });
    assert.equal(blocked.playable, false);
    assert.equal(blocked.status, 'timeline_render');
    assert.equal(blocked.historicalDeliverables.length, 0);
  } finally {
    store.close();
  }
});
