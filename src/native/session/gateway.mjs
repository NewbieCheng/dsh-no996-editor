import { realpath } from 'node:fs/promises';
import { projectHistory, eventsOf, requestOutcome, rpcIdOf } from './history.mjs';

const fail = code => { throw Object.assign(new Error(code), { code: `OFFICIAL_CHAT_${code}` }); };
const signal = () => AbortSignal.timeout(9000);
const valid = id => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);
const same = async (a, b) => Boolean(a && b) && (a === b || await realpath(a) === await realpath(b));
const safeIsoDate = value => {
  try {
    const ms = typeof value === 'number' ? (Number.isFinite(value) ? value : 0) : (value ? Date.parse(String(value)) : 0);
    const d = new Date(Number.isFinite(ms) ? ms : 0);
    return Number.isFinite(d.getTime()) ? d.toISOString() : '1970-01-01T00:00:00.000Z';
  } catch {
    return '1970-01-01T00:00:00.000Z';
  }
};
export const addressOf = row => row.child ? { kind: 'subagent', parentSessionId: row.parentSessionId, childSessionId: row.sessionId, mode: row.mode } : { kind: 'session', sessionId: row.sessionId };

// The registry proves ownership only. It is never evidence that a session still exists.
export function createSessionGateway({ controller, bindings, archive, verify, create, changed, discardSession, detachSession }) {
  let reading;
  function summaries() {
    if (!reading) reading = controller.list({}, signal()).then(value => {
      if (!Array.isArray(value?.items)) fail('UNAVAILABLE');
      return new Map(value.items.map(row => [row.sessionId, row]));
    }).finally(() => { reading = null; });
    return reading;
  }
  function binding(projectId, id) {
    if (!valid(id) || !bindings.hasExactSession(projectId, id)) fail('SESSION_NOT_FOUND');
    const row = bindings.getSession(projectId, id);
    if (!row || (!row.child && row.sessionId !== id) || bindings.all().filter(x => x.sessionId === row.sessionId).length !== 1) fail('SCOPE_MISMATCH');
    return row;
  }
  async function resolve(projectId, id, write = false) {
    const project = await verify(projectId);
    const row = binding(projectId, id);
    if (row.child && row.cwd && !await same(row.cwd, project.path)) fail('SCOPE_MISMATCH');
    if (!row.child) {
      const item = (await summaries()).get(row.sessionId);
      if (!item) fail('SESSION_NOT_FOUND');
      if (item.origin === 'subagent' || !await same(item.cwd, project.path) || (row.cwd && !await same(row.cwd, project.path))) fail('SCOPE_MISMATCH');
      if (item.formatStatus === 'migration-required') fail('MIGRATION_REQUIRED');
    }
    const status = archive.state(row.sessionId);
    if (write && status === 'unknown') fail('ARCHIVE_UNKNOWN');
    if (write && status === 'archived') fail('ARCHIVED');
    if (binding(projectId, id).sessionId !== row.sessionId) fail('SCOPE_MISMATCH');
    return { ...row, archived: status === 'archived', available: status !== 'unknown' };
  }
  async function listSessions(projectId, index, checkedProject) {
    const project = checkedProject ?? await verify(projectId);
    const rows = index ?? await summaries();
    const sessions = [];
    const ownership = bindings.all();
    const counts = new Map();
    for (const { sessionId } of ownership) counts.set(sessionId, (counts.get(sessionId) ?? 0) + 1);
    for (const row of ownership) {
      try {
        if (counts.get(row.sessionId) !== 1) continue;
        if (row.projectId !== projectId || !valid(row.conversation)) continue;
        const known = bindings.getSession(projectId, row.conversation);
        if (!known || (!known.child && row.sessionId !== row.conversation)) continue;
        if (known.cwd && !await same(known.cwd, project.path).catch(() => false)) continue;
        const item = rows.get(row.sessionId);
        if (!known.child && (!item || item.origin === 'subagent' || !await same(item.cwd, project.path).catch(() => false))) continue;
        const values = item?.projections?.values;
        const date = safeIsoDate(item?.updatedAt);
        sessions.push({ id: row.conversation, title: typeof values?.title === 'string' ? values.title : known.child ? '制作任务' : '新会话',
          createdAt: date, updatedAt: date, running: item?.running === true, turns: item?.blank ? 0 : 1,
          archived: archive.state(row.sessionId) === 'archived', unavailable: archive.state(row.sessionId) === 'unknown' || item?.formatStatus === 'migration-required',
          pinned: archive.isPinned?.(row.sessionId) === true, agent: 'deepseek', agentSessions: { deepseek: row.conversation } });
      } catch {
        /* isolate corrupted single session row so other sessions and projects keep loading */
      }
    }
    sessions.sort((a,b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
    return { sessions, last: sessions.length === 1 && bindings.childOf(projectId, sessions[0].id) ? sessions[0].id : null, turns: [] };
  }
  async function history(projectId, id, beforeSeq) {
    const row = await resolve(projectId, id);
    if (beforeSeq !== undefined && !(Number.isSafeInteger(beforeSeq) && beforeSeq >= 0)) fail('INPUT');
    const [page, state] = await Promise.all([
      controller.events({ address: addressOf(row), turnWindow: { minTurns: 12, minMessages: 24 }, ...(beforeSeq === undefined ? {} : { beforeSeq }) }, signal()),
      row.child ? {} : controller.state({ sessionId: row.sessionId }, signal()),
    ]);
    const first = eventsOf(page.records)[0]?.seq;
    return { turns: projectHistory(page.records, projectId, id, state), beforeSeq: page.hasMore && first > 0 ? first : null,
      cursor: page.cursor, running: Boolean(state.running), pending: (state.pendingInput ?? []).map(() => true), queued: state.queue?.length ?? 0, archived: row.archived };
  }
  async function turnState(projectId, id, turnId, local) {
    const row = await resolve(projectId, id);
    if (row.child) return local;
    const state = await controller.state({ sessionId: row.sessionId }, signal());
    const queued = Boolean(turnId && state.queue?.some(item => item.rpcId === rpcIdOf(turnId)));
    let lastSettled = local?.lastSettled;
    if (turnId && !queued && !lastSettled && (!state.running || !local?.active)) {
      const page = await controller.events({ address: addressOf(row), maxMessages: 100 }, signal());
      const result = requestOutcome(page.records, rpcIdOf(turnId));
      if (result) lastSettled = { turnId, ...result };
    }
    return { known: true, active: !lastSettled && (queued || state.running || state.pendingInput?.length > 0), queued, pending: state.pendingInput?.length ?? 0, lastSettled };
  }
  const creating = new Map();
  async function mutate(projectId, id, action, value) {
    if (action === 'create') {
      if (id !== undefined) fail('INPUT');
      if (typeof value !== 'string' || !/^draft-[\w-]{1,56}$/.test(value)) fail('INPUT');
      const token = `${projectId}:${value}`;
      if (!creating.has(token)) creating.set(token, Promise.resolve().then(async () => {
        await verify(projectId);
        const sessionId = await create(projectId, value);
        changed(projectId, 'created');
        return { id: sessionId };
      }).catch(error => { creating.delete(token); throw error; }));
      if (creating.size > 256) creating.delete(creating.keys().next().value);
      return creating.get(token);
    }
    const row = await resolve(projectId, id, action !== 'restore' && action !== 'delete');
    if (!row.available || row.child) fail('UNAVAILABLE');
    const { sessionId } = row;
    if (action === 'archive') {
      const state = await controller.state({ sessionId }, signal());
      if (state.running || state.queue?.length || state.pendingInput?.length) fail('BUSY');
      await archive.archive(sessionId);
    } else if (action === 'restore') await archive.unarchive(sessionId);
    else if (action === 'pin' && typeof value === 'boolean') await archive.pin(sessionId, value);
    else if (action === 'rename' && typeof value === 'string' && value.trim() && value.length <= 200) await controller.rename({ sessionId, title: value.trim() });
    else if (action === 'fork') {
      let created;
      try {
        created = await controller.fork({ sessionId });
      } catch (error) {
        const raw = String(error?.rpcError?.code || error?.code || 'FORK_FAILED');
        throw Object.assign(new Error(error?.message || 'Fork failed'), { code: `OFFICIAL_CHAT_${raw.replace(/[^A-Za-z0-9]+/g, '_').toUpperCase()}` });
      }
      const childId = created?.sessionId;
      if (typeof childId !== 'string' || !valid(childId)) fail('UNAVAILABLE');
      // A fork is a new ordinary DSH Session. Record it as this project's own
      // conversation so the sidebar projection and Studio history find it.
      bindings.setSession(projectId, childId, { sessionId: childId, ...(row.cwd ? { cwd: row.cwd } : {}) });
      changed(projectId, 'forked');
      return { id: childId, ok: true };
    } else if (action === 'delete') {
      if (typeof discardSession !== 'function') fail('UNAVAILABLE');
      const state = await controller.state({ sessionId }, signal());
      if (state.running || state.queue?.length || state.pendingInput?.length) fail('BUSY');
      const removed = await discardSession(sessionId, { projectId });
      try { if (archive.state(sessionId) === 'archived') await archive.unarchive(sessionId); } catch { /* the id leaves the archive set best effort */ }
      try { if (archive.isPinned?.(sessionId)) await archive.pin(sessionId, false); } catch { /* pin is cosmetic here */ }
      bindings.removeSession(projectId, id);
      // The native workspace keeps an in-memory member list; detach the deleted
      // id so archive-all does not count or re-archive a conversation that is
      // already in the recycle bin.
      try { await detachSession?.(projectId, sessionId); } catch { /* next snapshot reconciles the remaining members */ }
      changed(projectId, 'deleted');
      return { id, ok: true, ...(removed ?? {}) };
    }
    else fail('INPUT');
    changed(projectId, action);
    return { id, ok: true };
  }
  return { summaries, listSessions, load: listSessions, history, turnState, resolve, mutate };
}
