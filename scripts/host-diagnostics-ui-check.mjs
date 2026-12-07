// Isolated browser check: DSH slot harness, real candidate shell and proxy,
// temporary film, mocked agent RPC. Never connects to the user's DSH/profile.
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { once, EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import fs from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { mkdtemp, readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { createDiagnosticLog } from '../src/host/diagnostic-log.mjs';
import { createDiagLogsController } from '../src/studio/studio-controller/routes/diag-logs.mjs';
import { startStudioProxy } from '../src/studio/studio-proxy.mjs';
import { filmHtml } from '../vendor/film-doc.mjs';

const source = resolve(process.argv[2] || '.dev/diagnostics-0261-src');
const candidate = resolve(process.argv[3] || '.dev/diagnostics-0261-shell/ui');
const req = createRequire(join(source, 'apps/desktop/package.json'));
const harness = (await build({ stdin: { contents: `import * as React from ${JSON.stringify(req.resolve('react').replaceAll('\\','/'))};import {createRoot} from ${JSON.stringify(req.resolve('react-dom/client').replaceAll('\\','/'))};window.React=React;window.render=window.render??(window.mounts={});window.__ModuleLoader__={load({factory}){const plugin=factory(()=>React);plugin.apply({get:()=>undefined,effect:()=>{},locale:{bind:()=>x=>x,register:()=>{}},slots:{inject(_name,fn){if(_name==='sidebar.footer.action'||_name==='shell.overlay')fn();},register(options,Component){if(options.id==='no996-host-diagnostics'){const slot=document.getElementById(options.name==='sidebar.footer.action'?'footer':'overlay');createRoot(slot).render(React.createElement(Component));}return ()=>{};}}});}};`, resolveDir: source }, write: false, bundle: true, format: 'iife' })).outputFiles[0].contents;
const client = await readFile(resolve('client.js'));
const temp = await mkdtemp(join(tmpdir(), 'no996-diagnostics-browser-'));
process.env.OPENFILM_HOME = join(temp, 'openfilm');
process.env.OPENFILM_SHARED_HOME = process.env.OPENFILM_HOME;
process.env.OPENFILM_NO_STATS = '1';
process.env.OPENFILM_NO_UPDATE_CHECK = '1';
const originalWatch = fs.watch;
if (process.platform === 'win32') {
  fs.watch = () => Object.assign(new EventEmitter(), { close() {}, ref() { return this; }, unref() { return this; } });
  syncBuiltinESMExports();
}
const log = createDiagnosticLog({ dir: join(temp, 'logs') });
const owner = { id: 'test-browser' };
let browser, studio, proxy, front, host, id, reads = 0, opened = 0;
let logsRoute;
const origin = server => `http://127.0.0.1:${server.address().port}`;
async function listen(handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}
const shutdown = server => new Promise(resolve => { if (!server) return resolve(); server.closeAllConnections(); server.close(resolve); });
try {
  createDiagLogsController({ ctx: { connection: { browserPeer: owner, admit: () => ({ peer: owner }) } }, diagLog: log, pluginVersion: '0.26.1', openfilmVersion: '0.5.2', register(route) { if (route.path.endsWith('/logs')) logsRoute = route; return () => {}; }, track: x => x });
  host = await listen((req, res) => {
    if (req.url === '/api/no996-openfilm/logs') return void logsRoute.handler(req, res);
    if (req.url === '/mock.js' || req.url === '/client.js') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(req.url === '/mock.js' ? harness : client);
    if (req.url === '/unavailable') return res.writeHead(503).end('Studio unavailable');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><html lang="zh-CN"><head><style>dialog{background:white!important;color:black!important}iframe{width:90vw;height:70vh}</style></head><body><div id="footer"></div><div id="overlay"></div><iframe id="editor" src="/unavailable"></iframe><script src="/mock.js"></script><script src="/client.js"></script></body></html>');
  });
  const { startStudio } = await import('openfilm/server');
  studio = await startStudio({ port: 0, advertise: false, stays: true, openBrowser: () => {}, editorDir: candidate });
  front = await listen((req, res) => {
    if (id && req.method === 'GET' && req.url === `/api/projects/${id}` && ++reads === 1) return; // browser must time out
    if (id && req.method === 'POST' && req.url === `/api/projects/${id}/opened`) opened++;
    const headers = { ...req.headers, host: `127.0.0.1:${studio.port}` };
    if (headers.origin === origin(front)) headers.origin = `http://127.0.0.1:${studio.port}`;
    const remote = request({ hostname: '127.0.0.1', port: studio.port, path: req.url, method: req.method, headers }, upstream => {
      res.writeHead(upstream.statusCode, upstream.headers); upstream.pipe(res);
    });
    remote.on('error', () => { if (!res.headersSent && !res.destroyed) res.writeHead(502).end(); });
    res.on('close', () => { if (!res.writableEnded) remote.destroy(); });
    req.pipe(remote);
  });
  proxy = await startStudioProxy({ upstream: { origin: origin(front), filmOrigin: studio.pagesOrigin, pluginOrigin: studio.pluginOrigin, key: studio.key }, webOrigin: origin(host), listenPort: 0, authenticateBrowser: () => true,
    officialShell: true, authorizeOfficialProject: async (_, pid) => pid === id, attachOfficialEvents: async ({ res }) => res.end(), diagLog: log,
    officialRpc: async name => ({ 'auth:status': { loggedIn: true, guest: true, configured: true }, 'environment:check': { ready: true, ok: true }, 'template:list': { templates: [], prefs: { onboarded: true }, localTemplates: [] }, 'chat:load': { sessions: [], turns: [] }, 'agent:models': [], 'skills:list': { openfilm: [], own: { agent: 'deepseek', filtered: false, skills: [] }, mine: '' } }[name] ?? null),
  });
  const folder = join(temp, 'project');
  await mkdir(folder); await writeFile(join(folder, 'film.html'), filmHtml({ stage: { w: 1080, h: 1920 }, tracks: [] }));
  ({ id } = await proxy.createProject(folder));
  const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const page = await browser.newPage({ viewport: { width: 1024, height: 720 }, locale: 'zh-CN' });
  await page.route('**/*', route => /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(route.request().url()) ? route.continue() : route.abort());
  await page.goto(origin(host));
  await page.locator('[data-no996-host-logs]').click();
  const panel = page.locator('dialog[data-no996-host-diagnostics][open]');
  await panel.getByText('没有近期诊断记录。').waitFor();
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'detached' });
  const editor = proxy.bootstrapData().editorOrigin;
  await page.locator('#editor').evaluate((iframe, url) => { iframe.src = url; }, `${editor}/projects/${id}`);
  const frame = page.frameLocator('#editor');
  await frame.locator('[data-no996-project-retry]').waitFor({ timeout: 22000 });
  await page.locator('[data-no996-host-logs]').click();
  await panel.getByText('项目读取超时', { exact: true }).waitFor({ timeout: 3000 });
  await page.keyboard.press('Escape');
  const retryResponse = page.waitForResponse(res => res.url() === `${editor}/api/projects/${id}` && res.request().method() === 'GET' && res.ok());
  await frame.locator('[data-no996-project-retry]').click();
  assert.equal((await (await retryResponse).json()).project.id, id);
  await frame.locator('[data-no996-project-retry]').waitFor({ state: 'detached' });
  await frame.getByRole('alert').filter({ hasText: /打开项目超时|暂时无法读取项目/ }).waitFor({ state: 'detached' });
  const check = async () => {
    const rows = (await log.list({ limit: 80 })).items;
    const ui = rows.find(row => row.code === 'PROJECT_READ_TIMEOUT');
    const server = rows.find(row => row.code === 'PROJECT_READ_CANCELLED');
    assert(ui && server);
    assert.equal(ui.traceId, server.traceId);
    assert.equal(server.detail.phase, 'before-headers');
    assert.equal(opened, 1);
    assert(reads >= 2);
  };
  await check();
  console.log('PASS: host footer with failed iframe, real candidate shell timeout + retry, same trace on browser/proxy, one opened notification');
} finally {
  await browser?.close();
  await proxy?.close();
  if (typeof studio?.close === 'function') await studio.close();
  await Promise.all([shutdown(front), shutdown(host)]);
  log.close(); await log.flush();
  fs.watch = originalWatch; syncBuiltinESMExports();
}
