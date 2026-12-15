import assert from 'node:assert/strict';
import test from 'node:test';
import { filmSources, rebaseForPart, rebaseSource, workFilmPath, workFolder, workFolderPath } from '../src/batch/film-target.mjs';

const film = () => ({
  stage: { w: 1920, h: 1080 },
  tracks: [
    { clips: [{ id: 'c1', src: 'assets/talk.mp4', at: 0, dur: 4 }, { id: 'c2', src: 'https://example.com/a.mp4' }] },
    { clips: [], captions: { src: 'assets/talk.vtt' } },
  ],
});

test('a work lives under parts/ with a stable, filesystem-safe folder', () => {
  assert.equal(workFolder('work-a'), 'parts/work-a');
  assert.equal(workFolder('Work_A 1'), 'parts/work-a-1');
  assert.equal(workFolder('Work_A 1'), workFolder('Work_A 1'), 'the same id always finds the same folder');
  assert.throws(() => workFolder('__'), error => error.code === 'BATCH_WORK_ID');
});

test('the film path cannot leave the project', () => {
  const root = 'D:/films/demo';
  assert.equal(workFilmPath(root, 'work-a'), `${root}/parts/work-a/film.html`.replace(/\//g, process.platform === 'win32' ? '\\' : '/'));
  assert.equal(workFolderPath(root, 'work-a'), workFilmPath(root, 'work-a').slice(0, -'/film.html'.length));
  assert.throws(() => workFilmPath('', 'work-a'), error => error.code === 'BATCH_PROJECT_ROOT');
});

test('sources for the project root are rebased for a part, and deliberate ones are left alone', () => {
  assert.equal(rebaseSource('assets/a.mp4'), '../../assets/a.mp4');
  assert.equal(rebaseSource('media/x.vtt'), '../../media/x.vtt');
  assert.equal(rebaseSource('https://example.com/a.mp4'), 'https://example.com/a.mp4');
  assert.equal(rebaseSource('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(rebaseSource('/abs/path.mp4'), '/abs/path.mp4');
  assert.equal(rebaseSource('C:/clips/a.mp4'), 'C:/clips/a.mp4');
  assert.equal(rebaseSource('../shared/a.mp4'), '../shared/a.mp4', 'a source that already goes up was written on purpose');
  assert.equal(rebaseSource('', 2), '');
});

test('rebasing a film rewrites clips, posters and captions without touching anything else', () => {
  const value = film();
  value.tracks[0].clips[0].poster = 'assets/thumb.jpg';
  const part = rebaseForPart(value);
  assert.equal(part.tracks[0].clips[0].src, '../../assets/talk.mp4');
  assert.equal(part.tracks[0].clips[0].poster, '../../assets/thumb.jpg');
  assert.equal(part.tracks[0].clips[1].src, 'https://example.com/a.mp4');
  assert.equal(part.tracks[1].captions.src, '../../assets/talk.vtt');
  assert.equal(part.stage.w, 1920, 'the stage is untouched');
  // The input is not mutated: the caller may still write the original.
  assert.equal(value.tracks[0].clips[0].src, 'assets/talk.mp4');
});

test('rebasing twice would compound, so the depth is explicit and reported', () => {
  const once = rebaseForPart(film(), 2);
  assert.deepEqual(filmSources(once), [
    { field: 'clip', src: '../../assets/talk.mp4' },
    { field: 'clip', src: 'https://example.com/a.mp4' },
    { field: 'captions', src: '../../assets/talk.vtt' },
  ]);
  const twice = rebaseForPart(once, 2);
  assert.equal(twice.tracks[0].clips[0].src, '../../assets/talk.mp4', 'an already-rebased source is not rebased again');
});

test('a film without tracks is refused rather than half-rewritten', () => {
  assert.throws(() => rebaseForPart({ stage: { w: 1, h: 1 } }), error => error.code === 'BATCH_FILM_SHAPE');
  assert.throws(() => rebaseForPart(null), error => error.code === 'BATCH_FILM_SHAPE');
  assert.deepEqual(filmSources(null), []);
});
