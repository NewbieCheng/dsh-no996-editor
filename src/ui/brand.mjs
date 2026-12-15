import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * The one place our product identity lives.
 *
 * Two rules make this worth a module rather than a handful of constants:
 * - Host code must not hardcode a product name or a colour; otherwise a rename
 *   turns into a repository-wide search and half the surfaces get missed.
 * - The upstream attribution is data too. Rebranding must never delete it, so
 *   it travels with the brand instead of living in a comment somewhere.
 */
const BRAND_URL = new URL('../../brand/brand.json', import.meta.url);
const HEX = /^#[0-9a-f]{6}$/i;
const NAME_MAX = 24;

let cached = null;

function invalid(reason) {
  return Object.assign(new Error(`brand/brand.json: ${reason}`), { code: 'BRAND_INVALID' });
}

function requireText(value, field, max = 120) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw invalid(`${field} must be 1-${max} characters`);
  return value.trim();
}

/** Validate a parsed brand document. Exported so tests can pin the contract. */
export function validateBrand(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw invalid('must be an object');
  const name = requireText(raw.name, 'name', NAME_MAX);
  const nameEn = requireText(raw.nameEn, 'nameEn', NAME_MAX * 2);
  const slug = requireText(raw.slug, 'slug', 64);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw invalid('slug must be lowercase kebab-case');
  const colors = raw.colors;
  if (!colors || typeof colors !== 'object' || Array.isArray(colors)) throw invalid('colors must be an object');
  const cleanColors = {};
  for (const [key, value] of Object.entries(colors)) {
    if (typeof value !== 'string' || !HEX.test(value)) throw invalid(`colors.${key} must be #rrggbb`);
    cleanColors[key] = value.toLowerCase();
  }
  for (const required of ['accent', 'paper', 'ink']) {
    if (!cleanColors[required]) throw invalid(`colors.${required} is required`);
  }
  const upstream = raw.upstream;
  if (!upstream || typeof upstream !== 'object') throw invalid('upstream attribution is required');
  return Object.freeze({
    name,
    nameEn,
    slug,
    vendor: requireText(raw.vendor, 'vendor', NAME_MAX),
    tagline: requireText(raw.tagline, 'tagline', 80),
    colors: Object.freeze(cleanColors),
    links: Object.freeze({ ...(raw.links ?? {}) }),
    upstream: Object.freeze({
      name: requireText(upstream.name, 'upstream.name', 40),
      version: requireText(upstream.version, 'upstream.version', 20),
      license: requireText(upstream.license, 'upstream.license', 40),
      notice: requireText(upstream.notice, 'upstream.notice', 400),
    }),
  });
}

function baseBrand() {
  return validateBrand(JSON.parse(readFileSync(BRAND_URL, 'utf8')));
}

/**
 * 品牌覆盖层：页面可以改名称/口号/厂牌/色板，但**打包进包里的 brand.json 不动**。
 * 覆盖写在用户目录（`~/.dsh/no996-openfilm/brand-override.json`），随机器走、升级插件不丢，
 * 也不会把某台机器上的改名带进发布物。读取顺序：包内 brand.json → 覆盖逐字段 → 校验。
 */
export const BRAND_OVERRIDE_PATH = process.env.NO996_BRAND_OVERRIDE
  || join(homedir(), '.dsh', 'no996-openfilm', 'brand-override.json');

export const EDITABLE_BRAND_FIELDS = Object.freeze(['name', 'nameEn', 'tagline', 'vendor']);
export const EDITABLE_BRAND_COLORS = Object.freeze(['accent', 'paper', 'ink']);

let cachedBase = null;
let cachedOverrideMtime = '';

function overrideMtime() {
  try { return String(Math.round(statSync(BRAND_OVERRIDE_PATH).mtimeMs)); } catch { return ''; }
}

