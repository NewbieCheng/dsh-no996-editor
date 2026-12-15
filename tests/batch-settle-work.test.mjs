// 子任务收工必须能把作品从 making 推进到 checking / needsAttention，
// 否则面板永远显示「制作中」（就是用户截图里 0/2 全是"制作中"的那个 bug）。
import assert from 'node:assert/strict';
import test from 'node:test';
import { createBatchDocument, settleWork } from '../src/batch/batch-document.mjs';

function doc(state = 'making') {
  const base = createBatchDocument({ batchId: 'batch-settle-1', projectId: 'pj123456', deliveryPolicy: 'autoDeliver', works: [{ workId: 'work-1', title: 'A 版' }] });
  return { ...base, works: base.works.map(w => ({ ...w, state })) };
}

test('a finished child moves its work out of making', () => {
  const next = settleWork(doc('making'), { workId: 'work-1', ok: true });
  assert.equal(next.works[0].state, 'checking');
  assert.ok(next.revision > 0);
});

test('a child that stopped without a draft needs attention, and says why', () => {
  const next = settleWork(doc('making'), { workId: 'work-1', ok: false, reason: '没有产出草稿' });
  assert.equal(next.works[0].state, 'needsAttention');
  assert.deepEqual(next.works[0].lastError, { code: 'BATCH_CHILD_FAILED', message: '没有产出草稿' });
});

test('settling twice is idempotent, not an error', () => {
  const once = settleWork(doc('making'), { workId: 'work-1', ok: true });
  const twice = settleWork(once, { workId: 'work-1', ok: true });
  assert.equal(twice, once);
});

test('an impossible transition is refused rather than guessed', () => {
  assert.throws(() => settleWork(doc('queued'), { workId: 'work-1', ok: true }), /BATCH_TRANSITION|settle/);
});
