/**
 * Privacy-minimal structured tracing for film mode, tool policy, skill resolution,
 * batch transitions, and turn lifecycle.
 *
 * Reuses the existing `diagLog` ring/disk pipeline; never records prompts,
 * model thoughts, skill body text, absolute paths, credentials, or raw sessionIds.
 */
import { createHash, randomBytes } from 'node:crypto';

const PROCESS_SALT = randomBytes(16).toString('hex');

export const CHAT_DIAG_EVENTS = Object.freeze([
  'CHAT_SESSION_CLICK',
  'CHAT_SESSION_SWITCH',
  'CHAT_DRAFT_CREATE',
  'CHAT_SESSION_CREATE',
  'CHAT_ATTACH_START',
  'CHAT_ATTACH_REUSE',
  'CHAT_ATTACH_DUPLICATE',
  'CHAT_ATTACH_READY',
  'CHAT_HISTORY_LOAD',
  'CHAT_HISTORY_MERGE',
  'CHAT_DUPLICATE_DROP',
  'CHAT_STALE_RESPONSE',
  'CHAT_INPUT_BLOCKED',
  'CHAT_UI_STALL',
  'CHAT_OVERLAY_BLOCKED',
  'CHAT_STREAM_RECONNECT',
  'CHAT_TURN_SETTLED',
]);

export const TOOL_MODE_DIAG_EVENTS = Object.freeze([
  'MODE_RESOLVED',
  'MODE_CHANGED',
  'AUTO_PHASE_SELECTED',
  'TOOL_VISIBILITY',
  'TOOL_CALL_START',
  'TOOL_CALL_END',
  'TOOL_DENIED',
  'TOOL_HISTORY_PROJECTED',
  'TOOL_ACTIVITY_UNKNOWN',
  'I18N_KEY_MISSING',
  'SESSION_STATUS_CHANGED',
]);

export const WORKBENCH_DIAG_EVENTS = Object.freeze([
  'WORKBENCH_OPEN_REQUEST',
  'WORKBENCH_OPEN_BLOCKED',
  'WORKBENCH_OPEN_READY',
  'WORKBENCH_OPEN_FAILED',
  'WORKBENCH_CHANGED',
  'WORKBENCH_DRAFT_ADOPTED',
  'WORKBENCH_UNEXPECTED_RESET',
  'EDITOR_MOUNT_START',
  'EDITOR_MOUNT_READY',
  'EDITOR_UNMOUNT',
  'EDITOR_INSTANCE_CONFLICT',
  'EDITOR_INTERACTION_BLOCKED',
  'EDITOR_LONG_TASK',
  'EDITOR_HEARTBEAT_TIMEOUT',
  'EDITOR_RECOVERY',
]);

export const FILM_TRACE_EVENTS = Object.freeze([
  'MODE_CHANGE',
  'SCOPE_CHECK',
  'POLICY_EVALUATED',
  'SKILL_RESOLVED',
  'TOOL_RESULT',
  'BATCH_TRANSITION',
  'TURN_END',
  ...CHAT_DIAG_EVENTS,
  ...TOOL_MODE_DIAG_EVENTS,
  ...WORKBENCH_DIAG_EVENTS,
]);

const EVENT_SET = new Set(FILM_TRACE_EVENTS);

