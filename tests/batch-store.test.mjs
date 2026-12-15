import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { applyWorkChange, createBatchDocument, parseBatchDocument } from '../src/batch/batch-document.mjs';
import { BATCH_MAX_BYTES, openBatchStore } from '../src/batch/batch-store.mjs';

/** The two halves of a storageDomain the store uses: `open` and `table`. */
function facility() {
  const opened = [];
  return {
    opened,
    async open(spec) {
      const tables = new Map();
      for (const [name, tableSpec] of Object.entries(spec.tables)) tables.set(name, { spec: tableSpec, rows: new Map() });
      const domain = {
        name: spec.name,
        spec,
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
        async close() { domain.closed = true; },
      };
      opened.push(domain);
      return domain;
    },
  };
}

const doc = () => createBatchDocument({
  batchId: 'batch-abc123',
  projectId: 'proj123',
  works: [{ workId: 'work-a', title: '影片 A' }],
  now: 1000,
});

async function storeFor(f = facility()) {
  return { store: await openBatchStore({ storageDomain: f, z }), facility: f };
}

test('a batch survives a round trip through the domain record', async () => {
  const { store } = await storeFor();
  const saved = await store.create(doc());
  assert.deepEqual(saved, doc());
  assert.deepEqual(store.get('batch-abc123'), doc());
  assert.deepEqual(store.list('proj123').map(row => row.batchId), ['batch-abc123']);
  assert.deepEqual(store.list('otherproj'), [], 'another project sees nothing');
  await store.close();
});

test('an id is never reused, and a save must advance by exactly one revision', async () => {
  const { store } = await storeFor();
  await store.create(doc());
  await assert.rejects(store.create(doc()), error => error.code === 'BATCH_STORE_EXISTS');

  const next = applyWorkChange(doc(), { workId: 'work-a', expectedRevision: 0, state: 'making' });
  assert.equal(next.revision, 1);
  await store.save(next, { expectedRevision: 0 });
  assert.equal(store.get('batch-abc123').revision, 1);

  // Two callers that both read revision 0: only the first can win.
  const stale = applyWorkChange(doc(), { workId: 'work-a', expectedRevision: 0, state: 'making' });
  await assert.rejects(store.save(stale, { expectedRevision: 0 }), error => error.code === 'BATCH_REVISION_CONFLICT');

  const skipped = { ...next, revision: 3 };
  await assert.rejects(store.save(skipped, { expectedRevision: 1 }), /advance the revision by one/);
  await store.close();
});

test('concurrent writes to one batch are serialized, so the last reader sees a real revision', async () => {
  const { store } = await storeFor();
  await store.create(doc());
  const first = applyWorkChange(doc(), { workId: 'work-a', expectedRevision: 0, state: 'making' });
  const second = applyWorkChange(first, { workId: 'work-a', expectedRevision: 1, state: 'checking' });
  const results = await Promise.allSettled([
    store.save(first, { expectedRevision: 0 }),
    store.save(second, { expectedRevision: 1 }),
  ]);
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[1].status, 'fulfilled');
  assert.equal(store.get('batch-abc123').revision, 2);
  assert.equal(store.get('batch-abc123').works[0].state, 'checking');
  await store.close();
});

test('an invalid stored record is refused, not silently repaired', async () => {
  const { store, facility: f } = await storeFor();
  await store.create(doc());
  const domain = f.opened[0];
  // A record whose text no longer parses (a hand-edited or older producer).
  await domain.table('batches').put('batch-abc123', { batchId: 'batch-abc123', projectId: 'proj123', data: '{"schemaVersion":1}' });
  assert.throws(() => store.get('batch-abc123'), error => error.code === 'BATCH_INVALID' || error.code === 'BATCH_STORE_INVALID');
  await store.close();
});

test('a record over the size limit is refused before it is written', async () => {
  const { store } = await storeFor();
  const big = doc();
  big.works[0].title = 'x'.repeat(BATCH_MAX_BYTES);
  await assert.rejects(store.create(big), error => error.code === 'BATCH_STORE_SIZE' || error.code === 'BATCH_INVALID');
  await store.close();
});

test('removing a batch touches only that record', async () => {
  const { store } = await storeFor();
  await store.create(doc());
  assert.equal(await store.remove('batch-abc123'), true);
  assert.equal(store.get('batch-abc123'), undefined);
  assert.equal(await store.remove('batch-abc123'), false);
  await store.close();
});

test('a store without the domain facility refuses to open', async () => {
  await assert.rejects(openBatchStore({ z }), error => error.code === 'BATCH_STORE_DEPENDENCY');
  await assert.rejects(openBatchStore({ storageDomain: facility() }), error => error.code === 'BATCH_STORE_DEPENDENCY');
});

test('the parsed document keeps the same shape a caller handed in', async () => {
  const { store } = await storeFor();
  await store.create(doc());
  assert.deepEqual(parseBatchDocument(store.get('batch-abc123')), doc());
  await store.close();
});
