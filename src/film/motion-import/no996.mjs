import { readMotionPackageEntries } from '../motion-package.mjs';
import { motionToRecipe } from '../motion-recipe.mjs';
import { normalizeRecipe, RECIPE_ASSET_BYTES, RECIPE_SOURCE_FILES, RECIPE_SOURCE_LIMITS, RECIPE_SOURCE_ROOT, RECIPE_VERSION_SLOTS } from '../template-recipe.mjs';

const EMBEDDED_RECIPE = 'no996-embedded-recipe/1';
const bad = code => Object.assign(new Error(code), { code });

function embeddedRecipe(input, pkg, entries, title) {
  if (input?.version !== RECIPE_VERSION_SLOTS || input.id !== pkg.id) throw bad('MOTION_STRUCTURE_UNSUPPORTED');
  let recipe;
  try {
    recipe = normalizeRecipe({ ...input, title: title ?? pkg.title, source: {
      kind: 'motion', id: pkg.id, fidelity: 'L3', license: pkg.license,
    } });
  } catch { throw bad('MOTION_STRUCTURE_UNSUPPORTED'); }
  const declared = new Map(pkg.assets.map(asset => [asset.path, asset]));
  const assets = new Map();
  for (const item of recipe.assets) {
    const match = declared.get(item.path);
    if (!match) throw bad('MOTION_ASSET_MISSING');
    if (match.bytes !== item.bytes || match.sha256 !== item.sha256 || match.kind !== item.kind) throw bad('MOTION_ASSET_MISMATCH');
    assets.set(item.path, entries.get(item.path));
  }
  // A code-rendered template ships its own sources so an agent can read and change
  // them later. They are copied, never executed here.
  const sourceFiles = new Map();
  let sourceBytes = 0;
  for (const [path, body] of entries) {
    const isGuide = path === 'AI-GUIDE.md';
    if (!isGuide && !path.startsWith(RECIPE_SOURCE_ROOT)) continue;
    const stored = isGuide ? RECIPE_SOURCE_ROOT + 'AI-GUIDE.md' : path;
    if (!Buffer.isBuffer(body) || !body.length) continue;
    if (/\/|^\.|\/\.\./.test(path.replaceAll('/', ''))) throw bad('MOTION_SOURCE_PATH');
    if (body.length > RECIPE_SOURCE_LIMITS.fileBytes) throw bad('MOTION_SOURCE_SIZE');
    sourceBytes += body.length;
    if (sourceBytes > RECIPE_SOURCE_LIMITS.totalBytes || sourceFiles.size >= RECIPE_SOURCE_LIMITS.files) throw bad('MOTION_SOURCE_SIZE');
    sourceFiles.set(stored, body);
  }
  return { ...recipe, fidelity: 'L3', notRecoverable: ['外部运行时代码及未写入配方的动效、图层与时间信息'], [RECIPE_ASSET_BYTES]: assets, ...(sourceFiles.size ? { [RECIPE_SOURCE_FILES]: sourceFiles } : {}) };
}

/** Native No996 packages only. No authorization, disk writes, or imported code execution. */
export function fromNo996Motion(opened, { title } = {}) {
  const { manifest, entries } = opened;
  const pkg = readMotionPackageEntries(entries, opened);
  const embedded = manifest.no996;
  const summary = { sourceId: pkg.id, adapter: 'no996', license: pkg.license };
  if (embedded?.format === EMBEDDED_RECIPE && embedded.source?.rule !== 'generic') {
    return { recipe: embeddedRecipe(embedded.recipe, pkg, entries, title), ...summary };
  }
  const generic = embedded?.format === EMBEDDED_RECIPE && embedded.source?.rule === 'generic';
  const primary = generic ? pkg.params.filter(param => param.kind !== 'text' || !/ · (?:directory|path)$/i.test(param.label)) : pkg.params;
  const assets = pkg.assets.filter(asset => asset.kind !== 'file');
  const params = [...primary];
  // Keep the legacy cap for synthesized slots; explicit slots retain the full package limits.
  const ids = new Set(params.map(param => param.id));
  const explicit = new Set(primary.map(param => param.assetPath).filter(Boolean));
  const implicit = new Set(primary.filter(param => !param.assetPath).map(param => param.kind));
  let auto = 0;
  for (const asset of assets) {
    if (params.length >= 31) break;
    if (!['image', 'video'].includes(asset.kind) || explicit.has(asset.path) || implicit.has(asset.kind)) continue;
    let id;
    do { id = `declared-media-${++auto}`; } while (ids.has(id));
    ids.add(id);
    params.push({ id, kind: asset.kind, label: `素材 ${auto}`, assetPath: asset.path });
  }
  const fidelity = assets.length ? 'L2' : params.length ? 'L1' : 'L4';
  const recipe = motionToRecipe({ ...pkg, params, assets, fidelity }, new Map(assets.map(asset => [asset.path, entries.get(asset.path)])), { title });
  if (generic) recipe.notRecoverable.unshift('通用转换占位稿：镜头为重建占位，不是原版时间轴');
  if (primary.length < pkg.params.length) recipe.notRecoverable.push(`${pkg.params.length - primary.length} 个路径占位未计为可编辑图层`);
  if (pkg.structure) recipe.notRecoverable.push('未提供可读取的原场景配方');
  if (!recipe.assets.some(asset => asset.kind === 'image' || asset.kind === 'video')) recipe.notRecoverable.push('未带入图片或视频素材');
  return { recipe, ...summary };
}

