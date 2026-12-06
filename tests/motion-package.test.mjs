import assert from 'node:assert/strict';
import test from 'node:test';
import { writeZip } from '../src/film/recipe-zip.mjs';
import { motionFidelity, normalizeManifest, readMotionPackage, readMotionPackageEntries, readZipEntries } from '../src/film/motion-package.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ioAAAAASUVORK5CYII=', 'base64');
const manifest = (extra = {}) => Buffer.from(JSON.stringify({
  version: '1.0.0-rc.1', id: 'prism-type', title: 'Prism type', description: 'Kinetic title',
  canvas: { w: 1080, h: 1920, ratio: '9:16' }, duration: 8,
  params: [{ id: 'headline', type: 'text', label: '标题', required: true }, { id: 'hero', type: 'image' }, { id: 'weird', type: 'video-layer' }],
  assets: ['assets/hero.png'], license: { code: 'MIT', assets: 'CC-BY-4.0' }, ...extra,
}));
const pkg = (extra = {}, files = {}) => writeZip([
  { name: 'motion.json', bytes: manifest(extra) },
  { name: 'assets/hero.png', bytes: png },
  ...Object.entries(files).map(([name, bytes]) => ({ name, bytes })),
]);

test('a package becomes manifest facts, hashed assets and a derived badge', () => {
  const read = readMotionPackage(pkg());
  assert.equal(read.id, 'prism-type');
  assert.equal(read.spec, '1.0.0-rc.1');
  assert.deepEqual(read.canvas, { w: 1080, h: 1920, ratio: '9:16' });
  assert.equal(read.durationMs, 8000);
  assert.deepEqual(read.params.map(p => [p.id, p.kind]), [['headline', 'text'], ['hero', 'image']], 'an unknown parameter type is dropped, not guessed');
  assert.equal(read.params[0].required, true);
  assert.equal(read.assets.length, 1);
  assert.equal(read.assets[0].kind, 'image');
  assert.equal(read.assets[0].sha256.length, 64, 'assets are identified by content, never by the name alone');
  assert.deepEqual(read.license, { code: 'MIT', assets: 'CC-BY-4.0' });
  assert.equal(read.fidelity, 'L2');
});

test('large manifests retain 2048 parameters and declared assets beyond the previous cap', () => {
  const params = Array.from({ length: 2049 }, (_, index) => ({ id: `title-${index}`, type: 'text' }));
  const read = readMotionPackage(pkg({ params }));
  assert.equal(read.params.length, 2048);
  assert.equal(read.params.at(-1).id, 'title-2047');
  // This reader receives already unpacked entries; the recipe ZIP writer has its own cap.
  const files = new Map(Array.from({ length: 510 }, (_, index) => [`assets/image-${index}.png`, png]));
  files.set('assets/hero.png', png);
  const assets = ['assets/image-0.png', ...files.keys()]; // First path is deliberately repeated.
  files.set('motion.json', manifest({ assets }));
  const indexed = readMotionPackageEntries(files);
  assert.equal(indexed.assets.length, 511);
  assert.equal(indexed.assets.at(-1).path, 'assets/hero.png');
});

test('the badge follows what can actually be rebuilt', () => {
  assert.equal(motionFidelity({ structure: 'frames', assets: [], params: [] }), 'L3');
  assert.equal(motionFidelity({ structure: '', assets: [{ kind: 'file' }], params: [{ id: 'a' }] }), 'L1', 'a file with no media kind earns no asset badge');
  assert.equal(motionFidelity({ structure: '', assets: [], params: [] }), 'L4');
});

test('a package that cannot be honoured is refused, with a reason', () => {
  assert.throws(() => readMotionPackage(writeZip([{ name: 'assets/hero.png', bytes: png }])), { code: 'MOTION_MANIFEST_MISSING' });
  assert.throws(() => readMotionPackage(pkg({ version: '2.0.0' })), { code: 'MOTION_VERSION_UNSUPPORTED' });
  assert.throws(() => readMotionPackage(pkg({ id: '' })), { code: 'MOTION_MANIFEST_INVALID' });
  assert.throws(() => readMotionPackage(pkg({ assets: ['assets/nope.png'] })), { code: 'MOTION_ASSET_MISSING' });
  assert.throws(() => readMotionPackage(pkg({ assets: ['assets/../evil.png'] })), { code: 'MOTION_ASSET_MISSING' });
  assert.throws(() => readZipEntries(writeZip([{ name: '../evil.png', bytes: png }])), { code: 'MOTION_PACKAGE_INVALID' });
  assert.throws(() => readZipEntries(writeZip([{ name: 'C:\\evil.png', bytes: png }])), { code: 'MOTION_PACKAGE_INVALID' });
  assert.throws(() => readZipEntries(writeZip([{ name: 'assets//hero.png', bytes: png }])), { code: 'MOTION_PACKAGE_INVALID' });
});

test('parameters may arrive as a map, and code is reported without being run', () => {
  const read = readMotionPackage(pkg({ params: { headline: { type: 'text', label: '标题' } } }, { 'src/scene.js': Buffer.from('alert(1)') }));
  assert.deepEqual(read.params.map(p => p.id), ['headline']);
  assert.equal(read.hasCode, true);
  assert.ok(read.notRecoverable.includes('原包要求的运行时与代码'));
  assert.equal(normalizeManifest({ spec: '1.0.0', id: 'a-b', title: 'T', license: 'MIT' }).license.code, 'MIT');
});
