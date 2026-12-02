import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { motionToRecipe } from '../src/film/motion-recipe.mjs';
import { recipeProjectFiles } from '../src/film/template-recipe.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ioAAAAASUVORK5CYII=', 'base64');
const mp4 = Buffer.from('00000018667479706d703432', 'hex');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const pkg = (extra = {}) => ({
  id: 'prism-type', title: 'Prism type', description: 'Kinetic title', spec: '1.0.0-rc.1',
  canvas: { w: 1080, h: 1920, ratio: '9:16' }, durationMs: 8000,
  params: [
    { id: 'headline', kind: 'text', label: '标题', required: true },
    { id: 'hero', kind: 'image', label: '主图' },
    { id: 'clip', kind: 'video', label: '片段' },
  ],
  assets: [
    { path: 'assets/hero.png', sha256: sha(png), bytes: png.length, kind: 'image' },
    { path: 'assets/clip.mp4', sha256: sha(mp4), bytes: mp4.length, kind: 'video' },
  ],
  fidelity: 'L2', notRecoverable: ['原包要求的运行时与代码'], ...extra,
});
const files = () => new Map([['assets/hero.png', png], ['assets/clip.mp4', mp4]]);

test('declared parameters become slots and the result compiles into a real project', () => {
  const recipe = motionToRecipe(pkg(), files());
  assert.deepEqual(recipe.slots.map(slot => [slot.kind, slot.elementId, slot.required]), [
    ['text', 'headline', true], ['image', 'hero', false], ['video', 'clip', false],
  ]);
  assert.equal(recipe.fidelity, 'L2');
  assert.deepEqual(recipe.notRecoverable, ['原包要求的运行时与代码']);
  assert.equal(recipe.canvas.ratio, '9:16');
  assert.ok(recipe.assets.every(asset => /^assets\/[a-f0-9]{64}\.(png|mp4)$/.test(asset.path)), 'names inside the package never become paths');
  const out = recipeProjectFiles(recipe, { motionRuntime: '' });
  assert.ok(out.has('pages/shot-01.html') && out.has('pages/shot-03.html'));
  assert.match(out.get('pages/shot-02.html'), /<img[^>]+data-element-id="hero"/);
  assert.match(out.get('pages/shot-03.html'), /<video[^>]+data-element-id="clip"/);
});

test('a package with nothing editable, or with missing bytes, is refused', () => {
  assert.throws(() => motionToRecipe(pkg({ fidelity: 'L4', params: [], assets: [] }), new Map()), { code: 'MOTION_NOT_EDITABLE' });
  assert.throws(() => motionToRecipe(pkg(), new Map()), { code: 'MOTION_ASSET_MISSING' });
  assert.throws(() => motionToRecipe(pkg({ assets: [{ path: 'assets/x.zip', sha256: sha(png), bytes: png.length, kind: 'image' }] }), new Map([['assets/x.zip', png]])), { code: 'MOTION_ASSET_UNSUPPORTED' });
});

test('a package without a canvas still becomes a project, and says which one', () => {
  const recipe = motionToRecipe(pkg({ canvas: null }), files());
  assert.deepEqual(recipe.canvas, { w: 1920, h: 1080, ratio: '16:9' });
  assert.ok(recipeProjectFiles(recipe, { motionRuntime: '' }).has('film.html'));
});
