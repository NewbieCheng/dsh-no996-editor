import test from 'node:test';
import assert from 'node:assert/strict';
import { inferAutoFilmPhase } from '../src/native/film-intent.mjs';
import { authorizeAction } from '../src/native/step-policy.mjs';

test('export status is a read; only an explicit request selects production in auto mode', () => {
  for (const text of ['导出', '请导出', '帮我导出一下视频', '直接导出成片']) assert.equal(inferAutoFilmPhase(text), 'produce');
  for (const text of ['不要导出', '为什么不能导出', '查看导出状态', '导出？']) assert.notEqual(inferAutoFilmPhase(text), 'produce');
  for (const phase of ['chat', 'design']) {
    const state = { isFilmPreset: true, scope: 'bound', phase };
    assert.equal(authorizeAction('no996_export', { action: 'status' }, state).allow, true);
    for (const args of [{ kind: 'video' }, { action: 'cancel' }, { action: 'start', format: 'status' }]) {
      assert.equal(authorizeAction('no996_export', args, state).allow, false);
    }
  }
});

test('only short, explicit single-film requests select a first-step phase', () => {
  for (const text of ['帮我做一条视频', '请制作一支宣传视频', '开始剪辑视频', '帮我做条片']) {
    assert.equal(inferAutoFilmPhase(text), 'produce', text);
  }
  for (const text of ['什么是分镜？', '解释一下剪辑', '介绍一下时间轴']) {
    assert.equal(inferAutoFilmPhase(text), 'chat', text);
  }
  for (const text of ['帮我设计分镜', '先写一份剪辑方案', '请规划导演方案']) {
    assert.equal(inferAutoFilmPhase(text), 'design', text);
  }
});

test('anchored specialist requests select an existing phase without inventing actions', () => {
  for (const text of ['请列出项目素材', '帮我搜索剪辑模板', '请降低背景音乐音量']) {
    assert.equal(inferAutoFilmPhase(text), 'design', text);
  }
  for (const text of ['转写这段口播', '请给这段人像抠像']) {
    assert.equal(inferAutoFilmPhase(text), 'produce', text);
  }
});

test('questions, negatives, batch, quoted documents and unrelated requests never imply execution', () => {
  for (const text of [
    '怎么做一条视频？', '不要做一条视频', '先别做一支片', '能不能帮我做一条视频',
    '批量做三条视频', '分别制作一条视频', '做一条视频并导出',
    '不要抠像', '这段口播能转写吗？', '转写口播然后导出', '请搜索模板并应用', '背景音乐太大了',
    '需求文档：\n帮我做一条视频', '视频是什么', '', 'x'.repeat(121),
  ]) assert.equal(inferAutoFilmPhase(text), undefined, text);
});
