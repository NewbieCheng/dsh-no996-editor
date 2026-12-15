import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { readFilmFile, clipSpan } from '../vendor/film-doc.mjs';
import { inspectPageEditableLayers } from '../src/film/editable-check.mjs';
import { listTemplates } from '../src/official/official-templates.mjs';
import { CUES, DURATION } from '../vendor/templates/_kit/popupbook-original/source/timeline.js';

const root = fileURLToPath(new URL('../vendor/templates/', import.meta.url));
const text = path => readFile(resolve(root, path), 'utf8');
const original = 'popup-book-original';
const card = 'popup-book';

async function verifyLocalRefs(relativePath, source) {
  const refs = [...source.matchAll(/\b(?:src|href)="([^"]+)"/g)].map(([, path]) => path);
  for (const ref of refs) {
    assert.match(ref, /^\.\.\/assets\//, `only project-local references in ${relativePath}`);
    assert.ok((await readFile(resolve(root, dirname(relativePath), ref))).length > 0);
  }
}

test('example catalog offers both ratios for editable cards, only the uncropped ratio for the original', async () => {
  const templates = await listTemplates(root);
  assert.deepEqual(templates.find(x => x.id === card)?.ratios, ['9:16', '16:9']);
  assert.deepEqual(templates.find(x => x.id === original)?.ratios, ['16:9']);
});

test('all ten cards expose independent edit layers, local artwork and deterministic paper movement', async () => {
  const js = await text(`${card}/assets/book.js`);
  const expected = ['chapter-label', 'chapter-title', 'chapter-body', 'chapter-illustration', 'chapter-tab'];
  const arts = new Set();
  for (const [pages, layout, size] of [['pages', 'stack', [1080, 1920]], ['pages-landscape', 'spread', [1920, 1080]]]) {
    for (let i = 1; i <= 5; i++) {
      const relative = `${card}/${pages}/shot-0${i}.html`;
      const html = await text(relative);
      assert.match(html, new RegExp(`class="book-stage ${layout}"`));
      const layers = inspectPageEditableLayers(html);
      assert.deepEqual(layers.elements.map(x => x.elementId).filter(Boolean), expected);
      assert.deepEqual(layers.duplicateElementIds, []);
      assert.equal(layers.canvasCount, 0);
      assert.equal(layers.elements.find(x => x.elementId === 'chapter-illustration').kind, 'media');
      arts.add(/src="\.\.\/assets\/art\/([^\"]+)"/.exec(html)[1]);
      await verifyLocalRefs(relative, html);
      const values = new Map();
      const image = { style: { transform: 'user-override' }, decode: async () => {} };
      const stage = { style: { setProperty: (k, v) => values.set(k, v) }, querySelector: () => image };
      const sandbox = { window: {}, document: { querySelector: () => stage } };
      runInNewContext(js, sandbox);
      runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(html)[1], sandbox);
      const { film } = sandbox.window;
      assert.deepEqual([film.width, film.height, film.duration], [...size, 6]);
      await film.ready;
      film.frame(0.1);
      const folded = values.get('--paper-tilt');
      film.frame(1.75);
      const opened = [...values];
      assert.notEqual(values.get('--paper-tilt'), folded);
      assert.notEqual(values.get('--tab-pull'), '0.0000%');
      film.frame(5.98);
      assert.notEqual(values.get('--turn-out'), '0.0000deg');
      film.frame(1.75);
      assert.deepEqual([...values], opened);
      assert.equal(image.style.transform, 'user-override');
    }
  }
  assert.equal(arts.size, 5);
});

test('original is a single continuous clip with sixteen original captions and lossless parallel audio', async () => {
  const html = await text(`${original}/pages/shot-01.html`);
  assert.match(html, /<canvas id="stage" data-composite-reason=/);
  const layers = inspectPageEditableLayers(html);
  assert.deepEqual(layers.elements.filter(x => x.elementId).map(x => x.elementId), CUES.map(x => `caption-${x.n}`));
  for (const cue of CUES) assert.ok(html.includes(cue.text), `missing original cue ${cue.n}`);
  assert.equal(CUES.length, 16);
  await verifyLocalRefs(`${original}/pages/shot-01.html`, html);
  const doc = readFilmFile(await text(`${original}/film.html`)).doc;
  assert.equal(doc.tracks.length, 3);
  assert.equal(doc.tracks[0].clips.length, 1);
  assert.equal(clipSpan(doc.tracks[0].clips[0]).length, DURATION);
  for (const [track, file, hash] of [
    [1, 'foley.wav', '1acf24eee2ed77b4055413bdb6a72ec83c3f3b08325bc2f666f4a7d28abd84ea'],
    [2, 'musicbox.wav', '7d35384dd23476fef05afb9f50f12a09dfa47ab442bff031847ee15e4c118698'],
  ]) {
    const [clip] = doc.tracks[track].clips;
    assert.equal(clip.at ?? 0, 0);
    assert.equal(clipSpan(clip).length, DURATION);
    assert.equal(clip.src, `assets/audio/${file}`);
    assert.equal(createHash('sha256').update(await readFile(resolve(root, original, clip.src))).digest('hex'), hash);
  }
});

test('original frame adapter forwards the whole clock and keeps exact captions editable on rewind', async () => {
  const source = (await text('_kit/popupbook-original/entry.mjs')).replace(/^import .*;\r?\n/gm, '');
  const nodes = new Map(CUES.map(cue => [`caption-${cue.n}`, { textContent: cue.text, parentElement: { style: {} } }]));
  const seeks = [];
  const window = { __hf: { buildReady: { 'popup-book': Promise.resolve() } },
    PopupBookOriginalSettings: { captions: true }, dispatchEvent: event => seeks.push(event.detail.time) };
  class CustomEvent { constructor(type, options) { assert.equal(type, 'hf-seek'); this.detail = options.detail; } }
  runInNewContext(source, { window, document: { getElementById: id => nodes.get(id) }, CustomEvent, CUES, DURATION });
  const { film } = window;
  assert.deepEqual([film.width, film.height, film.duration], [1920, 1080, 38.2]);
  film.frame(36);
  await film.ready;
  assert.equal(seeks.at(-1), 36);
  assert.equal(nodes.get('caption-79').parentElement.style.visibility, 'visible');
  const first = nodes.get('caption-64');
  first.textContent = '用户修改后的字幕';
  film.frame(1);
  assert.equal(first.parentElement.style.opacity, '1');
  assert.equal(first.textContent, '用户修改后的字幕');
  assert.equal(nodes.get('caption-79').parentElement.style.visibility, 'hidden');
  film.frame(38.2);
  assert.equal(seeks.at(-1), DURATION);
});
