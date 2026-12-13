import { createNativeError, ERROR_CODES } from '../../../contracts/errors.mjs';
import { describeDispatchSupport } from '../../../batch/subagent-dispatch.mjs';

export function createTeamAdapter({ ctx }) {
  const activeHandles = new Map();

  function getAgentTeams() {
    return ctx?.get?.('agentTeams') ?? null;
  }

  function getSubagents() {
    return ctx?.get?.('subagents') ?? null;
  }

  async function readSelection(leadSessionId) {
    const teams = getAgentTeams();
    const subagents = getSubagents();
    const dispatchSupport = describeDispatchSupport(subagents);
    const capacity = typeof subagents?.capacityOf === 'function' ? subagents.capacityOf() : null;

    if (!teams) {
      return {
        available: false,
        enabled: false,
        leadSessionId: leadSessionId ?? null,
        dispatchSupport,
        capacity,
      };
    }
    let enabled = false;
    try {
      enabled = leadSessionId ? Boolean(teams.isEnabled(leadSessionId)) : false;
    } catch {
      enabled = false;
    }
    return {
      available: true,
      enabled,
      leadSessionId: leadSessionId ?? null,
      dispatchSupport,
      capacity,
    };
  }

  async function configure({ leadSessionId, enabled }) {
    const teams = getAgentTeams();
    if (!teams || typeof teams.setEnabled !== 'function') {
      throw createNativeError({
        code: ERROR_CODES.MODEL_UNAVAILABLE,
        message: 'DSH agentTeams service is unavailable',
        stage: 'team-adapter',
      });
    }
    if (!leadSessionId) {
      throw createNativeError({
        code: ERROR_CODES.INVALID_INPUT,
        message: 'leadSessionId is required to configure team mode',
        stage: 'team-adapter',
      });
    }
    try {
      teams.setEnabled(leadSessionId, Boolean(enabled));
    } catch (err) {
      throw createNativeError({
        code: ERROR_CODES.CONFLICT,
        message: err?.message || 'Failed to update team mode',
        stage: 'team-adapter',
      });
    }
    // Always read back authoritative state
    return readSelection(leadSessionId);
  }

  async function board(leadSessionId) {
    const teams = getAgentTeams();
    const selection = await readSelection(leadSessionId);
    if (!teams || !leadSessionId) {
      return { ...selection, tasks: [] };
    }
    let tasks = [];
    try {
      tasks = teams.listTasks({ leadSessionId }) ?? [];
    } catch {
      tasks = [];
    }
    return { ...selection, tasks };
  }

  async function createTask({ leadSessionId, title, description = '', blockedBy = [], writeScopes = [] }) {
    const teams = getAgentTeams();
    if (!teams || typeof teams.createTask !== 'function') {
      throw createNativeError({
        code: ERROR_CODES.MODEL_UNAVAILABLE,
        message: 'DSH agentTeams service is unavailable',
        stage: 'team-adapter',
      });
    }
    return teams.createTask({ leadSessionId, title, description, blockedBy, writeScopes });
  }

  async function transition({ leadSessionId, taskId, expectedRevision, patch }) {
    const teams = getAgentTeams();
    if (!teams || typeof teams.updateTask !== 'function') {
      throw createNativeError({
        code: ERROR_CODES.MODEL_UNAVAILABLE,
        message: 'DSH agentTeams service is unavailable',
        stage: 'team-adapter',
      });
    }
    try {
      return teams.updateTask({ leadSessionId, taskId, expectedRevision, patch });
    } catch (err) {
      if (err?.code === 'CONFLICT') {
        throw createNativeError({
          code: ERROR_CODES.CONFLICT,
          message: err.message,
          stage: 'team-adapter',
          details: { taskId, expectedRevision, actualRevision: err.actualRevision },
        });
      }
      throw createNativeError({
        code: ERROR_CODES.INVALID_INPUT,
        message: err?.message || 'Task transition failed',
        stage: 'team-adapter',
      });
    }
  }

  async function dispatch({ leadSessionId, label, prompt, agentPreset, cwd }) {
    const subagents = getSubagents();
    const support = describeDispatchSupport(subagents);
    if (!support.ok) {
      throw createNativeError({
        code: ERROR_CODES.MODEL_UNAVAILABLE,
        message: support.reason,
        stage: 'team-adapter',
      });
    }
    if (typeof subagents.capacityOf === 'function') {
      const cap = subagents.capacityOf();
      if (cap && cap.available <= 0) {
        throw createNativeError({
          code: ERROR_CODES.CAPACITY_EXCEEDED,
          message: 'Subagent concurrency capacity reached',
          retryable: true,
          stage: 'team-adapter',
        });
      }
    }
    const handle = subagents.startActivation({
      provider: support.provider,
      label,
      prompt,
      parent: leadSessionId,
      agentPreset,
      cwd,
      delivery: 'parent',
    });
    if (handle?.childId) {
      activeHandles.set(handle.childId, { leadSessionId, handle });
    }
    return { childId: handle?.childId, name: handle?.name ?? label };
  }

  async function stopBatch(leadSessionId) {
    let stopped = 0;
    for (const [childId, entry] of activeHandles.entries()) {
      if (!leadSessionId || entry.leadSessionId === leadSessionId) {
        try { entry.handle?.dispose?.(); } catch { /* ignore */ }
        activeHandles.delete(childId);
        stopped += 1;
      }
    }
    return { stopped };
  }

  async function reconcile(leadSessionId) {
    const b = await board(leadSessionId);
    const subagents = getSubagents();
    const descendants = typeof subagents?.listDescendants === 'function' && leadSessionId
      ? subagents.listDescendants(leadSessionId)
      : [];
    return {
      ...b,
      activeDescendants: Array.isArray(descendants) ? descendants : [],
      reconciledAt: new Date().toISOString(),
    };
  }

  return {
    readSelection,
    configure,
    board,
    createTask,
    transition,
    dispatch,
    stopBatch,
    reconcile,
  };
}