const CHAT_COMMON_FIELDS = ['sessionHash', 'requestHash', 'source', 'reason', 'durationMs', 'status'];
const ALLOWED_FIELDS = Object.freeze({
  MODE_CHANGE: ['source', 'from', 'to', 'revision', 'applyStatus', 'durationMs', 'resultCode'],
  SCOPE_CHECK: ['presetMatch', 'scopeKind', 'archiveState', 'restoreResult', 'resultCode'],
  POLICY_EVALUATED: ['phase', 'policyVersion', 'catalogCount', 'eligibleCount', 'reasonCounts', 'basis'],
  SKILL_RESOLVED: ['source', 'invocation', 'resultCode', 'count', 'sizeBucket', 'cacheHit'],
  TOOL_RESULT: ['tool', 'action', 'durationMs', 'outcome', 'reasonCode', 'retryable'],
  BATCH_TRANSITION: ['total', 'done', 'failed', 'status', 'needsAttention', 'source'],
  TURN_END: ['status', 'source', 'durationMs', 'resultCode'],
  CHAT_SESSION_CLICK: [...CHAT_COMMON_FIELDS, 'targetDraft'],
  CHAT_SESSION_SWITCH: [...CHAT_COMMON_FIELDS, 'toDraft'],
  CHAT_DRAFT_CREATE: [...CHAT_COMMON_FIELDS],
  CHAT_SESSION_CREATE: [...CHAT_COMMON_FIELDS, 'fromDraft'],
  CHAT_ATTACH_START: [...CHAT_COMMON_FIELDS, 'resumed'],
  CHAT_ATTACH_REUSE: [...CHAT_COMMON_FIELDS],
  CHAT_ATTACH_DUPLICATE: [...CHAT_COMMON_FIELDS, 'coalesced'],
  CHAT_ATTACH_READY: [...CHAT_COMMON_FIELDS, 'resumed'],
  CHAT_HISTORY_LOAD: [...CHAT_COMMON_FIELDS, 'count', 'paging'],
  CHAT_HISTORY_MERGE: [...CHAT_COMMON_FIELDS, 'beforeCount', 'incomingCount', 'duplicateCount', 'afterCount'],
  CHAT_DUPLICATE_DROP: [...CHAT_COMMON_FIELDS, 'duplicateCount', 'kind'],
  CHAT_STALE_RESPONSE: [...CHAT_COMMON_FIELDS],
  CHAT_INPUT_BLOCKED: [...CHAT_COMMON_FIELDS],
  CHAT_UI_STALL: [...CHAT_COMMON_FIELDS, 'name'],
  CHAT_OVERLAY_BLOCKED: [...CHAT_COMMON_FIELDS, 'target'],
  CHAT_STREAM_RECONNECT: [...CHAT_COMMON_FIELDS, 'attempts'],
  CHAT_TURN_SETTLED: [...CHAT_COMMON_FIELDS, 'hasError'],
  MODE_RESOLVED: ['sessionHash', 'choice', 'effective', 'scope', 'autoExport', 'visibleFilmTools', 'reasonCode'],
  MODE_CHANGED: ['sessionHash', 'source', 'from', 'to', 'effective', 'autoExport', 'revision'],
  AUTO_PHASE_SELECTED: ['sessionHash', 'from', 'to', 'reasonCode'],
  TOOL_VISIBILITY: ['sessionHash', 'phase', 'scope', 'visibleFilmTools', 'catalogCount'],
  TOOL_CALL_START: ['sessionHash', 'tool', 'act'],
  TOOL_CALL_END: ['sessionHash', 'tool', 'outcome', 'errorCode', 'durationMs'],
  TOOL_DENIED: ['sessionHash', 'tool', 'phase', 'reasonCode'],
  TOOL_HISTORY_PROJECTED: ['sessionHash', 'totalTools', 'knownTools', 'unknownTools', 'durationMs'],
  TOOL_ACTIVITY_UNKNOWN: ['sessionHash', 'tool'],
  I18N_KEY_MISSING: ['key'],
  SESSION_STATUS_CHANGED: ['sessionHash', 'status', 'running'],
  WORKBENCH_OPEN_REQUEST: ['workbench', 'source'],
  WORKBENCH_OPEN_BLOCKED: ['workbench', 'reason'],
  WORKBENCH_OPEN_READY: ['workbench', 'durationMs'],
  WORKBENCH_OPEN_FAILED: ['workbench', 'reason', 'durationMs'],
  WORKBENCH_CHANGED: ['previous', 'next', 'trigger'],
  WORKBENCH_DRAFT_ADOPTED: ['workbench', 'reason'],
  WORKBENCH_UNEXPECTED_RESET: ['previous', 'next', 'trigger', 'projectChanged', 'conversationChanged', 'userInitiated'],
  EDITOR_MOUNT_START: ['workbench'],
  EDITOR_MOUNT_READY: ['workbench', 'durationMs'],
  EDITOR_UNMOUNT: ['workbench'],
  EDITOR_INSTANCE_CONFLICT: ['workbench', 'editorInstances'],
  EDITOR_INTERACTION_BLOCKED: ['workbench', 'reason'],
  EDITOR_LONG_TASK: ['workbench', 'durationMs'],
  EDITOR_HEARTBEAT_TIMEOUT: ['workbench', 'phase', 'durationMs'],
  EDITOR_RECOVERY: ['workbench', 'action', 'outcome'],
});

