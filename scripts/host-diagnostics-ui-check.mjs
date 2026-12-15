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
const path = name => JSON.stringify(req.resolve(name).replaceAll('\\', '/'));
const harness = (await build({ stdin: { contents: `
  import * as React from ${path('react')};
  import {createRoot} from ${path('react-dom/client')};
  window.__ModuleLoader__ = {load({factory}) {
    const roots = Object.fromEntries(['footer','overlay','fixture-settings'].map(id => [id, createRoot(document.getElementById(id))]));
    let config;
    const baseline = () => roots.footer.render(React.createElement('span', {'data-native-account': ''}, 'DSH account'));
    baseline();
    const openSettings = id => { window.lastSettings = id; roots['fixture-settings'].render(React.createElement(config)); };
    factory(() => React).apply({get:()=>undefined,effect:(fn,label)=>{if(label?.endsWith(' styles'))fn();},locale:{bind:()=>x=>x,register:()=>{}},slots:{
      inject(name,fn){ if (['settings.launcher','sidebar.footer.action','shell.overlay','settings.section'].includes(name)) fn(); },
      register(options,Component){
        if (options.name==='sidebar.footer.action' && options.id?.startsWith('no996-')) throw Error('editing action outside account row');
        if (options.name==='settings.section') config=Component;
        if (options.id==='no996-host-diagnostics') roots.overlay.render(React.createElement(Component));
        if (options.name==='settings.launcher') {
          window.resizeFooter=wide=>roots.footer.render(React.createElement(Component,{wide,openSettings}));
          window.resizeFooter(true);
          return baseline;
        }
        return ()=>{};
      }
    }});
  }};`, resolveDir: source }, write: false, bundle: true, format: 'iife' })).outputFiles[0].contents;
