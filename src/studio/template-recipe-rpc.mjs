import { createHash, randomBytes } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { clipSpan, kindOf, readFilmFile } from '../../vendor/film-doc.mjs';
import { applySlotValues, extractRecipe, normalizeRecipe, recipeProjectFiles, RECIPE_ASSET_BYTES, shareRecipe } from '../film/template-recipe.mjs';
import { suggestFromRecipe } from '../film/template-analysis.mjs';
import { readRecipeZip, writeRecipeZip } from '../film/recipe-zip.mjs';
import { importMotion, LOCAL_MOTION_BYTES } from '../film/motion-import/index.mjs';
import { drawTemplateCover, withCover } from '../film/template-cover.mjs';
import { isBrandPresentationClip, readProjectBrand } from '../film/project-brand.mjs';

export const RECIPE_RPC_CHANNELS = ['template:recipe-preview', 'template:recipe-slots', 'template:recipe-save', 'template:local-list', 'template:local-get',
  'template:local-delete', 'template:local-import', 'template:local-import-motion', 'template:cover-draw', 'template:local-export', 'template:local-create', 'template:market-get', 'template:market-set', 'template:market-refresh', 'template:market-install'];
const bad = code => Object.assign(new Error(code), { code });
const marketFailure = (reason, upstreamStatus) => Object.assign(bad('RECIPE_MARKET_UNAVAILABLE'), { diag: { marketFailure: reason, ...(Number.isInteger(upstreamStatus) && { upstreamStatus }) } });
// A slot replacement travels as bytes from the person's own picker, never as a
// path from the page: nothing here trusts the renderer to name a file on disk.
const MEDIA_BYTES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/flac': 'flac', 'audio/ogg': 'ogg' };
const MAX_SLOT_BYTES = 8 * 1024 * 1024;
function slotUploads(media) {
  if (media === undefined || media === null) return new Map();
  if (typeof media !== 'object' || Array.isArray(media)) throw bad('RECIPE_SLOT_INPUT');
  const entries = Object.entries(media);
  if (entries.length > 8) throw bad('RECIPE_SLOT_INPUT');
  const uploads = new Map();
  for (const [slotId, file] of entries) {
    const ext = MEDIA_BYTES[file?.mediaType];
    if (!ext || typeof file?.base64 !== 'string' || !file.base64) throw bad('RECIPE_SLOT_MEDIA_UNSUPPORTED');
    if (file.base64.length > Math.ceil(MAX_SLOT_BYTES * 4 / 3) + 4) throw bad('RECIPE_SLOT_TOO_LARGE');
    const bytes = Buffer.from(file.base64, 'base64');
    if (!bytes.length) throw bad('RECIPE_SLOT_INPUT');
    if (bytes.length > MAX_SLOT_BYTES) throw bad('RECIPE_SLOT_TOO_LARGE');
    if (bytes.toString('base64').replace(/=+$/, '') !== file.base64.replace(/=+$/, '')) throw bad('RECIPE_SLOT_INPUT');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    uploads.set(slotId, { bytes, sha256, path: `assets/${sha256}.${ext}` });
  }
  return uploads;
}
const motionRuntime = readFileSync(new URL('../../packages/no996-motion-runtime/browser/no996-motion.js', import.meta.url), 'utf8');
const inside = (root, path) => { const rel = relative(root, path); return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`)); };
const idOkay = value => typeof value === 'string' && /^[a-z][a-z0-9-]{2,63}$/.test(value);
function marketUrl(value) {
  if (typeof value !== 'string' || value.length > 1000 || !/^https:\/\/[^\s]+$/i.test(value)) return null;
  try {
    const parsed = new URL(value);
    return parsed.username || parsed.password ? null : parsed.href;
  } catch { return null; }
}
// One page holds at most this many entries, and a catalog is read up to this
// many in total: far above today's largest market, still bounded for a bad server.
const MARKET_PAGE_ITEMS = 100;
const MARKET_MAX_ITEMS = 1000;
function marketPageUrl(value, page) {
  if (page <= 1) return value;
  try {
    const url = new URL(value);
    url.searchParams.set('page', String(page));
    return url.href;
  } catch { return value; }
}
function isOfficialPaidTemplate(market, item, workbenchBaseUrl) {  try {
    const origin = new URL(marketUrl(workbenchBaseUrl)).origin;
    const index = new URL(marketUrl(market.url));
    const download = new URL(marketUrl(item.url));
    return index.origin === origin && index.pathname === '/api/v1/video-templates/market-index.json' &&
      download.origin === origin && /^\/api\/v1\/video-templates\/[a-z0-9_-]+\/download$/i.test(download.pathname) &&
      !download.search && !download.hash;
  } catch { return false; }
}
const fingerprint = bytes => createHash('sha256').update(bytes).digest('hex');

async function savedFilm(projectPath) {
  const root = await realpath(projectPath), file = join(root, 'film.html');
  if (resolve(await realpath(file)) !== resolve(file)) throw bad('RECIPE_FILM');
  const info = await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || info.size > 1024 * 1024) throw bad('RECIPE_FILM');
  const bytes = await readFile(file), result = readFilmFile(bytes.toString('utf8'));
  if (!result.doc || result.problems.length) throw bad('RECIPE_FILM');
  return { root, film: result, hash: fingerprint(bytes) };
}

function projectReader(root) {
  return async relativePath => {
    if (typeof relativePath !== 'string' || !relativePath || isAbsolute(relativePath) || relativePath.includes('\\') || relativePath.includes('\0') || relativePath.split('/').includes('..')) throw bad('RECIPE_ASSET');
    const file = join(root, relativePath);
    if (!inside(root, resolve(file)) || resolve(await realpath(file)) !== resolve(file)) throw bad('RECIPE_ASSET');
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 32 * 1024 * 1024) throw bad('RECIPE_ASSET');
    return readFile(file);
  };
}

async function selectedBgm(film, root, payload) {
  if (!payload.bgmClipId) return null;
  const clip = film.doc.tracks.flatMap(track => track.clips).find(item => item.id === payload.bgmClipId);
  if (!clip || kindOf(clip) !== 'sound' || clip.disabled) throw bad('RECIPE_BGM');
  const duration = clipSpan(clip).length;
  if (!Number.isFinite(duration) || duration <= 0) throw bad('RECIPE_BGM');
  let beats = [];
  try {
    const rhythm = JSON.parse(await readFile(join(root, '.film', 'rhythm.json'), 'utf8'));
    if (rhythm.source === clip.src.split('#')[0] && Array.isArray(rhythm.analysis?.beats)) beats = rhythm.analysis.beats.filter(Number.isFinite).map(value => value / 1000);
  } catch { /* No measured rhythm is better than invented beat sync. */ }
  return { path: clip.src.split('#')[0], volume: Number.isFinite(clip.volume) ? clip.volume : 1, duration, beats };
}

async function fetchMarketZip(url, expectedSha256, fetchImpl, extraHeaders = {}) {
  if (!marketUrl(url)) throw bad('RECIPE_MARKET');
  let response;
  try { response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(30_000), headers: { accept: 'application/zip,application/octet-stream', ...extraHeaders } }); }
  catch { throw bad('RECIPE_MARKET_UNAVAILABLE'); }
  if (response.status === 401) throw bad('RECIPE_MARKET_AUTH_REQUIRED');
  if (response.status === 402) throw bad('RECIPE_MARKET_PAYMENT');
  if (!response.ok || Number(response.headers.get('content-length')) > 64 * 1024 * 1024) throw bad('RECIPE_MARKET_UNAVAILABLE');
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 64 * 1024 * 1024) throw bad('RECIPE_MARKET_UNAVAILABLE');
      chunks.push(Buffer.from(chunk));
    }
  } catch (error) { if (error?.code) throw error; throw bad('RECIPE_MARKET_UNAVAILABLE'); }
  const bytes = Buffer.concat(chunks);
  if (fingerprint(bytes) !== expectedSha256) throw bad('RECIPE_MARKET_HASH');
  return bytes;
}

export function createTemplateRecipeRpc({ store, preferences, verifyProject, projectParent, createProject, drawCover, fetchImpl = globalThis.fetch, now = Date.now, unlockTemplate, accessToken, authorizeMotionGit, workbenchBaseUrl }) {
  const pending = new Map();
  async function saveMotion(bytes, title, local = false) {
    const { recipe, sourceId, adapter, license } = await importMotion(bytes, { title, authorizeMotionGit: local ? authorizeMotionGit : undefined });
    const saved = await store.save(recipe);
    return { id: saved.id, fidelity: recipe.fidelity, slots: recipe.slots.length, assets: recipe.assets.length,
      license, notRecoverable: recipe.notRecoverable, source: sourceId, adapter };
  }
  return async (channel, payload, projectContext) => {
    if (channel === 'template:local-list') return { templates: await store.list() };
    if (channel === 'template:local-get') {
      if (!idOkay(payload?.id)) throw bad('RECIPE_INPUT');
      return { recipe: shareRecipe(await store.get(payload.id)) };
    }
    if (channel === 'template:local-delete') {
      if (!idOkay(payload?.id)) throw bad('RECIPE_INPUT');
      return store.remove(payload.id);
    }
    if (channel === 'template:local-import') {
      if (typeof payload?.zipBase64 !== 'string' || payload.zipBase64.length > 8 * 1024 * 1024) throw bad('RECIPE_ZIP_INPUT');
      const zip = Buffer.from(payload.zipBase64, 'base64');
      if (zip.toString('base64') !== payload.zipBase64) throw bad('RECIPE_ZIP_INPUT');
      const recipe = readRecipeZip(zip);
      await store.save(recipe);
      return { id: recipe.id };
    }
    if (channel === 'template:local-export') {
      if (!idOkay(payload?.id)) throw bad('RECIPE_INPUT');
      const recipe = shareRecipe(await store.get(payload.id), { includeBrand: payload.includeBrand === true, includeBgm: payload.includeBgm === true });
      const zip = writeRecipeZip(recipe);
      if (zip.length > 6 * 1024 * 1024) throw bad('RECIPE_EXPORT_TOO_LARGE');
      return { zipBase64: zip.toString('base64'), fileName: `${recipe.id}.no996-template.zip` };
    }
    if (channel === 'template:local-create') {
      if (!idOkay(payload?.id) || !['9:16', '16:9', '1:1'].includes(payload.ratio) || typeof createProject !== 'function') throw bad('RECIPE_INPUT');
      const stored = await store.get(payload.id);
      if (stored.canvas.ratio !== payload.ratio) throw bad('RECIPE_RATIO');
      // Values are optional: an untouched template still creates a usable project
      // with its placeholder copy, and only declared slots may be filled.
      if (payload.values !== undefined && payload.values !== null &&
          (typeof payload.values !== 'object' || Array.isArray(payload.values))) throw bad('RECIPE_SLOT_INPUT');
      const uploads = slotUploads(payload.media);
      const values = { ...(payload.values ?? {}) };
      for (const [slotId, file] of uploads) {
        if (values[slotId] !== undefined) throw bad('RECIPE_SLOT_INPUT');
        values[slotId] = { path: file.path, sha256: file.sha256, bytes: file.bytes.length };
      }
      const filled = Object.keys(values).length ? applySlotValues(stored, values) : stored;
      // New bytes ride with the recipe map so the writer below can put them on disk.
      const assets = new Map(stored[RECIPE_ASSET_BYTES] ?? []);
      for (const file of uploads.values()) assets.set(file.path, file.bytes);
      const recipe = { ...normalizeRecipe(filled), [RECIPE_ASSET_BYTES]: assets };
      const files = recipeProjectFiles(recipe, { motionRuntime });
      const parent = await projectParent(projectContext);
      await mkdir(parent, { recursive: true });
      const slug = recipe.title.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'template';
      const target = join(parent, `${slug}-${randomBytes(6).toString('hex')}`);
      await mkdir(target);
      try {
        for (const [path, body] of files) {
          const content = body ?? recipe[RECIPE_ASSET_BYTES].get(path);
          const bytes = Buffer.isBuffer(content) ? content : typeof content === 'string' ? Buffer.from(content) : null;
          if (!bytes) throw bad('RECIPE_ASSET');
          const file = join(target, path);
          await mkdir(dirname(file), { recursive: true });
          await writeFile(file, bytes, { flag: 'wx' });
        }
      } catch (error) { await rm(target, { recursive: true, force: true }).catch(() => {}); throw error; }
      const project = await createProject(target, projectContext);
      if (!/^[A-Za-z0-9_-]{6,40}$/.test(project?.id ?? '')) throw bad('TEMPLATE_REGISTRATION_UNCERTAIN');
      return { projectId: project.id };
    }
    if (channel === 'template:cover-draw') {
      // Drawing costs the person's balance, so it happens only for an explicit
      // click on a template they chose — never as a background nicety.
      if (!idOkay(payload?.id) || payload.consent !== true) throw bad('COVER_CONSENT_REQUIRED');
      if (typeof drawCover !== 'function') throw bad('COVER_UNAVAILABLE');
      const storedRecipe = await store.get(payload.id);
      const cover = await drawTemplateCover(storedRecipe, { consent: true, generate: drawCover });
      const assets = new Map(storedRecipe[RECIPE_ASSET_BYTES] ?? []);
      assets.set(cover.path, cover.body);
      const next = withCover(storedRecipe, cover, cover.body);
      await store.save({ ...normalizeRecipe(next), [RECIPE_ASSET_BYTES]: assets });
      return { path: cover.path, bytes: cover.bytes, model: cover.model ?? '' };
    }
    if (channel === 'template:local-import-motion') {
      let bytes = payload?.bytes;
      // Keep the original RPC shape for older shells; the current picker sends bytes.
      if (!Buffer.isBuffer(bytes)) {
        if (typeof payload?.base64 !== 'string') throw bad('MOTION_PACKAGE_INVALID');
        if (payload.base64.length > Math.ceil(LOCAL_MOTION_BYTES / 3) * 4) throw bad('MOTION_PACKAGE_TOO_LARGE');
        bytes = Buffer.from(payload.base64, 'base64');
        if (bytes.toString('base64').replace(/=+$/, '') !== payload.base64.replace(/=+$/, '')) throw bad('MOTION_PACKAGE_INVALID');
      }
      if (bytes.length > LOCAL_MOTION_BYTES) throw bad('MOTION_PACKAGE_TOO_LARGE');
      return saveMotion(bytes, typeof payload.title === 'string' ? payload.title.slice(0, 80) : undefined, true);
    }
    if (channel === 'template:market-get') return { market: (await preferences.get()).templateMarket };
    if (channel === 'template:market-set') {
      const url = payload?.url ?? '';
      const safe = url ? marketUrl(url) : '';
      if (url && !safe) throw bad('RECIPE_MARKET');
      return { market: (await preferences.set({ templateMarket: { url: safe, refreshedAt: '', items: [] } })).templateMarket };
    }
    if (channel === 'template:market-refresh') {
      const market = (await preferences.get()).templateMarket;
      if (!market.url) throw marketFailure('unconfigured');
      if (!marketUrl(market.url)) throw bad('RECIPE_MARKET');
      // A catalog can be larger than one page. The server says `has_more`; a
      // custom market that never says it is read exactly once, as before.
      const ids = new Set();
      const items = [];
      let page = 1;
      let more = false;
      do {
        const target = marketPageUrl(market.url, page);
        const signal = AbortSignal.timeout(20_000);
        let response;
        try { response = await fetchImpl(target, { redirect: 'error', signal, headers: { accept: 'application/json' } }); }
        catch (error) { throw marketFailure(signal.aborted || error?.name === 'TimeoutError' ? 'timeout' : 'transport'); }
        if (!response.ok) throw marketFailure('upstream-status', response.status);
        if (Number(response.headers.get('content-length')) > 2 * 1024 * 1024) throw marketFailure('size-limit', response.status);
        let text;
        try { text = await response.text(); } catch { throw marketFailure(signal.aborted ? 'timeout' : 'body-read', response.status); }
        if (text.length > 2 * 1024 * 1024) throw marketFailure('size-limit', response.status);
        let data;
        try { data = JSON.parse(text); } catch { throw marketFailure('invalid-json', response.status); }
        if (data?.version !== 1 || !Array.isArray(data.templates) || data.templates.length > MARKET_PAGE_ITEMS) throw marketFailure('invalid-catalog', response.status);
        const before = items.length;
        for (const item of data.templates) {
          if (items.length >= MARKET_MAX_ITEMS) break;
          const url = marketUrl(item?.url);
          // A repeated id across pages is not a new template; it also must not
          // make the loop believe progress happened when it did not.
          if (!idOkay(item?.id) || ids.has(item.id) || typeof item.title !== 'string' || !item.title.trim() || !url || !/^[a-f0-9]{64}$/.test(item.sha256)) {
            throw marketFailure('invalid-catalog', response.status);
          }
          ids.add(item.id);
          const description = typeof item.description === 'string'
            ? item.description.slice(0, 400)
            : typeof item.summary === 'string'
              ? item.summary.slice(0, 400)
              : '';
          const format = item.format === 'motion' || item.format === 'recipe_zip' ? item.format : undefined;
          const aspectRatio = typeof item.aspect_ratio === 'string' && item.aspect_ratio.length <= 16 ? item.aspect_ratio : undefined;
          // 市场索引里的封面是绝对 https 地址；渲染前仍然过一遍协议检查。
          const coverUrl = typeof item.cover_url === 'string' && item.cover_url.length <= 1000 && /^https:\/\/[^\s]+$/i.test(item.cover_url) ? item.cover_url : undefined;
          const category = typeof item.category === 'string' && item.category.trim() && item.category.length <= 40 ? item.category.trim() : undefined;
          const durationSec = Number.isFinite(item.duration_sec) && item.duration_sec > 0 && item.duration_sec <= 36_000 ? item.duration_sec : undefined;
          // 定价是运营数据：只接受非负整数与可解析的时间；旧后端没有这些字段时按免费。
          const points = Number.isSafeInteger(item.points) && item.points > 0 ? item.points : 0;
          const freeUntil = typeof item.free_until === 'string' && !Number.isNaN(Date.parse(item.free_until))
            ? new Date(item.free_until).toISOString()
            : undefined;
          const free = typeof item.free === 'boolean' ? item.free : points === 0;
          items.push({
            id: item.id,
            title: item.title.slice(0, 80),
            description,
            url,
            sha256: item.sha256,
            ...(format ? { format } : {}),
            ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
            ...(coverUrl ? { cover_url: coverUrl } : {}),
            ...(category ? { category } : {}),
            ...(durationSec ? { duration_sec: durationSec } : {}),
            ...(points ? { points } : {}),
            ...(freeUntil ? { free_until: freeUntil } : {}),
            free,
          });
        }
        more = data.has_more === true && items.length > before && items.length < MARKET_MAX_ITEMS;
        page += 1;
      } while (more);
      if (!items.length) throw marketFailure('empty-catalog');
      return { market: (await preferences.set({ templateMarket: { url: market.url, refreshedAt: new Date().toISOString(), items } })).templateMarket };
    }
    if (channel === 'template:market-install') {
      if (!idOkay(payload?.id)) throw bad('RECIPE_INPUT');
      const market = (await preferences.get()).templateMarket;
      const item = market.items.find(entry => entry.id === payload.id);
      if (!item) throw bad('RECIPE_MARKET_UNAVAILABLE');
      const headers = {};
      // 官方模板包下载要求登录：免费包也带上账号令牌，未登录时如实提示去登录，
      // 而不是把它当成网络故障。限免仍只尝试匿名下载由服务端复核，不自动扣分。
      const official = isOfficialPaidTemplate(market, item, workbenchBaseUrl);
      // Only our own workbench may receive the account token; an external URL never does.
      const token = official && typeof accessToken === 'function' ? await accessToken() : null;
      if (official && token) headers.authorization = `Bearer ${token}`;
      if (Number(item.points) > 0 && item.free !== true) {
        if (!official) throw bad('RECIPE_MARKET_UNAVAILABLE');
        if (typeof unlockTemplate !== 'function') throw bad('RECIPE_MARKET_AUTH_REQUIRED');
        let unlocked;
        try {
          unlocked = await unlockTemplate(item.id);
        } catch (error) {
          const code = typeof error?.code === 'string' && error.code.startsWith('VIDEO_TEMPLATE_') ? error.code : '';
          throw bad(code === 'VIDEO_TEMPLATE_POINTS_INSUFFICIENT' ? 'RECIPE_MARKET_POINTS' : code === 'VIDEO_TEMPLATE_PAYMENT_REQUIRED' ? 'RECIPE_MARKET_PAYMENT' : 'RECIPE_MARKET_AUTH_REQUIRED');
        }
        if (!unlocked?.free && !token) throw bad('RECIPE_MARKET_AUTH_REQUIRED');
      }
      const bytes = await fetchMarketZip(item.url, item.sha256, fetchImpl, headers);
      if (item.format === 'motion') {
        const saved = await saveMotion(bytes, item.title);
        return { id: saved.id, format: 'motion' };
      }
      const recipe = readRecipeZip(bytes);
      if (recipe.id !== item.id) throw bad('RECIPE_MARKET_HASH');
      await store.save(recipe);
      return { id: recipe.id };
    }
    if (!['template:recipe-preview', 'template:recipe-slots', 'template:recipe-save'].includes(channel)) throw bad('RECIPE_INPUT');
    const project = await verifyProject(payload?.projectId);
    const { root, film, hash } = await savedFilm(project.path);
    if (channel === 'template:recipe-preview') {
      const clips = film.doc.tracks.flatMap(track => track.clips).flatMap(clip => {
        if (clip.disabled || isBrandPresentationClip(clip)) return [];
        try {
          const duration = clipSpan(clip).length;
          return Number.isFinite(duration) && duration > 0 ? [{ id: clip.id, title: clip.title || clip.id, kind: kindOf(clip), duration }] : [];
        } catch { return []; }
      });
      const brand = await readProjectBrand(root).catch(() => null);
      const previewToken = randomBytes(18).toString('hex');
      const timestamp = now();
      for (const [key, value] of pending) if (value.expiresAt <= timestamp) pending.delete(key);
      if (pending.size >= 8) throw bad('RECIPE_PREVIEW_BUSY');
      pending.set(previewToken, { projectId: project.projectId, hash, expiresAt: timestamp + 5 * 60_000 });
      return { projectId: project.projectId, previewToken, canvas: film.doc.stage, clips, brand: brand?.mode === 'snapshot' && brand.enabled ? { name: brand.name, placement: brand.placement, hasLogo: Boolean(brand.logo) } : null };
    }
    const expected = pending.get(payload?.previewToken);
    const expired = expected && expected.expiresAt <= now();
    if (expired) pending.delete(payload.previewToken);
    if (!expected || expired || expected.saving || expected.projectId !== project.projectId || expected.hash !== hash) throw bad('RECIPE_PREVIEW_STALE');
    const selected = payload.selected;
    if (!Array.isArray(selected) || !selected.length || selected.length > 32 || new Set(selected).size !== selected.length || selected.some(id => typeof id !== 'string')) throw bad('RECIPE_SELECTION');
    if (typeof payload.title !== 'string' || !payload.title.trim() || payload.title.length > 80 || typeof payload.description !== 'string' || payload.description.length > 400) throw bad('RECIPE_INPUT');
    if (channel === 'template:recipe-slots') {
      // Propose replaceable slots without saving: the person reviews them first.
      const base = await extractRecipe({ film, projectPath: root, selected, title: payload.title.trim(), description: payload.description.trim(), readLocal: projectReader(root) });
      const draft = suggestFromRecipe(base, { title: payload.title.trim(), description: payload.description.trim() });
      return { slots: draft.recipe.slots, sections: draft.sections, notRecoverable: draft.notRecoverable };
    }
    // Lock this token while reading; a pre-write failure is safe to retry, but a
    // store failure may have committed and must never silently create a duplicate.
    expected.saving = true;
    let recipe;
    try {
      const base = await extractRecipe({ film, projectPath: root, selected, title: payload.title.trim(), description: payload.description.trim(),
        readLocal: projectReader(root), brand: payload.includeBrand === true ? await readProjectBrand(root) : null, bgm: await selectedBgm(film, root, payload) });
      const draft = suggestFromRecipe(base, { title: payload.title.trim(), description: payload.description.trim() });
      recipe = { ...draft.recipe, [RECIPE_ASSET_BYTES]: base[RECIPE_ASSET_BYTES] };
    } catch (error) {
      expected.saving = false;
      throw error;
    }
    pending.delete(payload.previewToken);
    await store.save(recipe);
    return { id: recipe.id, scenes: recipe.scenes.length, assets: recipe.assets.length, slots: recipe.slots.length };
  };
}
