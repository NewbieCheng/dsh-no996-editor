/**
 * Session-scoped 制片模式 for DSH-native conversations running the film preset.
 *
 * The studio panel already had a 4-tier work mode, but it is keyed by
 * `(projectId, conversation)` and owned by the native agent service — a
 * conversation started straight from DSH's own composer never had one, so the
 * persona told the model to follow "会话模式" that did not exist.
 *
 * This module is the same state machine, keyed by DSH `sessionId`, and stays
 * pure so it can be unit-tested: storage and transport live elsewhere.
 */
import { WORK_MODES, WORK_MODE_META, normalizeWorkModeState, phaseOfWorkMode } from './work-mode.mjs';

/** The preset these controls belong to (see cordis.patch.yml). */
export const FILM_PRESET = 'openfilm-video-editing';

/**
 * Which preset an agent is actually running.
 *
 * A session records its preset in the header when DSH creates it, but a person
 * can switch preset on a live session (`agent-preset/selected`) — the header is
 * readonly, so the header alone can be stale. Prefer the Host's documented
 * agentPresets.presetForSession; its null or error never falls back to a stale header.
 */
export function presetOfAgent(agent, presets) {
  if (typeof presets?.presetForSession === 'function') {
    try {
      const id = presets.presetForSession(agent?.session);
      return typeof id === 'string' && id ? id : undefined;
    } catch { return undefined; }
  }
  const live = agent?.session?.projections?.faceOf?.('agentPreset')?.getSnapshot?.();
  if (typeof live === 'string' && live) return live;
  const header = agent?.session?.header?.agentPreset;
  return typeof header === 'string' ? header : undefined;
}

/** Is this agent the film preset's? The one predicate every entry point shares. */
export function isFilmAgent(agent, presets) {
  return presetOfAgent(agent, presets) === FILM_PRESET;
}

/** Order shown in the composer menu: the honest workflow order. */
export const FILM_MODE_ORDER = Object.freeze(['auto', 'design', 'batch', 'produce', 'chat']);

export function defaultFilmMode() {
  return normalizeWorkModeState({ mode: 'auto', effective: 'chat' });
}

/**
 * Apply one change. Mirrors the studio's `setWorkMode` rules so both surfaces
 * behave identically:
 * - a manual mode fixes the phase (§ the mode is the person's override);
 * - `auto` may move only its own live phase, and lands on `chat` when just switched;
 * - switching modes clears the previous reason instead of carrying it over.
 */
export function mergeFilmMode(current, patch = {}) {
  const base = normalizeWorkModeState(current ?? defaultFilmMode());
  const mode = WORK_MODES.includes(patch?.mode) ? patch.mode : base.mode;
  const switching = mode !== base.mode;
  let effective = base.effective;
  if (mode === 'auto') {
    const wanted = typeof patch?.effective === 'string' ? patch.effective : undefined;
    const allowed = wanted === 'chat' || wanted === 'design' || wanted === 'produce';
    effective = allowed ? wanted : (switching ? 'chat' : base.effective);
  } else {
    effective = phaseOfWorkMode({ mode });
  }
  const autoExport = typeof patch?.autoExport === 'boolean' ? patch.autoExport : base.autoExport;
  const reason = switching
    ? ''
    : (typeof patch?.reason === 'string' ? patch.reason.trim().slice(0, 120) : base.reason);
  return normalizeWorkModeState({
    mode, effective, autoExport, reason,
    updatedAt: Math.max(Date.now(), base.updatedAt + 1),
  });
}

/** Everything the composer and the settings page need to draw one state. */
export function filmModeView(state) {
  const normalized = normalizeWorkModeState(state ?? defaultFilmMode());
  const meta = WORK_MODE_META[normalized.mode] ?? WORK_MODE_META.auto;
  return Object.freeze({
    mode: normalized.mode,
    effective: normalized.effective,
    phase: phaseOfWorkMode(normalized),
    autoExport: normalized.autoExport,
    label: meta.label,
    shortLabel: meta.shortLabel,
    description: meta.description,
    reason: normalized.reason,
    updatedAt: normalized.updatedAt,
  });
}

/** The menu in one list, so the client never hard-codes wording. */
export function filmModeOptions() {
  return FILM_MODE_ORDER.map(id => {
    const meta = WORK_MODE_META[id];
    return Object.freeze({ id, label: meta.label, shortLabel: meta.shortLabel, description: meta.description });
  });
}
