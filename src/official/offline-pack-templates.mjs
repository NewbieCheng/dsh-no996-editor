import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { filmHtml, readFilmFile } from '../../vendor/film-doc.mjs';
import { offlineAssetLibrary } from '../film/offline-asset-store.mjs';

const idPattern = /^templates\/[a-z0-9][a-z0-9-]{0,63}$/;
const sourcePattern = /^[A-Za-z0-9][A-Za-z0-9_-]*(?:[.][A-Za-z0-9_-]+)+(?:\/[A-Za-z0-9][A-Za-z0-9_.-]*)*$/;
const clean = (value, length) => typeof value === 'string' ? value.trim().slice(0, length) : '';

/** Read only the verified store. Separate namespace, no writes into My Templates. */
export async function listOfflineTemplates(root = offlineAssetLibrary()) {
  if (!root) return [];
  const catalog = JSON.parse(await readFile(join(root, 'index.json'), 'utf8'));
  const result = new Map();
  for (const item of catalog.items ?? []) {
    if (item?.cat !== 'template' || !idPattern.test(item.id) || result.has(item.id)) continue;
    const folder = join(root, ...item.id.split('/'));
    if (!(await lstat(join(folder, 'saved.json')).catch(() => null))?.isFile()) continue;
    result.set(item.id, { id: item.id, title: clean(item.name?.en, 80) || item.id.slice(10), titleZh: clean(item.name?.['zh-CN'], 80), description: clean(item.about?.en ?? item.description?.en, 200), descriptionZh: clean(item.about?.['zh-CN'] ?? item.description?.['zh-CN'], 200) });
  }
  return [...result.values()];
}

export async function createOfflineTemplateProject({ id, root = offlineAssetLibrary(), parentDir, register }) {
  const candidates = await listOfflineTemplates(root);
  const selected = candidates.find(item => item.id === id);
  if (!selected) throw Object.assign(new Error('Offline template is unavailable'), { code: 'TEMPLATE_INPUT' });
  const source = join(root, ...id.split('/'));
  const manifest = JSON.parse(await readFile(join(source, 'saved.json'), 'utf8'));
  if (manifest.version !== 2 || manifest.kind !== 'group' || !Array.isArray(manifest.clips) || !manifest.clips.length || manifest.clips.length > 800) throw Error('Unsupported asset template layout');
  const tracks = [];
  for (const [index, item] of manifest.clips.entries()) {
    const clip = item?.clip;
    if (!Number.isSafeInteger(item?.track) || item.track < 0 || item.track >= 64 || !sourcePattern.test(clip?.src) || !Number.isFinite(item.at) || item.at < 0) throw Error('Invalid asset template clip');
    if (!(await lstat(join(source, 'files', ...clip.src.split('/')))).isFile()) throw Error('Offline template clip is missing');
    const track = tracks[item.track] ??= { clips: [] };
    track.clips.push({ ...clip, id: 'asset-' + (index + 1), src: 'assets/' + clip.src, at: item.at });
  }
  const film = filmHtml({ stage: manifest.stage ?? { w: 1920, h: 1080 }, tracks: Array.from(tracks, track => track ?? { clips: [] }), ...(manifest.keyframes && { keyframes: manifest.keyframes }) });
  if (!readFilmFile(film).doc) throw Error('Unsupported asset template film');
  await mkdir(parentDir, { recursive: true });
  const target = await mkdtemp(join(parentDir, 'No996-' + id.slice(10) + '-'));
  let registered = false;
  let count = 0;
  let total = 0;
  async function copy(from, to) {
    for (const child of await readdir(from, { withFileTypes: true })) {
      const next = join(from, child.name), dest = join(to, child.name);
      if (child.isDirectory()) { await copy(next, dest); continue; }
      if (!child.isFile() || ++count > 2000 || (total += (await lstat(next)).size) > 48 * 1024 * 1024) throw Error('Unexpected offline template asset');
      await mkdir(dirname(dest), { recursive: true });
      await copyFile(next, dest, constants.COPYFILE_EXCL);
    }
  }
  try {
    await copy(join(source, 'files'), join(target, 'assets'));
    await writeFile(join(target, 'film.html'), film, { flag: 'wx' });
    registered = true; // On an uncertain registration result keep the prepared project, as with existing templates.
    const receipt = await register(target);
    if (typeof receipt?.id !== 'string') throw Error('Project registration unconfirmed');
    return { projectId: receipt.id };
  } finally {
    if (!registered) await rm(target, { recursive: true, force: true });
  }
}
