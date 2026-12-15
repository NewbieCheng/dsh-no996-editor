/**
 * Persistence for batch documents, over the Host's `storageDomain` facility.
 *
 * One record per batch, keyed by `batchId`, the document stored as JSON text so
 * a schema change is a deliberate decode failure rather than a silent shape
 * shift. Writes are serialized per batch and carry the revision the caller read;
 * a stale write is refused instead of overwriting a newer one — the person's
 * panel action and the model's instruction both arrive here.
 *
 * This store holds business state only: no absolute paths, no credentials, no
 * session transcripts. It never touches a project folder.
 */
import { createBatchDocument, parseBatchDocument } from './batch-document.mjs';

export const BATCH_DOMAIN = 'no996_batch';
export const BATCH_MAX_BYTES = 512 * 1024;

const BATCH_ID = /^[A-Za-z0-9_-]{6,64}$/;
const PROJECT_ID = /^[A-Za-z0-9_-]{6,40}$/;

const fail = (code, message, cause) => Object.assign(new Error(message), { code, ...(cause ? { cause } : {}) });

/**
 * @param {{ storageDomain: object, z: object }} options
 */
export async function openBatchStore({ storageDomain, z } = {}) {
  if (typeof storageDomain?.open !== 'function' || typeof z?.object !== 'function') {
    throw fail('BATCH_STORE_DEPENDENCY', 'storageDomain and Zod are required to store batches');
  }
  const domain = await storageDomain.open({
    name: BATCH_DOMAIN,
    version: 1,
    layout: 'per-record',
    tables: {
      batches: {
        valueSchema: z.object({
          batchId: z.string().regex(BATCH_ID),
          projectId: z.string().regex(PROJECT_ID),
          data: z.string().max(BATCH_MAX_BYTES),
        }).strict(),
      },
    },
  });
  const table = domain.table('batches');
  const queues = new Map();
  let closing = false;

  function encode(doc) {
    let text;
    try { text = JSON.stringify(doc); } catch (cause) { throw fail('BATCH_STORE_INPUT', 'a batch must be JSON serializable', cause); }
    if (Buffer.byteLength(text, 'utf8') > BATCH_MAX_BYTES) throw fail('BATCH_STORE_SIZE', 'the batch record exceeds its size limit');
    return text;
  }

  function decode(record, batchId) {
    if (!record) return undefined;
    if (record.batchId !== batchId) throw fail('BATCH_STORE_COLLISION', 'the stored batch identity does not match its key');
    let raw;
    try { raw = JSON.parse(record.data); } catch (cause) { throw fail('BATCH_STORE_INVALID', 'the stored batch is not JSON', cause); }
    return parseBatchDocument(raw);
  }

  /** One operation at a time per batch, so two callers cannot interleave a read and a write. */
  function serialize(batchId, operation) {
    if (closing) return Promise.reject(fail('BATCH_STORE_CLOSED', 'the batch store is closing'));
    const previous = queues.get(batchId);
    const pending = (previous ? previous.catch(() => {}) : Promise.resolve()).then(operation);
    queues.set(batchId, pending.catch(() => {}));
    return pending;
  }

  return {
    /** The stored batch, or undefined. */
    get(batchId) {
      if (!BATCH_ID.test(batchId ?? '')) throw fail('BATCH_STORE_INPUT', 'a batch id is required');
      return decode(table.get(batchId), batchId);
    },

    /** The batches of one project, newest first. */
    list(projectId) {
      if (!PROJECT_ID.test(projectId ?? '')) throw fail('BATCH_STORE_INPUT', 'a project id is required');
      const rows = [];
      for (const [batchId, record] of table.entries()) {
        if (record?.projectId !== projectId) continue;
        const doc = decode(record, batchId);
        if (doc) rows.push(doc);
      }
      return rows.sort((a, b) => b.createdAt - a.createdAt);
    },

    /** Every batch in this Host's store, newest first, capped: the panel's default view. */
    listAll(limit = 20) {
      const rows = [];
      for (const [batchId, record] of table.entries()) {
        const doc = decode(record, batchId);
        if (doc) rows.push(doc);
      }
      return rows.sort((a, b) => b.createdAt - a.createdAt).slice(0, Math.max(1, limit));
    },

    /** Resolve an exact child among this plugin's batch records, never by name. */
    findByChild(childId) {
      let match;
      for (const [batchId, record] of table.entries()) {
        const doc = decode(record, batchId);
        for (const work of doc?.works ?? []) {
          if (work.childId !== childId || !work.workProjectId || !work.conversation) continue;
          if (match) return undefined;
          match = { batchId, workId: work.workId, projectId: work.workProjectId, conversationId: work.conversation };
        }
      }
      return match;
    },

    /** Write a new batch. An existing id is refused: ids are never reused. */
    create(doc) {
      const batchId = doc?.batchId;
      if (!BATCH_ID.test(batchId ?? '')) throw fail('BATCH_STORE_INPUT', 'a batch id is required');
      return serialize(batchId, async () => {
        if (table.get(batchId)) throw fail('BATCH_STORE_EXISTS', 'that batch id is already stored');
        // Validating on create catches a hand-built document before it is durable.
        const checked = parseBatchDocument(doc);
        if (checked.revision !== 0) throw fail('BATCH_STORE_INPUT', 'a new batch starts at revision zero');
        await table.put(batchId, { batchId, projectId: checked.projectId, data: encode(checked) });
        return checked;
      });
    },

    /**
     * Replace a batch the caller already read. `expectedRevision` guards the
     * write; the document in the request is what gets stored.
     */
    save(doc, { expectedRevision } = {}) {
      const batchId = doc?.batchId;
      if (!BATCH_ID.test(batchId ?? '')) throw fail('BATCH_STORE_INPUT', 'a batch id is required');
      return serialize(batchId, async () => {
        const current = decode(table.get(batchId), batchId);
        if (!current) throw fail('BATCH_STORE_MISSING', 'that batch is not stored');
        if (expectedRevision !== current.revision) throw fail('BATCH_REVISION_CONFLICT', 'the batch changed since this write was read');
        if (doc.revision !== expectedRevision + 1) throw fail('BATCH_STORE_INPUT', 'a save must advance the revision by one');
        const checked = parseBatchDocument(doc);
        await table.put(batchId, { batchId, projectId: checked.projectId, data: encode(checked) });
        return checked;
      });
    },

    /** Remove a batch and nothing else: no project, part film or session is touched. */
    remove(batchId) {
      if (!BATCH_ID.test(batchId ?? '')) throw fail('BATCH_STORE_INPUT', 'a batch id is required');
      return serialize(batchId, async () => {
        if (!table.get(batchId)) return false;
        await table.delete(batchId);
        return true;
      });
    },

    close() {
      if (closing) return Promise.resolve();
      closing = true;
      return Promise.allSettled([...queues.values()]).then(() => domain.close());
    },
  };
}
