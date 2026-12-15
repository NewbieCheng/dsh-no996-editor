import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkTree } from '../src/project/work-tree.mjs';

test('P2: buildWorkTree groups director, mainFilm, batches, unattributed and deduplicates by ID', () => {
  const tree = buildWorkTree({
    projectId: 'proj-1',
    projectTitle: '测试项目',
    directorSessionId: 'sess-dir',
    sessions: [
      { id: 'sess-dir', title: '总导演', running: false },
      { id: 'sess-dir', title: '总导演重复', running: false }, // duplicate ID
      { id: 'sess-main-1', title: '初剪讨论', running: false },
      { id: 'sess-main-2', title: '同名对话', running: false },
      { id: 'sess-main-3', title: '同名对话', running: false }, // same title, distinct ID -> kept
      { id: 'work-w1', title: '作品 A 子会话', running: true }, // child session -> excluded from mainFilm
    ],
    batches: [
      {
        batchId: 'batch-1',
        sourceConversation: 'sess-dir',
        sourceSessionId: 'root-1',
        works: [
          { workId: 'w1', title: '竖版 A', state: 'making', workProjectId: 'wp-1', conversation: 'work-w1', childId: 'c1' },
          { workId: 'w2', title: '横版 B', state: 'needsAttention', workProjectId: null, chatUnbound: true },
        ],
      },
      {
        batchId: 'batch-legacy',
        // no sourceConversation -> unattributed
        works: [{ workId: 'w-old', title: '历史作品', state: 'reviewable', workProjectId: 'wp-old', conversation: 'work-old' }],
      },
    ],
  });

  assert.equal(tree.director.sessionId, 'sess-dir');
  assert.equal(tree.mainFilm.length, 3);
  assert.equal(tree.batches.length, 1);
  assert.equal(tree.batches[0].works[0].readOnly, false);
  assert.equal(tree.batches[0].works[0].chatTarget.kind, 'child');
  assert.equal(tree.batches[0].works[1].readOnly, true);
  assert.equal(tree.batches[0].works[1].chatTarget, null);
  assert.equal(tree.unattributed.length, 1);
  assert.equal(tree.unattributed[0].unattributed, true);
  assert.equal(tree.unattributed[0].works[0].readOnly, true);
});

test('P2: buildWorkTree never guesses director when directorSessionId is not explicitly set', () => {
  const tree = buildWorkTree({
    projectId: 'proj-1',
    sessions: [{ id: 'sess-1', title: '最近对话' }],
    batches: [],
  });
  assert.equal(tree.director, null);
  assert.equal(tree.mainFilm.length, 1);
});
