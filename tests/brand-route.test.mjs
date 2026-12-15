import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

// 「品牌与 Logo」页签的数据门：只能由本窗口浏览器调用，只能改四个文本字段与三个颜色，
// 写的是**用户目录下的覆盖文件**，包内 brand.json 永远不动。测试全程用临时路径，
// 绝不碰真实的 ~/.dsh/no996-openfilm。
const sandbox = mkdtempSync(join(tmpdir(), 'no996-brand-'));
process.env.NO996_BRAND_OVERRIDE = join(sandbox, 'brand-override.json');

const { createBrandRoutes } = await import('../src/studio/studio-controller/routes/brand.mjs');

const BROWSER = { id: 'browser' };
const makeCtx = (peer = BROWSER) => ({ connection: { admit: () => ({ peer }), browserPeer: BROWSER } });

function fakeRes() {
  return {
    status: 0,
    body: '',
    setHeader() {},
    writeHead(status) { this.status = status; return this; },
    end(chunk = '') { this.body = chunk; return this; },
  };
}

const mount = (ctx = makeCtx()) => {
  const route = createBrandRoutes({ ctx, register: (spec) => spec, track: (spec) => spec });
  return route.handler;
};

const request = (payload) => ({
  method: 'POST',
  headers: {},
  async *[Symbol.asyncIterator]() {
    if (payload !== undefined) yield Buffer.from(JSON.stringify(payload));
  },
});

const call = async (handler, payload) => {
  const res = fakeRes();
  await handler(request(payload), res);
  return { status: res.status, body: res.body ? JSON.parse(res.body) : null };
};

test('snapshot answers one read-only frame', async () => {
  const { status, body } = await call(mount(), { action: 'snapshot' });
  assert.equal(status, 200);
  assert.equal(typeof body.brand.name, 'string');
  assert.equal(typeof body.brand.colors.accent, 'string');
  assert.equal(body.overridden, false);
});

test('save writes the override file and reports it', async () => {
  const handler = mount();
  const { status, body } = await call(handler, { action: 'save', edit: { name: '我的工作室', colors: { accent: '#ff6600' } } });
  assert.equal(status, 200);
  assert.equal(body.brand.name, '我的工作室');
  assert.equal(body.brand.colors.accent, '#ff6600');
  assert.equal(body.overridden, true);
  const written = JSON.parse(readFileSync(process.env.NO996_BRAND_OVERRIDE, 'utf8'));
  assert.equal(written.name, '我的工作室');
  // 包内的来自上游的字段不能被这个入口改掉
  assert.equal(body.brand.upstream.name.length > 0, true);
});

test('an invalid colour is refused and the file keeps the previous value', async () => {
  const handler = mount();
  const { status, body } = await call(handler, { action: 'save', edit: { colors: { accent: 'red' } } });
  assert.equal(status, 400);
  assert.equal(body.code, 'BRAND_INVALID');
  const written = JSON.parse(readFileSync(process.env.NO996_BRAND_OVERRIDE, 'utf8'));
  assert.equal(written.colors.accent, '#ff6600');
});

test('reset drops the override and returns to the packaged brand', async () => {
  const handler = mount();
  const { status, body } = await call(handler, { action: 'reset' });
  assert.equal(status, 200);
  assert.equal(body.overridden, false);
});

test('an unknown action is refused', async () => {
  const { status, body } = await call(mount(), { action: 'delete-everything' });
  assert.equal(status, 400);
  assert.equal(body.code, 'BRAND_ACTION');
});

test('anything but POST is refused, and a foreign peer cannot read or write', async () => {
  const handler = mount();
  const res = fakeRes();
  await handler({ method: 'GET', headers: {} }, res);
  assert.equal(res.status, 405);

  const foreign = await call(mount(makeCtx({ id: 'other' })), { action: 'save', edit: { name: 'x' } });
  assert.equal(foreign.status, 403);
  assert.equal(foreign.body.code, 'DSH_BROWSER_REQUIRED');
});

test.after(() => rmSync(sandbox, { recursive: true, force: true }));

test('the shell settings page reaches the brand endpoint through the studio proxy', async () => {
  // 壳跑在 Studio 代理源下：若 /api/no996-openfilm/brand 被转发到上游 Studio，就只会 404，
  // 设置页于是空白。代理必须在转发前自己应答这三个动作。
  const proxy = readFileSync(new URL('../src/studio/studio-proxy.mjs', import.meta.url), 'utf8');
  assert.match(proxy, /serveBrand\(req, res\)/, 'the proxy answers it');
  assert.match(proxy, /action === 'save'\) saveBrandOverride/, 'save writes the user override');
  assert.match(proxy, /action === 'reset'\) clearBrandOverride/, 'reset clears it');
  assert.match(proxy, /BRAND_TOO_LARGE|BRAND_ACTION/, 'unknown actions and oversized bodies are refused');
});
