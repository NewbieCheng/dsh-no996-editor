import assert from 'node:assert/strict';
import test from 'node:test';
import { importMotion } from '../src/film/motion-import/index.mjs';
import { recipeProjectFiles, RECIPE_ASSET_BYTES } from '../src/film/template-recipe.mjs';
import { sanitizeRecipeScene } from '../src/film/recipe-html.mjs';
import { writeZip } from '../src/film/recipe-zip.mjs';
import { blue, hash, motionGitZip, red } from './fixtures/motion/motiongit.mjs';

const sealed = () => motionGitZip({ manifest: { packageProfile: 'personal-download-v1' } });
const redPath = `assets/${hash(red)}.png`;
const bluePath = `assets/${hash(blue)}.png`;
const canvas = { w: 1080, h: 1920, ratio: '9:16' };
const nativeZip = (fields, files = {}) => writeZip([
  { name: 'motion.json', bytes: Buffer.from(JSON.stringify({ version: '1.0.0', id: 'demo-native', title: 'Demo', canvas, ...fields })) },
  ...Object.entries(files).map(([name, bytes]) => ({ name, bytes })),
]);

function authoredRecipe() {
  const scenes = [[redPath, 'intro', 1.25], [bluePath, 'ending', 4.75]].map(([path, id, duration]) => ({
    id, title: id, duration,
    ...sanitizeRecipeScene(`<body><main><h1 data-element-id="headline">Demo title</h1><img data-element-id="picture" src="${path}"></main></body>`, { prefix: id }),
  }));
  return {
    version: 2, id: 'demo-native', title: 'Recipe', description: '', canvas, scenes,
    assets: [[redPath, red], [bluePath, blue]].map(([path, bytes]) => ({ path, bytes: bytes.length, sha256: hash(bytes), kind: 'image' })),
    slots: [
      { id: 'headline', kind: 'text', label: 'Title', elementId: 'headline' },
      { id: 'intro-image', kind: 'image', label: 'Intro image', elementId: 'picture', sceneId: 'intro' },
      { id: 'end-image', kind: 'image', label: 'End image', elementId: 'picture', sceneId: 'ending' },
    ],
  };
}
const embeddedZip = (recipe, extra = {}, files = { [redPath]: red, [bluePath]: blue }) => nativeZip({
  assets: [redPath, bluePath], no996: { format: 'no996-embedded-recipe/1', recipe }, ...extra,
}, files);

test('validated No996 embedded scenes retain dissimilar timing and separate editable bindings', async () => {
  const { recipe } = await importMotion(embeddedZip(authoredRecipe()), { title: 'Local title' });
  assert.equal(recipe.title, 'Local title');
  assert.equal(recipe.fidelity, 'L3');
  assert.deepEqual(recipe.scenes.map(scene => [scene.id, scene.duration]), [['intro', 1.25], ['ending', 4.75]]);
  assert.deepEqual(recipe.slots.map(slot => slot.kind), ['text', 'image', 'image']);
  assert.equal(recipe.scenes[1].assets[bluePath], bluePath);
  assert.ok(recipe[RECIPE_ASSET_BYTES].get(bluePath).equals(blue));
  assert.ok(recipeProjectFiles(recipe, { motionRuntime: '' }).has('pages/ending.html'));
});

test('declared rich recipes with unsafe markup or changed media fail rather than falling back', async () => {
  const input = authoredRecipe();
  input.scenes[0].html += '<script>invalid</script>';
  await assert.rejects(importMotion(embeddedZip(input)), { code: 'MOTION_STRUCTURE_UNSUPPORTED' });
  await assert.rejects(importMotion(embeddedZip(authoredRecipe(), {}, { [redPath]: red, [bluePath]: red })), { code: 'MOTION_ASSET_MISMATCH' });
  await assert.rejects(importMotion(embeddedZip(authoredRecipe(), { assets: [redPath] })), { code: 'MOTION_ASSET_MISSING' });
});

test('native fallback respects explicitly selected asset instead of picking the first of its kind', async () => {
  const { recipe } = await importMotion(nativeZip({ assets: [redPath, bluePath], params: [
    { id: 'headline', type: 'text', defaultText: 'Actual headline' },
    { id: 'poster', type: 'image', assetPath: bluePath },
  ] }, { [redPath]: red, [bluePath]: blue }));
  assert.equal(recipe.scenes[0].labels.headline, 'Actual headline');
  assert.deepEqual(Object.values(recipe.scenes[1].assets), [bluePath]);
  assert.deepEqual(Object.values(recipe.scenes[2].assets), [redPath], 'unbound declared media is available as a separate layer');
});

