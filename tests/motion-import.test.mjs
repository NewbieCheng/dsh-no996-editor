import assert from 'node:assert/strict';
import test from 'node:test';
import { importMotion } from '../src/film/motion-import/index.mjs';
import { RECIPE_ASSET_BYTES } from '../src/film/template-recipe.mjs';
import { blue, hash, motionGitZip, red } from './fixtures/motion/motiongit.mjs';

const sealed = () => motionGitZip({ manifest: { packageProfile: 'personal-download-v1' } });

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
