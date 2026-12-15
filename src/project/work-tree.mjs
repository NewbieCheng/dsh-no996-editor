/**
 * P2: Unified Work Tree projection for a single project.
 *
 * Hierarchy: Project -> Pinned Director (explicit only) / Main Film / Collapsible Batches / Unattributed Legacy
 * Deduplicates strictly by stable opaque IDs (never by title) and separates
 * chatTarget (with conversationAlias vs real sessionId), editTarget, viewTarget, and teamRoot.
 */

export function buildWorkTree({
  projectId,
  projectTitle = '',
  sessions = [],
  batches = [],
  totalBatches = null,
  nextCursor: providedNextCursor = undefined,
  directorSessionId = null,
  query = '',
  cursor = 0,
  limit = 50,
  includeArchived = false,
} = {}) {
  if (!projectId || typeof projectId !== 'string') {
    throw new TypeError('buildWorkTree requires a projectId');
  }

  const q = String(query || '').trim().toLowerCase();
  const seenSessionIds = new Set();
  const uniqueSessions = [];
  for (const s of sessions) {
    const id = s?.id ?? s?.conversation;
    if (!id || seenSessionIds.has(id)) continue;
    if (!includeArchived && s?.archived === true) continue;
    seenSessionIds.add(id);
    uniqueSessions.push(s);
  }

  const childConversationIds = new Set();
  const workProjectIdToExtraSessions = new Map();
  for (const b of batches) {
    for (const w of b?.works || []) {
      if (w?.conversation) childConversationIds.add(w.conversation);
    }
  }
  for (const s of uniqueSessions) {
    if (s?.workProjectId) {
      const list = workProjectIdToExtraSessions.get(s.workProjectId) ?? [];
      list.push(s);
      workProjectIdToExtraSessions.set(s.workProjectId, list);
    }
  }

  // Director must be explicitly designated; never guess from most-recent session.
  const director = directorSessionId
    ? (uniqueSessions.find(s => (s.id ?? s.conversation) === directorSessionId) ?? null)
    : null;

  const mainFilm = uniqueSessions.filter(s => {
    const id = s.id ?? s.conversation;
    if (director && id === (director.id ?? director.conversation)) return false;
    if (childConversationIds.has(id) || String(id).startsWith('work-') || s.child === true || s.agent === 'subagent' || s.workProjectId) return false;
    if (q && !String(s.title || '').toLowerCase().includes(q) && !String(id).toLowerCase().includes(q)) return false;
    return true;
  });

  const seenBatchIds = new Set();
  const attributedBatches = [];
  const unattributed = [];

  for (const batch of batches) {
    if (!batch?.batchId || seenBatchIds.has(batch.batchId)) continue;
    seenBatchIds.add(batch.batchId);

    const seenWorkIds = new Set();
    const works = [];
    for (const w of batch.works || []) {
      if (!w?.workId || seenWorkIds.has(w.workId)) continue;
      seenWorkIds.add(w.workId);
      if (q && !String(w.title || '').toLowerCase().includes(q) && !String(w.workId).toLowerCase().includes(q)) {
        continue;
      }
      const partMissing = !w.workProjectId;
      const chatUnbound = Boolean(w.chatUnbound || !w.conversation);
      const isUnattributed = !batch.sourceConversation;
      const readOnly = partMissing || chatUnbound || isUnattributed;

      const conversations = [];
      if (!chatUnbound) {
        conversations.push({
          kind: 'child',
          conversationAlias: w.conversation,
          sessionId: w.childId ?? null,
          title: `${w.title || w.workId} · 执行者`,
        });
      }
      if (w.workProjectId && workProjectIdToExtraSessions.has(w.workProjectId)) {
        for (const extra of workProjectIdToExtraSessions.get(w.workProjectId)) {
          const eid = extra.id ?? extra.conversation;
          if (eid !== w.conversation) {
            conversations.push({
              kind: 'work-discussion',
              conversationAlias: eid,
              sessionId: extra.sessionId ?? eid,
              title: extra.title || '本片讨论',
            });
          }
        }
      }

      works.push({
        workId: w.workId,
        title: w.title || w.workId,
        state: w.state || 'queued',
        workProjectId: w.workProjectId ?? null,
        partFolder: w.partFolder ?? null,
        conversation: w.conversation ?? null,
        childId: w.childId ?? null,
        draftRev: w.draftRev ?? null,
        stopState: w.stopState ?? null,
        queueReason: w.queueReason ?? null,
        checkpoint: w.checkpoint ?? null,
        lastError: w.lastError ?? null,
        conversations,
        chatTarget: !chatUnbound
          ? { kind: 'child', conversationAlias: w.conversation, sessionId: w.childId ?? null }
          : null,
        editTarget: w.workProjectId ? { projectId: w.workProjectId, revision: w.draftRev ?? null } : null,
        viewTarget: { batchId: batch.batchId, workId: w.workId, revision: w.draftRev ?? null },
        teamRoot: batch.sourceSessionId ?? null,
        readOnly,
        reason: partMissing
          ? '作品草稿尚未就绪'
          : chatUnbound
            ? '子会话未绑定（仅只读）'
            : isUnattributed
              ? '历史未归组记录（仅只读）'
              : null,
      });
    }

    if (q && works.length === 0 && !String(batch.batchId).toLowerCase().includes(q)) {
      continue;
    }

    const group = {
      batchId: batch.batchId,
      createdAt: batch.createdAt ?? null,
      sourceConversation: batch.sourceConversation ?? null,
      teamRoot: batch.sourceSessionId ?? null,
      unattributed: !batch.sourceConversation,
      works,
    };

    if (!batch.sourceConversation) {
      unattributed.push(group);
    } else {
      attributedBatches.push(group);
    }
  }

  // If caller already paginated via listWorkTreeBatches (providedNextCursor !== undefined), do not double-slice.
  let pagedBatches = attributedBatches;
  let nextCursor = providedNextCursor;
  if (providedNextCursor === undefined) {
    const start = Math.max(0, Number.isInteger(cursor) ? cursor : 0);
    const pageLimit = Math.min(100, Math.max(1, Number.isInteger(limit) ? limit : 50));
    pagedBatches = attributedBatches.slice(start, start + pageLimit);
    nextCursor = start + pagedBatches.length < attributedBatches.length ? start + pagedBatches.length : null;
  }

  return {
    project: { projectId, title: projectTitle || projectId },
    director: director
      ? {
          sessionId: director.id ?? director.conversation,
          title: director.title || '总导演',
          running: Boolean(director.running),
        }
      : null,
    mainFilm: mainFilm.map(s => ({
      sessionId: s.id ?? s.conversation,
      title: s.title || '主片对话',
      running: Boolean(s.running),
      pinned: Boolean(s.pinned),
    })),
    batches: pagedBatches,
    unattributed,
    nextCursor,
    totalBatches: typeof totalBatches === 'number' ? totalBatches : attributedBatches.length,
  };
}
