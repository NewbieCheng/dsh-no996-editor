/**
 * Pure step-admission and pre-execution authorization policy for film tools.
 *
 * Guarantees:
 * - Unknown / restoring / unbound state NEVER defaults to `produce`.
 * - Registration order has zero effect on admission decisions.
 * - Pre-execution re-checks live scope, phase, and action classification.
 */
import { FILM_TOOL_CATALOG, TOOL_GROUPS, catalogEntryOf } from '../tools/film-tool-catalog.mjs';
import { phaseOfState } from './mode-policy.mjs';

const PHASE_RANK = Object.freeze({ chat: 0, design: 1, produce: 2 });

/**
 * Pure step-admission decision for a catalog entry given a verified snapshot.
 *
 * @param {object} entry - Catalog entry from `FILM_TOOL_CATALOG`
 * @param {object} snapshot
 * @param {boolean} snapshot.isFilmPreset
 * @param {'native'|'bound'|'work'|'stage'|'unknown'} snapshot.scope
 * @param {'chat'|'design'|'produce'|undefined} snapshot.phase
 * @param {boolean} [snapshot.stageActive]
 * @param {boolean} [snapshot.isChildWork]
 * @returns {{ allow: boolean, reasonCode: string }}
 */
export function decide(entry, snapshot = {}) {
  if (!entry || typeof entry !== 'object') {
    return { allow: false, reasonCode: 'UNKNOWN_TOOL' };
  }
  if (!snapshot.isFilmPreset) {
    return { allow: false, reasonCode: 'NOT_FILM_PRESET' };
  }

  const scope = snapshot.scope || 'unknown';
  if (scope === 'unknown' || scope === 'restoring') {
    // Only mode & guide can run while scope is restoring/unknown — never project write tools.
    if (entry.name === 'no996_mode' || entry.name === 'no996_guide') {
      return { allow: true, reasonCode: 'ALLOW_DIAGNOSTIC_CORE' };
    }
    return { allow: false, reasonCode: 'SCOPE_UNRESOLVED' };
  }

  // Child work sessions cannot recursively spawn batches.
  if (entry.name === 'no996_batch' && (scope === 'work' || snapshot.isChildWork)) {
    return { allow: false, reasonCode: 'CHILD_NO_RECURSIVE_BATCH' };
  }

  // Stage tool requires an active runtime preview stage.
  if (entry.name === 'no996_runtime_preview_edit') {
    if (!snapshot.stageActive) return { allow: false, reasonCode: 'STAGE_INACTIVE' };
    return { allow: true, reasonCode: 'ALLOW_STAGE' };
  }

  // Export is never available on a placeholder stage without a real editable film.
  if (entry.name === 'no996_export' && snapshot.stageActive && scope === 'stage') {
    return { allow: false, reasonCode: 'STAGE_NO_EXPORT' };
  }

  const effectiveScope = scope === 'stage' ? 'bound' : scope;
  if (!entry.scopes.includes(effectiveScope)) {
    return { allow: false, reasonCode: effectiveScope === 'native' ? 'PROJECT_UNBOUND' : 'SCOPE_DISALLOWED' };
  }

  // Fail-closed: missing/unknown phase is treated as 'chat', never 'produce'.
  const phase = snapshot.phase && Object.hasOwn(PHASE_RANK, snapshot.phase)
    ? snapshot.phase
    : 'chat';

  const requiredRank = PHASE_RANK[entry.minPhase] ?? PHASE_RANK.produce;
  const currentRank = PHASE_RANK[phase] ?? PHASE_RANK.chat;
  if (currentRank < requiredRank) {
    return { allow: false, reasonCode: `PHASE_${phase.toUpperCase()}_BELOW_${entry.minPhase.toUpperCase()}` };
  }

  return { allow: true, reasonCode: 'ALLOW' };
}

/**
 * Pure pre-execution action authorization.
 * Re-checks live state and concrete parsed arguments right before `execute()`.
 */
export function authorizeAction(entryOrName, parsedArgs, liveState = {}) {
  const entry = typeof entryOrName === 'string' ? catalogEntryOf(entryOrName) : entryOrName;
  if (!entry) {
    return { allow: false, reasonCode: 'UNKNOWN_TOOL', retryable: false, nextAction: 'CHECK_CAPABILITY' };
  }

  const baseDecision = decide(entry, liveState);
  if (!baseDecision.allow) {
    return {
      allow: false,
      reasonCode: baseDecision.reasonCode,
      retryable: false,
      nextAction: baseDecision.reasonCode === 'PROJECT_UNBOUND' ? 'OPEN_PROJECT' : 'WAIT_USER',
    };
  }

  const effects = typeof entry.classify === 'function' ? entry.classify(parsedArgs) : entry.effects;
  if (!Array.isArray(effects) || effects.length === 0) {
    return {
      allow: false,
      reasonCode: 'UNCLASSIFIED_ACTION',
      retryable: false,
      nextAction: 'CORRECT_ARGUMENTS',
    };
  }

  const phase = liveState.phase && Object.hasOwn(PHASE_RANK, liveState.phase)
    ? liveState.phase
    : 'chat';

  if (phase === 'chat') {
    if (effects.some((e) => e === 'write' || e === 'dispatch' || e === 'export' || e === 'network')) {
      return {
        allow: false,
        reasonCode: 'MODE_CHAT_READ_ONLY',
        retryable: false,
        nextAction: 'WAIT_USER',
      };
    }
  }

  if (phase === 'design') {
    if (effects.some((e) => e === 'write' || e === 'export')) {
      return {
        allow: false,
        reasonCode: 'MODE_DESIGN_NO_WRITE',
        retryable: false,
        nextAction: 'WAIT_USER',
      };
    }
    if (effects.includes('dispatch')) {
      return {
        allow: false,
        reasonCode: 'MODE_DESIGN_NO_DISPATCH',
        retryable: false,
        nextAction: 'WAIT_USER',
      };
    }
  }

  return { allow: true, reasonCode: 'ALLOW', effects };
}

/**
 * Build a capability-group summary for UI menus and diagnostics.
 * Never claims live model-step count (`measured: false`).
 */
export function summarizeCatalogForMode(state, scope = 'bound', { stageActive = false } = {}) {
  const phase = state ? phaseOfState(state) : 'chat';
  const snapshot = {
    isFilmPreset: true,
    scope,
    phase,
    stageActive,
    isChildWork: scope === 'work',
  };
  const groups = new Map();
  let eligible = 0;
  const reasonCounts = {};

  for (const entry of FILM_TOOL_CATALOG) {
    const res = decide(entry, snapshot);
    if (res.allow) {
      eligible += 1;
      const g = groups.get(entry.group) ?? { id: entry.group, label: TOOL_GROUPS[entry.group] || entry.group, tools: [] };
      g.tools.push(entry.name);
      groups.set(entry.group, g);
    } else {
      reasonCounts[res.reasonCode] = (reasonCounts[res.reasonCode] || 0) + 1;
    }
  }

  return {
    total: FILM_TOOL_CATALOG.length,
    eligible,
    visible: eligible,
    phase,
    scope,
    groups: [...groups.values()],
    reasonCounts,
    measured: false,
    basis: 'policy-catalog-estimate',
  };
}
