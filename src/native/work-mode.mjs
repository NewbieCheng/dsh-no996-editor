/**
 * Session-scoped work mode compatibility facade over `mode-policy.mjs` (Protocol 2).
 *
 * Batch is a task workflow, not a mode choice. Choices are strictly:
 * `auto` | `chat` | `design` | `produce`.
 */
import {
  EFFECTIVE_PHASES,
  MODE_CHOICES,
  MODE_CHOICE_META,
  normalizeState,
  phaseOfState,
  promptLineForMode,
} from './mode-policy.mjs';

export const WORK_MODES = MODE_CHOICES;
export { EFFECTIVE_PHASES };
export const WORK_MODE_META = MODE_CHOICE_META;

export function phaseOfWorkMode(raw) {
  return phaseOfState(raw);
}

export function normalizeWorkModeState(raw) {
  const s = normalizeState(raw);
  return {
    protocol: 2,
    mode: s.choice,
    choice: s.choice,
    effective: s.effective,
    autoExport: s.autoExport,
    reason: s.reason,
    reasonCode: s.reasonCode,
    revision: s.revision,
    updatedAt: s.updatedAt,
    seq: s.seq,
  };
}

export function promptPrefixForWorkMode(rawState, scope = 'bound') {
  return promptLineForMode(rawState, scope);
}
