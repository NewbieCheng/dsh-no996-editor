import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  BATCH_STATE_LABELS,
  NO996_BATCH_CSS,
  createBatchPanel,
  summarizeBatches,
  workDetail,
} from '../src/ui/batch-panel.mjs';

const batch = (id, works, deliveryPolicy = 'autoDeliver') => ({ batchId: id, deliveryPolicy, revision: 1, works });

test('no batch means no chip: a normal editing session looks unchanged', () => {
  const empty = summarizeBatches([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.label, '');
  assert.equal(summarizeBatches(undefined).count, 0);
  assert.equal(typeof createBatchPanel(() => {}), 'function');
});

test('the chip counts the latest batch and warns about works that need a person', () => {
  const summary = summarizeBatches([
    batch('batch-late1', [{ workId: 'a', state: 'delivered' }, { workId: 'b', state: 'rendering' }, { workId: 'c', state: 'delivered' }]),
    batch('batch-early', [{ workId: 'd', state: 'delivered' }]),
  ]);
  assert.equal(summary.count, 2);
  assert.equal(summary.label, '制片 2/3', 'the latest batch is what the chip counts');
  assert.equal(summary.total, 4);
  assert.equal(summary.done, 3);
  assert.equal(summary.stalled, 0);

  const stalled = summarizeBatches([batch('batch-late1', [{ workId: 'a', state: 'needsAttention' }])]);
  assert.equal(stalled.label, '制片 0/1');
  assert.equal(stalled.stalled, 1);
});

test('each work says what happened in plain words', () => {
  assert.equal(workDetail({ state: 'making' }), '制作中');
  assert.equal(workDetail({ state: 'needsAttention', lastError: { code: 'BATCH_PART_UNOPENED', message: '建不出作品影片' } }), '需要你处理：建不出作品影片');
  assert.equal(workDetail({ state: 'delivered', deliveryIds: ['d1', 'd2'] }), '已交付（2 个成片）');
  assert.equal(workDetail({ state: 'unknown-state' }), 'unknown-state', 'an unknown state is shown rather than hidden');
  assert.equal(workDetail(null), '');
  assert.equal(BATCH_STATE_LABELS.delivered, '已交付');
});

test('the panel reads only, through the Host route, and never starts a batch', () => {
  const source = String(createBatchPanel);
  assert.match(source, /action: 'list'/);
  assert.doesNotMatch(source, /action: 'start'/, 'the browser does not decide how many films to make');
  const body = `${source}`;
  assert.doesNotMatch(body, /localStorage/, 'no cached progress to disagree with the Host');
});

test('the chip and list use semantic tokens, not hard-coded colours', () => {
  assert.doesNotMatch(NO996_BATCH_CSS, /#[0-9a-fA-F]{3,8}\b/);
  const withoutShadow = NO996_BATCH_CSS.replace(/color-mix\(in srgb,\s*CanvasText[^)]*\)/g, '');
  assert.doesNotMatch(withoutShadow, /\b(?:rgb|rgba|hsl|hsla)\(/);
  for (const line of NO996_BATCH_CSS.split('\n')) {
    const rule = line.trim();
    if (!rule || !rule.includes('{')) continue;
    assert.match(rule, /\[data-no996-batch/, `unscoped rule: ${rule}`);
  }
});

test('the chip belongs to the editing surface, never to the OpenFilm page or a shell corner', () => {
  const entry = readFileSync(new URL('../src/studio/studio-entry.js', import.meta.url), 'utf8');
  assert.doesNotMatch(entry, /id: 'no996-batch-panel'/, 'no second overlay seat for the batch chip');
  assert.doesNotMatch(entry, /h\(BatchPanel, \{/, 'the shell chip retired: the page owns the entry now');
  const diff = readFileSync(new URL('../vendor/official-shell/patch.diff', import.meta.url), 'utf8');
  assert.match(diff, /BatchProgressPill/, 'the progress entry lives in the upstream composer row');
  // The page inside is never modified: no injection into the OpenFilm document.
  const panel = readFileSync(new URL('../src/ui/batch-panel.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(panel, /contentDocument|querySelectorAll|appendChild\(document/, 'no DOM writes into the editing page');
  assert.doesNotMatch(NO996_BATCH_CSS, /position:\s*fixed;right:16px;bottom:56px/, 'the old shell-corner placement is gone');
});
