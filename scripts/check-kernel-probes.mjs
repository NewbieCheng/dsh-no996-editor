// Run against the unpacked candidate (imported by its openfilm alias).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
const pkg = resolve(process.argv[2] || 'node_modules/openfilm');
const root = await mkdtemp(resolve('.dev/probe-test-'));
Object.assign(process.env, { OPENFILM_HOME: root, OPENFILM_SHARED_HOME: root, OPENFILM_NO_UPDATE_CHECK: '1', OPENFILM_NO_STATS: '1' });
const load = sub => import(pathToFileURL(join(pkg, 'plugins/film', sub)).href);
const { derive } = await load('server.mjs');
const { closePageFrames } = await load('server/pageframes.mjs');
const frames = '<script>window.film={duration:3,width:640,height:360,frame(){}}</script>';
const html = { 'plain.html': '<html><body>Hello</body></html>', 'ok.html': frames, 'slow.html': '<script>window.film={frame(){},ready:new Promise(()=>{})}</script>', 'bad.html': '<script>window.film={frame(){},ready(){throw Error("invalid film")}}</script>' };
for (const [name, body] of Object.entries(html)) await writeFile(join(root, name), body);
const seen = new Map();
const server = createServer((req,res) => {
  const file = req.url.slice(1);
  seen.set(file, 1 + (seen.get(file) || 0));
  res.setHeader('Content-Type', 'text/html');
  res.end(html[file] || '');
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const folder = `http://127.0.0.1:${server.address().port}`;
const probe = path => derive(root, { what:'probe', path, folder, params:new URLSearchParams() });
try {
  const t = performance.now();
  assert.deepEqual(await probe('plain.html'), {json:{}});
  assert.equal(seen.size, 0);
  console.log('non-film HTML, no Chromium request:', Math.round(performance.now()-t), 'ms');
  await assert.rejects(probe('missing.html'), e=>e.status===404);
  await assert.rejects(probe('../outside.html'), e=>e.status===404);
  const expected = {json:{duration:3,width:640,height:360}};
  assert.deepEqual(await Promise.all([probe('ok.html'),probe('ok.html')]), [expected, expected]);
  assert.deepEqual(await probe('ok.html'),expected);
  assert.equal(seen.get('ok.html'),1);
  const before = performance.now();
  const stalled = assert.rejects(probe('slow.html'), e=>e.status===504 && e.extra?.code==='PAGE_PROBE_TIMEOUT');
  assert.deepEqual(await probe('plain.html'), {json:{}});
  await stalled;
  const ms = performance.now()-before;
  assert.ok(ms>=5500 && ms<10000, String(ms));
  console.log('stalled readiness isolated:', Math.round(ms),'ms');
  // Same file stamp: serve the recovered dependency on the second navigation.
  html['slow.html'] = frames.replace('frame(){}', 'ready:new Promise(done=>setTimeout(done,6300)),frame(){}');
  assert.deepEqual(await probe('slow.html'),expected);
  assert.equal(seen.get('slow.html'),2);
  await assert.rejects(probe('bad.html'), e=>e.status===422);
  console.log('PASS: missing, containment, deduplication, cache, timeout, slow retry and real errors');
} finally {
  await closePageFrames();
  server.closeAllConnections();
  server.close();
}
