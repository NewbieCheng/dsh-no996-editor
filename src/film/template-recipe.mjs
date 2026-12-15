import { createHash } from 'node:crypto';
import { isAbsolute, posix } from 'node:path';
import { clipSpan, kindOf } from '../../vendor/film-doc.mjs';
import { escapeHtml, page, shotWall } from '../../packages/no996-scene-kit/src/index.mjs';
import { sanitizeRecipeCss, sanitizeRecipeScene, validateRecipeScene } from './recipe-html.mjs';
import { brandForScene, isBrandPresentationClip } from './project-brand.mjs';

export const RECIPE_FILE = 'recipe.json';
export const RECIPE_VERSION = 1;
/** Version 2 adds optional replaceable slots; a v1 recipe stays valid and usable. */
export const RECIPE_VERSION_SLOTS = 2;
export const SLOT_KINDS = Object.freeze(['text', 'image', 'video', 'audio']);
const MEDIA_EXT = { image: new Set(['png', 'jpg', 'webp', 'gif']), video: new Set(['mp4', 'mov', 'webm', 'm4v']), audio: new Set(['mp3', 'wav', 'flac', 'ogg', 'm4a']) };
export const RECIPE_ASSET_BYTES = Symbol('recipeAssetBytes');
/** Runtime template sources kept beside a recipe so an agent can read and edit them. */
export const RECIPE_SOURCE_FILES = Symbol('recipeSourceFiles');
/** Files under `source/` a package may carry; anything else is refused. */
export const RECIPE_SOURCE_ROOT = 'source/';
export const RECIPE_SOURCE_LIMITS = Object.freeze({ files: 400, fileBytes: 4 * 1024 * 1024, totalBytes: 64 * 1024 * 1024 });
const ID = /^[a-z][a-z0-9-]{2,63}$/;
const EXT = new Set(['png', 'jpg', 'webp', 'gif', 'mp3', 'wav', 'flac', 'ogg', 'mp4', 'mov', 'webm', 'm4v', 'm4a']);
const bad = code => Object.assign(new Error(code), { code });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const localPath = value => typeof value === 'string' && value.length < 300 && !value.startsWith('/') && !/^[A-Za-z]:/.test(value) && !value.includes('\\') && !value.includes('\0') && !value.split('/').includes('..');

/** A slot says what a person may replace; it never carries the replacement. */
function normalizeSlots(input, scenes) {
  if (!Array.isArray(input) || input.length > 2048) throw bad('RECIPE_SLOT_INPUT');
  const seen = new Set();
  const labelled = new Set(scenes.flatMap(scene => Object.keys(scene.labels)));
  const byScene = new Map(scenes.map(scene => [scene.id, scene]));
  return input.map(slot => {
    if (!slot || typeof slot !== 'object' || !/^[a-z][a-z0-9-]{2,63}$/.test(slot.id) || seen.has(slot.id)) throw bad('RECIPE_SLOT_INPUT');
    seen.add(slot.id);
    const kind = slot.kind;
    if (!SLOT_KINDS.includes(kind)) throw bad('RECIPE_SLOT_INPUT');
    if (typeof slot.label !== 'string' || !slot.label.trim() || slot.label.length > 40) throw bad('RECIPE_SLOT_INPUT');
    if (typeof slot.elementId !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(slot.elementId)) throw bad('RECIPE_SLOT_INPUT');
    const output = { id: slot.id, kind, label: slot.label.trim(), elementId: slot.elementId, required: slot.required === true };
    if (kind === 'text') {
      if (slot.sceneId !== undefined) {
        const scene = byScene.get(slot.sceneId);
        if (!scene || !Object.hasOwn(scene.labels, slot.elementId)) throw bad('RECIPE_SLOT_TARGET');
        output.sceneId = scene.id;
      } else if (!labelled.has(slot.elementId)) throw bad('RECIPE_SLOT_TARGET');
      return output;
    }
    const scene = typeof slot.sceneId === 'string' ? byScene.get(slot.sceneId) : undefined;
    // A media slot must point at media: an h1 that merely shares the id is a
    // mistaken declaration, not a replaceable picture.
    if (!scene || !new RegExp(`<(?:img|video|audio|source)\\b[^>]*data-element-id=["']${output.elementId}["']`).test(scene.html)) throw bad('RECIPE_SLOT_TARGET');
    output.sceneId = scene.id;
    if (slot.ratio !== undefined) {
      if (!['9:16', '16:9', '1:1', 'any'].includes(slot.ratio)) throw bad('RECIPE_SLOT_INPUT');
      output.ratio = slot.ratio;
    }
    if (slot.placeholder !== undefined) {
      if (typeof slot.placeholder !== 'string' || typeof slot.placeholder !== 'string' || !localPath(slot.placeholder)) throw bad('RECIPE_SLOT_INPUT');
      output.placeholder = slot.placeholder;
    }
    return output;
  });
}

