#!/usr/bin/env node
// Read-only inventory of a template batch: verifies every ZIP/cover pair against
// its manifest, reads each fragment.json, and writes a publish-candidate report.
// It never unpacks, runs or uploads package content.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';

const root = resolve(process.argv[2] ?? '.');
const outPath = process.argv[3];
const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
const SLUG = /^[a-z][a-z0-9-]{2,63}$/;

async function sha256(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

// Minimal ZIP central-directory reader: names and sizes only, no extraction.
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
    const size = bytes.readUInt32LE(cursor + 24);
    const nameLength = bytes.readUInt16LE(cursor + 28);
    const extraLength = bytes.readUInt16LE(cursor + 30);
    const commentLength = bytes.readUInt16LE(cursor + 32);
    const localOffset = bytes.readUInt32LE(cursor + 42);
    const name = bytes.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
    entries.set(name, { method, compressed, size, localOffset });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return { bytes, entries };
}

async function readEntry(zip, name) {
  const entry = zip.entries.get(name);
  if (!entry) return null;
  const { bytes } = zip;
  if (bytes.readUInt32LE(entry.localOffset) !== 0x04034b50) throw new Error('ZIP_LOCAL_BROKEN');
  const nameLength = bytes.readUInt16LE(entry.localOffset + 26);
  const extraLength = bytes.readUInt16LE(entry.localOffset + 28);
  const start = entry.localOffset + 30 + nameLength + extraLength;
  const raw = bytes.subarray(start, start + entry.compressed);
  if (entry.method === 0) return raw;
  if (entry.method !== 8) throw new Error('ZIP_METHOD_UNSUPPORTED');
  return inflateRawSync(raw);
}

const rows = [];
for (const item of manifest.templates) {
  const row = { id: item.templateId, title: item.title, category: item.category, ratio: item.ratio,
    zip: item.zip, cover: item.cover, manifestBytes: item.bytes, measured: item.measured, quality: item.quality,
    problems: [], rights: null, canvas: null, durationSec: null, hasMotion: false };
  const slug = String(item.templateId ?? '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  row.marketSlug = SLUG.test(slug) ? slug : 'm' + slug.replace(/[^a-z0-9-]/g, '').slice(0, 56);
  try {
    const zipPath = join(root, item.zip);
    row.zipBytes = (await readFile(zipPath).then(b => b.length));
    row.zipSha256 = await sha256(zipPath);
    row.coverSha256 = await sha256(join(root, item.cover));
    const zip = await zipEntries(zipPath);
    const names = [...zip.entries.keys()];
    const frags = names.filter(name => /(^|\/)fragment\.json$/.test(name));
    row.hasMotion = names.some(name => name.endsWith('.motion'));
    if (frags.length !== 1) row.problems.push('FRAGMENT_COUNT_' + frags.length);
    else {
      const frag = JSON.parse((await readEntry(zip, frags[0])).toString('utf8'));
      row.rights = frag.rights?.redistribution ?? null;
      row.canvas = frag.renderer?.canvas ?? null;
      row.durationSec = frag.renderer?.duration_seconds ?? null;
      row.fragmentSchema = frag.schema ?? null;
      row.slotCount = Array.isArray(frag.slots) ? frag.slots.length : 0;
      row.audioTracks = Array.isArray(frag.audio) ? frag.audio.length : 0;
      if (frag.template_id !== item.templateId) row.problems.push('FRAGMENT_ID_MISMATCH');
      if (frag.renderer?.canvas?.ratio && frag.renderer.canvas.ratio.replace(':', '比') && !String(item.ratio).includes(frag.renderer.canvas.ratio.split(':')[0])) row.problems.push('RATIO_MISMATCH');
    }
    for (const name of names) {
      if (name.includes('..') || name.startsWith('/') || /^[A-Za-z]:/.test(name)) row.problems.push('UNSAFE_PATH');
    }
    if (names.some(name => name.includes('__MACOSX'))) row.problems.push('MACOSX_JUNK');
  } catch (error) { row.problems.push('READ_ERROR_' + (error?.message ?? 'unknown')); }
  if (row.zipBytes !== undefined && row.zipBytes !== item.bytes) row.problems.push('SIZE_DRIFT');
  if (row.zipBytes > 64 * 1024 * 1024) row.problems.push('OVER_64MIB');
  rows.push(row);
}

const byRights = {};
for (const row of rows) byRights[row.rights ?? 'unknown'] = (byRights[row.rights ?? 'unknown'] ?? 0) + 1;
const summary = {
  count: rows.length,
  rights: byRights,
  problems: rows.filter(row => row.problems.length).length,
  over64: rows.filter(row => row.problems.includes('OVER_64MIB')).length,
  withMotion: rows.filter(row => row.hasMotion).length,
  byMeasured: rows.reduce((acc, row) => ({ ...acc, [row.measured]: (acc[row.measured] ?? 0) + 1 }), {}),
  totalZipBytes: rows.reduce((sum, row) => sum + (row.zipBytes ?? 0), 0),
};
if (outPath) await writeFile(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), summary, rows }, null, 1));
console.log(JSON.stringify(summary, null, 2));
console.log(rows.filter(row => row.problems.length).slice(0, 20).map(row => `${row.id}: ${row.problems.join(',')}`).join('\n'));
