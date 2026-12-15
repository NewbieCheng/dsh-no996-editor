import { summarizeActivityRun } from '../dsh-event-map.mjs';

// Both live settlement and cold reads decode the same native turn/end union.
export function outcomeOf(event) {
  const data = event?.data ?? {};
  if (!['turn/end', 'turn/error', 'turn/aborted'].includes(event?.type)) return null;
  const reason = data.reason ?? {};
  const kind = reason.kind ?? data.stopReason ?? (event.type === 'turn/end' ? 'unknown' : event.type.slice(5));
  if (kind === 'aborted' || kind === 'cancelled') return { ok: true, stopReason: 'cancelled' };
  if (kind === 'completed' || kind === 'end_turn') return { ok: true, stopReason: 'end_turn' };
  const why = reason.error ?? data.error ?? data.message;
  const labels = { blocked: '回合被阻止，请检查归档状态和权限。', interrupted: '上次运行已中断。', 'max-tokens': '已达到输出上限。' };
  return { ok: false, error: String(why?.message ?? (typeof why === 'string' ? why : labels[kind] ?? kind)).slice(0, 600) };
}

export function eventsOf(records) {
  const ordered = new Map();
  for (const record of records ?? []) {
    const event = record?.event;
    if (Number.isSafeInteger(event?.seq)) ordered.set(event.seq, event);
  }
  return [...ordered.values()].sort((a, b) => a.seq - b.seq);
}

export const rpcIdOf = turnId => turnId?.replace(/^local:/, '');
export function requestOutcome(records, requestId) {
  if (!requestId) return null;
  let matched = false;
  for (const event of eventsOf(records)) {
    if (event.type === 'turn/start') matched = false;
    if (event.type === 'user/message' && event.data?.source?.rpcId === requestId) matched = true;
    if (matched && outcomeOf(event)) return outcomeOf(event);
  }
  return null;
}

const parts = value => Array.isArray(value) ? value : typeof value === 'string' ? [{ type: 'text', text: value }] : [];
const display = value => parts(value).map(b => b?.type === 'text' ? b.text : b?.type === 'image' ? `【图片：${b.name ?? b.attachment?.name ?? '附件'}】` : '').filter(Boolean).join('\n');

