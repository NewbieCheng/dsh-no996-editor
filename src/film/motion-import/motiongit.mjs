// MotionGit content packages are data, not executable templates in No996.
import { createHash } from 'node:crypto';
import { motionToRecipe } from '../motion-recipe.mjs';

const bad = code => Object.assign(new Error(code), { code });
const record = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const text = (value, max) => typeof value === 'string' ? value.replace(/[<>\u0000-\u001f]/g, ' ').trim().slice(0, max) : '';
const sha256 = value => createHash('sha256').update(value).digest('hex');
const own = (value, key) => record(value) && Object.hasOwn(value, key) ? value[key] : undefined;
const MEDIA = new Map([
  ...['png', 'jpg', 'jpeg', 'webp', 'gif'].map(ext => [ext, 'image']),
  ...['mp4', 'mov', 'webm', 'm4v'].map(ext => [ext, 'video']),
  ...['mp3', 'wav', 'ogg', 'flac', 'm4a'].map(ext => [ext, 'audio']),
]);
const reuseWithoutNotice = license => ['CC0-1.0', 'PDM-1.0'].includes(license);
const LICENSE_ID = /^[a-z0-9][a-z0-9.-]{0,79}$/i;

export function isProtectedMotionGit(manifest, entries) {
  const stage = manifest.extensions?.['motiongit.com:delivery-stage']?.stage;
  return Boolean(manifest.packageProfile || manifest.personal || manifest.content?.protection || manifest.content?.path ||
    manifest.distribution?.mode === 'protected' || stage === 'platform-sealed' || stage === 'personal-download' ||
    [...entries.keys()].some(path => /^(personal\/|content\/release\.bin$)/i.test(path)));
}

function readJson(entries, path, required = false) {
  const bytes = typeof path === 'string' && entries.get(path);
  if (!bytes && !required) return null;
  try {
    if (!bytes || bytes.length > 1024 * 1024) throw new Error();
    const value = JSON.parse(bytes.toString('utf8'));
    if (record(value)) return value;
  } catch { /* The UI receives a fixed code, never source text. */ }
  throw bad('MOTION_MANIFEST_INVALID');
}

function fields(schema, preset) {
  const result = [];
  function walk(node, values, keys, level) {
    if (level > 8 || !record(node?.properties)) return;
    for (const [key, field] of Object.entries(node.properties)) {
      if (!record(field)) continue;
      const value = own(values, key);
      if (record(field.properties)) walk(field, value, [...keys, key], level + 1);
      else if (field.type === 'string' && !field.enum) result.push({ key, keys, field, value: value ?? field.default });
    }
  }
  walk(schema, preset, [], 0);
  return result;
}

function canvasOf(output) {
  const layout = own(output?.layouts, output?.defaultLayout);
  const w = output?.width ?? layout?.width, h = output?.height ?? layout?.height;
  if (![w, h].every(size => Number.isInteger(size) && size >= 16 && size <= 8192)) throw bad('MOTION_MANIFEST_INVALID');
  const ratio = w * 9 === h * 16 ? '16:9' : w * 16 === h * 9 ? '9:16' : w === h ? '1:1' : null;
  if (!ratio) throw bad('MOTION_STRUCTURE_UNSUPPORTED');
  return { w, h, ratio };
}

export function fromMotionGit({ manifest, entries, title }) {
  if (manifest.specVersion !== '0.1.0-draft.1') throw bad('MOTION_VERSION_UNSUPPORTED');
  const templateId = manifest.template?.id;
  const name = text(manifest.template?.name, 80);
  if (typeof templateId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(templateId) || !name) throw bad('MOTION_MANIFEST_INVALID');
  const declaredLicense = manifest.license?.id;
  const license = typeof declaredLicense === 'string' && LICENSE_ID.test(declaredLicense) ? declaredLicense : '';
  const copyContent = reuseWithoutNotice(license);
  const schema = readJson(entries, manifest.parameters?.schema ?? 'params.schema.json', true);
  const preset = readJson(entries, manifest.parameters?.defaultPreset);
  const inventory = readJson(entries, manifest.assets?.manifest ?? 'asset-manifest.json');
  const files = new Map();
  const assets = new Map();
  const declarations = new Map();
  if (Array.isArray(inventory?.assets)) {
    for (const item of inventory.assets) {
      if (typeof item?.path !== 'string') continue;
      // Conflicting declarations do not grant reuse rights.
      declarations.set(item.path, declarations.has(item.path) ? null : item);
    }
  }
  let textCount = 0, mediaCount = 0, omitted = 0;
  const params = [];
  for (const { key, keys, field, value } of fields(schema, preset)) {
    const label = text(field.title, 40) || text(key, 40) || 'Parameter';
    const path = typeof value === 'string' ? value : '';
    const mediaField = keys[0] === 'media' || ['uri', 'uri-reference'].includes(field.format) || declarations.has(path);
    if (mediaField) {
      const item = declarations.get(path), bytes = entries.get(path);
      const kind = MEDIA.get(path.split('.').pop()?.toLowerCase());
      if (mediaCount >= 12 || !kind || !bytes?.length || !item || item.included === false || !reuseWithoutNotice(item.license)) { omitted++; continue; }
      let asset = assets.get(path);
      if (!asset) {
        const hash = sha256(bytes);
        if (item.sha256 !== undefined && hash !== item.sha256) throw bad('MOTION_ASSET_MISMATCH');
        asset = { path, kind, sha256: hash, bytes: bytes.length };
        assets.set(path, asset);
        files.set(path, bytes);
      }
      params.push({ id: `media-${++mediaCount}`, kind, label, assetPath: path });
    } else {
      if (textCount >= 8) { omitted++; continue; }
      params.push({ id: `text-${++textCount}`, kind: 'text', label, defaultText: copyContent ? text(value, 300) : '' });
    }
  }
  if (!params.length) throw bad('MOTION_STRUCTURE_UNSUPPORTED');
  const version = text(manifest.template?.version, 80);
  const storageId = `mg-${templateId.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36)}-${sha256(JSON.stringify([templateId, version])).slice(0, 12)}`;
  const duration = manifest.output?.durationSeconds;
  const fidelity = mediaCount ? 'L2' : 'L1';
  const notRecoverable = ['原始场景、时间轴、关键帧与运行时代码', '字体与原始混音'];
  if (!copyContent && textCount) notRecoverable.push('原预设文案（未确认可随模板再分发）');
  if (omitted) notRecoverable.push(`${omitted} 个超限或无法安全映射的槽位`);
  const recipe = motionToRecipe({
    id: storageId, sourceId: templateId, title: name, description: copyContent ? text(manifest.template?.description, 400) : '',
    canvas: canvasOf(manifest.output), durationMs: Number.isFinite(duration) ? Math.min(600, duration) * 1000 : undefined,
    params, assets: [...assets.values()], fidelity, notRecoverable,
    license: { code: license, assets: mediaCount ? 'CC0-1.0 / PDM-1.0 only' : '' },
  }, files, { title });
  return { recipe, sourceId: templateId, adapter: 'motiongit' };
}
