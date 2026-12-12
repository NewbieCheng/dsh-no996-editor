// Project ownership only. Never infer an absent session from a read failure.
import { readFileSync, renameSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { isWorkConversation } from '../official/work-conversation.mjs';

const VERSION = 3;
const PROJECT_ID = /^(?!__proto__$|constructor$|prototype$)[A-Za-z0-9_-]{6,40}$/;
const CONVERSATION = /^(?!__proto__$|constructor$|prototype$)[A-Za-z0-9_-]{1,64}$/;

function empty() { return { version: VERSION, projects: {} }; }

function read(file, fs) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data?.version !== VERSION || !data.projects || typeof data.projects !== 'object') throw new Error('Invalid native ownership registry');
    return data;
  } catch (error) { if (error?.code === 'ENOENT') return empty(); throw error; }
}

/**
 * Persist project/conversation -> DSH sessionId mappings.
 * @param {object} [deps]
 * @param {string} [deps.file] - JSON file; without it the store lives in memory (tests)
 * @param {typeof import('node:fs')} [deps.fs]
 */
export function createDshSessionStore({ file, fs } = {}) {
  const api = fs ?? { readFileSync, writeFileSync, renameSync, mkdirSync };
  let data = file ? read(file, api) : empty();
  const flush = () => {
    if (!file) return;
    try {
      api.mkdirSync(dirname(file), { recursive: true });
      const temporary = `${file}.${process.pid}.tmp`;
      api.writeFileSync(temporary, JSON.stringify(data, null, 2), 'utf8');
      api.renameSync(temporary, file);
    } catch (error) { data = read(file, api); throw error; }
  };
  const recordOf = projectId => {
    if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) return undefined;
    const record = Object.hasOwn(data.projects, projectId) ? data.projects[projectId] : null;
    return record && typeof record === 'object' && record.sessions && typeof record.sessions === 'object' ? record : undefined;
  };
  const keyOf = conversation => (typeof conversation === 'string' && CONVERSATION.test(conversation) ? conversation : '');
  /** A conversation's child binding: a batch work's session and the Agent that spawned it. */
  const childEntryOf = (record, key) => {
    const raw = record?.children?.[key];
    if (!raw || typeof raw !== 'object') return undefined;
    if (typeof raw.parentSessionId !== 'string' || !raw.parentSessionId) return undefined;
    return { parentSessionId: raw.parentSessionId, mode: raw.mode === 'one-shot' ? 'one-shot' : 'continuable' };
  };
  return {
    // Project-level lookup supplies folder metadata only, never a default Session.
    get(projectId) {
      const record = recordOf(projectId);
      if (!record?.cwd || !Object.keys(record.sessions).some(id => id && record.sessions[id] === id)) return undefined;
      return { cwd: record.cwd };
    },
    hasExactSession(projectId, conversation) {
      if (typeof conversation !== 'string' || !CONVERSATION.test(conversation)) return false;
      const record = recordOf(projectId);
      if (!record || !Object.hasOwn(record.sessions, conversation)) return false;
      const sessionId = record.sessions[conversation];
      return typeof sessionId === 'string' && sessionId.length > 0;
    },
    getSession(projectId, conversation) {
      const record = recordOf(projectId);
      const key = keyOf(conversation);
      if (!key) return undefined;
      const sessionId = record?.sessions[key];
      if (typeof sessionId !== 'string') return undefined;
      const child = childEntryOf(record, key);
      return {
        sessionId,
        ...(child ? { child: true, parentSessionId: child.parentSessionId, mode: child.mode } : {}),
        ...(typeof record.cwd === 'string' ? { cwd: record.cwd } : {}),
      };
    },
    /**
     * Remember that this conversation is a DSH child session created by a batch:
     * the child id is the session, and the parent is the Agent that spawned it.
     * It never creates an ordinary Session for it.
     */
    setChildSession(projectId, conversation, value) {
      if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) return;
      if (!value || typeof value.sessionId !== 'string' || !value.sessionId) return;
      if (typeof value.parentSessionId !== 'string' || !value.parentSessionId) return;
      if (!isWorkConversation(conversation)) return;
      const current = recordOf(projectId);
      if (current?.sessions[conversation] && !childEntryOf(current, conversation)) return;
      if (current?.cwd && value.cwd && current.cwd !== value.cwd) return;
      const record = data.projects[projectId] ?? (data.projects[projectId] = { sessions: {} });
      const key = keyOf(conversation);
      record.sessions ??= {};
      record.sessions[key] = value.sessionId;
      if (typeof value.cwd === 'string' && value.cwd) record.cwd = value.cwd;
      record.children ??= {};
      // A spawned child starts fresh and accepts later messages; `fork` children
      // inherit the parent's turns and are one-shot, which a work never is.
      record.children[key] = { parentSessionId: value.parentSessionId, mode: value.mode === 'one-shot' ? 'one-shot' : 'continuable' };
      flush();
      return true;
    },
    /** The child binding of one conversation, or undefined for an ordinary Session. */
    childOf(projectId, conversation) {
      return childEntryOf(recordOf(projectId), keyOf(conversation));
    },
    restoreVerified(rows) {
      // Commit all or none. No changes to existing records, DSH or the old index.
      const next = structuredClone(data);
      const occupied = new Set(Object.values(next.projects).flatMap(record => Object.values(record.sessions)));
      for (const { projectId, sessionId, cwd } of rows) {
        if (!PROJECT_ID.test(projectId) || !CONVERSATION.test(sessionId) || occupied.has(sessionId) || !cwd) throw new Error('Invalid recovery');
        const record = next.projects[projectId] ??= { sessions: {}, cwd };
        if ((record.cwd && record.cwd !== cwd) || Object.hasOwn(record.sessions, sessionId)) throw new Error('Ownership changed');
        record.cwd = cwd;
        record.sessions[sessionId] = sessionId;
        occupied.add(sessionId);
      }
      data = next;
      flush();
    },
    setSession(projectId, conversation, value) {
      if (!PROJECT_ID.test(projectId) || !CONVERSATION.test(conversation) || !value?.sessionId || conversation !== value.sessionId) {
        throw new Error('Invalid native ownership binding');
      }
      const record = data.projects[projectId] ?? (data.projects[projectId] = { sessions: {} });
      const key = keyOf(conversation);
      record.sessions ??= {};
      record.sessions[key] = value.sessionId;
      if (typeof value.cwd === 'string') record.cwd = value.cwd;
      flush();
    },
    getWorkMode(projectId, conversation) {
      const record = recordOf(projectId);
      if (!record || !record.workModes || typeof record.workModes !== 'object') return undefined;
      if (!keyOf(conversation)) return undefined;
      const mode = record.workModes[keyOf(conversation)];
      return mode && typeof mode === 'object' ? { ...mode } : undefined;
    },
    setWorkMode(projectId, conversation, workMode) {
      if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) return;
      if (!keyOf(conversation) || !workMode || typeof workMode !== 'object') return;
      const record = data.projects[projectId] ?? (data.projects[projectId] = { sessions: {} });
      record.workModes ??= {};
      record.workModes[keyOf(conversation)] = { ...workMode };
      flush();
    },
    remove(projectId) {
      if (data.projects[projectId] === undefined) return;
      delete data.projects[projectId];
      flush();
    },
    removeSession(projectId, conversation) {
      const record = recordOf(projectId);
      if (!record) return;
      const key = keyOf(conversation);
      if (!key || record.sessions[key] === undefined) return;
      delete record.sessions[key];
      if (record.children) delete record.children[key];
      if (record.workModes) delete record.workModes[key];
      if (Object.keys(record.sessions).length === 0) delete data.projects[projectId];
      flush();
    },
    all() {
      return Object.entries(data.projects).flatMap(([projectId, record]) =>
        Object.entries(record.sessions ?? {}).map(([conversation, sessionId]) => ({ projectId, conversation, sessionId, ...(record.cwd ? { cwd: record.cwd } : {}) })));
    },
  };
}
