// Reading a .motion package: unpack it safely, understand its manifest, and say
// honestly how much of it we can honour. Nothing here executes package code,
// installs what it asks for, or writes to disk.
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';

const bad = code => Object.assign(new Error(code), { code });

export const MOTION_LIMITS = Object.freeze({
  maxBytes: 128 * 1024 * 1024,
  maxEntryBytes: 32 * 1024 * 1024,
  maxEntries: 512,
  maxNameLength: 300,
  maxDepth: 5,
});

const MANIFESTS = ['motion.json', 'manifest.json'];
const PARAM_TYPES = new Set(['text', 'string', 'number', 'color', 'duration', 'boolean', 'image', 'video', 'audio']);
const KIND_OF = { text: 'text', string: 'text', number: 'text', color: 'text', duration: 'text', boolean: 'text', image: 'image', video: 'video', audio: 'audio' };

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = bytes => { let c = 0xffffffff; for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** A name is only a name: no drive, no absolute path, no parent walk, no
 * backslash tricks, and no Apple resource-fork noise. */
function readableName(name) {
  if (typeof name !== 'string' || !name || name.length > MOTION_LIMITS.maxNameLength) return false;
  if (name.includes('\\') || name.includes('\0') || name.startsWith('/') || /^[A-Za-z]:/.test(name)) return false;
  if (name.endsWith('/')) return false;
  if (name.split('/').length > MOTION_LIMITS.maxDepth) return false;
  if (name.split('/').some(part => part === '' || part === '.' || part === '..')) return false;
  if (name.startsWith('__MACOSX/') || name.endsWith('/.DS_Store') || name === '.DS_Store') return false;
  return true;
}

/** Stored/deflated regular files only; encrypted, symlinked and oversized
 * entries are refused rather than skipped, so a package never half-imports. */
export function readZipEntries(zip) {
  if (!Buffer.isBuffer(zip) || zip.length < 22 || zip.length > MOTION_LIMITS.maxBytes) throw bad('MOTION_PACKAGE_INVALID');
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw bad('MOTION_PACKAGE_INVALID');
  const count = zip.readUInt16LE(eocd + 10), size = zip.readUInt32LE(eocd + 12), start = zip.readUInt32LE(eocd + 16);
  if (!count || count > MOTION_LIMITS.maxEntries || start + size !== eocd) throw bad('MOTION_PACKAGE_INVALID');
  const entries = new Map();
  let cursor = start, total = 0;
  for (let n = 0; n < count; n++) {
    if (cursor + 46 > eocd || zip.readUInt32LE(cursor) !== 0x02014b50) throw bad('MOTION_PACKAGE_INVALID');
    const madeBy = zip.readUInt16LE(cursor + 4), flags = zip.readUInt16LE(cursor + 8), method = zip.readUInt16LE(cursor + 10);
    const crc = zip.readUInt32LE(cursor + 16), compressed = zip.readUInt32LE(cursor + 20), original = zip.readUInt32LE(cursor + 24);
    const nameLen = zip.readUInt16LE(cursor + 28), extraLen = zip.readUInt16LE(cursor + 30), commentLen = zip.readUInt16LE(cursor + 32);
    const external = zip.readUInt32LE(cursor + 38), local = zip.readUInt32LE(cursor + 42);
    if (flags & 1) throw bad('MOTION_PACKAGE_ENCRYPTED');
    if (![0, 8].includes(method)) throw bad('MOTION_PACKAGE_INVALID');
    // Unix symlinks carry their mode in the high half of the external attributes.
    if ((madeBy >> 8) === 3 && ((external >>> 16) & 0xf000) === 0xa000) throw bad('MOTION_PACKAGE_SYMLINK');
    if (original > MOTION_LIMITS.maxEntryBytes || compressed > MOTION_LIMITS.maxBytes || cursor + 46 + nameLen + extraLen + commentLen > eocd) throw bad('MOTION_PACKAGE_TOO_LARGE');
    const name = zip.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    if (!readableName(name) || entries.has(name) || local + 30 > start || zip.readUInt32LE(local) !== 0x04034b50) throw bad('MOTION_PACKAGE_INVALID');
    const dataAt = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    if (dataAt + compressed > start) throw bad('MOTION_PACKAGE_INVALID');
    const packed = zip.subarray(dataAt, dataAt + compressed);
    const bytes = method === 0 ? Buffer.from(packed) : inflateRawSync(packed, { maxOutputLength: MOTION_LIMITS.maxEntryBytes });
    if (bytes.length !== original || crc32(bytes) !== crc) throw bad('MOTION_PACKAGE_INVALID');
    total += bytes.length;
    if (total > MOTION_LIMITS.maxBytes) throw bad('MOTION_PACKAGE_TOO_LARGE');
    entries.set(name, bytes);
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

const specOf = manifest => (typeof manifest.version === 'string' ? manifest.version : typeof manifest.spec === 'string' ? manifest.spec : '');

/** Tolerant but strict-where-it-matters manifest reading. Unknown fields are
 * kept out of the result; unknown parameter types are dropped, not guessed. */
export function normalizeManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw bad('MOTION_MANIFEST_INVALID');
  const spec = specOf(manifest);
  if (!/^1\./.test(spec)) throw bad('MOTION_VERSION_UNSUPPORTED');
  const id = typeof manifest.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(manifest.id) ? manifest.id : '';
  if (!id) throw bad('MOTION_MANIFEST_INVALID');
  const title = typeof manifest.title === 'string' ? manifest.title.trim().slice(0, 80) : '';
  if (!title) throw bad('MOTION_MANIFEST_INVALID');
  const rawParams = Array.isArray(manifest.params) ? manifest.params : manifest.params && typeof manifest.params === 'object' ? Object.entries(manifest.params).map(([key, value]) => ({ id: key, ...(value && typeof value === 'object' ? value : { type: typeof value }) })) : [];
  const params = [];
  for (const item of rawParams.slice(0, 2048)) {
    const type = typeof item?.type === 'string' ? item.type.toLowerCase() : '';
    if (!PARAM_TYPES.has(type) || typeof item?.id !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(item.id)) continue;
    const kind = KIND_OF[type];
    const param = { id: item.id, type, kind, label: typeof item.label === 'string' ? item.label.slice(0, 40) : '', required: item.required === true };
    if (kind === 'text' && typeof item.defaultText === 'string') param.defaultText = item.defaultText.slice(0, 120);
    if (kind !== 'text' && typeof item.assetPath === 'string') param.assetPath = item.assetPath;
    params.push(param);
  }
  const license = typeof manifest.license === 'string'
    ? { code: manifest.license.slice(0, 80), assets: '' }
    : manifest.license && typeof manifest.license === 'object'
      ? { code: String(manifest.license.code ?? manifest.license.source ?? '').slice(0, 80), assets: String(manifest.license.assets ?? '').slice(0, 80) }
      : { code: '', assets: '' };
  const runtime = Array.isArray(manifest.runtime?.requires) ? manifest.runtime.requires.filter(value => typeof value === 'string').slice(0, 16).map(value => value.slice(0, 60))
    : Array.isArray(manifest.requires) ? manifest.requires.filter(value => typeof value === 'string').slice(0, 16).map(value => value.slice(0, 60)) : [];
  const canvas = manifest.canvas && Number.isInteger(manifest.canvas.w) && Number.isInteger(manifest.canvas.h) && manifest.canvas.w >= 16 && manifest.canvas.h >= 16 && manifest.canvas.w <= 8192 && manifest.canvas.h <= 8192
    ? { w: manifest.canvas.w, h: manifest.canvas.h, ratio: manifest.canvas.ratio === '9:16' || manifest.canvas.ratio === '1:1' ? manifest.canvas.ratio : '16:9' } : null;
  const durationMs = Number.isFinite(manifest.durationMs) ? Math.min(manifest.durationMs, 86_400_000)
    : Number.isFinite(manifest.duration) ? Math.min(manifest.duration * 1000, 86_400_000) : null;
  return { spec, id, title, description: typeof manifest.description === 'string' ? manifest.description.slice(0, 400) : '', canvas, durationMs, params, license, runtime,
    structure: typeof manifest.structure === 'string' ? manifest.structure.slice(0, 40) : '' };
}

const EXT_KIND = [['png', 'image'], ['jpg', 'image'], ['jpeg', 'image'], ['webp', 'image'], ['gif', 'image'], ['mp4', 'video'], ['mov', 'video'], ['webm', 'video'], ['m4v', 'video'], ['mp3', 'audio'], ['wav', 'audio'], ['flac', 'audio'], ['ogg', 'audio'], ['m4a', 'audio']];
const kindOfFile = name => { const ext = name.split('.').pop().toLowerCase(); return EXT_KIND.find(([suffix]) => suffix === ext)?.[1] ?? 'file'; };

/** How much of this package can actually become an editable template. The
 * badge is derived, never asserted by the package itself. */
export function motionFidelity(pkg) {
  if (pkg.structure) return 'L3';
  if (pkg.assets.some(asset => asset.kind !== 'file')) return 'L2';
  if (pkg.params.length) return 'L1';
  return 'L4';
}

/** Read one package: manifest + declared assets, hashed, never executed. */
export function readMotionPackage(zip, { limits = MOTION_LIMITS } = {}) {
  if (zip.length > limits.maxBytes) throw bad('MOTION_PACKAGE_TOO_LARGE');
  return readMotionPackageEntries(readZipEntries(zip));
}

export function readMotionManifest(entries) {
  const name = MANIFESTS.find(candidate => entries.has(candidate));
  if (!name) throw bad('MOTION_MANIFEST_MISSING');
  const manifestBytes = entries.get(name);
  if (manifestBytes.length > 1024 * 1024) throw bad('MOTION_MANIFEST_INVALID');
  let manifest;
  try { manifest = JSON.parse(manifestBytes.toString('utf8')); } catch { throw bad('MOTION_MANIFEST_INVALID'); }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw bad('MOTION_MANIFEST_INVALID');
  return { name, manifest };
}

export function readMotionPackageEntries(entries, { name, manifest } = readMotionManifest(entries)) {
  const meta = normalizeManifest(manifest);
  const declared = Array.isArray(manifest.assets) ? manifest.assets.slice(0, 512) : [];
  const paths = [];
  for (const item of declared) {
    const path = typeof item === 'string' ? item : typeof item?.path === 'string' ? item.path : '';
    if (!path) continue;
    if (!readableName(path) || !entries.has(path)) throw bad('MOTION_ASSET_MISSING');
    if (paths.includes(path)) continue;
    paths.push(path);
  }
  const assets = paths.map(path => {
    const bytes = entries.get(path);
    return { path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), kind: kindOfFile(path) };
  });
  // Executable sources are noticed, never read into the result.
  const hasCode = [...entries.keys()].some(key => key !== name && /\.(js|mjs|cjs|ts|tsx|jsx|shader|glsl|frag|vert|wasm)$/.test(key));
  const pkg = { ...meta, assets, hasCode, entryCount: entries.size };
  pkg.fidelity = motionFidelity(pkg);
  // What we do not carry over, said in the package's own terms.
  pkg.notRecoverable = [
    ...(meta.runtime.length || hasCode ? ['原包要求的运行时与代码'] : []),
    ...(meta.structure ? [] : ['原始场景结构']),
  ];
  return pkg;
}
