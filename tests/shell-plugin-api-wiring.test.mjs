// P0′ 的接线点有两个：面板用的代理（portalProxyOptions）和壳页面用的代理（proxyFor）。
// 少一个，制片面板就静默不渲染（404），而界面看起来"什么都没坏"。这条测试盯住两处都带上 handler。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const controller = readFileSync(new URL('../src/studio/studio-controller.mjs', import.meta.url), 'utf8');

test('every proxy the shell can be served from passes the plugin api table', () => {
  const sites = controller.match(/pluginApi: \(\) => \(batchRoutes\?\.handler/g) ?? [];
  assert.equal(sites.length, 2, 'both proxy constructions must carry pluginApi');
});

test('the proxy answers only the plugin prefix and reuses the editor session check', () => {
  const proxy = readFileSync(new URL('../src/studio/studio-proxy.mjs', import.meta.url), 'utf8');
  assert.match(proxy, /path\.startsWith\('\/api\/no996-openfilm\/'\)/, 'the prefix is explicit');
  assert.match(proxy, /!permitted\(req, false\) \|\| !authenticated\(req\) \|\| !isSameFetchSite\(req\)/, 'no new trust boundary');
  assert.match(proxy, /PLUGIN_ROUTE_DENIED/, 'a refused call is named, not silent');
});

test('the batch handler can be called directly without a second admission', () => {
  const batch = readFileSync(new URL('../src/studio/studio-controller/routes/batch.mjs', import.meta.url), 'utf8');
  assert.match(batch, /__no996TrustedEditor/, 'the proxy already authenticated this browser');
  assert.match(batch, /dispose\.handler =/, 'the handler is exposed for the proxy');
});
