import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 第 9 项：503 不该只是"不再弹红条"——海报正在画（code:drawing）时前端要自己再来一次。
const root = fileURLToPath(new URL('..', import.meta.url));
const proxy = readFileSync(`${root}src/studio/studio-proxy.mjs`, 'utf8');

test('a poster still being drawn is retried, not reported as a failure', () => {
  assert.match(proxy, /detail:media\|\|\{path:s\}/, 'poster paths are preserved while media probes use safe metadata');
  assert.match(proxy, /r\.status===503/, 'the drawing status is recognised');
  assert.match(proxy, /posterRetry/, 'and the poster is asked for again');
  assert.match(proxy, /cache:"reload"/, 'bypassing the cached 503');
  assert.match(proxy, /n<2/, 'a bounded number of times');
  assert.match(proxy, /return "info"/, 'while the record itself is only info, not an error');
});