function clipText(raw, max = 48) {
  if (typeof raw !== 'string') return '';
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function baseNameOf(raw) {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim().replace(/[\\/]+$/, '');
  if (!clean) return '';
  const idx = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  return clipText(idx >= 0 ? clean.slice(idx + 1) : clean, 48);
}

function formatTimeSec(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return '';
  const total = Math.round(num);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function parseToolArgs(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch { /* ignore malformed json */ }
  }
  return {};
}

/**
 * Map any plugin (`no996_*` / `openfilm_*`) or DSH native tool call to a closed
 * `act` vocabulary key and a concise, non-duplicated human-readable `detail`.
 */
export function classifyToolActivity(rawName, rawArgs) {
  const tool = typeof rawName === 'string' ? rawName.trim() : '';
  const args = parseToolArgs(rawArgs);
  const inner = args.arguments && typeof args.arguments === 'object' ? args.arguments : args;
  const normalized = tool.replace(/^mcp__(?:no996[-_.])?openfilm__/i, '').toLowerCase();

  if (normalized === 'no996_film' || normalized === 'openfilm_film') {
    const mode = typeof inner.detail === 'string' ? inner.detail.toLowerCase() : '';
    const detail = mode === 'editable' ? '可编辑性检查' : mode === 'full' ? '完整影片结构' : '影片摘要';
    return { act: 'film.review', detail, known: true };
  }
  if (normalized === 'no996_frame' || normalized === 'openfilm_frame') {
    let detail = '';
    const t = inner.time ?? inner.at ?? inner.t ?? inner.timestamp ?? inner.seconds;
    if (t !== undefined) detail = formatTimeSec(t);
    else if (Array.isArray(inner.times) && inner.times.length) {
      detail = inner.times.slice(0, 3).map(formatTimeSec).filter(Boolean).join(', ');
    } else if (inner.poster === true) {
      detail = '封面画面';
    }
    return { act: 'film.frames', detail, known: true };
  }
  if (normalized === 'no996_storyboard') {
    const action = typeof inner.action === 'string' ? inner.action.toLowerCase() : '';
    const writing = ['write', 'update', 'save', 'create', 'set'].includes(action);
    return { act: writing ? 'scene.write' : 'film.review', detail: clipText(inner.title || (writing ? '规划分镜' : '查看分镜')), known: true };
  }
  if (normalized === 'no996_clip') {
    return { act: 'film.arrange', detail: clipText(inner.action || inner.clipId || inner.id || ''), known: true };
  }
  if (normalized === 'no996_audio' || normalized === 'no996_rhythm') {
    return { act: 'film.arrange', detail: clipText(inner.action || baseNameOf(inner.path || inner.src || '')), known: true };
  }
  if (normalized === 'no996_sfx') {
    return { act: 'audio.sfx', detail: clipText(inner.query || inner.name || inner.action || ''), known: true };
  }
  if (normalized === 'no996_transcribe') {
    return { act: 'audio.transcribe', detail: baseNameOf(inner.path || inner.file || inner.src || ''), known: true };
  }
  if (normalized === 'no996_export') {
    const act = inner.action === 'status' ? 'film.exportStatus' : inner.action === 'cancel' ? 'film.exportCancel' : 'film.export';
    return { act, detail: '', known: true };
  }
  if (normalized === 'no996_cli') {
    return { act: 'film.check', detail: clipText(inner.command || inner.action || inner.format || ''), known: true };
  }
  if (normalized === 'no996_assets' || normalized === 'no996_get') {
    return { act: 'files.read', detail: clipText(inner.query || inner.kind || inner.action || baseNameOf(inner.path || '')), known: true };
  }
  if (normalized === 'no996_template') {
    const applying = inner.action === 'apply' || Boolean(inner.take);
    return { act: applying ? 'scene.edit' : 'research.read', detail: clipText(inner.templateId || inner.id || inner.query || '模板'), known: true };
  }
  if (normalized === 'no996_batch') {
    const starting = inner.action === 'start';
    return { act: starting ? 'film.arrange' : 'film.review', detail: starting ? '执行批量任务' : '规划批量任务', known: true };
  }
  if (normalized === 'no996_mode') {
    return { act: 'film.review', detail: inner.phase ? clipText(`阶段：${inner.phase}`) : '工作阶段', known: true };
  }
  if (normalized === 'no996_draft') {
    return { act: 'scene.write', detail: clipText(inner.title || inner.action || ''), known: true };
  }
  if (normalized === 'no996_guide' || normalized === 'no996_library' || normalized === 'no996_kit' || normalized === 'no996_fonts' || normalized === 'no996_brand') {
    return { act: 'research.read', detail: clipText(inner.query || inner.kind || inner.action || ''), known: true };
  }
  if (normalized.startsWith('no996_vision_') || normalized === 'no996_face_analysis' || normalized === 'no996_cutout') {
    return { act: 'film.frames', detail: baseNameOf(inner.path || inner.src || inner.file || ''), known: true };
  }
  if (normalized === 'read' || normalized === 'read_file' || normalized === 'read_image' || normalized === 'view_file' || normalized === 'ops_inspect_local_file') {
    return { act: 'files.read', detail: baseNameOf(inner.path || inner.file_path || inner.file || inner.target || ''), known: true };
  }
  if (normalized === 'glob' || normalized === 'ops_glob' || normalized === 'find_files' || normalized === 'list_dir' || normalized === 'ls') {
    return { act: 'files.search', detail: clipText(inner.pattern || inner.glob || baseNameOf(inner.path || '') || ''), known: true };
  }
  if (normalized === 'grep' || normalized === 'ops_grep' || normalized === 'search' || normalized === 'ripgrep' || normalized === 'find_in_files') {
    return { act: 'files.search', detail: clipText(inner.pattern || inner.query || inner.regex || ''), known: true };
  }
  if (normalized === 'edit' || normalized === 'edit_file' || normalized === 'patch' || normalized === 'replace' || normalized === 'write' || normalized === 'write_file' || normalized === 'create_file') {
    return { act: 'files.edit', detail: baseNameOf(inner.path || inner.file_path || inner.file || inner.target || ''), known: true };
  }
  if (normalized === 'bash' || normalized === 'pwsh' || normalized === 'ops_bash' || normalized === 'shell' || normalized === 'terminal' || normalized === 'run_command' || normalized === 'exec') {
    return { act: 'command.run', detail: clipText(inner.command || inner.cmd || inner.script || ''), known: true };
  }
  if (normalized === 'todo' || normalized === 'todo_write' || normalized === 'update_plan') {
    return { act: 'planning', detail: '', known: true };
  }
  if (normalized === 'web_search') {
    return { act: 'research.search', detail: clipText(inner.query || inner.q || ''), known: true };
  }
  if (normalized === 'web_fetch') {
    return { act: 'research.read', detail: clipText(inner.url || ''), known: true };
  }
  if (normalized === 'skill') {
    return { act: 'research.read', detail: clipText(inner.name || inner.skill || ''), known: true };
  }
  return { act: 'tool.call', detail: '', known: false };
}

export function projectHistory(records, projectId, sessionId, state = {}) {
  const turns = [];
  let entry;
  let startedAt;
  const seenMessages = new Set();
  const activityByEntry = new WeakMap();
  const pushActivity = (target, ev) => {
    const list = activityByEntry.get(target) ?? [];
    list.push(ev);
    activityByEntry.set(target, list);
  };
  for (const event of eventsOf(records)) {
    const { seq, type, data = {} } = event;
    const raw = event.time ?? event.ts ?? event.timestamp;
    const value = typeof raw === 'number' ? raw : Date.parse(raw);
    const ts = Number.isFinite(new Date(value).getTime()) ? value : null;
    const time = ts === null ? undefined : new Date(ts).toISOString();
    if (type === 'turn/start') { entry = undefined; startedAt = time; seenMessages.clear(); continue; }
    if (type === 'user/message' && data.source?.kind === 'user') {
      const prompt = display(data.content);
      if (entry) { entry.turn.prompt += `\n${prompt}`; continue; }
      const reqId = data.source.rpcId ?? data.requestId;
      entry = { turn: { id: reqId ? `local:${reqId}` : `local:native-${sessionId}-${seq}`, projectId, sessionId, prompt, ownerId: '', sessionTitle: '', baseVideoId: null, modality: 'video', title: '', result: null,
        createdAt: startedAt ?? time, updatedAt: time, status: 'generating', localAgent: { id: 'deepseek', name: 'DSH' },
        nativeSeq: seq, ...(reqId ? { requestId: reqId } : {}) }, items: [] };
      turns.push(entry);
      continue;
    }
    if (!entry) continue;
    const { turn, items } = entry;
    if (time) turn.updatedAt = time;
    const outcome = outcomeOf(event);
    if (outcome) {
      turn.status = !outcome.ok ? 'error' : outcome.stopReason === 'cancelled' ? 'cancelled' : 'ready';
      if (!outcome.ok) turn.error = outcome.error;
      for (const item of items) item.pending = false;
      startedAt = undefined;
      seenMessages.clear();
      entry = undefined;
    } else if (type === 'assistant/message') {
      const messageId = data.message?.id;
      if (messageId && seenMessages.has(messageId)) continue;
      if (messageId) seenMessages.add(messageId);
      for (const [i, block] of parts(data.message?.content).entries()) {
        if (!['reasoning', 'text'].includes(block?.type) || !block.text) continue;
        items.push({ id: `msg-${seq}-${i}`, kind: block.type === 'text' ? 'text' : 'thought', text: block.text, pending: false });
      }
    } else if (type === 'tool/call') {
      const toolName = data.name ?? data.toolName ?? '';
      const classified = classifyToolActivity(toolName, data.arguments ?? data.input ?? data.args);
      items.push({
        id: data.callId,
        kind: 'act',
        act: classified.act,
        tool: toolName,
        ...(classified.detail ? { detail: classified.detail } : {}),
        pending: true,
      });
      pushActivity(entry, { callId: data.callId, title: toolName, status: 'running', ...(ts !== null ? { ts } : {}) });
    } else if (type === 'tool/result') {
      const callId = data.message?.toolCallId ?? data.callId;
      const item = items.find(row => row.kind === 'act' && row.id === callId);
      const failed = data.message?.isError === true || Boolean(data.error);
      if (item) {
        item.pending = false;
        if (failed) item.failed = true;
        item.output = display(data.message?.content).slice(0, 8000);
      }
      if (callId) {
        pushActivity(entry, { callId, status: failed ? 'failed' : 'completed', ...(ts !== null ? { ts } : {}) });
      }
    } else if (type === 'approval/request' || type === 'permission/request') {
      pushActivity(entry, {
        kind: 'approval',
        approvalId: data.approvalId ?? data.requestId ?? `app-${seq}`,
        title: data.title ?? '等待确认',
        status: 'pending',
        ...(ts !== null ? { ts } : {}),
      });
    } else if (type === 'approval/resolved' || type === 'permission/resolved') {
      pushActivity(entry, {
        kind: 'approval',
        approvalId: data.approvalId ?? data.requestId ?? `app-${seq}`,
        status: data.approved === false || data.decision === 'deny' ? 'rejected' : 'approved',
        ...(ts !== null ? { ts } : {}),
      });
    }
  }
  for (const row of turns) {
    const acts = activityByEntry.get(row);
    if (acts && acts.length > 0) {
      row.turn.activitySummary = summarizeActivityRun(acts);
    }
  }
  if (entry && !state.running && !state.pendingInput?.length) {
    entry.turn.status = 'error';
    entry.turn.error = '暂未确认回合结果，请检查原生会话，不要重复发送。';
  }
  return turns;
}
