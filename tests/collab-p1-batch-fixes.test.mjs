import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateOpaqueWorkId, workSlug } from '../src/batch/film-target.mjs';
import { createBatchTool } from '../src/tools/batch-tool.mjs';
import { createBatchDocument } from '../src/batch/batch-document.mjs';
import { createBatchService } from '../src/batch/service.mjs';

test('P1: generateOpaqueWorkId avoids pure-Chinese title collisions and satisfies workSlug', () => {
  const used = new Set();
  const ids = new Set();
  for (let i = 0; i < 20; i++) {
    const id = generateOpaqueWorkId(used);
    assert.equal(workSlug(id), id);
    assert.equal(ids.has(id), false);
    ids.add(id);
  }
});

test('P1: batch_tool assigns distinct opaque workIds for identical Chinese titles across batches', async () => {
  const seenWorkIds = [];
  const tool = createBatchTool({
    isProjectAgent: () => true,
    projectOf: () => ({ projectId: 'proj-1', conversation: 'conv-1', sessionId: 'sess-1' }),
    capability: async () => ({ ok: true }),
    confirmStart: async () => true,
    service: async () => ({
      describe: () => ({ ok: true }),
      async startBatch({ works }) {
        for (const w of works) seenWorkIds.push(w.workId);
        return { view: { works: works.map(w => ({ ...w, state: 'making' })) } };
      },
    }),
  });

  await tool.execute({ action: 'start', works: [{ title: '产品宣传片' }] }, { agent: {} });
  await tool.execute({ action: 'start', works: [{ title: '产品宣传片' }] }, { agent: {} });
  assert.equal(seenWorkIds.length, 2);
  assert.notEqual(seenWorkIds[0], seenWorkIds[1]);
});

test('P1: startWork pre-checks live parent BEFORE createPart (no orphan parts) and listPage reaches 21st+ batch', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'no996-p1-batch-'));
  // Use in-memory mock store for deterministic pagination & pre-check
  const docs = new Map();
  const memStore = {
    async create(doc) { const saved = { ...doc, revision: 1 }; docs.set(doc.batchId, saved); return saved; },
    async save(doc) { const saved = { ...doc, revision: (doc.revision ?? 0) + 1 }; docs.set(doc.batchId, saved); return saved; },
    get: (id) => docs.get(id) ?? null,
    list: (projectId) => [...docs.values()].filter(d => d.projectId === projectId).reverse(),
    listAll: () => [...docs.values()].reverse(),
    close: () => {},
  };

  let createPartCalls = 0;
  const svc = createBatchService({
    store: memStore,
    studio: {
      verifyProject: async (id) => ({ projectId: id, path: dir }),
      readFilm: async () => ({ value: { tracks: [{ id: 'v1', clips: [] }] } }),
      createPart: async () => { createPartCalls += 1; return { folder: 'parts/p1' }; },
      openPart: async () => ({ projectId: 'part-1', path: dir }),
    },
    subagents: {
      getProvider: () => ({ name: 'spawn', inheritsParentContext: false, capabilities: { agentPreset: true } }),
      startActivation: () => ({ childId: 'c1', result: Promise.resolve({ stopReason: 'completed' }) }),
    },
    resolveAgent: () => null, // dead/missing parent
  });

  try {
    const res = await svc.startBatch({
      batchId: 'b-dead-parent',
      projectId: 'proj-1',
      sourceSessionId: 'sess-dead',
      works: [{ workId: 'w-dead1', title: '测试片' }],
    });
    assert.equal(createPartCalls, 0, 'createPart must NOT be called when parentAgent is missing');
    assert.equal(res.view.works[0].state, 'needsAttention');

    // Populate 25 batches (including 1 unattributed legacy batch)
    for (let i = 1; i <= 25; i++) {
      const bid = `batch-${100 + i}`;
      docs.set(bid, createBatchDocument({
        batchId: bid,
        projectId: 'proj-1',
        ...(i === 1 ? {} : { sourceConversation: 'conv-main' }),
        works: [{ workId: `w-${100 + i}`, title: `片 ${i}` }],
      }));
    }

    const page1 = svc.listPage('proj-1', { cursor: 0, limit: 20 });
    assert.equal(page1.batches.length, 20);
    assert.equal(page1.nextCursor, 20);
    const page2 = svc.listPage('proj-1', { cursor: page1.nextCursor, limit: 20 });
    assert.equal(page2.batches.length, 6);
    assert.equal(page2.nextCursor, null);
    assert.equal(page2.batches.some(b => b.unattributed === true), true);

    // strictConversation excludes unattributed legacy records
    const strict = svc.listPage('proj-1', { conversation: 'conv-main', strictConversation: true, limit: 50 });
    assert.equal(strict.total, 24);
    assert.equal(strict.batches.some(b => b.unattributed === true), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
