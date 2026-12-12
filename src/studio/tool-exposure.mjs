/**
 * Thin compatibility wrapper over `film-tool-catalog.mjs` and `step-policy.mjs`.
 *
 * Unknown/missing phase is treated conservatively as `chat` (never `produce`).
 * Batch is a task workflow, not a mode.
 */
import { FILM_TOOL_CATALOG, catalogEntryOf } from '../tools/film-tool-catalog.mjs';
import { decide } from '../native/step-policy.mjs';
import { phaseOfState } from '../native/mode-policy.mjs';

export const CORE_TOOL_NAMES = Object.freeze(
  FILM_TOOL_CATALOG.filter((e) => e.minPhase === 'chat' && e.scopes.includes('bound')).map((e) => e.name),
);

export const PLANNING_TOOL_NAMES = Object.freeze(
  FILM_TOOL_CATALOG.filter((e) => e.minPhase === 'design' && e.scopes.includes('bound')).map((e) => e.name),
);

/** phase: 'chat' | 'design' | 'produce' | undefined; unknown/missing is conservative ('chat'). */
export function toolVisibleInMode(name, phase) {
  const entry = catalogEntryOf(name);
  if (!entry) return false;
  return decide(entry, {
    isFilmPreset: true,
    scope: 'bound',
    phase: phase === 'design' || phase === 'produce' || phase === 'chat' ? phase : 'chat',
  }).allow;
}

export function visibleToolNames(names, phase) {
  return names.filter((name) => toolVisibleInMode(name, phase));
}

export function toolVisibleForWorkMode(name, state, scope = 'bound') {
  const entry = catalogEntryOf(name);
  if (!entry) return false;
  const phase = state && typeof state === 'object' ? phaseOfState(state) : 'chat';
  return decide(entry, {
    isFilmPreset: true,
    scope,
    phase,
  }).allow;
}
