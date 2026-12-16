import { mkdir, readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { videosFolder, windowsFolder } from 'openfilm/kernel/locations';
import { writeAtomic } from 'openfilm/kernel/server/atomic';

// Read only registration and display data. Never clone a DSH profile, credentials,
// ownership records, chat bindings or the contents of a project directory.
async function read(file) {
  try {
    const value = JSON.parse(await readFile(file, 'utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SyntaxError('Invalid project settings');
    return value;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function registry(home) {
  let damaged = false;
  for (const name of ['studio.json', 'studio.json.backup']) {
    try {
      const data = await read(join(home, name));
      if (!data) continue;
      if (Array.isArray(data.recent)) return data;
      damaged = true;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      damaged = true;
    }
  }
  if (damaged) throw new Error('Cannot read the previous Studio project index or its backup');
  return { recent: [], folders: [] };
}

const absolute = path => typeof path === 'string' && isAbsolute(path);
const validId = id => typeof id === 'string' && /^[\w-]{1,128}$/.test(id);
const pathKey = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const save = (file, data) => writeAtomic(file, JSON.stringify(data, null, 2) + '\n');

export function desktopLibrary(env = process.env, home = homedir()) {
  const studio = resolve(env.OPENFILM_HOME || join(home, '.openfilm'));
  return {
    studio, shared: resolve(env.OPENFILM_SHARED_HOME || studio),
    desktop: resolve(env.DSH_HOME || join(home, '.dsh')),
    library: env.OPENFILM_LIBRARY, saved: env.OPENFILM_SAVED,
    exports: env.OPENFILM_EXPORTS || (env.OPENFILM_HOME ? join(studio, 'exports') : null),
    home,
  };
}

// Run before the child starts. The receipt is committed last: a partial run can
// safely resume, but later user changes (including removals) are never replayed.
export async function importProjects(root, source) {
  const receipt = join(root, 'project-import-v1.json');
  const prior = await read(receipt);
  if (prior?.version === 1 && absolute(prior.library)) return prior;
  const studio = join(root, 'openfilm-home');
  const plugin = join(root, 'dsh-home', 'no996-openfilm');
  if (pathKey(studio) === pathKey(source.studio) || pathKey(join(root, 'dsh-home')) === pathKey(source.desktop)) {
    throw new Error('Desktop and editing storage must be separate');
  }
  await mkdir(studio, { recursive: true });
  await mkdir(plugin, { recursive: true });
  const settings = await read(join(source.shared, 'prefs.json')) ?? {};
  const own = source.shared === source.studio ? settings : await read(join(source.studio, 'prefs.json')) ?? {};
  const prefsPath = join(studio, 'prefs.json');
  const prefs = await read(prefsPath) ?? {};
  for (const key of ['projectsFolder', 'savedFolder', 'videosFolder']) {
    const path = settings[key] ?? own[key];
    if (!Object.hasOwn(prefs, key) && absolute(path)) prefs[key] = path;
  }
  const library = absolute(source.library) ? source.library : join(absolute(prefs.videosFolder) ? prefs.videosFolder :
    videosFolder({ home: source.home, kept: () => null, keep: () => {} }), 'OpenFilm', 'Projects');
  const indexes = [await registry(studio), await registry(source.studio)];
  // Earlier experimental builds allocated w1, w2, ... on each cold start.
  if (source.previousWorkers) {
    const dirs = await readdir(source.previousWorkers, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    for (const dir of dirs) if (dir.isDirectory() && /^w\d+$/.test(dir.name)) {
      indexes.push(await registry(join(source.previousWorkers, dir.name, 'openfilm-home')));
    }
  }
  const recent = [], folders = [], ids = new Set(), paths = new Set(), folderIds = new Set();
  for (const index of indexes) {
    for (const f of Array.isArray(index.folders) ? index.folders : []) {
      if (!validId(f?.id) || typeof f.name !== 'string' || folderIds.has(f.id)) continue;
      folderIds.add(f.id);
      folders.push({ id: f.id, name: f.name, createdAt: f.createdAt, ...(validId(f.parentId) ? { parentId: f.parentId } : {}) });
    }
    for (const item of index.recent) {
      if (!validId(item?.id) || !absolute(item.path) || ids.has(item.id) || paths.has(pathKey(item.path))) continue;
      ids.add(item.id);
      paths.add(pathKey(item.path));
      recent.push({ id: item.id, path: item.path, openedAt: Number(item.openedAt) || 0,
        ...(validId(item.folderId) ? { folderId: item.folderId } : {}),
        ...(item.unlisted === true ? { unlisted: true } : {}), ...(item.offSidebar === true ? { offSidebar: true } : {}) });
    }
  }
  const oldPlugin = join(source.desktop, 'no996-openfilm');
  const titles = await read(join(oldPlugin, 'editing-prefs.json'));
  const projects = Object.create(null);
  for (const id of ids) {
    const row = titles?.projects?.[id];
    if (row?.pinned || row?.title) projects[id] = { pinned: row.pinned === true, ...(typeof row.title === 'string' ? { title: row.title } : {}) };
  }
  const previous = await read(join(oldPlugin, 'preferences.json')) ?? {};
  const choices = {};
  for (const key of ['onboardingCompleted', 'defaultTemplateId', 'customRatio', 'customSeconds', 'customLanguage']) {
    if (['boolean', 'number', 'string'].includes(typeof previous[key])) choices[key] = previous[key];
  }
  if (ids.has(previous.lastProjectId)) choices.lastProjectId = previous.lastProjectId;
  for (const [name, data] of [['preferences.json', choices], ['editing-prefs.json', { version: 1, projects }]]) {
    const file = join(plugin, name);
    if (!await read(file)) await save(file, data);
  }
  await save(prefsPath, prefs);
  await save(join(studio, 'studio.json'), { recent, folders });
  await save(join(studio, 'studio.json.backup'), { recent, folders });
  const result = { version: 1, library, count: recent.length,
    ...(absolute(source.saved) ? { saved: source.saved } : {}),
    exports: absolute(source.exports) ? source.exports : process.platform === 'win32' ? windowsFolder('Desktop') : join(source.home, 'Desktop') };
  await save(receipt, result);
  return result;
}
