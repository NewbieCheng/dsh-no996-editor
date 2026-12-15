import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { CANVAS_PAUSED, CANVAS_PAUSE_COPY, canvasPausedPayload, isCanvasWriteRequest } from '../src/project/canvas-policy.mjs';
import { startStudioProxy } from '../src/studio/studio-proxy.mjs';

test('C01/C03: canvas pause policy blocks all write endpoints while keeping GET/HEAD read-only and preserving copy', () => {
  assert.equal(CANVAS_PAUSED, true);
  assert.equal(CANVAS_PAUSE_COPY.badge, '实验功能 · 暂不可用');
  assert.equal(CANVAS_PAUSE_COPY.title, '画布暂不可用');
  assert.equal(CANVAS_PAUSE_COPY.body, '画布是实验功能，目前暂停开放。已有画布内容会保留。');

  assert.equal(isCanvasWriteRequest('POST', '/api/plugins/canvas/projects/proj_1/boards'), true);
  assert.equal(isCanvasWriteRequest('PUT', '/api/projects/proj_1/canvas'), true);
  assert.equal(isCanvasWriteRequest('PATCH', '/api/projects/proj_1/files/.openfilm/canvas.json'), true);
  assert.equal(isCanvasWriteRequest('DELETE', '/api/projects/proj_1/files/.openfilm/canvases/board-2.json'), true);
  assert.equal(isCanvasWriteRequest('GET', '/api/plugins/canvas/projects/proj_1/boards'), false);
  assert.equal(isCanvasWriteRequest('HEAD', '/api/projects/proj_1/files/.openfilm/canvas.json'), false);

  const payload = canvasPausedPayload();
  assert.equal(payload.ok, false);
  assert.equal(payload.code, 'CANVAS_PAUSED');
  assert.equal(payload.paused, true);
});

test('C01/C02/C03: canvas plugin renders pause notice without CanvasView, tabs/switcher/new-tab carry experimental badge, and proxy enforces 403', () => {
  const canvasIndex = readFileSync(resolve('.dev/native-v30/plugins/canvas/src/index.tsx'), 'utf8');
  assert.ok(canvasIndex.includes('export const NO996_CANVAS_PAUSED = true'), 'canvas index must export NO996_CANVAS_PAUSED = true');
  assert.ok(canvasIndex.includes('if (NO996_CANVAS_PAUSED)'), 'Canvas component must short-circuit before CanvasView');
  assert.ok(canvasIndex.includes('实验功能 · 暂不可用'));
  assert.ok(canvasIndex.includes('画布暂不可用'));
  assert.ok(canvasIndex.includes('画布是实验功能，目前暂停开放。已有画布内容会保留。'));
  assert.ok(canvasIndex.includes('返回剪辑'));
  assert.ok(canvasIndex.includes('no996-openfilm:open-cut'));

  const tabs = readFileSync(resolve('.dev/native-v30/packages/openfilm/studio/ui/src/components/DesktopWorkbenchTabs.tsx'), 'utf8');
  const switcher = readFileSync(resolve('.dev/native-v30/packages/openfilm/studio/ui/src/components/ModeSwitcher.tsx'), 'utf8');
  const newTab = readFileSync(resolve('.dev/native-v30/packages/openfilm/studio/ui/src/components/NewWorkbenchPage.tsx'), 'utf8');
  assert.ok(tabs.includes("name === 'canvas'"), 'tabs must preserve and badge canvas entry');
  assert.ok(switcher.includes("p.workbench === 'canvas'"), 'ModeSwitcher must badge canvas option');
  assert.ok(newTab.includes("plugin.workbench === 'canvas'"), 'NewWorkbenchPage must badge canvas option');

  const proxy = readFileSync(resolve('src/studio/studio-proxy.mjs'), 'utf8');
  assert.ok(proxy.includes('isCanvasWriteRequest(req.method, path)'), 'studio-proxy must enforce canvas write pause');
  assert.ok(proxy.includes('canvasPausedPayload()'));
});

test('M2-10 / C03: real studio-proxy rejects all canvas write HTTP requests with 403 and keeps .openfilm/canvas.json SHA-256 unchanged', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'no996-canvas-keep-'));
  const openfilmDir = join(dir, '.openfilm');
  mkdirSync(openfilmDir, { recursive: true });
  const canvasFile = join(openfilmDir, 'canvas.json');
  const content = JSON.stringify({ version: 1, nodes: [{ id: 'n1', label: 'old node' }] });
  writeFileSync(canvasFile, content, 'utf8');
  const hashBefore = createHash('sha256').update(readFileSync(canvasFile)).digest('hex');

  let upstreamWrites = 0;
  const editorUp = createServer((req, res) => {
    if (!['GET', 'HEAD'].includes(req.method || 'GET')) upstreamWrites += 1;
    res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
  });
  const filmUp = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(''));
  await new Promise(r => editorUp.listen(0, '127.0.0.1', r));
  await new Promise(r => filmUp.listen(0, '127.0.0.1', r));

  const prevPort = process.env.NO996_OPENFILM_EDITOR_PORT;
  process.env.NO996_OPENFILM_EDITOR_PORT = '0';
  const proxy = await startStudioProxy({
    upstream: { origin: `http://127.0.0.1:${editorUp.address().port}`, filmOrigin: `http://localhost:${filmUp.address().port}`, key: 'a'.repeat(48) },
    authenticateBrowser: () => true,
    webOrigin: 'http://127.0.0.1:5999',
    officialShell: true,
    officialRpc: async () => ({}),
    authorizeOfficialProject: async () => true,
    attachOfficialEvents: async () => {},
  });
  if (prevPort === undefined) delete process.env.NO996_OPENFILM_EDITOR_PORT;
  else process.env.NO996_OPENFILM_EDITOR_PORT = prevPort;

  t.after(async () => {
    await proxy.close();
    await new Promise(r => editorUp.close(r));
    await new Promise(r => filmUp.close(r));
    rmSync(dir, { recursive: true, force: true });
  });

  const origin = proxy.bootstrapData().editorOrigin;
  for (const [method, path] of [
    ['POST', '/api/plugins/canvas/projects/proj_tmp1/boards'],
    ['PUT', '/api/projects/proj_tmp1/canvas'],
    ['PATCH', '/api/projects/proj_tmp1/files/.openfilm/canvas.json'],
    ['DELETE', '/api/projects/proj_tmp1/files/.openfilm/canvases/b2.json'],
  ]) {
    const res = await fetch(`${origin}${path}`, {
      method,
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ test: true }),
    });
    assert.equal(res.status, 403, `${method} ${path} must be blocked with 403`);
    const body = await res.json();
    assert.equal(body.code, 'CANVAS_PAUSED');
  }
  assert.equal(upstreamWrites, 0, 'no canvas write may reach upstream Studio');
  assert.equal(createHash('sha256').update(readFileSync(canvasFile)).digest('hex'), hashBefore);
});
