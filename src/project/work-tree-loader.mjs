import { buildWorkTree } from './work-tree.mjs';

function directorError(code, message, status = 400) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

/**
 * Shared production work-tree loader & director management used by
 * official chat RPC, HTTP batch routes, and integration tests.
 */
export function createProjectWorkTreeLoader({
  verifyProject,
  getSessionGateway,
  getBatchService,
  editingPrefs,
}) {
  async function loadProjectWorkTree(projectId, opts = {}) {
    const gateway = getSessionGateway();
    const [project, loaded, svc] = await Promise.all([
      verifyProject(projectId),
      gateway.load(projectId),
      getBatchService(),
    ]);

    const page = svc.listWorkTreeBatches(projectId, {
      cursor: opts.cursor ?? 0,
      limit: opts.limit ?? 50,
    });

    const workProjectIds = new Set();
    for (const batch of page.batches || []) {
      for (const work of batch?.works || []) {
        if (typeof work?.workProjectId === 'string' && work.workProjectId && work.workProjectId !== projectId) {
          workProjectIds.add(work.workProjectId);
        }
      }
    }

    const extraSessions = [];
    if (workProjectIds.size > 0) {
      const subLoads = await Promise.all(
        [...workProjectIds].map(async (workProjectId) => {
          try {
            const sub = await gateway.load(workProjectId);
            return { workProjectId, sessions: Array.isArray(sub?.sessions) ? sub.sessions : [] };
          } catch {
            return { workProjectId, sessions: [] };
          }
        }),
      );
      for (const { workProjectId, sessions } of subLoads) {
        for (const s of sessions) {
          if (s && typeof s === 'object') {
            extraSessions.push({
              ...s,
              workProjectId: s.workProjectId || workProjectId,
            });
          }
        }
      }
    }

    const baseSessions = Array.isArray(loaded?.sessions) ? loaded.sessions : [];
    const directorSessionId = editingPrefs?.getDirector?.(projectId) ?? null;

    return buildWorkTree({
      projectId,
      projectTitle: project?.name ?? projectId,
      sessions: [...baseSessions, ...extraSessions],
      batches: page.batches,
      totalBatches: page.total,
      nextCursor: page.nextCursor,
      directorSessionId,
      query: opts.query ?? '',
    });
  }

  async function setProjectDirector(projectId, sessionId) {
    await verifyProject(projectId);

    if (!editingPrefs || typeof editingPrefs.setDirector !== 'function') {
      throw directorError('DIRECTOR_STORAGE_UNAVAILABLE', 'Director preferences store is unavailable', 503);
    }

    if (sessionId === null || sessionId === '') {
      const saved = editingPrefs.setDirector(projectId, null);
      if (!saved || saved.ok === false) {
        throw directorError('DIRECTOR_PERSIST_FAILED', String(saved?.error || 'Failed to persist director preference'), 500);
      }
      return { ok: true, projectId, directorSessionId: saved.directorSessionId ?? null };
    }

    if (typeof sessionId !== 'string' || !sessionId.trim()) {
      throw directorError('INVALID_DIRECTOR_SESSION', 'sessionId must be a non-empty string or null', 400);
    }

    const targetId = sessionId.trim();
    const gateway = getSessionGateway();
    const loaded = await gateway.load(projectId);
    const sessions = Array.isArray(loaded?.sessions) ? loaded.sessions : [];
    const match = sessions.find((s) => (s?.id ?? s?.conversation) === targetId);

    if (!match) {
      throw directorError('DIRECTOR_SESSION_NOT_FOUND', `Session ${targetId} does not belong to project ${projectId}`, 404);
    }
    if (
      match.child === true
      || String(targetId).startsWith('work-')
      || match.agent === 'subagent'
      || Boolean(match.workProjectId)
    ) {
      throw directorError('DIRECTOR_MUST_BE_ROOT_SESSION', 'Only a root project conversation can be designated as director', 400);
    }
    if (match.archived === true || match.unavailable === true) {
      throw directorError('DIRECTOR_SESSION_UNAVAILABLE', 'Archived or unavailable sessions cannot be designated as director', 400);
    }

    const saved = editingPrefs.setDirector(projectId, targetId);
    if (!saved || saved.ok === false) {
      throw directorError('DIRECTOR_PERSIST_FAILED', String(saved?.error || 'Failed to persist director preference'), 500);
    }
    return { ok: true, projectId, directorSessionId: saved.directorSessionId ?? targetId };
  }

  return {
    loadProjectWorkTree,
    setProjectDirector,
  };
}
