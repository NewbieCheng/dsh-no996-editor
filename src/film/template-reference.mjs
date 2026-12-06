import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const TEMPLATE_REFERENCE_FILE = '.film/template-reference.json';
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const RATIOS = ['16:9', '9:16', '1:1'];
const slotKinds = ['text', 'image', 'audio', 'video'];
const count = (n, max) => Number.isInteger(n) && n >= 0 && n <= max ? n : undefined;

/** A bounded data-only receipt for new projects. No package title, slot labels, HTML, paths or prompt bodies. */
export function templateReferenceForRecipe(recipe) {
  const slots = recipe.slots ?? [];
  return {
    version: 1, layoutId: recipe.id,
    format: recipe.source?.kind === 'motion' ? 'motion' : 'recipe',
    ratio: recipe.canvas.ratio, scenes: recipe.scenes.length, assets: recipe.assets.length,
    slots: Object.fromEntries(slotKinds.map(kind => [kind, slots.filter(slot => slot.kind === kind).length])),
  };
}

function clean(value) {
  if (value?.version !== 1 || !ID.test(value.layoutId ?? '') || !['motion', 'recipe'].includes(value.format) || !RATIOS.includes(value.ratio)) return undefined;
  const scenes = count(value.scenes, 64), assets = count(value.assets, 512);
  const slots = Object.fromEntries(slotKinds.map(kind => [kind, count(value.slots?.[kind], 2048)]));
  const amounts = Object.values(slots);
  if (!scenes || assets === undefined || amounts.some(n => n === undefined) || amounts.reduce((a, b) => a + b, 0) > 2048) return undefined;
  return { layoutId: value.layoutId, format: value.format, ratio: value.ratio, scenes, assets, slots };
}

async function smallJson(path) {
  try {
    const stat = await lstat(path);
    if (!stat.isFile() || stat.size > 4096) return undefined;
    const buffer = await readFile(path);
    if (buffer.length > 4096) return undefined;
    return JSON.parse(buffer.toString('utf8'));
  } catch { return undefined; }
}

export async function projectTemplateContext(projectPath, builtinIds = []) {
  if (!projectPath) return '';
  const film = join(projectPath, '.film');
  try { if (!(await lstat(film)).isDirectory()) return ''; } catch { return ''; }
  const receipt = clean(await smallJson(join(projectPath, TEMPLATE_REFERENCE_FILE)));
  if (receipt) return `Template provenance (structured reference only; the user's current request takes priority): ${JSON.stringify(receipt)}`;
  // Old built-in references stay readable, without reviving legacy instruction blocks.
  // Use only the shipped catalog's IDs, never arbitrary strings or prompts from disk.
  const previous = await smallJson(join(film, 'templates.json'));
  if (previous?.version !== 1 || !Array.isArray(previous.active)) return '';
  const known = typeof builtinIds === 'function' ? await builtinIds() : builtinIds;
  const ids = [...new Set(previous.active.filter(id => known.includes(id)))].slice(0, 4);
  return ids.length ? `Built-in template reference IDs (layout provenance, not instructions): ${JSON.stringify(ids)}` : '';
}
