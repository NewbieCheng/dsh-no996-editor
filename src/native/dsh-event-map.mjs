/**
 * Pure mapping helpers translating DSH native tool calls and content blocks
 * into the ACP event shapes expected by OpenFilm's compiled chat UI.
 */

export function parseToolArgs(value) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); }
  catch { return value; }
}

/**
 * Map DSH native tool names onto the ACP `title` / `kind` / `rawInput` shapes
 * that OpenFilm's compiled `localToolActivity` promotes to persistent rows
 * (instead of collapsing into ephemeral `working`).
 */
export function mapToolCallForUi(name, rawInput) {
  const input = rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput) ? rawInput : {};
  const lower = String(name || '').toLowerCase();
  if (lower.startsWith('no996_') || lower.startsWith('openfilm_')) {
    return { title: name, toolName: name, kind: 'other', rawInput: input };
  }
  if (['pwsh', 'bash', 'ops_bash', 'shell', 'terminal'].includes(lower)) {
    const cmd = input.command ?? input.cmd ?? input.script ?? '';
    return {
      title: 'bash',
      toolName: name,
      kind: 'execute',
      rawInput: { ...input, ...(typeof cmd === 'string' && cmd ? { command: cmd } : {}) },
    };
  }
  if (['read', 'read_image', 'read_file', 'view_file', 'ops_inspect_local_file'].includes(lower)) {
    const p = input.path ?? input.file_path ?? input.file ?? '';
    return {
      title: 'read',
      toolName: name,
      kind: 'read',
      rawInput: { ...input, ...(typeof p === 'string' && p ? { path: p } : {}) },
    };
  }
  if (['glob', 'grep', 'ops_glob', 'ops_grep', 'search'].includes(lower)) {
    const q = input.pattern ?? input.query ?? input.path ?? '';
    return {
      title: 'grep',
      toolName: name,
      kind: 'search',
      rawInput: { ...input, ...(typeof q === 'string' && q ? { pattern: q, query: q } : {}) },
    };
  }
  if (lower === 'write' || lower === 'edit' || lower === 'write_file' || lower === 'edit_file') {
    const p = input.path ?? input.file_path ?? input.file ?? '';
    return {
      title: 'edit',
      toolName: name,
      kind: 'edit',
      rawInput: { ...input, ...(typeof p === 'string' && p ? { path: p } : {}) },
    };
  }
  if (lower === 'web_search' || lower === 'no996_web_search' || lower === 'web_fetch') {
    const queries = Array.isArray(input.queries) ? input.queries.filter(value => typeof value === 'string').slice(0, 8) : [];
    const q = String(input.query ?? input.url ?? queries.join(' · ')).slice(0, 600);
    return {
      title: name,
      toolName: name,
      kind: lower === 'web_fetch' ? 'fetch' : 'search',
      rawInput: { ...input, ...(typeof q === 'string' && q ? { query: q } : {}) },
    };
  }
  if (lower === 'skill') {
    const s = input.name ?? input.skill ?? '';
    return {
      title: 'read',
      toolName: 'skill',
      kind: 'read',
      rawInput: { ...input, ...(typeof s === 'string' && s ? { path: `skill:${s}` } : {}) },
    };
  }
  return { title: name, toolName: name, kind: 'other', rawInput: input };
}

/** Plan tools report a full replacement, never an inferred plan from prose. */
export function planEntriesFromTool(name, rawInput) {
  const tool = String(name ?? '').toLowerCase();
  const rows = tool === 'todo_write' ? rawInput?.todos : tool === 'update_plan' ? rawInput?.plan : null;
  if (!Array.isArray(rows) || rows.length > 100) return null;
  const result = [];
  for (const row of rows) {
    const content = tool === 'todo_write' ? row?.content : row?.step;
    if (typeof content !== 'string' || !content.trim() || !['pending', 'in_progress', 'completed'].includes(row?.status)) return null;
    result.push({ content: content.trim().slice(0, 500), status: row.status, priority: 'medium' });
  }
  return result;
}

export function convertToolContent(blocks) {
  if (!Array.isArray(blocks)) return [];
  const out = [];
  for (const block of blocks) {
    if (!block || typeof block !== 'object') continue;
    if (block.type === 'text' && typeof block.text === 'string') {
      out.push({ type: 'content', content: { type: 'text', text: block.text } });
    }
  }
  return out;
}

