import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TICKS_PER_SECOND,
  framesToTicks,
  formatTimecode,
  createEmptyWorkDocument,
  applyEditOps,
  diffDocuments,
  mergeCandidate,
} from '../src/domain/edit/edit-engine.mjs';

test('A5: rational timebase, edit ops, lock & overlap rejection', () => {
  assert.equal(framesToTicks(30, [30, 1]), TICKS_PER_SECOND);
  assert.equal(formatTimecode(TICKS_PER_SECOND * 2, [30, 1]), '00:02:00');

  const doc0 = createEmptyWorkDocument({ workId: 'w1', title: 'Edit Test' });
  const r1 = applyEditOps(doc0, [
    {
      type: 'insertClip',
      trackId: 'v1',
      clip: { id: 'c1', assetId: 'a1', kind: 'video', at: 0, in: 0, duration: TICKS_PER_SECOND * 4, volume: 1 },
    },
  ]);
  assert.equal(r1.document.tracks[0].clips.length, 1);

  // Overlap rejected
  assert.throws(() => applyEditOps(r1.document, [
    {
      type: 'insertClip',
      trackId: 'v1',
      clip: { id: 'c2', assetId: 'a2', kind: 'video', at: TICKS_PER_SECOND * 2, in: 0, duration: TICKS_PER_SECOND * 2, volume: 1 },
    },
  ]), err => err.code === 'CONFLICT');

  // Split clip
  const r2 = applyEditOps(r1.document, [
    { type: 'splitClip', trackId: 'v1', clipId: 'c1', splitAt: TICKS_PER_SECOND * 2, newClipId: 'c1-b' },
  ]);
  assert.equal(r2.document.tracks[0].clips.length, 2);
  assert.equal(r2.document.tracks[0].clips[1].id, 'c1-b');

  // Lock track rejects edit
  const r3 = applyEditOps(r2.document, [{ type: 'setTrackLock', trackId: 'v1', locked: true }]);
  assert.throws(() => applyEditOps(r3.document, [
    { type: 'deleteClip', trackId: 'v1', clipId: 'c1' },
  ]), err => err.code === 'CONFLICT');
});

test('A5: disjoint auto-merge succeeds, overlapping subtitle edit conflicts', () => {
  const base = createEmptyWorkDocument({ workId: 'w1', title: 'Merge Test' });
  const userOp = [{ type: 'setSubtitle', subtitle: { id: 'sub-1', trackId: 'sub1', at: 0, duration: TICKS_PER_SECOND, text: '用户标题' } }];
  const head = applyEditOps(base, userOp).document;

  // Conflicting candidate modifies same subtitle
  const conflictOp = [{ type: 'setSubtitle', subtitle: { id: 'sub-1', trackId: 'sub1', at: 0, duration: TICKS_PER_SECOND, text: 'Agent标题' } }];
  const candConflict = applyEditOps(base, conflictOp).document;
  const conflictMerge = mergeCandidate({ baseDoc: base, headDoc: head, candidateDoc: candConflict, candidateOps: conflictOp });
  assert.equal(conflictMerge.ok, false);
  assert.equal(conflictMerge.code, 'CONFLICT');

  // Disjoint candidate inserts audio clip on a1
  const audioOp = [{
    type: 'insertClip',
    trackId: 'a1',
    clip: { id: 'bgm-1', assetId: 'bgm', kind: 'audio', at: 0, in: 0, duration: TICKS_PER_SECOND * 3, volume: 0.8 },
  }];
  const candAudio = applyEditOps(base, audioOp).document;
  const okMerge = mergeCandidate({ baseDoc: base, headDoc: head, candidateDoc: candAudio, candidateOps: audioOp });
  assert.equal(okMerge.ok, true);
  assert.equal(okMerge.mergedDocument.subtitles[0].text, '用户标题');
  assert.equal(okMerge.mergedDocument.tracks[1].clips.length, 1);

  const diff = diffDocuments(base, okMerge.mergedDocument);
  assert.equal(diff.hasChanges, true);
  assert.equal(diff.added.length, 2);
});
