import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BATCH_SCHEMA_VERSION,
  applyWorkChange,
  createBatchDocument,
  findWork,
  parseBatchDocument,
  publicBatchView,
  recordDelivery,
} from '../src/batch/batch-document.mjs';

const base = () => createBatchDocument({
  batchId: 'batch-abc123',
  projectId: 'proj123',
  sourceSessionId: 'session-1',
  works: [{ workId: 'work-a', title: '影片 A' }, { workId: 'work-b', title: '影片 B' }],
  now: 1000,
});

test('a new batch starts every work queued at revision zero', () => {
  const doc = base();
  assert.equal(doc.schemaVersion, BATCH_SCHEMA_VERSION);
  assert.equal(doc.revision, 0);
  assert.equal(doc.deliveryPolicy, 'autoDeliver', 'the default is the short automatic flow');
  assert.deepEqual(doc.works.map(work => work.state), ['queued', 'queued']);
  assert.deepEqual(doc.works[0].deliveryIds, []);
});

test('bad input is refused instead of normalized into something usable', () => {
  assert.throws(() => createBatchDocument({ batchId: 'x', projectId: 'proj123', works: [{ workId: 'work-a' }] }), /batch needs an id/);
  assert.throws(() => createBatchDocument({ batchId: 'batch-abc123', projectId: 'p', works: [{ workId: 'work-a' }] }), /project/);
  assert.throws(() => createBatchDocument({ batchId: 'batch-abc123', projectId: 'proj123', works: [] }), /at least one work/);
  assert.throws(() => createBatchDocument({ batchId: 'batch-abc123', projectId: 'proj123', deliveryPolicy: 'yolo', works: [{ workId: 'work-a' }] }), /deliveryPolicy/);
  assert.throws(() => createBatchDocument({ batchId: 'batch-abc123', projectId: 'proj123', works: [{ workId: 'work-a', state: 'making' }] }), /queued/);
  assert.throws(() => createBatchDocument({ batchId: 'batch-abc123', projectId: 'proj123', works: [{ workId: 'work-a' }, { workId: 'work-a' }] }), /unique/);
  assert.throws(() => createBatchDocument({ batchId: 'batch-abc123', projectId: 'proj123', works: [{ workId: 'work-a', surprise: 1 }] }), /unknown work field/);
  assert.throws(() => createBatchDocument({ batchId: 'batch-abc123', projectId: 'proj123', works: [{ workId: 'work-a', workProjectId: 'not a path' }] }), /OpenFilm project id/);
});

test('a stored batch reads back the same, and a foreign schema is refused', () => {
  const doc = base();
  const parsed = parseBatchDocument(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(parsed, doc);
  assert.throws(() => parseBatchDocument({ ...doc, schemaVersion: 99 }), /schema version/);
  assert.throws(() => parseBatchDocument({ ...doc, revision: -1 }), /revision/);
});

test('a stale write loses instead of overwriting newer state', () => {
  const doc = base();
  const moved = applyWorkChange(doc, { workId: 'work-a', expectedRevision: doc.revision, state: 'making', patch: { childId: 'child-1' }, now: 1500 });
  assert.equal(moved.revision, 1);
  assert.equal(findWork(moved, 'work-a').state, 'making');
  assert.equal(findWork(moved, 'work-a').childId, 'child-1');
  assert.throws(
    () => applyWorkChange(moved, { workId: 'work-b', expectedRevision: 0, state: 'making' }),
    error => error.code === 'BATCH_REVISION_CONFLICT',
  );
});

test('only the documented order of states is allowed', () => {
  let doc = base();
  assert.throws(() => applyWorkChange(doc, { workId: 'work-a', expectedRevision: 0, state: 'delivered' }), error => error.code === 'BATCH_TRANSITION');
  doc = applyWorkChange(doc, { workId: 'work-a', expectedRevision: 0, state: 'making' });
  assert.throws(() => applyWorkChange(doc, { workId: 'work-a', expectedRevision: 1, state: 'queued' }), error => error.code === 'BATCH_TRANSITION');
  doc = applyWorkChange(doc, { workId: 'work-a', expectedRevision: 1, state: 'checking' });
  doc = applyWorkChange(doc, { workId: 'work-a', expectedRevision: 2, state: 'reviewable' });
  doc = applyWorkChange(doc, { workId: 'work-a', expectedRevision: 3, state: 'renderQueued' });
  doc = applyWorkChange(doc, { workId: 'work-a', expectedRevision: 4, state: 'rendering' });
  assert.equal(findWork(doc, 'work-a').state, 'rendering');
});

test('stopping for the person needs a reason, and recovering clears it', () => {
  let doc = applyWorkChange(base(), { workId: 'work-b', expectedRevision: 0, state: 'making' });
  assert.throws(
    () => applyWorkChange(doc, { workId: 'work-b', expectedRevision: 1, state: 'needsAttention' }),
    /needsAttention needs a reason/,
  );
  doc = applyWorkChange(doc, { workId: 'work-b', expectedRevision: 1, state: 'needsAttention', patch: { lastError: { code: 'EXPORT_FAILED', message: '编码器没起来' } } });
  assert.equal(findWork(doc, 'work-b').lastError.code, 'EXPORT_FAILED');
  doc = applyWorkChange(doc, { workId: 'work-b', expectedRevision: 2, state: 'making' });
  assert.equal(findWork(doc, 'work-b').lastError, undefined, 'a recovered work does not keep the old reason');
});

test('a delivery is recorded once, only from rendering, with the revision it froze', () => {
  let doc = base();
  for (const state of ['making', 'checking', 'renderQueued', 'rendering']) {
    doc = applyWorkChange(doc, { workId: 'work-a', expectedRevision: doc.revision, state });
  }
  assert.throws(() => recordDelivery(doc, { workId: 'work-b', deliveryId: 'd1', draftRev: 'abcdef1234567890', expectedRevision: doc.revision }), error => error.code === 'BATCH_TRANSITION');
  assert.throws(() => recordDelivery(doc, { workId: 'work-a', deliveryId: 'd1', expectedRevision: doc.revision }), /froze/);
  const done = recordDelivery(doc, { workId: 'work-a', deliveryId: 'd1', draftRev: 'abcdef1234567890', expectedRevision: doc.revision });
  assert.equal(findWork(done, 'work-a').state, 'delivered');
  assert.deepEqual(findWork(done, 'work-a').deliveryIds, ['d1']);
  assert.throws(() => recordDelivery(done, { workId: 'work-a', deliveryId: 'd1', draftRev: 'abcdef1234567890', expectedRevision: done.revision }), /already recorded/);
});

test('the public view keeps ids apart and hides internals', () => {
  const doc = applyWorkChange(base(), { workId: 'work-a', expectedRevision: 0, state: 'making', patch: { childId: 'child-1', workProjectId: 'partproj1' } });
  const view = publicBatchView(doc);
  assert.equal(view.revision, 1);
  assert.equal(view.works[0].workId, 'work-a');
  assert.equal('childId' in view.works[0], false);
  assert.equal('workProjectId' in view.works[0], false);
  assert.equal(JSON.stringify(view).includes('child-1'), false);
});
