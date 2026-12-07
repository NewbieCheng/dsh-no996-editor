import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createPreferencesStore } from '../src/host/preferences.mjs';
import { createLocalTemplateStore } from '../src/official/local-template-store.mjs';
import { createTemplateRecipeRpc } from '../src/studio/template-recipe-rpc.mjs';
import { filmHtml, readFilmFile } from '../vendor/film-doc.mjs';
import { writeRecipeZip, writeZip } from '../src/film/recipe-zip.mjs';
import { createHash } from 'node:crypto';
import { motionGitZip, hash, red } from './fixtures/motion/motiongit.mjs';

async function fixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'no996-recipe-rpc-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = join(root, 'project'), library = join(root, 'library');
  await mkdir(join(project, 'pages'), { recursive: true });
  await writeFile(join(project, 'pages', 'one.html'), '<body><h1 data-element-id="headline">Private script</h1></body>');
  await writeFile(join(project, 'pages', 'two.html'), '<body><p>Other scene</p></body>');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ioAAAAASUVORK5CYII=', 'base64');
  const pngPath = 'assets/' + createHash('sha256').update(png).digest('hex') + '.png';
  await mkdir(join(project, 'assets'), { recursive: true });
  await writeFile(join(project, pngPath), png);
  await writeFile(join(project, 'pages', 'media.html'), '<body><img data-element-id="hero" src="../' + pngPath + '"></body>');
  await writeFile(join(project, 'film.html'), filmHtml({ stage: { w: 1080, h: 1920 }, tracks: [{ clips: [
    { id: 'one', title: 'One', src: 'pages/one.html', time: [0, 2] }, { id: 'two', title: 'Two', src: 'pages/two.html', time: [0, 3], at: 2 },
    { id: 'media', title: 'Media', src: 'pages/media.html', time: [0, 2], at: 5 },
  ] }] }));
  const preferences = createPreferencesStore({ home: root });
  const created = [];
  const rpc = createTemplateRecipeRpc({ store: options.store ?? createLocalTemplateStore({ root: library }),
    preferences, workbenchBaseUrl: 'https://worker.bujiaban.top',
    verifyProject: async id => { if (id !== 'project-id') throw new Error('wrong project'); return { projectId: id, path: project }; },
    projectParent: context => { assert.equal(context, options.projectContext); return root; },
    createProject: async (path, context) => { assert.equal(context, options.projectContext); created.push(path); return { id: 'created-id', path }; },
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.now ? { now: options.now } : {}),
    ...(options.unlockTemplate ? { unlockTemplate: options.unlockTemplate } : {}),
    ...(options.accessToken ? { accessToken: options.accessToken } : {}),
    ...(options.authorizeMotionGit ? { authorizeMotionGit: options.authorizeMotionGit } : {}),
  });
  return { rpc, project, root, created };
}

test('public MotionGit imports, creates a project and replaces its own media binding; a protected failure writes nothing', async t => {
  const { rpc, created } = await fixture(t);
  const protectedBytes = motionGitZip({ manifest: { packageProfile: 'personal-download-v1' } });
  await assert.rejects(rpc('template:local-import-motion', { bytes: protectedBytes }), { code: 'MOTION_AUTH_REQUIRED' });
  assert.deepEqual((await rpc('template:local-list')).templates, []);
  const imported = await rpc('template:local-import-motion', { bytes: motionGitZip() });
  assert.equal(imported.adapter, 'motiongit');
  assert.equal(imported.assets, 2);
  const { recipe } = await rpc('template:local-get', { id: imported.id });
  const [text, , image] = recipe.slots;
  await rpc('template:local-create', { id: imported.id, ratio: '9:16', values: { [text.id]: 'New copy' },
    media: { [image.id]: { mediaType: 'image/png', base64: red.toString('base64') } } });
  assert.equal(created.length, 1);
  assert.match(await readFile(join(created[0], 'pages', 'shot-01.html'), 'utf8'), /New copy/);
  assert.match(await readFile(join(created[0], 'pages', 'shot-03.html'), 'utf8'), new RegExp(hash(red)));
});

