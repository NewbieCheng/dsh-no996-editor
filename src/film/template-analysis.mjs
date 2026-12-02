// Turning a person's own film into a template, deterministically and without
// trusting any analysis result. A saved project keeps real structure; a finished
// video yields a *labelled reconstruction* whose sections say what was observed
// and what was only inferred. Nothing here writes, fetches, signs or executes.
import { sanitizeRecipeScene } from './recipe-html.mjs';
import { RECIPE_VERSION_SLOTS, normalizeRecipe } from './template-recipe.mjs';

const bad = code => Object.assign(new Error(code), { code });

/** Product limits, checked by the Host before any analysis runs. */
export const ANALYSIS_LIMITS = Object.freeze({
  maxVideoBytes: 500 * 1024 * 1024,
  maxVideoMs: 5 * 60 * 1000,
  maxSections: 12,
  maxSlots: 32,
  maxFrames: 12,
});

const ROLES = new Set(['hook', 'body', 'close']);
const DRAFT_SOURCES = new Set(['project', 'video']);

/** Reject an input that would make analysis expensive before it starts. */
export function checkVideoLimits({ bytes, durationMs } = {}) {
  if (Number.isFinite(bytes) && bytes > ANALYSIS_LIMITS.maxVideoBytes) throw bad('RECIPE_VIDEO_TOO_LARGE');
  if (Number.isFinite(durationMs) && durationMs > ANALYSIS_LIMITS.maxVideoMs) throw bad('RECIPE_VIDEO_TOO_LONG');
  if (Number.isFinite(bytes) && bytes < 1) throw bad('RECIPE_VIDEO_EMPTY');
  if (Number.isFinite(durationMs) && durationMs < 1) throw bad('RECIPE_VIDEO_EMPTY');
}

