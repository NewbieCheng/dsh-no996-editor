// Covers for templates. Drawing costs money and sends words to a provider, so it
// only happens when the person says so, and this module never decides that on
// its own. The drawing backend is injected: tests use a mock, the Host wires the
// real one.
import { createHash } from 'node:crypto';

const bad = code => Object.assign(new Error(code), { code });

export const COVER_LIMITS = Object.freeze({ maxBytes: 2 * 1024 * 1024, maxPromptChars: 600 });
const MEDIA = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

/** Only the template's own public words: title, description and the frame it is
 * built for. Scene HTML, asset bytes and the person's project never leave. */
export function coverPrompt(recipe) {
  if (!recipe || typeof recipe.title !== 'string' || !recipe.title.trim()) throw bad('COVER_INPUT');
  const ratio = recipe.canvas?.ratio === '9:16' ? 'vertical 9:16' : recipe.canvas?.ratio === '1:1' ? 'square 1:1' : 'horizontal 16:9';
  const parts = [`A clean title card for a ${ratio} video template.`, `Template: ${recipe.title.trim().slice(0, 80)}.`];
  if (recipe.description?.trim()) parts.push(`What it is: ${recipe.description.trim().slice(0, 200)}.`);
  parts.push('No text in the image, no logos, no faces, no brand marks.');
  return parts.join(' ').slice(0, COVER_LIMITS.maxPromptChars);
}

/** Turn a generator reply into an asset entry, refusing anything that is not a
 * small, real picture. */
export function coverAsset(result) {
  const ext = MEDIA[result?.mediaType];
  if (!ext) throw bad('COVER_MEDIA_UNSUPPORTED');
  const bytes = Buffer.isBuffer(result.bytes) ? result.bytes : result.bytes instanceof Uint8Array ? Buffer.from(result.bytes) : null;
  if (!bytes || !bytes.length) throw bad('COVER_EMPTY');
  if (bytes.length > COVER_LIMITS.maxBytes) throw bad('COVER_TOO_LARGE');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return { path: `assets/${sha256}.${ext}`, sha256, bytes: bytes.length, mediaType: result.mediaType, body: bytes };
}

/**
 * Draw one cover for a template. `consent` must be the literal true — a caller
 * that forgot to ask cannot spend the person's budget by accident. The generator
 * is not retried: a failure is reported as it is.
 */
export async function drawTemplateCover(recipe, { generate, consent } = {}) {
  if (consent !== true) throw bad('COVER_CONSENT_REQUIRED');
  if (typeof generate !== 'function') throw bad('COVER_UNAVAILABLE');
  const prompt = coverPrompt(recipe);
  const size = recipe.canvas?.ratio === '9:16' ? '1024x1536' : recipe.canvas?.ratio === '1:1' ? '1024x1024' : '1536x1024';
  let result;
  try { result = await generate({ prompt, size }); }
  catch { throw bad('COVER_FAILED'); }
  const asset = coverAsset(result);
  return { ...asset, prompt };
}

/** A template keeps the cover beside its scenes, so a preview never needs to
 * draw again. The cover is a normal image asset: same naming, same checks. */
export function attachCover(recipe, cover) {
  if (!recipe || typeof recipe !== 'object') throw bad('COVER_INPUT');
  if (!cover || typeof cover.path !== 'string' || !/^assets\/[a-f0-9]{64}\.(png|jpg|webp)$/.test(cover.path)) throw bad('COVER_INPUT');
  return { ...recipe, cover: { path: cover.path, sha256: cover.sha256, bytes: cover.bytes } };
}

/** The recipe as it is stored: the cover joins its assets so one file list
 * describes everything the template needs. */
export function withCover(recipe, cover, bytes) {
  const attached = attachCover(recipe, cover);
  if (!Buffer.isBuffer(bytes) || bytes.length !== cover.bytes) throw bad('COVER_INPUT');
  if ((recipe.assets ?? []).some(asset => asset.path === cover.path)) return attached;
  return { ...attached, assets: [...(recipe.assets ?? []), { path: cover.path, sha256: cover.sha256, bytes: cover.bytes, kind: 'image' }] };
}
