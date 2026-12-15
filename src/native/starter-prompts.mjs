import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readFilmFile } from '../../vendor/film-doc.mjs';

// The first thing a new conversation offers. These are stable ids, not copy:
// the shell owns the words (and their translations), the Host owns *which*
// openers make sense for this project. No model call, no chat history, no cost.
// empty: footage path first, then script-from-zero; edited/storyboard stay cut-focused.
const SETS = Object.freeze({
  empty: ['from-talking', 'hands-off', 'from-script', 'from-template', 'guide-me'],
  storyboard: ['follow-storyboard', 'from-script', 'pacing-fix', 'new-opening', 'guide-me'],
  edited: ['plan-cut', 'hands-off', 'review-film', 'pacing-fix', 'guide-me'],
});
export const STARTER_IDS = Object.freeze(Object.values(SETS).flat());
export const MAX_STARTERS = 5;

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