const slug = (value, fallback) => {
  const cleaned = String(value ?? '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  return /^[a-z][a-z0-9-]{2,63}$/.test(cleaned) ? cleaned.slice(0, 60) : fallback;
};

/** Element ids a scene actually exposes, read from canonical recipe HTML. */
function elementsOf(scene) {
  const text = Object.keys(scene.labels ?? {});
  const media = [];
  const pattern = /<(img|video|audio)\b[^>]*data-element-id=["']([A-Za-z][A-Za-z0-9_-]{0,63})["']/gi;
  for (const match of scene.html.matchAll(pattern)) {
    media.push({ elementId: match[2], tag: match[1].toLowerCase(), kind: match[1].toLowerCase() === 'video' ? 'video' : match[1].toLowerCase() === 'audio' ? 'audio' : 'image' });
  }
  return { text, media };
}

const labelFor = (elementId, name) => (typeof name === 'string' && name.trim() ? name.trim().slice(0, 40) : elementId.replace(/[-_]+/g, ' ').slice(0, 40) || '可替换内容');

/** Slots for a recipe already extracted from a saved project. Only what the
 * canonical HTML proves is offered; no guessing at hidden layers. */
export function slotsOfRecipe(recipe, { naming = {} } = {}) {
  const slots = [];
  const seen = new Set();
  for (const scene of recipe.scenes) {
    const { text, media } = elementsOf(scene);
    for (const elementId of text) {
      const id = slug(naming[elementId] ?? elementId, `slot-${slots.length + 1}`);
      if (seen.has(id)) continue;
      seen.add(id);
      slots.push({ id, kind: 'text', label: labelFor(elementId, naming[elementId]), elementId, required: false });
    }
    for (const item of media) {
      const id = slug(naming[item.elementId] ?? item.elementId, `slot-${slots.length + 1}`);
      if (seen.has(id)) continue;
      seen.add(id);
      slots.push({ id, kind: item.kind, label: labelFor(item.elementId, naming[item.elementId]), elementId: item.elementId, sceneId: scene.id, required: false });
    }
  }
  if (slots.length > ANALYSIS_LIMITS.maxSlots) throw bad('RECIPE_TOO_MANY_SLOTS');
  return slots;
}

/** A saved project: real scenes keep their structure; slots come from the HTML. */
export function suggestFromRecipe(recipe, { title, description, naming } = {}) {
  const base = normalizeRecipe(recipe);
  const slots = slotsOfRecipe(base, { naming });
  const scenes = base.scenes.map((scene, index) => ({
    id: scene.id,
    role: index === 0 ? 'hook' : index === base.scenes.length - 1 && base.scenes.length > 1 ? 'close' : 'body',
    sourceRangeMs: null,
    basis: 'observed',
    durationMs: Math.round(scene.duration * 1000),
  }));
  const draft = {
    kind: 'project',
    title: (title ?? base.title).trim().slice(0, 80),
    description: (description ?? base.description ?? '').slice(0, 400),
    canvas: { ...base.canvas },
    sections: scenes,
    recipe: { ...base, version: RECIPE_VERSION_SLOTS, slots },
    notRecoverable: [],
    observations: [],
  };
  return normalizeDraft(draft);
}

// Authored, trusted page shapes for the video route. Visible copy is always a
// placeholder; the sanitizer decides the canonical output.
const LAYOUTS = {
  hook: () => '<main><section><h1 data-element-id="headline">开场标题</h1><p data-element-id="subline">一句副标题</p></section></main>',
  body: () => '<main><section><h2 data-element-id="section-title">小节标题</h2><p data-element-id="section-copy">小节说明</p></section></main>',
  close: () => '<main><section><h2 data-element-id="cta">片尾行动提示</h2></section></main>',
};

/** A finished video: cuts suggest sections; the reconstruction is built from
 * trusted primitives and says so, rather than pretending to be the original. */
export function suggestFromVideo({ title, description = '', durationMs, width = 1920, height = 1080, cuts = [], transcript = [], naming = {} } = {}) {
  if (!Number.isFinite(durationMs) || durationMs < 1) throw bad('RECIPE_VIDEO_EMPTY');
  checkVideoLimits({ durationMs });
  const ratio = height > width ? '9:16' : width > height ? '16:9' : '1:1';
  if (!['9:16', '16:9', '1:1'].includes(ratio) || width < 16 || height < 16) throw bad('RECIPE_CANVAS');
  const marks = [...new Set([0, ...cuts.filter(ms => Number.isFinite(ms) && ms > 0 && ms < durationMs).sort((a, b) => a - b), Math.round(durationMs)])];
  if (marks.length - 1 > ANALYSIS_LIMITS.maxSections) {
    // Keep the first, the last and evenly spaced middles instead of refusing a
    // long structure outright.
    const keep = [marks[0], ...marks.slice(1, -1).filter((_, index) => index % 2 === 0), marks[marks.length - 1]];
    marks.splice(0, marks.length, ...keep.slice(0, ANALYSIS_LIMITS.maxSections + 1));
  }
  const bounded = width <= 8192 && height <= 8192 ? { w: width, h: height } : { w: 1920, h: 1080 };
  const scenes = [];
  const sections = [];
  for (let index = 0; index < marks.length - 1; index += 1) {
    const role = index === 0 ? 'hook' : index === marks.length - 2 ? 'close' : 'body';
    const id = `shot-${String(index + 1).padStart(2, '0')}`;
    const duration = Math.max(0.5, (marks[index + 1] - marks[index]) / 1000);
    const scene = sanitizeRecipeScene(`<body>${LAYOUTS[role]()}</body>`, { prefix: id });
    scenes.push({ id, title: role === 'hook' ? '开场' : role === 'close' ? '片尾' : `段落 ${index}`, duration: Math.round(duration * 1000) / 1000, html: scene.html, labels: scene.labels, assets: scene.assets });
    sections.push({ id, role, sourceRangeMs: [marks[index], marks[index + 1]], basis: 'inferred', durationMs: marks[index + 1] - marks[index] });
  }
  // Transcript only refines labels the Host already knows: it never becomes page copy.
  for (const line of Array.isArray(transcript) ? transcript.slice(0, 40) : []) {
    if (line?.at !== undefined && !sections.some(section => section.sourceRangeMs[0] <= line.at && line.at < section.sourceRangeMs[1])) continue;
  }
  const recipe = { version: RECIPE_VERSION_SLOTS, id: slug(title, 'video-template'), title: (title ?? '新模板').slice(0, 80), description: description.slice(0, 400),
    canvas: { ...bounded, ratio }, scenes, assets: [], slots: [] };
  const named = normalizeRecipe(recipe);
  const slots = slotsOfRecipe(named, { naming });
  const draft = {
    kind: 'video',
    title: named.title,
    description: named.description,
    canvas: { ...named.canvas },
    sections,
    recipe: { ...named, slots },
    notRecoverable: ['原始转场参数', '原始字形与配乐独立音轨'],
    observations: [
      `检测到 ${sections.length} 个段落，横跨 ${(durationMs / 1000).toFixed(1)} 秒`,
      '段落与文案由内置组件重建，不是原工程的反向还原',
    ],
  };
  return normalizeDraft(draft);
}

/** Keep a draft canonical so the UI, the store and tests agree on its shape. */
export function normalizeDraft(input) {
  if (!input || !DRAFT_SOURCES.has(input.kind)) throw bad('RECIPE_DRAFT_INPUT');
  if (typeof input.title !== 'string' || !input.title.trim() || input.title.length > 80) throw bad('RECIPE_DRAFT_INPUT');
  if (typeof input.description !== 'string' || input.description.length > 400) throw bad('RECIPE_DRAFT_INPUT');
  if (!Array.isArray(input.sections) || !input.sections.length || input.sections.length > ANALYSIS_LIMITS.maxSections) throw bad('RECIPE_DRAFT_INPUT');
  const ids = new Set();
  const sections = input.sections.map(section => {
    if (!section || typeof section.id !== 'string' || ids.has(section.id) || !ROLES.has(section.role)) throw bad('RECIPE_DRAFT_INPUT');
    ids.add(section.id);
    const range = Array.isArray(section.sourceRangeMs) && section.sourceRangeMs.length === 2 &&
      section.sourceRangeMs.every(value => Number.isFinite(value) && value >= 0) && section.sourceRangeMs[1] > section.sourceRangeMs[0]
      ? [section.sourceRangeMs[0], section.sourceRangeMs[1]] : null;
    return { id: section.id, role: section.role, sourceRangeMs: range, basis: section.basis === 'observed' ? 'observed' : 'inferred', durationMs: Number.isFinite(section.durationMs) ? section.durationMs : (range ? range[1] - range[0] : 0) };
  });
  const recipe = normalizeRecipe(input.recipe);
  if (!recipe.scenes.every(scene => ids.has(scene.id))) throw bad('RECIPE_DRAFT_INPUT');
  const strings = value => (Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.trim()).map(item => item.slice(0, 200)).slice(0, 16) : []);
  return {
    kind: input.kind,
    title: input.title.trim(),
    description: input.description.trim(),
    canvas: { ...recipe.canvas },
    sections,
    recipe,
    notRecoverable: strings(input.notRecoverable),
    observations: strings(input.observations),
  };
}
