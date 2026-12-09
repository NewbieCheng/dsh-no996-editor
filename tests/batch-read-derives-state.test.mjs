// 面板读到批次时，作品状态必须跟着子会话的真实情况走，否则永远显示「制作中」。
import assert from 'node:assert/strict';
import test from 'node:test';
import { createBatchService } from '../src/batch/service.mjs';
import { createBatchDocument } from '../src/batch/batch-document.mjs';

function makeStore(doc) {
  let saved = doc;
  return {
    get: () => saved,
    list: () => [saved],
    listAll: () => [saved],
    save(next) { saved = next; return Promise.resolve(next); },
    close() {},
  };
}

function service(childStatus) {
  const doc = createBatchDocument({ batchId: 'batch-derive-1', projectId: 'pj123456', deliveryPolicy: 'autoDeliver', works: [{ workId: 'work-1', title: 'A 版' }] });
  const withChild = { ...doc, works: doc.works.map(w => ({ ...w, state: 'making', childId: 'child-1', workProjectId: 'pjchild01' })) };
  const store = makeStore(withChild);
  return { api: createBatchService({ store, studio: {}, subagents: {}, childStatus }), store };
}

test('a child that is still running keeps its work in making', () => {
  const { api } = service(() => ({ done: false }));
  assert.equal(api.read('batch-derive-1').works[0].state, 'making');
});

test('a child that stopped moves the work to checking — never straight to delivered', () => {
  const { api } = service(() => ({ done: true, ok: true }));
  assert.equal(api.read('batch-derive-1').works[0].state, 'checking');
});

test('a stalled status query leaves the stored state alone', () => {
  const { api } = service(() => undefined);
  assert.equal(api.read('batch-derive-1').works[0].state, 'making');
});

test('without a childStatus port the read is unchanged', () => {
  const { api } = service(undefined);
  assert.equal(api.read('batch-derive-1').works[0].state, 'making');
});

test('the public view names each work\'s conversation, so the sidebar can mark it', async () => {
  const { publicBatchView, createBatchDocument } = await import('../src/batch/batch-document.mjs');
  const doc = createBatchDocument({ batchId: 'batch-conv-1', projectId: 'pj123456', deliveryPolicy: 'autoDeliver', works: [{ workId: 'work-1', title: 'A 版' }] });
  const withConv = { ...doc, works: doc.works.map(w => ({ ...w, conversation: 'work-1-c1' })) };
  assert.equal(publicBatchView(withConv).works[0].conversation, 'work-1-c1');
});
