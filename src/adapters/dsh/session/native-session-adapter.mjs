import { createNativeError, ERROR_CODES } from '../../../contracts/errors.mjs';

export function createNativeSessionAdapter({ ctx, projectStore }) {
  const inFlightCreates = new Map();

  async function resolve(projectId, sessionId) {
    const project = await projectStore.open(projectId);
    const bindings = await projectStore.getBindingsForProject(projectId);
    const binding = bindings.find(b => b.sessionKey === sessionId);
    if (!binding) {
      throw createNativeError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Session "${sessionId}" is not bound to project "${project.name}"`,
        stage: 'session-adapter',
      });
    }
    return binding;
  }

  async function listForWork(projectId, workId = null) {
    const project = await projectStore.open(projectId);
    const bindings = await projectStore.getBindingsForProject(projectId);
    const filtered = workId ? bindings.filter(b => b.workId === workId) : bindings;

    const controller = ctx?.get?.('sessionController') ?? ctx?.sessionController;
    let liveMap = new Map();
    if (controller && typeof controller.list === 'function') {
      try {
        const res = await controller.list({}, AbortSignal.timeout(5000));
        if (Array.isArray(res?.items)) {
          liveMap = new Map(res.items.map(s => [s.sessionId, s]));
        }
      } catch { /* degrade to binding metadata */ }
    }

    return {
      projectId: project.projectId,
      sessions: filtered.map(b => {
        const live = liveMap.get(b.sessionKey);
        return {
          ...b,
          title: live?.projections?.values?.title ?? (b.address?.kind === 'child' ? '子任务对话' : '总导演对话'),
          running: Boolean(live?.running),
          available: Boolean(live) || b.address?.kind === 'child',
          updatedAt: live?.updatedAt ?? b.boundAt,
        };
      }),
    };
  }

  async function bindToWork({ projectId, workId, branchId = 'main', address }) {
    return projectStore.bindSession({ projectId, workId, branchId, address });
  }

  async function createOnFirstSend({ projectId, workId, branchId = 'main', draftToken, title = '总导演对话' }) {
    if (!draftToken || typeof draftToken !== 'string') {
      throw createNativeError({ code: ERROR_CODES.INVALID_INPUT, message: 'draftToken is required', stage: 'session-adapter' });
    }
    const dedupKey = `${projectId}:${workId}:${draftToken}`;
    if (inFlightCreates.has(dedupKey)) return inFlightCreates.get(dedupKey);

    const promise = (async () => {
      const project = await projectStore.open(projectId);
      const controller = ctx?.get?.('sessionController') ?? ctx?.sessionController;
      if (!controller || typeof controller.create !== 'function') {
        throw createNativeError({
          code: ERROR_CODES.MODEL_UNAVAILABLE,
          message: 'DSH sessionController is unavailable',
          retryable: true,
          stage: 'session-adapter',
        });
      }
      const created = await controller.create({
        cwd: project.rootDir,
        title: `${project.name} · ${title}`,
      }, AbortSignal.timeout(8000));

      const sessionId = created?.sessionId ?? created?.id;
      if (!sessionId) {
        throw createNativeError({
          code: ERROR_CODES.OUTCOME_UNKNOWN,
          message: 'Session creation returned no sessionId',
          retryable: true,
          stage: 'session-adapter',
        });
      }
      const address = { kind: 'root', sessionId };
      const binding = await projectStore.bindSession({ projectId, workId, branchId, address });
      return { sessionId, binding };
    })().finally(() => {
      inFlightCreates.delete(dedupKey);
    });

    inFlightCreates.set(dedupKey, promise);
    return promise;
  }

  async function status(sessionId) {
    const controller = ctx?.get?.('sessionController') ?? ctx?.sessionController;
    if (!controller || typeof controller.state !== 'function') {
      return { sessionId, available: false, running: false };
    }
    try {
      const s = await controller.state({ sessionId }, AbortSignal.timeout(4000));
      return {
        sessionId,
        available: true,
        running: Boolean(s?.running),
        queued: s?.queue?.length ?? 0,
        pending: s?.pendingInput?.length ?? 0,
      };
    } catch {
      return { sessionId, available: false, running: false };
    }
  }

  async function models() {
    const mc = ctx?.get?.('modelController');
    if (!mc || typeof mc.catalog !== 'function') {
      return { available: false, models: [] };
    }
    try {
      const items = await mc.catalog();
      return { available: true, models: Array.isArray(items) ? items : [] };
    } catch {
      return { available: false, models: [] };
    }
  }

  return {
    resolve,
    listForWork,
    bindToWork,
    createOnFirstSend,
    status,
    models,
  };
}
