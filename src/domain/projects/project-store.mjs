import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { createNativeError, ERROR_CODES } from '../../contracts/errors.mjs';
import { TICKS_PER_SECOND } from '../../contracts/schema.mjs';

async function atomicWriteJson(filePath, data) {
  const dir = join(filePath, '..');
  await mkdir(dir, { recursive: true });
  const tmpPath = join(dir, `.tmp-${randomUUID()}.json`);
  await writeFile(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await rename(tmpPath, filePath);
}

async function readJsonOrDefault(filePath, fallback) {
  if (!existsSync(filePath)) return fallback;
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export function assertInsideRoot(rootDir, targetPath) {
  if (!targetPath || typeof targetPath !== 'string') {
    throw createNativeError({ code: ERROR_CODES.INVALID_INPUT, message: 'Invalid path', stage: 'project-store' });
  }
  const absRoot = resolve(rootDir);
  const absTarget = isAbsolute(targetPath) ? resolve(targetPath) : resolve(absRoot, targetPath);
  const rel = relative(absRoot, absTarget);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw createNativeError({
      code: ERROR_CODES.ACCESS_DENIED,
      message: 'Path escapes project root boundary',
      stage: 'project-store',
    });
  }
  return absTarget;
}

export function createProjectStore({ storageRoot, projectsBaseDir, revisionStore }) {
  const indexPath = join(storageRoot, 'native-projects-index.json');
  const bindingsPath = join(storageRoot, 'native-session-bindings.json');

  async function readIndex() {
    return readJsonOrDefault(indexPath, { projects: {} });
  }

  async function writeIndex(index) {
    await atomicWriteJson(indexPath, index);
  }

  async function readBindings() {
    return readJsonOrDefault(bindingsPath, { bindings: [] });
  }

  async function writeBindings(data) {
    await atomicWriteJson(bindingsPath, data);
  }

  async function list({ filter = 'all', query = '' } = {}) {
    const idx = await readIndex();
    const q = String(query || '').trim().toLowerCase();
    let rows = Object.values(idx.projects || {});
    if (filter === 'archived') rows = rows.filter(p => p.archived === true);
    else if (filter === 'favorite') rows = rows.filter(p => p.favorite === true && !p.archived);
    else if (filter === 'recent') rows = rows.filter(p => !p.archived);
    else if (filter !== 'all-including-archived') rows = rows.filter(p => !p.archived);

    if (q) {
      rows = rows.filter(p =>
        String(p.name || '').toLowerCase().includes(q)
        || (p.works || []).some(w => String(w.title || '').toLowerCase().includes(q)));
    }
    rows.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return rows;
  }

  async function open(projectId) {
    const idx = await readIndex();
    const entry = idx.projects?.[projectId];
    if (!entry) {
      throw createNativeError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Project "${projectId}" not found`,
        stage: 'project-store',
      });
    }
    const manifestPath = join(entry.rootDir, 'project.no996.json');
    const manifest = await readJsonOrDefault(manifestPath, null);
    return {
      ...entry,
      manifest: manifest ?? {
        schemaVersion: 1,
        projectId: entry.projectId,
        name: entry.name,
        works: entry.works || [],
        assets: [],
      },
    };
  }

  async function createProject({ name, rootDir }) {
    const cleanName = String(name || '').trim() || '未命名项目';
    const projectId = `proj-${randomUUID().slice(0, 10)}`;
    const targetDir = rootDir ? resolve(rootDir) : join(projectsBaseDir, `${projectId}`);
    await mkdir(join(targetDir, 'works'), { recursive: true });
    await mkdir(join(targetDir, 'assets'), { recursive: true });
    await mkdir(join(targetDir, 'boards'), { recursive: true });
    await mkdir(join(targetDir, 'workflows'), { recursive: true });
    await mkdir(join(targetDir, 'exports'), { recursive: true });

    const now = new Date().toISOString();
    const manifest = {
      schemaVersion: 1,
      projectId,
      name: cleanName,
      createdAt: now,
      updatedAt: now,
      works: [],
      assets: [],
    };
    await atomicWriteJson(join(targetDir, 'project.no996.json'), manifest);

    const idx = await readIndex();
    idx.projects[projectId] = {
      projectId,
      name: cleanName,
      rootDir: targetDir,
      favorite: false,
      archived: false,
      createdAt: now,
      updatedAt: now,
      works: [],
    };
    await writeIndex(idx);
    return idx.projects[projectId];
  }

  async function createWork({ projectId, title, kind = 'timeline', stage = {} }) {
    const project = await open(projectId);
    const workId = `work-${randomUUID().slice(0, 10)}`;
    const workDir = assertInsideRoot(project.rootDir, join('works', workId));
    await mkdir(workDir, { recursive: true });

    const cleanTitle = String(title || '').trim() || '新作品';
    const doc = {
      schemaVersion: 1,
      workId,
      title: cleanTitle,
      kind,
      stage: {
        width: stage.width ?? 1080,
        height: stage.height ?? 1920,
        fps: stage.fps ?? [30, 1],
        ticksPerSecond: TICKS_PER_SECOND,
        audioHz: stage.audioHz ?? 48000,
      },
      tracks: [
        { id: 'v1', name: '视频主轨', kind: 'video', locked: false, muted: false, clips: [] },
        { id: 'a1', name: '音频轨', kind: 'audio', locked: false, muted: false, clips: [] },
        { id: 'sub1', name: '字幕轨', kind: 'subtitle', locked: false, muted: false, clips: [] },
      ],
      subtitles: [],
    };

    const init = await revisionStore.initBranch({ workDir, branchId: 'main', document: doc });
    const workSummary = {
      workId,
      title: cleanTitle,
      kind,
      branches: ['main'],
      defaultBranch: 'main',
      headRevision: init.revision,
      updatedAt: new Date().toISOString(),
    };

    const idx = await readIndex();
    idx.projects[projectId].works = [...(idx.projects[projectId].works || []), workSummary];
    idx.projects[projectId].updatedAt = workSummary.updatedAt;
    await writeIndex(idx);

    const manifest = { ...project.manifest, works: idx.projects[projectId].works, updatedAt: workSummary.updatedAt };
    await atomicWriteJson(join(project.rootDir, 'project.no996.json'), manifest);
    return workSummary;
  }

  async function createBranch({ projectId, workId, name, fromRevision }) {
    const project = await open(projectId);
    const work = (project.works || []).find(w => w.workId === workId);
    if (!work) {
      throw createNativeError({ code: ERROR_CODES.NOT_FOUND, message: `Work "${workId}" not found`, stage: 'project-store' });
    }
    const branchId = String(name || '').trim().replace(/[^\w.-]+/g, '-') || `branch-${randomUUID().slice(0, 6)}`;
    const workDir = assertInsideRoot(project.rootDir, join('works', workId));
    const baseRev = fromRevision || (await revisionStore.getSnapshot({ workDir, branchId: work.defaultBranch || 'main' })).revision;
    const created = await revisionStore.createBranchFrom({ workDir, newBranchId: branchId, fromRevision: baseRev });

    const idx = await readIndex();
    const targetWork = idx.projects[projectId].works.find(w => w.workId === workId);
    if (targetWork && !targetWork.branches.includes(branchId)) {
      targetWork.branches.push(branchId);
      targetWork.updatedAt = new Date().toISOString();
      idx.projects[projectId].updatedAt = targetWork.updatedAt;
      await writeIndex(idx);
      const manifest = { ...project.manifest, works: idx.projects[projectId].works, updatedAt: targetWork.updatedAt };
      await atomicWriteJson(join(project.rootDir, 'project.no996.json'), manifest);
    }
    return { branchId: created.branchId, revision: created.revision };
  }

  async function bindSession({ projectId, workId, branchId = 'main', address }) {
    await open(projectId);
    const data = await readBindings();
    const sessionKey = address.kind === 'root' ? address.sessionId : address.childSessionId;
    const filtered = (data.bindings || []).filter(b => !(b.projectId === projectId && b.sessionKey === sessionKey));
    const entry = {
      projectId,
      workId,
      branchId,
      sessionKey,
      address,
      boundAt: new Date().toISOString(),
    };
    filtered.push(entry);
    await writeBindings({ bindings: filtered });
    return entry;
  }

  async function getBindingsForProject(projectId) {
    const data = await readBindings();
    return (data.bindings || []).filter(b => b.projectId === projectId);
  }

  async function findBindingBySession(sessionId) {
    const data = await readBindings();
    return (data.bindings || []).find(b => b.sessionKey === sessionId || b.address?.sessionId === sessionId) || null;
  }

  async function setViewFlags({ projectId, favorite, archived }) {
    const idx = await readIndex();
    const entry = idx.projects?.[projectId];
    if (!entry) {
      throw createNativeError({ code: ERROR_CODES.NOT_FOUND, message: `Project "${projectId}" not found`, stage: 'project-store' });
    }
    if (typeof favorite === 'boolean') entry.favorite = favorite;
    if (typeof archived === 'boolean') entry.archived = archived;
    entry.updatedAt = new Date().toISOString();
    await writeIndex(idx);
    return entry;
  }

  function workDirOf(project, workId) {
    const work = (project.works || []).find(w => w.workId === workId);
    if (!work) {
      throw createNativeError({ code: ERROR_CODES.NOT_FOUND, message: `Work "${workId}" not found`, stage: 'project-store' });
    }
    return assertInsideRoot(project.rootDir, join('works', workId));
  }

  async function scanLegacyProject(dirPath) {
    const abs = resolve(dirPath);
    if (!existsSync(abs)) {
      throw createNativeError({ code: ERROR_CODES.NOT_FOUND, message: 'Directory not found', stage: 'importer' });
    }
    const entries = await readdir(abs, { withFileTypes: true });
    const files = [];
    for (const e of entries) {
      const s = await stat(join(abs, e.name));
      files.push({ name: e.name, isDir: e.isDirectory(), size: s.size });
    }
    const hasFilmHtml = files.some(f => f.name === 'film.html' || f.name === 'index.html');
    const hasDotFilm = files.some(f => f.name === '.film' && f.isDir);
    return {
      sourceDir: abs,
      readOnly: true,
      hasFilmHtml,
      hasDotFilm,
      entries: files,
    };
  }

  async function registerAsset({ projectId, filePath, label }) {
    const project = await open(projectId);
    const srcAbs = resolve(String(filePath || ''));
    if (!existsSync(srcAbs)) {
      throw createNativeError({ code: ERROR_CODES.NOT_FOUND, message: 'Source asset file not found', stage: 'project-store' });
    }
    const s = await stat(srcAbs);
    if (!s.isFile()) {
      throw createNativeError({ code: ERROR_CODES.INVALID_INPUT, message: 'Asset path must be a file', stage: 'project-store' });
    }
    const assetId = `asset-${randomUUID().slice(0, 10)}`;
    const safeName = basename(srcAbs).replace(/[^\w.-]+/g, '_') || 'media.bin';
    const relPath = join('assets', assetId, safeName);
    const dstAbs = assertInsideRoot(project.rootDir, relPath);
    await mkdir(join(dstAbs, '..'), { recursive: true });
    await copyFile(srcAbs, dstAbs);
    const buf = await readFile(dstAbs);
    const digest = createHash('sha256').update(buf).digest('hex');

    const assetRecord = {
      assetId,
      label: label || safeName,
      fileName: safeName,
      relPath: relPath.replace(/\\/g, '/'),
      digest,
      bytes: s.size,
      registeredAt: new Date().toISOString(),
    };
    const manifest = {
      ...project.manifest,
      assets: [...(project.manifest?.assets || []), assetRecord],
      updatedAt: assetRecord.registeredAt,
    };
    await atomicWriteJson(join(project.rootDir, 'project.no996.json'), manifest);
    return assetRecord;
  }

  function resolveAssetPath(project, assetId) {
    if (!project || !assetId) return null;
    const entry = (project.manifest?.assets || []).find(a => a.assetId === assetId);
    if (!entry?.relPath) return null;
    try {
      const abs = assertInsideRoot(join(project.rootDir, 'assets'), relative(join(project.rootDir, 'assets'), join(project.rootDir, entry.relPath)));
      return existsSync(abs) ? abs : null;
    } catch {
      return null;
    }
  }

  return {
    list,
    open,
    createProject,
    createWork,
    createBranch,
    bindSession,
    getBindingsForProject,
    findBindingBySession,
    setViewFlags,
    workDirOf,
    scanLegacyProject,
    registerAsset,
    resolveAssetPath,
  };
}
