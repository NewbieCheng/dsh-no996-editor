#!/usr/bin/env node
/**
 * Inspect a packed `.tgz` artifact and print a deterministic layout report:
 * version, flavor (slim vs full), SHA-256, compressed/unpacked size,
 * Top 20 largest files, duplicate file hashes, and missing required entrypoints.
 *
 * Usage: node scripts/report-package-layout.mjs <path-to-tgz> [--json]
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const REQUIRED_ENTRIES = [
  'package.json',
  'index.js',
  'client.js',
  'cordis.patch.yml',
  'vendor/official-shell/ui/index.html',
  'src/native/mode-policy.mjs',
  'src/native/mode-service.mjs',
  'src/native/step-policy.mjs',
  'src/tools/film-tool-catalog.mjs',
  'src/native/skill-catalog.mjs',
  'src/native/film-skill-provider.mjs',
  'src/host/film-trace.mjs',
];

function walkFiles(root, prefix = '', out = []) {
  for (const name of readdirSync(root).sort()) {
    const full = join(root, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    const st = statSync(full);
    if (st.isDirectory()) walkFiles(full, rel, out);
    else if (st.isFile()) out.push({ path: rel, size: st.size, full });
  }
  return out;
}

export function reportPackageLayout(tgzPath) {
  const abs = resolve(tgzPath);
  if (!existsSync(abs)) throw new Error(`Tarball not found: ${abs}`);
  const tgzBuf = readFileSync(abs);
  const sha256 = createHash('sha256').update(tgzBuf).digest('hex');
  const compressedBytes = tgzBuf.length;

  const temp = mkdtempSync(join(tmpdir(), 'no996-pkg-layout-'));
  try {
    execFileSync('tar', ['-xzf', abs, '-C', temp], { stdio: 'pipe', windowsHide: true });
    const pkgDir = join(temp, 'package');
    if (!existsSync(pkgDir)) throw new Error('Invalid npm tarball: missing package/ root');

    const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
    const files = walkFiles(pkgDir);
    let unpackedBytes = 0;
    const byHash = new Map();

    for (const file of files) {
      unpackedBytes += file.size;
      if (file.size >= 4096) {
        const digest = createHash('sha256').update(readFileSync(file.full)).digest('hex').slice(0, 12);
        const list = byHash.get(digest) ?? [];
        list.push({ path: file.path, size: file.size });
        byHash.set(digest, list);
      }
    }

    const hasOfflineAssets = files.some((f) => f.path.startsWith('vendor/openfilm-offline-library/'));
    const flavor = hasOfflineAssets ? 'full' : 'slim';
    const top20 = [...files]
      .sort((a, b) => b.size - a.size)
      .slice(0, 20)
      .map(({ path, size }) => ({ path, size }));
    const duplicates = [...byHash.entries()]
      .filter(([, list]) => list.length > 1)
      .map(([hash, list]) => ({ hash, size: list[0].size, count: list.length, paths: list.map((x) => x.path) }))
      .sort((a, b) => b.size * (b.count - 1) - a.size * (a.count - 1))
      .slice(0, 10);

    const fileSet = new Set(files.map((f) => f.path));
    const missingEntries = REQUIRED_ENTRIES.filter((entry) => !fileSet.has(entry));

    return {
      tarball: abs,
      name: pkg.name,
      version: pkg.version,
      flavor,
      sha256,
      fileCount: files.length,
      compressedBytes,
      unpackedBytes,
      top20,
      duplicates,
      missingEntries,
    };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  const tgz = args.find((a) => !a.startsWith('-'));
  if (!tgz) {
    console.error('Usage: node scripts/report-package-layout.mjs <path-to-tgz> [--json]');
    process.exit(1);
  }
  const report = reportPackageLayout(tgz);
  if (args.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`package:    ${report.name}@${report.version} (${report.flavor})`);
    console.log(`sha256:     ${report.sha256}`);
    console.log(`files:      ${report.fileCount}`);
    console.log(`compressed: ${(report.compressedBytes / 1048576).toFixed(2)} MiB (${report.compressedBytes} B)`);
    console.log(`unpacked:   ${(report.unpackedBytes / 1048576).toFixed(2)} MiB (${report.unpackedBytes} B)`);
    console.log(`missing:    ${report.missingEntries.length ? report.missingEntries.join(', ') : 'none'}`);
    console.log('top 5 largest:');
    for (const item of report.top20.slice(0, 5)) {
      console.log(`  ${(item.size / 1048576).toFixed(2).padStart(6)} MiB  ${item.path}`);
    }
  }
  if (report.missingEntries.length) process.exit(1);
}
