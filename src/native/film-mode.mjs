/**
 * Film mode helpers — thin adapter over `mode-policy.mjs` (Protocol 2).
 */
import {
  FILM_PRESET,
  MODE_ORDER,
  initialState,
  isFilmAgent,
  modeOptions,
  normalizeState,
  presetOfAgent,
  transition,
  view,
} from './mode-policy.mjs';

export { FILM_PRESET, presetOfAgent, isFilmAgent };
export const FILM_MODE_ORDER = MODE_ORDER;

export function defaultFilmMode() {
  return initialState();
}

export function mergeFilmMode(current, patch = {}) {
  let state = normalizeState(current ?? initialState());
  const choice = patch?.choice ?? patch?.mode;
  const hasUserPatch = choice !== undefined || typeof patch?.autoExport === 'boolean';
  if (hasUserPatch) {
    state = transition(state, {
      type: 'user_patch',
      ...(choice !== undefined ? { choice } : {}),
      ...(typeof patch?.autoExport === 'boolean' ? { autoExport: patch.autoExport } : {}),
    });
  }
  if (state.choice === 'auto' && typeof patch?.effective === 'string') {
    state = transition(state, {
      type: 'agent_phase',
      phase: patch.effective,
      reason: typeof patch?.reason === 'string' ? patch.reason : '',
    });
  }
  return state;
}

export function filmModeView(state, scope = 'native', extra = {}) {
  return view(state ?? initialState(), scope, extra);
}

export function filmModeOptions() {
  return modeOptions();
}