test('preview is project-scoped, single-use and stale after a saved film change', async t => {
  const { rpc, project } = await fixture(t);
  await assert.rejects(rpc('template:recipe-preview', { projectId: 'wrong' }), /wrong project/);
  const preview = await rpc('template:recipe-preview', { projectId: 'project-id' });
  assert.equal(preview.clips.length, 3);
  assert.ok(preview.previewToken);
  await assert.rejects(rpc('template:recipe-save', { projectId: 'project-id', previewToken: preview.previewToken, selected: ['one'], title: 'Test' }), /RECIPE_INPUT|RECIPE_SELECTION/);
  const saved = await rpc('template:recipe-save', { projectId: 'project-id', previewToken: preview.previewToken, selected: ['one'], title: 'Test', description: '' });
  assert.ok(saved.id.startsWith('local-'));
  await assert.rejects(rpc('template:recipe-save', { projectId: 'project-id', previewToken: preview.previewToken, selected: ['one'], title: 'Test', description: '' }), { code: 'RECIPE_PREVIEW_STALE' });
  const next = await rpc('template:recipe-preview', { projectId: 'project-id' });
  await writeFile(join(project, 'film.html'), filmHtml({ stage: { w: 1920, h: 1080 }, tracks: [] }));
  await assert.rejects(rpc('template:recipe-save', { projectId: 'project-id', previewToken: next.previewToken, selected: ['one'], title: 'Test', description: '' }), { code: 'RECIPE_PREVIEW_STALE' });
});

test('expired preview is rejected even if no other preview has been requested', async t => {
  let clock = 1000;
  const { rpc } = await fixture(t, { now: () => clock });
  const { previewToken } = await rpc('template:recipe-preview', { projectId: 'project-id' });
  const payload = { projectId: 'project-id', previewToken, selected: ['one'], title: 'Test', description: '' };
  clock += 5 * 60_000;
  await assert.rejects(rpc('template:recipe-slots', payload), { code: 'RECIPE_PREVIEW_STALE' });
  await assert.rejects(rpc('template:recipe-save', payload), { code: 'RECIPE_PREVIEW_STALE' });
  assert.equal((await rpc('template:local-list')).templates.length, 0);
});

test('parallel submissions of one preview never create two templates', async t => {
  const { rpc } = await fixture(t);
  const { previewToken } = await rpc('template:recipe-preview', { projectId: 'project-id' });
  const payload = { projectId: 'project-id', previewToken, selected: ['one'], title: 'Test', description: '' };
  const result = await Promise.allSettled([rpc('template:recipe-save', payload), rpc('template:recipe-save', payload)]);
  assert.equal(result.filter(entry => entry.status === 'fulfilled').length, 1);
  assert.equal(result.filter(entry => entry.status === 'rejected' && entry.reason.code === 'RECIPE_PREVIEW_STALE').length, 1);
  assert.equal((await rpc('template:local-list')).templates.length, 1);
});

test('a pre-write extraction failure preserves the preview for an explicit retry', async t => {
  const { rpc, project } = await fixture(t);
  const { previewToken } = await rpc('template:recipe-preview', { projectId: 'project-id' });
  const payload = { projectId: 'project-id', previewToken, selected: ['one'], title: 'Test', description: '' };
  const file = join(project, 'pages', 'one.html');
  const bytes = await readFile(file);
  await rm(file);
  await assert.rejects(rpc('template:recipe-save', payload));
  assert.equal((await rpc('template:local-list')).templates.length, 0);
  await writeFile(file, bytes);
  assert.ok((await rpc('template:recipe-save', payload)).id.startsWith('local-'));
});

test('an uncertain store failure consumes the token instead of risking duplicate writes', async t => {
  let saves = 0;
  const { rpc } = await fixture(t, { store: { save: async () => { saves++; throw new Error('storage failure'); } } });
  const { previewToken } = await rpc('template:recipe-preview', { projectId: 'project-id' });
  const payload = { projectId: 'project-id', previewToken, selected: ['one'], title: 'Test', description: '' };
  await assert.rejects(rpc('template:recipe-save', payload), /storage failure/);
  await assert.rejects(rpc('template:recipe-save', payload), { code: 'RECIPE_PREVIEW_STALE' });
  assert.equal(saves, 1);
});

