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
export function projectHistory(records, projectId, sessionId, state = {}) {
  const turns = [];
  let entry;
  for (const event of eventsOf(records)) {
    const { seq, type, data = {} } = event;
    const time = new Date(event.time ?? 0).toISOString();
    if (type === 'turn/start') { entry = undefined; continue; }
    if (type === 'user/message' && data.source?.kind === 'user') {
      const prompt = display(data.content);
      if (entry) { entry.turn.prompt += `\n${prompt}`; continue; }
      entry = { turn: { id: data.source.rpcId ? `local:${data.source.rpcId}` : `local:native-${sessionId}-${seq}`, projectId, sessionId, prompt, ownerId: '', sessionTitle: '', baseVideoId: null, modality: 'video', title: '', result: null,
        createdAt: time, updatedAt: time, status: 'generating', localAgent: { id: 'deepseek', name: 'DSH' },
        nativeSeq: seq, requestId: data.source.rpcId }, items: [] };
      turns.push(entry);
      continue;
    }
    if (!entry) continue;
    const { turn, items } = entry;
    turn.updatedAt = time;
    const outcome = outcomeOf(event);
    if (outcome) {
      turn.status = !outcome.ok ? 'error' : outcome.stopReason === 'cancelled' ? 'cancelled' : 'ready';
      if (!outcome.ok) turn.error = outcome.error;
      for (const item of items) item.pending = false;
      entry = undefined;
    } else if (type === 'assistant/message') {
      for (const [i, block] of parts(data.message?.content).entries()) {
        if (!['reasoning', 'text'].includes(block?.type) || !block.text) continue;
        items.push({ id: `msg-${seq}-${i}`, kind: block.type === 'text' ? 'text' : 'thought', text: block.text, pending: false });
      }
    } else if (type === 'tool/call') {
      items.push({ id: data.callId, kind: 'act', act: 'read', tool: data.name, detail: data.name, pending: true });
    } else if (type === 'tool/result') {
      const item = items.find(row => row.kind === 'act' && row.id === data.message?.toolCallId);
      if (item) { item.pending = false; item.output = display(data.message.content).slice(0, 8000); }
    }
  }
  if (entry && !state.running && !state.pendingInput?.length) {
    entry.turn.status = 'error';
    entry.turn.error = '暂未确认回合结果，请检查原生会话，不要重复发送。';
  }
  return turns;
}