const client = (await build({ stdin: { contents: `import './src/studio/studio-entry.js'; import {areaBus} from './src/host/area-bus.mjs'; window.testSidebar=editing=>{areaBus.setSidebarMounted(true);areaBus.setArea(editing?'editing':'workspaces');};`, resolveDir: resolve('.') }, loader:{'.svg':'text'}, write:false,bundle:true,format:'iife' })).outputFiles[0].contents;
const temp = await mkdtemp(join(tmpdir(), 'no996-diagnostics-browser-'));
process.env.OPENFILM_HOME = join(temp, 'openfilm');
process.env.OPENFILM_SHARED_HOME = process.env.OPENFILM_HOME;
process.env.OPENFILM_SAVED = join(temp, 'saved');
process.env.OPENFILM_LIBRARY = join(temp, 'library');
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
  createDiagLogsController({ ctx: { connection: { browserPeer: owner, admit: () => ({ peer: owner }) } }, diagLog: log, pluginVersion: (JSON.parse(fs.readFileSync(resolve('package.json'), 'utf8'))).version, openfilmVersion: '0.5.2', register(route) { if (route.path.endsWith('/logs')) logsRoute = route; return () => {}; }, track: x => x });
  host = await listen((req, res) => {
    if (req.url === '/api/no996-openfilm/logs') return void logsRoute.handler(req, res);
    if (req.url === '/mock.js' || req.url === '/client.js') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(req.url === '/mock.js' ? harness : client);
    if (req.url === '/unavailable') return res.writeHead(503).end('Studio unavailable');
    if (req.url === '/api/no996-openfilm/models') return res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><html lang="zh-CN"><head><style>:root{--dsw-alias-bg-base:Canvas;--dsw-alias-bg-layer-1:Field;--dsw-alias-border-l1:color-mix(in srgb,CanvasText 18%,transparent);--dsw-alias-label-primary:CanvasText;--dsw-alias-label-secondary:GrayText;--dsw-alias-brand-primary:LinkText}body{font-family:system-ui}iframe{width:90vw;height:70vh}</style></head><body><div id="footer"></div><div id="overlay"></div><div id="fixture-settings"></div><iframe id="editor" src="/unavailable"></iframe><script src="/mock.js"></script><script src="/client.js"></script></body></html>');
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
    officialRpc: async name => {
      if (name === 'template:market-refresh') throw Object.assign(new Error('RECIPE_MARKET_UNAVAILABLE'), { code: 'RECIPE_MARKET_UNAVAILABLE', diag: { marketFailure: 'upstream-status', upstreamStatus: 502 } });
      return ({ 'auth:status': { loggedIn: true, guest: true, configured: true }, 'environment:check': { ready: true, ok: true }, 'template:list': { templates: [], prefs: { onboarded: true }, localTemplates: [] }, 'chat:load': { sessions: [], turns: [] }, 'agent:models': [], 'skills:list': { openfilm: [], own: { agent: 'deepseek', filtered: false, skills: [] }, mine: '' } }[name] ?? null);
    },
  });
  const folder = join(temp, 'project');
  await mkdir(folder); await writeFile(join(folder, 'film.html'), filmHtml({ stage: { w: 1080, h: 1920 }, tracks: [] }));
  ({ id } = await proxy.createProject(folder));
  const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const page = await browser.newPage({ viewport: { width: 1024, height: 720 }, locale: 'zh-CN' });
  await page.route('**/*', route => /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(route.request().url()) ? route.continue() : route.abort());
  await page.addInitScript(() => localStorage.setItem('no996.openfilm.presentation','embedded'));
  await page.goto(origin(host));
  assert.equal(await page.locator('[data-no996-footer-button]').count(), 0);
  await page.evaluate(() => window.testSidebar(true));
  const footer = page.locator('[data-no996-account-footer]');
  const controls = footer.locator('[data-no996-footer-button]');
  await controls.last().waitFor();
  assert.deepEqual(await controls.evaluateAll(items => items.map(item => item.dataset.no996FooterButton)), ['account','gear','logs']);
  for (const wide of [false,true]) {
    await page.evaluate(wide => { document.querySelector('#footer').style.width = wide ? '300px' : '48px'; window.resizeFooter(wide); }, wide);
    await footer.and(page.locator(wide ? '[data-no996-account-footer=wide]' : '[data-no996-account-footer=rail]')).waitFor();
    assert.equal(await controls.evaluateAll(items => new Set(items.map(item => item.getBoundingClientRect().y)).size),1);
  }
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
  const triggerMarket = () => frame.locator('body').evaluate(async () => {
    document.documentElement.lang = 'zh-CN';
    const response = await fetch('/__dsh/official-rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel: 'template:market-refresh', payload: {} }) });
    return { status: response.status, traceId: response.headers.get('x-no996-trace-id') };
  });
  const failure = await triggerMarket();
  assert.equal(failure.status, 503);
  const notice = frame.locator('[data-no996-editor-notice]');
  await notice.getByText('暂时无法刷新模板市场，请稍后重试。').waitFor();
  assert.doesNotMatch(await notice.innerText(), /HTTP|RECIPE_MARKET|official-rpc/);
  const top = await notice.evaluate(node => node.getBoundingClientRect().top);
  assert(top >= 0 && top < 65);
  await triggerMarket();
  assert.equal(await notice.count(), 1);
  await notice.waitFor({ state: 'detached', timeout: 7500 });
  await page.waitForTimeout(600);
  await page.evaluate(() => new Promise(resolve => {
    window.addEventListener('message', function receive(event) {
      if (event.source === document.querySelector('#editor').contentWindow && event.data?.type === 'no996-openfilm:open-diagnostics') {
        document.body.setAttribute('data-test-trace', event.data.traceId);
        window.removeEventListener('message', receive);
      }
    });
    resolve();
  }));
  const repeat = await triggerMarket();
  await notice.getByRole('button', { name: '查看详情' }).click();
  await page.waitForFunction(traceId => document.body.getAttribute('data-test-trace') === traceId, repeat.traceId);
  const rows = (await log.list({ traceId: repeat.traceId })).items;
  assert(rows.some(row => row.code === 'RECIPE_MARKET_UNAVAILABLE' && row.detail?.marketFailure === 'upstream-status'));
  await page.locator('[data-no996-host-logs]').click();
  const search = panel.getByRole('searchbox', { name: '搜索诊断日志' });
  await search.fill(repeat.traceId);
  const marketRow = panel.locator('details').filter({ hasText: '模板市场刷新失败' }).filter({ hasText: 'HTTP 502' }).first();
  await marketRow.waitFor();
  await marketRow.locator('summary').click();
  await marketRow.getByText('HTTP 502', { exact: true }).waitFor();
  if (process.env.NO996_LOG_SCREENSHOT) await panel.screenshot({ path: process.env.NO996_LOG_SCREENSHOT });
  await search.fill('no-such-fixture-trace');
  await panel.getByText('没有符合条件的记录。').waitFor();
  await panel.getByRole('button', { name: '关闭', exact: true }).click();
  await panel.waitFor({ state: 'detached' });
  console.log('PASS: failed iframe diagnostics, timeout retry, translated notice, trace filtering and expandable details');
  if (process.env.NO996_CHECK_INTAKE === '1') {
    const intake = await browser.newPage({ viewport: { width: 1180, height: 790 }, locale: 'zh-CN' });
    await intake.route('**/*', route => /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(route.request().url()) ? route.continue() : route.abort());
    await intake.route('**/__dsh/official-rpc', route => route.request().postDataJSON()?.channel === 'template:local-list' ? route.fulfill({ json: { templates: [] } }) : route.continue());
    const intakeErrors = [];
    intake.on('pageerror', error => intakeErrors.push(error.message));
    await intake.goto(`${editor}/`);
    await intake.locator('[data-navigation-page="projects"]').click();
    await intake.locator('[data-projects-new][data-start="new"]').first().click({ timeout: 7000 });
    const d = intake.locator('[data-no996-template-start]');
    await d.getByRole('button', { name: '打开已有项目' }).click({ timeout: 5000 }).catch(async error => { console.error((await intake.locator('body').innerText()).slice(0, 3000)); throw error; });
    const primary = d.getByRole('button', { name: '打开项目', exact: true });
    assert(await primary.isDisabled());
    assert.equal(await d.locator('[data-no996-runtime-create]').count(), 0);
    assert.equal(await d.getByText('字符剧场 · 本机验证').count(), 0);
    await d.getByRole('button', { name: '选择项目…' }).click();
    await d.getByRole('textbox', { name: '搜索项目' }).fill('project');
    await d.getByRole('button', { name: 'project', exact: true }).click();
    assert(await primary.isEnabled());
    const mutations = [];
    intake.on('request', req => { if (req.method() === 'POST' && /\/duplicate(?:\?|$)/.test(req.url())) mutations.push(req.url()); });
    await d.getByRole('button', { name: '创建副本', exact: true }).click();
    await d.getByRole('button', { name: '确认创建副本' }).waitFor();
    assert.equal(mutations.length, 0);
    await d.getByRole('button', { name: '取消', exact: true }).click();
    const rails = await d.locator('[data-tour-project-choices]').boundingBox();
    const pane = await d.locator('[data-project-template-content]').boundingBox();
    assert(rails.x < pane.x && Math.abs(rails.y - pane.y) < 5);
    assert((await d.boundingBox()).height <= 425);
    if (process.env.NO996_INTAKE_SCREENSHOT) await intake.screenshot({ path: process.env.NO996_INTAKE_SCREENSHOT });
    await d.locator('[data-no996-project-source="folder"]').click();
    const openFolder = d.getByRole('button', { name: '打开文件夹', exact: true });
    assert(await openFolder.isDisabled());
    await d.getByRole('textbox', { name: '本地项目文件夹路径' }).fill(folder);
    assert(await openFolder.isEnabled());
    await d.locator('[data-no996-project-source="github"]').click();
    await d.getByRole('textbox').last().fill('https://github.com/example/project');
    assert(await d.locator('form button[type="submit"]').isEnabled());
    assert.equal(await intake.getByRole('dialog').count(), 1);
    await d.getByRole('button', { name: '我的模板' }).click();
    await d.locator('input[type="file"][accept^=".zip"]').setInputFiles({ name: 'local-template.zip', mimeType: 'application/zip', buffer: Buffer.from('mock') });
    const zip = d.getByRole('region', { name: '确认导入配方 ZIP' });
    await zip.getByText('local-template.zip').waitFor();
    await zip.getByRole('button', { name: '取消' }).click();
    await zip.waitFor({ state: 'detached' });
    await intake.setViewportSize({ width: 410, height: 680 });
    const narrow = await d.boundingBox();
    assert(narrow.width <= 410 && narrow.height <= 680);
    const nav = await d.locator('[data-tour-project-choices]').boundingBox();
    const content = await d.locator('[data-project-template-content]').boundingBox();
    assert(nav.y < content.y && Math.abs(nav.x - content.x) < 5);
    await d.getByRole('button', { name: '打开已有项目' }).click();
    await d.getByRole('button', { name: '选择项目…' }).click();
    await d.getByRole('button', { name: 'project', exact: true }).click();
    await d.getByRole('button', { name: '打开项目', exact: true }).click();
    await intake.waitForURL(url => url.pathname === `/projects/${id}`);
    await intake.setViewportSize({ width: 1180, height: 790 });
    await intake.goto(`${editor}/`);
    await intake.locator('[data-navigation-page="projects"]').click();
    await intake.locator('[data-projects-new][data-start="new"]').first().click();
    await d.getByRole('button', { name: '打开已有项目' }).click();
    await d.getByRole('button', { name: '选择项目…' }).click();
    await d.getByRole('button', { name: 'project', exact: true }).click();
    await d.getByRole('button', { name: '创建副本', exact: true }).click();
    const duplicated = intake.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith(`/api/projects/${id}/duplicate`));
    await d.getByRole('button', { name: '确认创建副本' }).click();
    const result = await duplicated;
    assert.equal(result.status(), 200);
    const newId = (await result.json()).project.id;
    assert.notEqual(newId, id);
    await intake.waitForURL(url => url.pathname === `/projects/${newId}`);
    await intake.locator('body').waitFor();
    assert.deepEqual(intakeErrors, []);
    console.log('PASS: compact and narrow intake, original open, confirmed independent copy, folder/GitHub controls and ZIP cancellation');
    await intake.close();
    let auth = { loggedIn: true, guest: true };
    await page.route('**/api/no996-openfilm/environment', route => route.fulfill({ json: { workbenchAuth: auth } }));
    await page.locator('#editor').evaluate(node => node.remove());
    const gear = page.locator('[data-no996-footer-button="gear"]');
    await gear.click();
    await page.locator('#no996-settings-menu').getByRole('button', { name: '视频创作台设置' }).click();
    const settings = page.locator('#fixture-settings');
    assert.equal(await page.evaluate(() => window.lastSettings), 'no996-openfilm');
    await settings.waitFor();
    const gray = page.locator('[data-no996-account-logo="signed-out"] svg');
    await gray.waitFor();
    assert.equal(await gray.evaluate(el => getComputedStyle(el).filter), 'grayscale(1)');
    const paths = await gray.locator('path').count();
    assert(paths > 0);
    auth = { loggedIn: true, displayName: 'Fixture account' };
    await settings.getByRole('button', { name: '刷新' }).first().click();
    const orange = page.locator('[data-no996-account-logo="signed-in"] svg');
    await orange.waitFor();
    assert.equal(await orange.evaluate(el => getComputedStyle(el).filter), 'none');
    assert.equal(await orange.locator('path').count(), paths);
    await settings.getByRole('tab', { name: '外观', exact: true }).click();
    const keep = settings.getByRole('switch', { name: '切出剪辑台后保留页面' });
    assert.equal(await keep.getAttribute('aria-checked'), 'true');
    await keep.click();
    assert.equal(await keep.getAttribute('aria-checked'), 'true');
    await settings.getByRole('button', { name: '确认关闭' }).click();
    assert.equal(await keep.getAttribute('aria-checked'), 'false');
    await keep.click();
    assert.equal(await keep.getAttribute('aria-checked'), 'true');
    await page.evaluate(() => window.testSidebar(false));
    await page.locator('[data-native-account]').waitFor();
    assert.equal(await page.locator('[data-no996-footer-button]').count(),0);
    console.log('PASS: settings gear works without a frame, guest and signed-in SVG, opt-in release confirmation');
  }
} finally {
  await browser?.close();
  await proxy?.close();
  if (typeof studio?.close === 'function') await studio.close();
  await Promise.all([shutdown(front), shutdown(host)]);
  log.close(); await log.flush();
  fs.watch = originalWatch; syncBuiltinESMExports();
}