test('local export/import/create use only the recipe and register a fresh project', async t => {
  const projectContext = { name: 'active Studio proxy' };
  const { rpc, root, created: createdDirs } = await fixture(t, { projectContext });
  const preview = await rpc('template:recipe-preview', { projectId: 'project-id' });
  const slots = await rpc('template:recipe-slots', { projectId: 'project-id', previewToken: preview.previewToken, selected: ['one'], title: 'Test', description: '' });
  assert.deepEqual(slots.slots.map(slot => [slot.kind, slot.elementId]), [['text', 'headline']]);
  const { id } = await rpc('template:recipe-save', { projectId: 'project-id', previewToken: preview.previewToken, selected: ['one'], title: 'Test', description: '' });
  assert.equal((await rpc('template:local-list')).templates.length, 1);
  const exported = await rpc('template:local-export', { id });
  await rpc('template:local-delete', { id });
  await rpc('template:local-import', { zipBase64: exported.zipBase64 });
  const created = await rpc('template:local-create', { id, ratio: '9:16' }, projectContext);
  assert.equal(created.projectId, 'created-id');
  const stored = (await rpc('template:local-get', { id })).recipe;
  assert.equal(stored.version, 2);
  assert.deepEqual(stored.slots.map(slot => [slot.kind, slot.elementId]), [['text', 'headline']]);
  const filled = await rpc('template:local-create', { id, ratio: '9:16', values: { headline: '新标题' } }, projectContext);
  assert.equal(filled.projectId, 'created-id');
  const filledHtml = await readFile(join(createdDirs.at(-1), 'pages/one.html'), 'utf8');
  assert.match(filledHtml, /新标题/);
  await assert.rejects(rpc('template:local-create', { id, ratio: '9:16', values: { nope: 'x' } }, projectContext), { code: 'RECIPE_SLOT_INPUT' });
  await assert.rejects(rpc('template:local-create', { id, ratio: '9:16', values: { headline: { path: 'assets/x.png' } } }, projectContext), { code: 'RECIPE_SLOT_INPUT' });
  const film = readFilmFile(await readFile(join(root, filmPath(root), 'film.html'), 'utf8'));
  assert.deepEqual(film.problems, []);
  assert.deepEqual(film.doc.stage, { w: 1080, h: 1920 });
  assert.equal(film.doc.tracks[0].clips.length, 1);
  const html = await readFile(join(root, filmPath(root), 'pages/one.html'), 'utf8');
  assert.doesNotMatch(html, /Private script/);
  assert.match(html, /data-element-id="headline"/);
});

test('a picture the person picks fills a media slot and lands in the new project', async t => {
  const projectContext = { name: 'active Studio proxy' };
  const { rpc, created } = await fixture(t, { projectContext });
  const preview = await rpc('template:recipe-preview', { projectId: 'project-id' });
  const slots = await rpc('template:recipe-slots', { projectId: 'project-id', previewToken: preview.previewToken, selected: ['media'], title: 'Picture', description: '' });
  assert.deepEqual(slots.slots.map(slot => [slot.kind, slot.elementId]), [['image', 'hero']]);
  const saved = await rpc('template:recipe-save', { projectId: 'project-id', previewToken: preview.previewToken, selected: ['media'], title: 'Picture', description: '' });
  const picked = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAQAAABFaP0WAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const result = await rpc('template:local-create', {
    id: saved.id, ratio: '9:16',
    media: { [slots.slots[0].id]: { base64: picked.toString('base64'), mediaType: 'image/png' } },
  }, projectContext);
  assert.equal(result.projectId, 'created-id');
  const dir = created.at(-1);
  const sha = createHash('sha256').update(picked).digest('hex');
  const written = await readFile(join(dir, 'assets', sha + '.png'));
  assert.deepEqual(written, picked, 'the picked bytes, not a path, are what land on disk');
  const html = await readFile(join(dir, 'pages', 'media.html'), 'utf8');
  assert.match(html, new RegExp('assets/' + sha + '\\.png'));
  const recipe = JSON.parse(await readFile(join(dir, '.film', 'recipe.json'), 'utf8'));
  assert.ok(recipe.assets.some(asset => asset.sha256 === sha && asset.kind === 'image'));
  await assert.rejects(rpc('template:local-create', { id: saved.id, ratio: '9:16', media: { [slots.slots[0].id]: { base64: 'AAAA', mediaType: 'application/zip' } } }, projectContext), { code: 'RECIPE_SLOT_MEDIA_UNSUPPORTED' });
  await assert.rejects(rpc('template:local-create', { id: saved.id, ratio: '9:16', media: { [slots.slots[0].id]: { base64: '!!!!', mediaType: 'image/png' } } }, projectContext), { code: 'RECIPE_SLOT_INPUT' });
});

