import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { clipKind, clipSpan, filmHtml, readFilmFile } from '../vendor/film-doc.mjs';
import { createTimelineDemoProject, DEMO_PAGE, DEMO_TITLE_TARGET, overrideTimelineTitle, timelineDemoPage } from '../src/film/runtime-timeline.mjs';

test('native project registration sees a playable page clip with a source interval', async t => {
  const root = await mkdtemp(join(tmpdir(), 'no996-native-motion-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = await createTimelineDemoProject({ parentDir: root, async createProject(path) {
    const { doc, problems } = readFilmFile(await readFile(join(path, 'film.html'), 'utf8'));
    assert.deepEqual(problems, []);
    assert.equal(doc.tracks.length, 1);
    const [clip] = doc.tracks[0].clips;
    assert.equal(clipKind(clip.src), 'page');
    assert.equal(clip.src, DEMO_PAGE);
    assert.deepEqual(clipSpan(clip, 12), { from: 0, to: 12, speed: 1, length: 12 });
    assert.match(await readFile(join(path, DEMO_PAGE), 'utf8'), /window[.]film =/);
    return { id: 'project-1', path };
  } });
  assert.equal(result.projectId, 'project-1');
});

test('native title override preserves timing and other edits and rejects invalid input', () => {
  const make = (locked = false) => filmHtml({ tracks: [{ locked, clips: [{ id: 'motion-study', at: 3, time: [2, 12], src: DEMO_PAGE,
    overrides: [{ at: '#motion-title', style: { color: 'red' } }, { fade: [0.5, 0] }] }] }] });
  const updated = overrideTimelineTitle(make(), DEMO_TITLE_TARGET, '字<稿&');
  const { doc, problems } = readFilmFile(updated);
  assert.deepEqual(problems, []);
  const [clip] = doc.tracks[0].clips;
  assert.deepEqual([clip.at, clip.time], [3, [2, 12]]);
  assert.deepEqual(clip.overrides, [{ at: '#motion-title', text: '字<稿&', style: { color: 'red' } }, { fade: [0.5, 0] }]);
  assert.throws(() => overrideTimelineTitle(make(), DEMO_TITLE_TARGET, '老板又改需求了'), { code: 'RUNTIME_TITLE' });
  assert.throws(() => overrideTimelineTitle(make(true), DEMO_TITLE_TARGET, '需求又改了'), { code: 'RUNTIME_CLIP' });
});

test('page renders the requested source second regardless of seek order', () => {
  const node = () => ({ attributes: {}, textContent: '', setAttribute(key, val) { this.attributes[key] = val; } });
  const elements = { dot: node(), halo: node(), clock: node() };
  const window = {};
  runInNewContext(timelineDemoPage().split('<script>')[1].split('</script>')[0], {
    document: { getElementById: id => elements[id] }, window,
  });
  assert.equal(window.film.duration, 12);
  window.film.frame(2);
  const frame = { ...elements.dot.attributes };
  assert.notEqual(frame.cx, '716');
  window.film.frame(8);
  assert.notDeepEqual(elements.dot.attributes, frame);
  window.film.frame(2);
  assert.deepEqual(elements.dot.attributes, frame);
  assert.equal(elements.clock.textContent, '2.00s / 12.00s');
});
