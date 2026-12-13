import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createNativeError, ERROR_CODES } from '../../contracts/errors.mjs';
import { findLibraryItem, loadBuiltInLibraryModule } from '../../film/library-presets.mjs';

function normalizeItem(raw) {
  const id = String(raw?.id ?? '');
  return {
    id,
    source: 'openfilm-offline',
    version: String(raw?.version ?? '0.5.5'),
    digest: createHash('sha1').update(JSON.stringify({ id, type: raw?.type ?? raw?.category })).digest('hex').slice(0, 12),
    category: String(raw?.category ?? raw?.type ?? 'effect'),
    title: String(raw?.title ?? raw?.name ?? id),
    license: String(raw?.license ?? 'MIT'),
    offline: true,
    previewRef: raw?.preview ?? raw?.thumbnail ?? undefined,
    assetRef: raw?.entry ?? raw?.file ?? undefined,
  };
}

export function createLibraryAdapter() {
  async function search({ query = '', category = '', limit = 40 } = {}) {
    const mod = await loadBuiltInLibraryModule();
    if (!mod) return { items: [], total: 0, available: false };
    const idx = mod.libraryIndex();
    const rawItems = Array.isArray(idx?.items) ? idx.items : [];
    const q = String(query || '').trim().toLowerCase();
    const cat = String(category || '').trim().toLowerCase();

    let filtered = rawItems.map(normalizeItem);
    if (cat) {
      filtered = filtered.filter(i => i.category.toLowerCase() === cat);
    }
    if (q) {
      filtered = filtered.filter(i =>
        i.id.toLowerCase().includes(q)
        || i.title.toLowerCase().includes(q)
        || i.category.toLowerCase().includes(q));
    }
    const max = Math.min(100, Math.max(1, Number(limit) || 40));
    return {
      items: filtered.slice(0, max),
      total: filtered.length,
      available: true,
    };
  }

  async function inspect(id) {
    const found = await findLibraryItem(id);
    if (!found) {
      throw createNativeError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Library item "${id}" not found`,
        stage: 'library-adapter',
      });
    }
    return {
      ...normalizeItem(found.item),
      raw: found.item,
      builtInRoot: found.builtInRoot ? true : false,
    };
  }

  async function preview(id) {
    const info = await inspect(id);
    return {
      id: info.id,
      title: info.title,
      category: info.category,
      previewRef: info.previewRef ?? null,
    };
  }

  async function resolve(id) {
    const info = await inspect(id);
    return {
      id: info.id,
      version: info.version,
      digest: info.digest,
      license: info.license,
      offline: info.offline,
    };
  }

  async function verify(id) {
    const found = await findLibraryItem(id);
    if (!found) return { ok: false, id, reason: 'missing' };
    const rootOk = !found.builtInRoot || existsSync(found.builtInRoot);
    return { ok: rootOk, id: found.id, version: String(found.item?.version ?? '0.5.5') };
  }

  return { search, inspect, preview, resolve, verify };
}