test('a .motion package becomes a local template; a hostile one is refused', async t => {
  const projectContext = { name: 'active Studio proxy' };
  const { rpc, created: createdDirs } = await fixture(t, { projectContext });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ioAAAAASUVORK5CYII=', 'base64');
  const sha = createHash('sha256').update(png).digest('hex');
  const manifest = Buffer.from(JSON.stringify({ version: '1.0.0-rc.1', id: 'prism', title: 'Prism', description: '', canvas: { w: 1080, h: 1920, ratio: '9:16' }, duration: 4,
    params: [{ id: 'headline', type: 'text', label: '标题', required: true }], assets: ['assets/hero.png'], license: { code: 'MIT' } }));
  const zip = writeZip([{ name: 'motion.json', bytes: manifest }, { name: 'assets/hero.png', bytes: png }]);
  const imported = await rpc('template:local-import-motion', { base64: zip.toString('base64') });
  assert.equal(imported.fidelity, 'L2');
  assert.equal(imported.source, 'prism');
  assert.deepEqual(imported.license, { code: 'MIT', assets: '' });
  assert.equal(imported.notRecoverable.includes('原始场景结构'), true);
  const created = await rpc('template:local-create', { id: imported.id, ratio: '9:16' }, projectContext);
  assert.equal(created.projectId, 'created-id');
  assert.equal(imported.assets, 1);
  const listed = (await rpc('template:local-list')).templates.find(item => item.id === imported.id);
  assert.deepEqual([listed.origin, listed.fidelity, listed.license], ['motion', 'L2', 'MIT'], 'the library remembers the source and how much was honoured');
  const written = await readFile(join(createdDirs.at(-1), 'assets', sha + '.png'));
  assert.deepEqual(written, png, 'the package picture is carried by content, not by its name');
  await assert.rejects(rpc('template:local-import-motion', { base64: 'AAAA' }), { code: 'MOTION_PACKAGE_INVALID' });
  const hostile = writeZip([{ name: 'motion.json', bytes: manifest }, { name: 'assets/../hero.png', bytes: png }]);
  await assert.rejects(rpc('template:local-import-motion', { base64: hostile.toString('base64') }), { code: 'MOTION_PACKAGE_INVALID' });
  await assert.rejects(rpc('template:local-import-motion', { base64: writeZip([{ name: 'assets/hero.png', bytes: png }]).toString('base64') }), { code: 'MOTION_MANIFEST_MISSING' });
});

test('market refresh is data-only and install verifies the indexed hash before saving', async t => {
  const source = await fixture(t);
  const preview = await source.rpc('template:recipe-preview', { projectId: 'project-id' });
  const saved = await source.rpc('template:recipe-save', { projectId: 'project-id', previewToken: preview.previewToken, selected: ['one'], title: 'Market recipe', description: '' });
  const zip = writeRecipeZip(await source.rpc('template:local-get', { id: saved.id }).then(value => value.recipe));
  const sha256 = createHash('sha256').update(zip).digest('hex');
  let mode = 'index';
  const fetchImpl = async url => {
    if (url === 'https://market.test/index.json') {
      if (mode === 'bad-index') return new Response('<script>alert(1)</script>');
      if (mode === 'service-down') return new Response('private upstream response', { status: 502 });
      if (mode === 'timeout') throw new DOMException('private transport detail', 'TimeoutError');
      return new Response(JSON.stringify({ version: 1, templates: [{ id: saved.id, title: 'Market recipe', description: '<img src=x>', url: 'https://market.test/recipe.zip', sha256 }] }));
    }
    assert.equal(url, 'https://market.test/recipe.zip');
    return new Response(mode === 'bad-zip' ? Buffer.from('corrupt') : zip);
  };
  const { rpc } = await fixture(t, { fetchImpl });
  await assert.rejects(rpc('template:market-set', { url: 'http://market.test/index.json' }), { code: 'RECIPE_MARKET' });
  await assert.rejects(rpc('template:market-set', { url: 'https://user:secret@market.test/index.json' }), { code: 'RECIPE_MARKET' });
  await rpc('template:market-set', { url: 'https://market.test/index.json' });
  const refreshed = await rpc('template:market-refresh');
  assert.equal(refreshed.market.items.length, 1);
  assert.match(refreshed.market.items[0].description, /<img src=x>/, 'index text is inert data');
  await rpc('template:market-install', { id: saved.id });
  assert.equal((await rpc('template:local-list')).templates.length, 1);
  mode = 'bad-zip';
  await assert.rejects(rpc('template:market-install', { id: saved.id }), { code: 'RECIPE_MARKET_HASH' });
  for (const [testMode, failure, upstreamStatus] of [['bad-index', 'invalid-json', 200], ['service-down', 'upstream-status', 502], ['timeout', 'timeout', undefined]]) {
    mode = testMode;
    await assert.rejects(rpc('template:market-refresh'), error => {
      assert.equal(error.code, 'RECIPE_MARKET_UNAVAILABLE');
      assert.deepEqual(error.diag, { marketFailure: failure, ...(upstreamStatus && { upstreamStatus }) });
      assert.doesNotMatch(error.message, /private|market\.test/);
      return true;
    });
    assert.deepEqual((await rpc('template:market-get')).market, refreshed.market);
  }
});

