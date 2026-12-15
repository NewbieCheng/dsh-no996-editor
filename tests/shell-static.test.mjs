// P0 的第一层：壳产物必须能被 Host 源安全地解析出来。
// 这里只测解析（不启服务），因为越权与穿越一旦漏过去，后面挂路由再正确也没用。
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { SHELL_PREFIX, resolveShellAsset } from '../src/official/shell-static.mjs';

function shellFixture() {
  const root = mkdtempSync(join(tmpdir(), 'no996-shell-'));
  mkdirSync(join(root, 'assets'), { recursive: true });
  writeFileSync(join(root, 'index.html'), '<!doctype html><div id="root"></div>');
  writeFileSync(join(root, 'assets', 'main-abc123.js'), 'export {}');
  writeFileSync(join(root, 'assets', 'main-abc123.css'), ':root{}');
  writeFileSync(join(root, 'assets', 'font.woff2'), 'x');
  writeFileSync(join(root, 'secret.json'), '{"no":"public"}');
  mkdirSync(join(root, 'nested'));
  writeFileSync(join(root, 'nested', 'page.html'), '<p>ok</p>');
  return root;
}

test('the shell entry is index.html, with and without a trailing slash', () => {
  const root = shellFixture();
  for (const url of [SHELL_PREFIX, `${SHELL_PREFIX}/`]) {
    const found = resolveShellAsset(root, url);
    assert.ok(found, `${url} resolves`);
    assert.equal(found.file, join(root, 'index.html'));
    assert.match(found.type, /text\/html/);
    assert.equal(found.cacheControl, 'no-store', 'the entry must not be cached across a shell swap');
  }
});

test('hashed assets are immutable, and their type comes from the extension', () => {
  const root = shellFixture();
  const js = resolveShellAsset(root, `${SHELL_PREFIX}/assets/main-abc123.js`);
  assert.ok(js);
  assert.match(js.type, /javascript/);
  assert.match(js.cacheControl, /immutable/);
  assert.match(resolveShellAsset(root, `${SHELL_PREFIX}/assets/main-abc123.css`).type, /text\/css/);
  assert.match(resolveShellAsset(root, `${SHELL_PREFIX}/assets/font.woff2`).type, /font\/woff2/);
});

test('a query string does not change which file is served', () => {
  const root = shellFixture();
  const plain = resolveShellAsset(root, `${SHELL_PREFIX}/assets/main-abc123.js`);
  const query = resolveShellAsset(root, `${SHELL_PREFIX}/assets/main-abc123.js?v=2`);
  assert.equal(query.file, plain.file);
});

test('anything outside the prefix is not the shell route', () => {
  const root = shellFixture();
  assert.equal(resolveShellAsset(root, '/api/no996-openfilm/batch'), null);
  assert.equal(resolveShellAsset(root, '/no996-shellx/index.html'), null);
});

test('traversal, absolute paths and encoded dots are refused', () => {
  const root = shellFixture();
  for (const url of [
    `${SHELL_PREFIX}/../package.json`,
    `${SHELL_PREFIX}/%2e%2e/package.json`,
    `${SHELL_PREFIX}/assets/..%2f..%2fpackage.json`,
    `${SHELL_PREFIX}//etc/passwd`,
    `${SHELL_PREFIX}/assets\\main-abc123.js`,
  ]) {
    assert.equal(resolveShellAsset(root, url), null, `${url} must be refused`);
  }
});

test('types we do not ship are refused (map, json, md)', () => {
  const root = shellFixture();
  assert.equal(resolveShellAsset(root, `${SHELL_PREFIX}/secret.json`), null);
  assert.equal(resolveShellAsset(root, `${SHELL_PREFIX}/assets/main-abc123.js.map`), null);
});

test('a directory is not a file, and a missing file is not a hit', () => {
  const root = shellFixture();
  assert.equal(resolveShellAsset(root, `${SHELL_PREFIX}/nested`), null);
  assert.equal(resolveShellAsset(root, `${SHELL_PREFIX}/assets/missing.js`), null);
});
