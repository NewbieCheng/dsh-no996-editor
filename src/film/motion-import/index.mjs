import { readMotionManifest, readMotionPackageEntries, readZipEntries } from '../motion-package.mjs';
import { motionToRecipe } from '../motion-recipe.mjs';
import { fromMotionGit, isProtectedMotionGit } from './motiongit.mjs';

export const LOCAL_MOTION_BYTES = 24 * 1024 * 1024;
export const MOTION_UPLOAD_TYPE = 'application/vnd.no996.motion';
const bad = code => Object.assign(new Error(code), { code });
const MOTIONGIT = 'motiongit-template';

function openPackage(bytes) {
  try {
    const entries = readZipEntries(bytes);
    const { name, manifest } = readMotionManifest(entries);
    return { entries, name, manifest };
  } catch (error) {
    // zlib's errors are implementation details; keep the import API stable.
    if (/^MOTION_[A-Z_]+$/.test(error?.code ?? '')) throw error;
    throw bad('MOTION_PACKAGE_INVALID');
  }
}

async function authorizedPackage(bytes, authorizeMotionGit, timeoutMs) {
  if (typeof authorizeMotionGit !== 'function') throw bad('MOTION_AUTH_REQUIRED');
  const controller = new AbortController();
  let timer;
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(bad('MOTION_AUTH_TIMEOUT'));
        controller.abort();
      }, timeoutMs);
    });
    // Only a trusted Host integration can provide this function. It must use a
    // publisher-approved export, verify the recipient, source and reuse rights,
    // and return a content-only MotionGit ZIP. We never handle credentials/keys.
    const result = await Promise.race([authorizeMotionGit(bytes, { signal: controller.signal }), deadline]);
    if (!Buffer.isBuffer(result)) throw bad('MOTION_AUTH_DENIED');
    const opened = openPackage(result);
    if (opened.manifest.format !== MOTIONGIT || isProtectedMotionGit(opened.manifest, opened.entries)) throw bad('MOTION_AUTH_FAILED');
    return opened;
  } catch (error) {
    if (['MOTION_AUTH_TIMEOUT', 'MOTION_AUTH_DENIED'].includes(error?.code)) throw bad(error.code);
    throw bad('MOTION_AUTH_FAILED');
  } finally { clearTimeout(timer); }
}

/** Shared local/market entry. Reads once per archive and never writes to disk. */
export async function importMotion(bytes, { title, authorizeMotionGit, authTimeoutMs = 20_000 } = {}) {
  let opened = openPackage(bytes);
  const { manifest, entries } = opened;
  if (manifest.format === MOTIONGIT) {
    if (isProtectedMotionGit(manifest, entries)) opened = await authorizedPackage(bytes, authorizeMotionGit, authTimeoutMs);
    const converted = fromMotionGit({ ...opened, title });
    return { ...converted, license: converted.recipe.source?.license ?? { code: '', assets: '' } };
  }
  const pkg = readMotionPackageEntries(entries, opened);
  const recipe = motionToRecipe(pkg, new Map(pkg.assets.map(asset => [asset.path, entries.get(asset.path)])), { title });
  return { recipe, sourceId: pkg.id, adapter: 'no996', license: pkg.license };
}