test('market install supports format: motion from market-index.json with summary and sha256 verification', async t => {
  const manifest = Buffer.from(JSON.stringify({
    version: '1.0.0-rc.1',
    id: 'vibe-science-intro',
    title: '科普剧场开场',
    description: '',
    canvas: { w: 1080, h: 1920, ratio: '9:16' },
    duration: 5,
    params: [{ id: 'headline', label: '主标题', type: 'text', required: true }],
    assets: [],
    license: { code: 'MIT' },
  }));
  const motionZip = writeZip([{ name: 'motion.json', bytes: manifest }]);
  const sha256 = createHash('sha256').update(motionZip).digest('hex');
  const fetchImpl = async url => {
    if (url === 'https://worker.bujiaban.top/api/v1/video-templates/market-index.json') {
      return new Response(JSON.stringify({
        version: 1,
        templates: [{
          id: 'vibe-science-intro',
          title: '科普剧场开场模板',
          summary: '适合知识科普：竖屏独立构图',
          format: 'motion',
          aspect_ratio: '9:16',
          url: 'https://worker.bujiaban.top/api/v1/video-templates/vtpl_1/download',
          sha256,
        }],
      }));
    }
    return new Response(motionZip);
  };
  const { rpc } = await fixture(t, { fetchImpl });
  await rpc('template:market-set', { url: 'https://worker.bujiaban.top/api/v1/video-templates/market-index.json' });
  const refreshed = await rpc('template:market-refresh');
  assert.equal(refreshed.market.items[0].format, 'motion');
  assert.equal(refreshed.market.items[0].description, '适合知识科普：竖屏独立构图');
  const installed = await rpc('template:market-install', { id: 'vibe-science-intro' });
  assert.equal(installed.format, 'motion');
  assert.equal((await rpc('template:local-list')).templates.length, 1);
});

test('a priced market template unlocks with the account before fetching and sends the JWT', async t => {
  const manifest = Buffer.from(JSON.stringify({
    version: '1.0.0-rc.1', id: 'paid-motion', title: '付费动效', description: '',
    canvas: { w: 1080, h: 1920, ratio: '9:16' }, duration: 5,
    params: [{ id: 'headline', label: '标题', type: 'text', required: true }],
    assets: [], license: { code: 'MIT' },
  }));
  const paidZip = writeZip([{ name: 'motion.json', bytes: manifest }]);
  const sha256 = createHash('sha256').update(paidZip).digest('hex');
  let unlocked = 0;
  let downloadAuth;
  const fetchImpl = async (url, init = {}) => {
    if (url === 'https://worker.bujiaban.top/api/v1/video-templates/market-index.json') {
      return new Response(JSON.stringify({ version: 1, templates: [{
        id: 'paid-motion', title: '付费动效', format: 'motion', aspect_ratio: '9:16',
        url: 'https://worker.bujiaban.top/api/v1/video-templates/vtpl_9/download', sha256,
        points: 120, free: false,
      }] }));
    }
    downloadAuth = init.headers?.authorization;
    return new Response(paidZip);
  };
  const { rpc } = await fixture(t, {
    fetchImpl,
    unlockTemplate: async id => { unlocked += 1; assert.equal(id, 'paid-motion'); return { owned: true, free: false, charged: true, points: 120 }; },
    accessToken: async () => 'jwt-mock',
  });
  await rpc('template:market-set', { url: 'https://worker.bujiaban.top/api/v1/video-templates/market-index.json' });
  const refreshed = await rpc('template:market-refresh');
  assert.equal(refreshed.market.items[0].points, 120);
  assert.equal(refreshed.market.items[0].free, false);
  const installed = await rpc('template:market-install', { id: 'paid-motion' });
  assert.equal(installed.format, 'motion');
  assert.equal(unlocked, 1);
  assert.equal(downloadAuth, 'Bearer jwt-mock', 'paid download must carry the account token');
});

