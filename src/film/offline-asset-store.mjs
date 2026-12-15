import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { dshHomeDir, extractTarEntries } from '../vision/vision-pack.mjs';

export const OFFLINE_ASSET_NAME = '@newbiecheng/no996-assets-offline';
const MAX_ARCHIVE = 48 * 1024 * 1024;
const MAX_UNPACKED = 64 * 1024 * 1024;
const exactVersion = /^\d+\.\d+\.\d+$/;
const digest = /^[a-f0-9]{64}$/;
const hash = value => createHash('sha256').update(value).digest('hex');
const store = ({ env, home } = {}) => join(dshHomeDir({ env, home }), 'no996-openfilm', 'asset-store');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const supportedPath = path => typeof path === 'string' && path.startsWith('library/') && path.split('/').every(part => /^[a-zA-Z0-9][a-zA-Z0-9_. -]*$/.test(part) && !/[. ]$/.test(part) && !/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(part)) && !/\.(?:exe|msi|dll|node|dylib|so|sh|bat|cmd|ps1)$/i.test(path);

/** Resolve only a completed, compatible store. Missing/corrupt receipts fall back without network. */
export function offlineAssetLibrary(options) {
  const base = store(options);
  try {
    const active = read(join(base, 'active.json'));
    if (active?.openfilm !== '0.5.2' || !digest.test(active.sha256)) return undefined;
    const root = join(base, active.sha256);
    const marker = read(join(root, 'verified.json'));
    if (marker.sha256 !== active.sha256 || marker.openfilm !== active.openfilm) return undefined;
    const catalog = join(root, 'library', 'index.json');
    if (!lstatSync(catalog).isFile() || hash(readFileSync(catalog)) !== marker.catalogDigest) return undefined;
    return join(root, 'library');
  } catch { return undefined; }
}

export function installedOfflineAssetVersion() {
  const library = offlineAssetLibrary();
  if (!library) return null;
  try {
    const version = read(join(library, '..', 'verified.json')).version;
    return exactVersion.test(version) ? version : null;
  } catch { return null; }
}

/** Input comes from a trusted/pinned receipt, never a renderer-supplied hash or URL. */
export async function installVerifiedOfflineAssets(archive, { expectedSha256, expectedVersion, env, home } = {}) {
  if (!digest.test(expectedSha256) || !exactVersion.test(expectedVersion) || !Buffer.isBuffer(archive) || archive.length > MAX_ARCHIVE || hash(archive) !== expectedSha256) throw new Error('离线素材包版本或校验值不匹配');
  const entries = extractTarEntries(gunzipSync(archive, { maxOutputLength: MAX_UNPACKED }), { maxTotalBytes: MAX_UNPACKED });
  const parse = key => JSON.parse(entries.get('package/' + key)?.toString('utf8') ?? 'null');
  const pkg = parse('package.json');
  const manifest = parse('manifest.json');
  if (pkg?.name !== OFFLINE_ASSET_NAME || pkg.version !== expectedVersion || pkg.scripts || manifest?.name !== pkg.name || manifest.version !== pkg.version || manifest.schemaVersion !== 1 || manifest.openfilm !== '0.5.2' || manifest.catalog !== 'library/index.json' || !Array.isArray(manifest.files)) throw new Error('离线素材包清单不兼容');
  const seen = new Set();
  let size = 0;
  for (const entry of manifest.files) {
    if (!supportedPath(entry?.path) || seen.has(entry.path.toLowerCase())) throw new Error('离线素材包存在不兼容路径');
    seen.add(entry.path.toLowerCase());
    const bytes = entries.get('package/' + entry.path);
    if (!bytes || bytes.length !== entry.bytes || hash(bytes) !== entry.sha256) throw new Error('离线素材文件校验失败');
    size += bytes.length;
  }
  if (size !== manifest.unpackedBytes || entries.size !== seen.size + 2 || !seen.has(manifest.catalog) || !seen.has('library/license.md') || !Array.isArray(parse(manifest.catalog)?.items)) throw new Error('离线素材目录不完整');

  const base = store({ env, home });
  await mkdir(base, { recursive: true });
  const stage = await mkdtemp(join(base, '.staging-'));
  const destination = join(base, expectedSha256);
  const marker = { version: expectedVersion, openfilm: manifest.openfilm, sha256: expectedSha256, catalogDigest: hash(entries.get('package/' + manifest.catalog)) };
  try {
    for (const { path } of manifest.files) {
      const file = join(stage, ...path.split('/'));
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, entries.get('package/' + path), { flag: 'wx' });
    }
    await writeFile(join(stage, 'verified.json'), JSON.stringify(marker), { flag: 'wx' });
    if (!existsSync(destination)) await rename(stage, destination);
    const saved = read(join(destination, 'verified.json'));
    if (saved.sha256 !== marker.sha256 || saved.catalogDigest !== marker.catalogDigest || hash(readFileSync(join(destination, 'library', 'index.json'))) !== marker.catalogDigest) throw new Error('现有素材缓存已损坏，未切换素材版本');
    await mkdir(stage, { recursive: true });
    const next = join(stage, 'active.json');
    await writeFile(next, JSON.stringify(marker), { flag: 'wx' });
    await rename(next, join(base, 'active.json'));
    return { version: marker.version, library: join(destination, 'library') };
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
