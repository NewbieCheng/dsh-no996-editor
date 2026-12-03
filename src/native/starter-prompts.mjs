import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readFilmFile } from '../../vendor/film-doc.mjs';

// The first thing a new conversation offers. These are stable ids, not copy:
// the shell owns the words (and their translations), the Host owns *which*
// three make sense for this project. No model call, no chat history, no cost.
const SETS = Object.freeze({
  empty: ['start-brief', 'explore-kinds', 'from-template'],
  storyboard: ['follow-storyboard', 'pacing-fix', 'new-opening'],
  edited: ['plan-cut', 'follow-plan', 'review-film'],
});
export const STARTER_IDS = Object.freeze(Object.values(SETS).flat());
export const MAX_STARTERS = 3;

/** Only public project facts decide the set: no conversation, no file names. */
export function starterPromptsFor({ hasClips, hasStoryboard } = {}) {
  // Only literal true counts: a string or object from a careless caller must
  // not silently switch the advice, so an unknown state reads as "new project".
  const clips = hasClips === true;
  const storyboard = hasStoryboard === true;
  const set = storyboard && !clips ? SETS.storyboard : clips ? SETS.edited : SETS.empty;
  return set.slice(0, MAX_STARTERS);
}

/** Resolve the ID using the active Studio before reading optional opener facts. */
export function createProjectStarters(verifyProject) {
  return async projectId => {
    const { path } = await verifyProject(projectId);
    const [film, hasStoryboard] = await Promise.all([
      readFile(join(path, 'film.html'), 'utf8').then(readFilmFile).catch(() => null),
      access(join(path, '.film', 'storyboard.json')).then(() => true, () => false),
    ]);
    return starterPromptsFor({
      hasClips: (film?.doc?.tracks ?? []).some(track => track.clips?.some(clip => !clip.disabled)),
      hasStoryboard,
    });
  };
}
