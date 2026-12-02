import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { buildMarketIndex, marketEntry, readMarketIndex } from '../src/film/market-index.mjs';

const zip = Buffer.from('PK\u0005\u0006' + '\0'.repeat(18), 'binary');

test('an entry is hashed from the bytes that will be served', () => {
  const entry = marketEntry({ id: 'prism-type', title: 'Prism', description: 'Kinetic title', url: 'https://example.test/prism.zip', zip });
  assert.equal(entry.sha256, createHash('sha256').update(zip).digest('hex'));
  const index = buildMarketIndex([entry]);
  assert.equal(index.version, 1);
  assert.deepEqual(index.templates, [entry]);
  assert.deepEqual(readMarketIndex(index), index);
});

test('a broken index is refused instead of half publishing', () => {
  const entry = marketEntry({ id: 'a1', title: 'A', url: 'https://example.test/a.zip', zip });
  assert.throws(() => buildMarketIndex([entry, entry]), { code: 'MARKET_INDEX_INVALID' }, 'duplicate ids');
  assert.throws(() => buildMarketIndex([]), { code: 'MARKET_INDEX_INVALID' });
  assert.throws(() => buildMarketIndex([{ ...entry, sha256: 'nope' }]), { code: 'MARKET_INDEX_INVALID' });
  assert.throws(() => buildMarketIndex([{ ...entry, url: 'file:///etc/passwd' }]), { code: 'MARKET_INDEX_INVALID' });
  assert.throws(() => readMarketIndex({ version: 2, templates: [entry] }), { code: 'MARKET_INDEX_INVALID' });
  assert.throws(() => marketEntry({ id: '../evil', title: 'A', url: 'https://example.test/a.zip', zip }), { code: 'MARKET_ENTRY_INVALID' });
  assert.throws(() => marketEntry({ id: 'a1', title: '', url: 'https://example.test/a.zip', zip }), { code: 'MARKET_ENTRY_INVALID' });
});
