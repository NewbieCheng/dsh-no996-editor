/**
 * Authoritative Host Session Identity Resolver (`src/collaboration/session-identity.mjs`).
 *
 * Uses `gateway.resolve(projectId, conversation, write)` (never trusting
 * `entry.sessionId` on `listSessions()` DTOs, which do not carry it) and
 * properly awaits `resolveAgent(row.sessionId)`.
 *
 * Distinguishes:
 * - `conversationAlias` (e.g. `lead1111` or `work-xxx`)
 * - `sessionId` (the canonical DSH session id in `bindings`)
 * - `childId` (real subagent session id when `row.child === true`)
 * - `rootSessionId` (`row.parentSessionId` for child, `row.sessionId` for root)
 */

const unavailable = (message = '会话不可用或已归档') => Object.assign(new Error(message), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });

export async function resolveLiveSessionIdentity({
  gateway,
  resolveAgent,
  partProjects,
  projectId,
  conversation,
  write = false,
} = {}) {
  const isPartProject = Boolean(partProjects?.has?.(projectId));
  if (!conversation || String(conversation).startsWith('draft-')) {
    return {
      isDraft: true,
      isChild: isPartProject,
      liveAgent: null,
      rootSessionId: null,
      sessionId: null,
      conversationAlias: conversation || null,
      childId: null,
      archived: false,
      available: true,
    };
  }

  if (!gateway || typeof gateway.resolve !== 'function') {
    throw unavailable('原生会话网关不可用');
  }

  const row = await gateway.resolve(projectId, conversation, write);
  if (!row || !row.sessionId) {
    throw unavailable('未找到有效会话绑定');
  }
  if (row.archived || row.available === false) {
    throw unavailable('会话已归档或不可用');
  }

  const isChild = Boolean(row.child || isPartProject);
  const rootSessionId = isChild ? (row.parentSessionId ?? null) : row.sessionId;
  const liveAgent = typeof resolveAgent === 'function'
    ? await Promise.resolve(resolveAgent(row.sessionId)).catch(() => null)
    : null;

  return {
    isDraft: false,
    isChild,
    liveAgent: liveAgent ?? null,
    rootSessionId,
    sessionId: row.sessionId,
    conversationAlias: row.conversation ?? conversation,
    childId: row.child ? row.sessionId : null,
    archived: Boolean(row.archived),
    available: row.available !== false,
  };
}
