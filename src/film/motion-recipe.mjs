// A .motion package we could read becomes an editable template: its declared
// parameters become slots, its declared assets become media slots. We rebuild a
// plain, honest layout from trusted primitives — we never reconstruct the
// package's own code, and the result says so.
import { sanitizeRecipeScene } from './recipe-html.mjs';
import { normalizeRecipe, RECIPE_ASSET_BYTES, RECIPE_VERSION_SLOTS } from './template-recipe.mjs';

const bad = code => Object.assign(new Error(code), { code });
const ELEMENT_ID = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const MEDIA_EXT = { image: /^(png|jpg|jpeg|webp|gif)$/, video: /^(mp4|mov|webm|m4v)$/, audio: /^(mp3|wav|flac|ogg|m4a)$/ };
const slug = (value, fallback) => {
  const cleaned = String(value ?? '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  return /^[a-z][a-z0-9-]{2,63}$/.test(cleaned) ? cleaned.slice(0, 60) : fallback;
};
const escape = text => String(text ?? '').replace(/[<>&"]/g, '');

/** One package → one normalised recipe v2 that compiles into a real project. */
export function motionToRecipe(pkg, files, { title } = {}) {
  if (!pkg || typeof pkg !== 'object' || !Array.isArray(pkg.params) || !Array.isArray(pkg.assets)) throw bad('MOTION_MANIFEST_INVALID');
  if (pkg.fidelity === 'L4') throw bad('MOTION_NOT_EDITABLE');
  const source = new Map(files ?? []);
  // Assets are addressed by content, exactly as the rest of the recipe system
  // does: the name inside the package is never used as a path.
  const assets = [];
  const bytes = new Map();
  const assetBySource = new Map();
  for (const asset of pkg.assets) {
    const ext = String(asset.path).split('.').pop().toLowerCase().replace(/^jpeg$/, 'jpg');
    if (!MEDIA_EXT[asset.kind]?.test(ext)) throw bad('MOTION_ASSET_UNSUPPORTED');
    const body = source.get(asset.path);
    if (!Buffer.isBuffer(body) || body.length !== asset.bytes) throw bad('MOTION_ASSET_MISSING');
    const path = `assets/${asset.sha256}.${ext}`;
    const normalized = { path, sha256: asset.sha256, bytes: asset.bytes, kind: asset.kind };
    if (!bytes.has(path)) assets.push(normalized);
    bytes.set(path, body);
    assetBySource.set(asset.path, normalized);
  }
  const canvas = pkg.canvas ? { ...pkg.canvas } : { w: 1920, h: 1080, ratio: '16:9' };
  const durationMs = Number.isFinite(pkg.durationMs) && pkg.durationMs >= 1000 ? pkg.durationMs : 6000;
  const textParams = pkg.params.filter(param => param.kind === 'text').slice(0, 8);
  const mediaParams = pkg.params.filter(param => param.kind !== 'text');
  const perScene = Math.max(1, Math.round((durationMs / 1000 / (1 + mediaParams.length)) * 1000) / 1000);
  const element = (param, index) => (ELEMENT_ID.test(param.id) ? param.id : `media-${index + 1}`);

  const lines = textParams.map((param, index) => `<p data-element-id="${element(param, index)}">${escape(param.defaultText || param.label || param.id)}</p>`).join('');
  const opening = sanitizeRecipeScene(
    `<body><main><section><h1 data-element-id="package-title">${escape(title ?? pkg.title)}</h1><p data-element-id="package-desc">${escape(pkg.description)}</p>${lines}</section></main></body>`,
    { prefix: 'shot-01' },
  );
  // The sanitizer deliberately anonymizes extracted source copy. Only the
  // adapter's already-reviewed defaults may replace those generic placeholders.
  textParams.forEach((param, index) => {
    if (typeof param.defaultText === 'string') opening.labels[element(param, index)] = escape(param.defaultText || param.label || param.id).slice(0, 300);
  });
  const scenes = [{ id: 'shot-01', title: '开场', duration: perScene, html: opening.html, labels: opening.labels, assets: opening.assets }];

  mediaParams.forEach((param, index) => {
    const asset = param.assetPath ? assetBySource.get(param.assetPath) : assets.find(item => item.kind === param.kind);
    if (asset?.kind !== param.kind) throw bad('MOTION_ASSET_MISSING');
    const id = `shot-${String(index + 2).padStart(2, '0')}`;
    const name = element(param, index);
    const body = param.kind === 'audio'
      ? `<body><main><section><h2 data-element-id="${name}-label">${escape(param.label || param.id)}</h2><audio data-element-id="${name}" src="${asset.path}"></audio></section></main></body>`
      : `<body><main><figure><${param.kind === 'video' ? 'video' : 'img'} data-element-id="${name}" src="${asset.path}"></${param.kind === 'video' ? 'video' : 'img'}></figure></main></body>`;
    const scene = sanitizeRecipeScene(body, { prefix: id });
    scenes.push({ id, title: escape(param.label || param.id).slice(0, 80) || '素材', duration: perScene, html: scene.html, labels: scene.labels, assets: scene.assets });
  });

  const slots = [];
  textParams.forEach((param, index) => {
    // The opening scene's own texts are slots too: the title is a fixed label,
    // every declared parameter stays editable.
    slots.push({ id: slug(param.id, `text-${index + 1}`), kind: 'text', label: escape(param.label || param.id).slice(0, 40), elementId: element(param, index), required: param.required === true });
  });
  mediaParams.forEach((param, index) => {
    slots.push({ id: slug(param.id, `media-${index + 1}`), kind: param.kind, label: escape(param.label || param.id).slice(0, 40),
      elementId: element(param, index), sceneId: `shot-${String(index + 2).padStart(2, '0')}`, required: param.required === true });
  });

  const recipe = normalizeRecipe({
    version: RECIPE_VERSION_SLOTS,
    id: slug(`motion-${pkg.id}`, 'motion-import'),
    title: escape(title ?? pkg.title).trim().slice(0, 80) || '导入的模板',
    description: (escape(pkg.description) || `导入自 .motion（${pkg.sourceId ?? pkg.id}）`).slice(0, 400),
    canvas,
    scenes,
    assets,
    slots,
    source: { kind: 'motion', id: pkg.sourceId ?? pkg.id, fidelity: pkg.fidelity, license: pkg.license },
  });
  return { ...recipe, fidelity: pkg.fidelity, notRecoverable: [...(pkg.notRecoverable ?? [])], [RECIPE_ASSET_BYTES]: bytes };
}
