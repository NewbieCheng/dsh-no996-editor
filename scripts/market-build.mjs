#!/usr/bin/env node
// Build a template-market index from a folder of recipe ZIPs.
//
// Usage: node scripts/market-build.mjs <folder> --base-url https://example.test/templates [--out index.json]
//
// Each <id>.no996-template.zip (or <id>.zip) becomes an entry. A sibling
// <id>.json may carry { title, description }; without it the file name is the
// title. Nothing is uploaded: the index is written locally for review.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildMarketIndex } from '../src/film/market-index.mjs';

const args = process.argv.slice(2);
const folder = args.find(value => !value.startsWith('-'));
const flag = name => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
const baseUrl = flag('--base-url');
const out = flag('--out') ?? 'market-index.json';
if (!folder || !baseUrl) {
  console.error('usage: node scripts/market-build.mjs <folder> --base-url <https://…/> [--out file]');
  process.exit(2);
}
const zipOk = name => /^([a-z0-9][a-z0-9.-]{1,63})(\.no996-template)?\.zip$/i.test(name);
const entries = [];
for (const name of readdirSync(folder).sort()) {
  if (!zipOk(name)) continue;
  const id = name.replace(/\.no996-template\.zip$/i, '').replace(/\.zip$/i, '').toLowerCase();
  const bytes = readFileSync(join(folder, name));
  const metaPath = join(folder, id + '.json');
  const meta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : {};
  entries.push({
    id,
    title: typeof meta.title === 'string' && meta.title.trim() ? meta.title : id,
    description: typeof meta.description === 'string' ? meta.description : '',
    url: new URL(name, baseUrl.endsWith('/') ? baseUrl : baseUrl + '/').toString(),
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}
if (!entries.length) { console.error('no *.zip found in ' + folder); process.exit(1); }
const index = buildMarketIndex(entries);
writeFileSync(resolve(out), JSON.stringify(index, null, 2) + '\n');
console.log('wrote ' + resolve(out) + ' with ' + index.templates.length + ' template(s)');
