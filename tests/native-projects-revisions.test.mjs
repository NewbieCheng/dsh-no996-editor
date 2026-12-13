import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createRevisionStore } from '../src/host/revisions/revision-store.mjs';
import { createProjectStore, assertInsideRoot } from '../src/domain/projects/project-store.mjs';
import { createEmptyWorkDocument, applyEditOps } from '../src/domain/edit/edit-engine.mjs';
import { createNativeFixtureRoot } from './native/fixtures/native-fixtures.mjs';

test('A1: same-name distinct-path isolation, path traversal guard, archive non-destructive', async () => {
  const fx = createNativeFixtureRoot();
  try {
    const revStore = createRevisionStore();
    const store = createProjectStore({ storageRoot: fx.storageRoot, projectsBaseDir: join(fx.root, 'projects'), revisionStore: revStore });

    const p = await store.createProject({ name: fx.sameName, rootDir: fx.projectPDir });
    const q = await store.createProject({ name: fx.sameName, rootDir: fx.projectQDir });
    assert.notEqual(p.projectId, q.projectId);

    const wA = await store.createWork({ projectId: p.projectId, title: '作品 A' });
    const wB = await store.createWork({ projectId: q.projectId, title: '作品 B' });
    assert.notEqual(wA.workId, wB.workId);

    // Path traversal must be rejected
    assert.throws(() => assertInsideRoot(fx.projectPDir, '../project-q/assets/intro.txt'), /escapes project root/i);

    // Archiving updates view flag without deleting works
    await store.setViewFlags({ projectId: p.projectId, archived: true });
    const activeList = await store.list({ filter: 'all' });
    assert.equal(activeList.some(x => x.projectId === p.projectId), false);
    const archivedList = await store.list({ filter: 'archived' });
    assert.equal(archivedList.some(x => x.projectId === p.projectId), true);
    const reopened = await store.open(p.projectId);
    assert.equal(reopened.works.length, 1);
  } finally {
    fx.cleanup();
  }
});

test('A1: CAS revision conflict, opId idempotency, and restore', async () => {
  const fx = createNativeFixtureRoot();
  try {
    const revStore = createRevisionStore();
    const workDir = join(fx.projectPDir, 'works', 'w1');
    const doc0 = createEmptyWorkDocument({ workId: 'w1', title: 'Work 1' });
    const init = await revStore.initBranch({ workDir, branchId: 'main', document: doc0 });

    const ops1 = [{ type: 'setSubtitle', subtitle: { id: 's1', trackId: 'sub1', at: 0, duration: 240000, text: 'V1' } }];
    const doc1 = applyEditOps(doc0, ops1).document;

    const r1 = await revStore.commitRevision({
      workDir,
      branchId: 'main',
      expectedRevision: init.revision,
      opId: 'op-1',
      payload: ops1,
      document: doc1,
    });
    assert.equal(r1.deduplicated, false);

    // Same opId + same payload returns deduplicated revision
    const r1Dup = await revStore.commitRevision({
      workDir,
      branchId: 'main',
      expectedRevision: init.revision,
      opId: 'op-1',
      payload: ops1,
      document: doc1,
    });
    assert.equal(r1Dup.deduplicated, true);
    assert.equal(r1Dup.revision, r1.revision);

    // Same opId + different payload fails with CONFLICT
    await assert.rejects(
      revStore.commitRevision({
        workDir,
        branchId: 'main',
        expectedRevision: r1.revision,
        opId: 'op-1',
        payload: [{ type: 'setTrackLock', trackId: 'v1', locked: true }],
        document: doc1,
      }),
      err => err.code === 'CONFLICT',
    );

    // Stale expectedRevision fails with CONFLICT
    await assert.rejects(
      revStore.commitRevision({
        workDir,
        branchId: 'main',
        expectedRevision: init.revision,
        opId: 'op-2',
        payload: ops1,
        document: doc1,
      }),
      err => err.code === 'CONFLICT',
    );

    // Restore creates a new revision with doc0 content
    const restored = await revStore.commitRevision({
      workDir,
      branchId: 'main',
      expectedRevision: r1.revision,
      opId: 'op-restore',
      payload: { restore: init.revision },
      document: doc0,
    });
    assert.equal(restored.document.subtitles.length, 0);
  } finally {
    fx.cleanup();
  }
});