export function readBrandOverride() {
  try {
    if (!existsSync(BRAND_OVERRIDE_PATH)) return {};
    const raw = JSON.parse(readFileSync(BRAND_OVERRIDE_PATH, 'utf8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    // 覆盖文件损坏不该让品牌层整体失败：忽略它，页面仍能读到包内基底。
    return {};
  }
}

function mergeBrand(base, override) {
  const next = { ...base, colors: { ...base.colors } };
  for (const field of EDITABLE_BRAND_FIELDS) {
    if (typeof override[field] === 'string' && override[field].trim()) next[field] = override[field].trim();
  }
  if (override.colors && typeof override.colors === 'object' && !Array.isArray(override.colors)) {
    for (const key of EDITABLE_BRAND_COLORS) {
      const value = override.colors[key];
      if (typeof value === 'string' && HEX.test(value)) next.colors[key] = value.toLowerCase();
    }
  }
  // 冻结与包内品牌一致：调用方拿到的是快照，不是可被别处顺手改掉的引用。
  return Object.freeze({ ...next, colors: Object.freeze({ ...next.colors }) });
}

/** 只收四个文本字段与三个颜色键，其余一律保留，避免页面把上游署名改掉。 */
export function brandEditPatch(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('edit must be an object');
  const patch = {};
  for (const field of EDITABLE_BRAND_FIELDS) {
    if (input[field] === undefined) continue;
    if (typeof input[field] !== 'string') throw invalid(`${field} must be a string`);
    const value = input[field].trim();
    const max = field === 'tagline' ? 80 : field === 'nameEn' ? 48 : NAME_MAX;
    if (!value) throw invalid(`${field} must not be empty`);
    if (value.length > max) throw invalid(`${field} is too long`);
    patch[field] = value;
  }
  if (input.colors !== undefined) {
    if (!input.colors || typeof input.colors !== 'object' || Array.isArray(input.colors)) throw invalid('colors must be an object');
    patch.colors = {};
    for (const key of EDITABLE_BRAND_COLORS) {
      if (input.colors[key] === undefined) continue;
      const value = String(input.colors[key] ?? '').trim();
      if (!HEX.test(value)) throw invalid(`colors.${key} must be #rrggbb`);
      patch.colors[key] = value.toLowerCase();
    }
  }
  if (!Object.keys(patch).length) throw invalid('nothing to change');
  return patch;
}

export function getBrand() {
  if (!cachedBase) cachedBase = baseBrand();
  const stamp = overrideMtime();
  if (!cached || stamp !== cachedOverrideMtime) {
    cached = mergeBrand(cachedBase, readBrandOverride());
    cachedOverrideMtime = stamp;
  }
  return cached;
}

/** 写覆盖文件；先合并校验再落盘，校验不过不改磁盘。 */
export function saveBrandOverride(input) {
  const base = cachedBase ?? (cachedBase = baseBrand());
  const patch = brandEditPatch(input);
  const current = readBrandOverride();
  const nextOverride = { ...current, ...patch };
  if (patch.colors) nextOverride.colors = { ...current.colors, ...patch.colors };
  const validated = validateBrand(mergeBrand(base, nextOverride));
  mkdirSync(dirname(BRAND_OVERRIDE_PATH), { recursive: true });
  writeFileSync(BRAND_OVERRIDE_PATH, `${JSON.stringify(nextOverride, null, 2)}\n`, 'utf8');
  cached = validated;
  cachedOverrideMtime = overrideMtime();
  try {
    appendFileSync(join(dirname(BRAND_OVERRIDE_PATH), 'brand-audit.jsonl'), `${JSON.stringify({ at: new Date().toISOString(), fields: Object.keys(nextOverride) })}\n`);
  } catch { /* 审计写不了不影响保存 */ }
  return validated;
}

export function clearBrandOverride() {
  try { rmSync(BRAND_OVERRIDE_PATH, { force: true }); } catch { /* 不存在即视为成功 */ }
  cached = null;
  cachedOverrideMtime = '';
  return getBrand();
}

export function brandOverridden() {
  return existsSync(BRAND_OVERRIDE_PATH);
}

/** CSS custom properties every surface inherits; the theme files build on them. */
export function brandCssVars(brand = getBrand()) {
  const pairs = Object.entries(brand.colors).map(([key, value]) => `  --n996-${key}: ${value};`);
  return `:root{\n${pairs.join('\n')}\n  --n996-font: "Inter", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;\n  --n996-radius: 10px;\n  --n996-gap: 8px;\n}\n`;
}

/** Version stamp for cache-busting; changes when the brand file does. */
export function brandVersion() {
  try {
    return String(Math.round(statSync(BRAND_URL).mtimeMs));
  } catch {
    return '';
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
}

/**
 * Replace the document title of an upstream page with ours.
 *
 * The shell and the editor both ship `<title>OpenFilm</title>`. The app may
 * overwrite it at runtime, but the tab, history entry and first paint should
 * carry our name, not the upstream one.
 */
export function replaceTitle(html, brand = getBrand()) {
  return String(html).replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(brand.name)}</title>`);
}
