import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { filmHtml, readFilmFile } from '../vendor/film-doc.mjs';
import { applySlotValues, extractRecipe, normalizeRecipe, RECIPE_VERSION_SLOTS, recipeProjectFiles, shareRecipe } from '../src/film/template-recipe.mjs';
import { sanitizeRecipeScene } from '../src/film/recipe-html.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ioAAAAASUVORK5CYII=', 'base64');
const scene = `<body><style>.card{position:absolute;left:8%;top:20%;color:#214f42}</style><main><h1 data-element-id="headline">Private script sentence</h1><div class="card"><img data-element-id="picture" src="../assets/photo.png"><script>fetch('https://bad.test')</script><button onclick="steal()">Private button</button></div></main></body>`;

test('scene sanitizer keeps editable structure but removes scripts, events and private copy', () => {
  const safe = sanitizeRecipeScene(scene, { prefix: 'shot-01' });
  assert.match(safe.html, /data-element-id="headline"/);
  assert.match(safe.html, /\{\{headline\}\}/);
  assert.match(safe.html, /assets\/shot-01-0\.png/);
  assert.doesNotMatch(safe.html, /Private script|<script|onclick|fetch\(/);
  assert.equal(Object.keys(safe.labels).length, 2);
});

test('extraction reads only selected page files and direct image dependencies', async () => {
  const film = { doc: readFilmFile(filmHtml({ stage: { w: 1080, h: 1920 }, tracks: [{ clips: [
    { id: 'chosen', src: 'pages/chosen.html', time: [0, 3], at: 0 },
    { id: 'other', src: 'pages/other.html', time: [0, 4], at: 3 },
  ] }] })).doc };
  const reads = [];
  const recipe = await extractRecipe({ film, projectPath: '/project', selected: ['chosen'], title: 'My recipe',
    readLocal: async path => { reads.push(path); return path === 'pages/chosen.html' ? Buffer.from(scene) : path === 'assets/photo.png' ? png : path === 'assets/audio/music.mp3' ? Buffer.from('audio-fixture') : path === 'assets/brand/logo.png' ? Buffer.concat([png, Buffer.from('logo')]) : assert.fail(`unexpected read ${path}`); },
    brand: { mode: 'snapshot', enabled: true, name: 'Brand', placement: 'top-left', logo: { path: 'assets/brand/logo.png' } },
    bgm: { path: 'assets/audio/music.mp3', volume: 0.2, duration: 8, beats: [0, 500] },
  });
  assert.deepEqual(reads, ['pages/chosen.html', 'assets/photo.png', 'assets/audio/music.mp3', 'assets/brand/logo.png']);
  assert.equal(recipe.scenes.length, 1);
  assert.equal(recipe.scenes[0].duration, 3);
  assert.equal(recipe.assets.length, 3);
  assert.doesNotMatch(recipe.scenes[0].html, /Private script/);
  assert.deepEqual(normalizeRecipe(recipe), recipe);
});

test('the brand lockup the app writes itself is never offered or extracted as a reusable scene', async () => {
  const film = { doc: readFilmFile(filmHtml({ stage: { w: 1080, h: 1920 }, tracks: [{ clips: [
    { id: 'chosen', src: 'pages/chosen.html', time: [0, 2], at: 0 },
    { id: 'no996-project-logo', src: `assets/brand/lockup-${'a'.repeat(64)}.html`, time: [0, 2], at: 0 },
  ] }] })).doc };
  const recipe = await extractRecipe({ film, projectPath: '/project', selected: ['chosen'], title: 'Scene only',
    readLocal: async path => path === 'pages/chosen.html' ? Buffer.from(scene) : path === 'assets/photo.png' ? png : assert.fail(`unexpected read ${path}`) });
  assert.equal(recipe.scenes.length, 1);
  await assert.rejects(extractRecipe({ film, projectPath: '/project', selected: ['no996-project-logo'], title: 'Brand', readLocal: async () => assert.fail('brand page read') }), { code: 'RECIPE_SELECTION' });
});

test('generated project is self-contained and share strips private brand and music by default', () => {
  const base = normalizeRecipe({ version: 1, id: 'sample-recipe', title: 'Sample', description: '', canvas: { w: 1920, h: 1080, ratio: '16:9' },
    scenes: [{ id: 'shot-01', title: 'Intro', duration: 2, html: '<h1 data-element-id="headline">{{headline}}</h1>', labels: { headline: '{{headline}}' }, assets: {} }],
    assets: [{ path: 'assets/music.mp3', sha256: 'a'.repeat(64), bytes: 4, kind: 'audio' }],
    bgm: { path: 'assets/music.mp3', volume: 0.16, duration: 10, beats: [0, 0.5] },
    brand: { enabled: true, name: 'Private', placement: 'top-left', logo: null },
  });
  const files = recipeProjectFiles(base, { motionRuntime: 'window.Motion={};' });
  const film = readFilmFile(files.get('film.html'));
  assert.deepEqual(film.problems, []);
  assert.equal(film.doc.tracks.length, 2);
  assert.equal(film.doc.tracks[1].clips[0].volume, 0.16);
  assert.match(files.get('pages/shot-01.html'), />\{\{headline\}\}</);
  const shared = shareRecipe(base);
  assert.equal(shared.bgm, undefined);
  assert.equal(shared.brand, undefined);
  assert.equal(shared.assets.length, 0);
  assert.equal(shareRecipe(base, { includeBgm: true }).assets.length, 1);
});

function slotted() {
  return {
    version: RECIPE_VERSION_SLOTS,
    id: 'product-intro',
    title: 'Product intro',
    description: '',
    canvas: { w: 1080, h: 1920, ratio: '9:16' },
    scenes: [
      { id: 'shot-01', title: 'Hook', duration: 3,
        html: '<main><h1 data-element-id="headline">{{headline}}</h1><img data-element-id="hero" src="assets/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png"></main>',
        labels: { headline: '示例标题' }, assets: { 'assets/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png': 'assets/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png' } },
      { id: 'shot-02', title: 'Close', duration: 2, html: '<main><h2 data-element-id="cta">{{cta}}</h2></main>', labels: { cta: '示例行动提示' }, assets: {} },
    ],
    assets: [{ path: 'assets/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png', sha256: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', bytes: 8, kind: 'image' }],
    slots: [
      { id: 'headline', kind: 'text', label: '开场标题', elementId: 'headline', required: true },
      { id: 'hero', kind: 'image', label: '主画面', elementId: 'hero', sceneId: 'shot-01', required: false },
      { id: 'cta', kind: 'text', label: '片尾提示', elementId: 'cta', required: false },
    ],
  };
}

test('a v2 recipe declares only replaceable slots; a v1 recipe keeps working untouched', () => {
  const recipe = normalizeRecipe(slotted());
  assert.equal(recipe.version, 2);
  assert.deepEqual(recipe.slots.map(slot => [slot.id, slot.kind, slot.elementId]), [
    ['headline', 'text', 'headline'], ['hero', 'image', 'hero'], ['cta', 'text', 'cta'],
  ]);
  const legacy = { version: 1, id: 'legacy-recipe', title: 'Legacy', description: '', canvas: { w: 1920, h: 1080, ratio: '16:9' },
    scenes: [{ id: 'shot-01', title: 'One', duration: 2, html: '<h1 data-element-id="headline">{{headline}}</h1>', labels: { headline: 'x' }, assets: {} }], assets: [] };
  const read = normalizeRecipe(legacy);
  assert.equal(read.version, 1);
  assert.equal(read.slots, undefined);
  assert.doesNotThrow(() => recipeProjectFiles(read, { motionRuntime: 'window.Motion={};' }));
});

test('recipes keep 2048 slots across 64 scenes with 512 assets and reject overflow', () => {
  const seed = slotted();
  const scenes = Array.from({ length: 64 }, (_, index) => {
    const id = `shot-${index}`;
    const labels = Object.fromEntries(Array.from({ length: 32 }, (_, slot) => [`text-${slot}`, `default ${index}:${slot}`]));
    return { id, title: id, duration: 1, assets: {}, labels,
      html: Object.keys(labels).map(key => `<p data-element-id="${key}">{{${key}}}</p>`).join('') };
  });
  const slots = scenes.flatMap(scene => Object.keys(scene.labels).map(elementId => ({
    id: `${scene.id}-${elementId}`, kind: 'text', label: elementId, sceneId: scene.id, elementId,
  })));
  const assets = Array.from({ length: 512 }, (_, index) => ({ ...seed.assets[0], path: `assets/image-${index}.png` }));
  const input = { ...seed, scenes, slots, assets };
  const recipe = normalizeRecipe(input);
  assert.equal(recipe.slots.length, 2048);
  assert.equal(recipe.scenes.length, 64);
  assert.equal(recipe.assets.length, 512);
  const last = slots.at(-1);
  const changed = applySlotValues(recipe, { [last.id]: 'last slot' });
  assert.equal(changed.scenes.at(-1).labels[last.elementId], 'last slot');
  assert.equal(changed.scenes[0].labels[last.elementId], 'default 0:31');
  assert.throws(() => normalizeRecipe({ ...input, slots: [...slots, { ...last, id: 'extra-slot' }] }), { code: 'RECIPE_SLOT_INPUT' });
  assert.throws(() => normalizeRecipe({ ...input, scenes: [...scenes, { ...scenes[0], id: 'extra-scene' }] }), { code: 'RECIPE_INPUT' });
  assert.throws(() => normalizeRecipe({ ...input, assets: [...assets, { ...assets[0], path: 'assets/extra.png' }] }), { code: 'RECIPE_INPUT' });
});

test('slots refuse unknown targets and malformed declarations', () => {
  assert.throws(() => normalizeRecipe({ ...slotted(), slots: [...slotted().slots, { id: 'headline', kind: 'text', label: 'dup', elementId: 'headline' }] }), { code: 'RECIPE_SLOT_INPUT' });
  assert.throws(() => normalizeRecipe({ ...slotted(), slots: [{ id: 'nope', kind: 'text', label: 'x', elementId: 'missing' }] }), { code: 'RECIPE_SLOT_TARGET' });
  assert.throws(() => normalizeRecipe({ ...slotted(), slots: [{ id: 'video-one', kind: 'video', label: 'x', elementId: 'headline', sceneId: 'shot-01' }] }), { code: 'RECIPE_SLOT_TARGET' });
  assert.throws(() => normalizeRecipe({ ...slotted(), slots: [{ id: 'weird', kind: 'script', label: 'x', elementId: 'headline' }] }), { code: 'RECIPE_SLOT_INPUT' });
});

test('applying slot values fills text and replaces media without touching the template', () => {
  const template = normalizeRecipe(slotted());
  const applied = applySlotValues(template, {
    headline: '30 秒讲清一件事',
    hero: { path: 'assets/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png', sha256: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', bytes: 12 },
    cta: '现在就试试',
  });
  const hook = applied.scenes.find(scene => scene.id === 'shot-01');
  const close = applied.scenes.find(scene => scene.id === 'shot-02');
  assert.equal(hook.labels.headline, '30 秒讲清一件事');
  assert.equal(close.labels.cta, '现在就试试');
  assert.match(hook.html, new RegExp('data-element-id="hero" src="assets/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\\.png"'));
  assert.equal(applied.assets.find(asset => asset.path === 'assets/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png').kind, 'image');
  assert.equal(hook.assets['assets/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png'], 'assets/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png');
  assert.deepEqual(normalizeRecipe(applied), applied, 'applied recipes stay canonical');
  assert.equal(template.scenes[0].labels.headline, '示例标题', 'the template is never mutated');
  assert.equal(template.scenes[0].html.includes('new-hero'), false);

  const files = recipeProjectFiles(applied, { motionRuntime: 'window.Motion={};' });
  assert.match(files.get('pages/shot-01.html'), /30 秒讲清一件事/);
  const pictureSrc = /<img\b[^>]*\bsrc="([^"]+)"/.exec(files.get('pages/shot-01.html'))?.[1];
  assert.equal(pictureSrc, '../assets/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png');
  assert.ok(files.has('assets/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png'));
});

test('required slots and unsafe or incomplete media values are refused', () => {
  const template = normalizeRecipe(slotted());
  assert.throws(() => applySlotValues(template, { hero: { path: 'assets/x.png', sha256: 'b'.repeat(64), bytes: 2 } }), { code: 'RECIPE_SLOT_REQUIRED' });
  assert.throws(() => applySlotValues(template, { headline: 't', hero: { path: '../escape.png', sha256: 'b'.repeat(64), bytes: 2 } }), { code: 'RECIPE_SLOT_INPUT' });
  assert.throws(() => applySlotValues(template, { headline: 't', hero: { path: 'C:/Users/me/leak.png', sha256: 'b'.repeat(64), bytes: 2 } }), { code: 'RECIPE_SLOT_INPUT' });
  assert.throws(() => applySlotValues(template, { headline: 't', hero: { path: 'assets/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png', sha256: 'z'.repeat(64), bytes: 2 } }), { code: 'RECIPE_SLOT_ASSET' });
  assert.throws(() => applySlotValues(template, { headline: 't', hero: { path: 'assets/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png', sha256: 'b'.repeat(64), bytes: 0 } }), { code: 'RECIPE_SLOT_ASSET' });
  assert.throws(() => applySlotValues(template, { headline: 't', unknown: 'x' }), { code: 'RECIPE_SLOT_INPUT' });
  assert.throws(() => applySlotValues(template, { headline: 't', hero: { path: 'assets/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.mp4', sha256: 'b'.repeat(64), bytes: 2 } }), { code: 'RECIPE_SLOT_INPUT' });
});

test('a video slot replaces a real clip and the compiled project carries the file', () => {
  const recipe = normalizeRecipe({
    ...slotted(),
    scenes: [...slotted().scenes,
      { id: 'shot-03', title: 'Demo', duration: 4,
        html: '<main><video data-element-id="demo" src="assets/cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc.mp4"></video></main>',
        labels: {}, assets: { 'assets/cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc.mp4': 'assets/cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc.mp4' } }],
    assets: [...slotted().assets, { path: 'assets/cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc.mp4', sha256: 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', bytes: 900, kind: 'video' }],
    slots: [...slotted().slots, { id: 'demo', kind: 'video', label: '演示片段', elementId: 'demo', sceneId: 'shot-03', required: true }],
  });
  const applied = applySlotValues(recipe, { headline: '开场', demo: { path: 'assets/dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd.mp4', sha256: 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd', bytes: 1200 } });
  const scene = applied.scenes.find(item => item.id === 'shot-03');
  assert.match(scene.html, new RegExp('src="assets/dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\\.mp4"'));
  assert.equal(applied.assets.find(asset => asset.path === 'assets/dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd.mp4').kind, 'video');
  assert.deepEqual(normalizeRecipe(applied), applied);
  const files = recipeProjectFiles(applied, { motionRuntime: 'window.Motion={};' });
  assert.ok(files.has('assets/dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd.mp4'));
  assert.match(files.get('pages/shot-03.html'), /<video/);
});

test('compiled shot resolves video, audio, poster and background from its nested page URL', () => {
  const picture = `assets/${'a'.repeat(64)}.png`;
  const video = `assets/${'b'.repeat(64)}.mp4`;
  const audio = `assets/${'c'.repeat(64)}.m4a`;
  const shot = sanitizeRecipeScene(`<body><style>.card{background-image:url("${picture}")}</style><main class="card"><video src="${video}" poster="${picture}"></video><audio src="${audio}"></audio><p data-element-id="copy">Demo</p></main></body>`, { prefix: 'regression-shot' });
  shot.labels.copy = `Keep ${picture}`;
  const template = {
    version: 2, id: 'video-recipe', title: 'Video recipe', description: '', canvas: { w: 1920, h: 1080, ratio: '16:9' },
    scenes: [{ ...shot, id: 'regression-shot', title: 'Shot', duration: 3 }], slots: [],
    assets: [[picture, 'image'], [video, 'video'], [audio, 'audio']].map(([path, kind]) => ({ path, kind, bytes: 1, sha256: path.slice(7, 71) })),
  };
  const files = recipeProjectFiles(template, { motionRuntime: '' });
  const page = files.get('pages/regression-shot.html');
  const base = new URL('http://localhost/p/fixture/pages/regression-shot.html');
  const refs = [...page.matchAll(/(?:src|poster)="(\.\.\/assets\/[a-f0-9]{64}\.[a-z0-9]+)"|url\("(\.\.\/assets\/[a-f0-9]{64}\.[a-z0-9]+)"\)/g)]
    .map(match => new URL(match[1] ?? match[2], base).pathname.replace('/p/fixture/', ''));
  assert.deepEqual(refs, [picture, video, picture]);
  assert.ok(refs.every(ref => files.has(ref)));
  assert.doesNotMatch(page, /<audio\b/);
  const doc = readFilmFile(files.get('film.html'));
  assert.deepEqual(doc.problems, []);
  assert.equal(doc.doc.tracks[1].clips[0].src, audio);
  assert.ok(page.includes(`>Keep ${picture}</p>`), 'copy is not rewritten');
  assert.ok(template.scenes[0].html.includes(`src="${video}"`), 'stored recipe is not rewritten');
});

test('video follows the film clock; voice, BGM and explicit subtitle cues are native tracks', async () => {
  const video = `assets/${'b'.repeat(64)}.mp4`;
  const voice = `assets/${'c'.repeat(64)}.m4a`;
  const music = `assets/${'d'.repeat(64)}.wav`;
  const body = `<body><main><video src="${video}"></video><audio src="${voice}"></audio><p data-element-id="copy">Title</p></main></body>`;
  const scenes = ['intro', 'second'].map(id => ({ ...sanitizeRecipeScene(body, { prefix: id }), id, title: id, duration: 2 }));
  const input = {
    version: 2, id: 'clock-recipe', title: 'Clock', description: '', canvas: { w: 1920, h: 1080, ratio: '16:9' }, scenes,
    assets: [[video, 'video'], [voice, 'audio'], [music, 'audio']].map(([path, kind]) => ({ path, kind, bytes: 1, sha256: path.slice(7, 71) })),
    slots: [{ id: 'title-intro', kind: 'text', sceneId: 'intro', label: 'Title', elementId: 'copy' }],
    bgm: { path: music, volume: 0.2, duration: 4, beats: [] },
    captions: [{ startMs: 1100, endMs: 1800, text: 'Editable caption\n第二行' }],
  };
  const files = recipeProjectFiles(applySlotValues(input, { 'title-intro': 'New title' }), { motionRuntime: '' });
  const page = files.get('pages/intro.html');
  assert.match(page, /data-element-id="copy">New title<\/p>/);
  assert.doesNotMatch(files.get('pages/second.html'), /New title/);
  assert.doesNotMatch(page, /<audio\b/);
  let plays = 0;
  const v = { readyState: 1, duration: 2, currentTime: 0, play() { plays++; } };
  const context = { window: {}, document: { querySelectorAll: () => [v] } };
  runInNewContext(/<script>\s*([\s\S]+?)<\/script>/.exec(page)[1], context);
  await context.window.film.ready;
  context.window.film.frame(1.25);
  assert.equal(v.currentTime, 1.25);
  context.window.film.frame(1.25);
  assert.equal(v.currentTime, 1.25, 'a still frame does not advance on its own');
  context.window.film.frame(0.5);
  assert.equal(v.currentTime, 0.5, 'backward scrubbing moves the video');
  assert.equal(plays, 0);
  const film = readFilmFile(files.get('film.html'));
  assert.deepEqual(film.problems, []);
  const [subtitles, , speech, bgm] = film.doc.tracks;
  assert.deepEqual(speech.clips.map(clip => [clip.src, clip.at ?? 0]), [[voice, 0], [voice, 2]]);
  assert.equal(bgm.clips[0].src, music);
  assert.equal(bgm.clips[0].volume, 0.2);
  assert.equal(subtitles.captions.src, 'captions/recipe.vtt');
  assert.match(files.get(subtitles.captions.src), /00:00:01\.100 --> 00:00:01\.800\nEditable caption\n第二行/);
  assert.throws(() => normalizeRecipe({ ...input, captions: [{ startMs: 4000, endMs: 4200, text: 'Out of range' }] }), { code: 'RECIPE_CAPTION_INPUT' });
});

test('recipe rejects non-canonical HTML, path traversal and mismatched canvas', () => {
  const valid = normalizeRecipe({ version: 1, id: 'sample-recipe', title: 'Sample', description: '', canvas: { w: 1080, h: 1920, ratio: '9:16' },
    scenes: [{ id: 'shot-01', title: 'Intro', duration: 2, html: '<h1 data-element-id="headline">{{headline}}</h1>', labels: { headline: 'Title' }, assets: {} }], assets: [] });
  assert.throws(() => normalizeRecipe({ ...valid, scenes: [{ ...valid.scenes[0], html: '<h1 data-element-id="headline" onclick="x()">Title</h1>' }] }), { code: 'RECIPE_HTML_INPUT' });
  assert.throws(() => normalizeRecipe({ ...valid, canvas: { w: 1920, h: 1080, ratio: '9:16' } }), { code: 'RECIPE_INPUT' });
  assert.throws(() => normalizeRecipe({ ...valid, assets: [{ path: 'assets/../x.png', sha256: 'a'.repeat(64), bytes: 1, kind: 'image' }] }), { code: 'RECIPE_INPUT' });
});
