import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SCRIPT_DIR,
  isProjectRelativeMedia,
  isScriptPath,
  normalizeScript,
  parseScript,
  renderScript,
  scriptPaths,
  toHtml,
  toMarkdown,
} from '../src/film/script-doc.mjs';

const script = () => ({
  version: 1,
  id: 'script-a',
  title: '剧本一：三段口播',
  logline: '把三段口播剪成一条竖屏纪实短片',
  style: { kind: 'documentary' },
  shots: [
    { no: 1, time: [0, 3.2], shot: '中景', action: '人物入座', onScreen: '开场标题', vo: '第一段口播', sfx: '', media: 'assets/talk.mp4' },
    { no: 2, time: [3.2, 7], shot: '特写', action: '手势强调', onScreen: '', vo: '第二段口播' },
  ],
  meta: { workId: 'work-a' },
});

test('the same script always renders the same bytes', () => {
  const first = renderScript(script());
  const second = renderScript(script());
  assert.equal(first.markdown, second.markdown);
  assert.equal(first.html, second.html);
  // Re-normalizing (e.g. read back from disk) never changes the output either.
  const roundTripped = JSON.parse(JSON.stringify(normalizeScript(script())));
  assert.equal(toMarkdown(roundTripped), first.markdown);
  assert.equal(toHtml(roundTripped), first.html);
});

test('markdown carries every shot and escapes table syntax', () => {
  const md = toMarkdown({ ...script(), shots: [{ no: 1, shot: 'A|B', action: '第一行\n第二行' }] });
  assert.match(md, /^# 剧本一：三段口播/);
  assert.match(md, /把三段口播剪成一条竖屏纪实短片/);
  assert.match(md, /A\\\|B/);
  assert.match(md, /第一行 第二行/);
  assert.match(md, /\| 1 \|/);
});

test('html escapes everything a script could smuggle in', () => {
  const html = toHtml({ ...script(), title: '<script>alert(1)</script>', shots: [{ no: 1, action: '<img onerror=x>', vo: 'a & b' }] });
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /<img onerror/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /a &amp; b/);
  assert.match(html, /<html lang="zh-CN">/);
});

test('bad scripts are refused with a code and a sentence naming the shot', () => {
  assert.throws(() => normalizeScript({ ...script(), id: 'bad id' }), { code: 'SCRIPT_INPUT' });
  assert.throws(() => normalizeScript({ ...script(), title: '  ' }), /标题/);
  assert.throws(() => normalizeScript({ ...script(), version: 9 }), { code: 'SCRIPT_VERSION' });
  assert.throws(() => normalizeScript({ ...script(), shots: [{ no: 1, time: [5, 2] }] }), /结束时间/);
  assert.throws(() => normalizeScript({ ...script(), shots: [{ no: 1 }, { no: 1 }] }), /编号重复/);
  assert.throws(() => normalizeScript({ ...script(), shots: [{ no: 1, media: '../escape.mp4' }] }), /相对路径/);
  assert.throws(() => normalizeScript({ ...script(), shots: [{ no: 1, media: 'https://x/y.mp4' }] }), /相对路径/);
  assert.throws(() => parseScript('{ not json'), { code: 'SCRIPT_JSON' });
});

test('media paths stay inside the project', () => {
  assert.equal(isProjectRelativeMedia('assets/talk.mp4'), true);
  assert.equal(isProjectMedia('media/a_b-1.mov'), true);
  assert.equal(isProjectRelativeMedia('../x.mp4'), false);
  assert.equal(isProjectRelativeMedia('/abs/x.mp4'), false);
  assert.equal(isProjectRelativeMedia('C:/x.mp4'), false);
  assert.equal(isProjectRelativeMedia('data:video/mp4;base64,AA'), false);
  assert.equal(isProjectRelativeMedia(''), false);
});

function isProjectMedia(value) {
  return isProjectRelativeMedia(value);
}

test('shots are ordered by number and the shape is stable', () => {
  const normalized = normalizeScript({ ...script(), shots: [{ no: 3, vo: 'c' }, { no: 1, vo: 'a' }, { no: 2, vo: 'b' }] });
  assert.deepEqual(normalized.shots.map(shot => shot.no), [1, 2, 3]);
  assert.deepEqual(Object.keys(normalized), ['version', 'id', 'title', 'logline', 'style', 'shots', 'meta']);
  assert.deepEqual(Object.keys(normalized.shots[0]), ['no', 'shot', 'action', 'onScreen', 'vo', 'sfx']);
});

test('paths are predictable and only script files count', () => {
  assert.deepEqual(scriptPaths('work-a'), {
    json: 'scripts/work-a.script.json',
    markdown: 'scripts/work-a.md',
    html: 'scripts/work-a.html',
  });
  assert.equal(SCRIPT_DIR, 'scripts');
  assert.equal(isScriptPath('scripts/work-a.script.json'), true);
  assert.equal(isScriptPath('scripts/work-a.md'), false);
  assert.equal(isScriptPath('/scripts/work-a.script.json'), false);
  assert.equal(isScriptPath('scripts/../x.script.json'), false);
});
