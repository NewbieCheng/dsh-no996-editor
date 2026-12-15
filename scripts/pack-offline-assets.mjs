import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Local artifact only. This script never contacts npm or publishes a package.
const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, 'vendor', 'openfilm-offline-library');
const version = process.argv[2] ?? '0.1.0';
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Pass an exact asset package version');
const outDir = resolve(process.argv[3] ?? '.dev/asset-packs');
const name = '@newbiecheng/no996-assets-offline';
const file = join(outDir, 'newbiecheng-no996-assets-offline-' + version + '.tgz');
const stage = mkdtempSync(join(tmpdir(), 'no996-offline-assets-'));
const packageRoot = join(stage, 'package');
const manifest = { schemaVersion: 1, name, version, openfilm: '0.5.2', catalog: 'library/index.json', unpackedBytes: 0, files: [] };
const bytesHash = bytes => createHash('sha256').update(bytes).digest('hex');

function collect(at, parts = []) {
  for (const entry of readdirSync(at, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    if (entry.name.startsWith('.') || !/^[a-zA-Z0-9][a-zA-Z0-9_. -]*$/.test(entry.name)) throw new Error('Unsafe asset name: ' + entry.name);
    const from = join(at, entry.name);
    const rel = [...parts, entry.name];
    if (entry.isDirectory()) { collect(from, rel); continue; }
    if (!entry.isFile() || /\.(?:exe|msi|dll|node|dylib|so|sh|bat|cmd|ps1)$/i.test(entry.name)) throw new Error('Unexpected asset: ' + rel.join('/'));
    const bytes = readFileSync(from);
    const target = join(packageRoot, 'library', ...rel);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(from, target);
    manifest.files.push({ path: ['library', ...rel].join('/'), bytes: bytes.length, sha256: bytesHash(bytes) });
    manifest.unpackedBytes += bytes.length;
  }
}

try {
  collect(source);
  const index = JSON.parse(readFileSync(join(source, 'index.json'), 'utf8'));
  const ids = new Set(index.items.map(item => item.id));
  if (index.items.length !== ids.size || !index.items.some(item => item.cat === 'template')) throw new Error('Missing templates or duplicate library IDs');
  const json = (path, value) => writeFileSync(join(packageRoot, path), JSON.stringify(value, null, 2) + '\n');
  json('package.json', { name, version, description: 'Offline No996 Studio asset library and scene templates.', license: 'SEE LICENSE IN library/LICENSE.md', files: ['manifest.json', 'library'], no996Assets: { schema: 1, openfilm: '0.5.2' }, publishConfig: { access: 'public', registry: 'https://registry.npmjs.org/' } });
  json('manifest.json', manifest);
  mkdirSync(outDir, { recursive: true });
  execFileSync('tar', ['-czf', file, '-C', stage, 'package'], { stdio: 'inherit' });
  console.log(JSON.stringify({ file, items: ids.size, templates: index.items.filter(item => item.cat === 'template').length, unpackedBytes: manifest.unpackedBytes, bytes: statSync(file).size, sha256: bytesHash(readFileSync(file)) }));
} finally {
  rmSync(stage, { recursive: true, force: true });
}
