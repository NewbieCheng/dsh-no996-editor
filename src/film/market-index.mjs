// The template market is an index plus ZIPs. This module only builds and
// checks the index: no network, no upload, no hidden trust in a package.
import { createHash } from 'node:crypto';

const bad = code => Object.assign(new Error(code), { code });
const ID = /^[a-z0-9][a-z0-9.-]{1,63}$/;
const URL_OK = url => { try { const parsed = new URL(url); return parsed.protocol === 'https:' || parsed.protocol === 'http:'; } catch { return false; } };

/** One published entry, hashed from the bytes that will actually be served. */
export function marketEntry({ id, title, description = '', url, zip }) {
  if (typeof id !== 'string' || !ID.test(id)) throw bad('MARKET_ENTRY_INVALID');
  if (typeof title !== 'string' || !title.trim() || title.length > 80) throw bad('MARKET_ENTRY_INVALID');
  if (typeof description !== 'string' || description.length > 300) throw bad('MARKET_ENTRY_INVALID');
  if (typeof url !== 'string' || !URL_OK(url)) throw bad('MARKET_ENTRY_INVALID');
  if (!Buffer.isBuffer(zip) || zip.length < 22) throw bad('MARKET_ENTRY_INVALID');
  return { id, title: title.trim(), description: description.trim(), url, sha256: createHash('sha256').update(zip).digest('hex') };
}

/** The index a client reads: version 1, at most 100 entries, unique ids. */
export function buildMarketIndex(entries) {
  if (!Array.isArray(entries) || !entries.length || entries.length > 100) throw bad('MARKET_INDEX_INVALID');
  const seen = new Set();
  const templates = entries.map(entry => {
    if (!entry || typeof entry.id !== 'string' || seen.has(entry.id) || typeof entry.title !== 'string' || !entry.title.trim() ||
      typeof entry.url !== 'string' || !URL_OK(entry.url) || !/^[a-f0-9]{64}$/.test(entry.sha256) ||
      (entry.description !== undefined && (typeof entry.description !== 'string' || entry.description.length > 300))) throw bad('MARKET_INDEX_INVALID');
    seen.add(entry.id);
    return { id: entry.id, title: entry.title.trim().slice(0, 80), description: (entry.description ?? '').slice(0, 300), url: entry.url, sha256: entry.sha256 };
  });
  return { version: 1, templates };
}

/** A published index is data: read it strictly, so a typo never becomes a
 * confusing install failure later. */
export function readMarketIndex(value) {
  if (!value || typeof value !== 'object' || value.version !== 1 || !Array.isArray(value.templates) || !value.templates.length || value.templates.length > 100) throw bad('MARKET_INDEX_INVALID');
  return buildMarketIndex(value.templates);
}
