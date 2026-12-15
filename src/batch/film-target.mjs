/**
 * Where a batch work's film lives inside a person's project, and how a film that
 * was written for the project root has to name its files once it sits there.
 *
 * A work is a part film: `<project>/parts/<slug>/film.html`. OpenFilm already
 * treats `parts/*` as a compound clip's own film — its project is excluded from
 * the project list by `outerProject()`, and its files are served from the outer
 * project. Two levels below the root is therefore the base a part's `src` values
 * must resolve against, which is what `rebaseForPart` writes.
 *
 * Pure: no filesystem, no network. The caller decides where to write.
 */
import { randomUUID } from 'node:crypto';
import { join, resolve, sep } from 'node:path';

/** The folder OpenFilm reserves for a part film (`compound.mjs`). */
export const PART_DIR = 'parts';

const SLUG = /^[a-z0-9][a-z0-9-]{1,39}$/;
const ABSOLUTE = /^[A-Za-z]:[\\/]|^[\\/]/;
const EXTERNAL = /^(?:https?:|data:|blob:|file:)/i;

export function generateOpaqueWorkId(existingIds = new Set()) {
  for (let i = 0; i < 32; i++) {
    const candidate = `w-${randomUUID().replace(/-/g, '').slice(0, 8)}`;
    if (!existingIds.has(candidate)) {
      existingIds.add(candidate);
      return candidate;
    }
  }
  const fallback = `w-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  existingIds.add(fallback);
  return fallback;
}

/**
 * A folder name for one work: the id, lowercased and stripped to what every
 * filesystem takes. Stable for the same id, so reopening finds the same folder
 * instead of making a second one.
 */
export function workSlug(workId) {
  const slug = String(workId ?? '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (!SLUG.test(slug)) throw Object.assign(new Error('a work id must contain letters or digits'), { code: 'BATCH_WORK_ID' });
  return slug;
}

/** The part folder of a work, as the film plugin's routes name it: `parts/<slug>`. */
export function workFolder(workId) {
  return `${PART_DIR}/${workSlug(workId)}`;
}

/** Its film on disk, refusing any path that leaves the project. */
export function workFilmPath(projectRoot, workId) {
  if (typeof projectRoot !== 'string' || !projectRoot) throw Object.assign(new Error('a project folder is required'), { code: 'BATCH_PROJECT_ROOT' });
  const root = resolve(projectRoot);
  const file = join(root, PART_DIR, workSlug(workId), 'film.html');
  if (!file.startsWith(root + sep)) throw Object.assign(new Error('a work film must stay inside its project'), { code: 'BATCH_PATH_ESCAPE' });
  return file;
}

/** Its folder, created by the caller before the film is written there. */
export function workFolderPath(projectRoot, workId) {
  const file = workFilmPath(projectRoot, workId);
  return file.slice(0, file.length - '/film.html'.length);
}

/**
 * How a source written for the project root reaches the same file from a part:
 * `assets/a.mp4` → `../../assets/a.mp4`. Left alone: absolute paths, URLs, data
 * URIs, and anything already going up, since those were deliberate.
 */
export function rebaseSource(src, depth = 2) {
  if (typeof src !== 'string' || !src) return src;
  if (EXTERNAL.test(src) || ABSOLUTE.test(src) || src.startsWith('../') || src.startsWith('./')) return src;
  const up = '../'.repeat(Math.max(1, depth));
  return src.startsWith('/') ? src : `${up}${src}`;
}

/** The film value with every file reference it carries rebased for a part. */
export function rebaseForPart(film, depth = 2) {
  if (!film || typeof film !== 'object' || !Array.isArray(film.tracks)) {
    throw Object.assign(new Error('a film value with tracks is required'), { code: 'BATCH_FILM_SHAPE' });
  }
  const copy = structuredClone(film);
  for (const track of copy.tracks) {
    if (!track || typeof track !== 'object') continue;
    if (Array.isArray(track.clips)) {
      for (const clip of track.clips) {
        if (!clip || typeof clip !== 'object') continue;
        if (typeof clip.src === 'string') clip.src = rebaseSource(clip.src, depth);
        if (typeof clip.poster === 'string') clip.poster = rebaseSource(clip.poster, depth);
      }
    }
    if (track.captions && typeof track.captions === 'object' && typeof track.captions.src === 'string') {
      track.captions = { ...track.captions, src: rebaseSource(track.captions.src, depth) };
    }
  }
  if (copy.stage && typeof copy.stage.poster === 'string') copy.stage.poster = rebaseSource(copy.stage.poster, depth);
  return copy;
}

/** Every file reference in a film, for checking what a part still points at. */
export function filmSources(film) {
  const out = [];
  if (!film || !Array.isArray(film.tracks)) return out;
  for (const track of film.tracks) {
    for (const clip of Array.isArray(track?.clips) ? track.clips : []) {
      if (typeof clip?.src === 'string') out.push({ field: 'clip', src: clip.src });
      if (typeof clip?.poster === 'string') out.push({ field: 'poster', src: clip.poster });
    }
    if (typeof track?.captions?.src === 'string') out.push({ field: 'captions', src: track.captions.src });
  }
  if (typeof film.stage?.poster === 'string') out.push({ field: 'stage.poster', src: film.stage.poster });
  return out;
}
