import { createNativeError, ERROR_CODES } from '../../contracts/errors.mjs';

export const WORK_MODES = Object.freeze(['auto', 'discuss', 'plan', 'produce']);
const MODE_RANK = Object.freeze({ discuss: 0, plan: 1, auto: 2, produce: 3 });

export function normalizeWorkMode(mode) {
  return WORK_MODES.includes(mode) ? mode : 'auto';
}

export function intersectPermissions(parentPolicy = {}, childPolicy = {}) {
  const parentMode = normalizeWorkMode(parentPolicy.mode ?? 'auto');
  const childMode = normalizeWorkMode(childPolicy.mode ?? parentMode);
  const effectiveMode = MODE_RANK[childMode] <= MODE_RANK[parentMode] ? childMode : parentMode;

  const parentAllowExport = Boolean(parentPolicy.allowExport);
  const childAllowExport = childPolicy.allowExport === undefined ? parentAllowExport : Boolean(childPolicy.allowExport);

  const parentTools = Array.isArray(parentPolicy.allowedTools) ? new Set(parentPolicy.allowedTools) : null;
  const childTools = Array.isArray(childPolicy.allowedTools) ? childPolicy.allowedTools : null;
  let allowedTools = null;
  if (parentTools && childTools) {
    allowedTools = childTools.filter(t => parentTools.has(t));
  } else if (parentTools) {
    allowedTools = [...parentTools];
  } else if (childTools) {
    allowedTools = [...childTools];
  }

  const parentBudget = typeof parentPolicy.maxBudget === 'number' ? parentPolicy.maxBudget : Infinity;
  const childBudget = typeof childPolicy.maxBudget === 'number' ? childPolicy.maxBudget : Infinity;
  const maxBudget = Math.min(parentBudget, childBudget);

  return {
    mode: effectiveMode,
    allowExport: parentAllowExport && childAllowExport,
    allowedTools,
    maxBudget: Number.isFinite(maxBudget) ? maxBudget : null,
  };
}

export function assertActionAllowed({ mode = 'auto', action, actorRole = 'user' }) {
  const normalized = normalizeWorkMode(mode);

  if (actorRole !== 'user' && action === 'commitMain') {
    throw createNativeError({
      code: ERROR_CODES.MODE_FORBIDDEN,
      message: 'Agents and subagents cannot mutate the main branch directly; submit a candidate instead',
      stage: 'work-policy',
    });
  }

  if (normalized === 'discuss' && (action === 'proposeCandidate' || action === 'commitMain' || action === 'export')) {
    throw createNativeError({
      code: ERROR_CODES.MODE_FORBIDDEN,
      message: `Action "${action}" is forbidden in discuss mode (read-only)`,
      stage: 'work-policy',
    });
  }

  if (normalized === 'plan' && (action === 'commitMain' || action === 'export')) {
    throw createNativeError({
      code: ERROR_CODES.MODE_FORBIDDEN,
      message: `Action "${action}" is forbidden in plan mode`,
      stage: 'work-policy',
    });
  }

  return true;
}