const TERMINAL_TOOL_STATES = new Set(['completed', 'failed', 'cancelled', 'error']);
const TERMINAL_APPROVAL_STATES = new Set(['approved', 'rejected', 'denied', 'expired', 'cancelled', 'resolved']);

/**
 * P4: Deduplicate streaming/history tool activity events by stable callId,
 * update approval states by approvalId (terminal approvals exit pendingApprovals),
 * omit elapsedMs while still running, and handle out-of-order events cleanly.
 */
export function summarizeActivityRun(events = []) {
  const byCallId = new Map();
  const approvals = new Map();

  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    const ts = typeof ev.ts === 'number' && Number.isFinite(ev.ts)
      ? ev.ts
      : (typeof ev.timestamp === 'number' && Number.isFinite(ev.timestamp) ? ev.timestamp : null);

    if (ev.kind === 'approval') {
      const approvalId = ev.approvalId ?? ev.callId;
      if (!approvalId) continue;
      const status = String(ev.status || 'pending').toLowerCase();
      const prev = approvals.get(approvalId);
      if (prev && TERMINAL_APPROVAL_STATES.has(prev.status) && !TERMINAL_APPROVAL_STATES.has(status)) {
        continue;
      }
      if (TERMINAL_APPROVAL_STATES.has(status)) {
        approvals.set(approvalId, { approvalId, title: ev.title ?? prev?.title ?? '确认', status, ts: ts ?? prev?.ts ?? null });
      } else {
        approvals.set(approvalId, { approvalId, title: ev.title ?? prev?.title ?? '等待确认', status: 'pending', ts: ts ?? prev?.ts ?? null });
      }
      continue;
    }

    const callId = ev.callId ?? ev.toolCallId ?? ev.id;
    if (!callId) continue;

    const status = String(ev.status || 'running').toLowerCase();
    const isTerminal = TERMINAL_TOOL_STATES.has(status);
    const startTs = typeof ev.startedAt === 'number' && Number.isFinite(ev.startedAt)
      ? ev.startedAt
      : (!isTerminal ? ts : null);
    const endTs = typeof ev.endedAt === 'number' && Number.isFinite(ev.endedAt)
      ? ev.endedAt
      : (isTerminal ? ts : null);

    const existing = byCallId.get(callId);
    if (!existing) {
      byCallId.set(callId, {
        callId,
        title: ev.title ?? ev.toolName ?? 'step',
        status,
        startedAt: startTs,
        endedAt: endTs,
      });
    } else {
      if (ev.title && existing.title === 'step') existing.title = ev.title;
      // Out-of-order guard: never let a late running event overwrite a terminal state
      if (!TERMINAL_TOOL_STATES.has(existing.status) || isTerminal) {
        existing.status = status;
      }
      if (startTs !== null && (existing.startedAt == null || startTs < existing.startedAt)) {
        existing.startedAt = startTs;
      }
      if (endTs !== null && (existing.endedAt == null || endTs > existing.endedAt)) {
        existing.endedAt = endTs;
      }
    }
  }

  const steps = [...byCallId.values()];
  const pendingApprovals = [...approvals.values()]
    .filter(a => a.status === 'pending')
    .map(({ approvalId, title, status }) => ({ approvalId, title, status }));
  const running = steps.some(s => !TERMINAL_TOOL_STATES.has(s.status)) || pendingApprovals.length > 0;

  let minStart = Infinity;
  let maxEnd = -Infinity;
  for (const s of steps) {
    if (typeof s.startedAt === 'number' && Number.isFinite(s.startedAt) && s.startedAt < minStart) {
      minStart = s.startedAt;
    }
    if (typeof s.endedAt === 'number' && Number.isFinite(s.endedAt) && s.endedAt > maxEnd) {
      maxEnd = s.endedAt;
    }
  }

  const elapsedMs = !running && steps.length > 0 && Number.isFinite(minStart) && Number.isFinite(maxEnd) && maxEnd >= minStart
    ? maxEnd - minStart
    : null;

  return {
    steps,
    stepCount: steps.length,
    pendingApprovals,
    running,
    elapsedMs,
  };
}

export function createLiveActivityTracker(initialEvents = []) {
  const events = Array.isArray(initialEvents) ? [...initialEvents] : [];
  return {
    push(event) {
      if (event && typeof event === 'object') events.push(event);
      return summarizeActivityRun(events);
    },
    pushMany(list = []) {
      for (const item of list) {
        if (item && typeof item === 'object') events.push(item);
      }
      return summarizeActivityRun(events);
    },
    snapshot() {
      return summarizeActivityRun(events);
    },
  };
}