test('generic audio-only conversion remains importable but is identified as a placeholder', async () => {
  const audio = 'assets/example.wav';
  const { recipe } = await importMotion(nativeZip({ assets: [audio], structure: 'claimed', params: [
    { id: 'presenter-path', type: 'text', label: 'presenter · path' },
    { id: 'audio-track', type: 'audio' },
  ], no996: { format: 'no996-embedded-recipe/1', source: { rule: 'generic' } } }, { [audio]: Buffer.from('fixture audio bytes') }));
  assert.equal(recipe.fidelity, 'L2');
  assert.deepEqual(recipe.slots.map(slot => slot.kind), ['audio']);
  assert.match(recipe.notRecoverable.join(' '), /通用转换占位稿.*路径占位.*未带入图片或视频/);
});

test('public MotionGit keeps explicit text and separate media bindings, but not private media or runtime', async () => {
  const bytes = motionGitZip({ extra: [{ name: 'src/entry.js', bytes: Buffer.from('throw new Error("do not execute");') }] });
  const result = await importMotion(bytes);
  const { recipe } = result;
  assert.equal(result.adapter, 'motiongit');
  assert.equal(result.sourceId, 'example-template');
  assert.equal(recipe.fidelity, 'L2');
  assert.equal(recipe.canvas.ratio, '9:16');
  assert.deepEqual(recipe.slots.map(slot => slot.kind), ['text', 'image', 'image']);
  assert.equal(recipe.scenes[0].labels['text-1'], 'Demo headline');
  assert.deepEqual(Object.values(recipe.scenes[1].assets), [`assets/${hash(red)}.png`]);
  assert.deepEqual(Object.values(recipe.scenes[2].assets), [`assets/${hash(blue)}.png`]);
  assert.equal(recipe[RECIPE_ASSET_BYTES].size, 2);
  assert.match(recipe.notRecoverable.join(' '), /运行时代码.*1 个/);
  assert.deepEqual(await importMotion(bytes), result);
  const updated = await importMotion(motionGitZip({ manifest: { template: { id: 'example-template', name: 'MotionGit example', version: '2.0.0' } } }));
  assert.equal(updated.recipe.source.id, recipe.source.id);
  assert.notEqual(updated.recipe.id, recipe.id);
});

test('unconfirmed copy licenses keep the editable schema but not the preset text', async () => {
  const { recipe } = await importMotion(motionGitZip({ manifest: { license: { id: 'MIT' } } }));
  assert.equal(recipe.scenes[0].labels['text-1'], 'Headline');
});

test('protected MotionGit never falls back to public parsing, even with a plaintext schema', async () => {
  await assert.rejects(importMotion(sealed()), { code: 'MOTION_AUTH_REQUIRED' });
  await assert.rejects(importMotion(motionGitZip({ manifest: { distribution: { mode: 'protected' } } })), { code: 'MOTION_AUTH_REQUIRED' });
  await assert.rejects(importMotion(motionGitZip({ extra: [{ name: 'personal/marker.json', bytes: Buffer.from('{}') }] })), { code: 'MOTION_AUTH_REQUIRED' });
  const input = sealed();
  const { recipe } = await importMotion(input, { authorizeMotionGit: async (bytes, { signal }) => {
    assert.equal(bytes, input);
    assert.equal(signal.aborted, false);
    return motionGitZip();
  } });
  assert.equal(recipe.slots.length, 3);
  await assert.rejects(importMotion(input, { authorizeMotionGit: async () => null }), { code: 'MOTION_AUTH_DENIED' });
  await assert.rejects(importMotion(input, { authorizeMotionGit: async () => input }), { code: 'MOTION_AUTH_FAILED' });
  await assert.rejects(importMotion(input, { authorizeMotionGit: async () => { throw new Error('not safe to echo'); } }), { message: 'MOTION_AUTH_FAILED' });
  let abort;
  await assert.rejects(importMotion(input, { authTimeoutMs: 5, authorizeMotionGit: (_, { signal }) => {
    abort = signal;
    return new Promise(() => {});
  } }), { code: 'MOTION_AUTH_TIMEOUT' });
  assert.ok(abort.aborted);
});

test('unsupported versions, empty conversion, hash mismatch and malformed ZIP have fixed codes', async () => {
  await assert.rejects(importMotion(motionGitZip({ manifest: { specVersion: '9.9.9' } })), { code: 'MOTION_VERSION_UNSUPPORTED' });
  await assert.rejects(importMotion(motionGitZip({ schema: { properties: {} } })), { code: 'MOTION_STRUCTURE_UNSUPPORTED' });
  await assert.rejects(importMotion(motionGitZip({ inventory: [{ path: 'assets/red.png', license: 'CC0-1.0', sha256: hash(blue) }] })), { code: 'MOTION_ASSET_MISMATCH' });
  await assert.rejects(importMotion(Buffer.from('not a ZIP')), { code: 'MOTION_PACKAGE_INVALID' });
});
