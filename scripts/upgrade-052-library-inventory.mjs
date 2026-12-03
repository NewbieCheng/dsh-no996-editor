// Compare the actual installed library APIs without reading or modifying a user profile.
// Requires the optional .dev/probe-052 openfilm@0.5.2 installation; no network is allowed.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = mkdtempSync(join(resolve('.dev'), 'library-audit-'));
for (const name of ['OPENFILM_BUILT_IN_LIBRARY', 'OPENFILM_COMMUNITY_LIBRARY_URL', 'OPENFILM_COMMUNITY_LIBRARY_V2_URL', 'OPENFILM_LIBRARY_URL', 'NO996_LEGACY_LIBRARY_MODE']) delete process.env[name];
process.env.OPENFILM_HOME = join(root, 'home');
process.env.OPENFILM_SHARED_HOME = join(root, 'shared');
process.env.OPENFILM_LIBRARY_CACHE = join(root, 'cache');
process.env.NODE_TEST_CONTEXT = 'child-v8';
process.env.OPENFILM_NO_BROWSER = '1';
process.env.OPENFILM_NO_STATS = '1';
process.env.OPENFILM_NO_UPDATE_CHECK = '1';
let blocked = 0;
globalThis.fetch = async () => { blocked++; throw new Error('Network disabled in library inventory'); };
const current = createRequire(import.meta.url);
const next = createRequire(pathToFileURL(resolve('.dev/probe-052/package.json')));
async function inventory(req, expected) {
  const pkg = req.resolve('openfilm/package.json');
  const version = req('openfilm/package.json').version;
  if (version !== expected) throw new Error('Unexpected OpenFilm version: ' + version);
  const module = await import(pathToFileURL(join(dirname(pkg), 'studio/server/library.mjs')).href);
  const index = module.libraryIndex();
  if (!Array.isArray(index?.items)) throw new Error('Unexpected library index');
  const categories = {};
  const items = new Map();
  for (const item of index.items) {
    if (typeof item?.id !== 'string' || typeof item?.cat !== 'string') throw new Error('Malformed library item');
    items.set(item.cat + '/' + item.id, item);
  }
  for (const item of items.values()) categories[item.cat] = (categories[item.cat] || 0) + 1;
  return { version, categories, items, partsOf: module.partsOf };
}
const old = await inventory(current, '0.4.0');
const upgraded = await inventory(next, '0.5.2');
const missing = {};
const lostDependencyChecks = {};
for (const [key, item] of old.items) {
  if (!upgraded.items.has(key)) missing[item.cat] = (missing[item.cat] || 0) + 1;
  const before = old.partsOf(item);
  const after = new Set(upgraded.partsOf(item));
  if (before.some(part => !after.has(part))) lostDependencyChecks[item.cat] = (lostDependencyChecks[item.cat] || 0) + 1;
}
let prototype = null;
if (process.env.NO996_AUDIT_LEGACY_PROTOTYPE === '1') {
  process.env.NO996_LEGACY_LIBRARY_MODE = '1';
  process.env.NO996_LEGACY_LIBRARY_DIR = join(dirname(current.resolve('openfilm/package.json')), 'library');
  const source = await import(pathToFileURL(resolve('.dev/upgrade-052/packages/openfilm/studio/server/library.mjs')).href);
  const merged = source.libraryIndex();
  const ids = new Set(merged.items.map(item => item.cat + '/' + item.id));
  const stillMissing = {};
  for (const [key, item] of old.items) if (!ids.has(key)) stillMissing[item.cat] = (stillMissing[item.cat] || 0) + 1;
  prototype = { catalogEntries: ids.size, missingExactIdsByCategory: stillMissing, metadataOnly: true };
}
console.log(JSON.stringify({ scope: 'catalog entries only; file availability not tested', baseline: { version: old.version, total: old.items.size, categories: old.categories }, upgraded: { version: upgraded.version, total: upgraded.items.size, categories: upgraded.categories }, missingExactIdsByCategory: missing, lostDependencyChecksByCategory: lostDependencyChecks, prototype, offlinePreservationVerified: false, blockedNetworkRequests: blocked }));
