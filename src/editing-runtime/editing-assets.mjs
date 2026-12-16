// Per-project material index for the editing worker.
//
// The index is a lightweight, bounded view of what a film project already
// contains. It never copies media, never reads file bodies, never enters the
// project directory, and never stores anything inside the user's project. The
// only consumer is the worker's own prompt context: a short list of relative
// paths so the model does not have to dump whole `ls` trees into the chat.
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';

const VERSION = 1;
const IGNORED_DIRS = new Set([
  '.openfilm', '.git', '.hg', '.svn', '.cache', '.next', '.nuxt', '.turbo', '.parcel-cache',
  'node_modules', 'dist', 'build', 'coverage', '.dev', '.idea', '.vscode', '__pycache__',
]);
const KIND_BY_EXTENSION = new Map(Object.entries({
  '.mp4': 'video', '.mov': 'video', '.webm': 'video', '.mkv': 'video', '.avi': 'video', '.m4v': 'video',
  '.mp3': 'audio', '.wav': 'audio', '.m4a': 'audio', '.aac': 'audio', '.flac': 'audio', '.ogg': 'audio', '.opus': 'audio',
  '.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.webp': 'image', '.gif': 'image', '.avif': 'image', '.bmp': 'image', '.svg': 'image',
  '.gltf': 'model', '.glb': 'model', '.obj': 'model', '.fbx': 'model', '.stl': 'model', '.usdz': 'model',
  '.srt': 'text', '.vtt': 'text', '.ass': 'text', '.md': 'text', '.txt': 'text', '.mdx': 'text',
  '.ttf': 'font', '.otf': 'font', '.woff': 'font', '.woff2': 'font',
  '.json': 'data', '.yaml': 'data', '.yml': 'data', '.csv': 'data', '.toml': 'data',
  '.html': 'code', '.htm': 'code', '.css': 'code', '.js': 'code', '.mjs': 'code', '.cjs': 'code',
  '.ts': 'code', '.tsx': 'code', '.jsx': 'code', '.py': 'code', '.sh': 'code',
}));
const PROMPT_ORDER = ['video', 'audio', 'image', 'model', 'font', 'text', 'data', 'code', 'other'];
const PROMPT_LIMIT_PER_KIND = { video: 10, audio: 8, image: 10, model: 6, font: 3, text: 6, data: 4, code: 0, other: 0 };
const MAX_PROMPT_CHARS = 1800;
const DEFAULT_MAX_FILES = 1500;
const DEFAULT_MAX_DEPTH = 8;
const DEFAULT_TTL_MS = 10_000;