export function normalizeRecipe(input) {
  const version = input?.version;
  if (!input || (version !== RECIPE_VERSION && version !== RECIPE_VERSION_SLOTS) || !ID.test(input.id) || typeof input.title !== 'string' || !input.title.trim() || input.title.length > 80 ||
    typeof input.description !== 'string' || input.description.length > 400 || !Array.isArray(input.scenes) || !input.scenes.length || input.scenes.length > 64 ||
    !Number.isInteger(input.canvas?.w) || !Number.isInteger(input.canvas?.h) || input.canvas.w < 16 || input.canvas.h < 16 || input.canvas.w > 8192 || input.canvas.h > 8192 ||
    !['9:16', '16:9', '1:1'].includes(input.canvas.ratio) || !Array.isArray(input.assets) || input.assets.length > 512 ||
    (input.canvas.ratio === '9:16' && input.canvas.h <= input.canvas.w) || (input.canvas.ratio === '16:9' && input.canvas.w <= input.canvas.h) ||
    (input.canvas.ratio === '1:1' && input.canvas.w !== input.canvas.h)) throw bad('RECIPE_INPUT');
  const seen = new Set();
  const scenes = input.scenes.map((scene, index) => {
    if (!scene || !ID.test(scene.id) || seen.has(scene.id) || typeof scene.title !== 'string' || scene.title.length > 80 ||
      !Number.isFinite(scene.duration) || scene.duration < 0.3 || scene.duration > 600 || typeof scene.html !== 'string') throw bad('RECIPE_INPUT');
    seen.add(scene.id);
    const checked = validateRecipeScene(scene);
    return { id: scene.id, title: scene.title, duration: Math.round(scene.duration * 1000) / 1000,
      html: checked.html, labels: { ...scene.labels }, assets: { ...scene.assets } };
  });
  const assets = input.assets.map(asset => {
    const ext = asset?.path?.split('.').pop()?.toLowerCase();
    if (!asset || !localPath(asset.path) || !asset.path.startsWith('assets/') || !EXT.has(ext) || !/^[a-f0-9]{64}$/.test(asset.sha256) || asset.bytes < 1 || asset.bytes > 32 * 1024 * 1024 ||
      !['image', 'audio', 'video'].includes(asset.kind) ||
      (asset.kind === 'image' && !MEDIA_EXT.image.has(ext)) || (asset.kind === 'audio' && !MEDIA_EXT.audio.has(ext)) || (asset.kind === 'video' && !MEDIA_EXT.video.has(ext))) throw bad('RECIPE_INPUT');
    return { path: asset.path, sha256: asset.sha256, bytes: asset.bytes, kind: asset.kind };
  });
  if (new Set(assets.map(asset => asset.path)).size !== assets.length) throw bad('RECIPE_INPUT');
  const paths = new Set(assets.map(asset => asset.path));
  for (const scene of scenes) for (const path of Object.values(scene.assets)) if (!paths.has(path)) throw bad('RECIPE_INPUT');
  const slots = version === RECIPE_VERSION_SLOTS ? normalizeSlots(input.slots ?? [], scenes) : undefined;
  const output = { version, id: input.id, title: input.title.trim(), description: input.description.trim(), canvas: { ...input.canvas }, scenes, assets };
  if (slots) output.slots = slots;
  if (input.bgm) {
    const b = input.bgm;
    if (!assets.some(asset => asset.path === b.path && asset.kind === 'audio') || !Number.isFinite(b.volume) || b.volume < 0 || b.volume > 1 || !Number.isFinite(b.duration) || b.duration <= 0 || b.duration > 86400 || !Array.isArray(b.beats) || b.beats.length > 10000 || b.beats.some(t => !Number.isFinite(t) || t < 0)) throw bad('RECIPE_INPUT');
    output.bgm = { path: b.path, volume: b.volume, duration: b.duration, beats: [...b.beats] };
  }
  if (input.captions !== undefined) {
    const cues = input.captions;
    const total = Math.round(scenes.reduce((sum, scene) => sum + scene.duration, 0) * 1000);
    if (version !== RECIPE_VERSION_SLOTS || !Array.isArray(cues) || cues.length > 1000) throw bad('RECIPE_CAPTION_INPUT');
    let previousEnd = 0;
    output.captions = cues.map(cue => {
      if (!Number.isInteger(cue?.startMs) || !Number.isInteger(cue?.endMs) || cue.startMs < previousEnd || cue.endMs <= cue.startMs || cue.endMs > total ||
          typeof cue.text !== 'string' || !cue.text.trim() || cue.text.length > 500 || /[\u0000-\u0009\u000b-\u001f]/u.test(cue.text)) throw bad('RECIPE_CAPTION_INPUT');
      previousEnd = cue.endMs;
      return { startMs: cue.startMs, endMs: cue.endMs, text: cue.text.trim().split('\n').map(line => line.trim()).filter(Boolean).join('\n') };
    });
  }
  // Where a template came from, and how much of it we could honour. Optional so
  // every existing recipe keeps its exact shape.
  if (input.source !== undefined && input.source !== null) {
    const s = input.source;
    if (typeof s !== 'object' || Array.isArray(s) || !['motion', 'project', 'video', 'market'].includes(s.kind)) throw bad('RECIPE_INPUT');
    const license = s.license && typeof s.license === 'object'
      ? { code: String(s.license.code ?? '').slice(0, 80), assets: String(s.license.assets ?? '').slice(0, 80) } : null;
    output.source = {
      kind: s.kind,
      ...(typeof s.id === 'string' && s.id ? { id: s.id.slice(0, 80) } : {}),
      ...(typeof s.fidelity === 'string' && ['L1', 'L2', 'L3', 'L4'].includes(s.fidelity) ? { fidelity: s.fidelity } : {}),
      ...(license && (license.code || license.assets) ? { license } : {}),
    };
  }
  if (input.brand?.enabled) {
    if (typeof input.brand.name !== 'string' || input.brand.name.length > 80 || !['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(input.brand.placement) ||
      (input.brand.logo !== null && !paths.has(input.brand.logo))) throw bad('RECIPE_INPUT');
    output.brand = { enabled: true, name: input.brand.name, placement: input.brand.placement, logo: input.brand.logo };
  }
  return output;
}

/** Extract only selected page clips and their direct local raster dependencies.
 * The caller supplies verified project-local reads; no directory walk occurs. */
export async function extractRecipe({ film, projectPath, selected, title, description = '', readLocal, brand = null, bgm = null }) {
  if (!film?.doc || !Array.isArray(selected) || !selected.length || selected.length > 32 || typeof readLocal !== 'function') throw bad('RECIPE_INPUT');
  const allowed = new Set(selected);
  const clips = film.doc.tracks.flatMap(track => track.clips).filter(clip => allowed.has(clip.id) && !isBrandPresentationClip(clip));
  if (clips.length !== allowed.size) throw bad('RECIPE_SELECTION');
  const assets = new Map();
  const addAsset = async (source, kind) => {
    if (!localPath(source)) throw bad('RECIPE_ASSET');
    const bytes = await readLocal(source);
    if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > 32 * 1024 * 1024) throw bad('RECIPE_ASSET');
    const sha256 = hash(bytes);
    const ext = source.split(/[?#]/)[0].split('.').pop()?.toLowerCase();
    if (!EXT.has(ext)) throw bad('RECIPE_ASSET');
    const path = `assets/${sha256}.${ext}`;
    assets.set(path, { path, sha256, bytes, kind });
    return path;
  };
  const scenes = [];
  for (const clip of clips) {
    if (kindOf(clip) !== 'page') throw bad('RECIPE_KIND');
    const source = clip.src.split('#')[0];
    if (!localPath(source) || !source.toLowerCase().endsWith('.html')) throw bad('RECIPE_ASSET');
    const raw = await readLocal(source);
    let document = raw.toString('utf8');
    const base = source.includes('/') ? source.slice(0, source.lastIndexOf('/') + 1) : '';
    const styles = [];
    const cssAssets = new Map();
    for (const match of document.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi)) {
      const ref = match[1];
      if (typeof ref !== 'string' || isAbsolute(ref) || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(ref) || ref.includes('\\') || ref.includes('\0') || !/\.css(?:[?#]|$)/i.test(ref)) throw bad('RECIPE_ASSET');
      const cssPath = posix.normalize(`${base}${ref}`);
      if (!localPath(cssPath)) throw bad('RECIPE_ASSET');
      const cssBase = cssPath.includes('/') ? cssPath.slice(0, cssPath.lastIndexOf('/') + 1) : '';
      const css = (await readLocal(cssPath)).toString('utf8');
      const resolve = image => {
        const normalized = posix.normalize(`${cssBase}${image}`);
        if (!localPath(normalized)) throw bad('RECIPE_ASSET');
        if (!cssAssets.has(normalized)) cssAssets.set(normalized, `assets/css-${cssAssets.size}.${normalized.split('.').pop().toLowerCase()}`);
        return cssAssets.get(normalized);
      };
      styles.push(sanitizeRecipeCss(css, resolve));
    }
    for (const [path, target] of cssAssets) {
      const hashed = await addAsset(path, 'image');
      for (let i = 0; i < styles.length; i++) styles[i] = styles[i].replaceAll(target, hashed);
    }
    if (styles.length) document = document.replace(/<body\b[^>]*>/i, body => `${body}\n<style>${styles.join('\n')}</style>`);
    const safe = sanitizeRecipeScene(document, { prefix: clip.id });
    if (!safe.html.trimStart().startsWith('<')) throw bad('RECIPE_KIND');
    const remap = {};
    for (const [original, target] of Object.entries(safe.assets)) remap[target] = original === target ? target : await addAsset(posix.normalize(`${base}${original}`), 'image');
    let html = safe.html;
    const sceneAssets = {};
    for (const [original, target] of Object.entries(safe.assets)) {
      html = html.replaceAll(target, remap[target]);
      sceneAssets[remap[target]] = remap[target];
    }
    const duration = clipSpan(clip).length;
    scenes.push({ id: clip.id, title: clip.title || clip.id, duration, html, labels: safe.labels, assets: sceneAssets });
  }
  const ratio = film.doc.stage.h > film.doc.stage.w ? '9:16' : film.doc.stage.w > film.doc.stage.h ? '16:9' : '1:1';
  const recipe = { version: RECIPE_VERSION, id: 'local-recipe', title, description, canvas: { w: film.doc.stage.w, h: film.doc.stage.h, ratio }, scenes, assets: [] };
  if (bgm?.path) recipe.bgm = { path: await addAsset(bgm.path, 'audio'), volume: Math.max(0, Math.min(1, Number(bgm.volume) || 0)), duration: Number(bgm.duration), beats: Array.isArray(bgm.beats) ? bgm.beats : [] };
  const visibleBrand = brandForScene(brand);
  if (visibleBrand) {
    const logo = visibleBrand.logo ? await addAsset(visibleBrand.logo, 'image') : null;
    recipe.brand = { enabled: true, name: visibleBrand.name, placement: visibleBrand.placement, logo };
  }
  // `bytes` here is the file body; the recipe keeps its size, never the Buffer.
  recipe.assets = [...assets.values()].map(({ bytes, ...meta }) => ({ ...meta, bytes: bytes.length }));
  const normalized = normalizeRecipe(recipe);
  const result = { ...normalized, id: `local-${hash(Buffer.from(JSON.stringify(normalized))).slice(0, 12)}` };
  Object.defineProperty(result, RECIPE_ASSET_BYTES, { value: new Map([...assets].map(([path, asset]) => [path, asset.bytes])) });
  return result;
}

function fillLabels(html, labels) {
  return html.replace(/\{\{([A-Za-z][A-Za-z0-9_-]*)\}\}/g, (_, id) => escapeHtml(labels[id] ?? `{{${id}}}`));
}

// Serialized into generated pages. OpenFilm steers video seeks while playing,
// holds them when paused, and waits for the decoded frame during exact renders.
// Never run an independent media clock inside the scene iframe.
function installRecipeClock(width, height, duration) {
  const videos = [...document.querySelectorAll('video')];
  const metadata = videos.map(video => {
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    if (video.readyState >= 1 || video.error) return;
    return new Promise(resolve => {
      const done = () => {
        clearTimeout(timer);
        video.removeEventListener('loadedmetadata', done);
        video.removeEventListener('error', done);
        resolve();
      };
      const timer = setTimeout(done, 3000);
      video.addEventListener('loadedmetadata', done);
      video.addEventListener('error', done);
    });
  });
  window.film = {
    width, height, duration, ready: Promise.all([document.fonts?.ready, ...metadata]),
    frame(t) {
      if (!Number.isFinite(t)) return;
      for (const video of videos) {
        if (video.readyState < 1 || video.error) continue;
        const last = Number.isFinite(video.duration) ? Math.max(0, video.duration - 0.001) : duration;
        // Even repeated times are handed to the host: it owns play/pause and
        // must see a seek when the editor changes from rolling to a still frame.
        video.currentTime = Math.min(last, Math.max(0, t));
      }
    },
  };
}

const cueTime = ms => [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60].map(value => String(value).padStart(2, '0')).join(':') + `.${String(ms % 1000).padStart(3, '0')}`;

export function recipeProjectFiles(recipe, { motionRuntime, title } = {}) {
  const safe = normalizeRecipe(recipe);
  if (typeof motionRuntime !== 'string' || motionRuntime.length > 100_000) throw bad('RECIPE_INPUT');
  const files = new Map([['assets/motion.js', motionRuntime]]);
  for (const asset of safe.assets) files.set(asset.path, null); // Filled by the library/store, never by imported paths.
  const wall = safe.scenes.map(scene => ({ id: scene.id, title: scene.title, start: 0, duration: scene.duration }));
  let cursor = 0;
  for (const scene of wall) { scene.start = cursor; cursor += scene.duration; }
  const sceneAudio = [];
  for (const [index, scene] of safe.scenes.entries()) {
    let audioLane = 0;
    const visual = scene.html.replace(/<audio\b([^>]*)>[\s\S]*?<\/audio>/g, (tag, attrs) => {
      const path = /\ssrc="(assets\/[a-f0-9]{64}\.[a-z0-9]+)"/.exec(attrs)?.[1];
      if (!path || !Object.hasOwn(scene.assets, path)) throw bad('RECIPE_ASSET');
      const lane = audioLane++;
      (sceneAudio[lane] ??= []).push({ src: path, at: wall[index].start, duration: scene.duration });
      return '';
    });
    // Recipes name files from the project root, but playback resolves URLs
    // from pages/<shot>.html. Rebase only validated asset references, before
    // filling user copy; keep the stored recipe and slot values canonical.
    const fromPage = (_match, prefix, path, suffix) => Object.hasOwn(scene.assets, path) ? `${prefix}../${path}${suffix}` : _match;
    const html = visual
      .replace(/(\s(?:src|poster)=")(assets\/[a-f0-9]{64}\.[a-z0-9]+)(")/g, fromPage)
      .replace(/(url\((?:"|&quot;))(assets\/[a-f0-9]{64}\.[a-z0-9]+)((?:"|&quot;)\))/g, fromPage);
    const source = fillLabels(html, scene.labels);
    // A plain video and sibling text is a common fallback export. Keep words
    // on the canvas as real HTML; do not restyle a converter's authored layout.
    const plainVideo = /^<main><video\b/.test(html) && !/<style\b|\sstyle=/.test(html) && (html.match(/<video\b/g) ?? []).length === 1;
    const style = plainVideo ? 'body{margin:0}[data-recipe-scene]>main{position:relative;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:0.4em;padding:4vw;box-sizing:border-box;width:100vw;height:100vh;color:white;font:2.5vw sans-serif;text-shadow:0 2px 6px black}[data-recipe-scene]>main>video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}[data-recipe-scene]>main>:not(video){position:relative;z-index:1;margin:0;max-width:100%}' : '';
    files.set(`pages/${scene.id}.html`, page({ title: scene.title, size: [safe.canvas.w, safe.canvas.h], scripts: ['../assets/motion.js'], style,
      body: `<main data-recipe-scene="${scene.id}">${source}</main>`,
      script: `(${installRecipeClock.toString()})(${safe.canvas.w},${safe.canvas.h},${scene.duration});` }));
  }
  const audio = sceneAudio.map((clips, i) => ({ id: `scene-audio-${i + 1}`, title: `镜头音频 ${i + 1}`, clips }));
  if (safe.bgm) audio.push({ id: 'bgm', title: '背景音乐', clips: [{ src: safe.bgm.path, at: 0, duration: Math.min(cursor, safe.bgm.duration), volume: safe.bgm.volume }] });
  let timeline = shotWall({ title: title || safe.title, size: [safe.canvas.w, safe.canvas.h], shots: wall, audioTracks: audio, sectionTitle: `${safe.title} · 配方` });
  if (safe.captions?.length) {
    files.set('captions/recipe.vtt', `WEBVTT\n\n${safe.captions.map(cue => `${cueTime(cue.startMs)} --> ${cueTime(cue.endMs)}\n${escapeHtml(cue.text)}\n`).join('\n')}`);
    // OpenFilm paints track 0 on top. A subtitle track below an opaque shot is invisible.
    timeline = timeline.replace('<body>', '<body>\n  <section id="recipe-captions" title="字幕"><track kind="subtitles" src="captions/recipe.vtt"></section>');
  }
  files.set('film.html', timeline);
  files.set('.film/recipe.json', `${JSON.stringify(safe, null, 2)}\n`);
  if (safe.bgm) files.set('.film/rhythm.json', `${JSON.stringify({ version: 1, source: safe.bgm.path, analysis: { beats: safe.bgm.beats.map(t => t * 1000) } }, null, 2)}\n`);
  return files;
}

/** Values a person supplies for a template's slots. Text fills the scene's
 * label; media swaps the element's source for a project-relative asset the
 * caller already imported. Nothing here writes, signs or fetches anything. */
export function applySlotValues(recipe, values = {}) {
  const safe = normalizeRecipe(recipe);
  const slots = safe.slots ?? [];
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw bad('RECIPE_SLOT_INPUT');
  const known = new Set(slots.map(slot => slot.id));
  for (const id of Object.keys(values)) if (!known.has(id)) throw bad('RECIPE_SLOT_INPUT');
  const scenes = safe.scenes.map(scene => ({ ...scene, labels: { ...scene.labels }, html: scene.html }));
  const byId = new Map(scenes.map(scene => [scene.id, scene]));
  for (const slot of slots) {
    const value = values[slot.id];
    if (value === undefined || value === null || value === '') {
      if (slot.required) throw bad('RECIPE_SLOT_REQUIRED');
      continue;
    }
    if (slot.kind === 'text') {
      if (typeof value !== 'string' || value.length > 400) throw bad('RECIPE_SLOT_INPUT');
      for (const scene of scenes) if ((!slot.sceneId || scene.id === slot.sceneId) && Object.hasOwn(scene.labels, slot.elementId)) scene.labels[slot.elementId] = value;
      continue;
    }
    const media = typeof value === 'string' ? { path: value } : value;
    const target = media?.path;
    if (typeof target !== 'string' || !localPath(target) || !target.startsWith('assets/')) throw bad('RECIPE_SLOT_INPUT');
    const ext = target.split('.').pop()?.toLowerCase();
    if (!MEDIA_EXT[slot.kind]?.has(ext)) throw bad('RECIPE_SLOT_INPUT');
    const scene = byId.get(slot.sceneId);
    const pattern = new RegExp(`<(?:img|video|audio|source)\\b[^>]*data-element-id=["']${slot.elementId}["'][^>]*>`, 'i');
    if (!pattern.test(scene.html)) throw bad('RECIPE_SLOT_TARGET');
    scene.html = scene.html.replace(pattern, tag => tag.replace(/\bsrc=["'][^"']*["']/i, `src="${target}"`));
    // The compiled project must be self-contained: the replacement asset has to
    // travel with the recipe, not merely be named in an element's src.
    if (!media.sha256 || !/^[a-f0-9]{64}$/.test(media.sha256) || !Number.isInteger(media.bytes) || media.bytes < 1 || media.bytes > 32 * 1024 * 1024) throw bad('RECIPE_SLOT_ASSET');
    const entry = { path: target, sha256: media.sha256, bytes: media.bytes, kind: slot.kind };
    const existing = safe.assets.find(asset => asset.path === target);
    if (existing && (existing.sha256 !== entry.sha256 || existing.kind !== entry.kind)) throw bad('RECIPE_SLOT_ASSET');
    if (!existing) safe.assets.push(entry);
    scene.assets[target] = target;
  }
  return { ...safe, scenes };
}

/** Share is a separate, private-by-default projection of the same data recipe. */
export function shareRecipe(recipe, { includeBrand = false, includeBgm = false } = {}) {
  const safe = normalizeRecipe(recipe);
  if (!includeBrand) delete safe.brand;
  if (!includeBgm) delete safe.bgm;
  const used = new Set(safe.scenes.flatMap(scene => Object.values(scene.assets)));
  if (safe.bgm) used.add(safe.bgm.path);
  if (safe.brand?.logo) used.add(safe.brand.logo);
  safe.assets = safe.assets.filter(asset => used.has(asset.path));
  return safe;
}
