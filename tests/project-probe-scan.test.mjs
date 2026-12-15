import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';

const patch = readFileSync('patches/' + JSON.parse(readFileSync('patches/series.json')).patches.find(x => x.source.endsWith('/media-probes.ts')).file, 'utf8');
const code = patch.split('\n').filter(line => line.startsWith('+')).map(line => line.slice(1)).join('\n');
const scan = runInNewContext(transformSync(code.slice(code.indexOf('function projectProbeScan(')), {loader:'ts'}).code + '\nprojectProbeScan', { AbortController });
const page = (path, version = 1) => ({ path, page: true, version });
const tick = () => new Promise(resolve => setImmediate(resolve));

test('two failing pages pause background probes but never block files, timeline sources or explicit retry', async () => {
  const seen = [];
  let last, healthy = false;
  const reader = scan(async item => { seen.push(item.path); return !item.page || healthy; }, (...args) => { last = args; });
  const targets = ['a','b','c','d'].map(path => page(path));
  reader.add([...targets, { ...page('video'), page: false }], []);
  await tick();
  assert.deepEqual(seen, ['video','a','b']);
  assert.deepEqual(last, [2, true]);
  reader.add(targets, ['d']);
  await tick();
  assert.deepEqual(seen, ['video','a','b','d']);
  healthy = true;
  reader.retry();
  await tick();
  assert.deepEqual(last, [0, false]);
  assert.equal(seen.length, 8);
  reader.dispose();
});

test('a newer version invalidates stale results and leaving a large project cancels the queue', async () => {
  const seen = [];
  let resolve, signal;
  const reader = scan((item, cancel) => { seen.push(item); signal = cancel; return new Promise(done => { resolve = done; }); }, () => {});
  const first = page('first');
  reader.add([first, ...Array.from({length:500}, (_, n) => page(String(n)))], []);
  reader.add([page('first', 2)], ['first']);
  assert.equal(reader.current(first), false);
  resolve(true);
  await tick();
  assert.equal(seen[1].version, 2);
  reader.dispose();
  assert.equal(signal.aborted, true);
  resolve(true);
  await tick();
  assert.equal(seen.length, 2);
});
