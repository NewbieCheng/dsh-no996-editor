// Verify the isolated 0.26.1 snapshot retained all existing worktree patches.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { splitDiff } from './split-patch.mjs';

const target = resolve(process.argv[2] || '.dev/diagnostics-0261-release-shell');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const series = json('patches/series.json');
const manifest = json(join(target, 'manifest.json'));
const bySource = new Map();
for (const entry of series.patches) {
  assert(!bySource.has(entry.source));
  bySource.set(entry.source, readFileSync(join('patches', entry.file), 'utf8').replaceAll('\r\n','\n'));
}
for (const name of ['ProjectFrame.patch', 'project-read.patch']) {
  const [candidate] = splitDiff(readFileSync(join('patches/candidates/0.26.1', name), 'utf8'));
  bySource.set(candidate.source, candidate.body);
}
assert.equal(manifest.version, series.upstream.version);
assert.equal(manifest.commit, series.upstream.commit);
const combined = splitDiff(readFileSync(join(target, 'patch.diff'), 'utf8'));
assert.equal(combined.length, bySource.size);
assert.deepEqual([...combined.map(value => value.source)].sort(), [...manifest.patch.files].sort());
for (const patch of combined) assert.equal(patch.body, bySource.get(patch.source), patch.source);
console.log(`Candidate includes all ${combined.length} reviewed patches.`);
