/**
 * A batch work's chat lives in the project the work's part film was opened as.
 *
 * The editor's left panel lists conversations from its own chat store and asks
 * `chat:navigation` for them, so a work needs one conversation row there plus a
 * `last` pointing at it. The part project is absent from the project library the
 * Host normally verifies against, so the chat surface gets a narrower check:
 * only ids the Host itself opened as parts are accepted.
 */

const PROJECT_ID = /^[A-Za-z0-9_-]{6,40}$/;
const CONVERSATION_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const WORK_CONVERSATION_PREFIX = 'work-';

/** `work-<workId>`, the conversation id a batch work's chat uses. */
export function workConversationId(workId) {
  const slug = String(workId ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  return slug ? `${WORK_CONVERSATION_PREFIX}${slug}`.slice(0, 64) : 'work';
}

export function isWorkConversation(conversation) {
  return typeof conversation === 'string' && conversation.startsWith(WORK_CONVERSATION_PREFIX) && CONVERSATION_ID.test(conversation);
}

/**
 * Make sure the work's conversation is listed in its own project, and select it.
 * Idempotent: an existing row keeps its place and only takes a new title.
 */
export async function ensureWorkConversation(store, { projectId, conversation, title } = {}) {
  if (!PROJECT_ID.test(projectId ?? '')) throw Object.assign(new Error('a project id is required'), { code: 'WORK_CONVERSATION_INPUT' });
  if (!isWorkConversation(conversation)) throw Object.assign(new Error('a work conversation id is required'), { code: 'WORK_CONVERSATION_INPUT' });
  const loaded = await store.load(projectId);
  const sessions = Array.isArray(loaded?.sessions) ? loaded.sessions : [];
  const label = typeof title === 'string' && title.trim() ? title.trim().slice(0, 200) : conversation;
  const existing = sessions.find(row => row?.id === conversation);
  const next = existing
    ? sessions.map(row => (row?.id === conversation ? { ...row, title: label } : row))
    : [...sessions, { id: conversation, title: label }];
  const unchanged = existing && existing.title === label && loaded.last === conversation;
  if (unchanged) return { conversation, revision: loaded.revision, created: false, selected: true };
  const revision = await store.saveSessions(projectId, { sessions: next, last: conversation, expectedRevision: loaded.revision });
  return { conversation, revision, created: !existing, selected: true };
}

/**
 * The chat surface's project state: a part project is a real chat target even
 * though the project library does not list it. Everything else defers to the
 * Host's normal state, so archiving keeps working for ordinary projects.
 */
export function createChatProjectState({ isPartProject, archiveState, available } = {}) {
  return async projectId => {
    if (typeof isPartProject === 'function' && isPartProject(projectId) === true) {
      return { sessionId: null, archived: false, available };
    }
    return archiveState(projectId);
  };
}
