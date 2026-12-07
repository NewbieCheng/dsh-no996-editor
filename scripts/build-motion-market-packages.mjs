#!/usr/bin/env node
// Build publish-ready market packages from a template batch.
//
// Each source ZIP is a runtime fragment (index.html + fragment.json + app/).
// The No996 Editor that ships today imports `motion` recipe packages through
// `src/film/motion-import`; this tool extracts that inner `.motion` from every
// ZIP, re-hashes the exact bytes that will be served, and writes a candidate
// manifest. Nothing is uploaded and nothing becomes public here.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { importMotion } from '../src/film/motion-import/index.mjs';

const root = resolve(process.argv[2] ?? '.');
const outDir = resolve(process.argv[3] ?? '.dev/motion-market-packages');
const SLUG = /^[a-z][a-z0-9-]{2,63}$/;
const MAX_PACKAGE = 24 * 1024 * 1024;

async function zipEntries(path) {
  const bytes = await readFile(path);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66560); i--) {
    if (bytes.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP_END_NOT_FOUND');
  const count = bytes.readUInt16LE(eocd + 10);
  let cursor = bytes.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (bytes.readUInt32LE(cursor) !== 0x02014b50) throw new Error('ZIP_DIR_BROKEN');
    const method = bytes.readUInt16LE(cursor + 10);
    const compressed = bytes.readUInt32LE(cursor + 20);
    const nameLength = bytes.readUInt16LE(cursor + 28);
    const extraLength = bytes.readUInt16LE(cursor + 30);
    const commentLength = bytes.readUInt16LE(cursor + 32);
    const localOffset = bytes.readUInt32LE(cursor + 42);
    const name = bytes.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
    entries.set(name, { method, compressed, localOffset });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return { bytes, entries };
}

function readEntry(zip, name) {
  const entry = zip.entries.get(name);
  if (!entry) return null;
  const { bytes } = zip;
  const nameLength = bytes.readUInt16LE(entry.localOffset + 26);
  const extraLength = bytes.readUInt16LE(entry.localOffset + 28);
  const start = entry.localOffset + 30 + nameLength + extraLength;
  const raw = bytes.subarray(start, start + entry.compressed);
  return entry.method === 0 ? raw : inflateRawSync(raw);
}

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
await mkdir(outDir, { recursive: true });

const rows = [];
for (const item of manifest.templates) {
  const row = { sourceId: item.templateId, title: item.title, category: item.category, ratio: item.ratio,
    measured: item.measured, quality: item.quality, seconds: item.seconds, slots: item.slots };
  const slugSource = String(item.templateId ?? '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  row.id = SLUG.test(slugSource) ? slugSource : 'm' + slugSource.replace(/[^a-z0-9-]/g, '').slice(0, 56);
  try {
    const zip = await zipEntries(join(root, item.zip));
    const names = [...zip.entries.keys()];
    const motions = names.filter(name => name.endsWith('.motion'));
    if (motions.length !== 1) throw new Error('MOTION_COUNT_' + motions.length);
    row.package = readEntry(zip, motions[0]);
    if (row.package.length > MAX_PACKAGE) throw new Error('OVER_24MIB');
    const frag = JSON.parse(readEntry(zip, names.find(name => /(^|\/)fragment\.json$/.test(name))).toString('utf8'));
    row.redistribution = frag.rights?.redistribution ?? 'unknown';
    const imported = await importMotion(row.package, { title: item.title });
    row.fidelity = imported.recipe.fidelity;
    row.importSlots = imported.recipe.slots.length;
    row.importScenes = imported.recipe.scenes.length;
    row.importRatio = imported.recipe.canvas?.ratio;
    row.importError = null;
  } catch (error) {
    row.package = null;
    row.importError = error?.code ?? error?.message ?? 'unknown';
  }
  if (row.package) {
    row.bytes = row.package.length;
    row.sha256 = sha256(row.package);
    row.file = `${row.id}.motion`;
    await writeFile(join(outDir, row.file), row.package);
    delete row.package;
  }
  rows.push(row);
}

const summary = {
  count: rows.length,
  importable: rows.filter(row => row.sha256).length,
  blocked: rows.filter(row => !row.sha256).length,
  rights: rows.reduce((acc, row) => ({ ...acc, [row.redistribution]: (acc[row.redistribution] ?? 0) + 1 }), {}),
  totalBytes: rows.reduce((sum, row) => sum + (row.bytes ?? 0), 0),
};
await writeFile(join(outDir, 'candidates.json'), JSON.stringify({ generatedAt: new Date().toISOString(), summary, rows }, null, 1));
console.log(JSON.stringify(summary, null, 2));
for (const row of rows.filter(row => !row.sha256).slice(0, 15)) console.log('blocked', row.sourceId, row.importError);
