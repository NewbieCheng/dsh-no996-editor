import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { OFFLINE_ASSET_NAME, installVerifiedOfflineAssets, offlineAssetLibrary } from '../src/film/offline-asset-store.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function item(name, bytes) {
  const header = Buffer.alloc(512);
  header.write('package/' + name);
  header.write(bytes.length.toString(8).padStart(11, '0'), 124);
  header.write('0', 156);
  return [header, bytes, Buffer.alloc((512 - bytes.length % 512) % 512)];
}
function archive({ added = {}, version = '0.1.0' } = {}) {
  const content = { 'library/index.json': '{"items":[]}', 'library/LICENSE.md': 'Test only', ...added };
  const files = Object.entries(content).map(([path, body]) => ({ path, bytes: Buffer.byteLength(body), sha256: hash(body) }));
  const manifest = { schemaVersion: 1, name: OFFLINE_ASSET_NAME, version, openfilm: '0.5.2', catalog: 'library/index.json', unpackedBytes: files.reduce((sum, file) => sum + file.bytes, 0), files };
  const data = { 'package.json': JSON.stringify({ name: manifest.name, version }), 'manifest.json': JSON.stringify(manifest), ...content };
  return gzipSync(Buffer.concat([...Object.entries(data).flatMap(([name, body]) => item(name, Buffer.from(body))), Buffer.alloc(1024)]));
}

test('verified assets persist and a rejected update cannot replace the active catalog', async t => {
  const home = await mkdtemp(join(tmpdir(), 'no996 assets 测试 '));
  t.after(() => rm(home, { recursive: true, force: true }));
  const context = { env: { DSH_HOME: home }, expectedVersion: '0.1.0' };
  assert.equal(offlineAssetLibrary(context), undefined);
  const data = archive();
  const options = { ...context, expectedSha256: hash(data) };
  const installed = await installVerifiedOfflineAssets(data, options);
  assert.equal(offlineAssetLibrary(context), installed.library);
  await assert.rejects(installVerifiedOfflineAssets(data, { ...options, expectedSha256: '0'.repeat(64) }), /校验值/);
  const invalid = archive({ added: { 'library/CON.txt': 'reserved on Windows' } });
  await assert.rejects(installVerifiedOfflineAssets(invalid, { ...options, expectedSha256: hash(invalid) }), /不兼容路径/);
  assert.equal(offlineAssetLibrary(context), installed.library);
  await writeFile(join(installed.library, 'index.json'), '{"items":[1]}');
  assert.equal(offlineAssetLibrary(context), undefined, 'do not mount a corrupt catalog');
});