test('a template inside its limited-free window needs neither login nor a token', async t => {
  const manifest = Buffer.from(JSON.stringify({
    version: '1.0.0-rc.1', id: 'promo-motion', title: '限免动效', description: '',
    canvas: { w: 1080, h: 1920, ratio: '9:16' }, duration: 5,
    params: [{ id: 'headline', label: '标题', type: 'text', required: true }],
    assets: [], license: { code: 'MIT' },
  }));
  const zip = writeZip([{ name: 'motion.json', bytes: manifest }]);
  const sha256 = createHash('sha256').update(zip).digest('hex');
  let authHeader = 'none';
  let expired = false;
  const fetchImpl = async (url, init = {}) => {
    if (url === 'https://worker.bujiaban.top/api/v1/video-templates/market-index.json') {
      return new Response(JSON.stringify({ version: 1, templates: [{
        id: 'promo-motion', title: '限免动效', format: 'motion', url: 'https://worker.bujiaban.top/api/v1/video-templates/vtpl_8/download',
        sha256, points: 200, free: true, free_until: '2026-12-31T00:00:00Z',
      }] }));
    }
    authHeader = init.headers?.authorization ?? 'none';
    return expired ? new Response('', { status: 402 }) : new Response(zip);
  };
  const { rpc } = await fixture(t, { fetchImpl, unlockTemplate: async () => assert.fail('a listing shown as free must not unlock automatically') });
  await rpc('template:market-set', { url: 'https://worker.bujiaban.top/api/v1/video-templates/market-index.json' });
  await rpc('template:market-refresh');
  const installed = await rpc('template:market-install', { id: 'promo-motion' });
  assert.equal(installed.format, 'motion');
  assert.equal(authHeader, 'none', 'a limited-free template must download without an account token');
  expired = true;
  await assert.rejects(rpc('template:market-install', { id: 'promo-motion' }), { code: 'RECIPE_MARKET_PAYMENT' });
});

test('an insufficient balance surfaces as a clear paid-market error and downloads nothing', async t => {
  let downloads = 0;
  const fetchImpl = async () => {
    downloads += 1;
    return new Response(JSON.stringify({ version: 1, templates: [{
      id: 'paid-motion', title: '付费动效', format: 'motion', url: 'https://worker.bujiaban.top/api/v1/video-templates/vtpl_9/download',
      sha256: 'a'.repeat(64), points: 120, free: false,
    }] }));
  };
  const { rpc } = await fixture(t, {
    fetchImpl,
    unlockTemplate: async () => { throw Object.assign(new Error('insufficient'), { code: 'VIDEO_TEMPLATE_POINTS_INSUFFICIENT' }); },
    accessToken: async () => 'jwt-mock',
  });
  await rpc('template:market-set', { url: 'https://worker.bujiaban.top/api/v1/video-templates/market-index.json' });
  await rpc('template:market-refresh');
  await assert.rejects(rpc('template:market-install', { id: 'paid-motion' }), { code: 'RECIPE_MARKET_POINTS' });
  assert.equal(downloads, 1, 'only the index was fetched, never the paid package');
});

test('a paid listing with an external download cannot request unlock or credentials', async t => {
  const { rpc } = await fixture(t, {
    fetchImpl: async url => {
      assert.equal(url, 'https://worker.bujiaban.top/api/v1/video-templates/market-index.json');
      return Response.json({ version: 1, templates: [{ id: 'paid-motion', title: 'Paid',
        url: 'https://templates.example/api/v1/video-templates/vtpl_9/download', sha256: 'a'.repeat(64), points: 10 }] });
    },
    unlockTemplate: async () => assert.fail('must not charge'),
    accessToken: async () => assert.fail('must not request a token'),
  });
  await rpc('template:market-set', { url: 'https://worker.bujiaban.top/api/v1/video-templates/market-index.json' });
  await rpc('template:market-refresh');
  await assert.rejects(rpc('template:market-install', { id: 'paid-motion' }), { code: 'RECIPE_MARKET_UNAVAILABLE' });
});

