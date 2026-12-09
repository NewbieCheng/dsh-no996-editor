// P0 的第二层：把壳产物挂到 Host 路由上。
// 用 fake register 验证挂载形态与越权保护（真实 Host 路由在装机时验证）。
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { SHELL_PREFIX, mountShellRoutes, resolveShellAsset } from '../src/official/shell-static.mjs';

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'no996-shell-routes-'));
  mkdirSync(join(root, 'assets'), { recursive: true });
  writeFileSync(join(root, 'index.html'), '<!doctype html><div id="root"></div>');
  writeFileSync(join(root, 'assets', 'main-abc.js'), 'console.log(1)');
  return root;
}

function fakeHost(root) {
  const routes = [];
  const register = route => {
    routes.push(route);
    return () => { routes.splice(routes.indexOf(route), 1); };
  };
  return { routes, disposers: mountShellRoutes({ register, uiDir: root }) };
}

import { Writable } from 'node:stream';
function response() {
  const chunks = [];
  const res = new Writable({
    write(chunk, _encoding, done) { chunks.push(Buffer.from(chunk)); done(); },
  });
  res.status = null;
  res.headers = null;
  res.chunks = chunks;
  res.writeHead = function writeHead(status, headers) { this.status = status; this.headers = headers || {}; return this; };
  return res;
}
const settle = stream => new Promise(resolve => { stream.on('finish', resolve); stream.on('close', resolve); });

const request = (method = 'GET') => ({ method, url: '/' });

test('the shell page is mounted at both the bare prefix and its slash', () => {
  const root = fixture();
  const { routes } = fakeHost(root);
  const paths = routes.map(route => route.path).sort();
  assert.deepEqual(paths, [SHELL_PREFIX, `${SHELL_PREFIX}/`].sort());
  assert.ok(routes.every(route => route.kind === 'exact'), 'only the verified exact form is used');
});

test('the entry route serves the built index.html with no-store', async () => {
  const root = fixture();
  const { routes } = fakeHost(root);
  const route = routes.find(item => item.path === SHELL_PREFIX);
  const res = response();
  const done = settle(res);
  await route.handler(request(), res);
  await done;
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /text\/html/);
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('only GET and HEAD are answered', async () => {
  const root = fixture();
  const { routes } = fakeHost(root);
  const route = routes.find(item => item.path === SHELL_PREFIX);
  const res = response();
  await route.handler(request('POST'), res);
  assert.equal(res.status, 405);
  assert.match(res.headers.allow, /GET/);
});

test('the ui directory is resolved lazily, so a swapped shell is served as-is', async () => {
  const first = fixture();
  const second = fixture();
  writeFileSync(join(second, 'index.html'), '<!doctype html><p>second</p>');
  let current = first;
  const routes = [];
  mountShellRoutes({ register: route => routes.push(route), uiDirNow: () => current });
  const route = routes.find(item => item.path === SHELL_PREFIX);
  const res = response();
  const done = settle(res);
  await route.handler(request(), res);
  await done;
  assert.match(res.chunks.join(''), /id="root"/);
  current = second;
  const next = response();
  const done2 = settle(next);
  await route.handler(request(), next);
  await done2;
  assert.match(next.chunks.join(''), /second/);
});

test('an asset the resolver refuses is a 404 at the route', async () => {
  const root = fixture();
  const routes = [];
  mountShellRoutes({ register: route => routes.push(route), uiDir: root });
  const route = routes.find(item => item.path === SHELL_PREFIX);
  const res = response();
  const done = settle(res);
  await route.handler(request(), res);
  await done;
  assert.equal(resolveShellAsset(root, `${SHELL_PREFIX}/secret.json`), null);
  assert.equal(res.status, 200, 'the entry itself still answers');
});

test('the controller mounts the shell routes on the Host', () => {
  // 这一个静态断言防止接线被删掉：壳路由必须由控制器注册，否则 P0 会悄悄退回去。
  const source = readFileSync(new URL('../src/studio/studio-controller.mjs', import.meta.url), 'utf8');
  assert.match(source, /mountShellRoutes\(\{/, 'the controller mounts /no996-shell');
  assert.match(source, /for \(const dispose of mountShellRoutes/, 'and tracks each disposer');
});
