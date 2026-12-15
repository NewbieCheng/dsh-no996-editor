import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

// Run only after installing openfilm@0.5.2 under .dev/probe-052 with --ignore-scripts.
// All Studio data and blank projects are isolated; external browser/fetch requests are refused.

const browserEnv = { ...process.env };
const root = resolve('.dev/probe-052/isolation');
for (const name of ['OPENFILM_HOME', 'OPENFILM_SHARED_HOME']) process.env[name] = join(root, 'home');
process.env.OPENFILM_LIBRARY = join(root, 'projects');
process.env.OPENFILM_LIBRARY_CACHE = join(root, 'library-cache');
process.env.HOME = root;
process.env.USERPROFILE = root;
process.env.APPDATA = join(root, 'appdata');
process.env.LOCALAPPDATA = join(root, 'localappdata');
process.env.NODE_TEST_CONTEXT = 'child-v8';
process.env.OPENFILM_NO_BROWSER = '1';
process.env.OPENFILM_NO_UPDATE_CHECK = '1';
process.env.OPENFILM_NO_STATS = '1';
delete process.env.OPENFILM_COMMUNITY_LIBRARY_URL;
delete process.env.OPENFILM_COMMUNITY_LIBRARY_V2_URL;
const originalFetch = globalThis.fetch;
const refusedHosts = [];
globalThis.fetch = (value, options) => {
  const url = new URL(typeof value === 'string' ? value : value.url);
  if (!['127.0.0.1', 'localhost', '::1'].includes(url.hostname)) { refusedHosts.push({ host: url.hostname, path: url.pathname, frames: new Error().stack.split('\n').slice(1, 5).map(x => x.replace(root, '[isolated]')) }); return Promise.reject(new Error('External fetch blocked by probe')); }
  return originalFetch(value, options);
};
const require = createRequire(pathToFileURL(resolve('.dev/probe-052/package.json')));
const version = require('openfilm/package.json').version;
if (version !== '0.5.2') throw new Error('Unexpected upstream version');
const sourceServer = process.env.NO996_PROBE_LEGACY_LIBRARY === '1';
if (sourceServer) {
  const pinned = createRequire(import.meta.url);
  process.env.NO996_LEGACY_LIBRARY_MODE = '1';
  process.env.NO996_LEGACY_LIBRARY_DIR = resolve(pinned.resolve('openfilm/package.json'), '..', 'library');
} else {
  delete process.env.NO996_LEGACY_LIBRARY_MODE;
  delete process.env.NO996_LEGACY_LIBRARY_DIR;
}
const serverModule = sourceServer ? resolve('.dev/upgrade-052/packages/openfilm/studio/server/server.mjs') : require.resolve('openfilm/server');
const { startStudio } = await import(pathToFileURL(serverModule).href);
const { adaptStudioInstance, matchesStudioHealth } = await import('../src/studio/studio-upstream-contract.mjs');
const { startStudioProxy } = await import('../src/studio/studio-proxy.mjs');
const { createBlankOfficialProject, installTemplate } = await import('../src/official/official-templates.mjs');
const { createTemplateRecipeRpc, RECIPE_RPC_CHANNELS } = await import('../src/studio/template-recipe-rpc.mjs');
const { createLocalTemplateStore } = await import('../src/official/local-template-store.mjs');
const { createOfficialChatRpc } = await import('../src/official/official-chat-rpc.mjs');
const { createDshSessionStore } = await import('../src/native/dsh-session-store.mjs');
const { chromium } = await import('playwright-core');
let studio, proxy, browser;
try {
  studio = await startStudio({ port: 0, advertise: false, stays: true, indexMedia: false, openBrowser: () => {}, editorDir: resolve(process.env.NO996_CHECK_SHELL_DIR || 'vendor/official-shell/ui') });
  const response = await fetch('http://127.0.0.1:' + studio.port + '/api/health', { signal: AbortSignal.timeout(5000) });
  const health = await response.json();
  const adapted = adaptStudioInstance(studio, version);
  if (!matchesStudioHealth(adapted, health, version)) throw new Error('Adapted health contract failed');
  const rpcCalls = [];
  let coverDenied = process.env.NO996_PROBE_COVER_UI === '1';
  const realRecipe = process.env.NO996_PROBE_REAL_RECIPE === '1';
  const realCover = process.env.NO996_PROBE_REAL_COVER === '1';
  let coverRpc, coverChat, authorizedProject = '';
  let recipeRpc, recipeStore;
  proxy = await startStudioProxy({ upstream: adapted, webOrigin: 'http://127.0.0.1:49111', listenPort: 0, authenticateBrowser: () => true, officialShell: true, authorizeOfficialProject: (_req, id) => !realCover || id === authorizedProject, officialRpc: async (channel, payload) => { rpcCalls.push({ channel, payload }); if (realRecipe && RECIPE_RPC_CHANNELS.includes(channel)) { if (!recipeRpc) throw new Error('Recipe fixture not ready'); return recipeRpc(channel, payload); } if (channel === 'template:recipe-preview') return { projectId: payload.projectId, previewToken: 'mock-preview', canvas: { w: 1920, h: 1080 }, clips: [{ id: 'mock-clip', title: 'Mock clip', kind: 'page', duration: 1 }], brand: null }; if (channel === 'template:recipe-save') return { id: 'local-mock' }; if (channel === 'system:check') return { tools: { ffmpeg: { status: 'ok' }, ffprobe: { status: 'ok' } }, chromium: { phase: 'missing' } }; if (channel === 'template:assets-list') return { installed: true, templates: [{ id: 'templates/beat-cut', title: 'Beat Cut', titleZh: '节奏剪辑', description: 'Fixture asset template' }] }; if (channel.startsWith('components:')) { const started = rpcCalls.some(call => call.channel === 'components:assets-install'); return { checkedAt: 1, checkFailed: false, source: 'npmmirror', rows: { editor: { current: '0.24.0', latest: '0.25.0', available: true }, assets: { current: started ? '0.1.0' : null, latest: '0.1.0', available: !started }, vision: { supported: '0.2.0', latest: '0.2.0' } }, assets: { phase: started ? 'restart-required' : 'idle', received: 0, source: '' } }; } if (channel === 'auth:status') return { loggedIn: true }; if (channel === 'prefs:get') return { prefs: { no996UpdateVersion: '0.22.0' } }; if (channel === 'template:list' || channel === 'template:local-list') return { templates: [] }; if (channel === 'template:market-get') return { market: { url: '', refreshedAt: '', items: [] } }; if (channel === 'chat:load') return realCover ? coverChat : { sessions: [], turns: [], last: null, revision: 0 }; if (realCover && channel === 'chat:save-sessions') { coverChat = { ...coverChat, sessions: payload.sessions, last: payload.last, revision: payload.expectedRevision + 1 }; return { ok: true, revision: coverChat.revision }; } if (channel === 'agent:running') return { turns: [] }; if (channel === 'cover:authorize-draft') { if (realCover) return coverRpc(channel, payload); if (coverDenied) throw Object.assign(new Error('mock unavailable'), { code: 'OFFICIAL_CHAT_COVER_SESSION_UNAVAILABLE' }); return { ok: true, requestId: payload.requestId }; } if (channel === 'skills:list') return { openfilm: [], own: { agent: 'deepseek', filtered: false, skills: [] }, mine: '' }; return { ok: true }; } });
  const created = realRecipe
    ? await installTemplate({ root: resolve('vendor/templates'), id: 'sketchnote', ratio: '16:9', parentDir: join(root, 'projects'), titleFor: () => 'isolated-template', createProject: path => proxy.createProject(path) })
    : await createBlankOfficialProject({ ratio: '16:9', parentDir: join(root, 'projects'), createProject: path => proxy.createProject(path) });
  const project = { id: created.projectId, path: created.path };
  authorizedProject = project.id;
  if (realCover) {
    const now = new Date().toISOString();
    coverChat = { sessions: [{ id: 'fixture-chat', title: 'Fixture conversation', createdAt: now, updatedAt: now, turns: 0 }, { id: 'fixture-other', title: 'Other conversation', createdAt: now, updatedAt: now, turns: 0 }], last: 'fixture-chat', turns: [], revision: 0 };
    const bindings = createDshSessionStore();
    bindings.setSession(project.id, 'fixture-chat', { sessionId: 'isolated-native-session' });
    bindings.setSession(project.id, 'fixture-other', { sessionId: 'isolated-other-session' });
    const chatStore = { load: async id => { if (id !== project.id) throw new Error('Wrong project'); return coverChat; }, saveSessions: async () => { throw new Error('Unexpected write'); }, saveTurn: async () => { throw new Error('Unexpected write'); } };
    coverRpc = createOfficialChatRpc(chatStore, null, { state: async () => ({ archived: coverDenied, available: true }), hasExactSession: (id, conversation) => bindings.hasExactSession(id, conversation) });
  }
  if (realRecipe) {
    recipeStore = createLocalTemplateStore({ root: join(root, 'recipe-libraries', project.id) });
    let prefs = { templateMarket: { url: '', refreshedAt: '', items: [] } };
    recipeRpc = createTemplateRecipeRpc({ store: recipeStore, verifyProject: async id => { if (id !== project.id) throw new Error('Wrong project'); return { projectId: id, path: project.path }; }, preferences: { get: async () => prefs, set: async patch => (prefs = { ...prefs, ...patch }) }, projectParent: () => join(root, 'projects'), createProject: path => proxy.createProject(path) });
  }
  const projects = await proxy.listProjects();
  const found = projects.some(item => item.id === project.id);
  const shell = await fetch(proxy.editorOrigin + '/', { headers: { 'sec-fetch-site': 'same-origin' }, signal: AbortSignal.timeout(5000) });
  const shellText = await shell.text();
  const guarded = { headers: { 'sec-fetch-site': 'same-origin' }, signal: AbortSignal.timeout(5000) };
  const proxyHealthResponse = await fetch(proxy.editorOrigin + '/api/health', guarded);
  const proxyHealthText = await proxyHealthResponse.text();
  const proxyHealth = JSON.parse(proxyHealthText);
  const proxyProjectsResponse = await fetch(proxy.editorOrigin + '/api/projects', guarded);
  const proxyProjectsText = await proxyProjectsResponse.text();
  const proxyProjects = JSON.parse(proxyProjectsText);
  const leaks = [studio.key, studio.origin, studio.pagesOrigin, studio.pluginOrigin].some(secret => secret && (proxyHealthText.includes(secret) || proxyProjectsText.includes(secret)));
  if (!proxyHealthResponse.ok || !proxyProjectsResponse.ok || leaks || proxyHealth.pagesOrigin !== proxy.filmOrigin || !proxyProjects.projects?.some(item => item.id === project.id)) throw new Error('Proxy health or project redaction failed');
  console.log(JSON.stringify({ phase: 'proxy', healthStatus: response.status, projectFound: found, proxyShellStatus: shell.status, proxyHealthStatus: proxyHealthResponse.status, proxyProjectsStatus: proxyProjectsResponse.status, pagesOriginRewritten: proxyHealth.pagesOrigin === proxy.filmOrigin, secretOriginLeak: leaks }));
  browser = await chromium.launch({ headless: true, env: browserEnv, executablePath: process.env.NO996_CHECK_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const browserErrors = [];
  const experimentalShim = process.env.NO996_PROBE_CONVERSATIONS_SHIM === '1';
  if (experimentalShim) await page.addInitScript(() => {
    let value;
    Object.defineProperty(globalThis, 'openfilmNative', { configurable: true, get: () => value, set: native => {
      value = native;
      const noEvents = () => () => {};
      native.conversations = { list: async () => ({ current: null, sessions: [] }), listMany: async () => ({}), open: async () => false, edit: async () => false, onEdit: noEvents, onSelect: noEvents, onChanged: noEvents, publish: () => {} };
    } });
  });
  page.on('pageerror', error => browserErrors.push(error.message.slice(0, 200)));
  await page.route('**/*', route => ['127.0.0.1', '127.0.0.2', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
  const historyProbe = process.env.NO996_PROBE_HISTORY_UI === '1';
  if (historyProbe) await page.route('**/__dsh/official-rpc', async route => {
    const { channel } = route.request().postDataJSON();
    if (channel !== 'chat:load') return route.fallback();
    const now = new Date().toISOString();
    const sessionId = 'fixture-history';
    const turn = { id: 'fixture-turn', projectId: project.id, ownerId: 'fixture', sessionId, sessionTitle: 'Fixture history',
      modality: 'video', title: '', prompt: 'Fixture saved question', status: 'ready', result: null,
      localAgent: { id: 'deepseek' }, createdAt: now, updatedAt: now };
    return route.fulfill({ json: { revision: 1, last: sessionId, sessions: [{ id: sessionId, title: turn.sessionTitle, createdAt: now, updatedAt: now, turns: 2 }], turns: [
      { turn, items: [
        { id: 'fixture-thought', kind: 'thought', text: 'Fixture visible thought', turnNo: 0, pending: false },
        { id: 'fixture-answer', kind: 'text', text: 'Fixture saved answer', turnNo: 0, pending: false },
      ] },
      { turn: { ...turn, id: 'fixture-empty-turn', prompt: 'Fixture turn without transcript', status: 'cancelled' }, items: [] },
    ] } });
  });
  const templateCalls = [];
  if (process.env.NO996_PROBE_TEMPLATE_UI === '1') await page.route('**/__dsh/official-rpc', async route => {
    const body = route.request().postDataJSON();
    if (body.channel === 'template:list') return route.fulfill({ json: { templates: [
      { id: 'vibe-explainer', title: 'Fixture Vibe', ratios: ['9:16', '16:9'] },
      { id: 'portrait-only', title: 'Fixture Portrait', ratios: ['9:16'] },
    ] } });
    if (body.channel === 'template:create') {
      templateCalls.push(body.payload);
      return route.fulfill({ json: { projectId: project.id } });
    }
    return route.fallback();
  });
  const navigation = await page.goto(proxy.editorOrigin + '/projects/' + project.id, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const titlebar = await page.locator('[data-titlebar]').waitFor({ timeout: 15000 }).then(() => true, () => false);
  const timeline = await page.locator('[data-timeline]').first().waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
  if (historyProbe) {
    await page.getByText('Fixture turn without transcript', { exact: true }).waitFor({ timeout: 10000 });
    await page.getByText('Fixture saved answer', { exact: true }).waitFor({ timeout: 10000 });
    const thoughtGroup = page.getByRole('button', { name: /^(已思考|思考|Thought)$/i, expanded: false }).first();
    await thoughtGroup.click({ timeout: 5000 });
    if (await page.getByText('Fixture visible thought', { exact: true }).isVisible()) throw new Error('Thought must stay folded within the activity group until individually expanded');
    await page.locator('[data-thought="fixture-thought"] button').click();
    await page.getByText('Fixture visible thought', { exact: true }).waitFor({ timeout: 5000 });
    console.log(JSON.stringify({ phase: 'history-ui', emptyTranscriptTurnRendered: true, savedAnswerVisible: true, thoughtCollapsedThenExpanded: true }));
  }
  if (process.env.NO996_PROBE_TEMPLATE_UI === '1') {
    const picker = page.getByRole('button', { name: /^(Choose a template|选择模板)$/ }).first();
    await picker.click({ timeout: 10000 });
    const dialog = page.locator('dialog[data-no996-template-start][open]');
    const vibe = dialog.locator('article').filter({ hasText: 'Fixture Vibe' });
    const portrait = dialog.locator('article').filter({ hasText: 'Fixture Portrait' });
    await vibe.waitFor();
    if (await portrait.locator('[data-no996-create-ratio]').count() !== 1 || await vibe.locator('[data-no996-create-ratio]').count() !== 2) throw new Error('Template canvas choices differ from the catalog');
    await vibe.getByRole('button', { name: /用口播文案创建|Create from a script/ }).click();
    await dialog.getByRole('textbox', { name: /口播文案|Spoken script/ }).waitFor();
    await dialog.getByRole('button', { name: /离线示例|Offline examples/ }).click();
    await dialog.getByText(/Beat Cut|节奏剪辑/).waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    if (templateCalls.length !== 0) throw new Error('Opening and dismissing templates created a project');
    await picker.click();
    await vibe.locator('[data-no996-create-ratio="16:9"]').click();
    await dialog.waitFor({ state: 'hidden' });
    if (templateCalls.length !== 1 || templateCalls[0].templateId !== 'vibe-explainer' || templateCalls[0].ratio !== '16:9') throw new Error('Template creation did not preserve the exact selection');
    console.log(JSON.stringify({ phase: 'template-ui', catalogRatios: true, spokenForm: true, offlineExamples: true, escapeNoWrite: true, creationPayload: templateCalls[0] }));
  }
  if (process.env.NO996_PROBE_BRAND_UI === '1') {
    const popups = [];
    page.on('popup', popup => popups.push(popup));
    const visibleMenus = page.locator('[data-app-menu]');
    const appTrigger = page.locator('button[data-sidebar-account]').filter({ visible: true }).first();
    if (!await appTrigger.count()) await page.locator('[data-project-sidebar-trigger]').first().click({ timeout: 8000 });
    await appTrigger.click({ timeout: 8000 });
    const menu = visibleMenus.filter({ visible: true }).first();
    await menu.waitFor({ state: 'visible', timeout: 5000 });
    if (await menu.locator('a, button[aria-haspopup="menu"]').count()) throw new Error('An upstream promotion/account action is still visible in the app menu');
    if (popups.length) throw new Error('The embedded workbench opened a browser popup');
    await page.keyboard.press('Escape');
    console.log(JSON.stringify({ phase: 'embedded-brand', promotionMenuAbsent: true, isolatedProxy: true, browserPopups: popups.length }));
  }
  if (process.env.NO996_PROBE_COMPONENT_UI === '1') {
    const trigger = page.locator('[data-no996-components-trigger]');
    if (!await trigger.isVisible()) {
      await page.locator('[data-no996-settings-menu]').click();
      await page.getByRole('button', { name: /^(开发者|Developer)$/ }).click();
    }
    await trigger.click();
    const center = page.locator('dialog[data-no996-components][open]');
    await center.getByText(/DSH 插件管理器|DSH plugin manager/).waitFor();
    await center.getByText(/registry[.]npmmirror[.]com/).waitFor();
    await center.getByRole('button', { name: /安装 Chromium|Install Chromium/ }).waitFor();
    if (rpcCalls.some(call => call.channel === 'components:assets-install')) throw new Error('Component center unexpectedly downloaded on startup');
    await center.getByRole('button', { name: /管理资源与模型|Manage assets and models/ }).click();
    await page.getByRole('button', { name: '下载资源包', exact: true }).click();
    await page.getByText('已安装。保存工作并重启 DSH 后加载。', { exact: true }).waitFor();
    if (rpcCalls.filter(call => call.channel === 'components:assets-install').length !== 1) throw new Error('Expected only one explicit install call');
    await page.keyboard.press('Escape');
    console.log(JSON.stringify({ phase: 'components-ui', editorUpdateNudge: true, assetInstallOnlyAfterClick: true, restartReminder: true, registryMocked: true }));
  }
  if (sourceServer) {
    const result = await page.evaluate(async (projectId) => {
      const response = await fetch('/api/library');
      const data = await response.json();
      const audio = data.items.find(item => item.id.startsWith('audio/'));
      const motion = data.items.find(item => item.id === 'transitions/light-sweep' && item.kind === 'page');
      if (!audio || !motion) throw new Error('Expected legacy catalog entries are missing');
      const missingResponse = await fetch('/api/library/missing', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: [audio.id] }) });
      const missing = await missingResponse.json();
      const fileResponse = await fetch('/api/library/file?path=' + encodeURIComponent(motion.id + '/saved.json'));
      const take = await fetch('/api/projects/' + projectId + '/saved/take', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: 'openfilm/' + motion.id }) });
      const taken = await take.json();
      const path = taken.path ?? taken.clip?.src;
      const copy = path ? await fetch('/api/projects/' + projectId + '/files?path=' + encodeURIComponent(path)) : null;
      return { count: data.items.length, audio: audio.id, motion: motion.id, missing: missing.ids.includes(audio.id), fileStatus: fileResponse.status, takeStatus: take.status, copiedFileStatus: copy?.status ?? 0 };
    }, project.id);
    if (result.count < 8000 || !result.missing || result.fileStatus !== 200 || result.takeStatus !== 200 || result.copiedFileStatus !== 200) throw new Error('Legacy library proxy contract failed: ' + JSON.stringify(result));
    console.log(JSON.stringify({ phase: 'legacy-library', sourceServer: true, catalogCount: result.count, uncachedAudioReportedMissing: true, legacyMotionFileServed: true, legacyTransitionCopiedToTemporaryProject: true, realUserCacheUsed: false }));
  }
  if (process.env.NO996_PROBE_COVER_UI === '1') {
    await page.locator('[data-prompt-editor]').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('[data-cover-tile]').click();
    await page.locator('[data-cover-side-tab=ai]').click();
    const form = page.locator('[data-no996-cover-draft]');
    await form.waitFor({ state: 'visible', timeout: 15000 });
    const field = form.locator('textarea');
    await field.fill('A bright hand-drawn cover');
    await form.getByRole('button', { name: /送到当前对话|Send to current conversation/ }).click();
    await form.getByRole('alert').waitFor();
    if (await field.inputValue() !== 'A bright hand-drawn cover') throw new Error('Failed cover request lost its input');
    if (await page.locator('#no996-diag').count()) throw new Error('Expected cover refusal opened global diagnostic');
    coverDenied = false;
    await form.getByRole('button', { name: /送到当前对话|Send to current conversation/ }).click();
    await form.getByRole('status').waitFor();
    await page.waitForFunction(() => document.querySelector('[data-prompt-editor]')?.textContent.includes('A bright hand-drawn cover'));
    const checks = rpcCalls.filter(call => call.channel === 'cover:authorize-draft');
    if (checks.length < 2 || checks.some(call => call.payload.projectId !== project.id || !call.payload.conversation || !call.payload.requestId || (realCover && call.payload.conversation !== 'fixture-chat')) || rpcCalls.some(call => call.channel === 'agent:prompt')) throw new Error('Cover draft routing or no-send check failed');
    console.log(JSON.stringify({ phase: 'cover-ui', projectScoped: true, refusalRetained: true, draftAcknowledged: true, sent: false, realCoverAuthorization: realCover, nativeSessionMocked: true, otherHostCallsMocked: true }));
    await page.locator('[data-cover-cancel]').click();
    if (realCover) {
      let release, arrived;
      const started = new Promise(resolve => { arrived = resolve; });
      const gate = new Promise(resolve => { release = resolve; });
      const delay = async route => {
        const body = route.request().postDataJSON();
        if (body?.channel !== 'cover:authorize-draft') return route.continue();
        arrived(); await gate;
        await route.fulfill({ status: 200, json: { ok: true, requestId: body.payload.requestId } });
      };
      await page.route('**/__dsh/official-rpc', delay);
      const pending = page.evaluate(id => window.openfilmHost.askCover({ projectId: id, text: 'LATE COVER REQUEST' }), project.id);
      await started;
      if (!await page.evaluate(id => window.openfilmNative.conversations.open(id, 'fixture-other'), project.id)) throw new Error('Could not switch fixture conversation');
      await page.locator('[data-conversation-title="fixture-other"]').waitFor();
      release();
      if (await pending) throw new Error('Late authorization acknowledged after conversation switch');
      await page.unroute('**/__dsh/official-rpc', delay, { behavior: 'wait' });
      if ((await page.locator('[data-prompt-editor]').textContent()).includes('LATE COVER REQUEST')) throw new Error('Late cover request crossed conversations');
      if (!await page.evaluate(id => window.openfilmNative.conversations.open(id, 'fixture-chat'), project.id)) throw new Error('Could not restore fixture conversation');
      await page.locator('[data-conversation-title="fixture-chat"]').waitFor();
      if (!(await page.locator('[data-prompt-editor]').textContent()).includes('A bright hand-drawn cover')) throw new Error('Previous conversation draft was lost');
      console.log(JSON.stringify({ phase: 'cover-conversation-race', delayedDiscarded: true, previousDraftPreserved: true }));
    }
  }
  if (process.env.NO996_PROBE_DRAFT_UI === '1') {
    const editor = page.locator('[data-prompt-editor]');
    await editor.waitFor({ state: 'visible', timeout: 15000 });
    await editor.fill('Existing user draft');
    await editor.evaluate(element => element.blur());
    const cancelDialog = page.waitForEvent('dialog');
    await page.evaluate(() => window.openfilmHost.ask({ text: 'Incoming Studio request', refs: [] }));
    await (await cancelDialog).dismiss();
    if (!/Existing user draft/.test(await editor.textContent()) || /Incoming Studio request/.test(await editor.textContent())) throw new Error('Cancel did not preserve the draft');
    const appendDialog = page.waitForEvent('dialog');
    await page.evaluate(() => window.openfilmHost.ask({ text: 'Incoming Studio request', refs: [] }));
    await (await appendDialog).accept();
    await page.waitForFunction(() => document.querySelector('[data-prompt-editor]')?.textContent.includes('Incoming Studio request'));
    if (!/Existing user draft/.test(await editor.textContent()) || await editor.evaluate(element => document.activeElement === element)) throw new Error('Draft was replaced or stole focus');
    if (rpcCalls.some(call => call.channel === 'agent:prompt')) throw new Error('Draft insertion sent a prompt');
    console.log(JSON.stringify({ phase: 'draft-ui', preserved: true, appended: true, stoleFocus: false, sent: false }));
  }
  if (process.env.NO996_PROBE_UI_LABELS === '1') {
    const buttons = await page.locator('button').evaluateAll(nodes => nodes.filter(node => node.getClientRects().length).map(node => ({ text: (node.textContent || '').trim().slice(0, 45), label: node.getAttribute('aria-label'), title: node.getAttribute('title') })).filter(item => item.text || item.label || item.title).slice(0, 80));
    console.log(JSON.stringify({ phase: 'visible-buttons', buttons }));
  }
  if (process.env.NO996_PROBE_TEMPLATE_UI === '1') {
    await page.getByRole('button', { name: /另存为本地模板|Save as local template/ }).click();
    const dialog = page.getByRole('dialog', { name: /另存为本地模板|Save as local template/ });
    await dialog.getByRole('textbox', { name: /模板名称|Template name/ }).waitFor({ timeout: 15000 });
    const scenes = dialog.locator('fieldset input[type=checkbox]');
    const sceneCount = await scenes.count();
    if (sceneCount < 1) throw new Error('No reusable scene in installed test template');
    if (realRecipe && sceneCount > 1) {
      const rejected = page.waitForResponse(result => result.url().endsWith('/__dsh/official-rpc') && result.request().postDataJSON()?.channel === 'template:recipe-save');
      await dialog.getByRole('button', { name: /保存本地模板|Save local template/ }).click();
      const response = await rejected;
      const code = /^([A-Z][A-Z0-9_]{2,40})/.exec(await response.text())?.[1];
      if (response.ok() || code !== 'RECIPE_TOO_MANY_SLOTS') throw new Error('Expected replaceable item limit failure');
      await dialog.getByText(/所选镜头包含太多可替换内容|The selected scenes have too many replaceable items/).waitFor();
      if (await page.locator('#no996-diag').count()) throw new Error('Handled recipe validation must not block the UI');
    }
    for (let i = 1; i < sceneCount; i++) await scenes.nth(i).uncheck();
    const directReply = page.waitForResponse(result => result.url().endsWith('/__dsh/official-rpc') && result.request().postDataJSON()?.channel === 'template:recipe-save');
    await dialog.getByRole('button', { name: /保存本地模板|Save local template/ }).click();
    const directResult = await directReply;
    if (!directResult.ok()) { const code = /^([A-Z][A-Z0-9_]{2,40})/.exec(await directResult.text())?.[1] || 'UNKNOWN'; throw new Error('Direct save failed: HTTP ' + directResult.status() + ' ' + code); }
    await dialog.getByText(/本地模板已保存|Local template saved/).waitFor({ timeout: 15000 });
    await dialog.getByRole('button', { name: /完成|Done/ }).click();
    const directSave = rpcCalls.find(call => call.channel === 'template:recipe-save');
    if (directSave?.payload?.projectId !== project.id || !directSave?.payload?.previewToken || !directSave?.payload?.selected?.length) throw new Error('Direct template save routing failed');
    const projectsNav = page.locator('[data-navigation-page=projects]');
    if (!await projectsNav.isVisible()) await page.getByRole('button', { name: /项目导航|Project navigation/ }).click();
    await projectsNav.click();
    const fromProjects = page.locator('[data-projects-new] [data-start="new"]');
    await fromProjects.click();
    const launcher = page.locator('dialog[data-no996-template-start][open]');
    await launcher.getByText('Fixture Vibe').waitFor();
    await page.keyboard.press('Escape');
    await launcher.waitFor({ state: 'hidden' });
    if (templateCalls.length !== 1) throw new Error('Closing the projects launcher created a project');
    const library = page.getByRole('region', { name: /本地模板库|Local template library/ });
    await library.waitFor({ timeout: 15000 });
    if (process.env.NO996_PROBE_COMPONENT_UI === '1') {
      await library.getByRole('button', { name: /本地模板与分享|Local templates & sharing/ }).click();
      await library.getByRole('tab', { name: /离线素材模板|Offline pack templates/ }).click();
      const packTab = library.locator('[data-no996-pack-templates]');
      await packTab.getByText(/节奏剪辑|Beat Cut/).waitFor();
      await packTab.getByRole('button', { name: /复制为新项目|Copy to new project/ }).waitFor();
      console.log(JSON.stringify({ phase: 'asset-template-ui', mergedTab: true, actionsVisible: true }));
    }
    await library.getByRole('button', { name: /创建我的模板|Create my template/ }).click();
    await library.getByRole('button', { name: /列出我的项目|List my films/ }).click();
    const picker = library.getByRole('combobox', { name: /选择项目|Choose a project/ });
    await picker.waitFor({ timeout: 15000 });
    const foundProject = await picker.locator('option').evaluateAll((items, id) => items.some(item => item.value === id), project.id);
    if (!foundProject) throw new Error('Temporary project missing from local template picker');
    await picker.selectOption(project.id);
    const save = library.getByRole('button', { name: /保存为我的模板|Save as my template/ });
    await save.waitFor({ state: 'visible', timeout: 15000 });
    const reply = page.waitForResponse(response => response.url().endsWith('/__dsh/official-rpc') && response.request().postDataJSON()?.channel === 'template:recipe-save');
    await save.click();
    if (!(await reply).ok()) throw new Error('Mock save request failed');
    const previews = rpcCalls.filter(call => call.channel === 'template:recipe-preview');
    const saves = rpcCalls.filter(call => call.channel === 'template:recipe-save');
    const saveCall = saves.at(-1);
    if (previews.length < 2 || saves.length < 2 || previews.some(call => call.payload?.projectId !== project.id) || saveCall?.payload?.projectId !== project.id || !saveCall?.payload?.previewToken || !saveCall?.payload?.selected?.length) throw new Error('Template project or preview routing failed');
    const stored = realRecipe ? (await recipeStore.list()).length : null;
    if (realRecipe && stored !== 2) throw new Error('Expected two isolated saved recipes');
    console.log(JSON.stringify({ phase: 'template-ui', visible: true, temporaryProjectListed: foundProject, directSaveScoped: true, previewAndSaveScoped: true, realRecipeBackend: realRecipe, savedRecipes: stored, otherHostCallsMocked: true }));
  }
  const body = await page.locator('body').innerText();
  console.log(JSON.stringify({ browserStatus: navigation?.status(), titlebar, timeline, browserErrors, experimentalShim, body: body.slice(0, 200) }));
  if (!titlebar || !timeline || browserErrors.length || /编辑器的程序没有启动起来|Failed to resolve module specifier|editor could not start/i.test(body)) throw new Error('Shell is not compatible with the 0.5.2 runtime and current facade');
  if (experimentalShim) { console.log('CHARACTERIZATION ONLY: conversation operations are disabled; this is not a compatibility pass.'); process.exitCode = 2; }
  if (!found || !shell.ok || !shellText.includes('<html')) { console.log(JSON.stringify({ projectFound: found, proxyShellStatus: shell.status, shellPrefix: shellText.slice(0, 80) })); throw new Error('Proxy project or shell contract failed'); }
  console.log(JSON.stringify({version, healthStatus: response.status, product: health.product, healthVersion: health.version, app: health.app, hasPagesOrigin: typeof health.pagesOrigin === 'string', hasFilmOrigin: typeof health.filmOrigin === 'string', adapterHealthMatches: matchesStudioHealth(adapted, health, version), projectFound: found, proxyShellStatus: shell.status, proxyHealthStatus: proxyHealthResponse.status, proxyProjectsStatus: proxyProjectsResponse.status, pagesOriginRewritten: proxyHealth.pagesOrigin === proxy.filmOrigin, secretOriginLeak: leaks, instanceFields: Object.keys(studio).sort(), instancePagesOrigin: typeof studio.pagesOrigin === 'string', instanceFilmOrigin: typeof studio.filmOrigin === 'string', refusedHosts}));
  if (!response.ok || health.product !== 'openfilm-studio' || health.version !== version || health.app !== true || typeof studio.close !== 'function') throw new Error('Studio health contract failed');
} finally { if (browser) await browser.close(); if (proxy) await proxy.close(); if (studio) await studio.close(); }