function filmPath(root) {
  // The test project parent has exactly one newly created template directory.
  return readdirSync(root).find(name => name.startsWith('Test-'));
}

test('a catalog larger than one page is read to the end, and a repeated id is refused', async t => {
  const sha = 'a'.repeat(64);
  const pages = {
    'https://market.test/index.json': { version: 1, has_more: true, total: 213, page: 1, page_size: 100, templates: [
      { id: 'first-page', title: '第一页', url: 'https://market.test/a.zip', sha256: sha },
    ] },
    'https://market.test/index.json?page=2': { version: 1, has_more: false, total: 213, page: 2, page_size: 100, templates: [
      { id: 'second-page', title: '第二页', url: 'https://market.test/b.zip', sha256: sha },
    ] },
  };
  const asked = [];
  const fetchImpl = async url => {
    asked.push(url);
    const body = pages[url];
    if (!body) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify(body));
  };
  const { rpc } = await fixture(t, { fetchImpl });
  await rpc('template:market-set', { url: 'https://market.test/index.json' });
  const refreshed = await rpc('template:market-refresh');
  assert.deepEqual(refreshed.market.items.map(item => item.id), ['first-page', 'second-page']);
  assert.deepEqual(asked, ['https://market.test/index.json', 'https://market.test/index.json?page=2']);

  // A server that answers has_more but repeats the same entry must not spin.
  const looping = async url => new Response(JSON.stringify({ version: 1, has_more: true, templates: [
    { id: 'same-entry', title: '重复', url: 'https://market.test/a.zip', sha256: sha },
  ] }));
  const second = await fixture(t, { fetchImpl: looping });
  await second.rpc('template:market-set', { url: 'https://market.test/index.json' });
  await assert.rejects(second.rpc('template:market-refresh'), error => error.code === 'RECIPE_MARKET_UNAVAILABLE' && error.diag?.marketFailure === 'invalid-catalog');
});

test('a free official template still sends the account token, and a signed-out download says so', async t => {
  const sha = 'b'.repeat(64);
  const index = { version: 1, templates: [{ id: 'free-motion', title: '免费动效', format: 'motion',
    url: 'https://worker.bujiaban.top/api/v1/video-templates/vtpl_1/download', sha256: sha }] };
  const manifest = Buffer.from(JSON.stringify({
    version: '1.0.0-rc.1', id: 'free-motion', title: '免费动效', description: '',
    canvas: { w: 1080, h: 1920, ratio: '9:16' }, duration: 5,
    params: [{ id: 'headline', label: '标题', type: 'text', required: true }], assets: [], license: { code: 'MIT' },
  }));
  const zip = writeZip([{ name: 'motion.json', bytes: manifest }]);
  const realSha = createHash('sha256').update(zip).digest('hex');
  const body = { version: 1, templates: [{ ...index.templates[0], sha256: realSha }] };
  let seenAuth = 'none';
  const fetchImpl = async (url, init = {}) => {
    if (url.endsWith('market-index.json')) return Response.json(body);
    seenAuth = init.headers?.authorization ?? 'none';
    if (!seenAuth.startsWith('Bearer ')) return new Response('{"error":{"code":"UNAUTHENTICATED"}}', { status: 401 });
    return new Response(zip);
  };
  const signedIn = await fixture(t, { fetchImpl, accessToken: async () => 'jwt-free' });
  await signedIn.rpc('template:market-set', { url: 'https://worker.bujiaban.top/api/v1/video-templates/market-index.json' });
  await signedIn.rpc('template:market-refresh');
  const installed = await signedIn.rpc('template:market-install', { id: 'free-motion' });
  assert.equal(installed.format, 'motion');
  assert.equal(seenAuth, 'Bearer jwt-free', 'a free official package requires the account session');

  const signedOut = await fixture(t, { fetchImpl, accessToken: async () => null });
  await signedOut.rpc('template:market-set', { url: 'https://worker.bujiaban.top/api/v1/video-templates/market-index.json' });
  await signedOut.rpc('template:market-refresh');
  await assert.rejects(signedOut.rpc('template:market-install', { id: 'free-motion' }), { code: 'RECIPE_MARKET_AUTH_REQUIRED' });
});