const extensionOf = path => {
  const base = path.slice(path.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot).toLowerCase() : '';
};
export const kindOf = path => KIND_BY_EXTENSION.get(extensionOf(path)) ?? 'other';
const cleanRelative = value => {
  const normal = posix.normalize(String(value).replaceAll('\\', '/')).replace(/^\.\//, '');
  return normal.startsWith('../') || normal === '..' || normal.startsWith('/') ? null : normal;
};
const ignoredName = name => name.startsWith('.') || IGNORED_DIRS.has(name) || name.startsWith('~');
const formatBytes = bytes => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
  : bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;

/** Bounded, deterministic directory walk. Never follows symlinks and never reads file bodies. */
export async function scanProjectFiles(root, { maxFiles = DEFAULT_MAX_FILES, maxDepth = DEFAULT_MAX_DEPTH } = {}) {
  const files = [];
  let truncated = false;
  let visited = 0;
  const queue = [{ dir: root, prefix: '', depth: 0 }];
  while (queue.length) {
    const current = queue.shift();
    let entries;
    try { entries = await readdir(current.dir, { withFileTypes: true }); }
    catch { continue; }
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      if (ignoredName(entry.name) || entry.isSymbolicLink()) continue;
      const relative = current.prefix ? `${current.prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (current.depth + 1 < maxDepth) queue.push({ dir: join(current.dir, entry.name), prefix: relative, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isFile()) continue;
      if (visited >= maxFiles) { truncated = true; break; }
      visited += 1;
      try {
        const info = await stat(join(current.dir, entry.name));
        const path = cleanRelative(relative);
        if (!path) continue;
        files.push({ path, kind: kindOf(path), bytes: info.size, mtimeMs: Math.round(info.mtimeMs) });
      } catch { /* a file removed mid-scan is simply omitted */ }
    }
    if (truncated) break;
  }
  files.sort((left, right) => left.path.localeCompare(right.path));
  return { files, complete: !truncated, truncated };
}

export function summarizeAssets(files) {
  const counts = {};
  const bytes = {};
  for (const file of files) {
    counts[file.kind] = (counts[file.kind] ?? 0) + 1;
    bytes[file.kind] = (bytes[file.kind] ?? 0) + file.bytes;
  }
  return { counts, bytes, files: files.length, totalBytes: files.reduce((sum, file) => sum + file.bytes, 0) };
}

/** Short, bounded prompt block. Only relative paths and aggregate sizes are emitted. */
export function renderAssetContext(index) {
  if (!index || !Array.isArray(index.files) || index.files.length === 0) return '';
  const byKind = new Map();
  for (const file of index.files) {
    const list = byKind.get(file.kind) ?? [];
    list.push(file);
    byKind.set(file.kind, list);
  }
  const summary = PROMPT_ORDER.filter(kind => (byKind.get(kind)?.length ?? 0) > 0)
    .map(kind => `${kind} ${byKind.get(kind).length} 个/${formatBytes(index.stats?.bytes?.[kind] ?? 0)}`).join('，');
  const lines = [
    `<project-assets project="${index.projectId}">`,
    `项目素材索引（仅统计，不读取媒体正文）：${summary}。`,
  ];
  let budget = MAX_PROMPT_CHARS - lines.join('\n').length - 160;
  let omitted = 0;
  const listed = {};
  for (const kind of PROMPT_ORDER) {
    const cap = PROMPT_LIMIT_PER_KIND[kind] ?? 0;
    const list = byKind.get(kind) ?? [];
    if (!cap || list.length === 0) continue;
    const header = `${kind}：`;
    if (budget <= header.length + 8) { omitted += list.length; continue; }
    lines.push(header);
    budget -= header.length + 1;
    let used = 0;
    for (const file of list.slice(0, cap)) {
      const line = `- ${file.path} (${formatBytes(file.bytes)})`;
      if (line.length > budget) { omitted += list.length - used; break; }
      lines.push(line);
      budget -= line.length + 1;
      used += 1;
    }
    listed[kind] = used;
    if (used < list.length) omitted += list.length - used;
  }
  let unlisted = 0;
  for (const [kind, list] of byKind) unlisted += Math.max(0, list.length - (listed[kind] ?? 0));
  if (unlisted > 0) {
    lines.push(`未逐条列出的其他文件：${unlisted} 个（代码/数据省略；需要时用文件工具按路径读取）。`);
  }
  lines.push(index.complete === false ? '索引已达文件上限，列表可能不完整；用户明确要求时再深入查找。' : '仅当前项目；不要假设未列出的素材不存在。');
  lines.push('</project-assets>');
  return lines.join('\n');
}

/**
 * @param {{storageDir?: string, ttlMs?: number, maxFiles?: number, maxDepth?: number, now?: () => number}} [options]
 */
export function createEditingAssetIndex({ storageDir, ttlMs = DEFAULT_TTL_MS, maxFiles = DEFAULT_MAX_FILES, maxDepth = DEFAULT_MAX_DEPTH, now = () => Date.now() } = {}) {
  const memory = new Map(); // projectId -> index
  const pending = new Map(); // projectId -> Promise
  const fileFor = projectId => storageDir ? join(storageDir, `${projectId}.json`) : null;
  const loadDisk = async projectId => {
    const file = fileFor(projectId);
    if (!file) return null;
    try {
      const value = JSON.parse(await readFile(file, 'utf8'));
      return value?.version === VERSION && value.projectId === projectId && Array.isArray(value.files) ? value : null;
    } catch { return null; }
  };
  const saveDisk = async projectId => {
    const file = fileFor(projectId);
    const index = memory.get(projectId);
    if (!file || !index) return;
    try {
      await mkdir(dirname(file), { recursive: true });
      const temporary = `${file}.${process.pid}.${now()}.tmp`;
      await writeFile(temporary, JSON.stringify(index), 'utf8');
      await rename(temporary, file);
    } catch { /* a read-only cache must never fail a turn */ }
  };
  const refresh = (projectId, root, { force = false } = {}) => {
    if (typeof projectId !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(projectId) || typeof root !== 'string' || !root) return Promise.resolve(null);
    const current = memory.get(projectId);
    if (!force && current && current.root === root && now() - current.scannedAtMs < ttlMs) return Promise.resolve(current);
    if (pending.has(projectId)) return pending.get(projectId);
    const run = (async () => {
      const cached = current ?? await loadDisk(projectId);
      if (!force && cached?.root === root && now() - cached.scannedAtMs < ttlMs) {
        memory.set(projectId, cached);
        return cached;
      }
      const scannedAtMs = now();
      const { files, complete } = await scanProjectFiles(root, { maxFiles, maxDepth });
      const index = { version: VERSION, projectId, root, scannedAt: new Date(scannedAtMs).toISOString(), scannedAtMs, complete, files, stats: summarizeAssets(files) };
      memory.set(projectId, index);
      await saveDisk(projectId);
      return index;
    })().finally(() => { if (pending.get(projectId) === run) pending.delete(projectId); });
    pending.set(projectId, run);
    return run;
  };
  const contextFor = async (projectId, root) => {
    const index = await refresh(projectId, root);
    return renderAssetContext(index);
  };
  return {
    refresh, contextFor, renderAssetContext, summarizeAssets,
    get: projectId => memory.get(projectId) ?? null,
    clear: () => memory.clear(),
  };
}