export function newTraceId(prefix = 'req') {
  const safePrefix = /^(?:project|ui|http|req|rpc|bind|sse)$/.test(prefix) ? prefix : 'req';
  return `${safePrefix}-${randomBytes(6).toString('hex')}`;
}

export function saltedDigest(raw) {
  if (typeof raw !== 'string' || !raw) return '';
  return createHash('sha256').update(`${PROCESS_SALT}:${raw}`).digest('hex').slice(0, 10);
}

function sanitizeField(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value) : null;
  if (typeof value === 'string') {
    // Strip anything resembling an absolute path or email or token.
    if (/[A-Za-z]:[\\/]|^\/(?:Users|home|var|tmp|opt|etc)\/|@|Bearer\s|sk-/i.test(value)) {
      return '[redacted]';
    }
    return value.slice(0, 64);
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const out = {};
    let count = 0;
    for (const [k, v] of Object.entries(value)) {
      if (count >= 12) break;
      if (typeof v === 'number' && Number.isFinite(v)) {
        out[String(k).slice(0, 40)] = Math.round(v);
        count += 1;
      }
    }
    return out;
  }
  return undefined;
}

export function createFilmTrace({ diagLog, log } = {}) {
  const ring = [];
  const MAX_RING = 120;

  function emit(event, fields = {}, { traceId, parentTrace, level } = {}) {
    if (!EVENT_SET.has(event)) return null;
    const allow = ALLOWED_FIELDS[event] || [];
    const safe = {};
    for (const key of allow) {
      if (fields[key] === undefined) continue;
      const cleaned = sanitizeField(fields[key]);
      if (cleaned !== undefined) safe[key] = cleaned;
    }

    const resolvedLevel = level
      || (safe.outcome === 'error' || safe.applyStatus === 'error' ? 'error'
        : (safe.outcome === 'denied' || safe.applyStatus === 'conflict' ? 'warn' : 'info'));
    const tid = typeof traceId === 'string' && traceId ? traceId : newTraceId('req');
    const record = {
      ts: new Date().toISOString(),
      event,
      level: resolvedLevel,
      traceId: tid,
      ...(typeof parentTrace === 'string' && parentTrace ? { parentTrace: parentTrace.slice(0, 56) } : {}),
      detail: safe,
    };

    ring.push(record);
    if (ring.length > MAX_RING) ring.splice(0, ring.length - MAX_RING);

    try {
      const writer = diagLog?.[resolvedLevel] ?? diagLog?.info;
      if (typeof writer === 'function') {
        writer({
          layer: 'native-agent',
          code: event,
          traceId: tid,
          durationMs: typeof safe.durationMs === 'number' ? safe.durationMs : undefined,
          summary: `${event}${safe.resultCode ? ` (${safe.resultCode})` : safe.outcome ? ` (${safe.outcome})` : ''}`,
          detail: safe,
        });
      }
    } catch { /* diagnostic failure must never block editing */ }

    try {
      log?.debug?.(`film-trace:${event}`, safe);
    } catch { /* ignore */ }

    return record;
  }

  return Object.freeze({
    emit,
    recent: (limit = 40) => ring.slice(-Math.max(1, Math.min(MAX_RING, limit))),
    saltedDigest,
    newTraceId,
  });
}
