import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { attachCover, coverAsset, coverPrompt, drawTemplateCover, withCover } from '../src/film/template-cover.mjs';

const recipe = { title: '商品讲解', description: '三十秒讲清一个卖点', canvas: { w: 1080, h: 1920, ratio: '9:16' },
  scenes: [{ id: 'shot-01', html: '<main><h1>SECRET COPY</h1></main>', labels: {}, assets: {} }], assets: [] };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ioAAAAASUVORK5CYII=', 'base64');

test('drawing needs consent, and the prompt carries only public words', async () => {
  await assert.rejects(drawTemplateCover(recipe, { generate: async () => ({}) }), { code: 'COVER_CONSENT_REQUIRED' });
  const prompt = coverPrompt(recipe);
  assert.match(prompt, /商品讲解/);
  assert.equal(prompt.includes('SECRET COPY'), false, 'scene HTML never leaves');
  assert.match(prompt, /No text in the image/);
});

test('a drawn cover becomes a content-addressed asset', async () => {
  const cover = await drawTemplateCover(recipe, { consent: true, generate: async ({ prompt, size }) => ({ prompt, size, mediaType: 'image/png', bytes: png }) });
  assert.equal(cover.path, 'assets/' + createHash('sha256').update(png).digest('hex') + '.png');
  assert.equal(cover.bytes, png.length);
  const stored = withCover(recipe, cover, png);
  assert.equal(stored.assets.at(-1).path, cover.path, 'the cover is an asset like any other');
  assert.equal(stored.cover.path, cover.path);
  assert.throws(() => withCover(recipe, cover, Buffer.alloc(1)), { code: 'COVER_INPUT' });
  const attached = attachCover(recipe, cover);
  assert.equal(attached.cover.sha256, cover.sha256);
  assert.equal(attached.scenes[0].html, recipe.scenes[0].html, 'the recipe itself is untouched');
});

test('a bad or oversized drawing is refused, never saved', async () => {
  assert.throws(() => coverAsset({ mediaType: 'image/gif', bytes: png }), { code: 'COVER_MEDIA_UNSUPPORTED' });
  assert.throws(() => coverAsset({ mediaType: 'image/png', bytes: Buffer.alloc(0) }), { code: 'COVER_EMPTY' });
  assert.throws(() => coverAsset({ mediaType: 'image/png', bytes: Buffer.alloc(2 * 1024 * 1024 + 1) }), { code: 'COVER_TOO_LARGE' });
  await assert.rejects(drawTemplateCover(recipe, { consent: true, generate: async () => { throw new Error('quota'); } }), { code: 'COVER_FAILED' });
  await assert.rejects(drawTemplateCover(recipe, { consent: true }), { code: 'COVER_UNAVAILABLE' });
  assert.throws(() => attachCover(recipe, { path: '../evil.png' }), { code: 'COVER_INPUT' });
});
