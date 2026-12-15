/**
 * DSH 0.3.0-rc.1 Native Agent Teams Port (`src/collaboration/team-port.mjs`).
 *
 * Wraps optional `agentTeams` (`isEnabled`, `setEnabled`, `createTask`, `getTask`,
 * `listTasks`, `updateTask`) with strict root/lead scoping, draft-preference
 * isolation, operationId deduplication, optimistic concurrency conflict
 * reconciliation, and separation between DSH native task status and OpenFilm
 * production business state.
 */

const fail = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });

export const NATIVE_TASK_STATUSES = Object.freeze(['pending', 'in_progress', 'completed', 'deleted']);

export const BUSINESS_WORK_STATUSES = Object.freeze([
  'queued',
  'waiting_dependency',
  'waiting_capacity',
  'making',
  'waiting_approval',
  'reviewable',
  'rendering',
  'delivered',
  'stop_requested',
  'stopped',
  'failed',
  'needs_verification',
]);

export function mapTaskAndWorkToBusinessStatus(task, work) {
  if (work?.stopState === 'requested') return 'stop_requested';
  if (work?.stopState === 'stopped') return 'stopped';
  if (work?.checkpoint === 'needs_verification') return 'needs_verification';
  if (work?.state === 'delivered') return 'delivered';
  if (work?.state === 'rendering' || work?.state === 'renderQueued') return 'rendering';
  if (work?.state === 'reviewable') return 'reviewable';
  if (work?.state === 'needsAttention') return 'failed';
  if (work?.state === 'making' || work?.state === 'checking') return 'making';
  if (work?.queueReason === 'dependency') return 'waiting_dependency';
  if (work?.queueReason === 'capacity') return 'waiting_capacity';
  if (task?.status === 'completed') return 'needs_verification';
  if (task?.status === 'in_progress') return 'making';
  if (Array.isArray(task?.blockedBy) && task.blockedBy.length > 0 && task?.ready === false) return 'waiting_dependency';
  return 'queued';
}

export function createTeamPort({ getAgentTeams, executionPort } = {}) {
  const teams = () => (typeof getAgentTeams === 'function' ? getAgentTeams() : getAgentTeams);
  const recentOps = new Map();
  const draftPreferences = new Map();

  const rememberOp = (key, value) => {
    if (!key) return;
    recentOps.set(key, value);
    if (recentOps.size > 200) {
      const oldest = recentOps.keys().next().value;
      if (oldest !== undefined) recentOps.delete(oldest);
    }
  };

  return {
    isAvailable() {
      const svc = teams();
      return Boolean(svc && typeof svc.isEnabled === 'function' && typeof svc.setEnabled === 'function');
    },

    getDraftPreference(draftKey) {
      return draftKey ? Boolean(draftPreferences.get(draftKey)) : false;
    },

    async initializeRoot({ projectId, draft, sessionId, resolveAgent }) {
      const key = `${projectId}:${draft}`;
      const enabled = this.getDraftPreference(key);
      this.clearDraftPreference(key);
      if (!this.isAvailable()) return;
      const liveAgent = await resolveAgent(sessionId);
      if (!liveAgent || liveAgent.id !== sessionId) throw fail('TEAM_ROOT_REQUIRED', '无法核实新会话');
      if (teams().isEnabled(liveAgent) !== enabled) await this.setEnabled({ liveAgent, enabled });
    },

    setDraftPreference(draftKey, enabled) {
      if (!draftKey) return false;
      draftPreferences.set(draftKey, Boolean(enabled));
      return Boolean(enabled);
    },

    clearDraftPreference(draftKey) {
      if (draftKey) draftPreferences.delete(draftKey);
    },

    async getState({ projectId, conversation, liveAgent, rootSessionId, isChild = false, draftKey, signal } = {}) {
      const svc = teams();
      const capacity = executionPort ? executionPort.capacityOf(liveAgent) : { known: false, running: 0, limit: 0, available: 0 };
      if (!svc || typeof svc.isEnabled !== 'function') {
        return {
          available: false,
          enabled: false,
          isDraft: !liveAgent,
          isLead: !isChild,
          followLead: Boolean(isChild),
          canToggle: false,
          rootSessionId: rootSessionId ?? null,
          reason: '当前 DSH 运行时未提供原生智能体团队能力',
          members: [],
          tasks: [],
          capacity,
        };
      }

      if (!liveAgent) {
        const pref = !isChild && this.getDraftPreference(draftKey || (projectId && conversation ? `${projectId}:${conversation}` : ''));
        return {
          available: true,
          enabled: pref,
          draftPreference: pref,
          isDraft: true,
          isLead: !isChild,
          followLead: Boolean(isChild),
          canToggle: !isChild,
          rootSessionId: null,
          members: [],
          tasks: [],
          capacity: { known: false, running: 0, limit: 0, available: 0 },
        };
      }

      let enabled = false;
      try {
        enabled = svc.isEnabled(liveAgent) === true;
      } catch {
        enabled = false;
      }

      let tasks = [];
      if (typeof svc.listTasks === 'function') {
        try {
          const rawTasks = svc.listTasks(liveAgent);
          if (Array.isArray(rawTasks)) tasks = rawTasks;
        } catch {
          tasks = [];
        }
      }

      const members = executionPort && rootSessionId
        ? await executionPort.listDescendants(rootSessionId, signal).catch(() => [])
        : [];

      return {
        available: true,
        enabled,
        isDraft: false,
        isLead: !isChild,
        followLead: Boolean(isChild),
        canToggle: !isChild,
        rootSessionId: rootSessionId ?? null,
        members,
        tasks,
        capacity,
      };
    },

    async setEnabled({ liveAgent, isChild = false, enabled, operationId, draftKey, signal } = {}) {
      const svc = teams();
      if (!svc || typeof svc.setEnabled !== 'function' || typeof svc.isEnabled !== 'function') {
        throw fail('TEAM_UNAVAILABLE', '当前 DSH 运行时未提供原生智能体团队能力');
      }
      if (isChild) {
        throw fail('TEAM_LEAD_REQUIRED', '子作品会话跟随总导演团队设置，不能单独切换');
      }
      if (!liveAgent) {
        if (draftKey) {
          const nextPref = this.setDraftPreference(draftKey, enabled);
          return { ok: true, enabled: nextPref, isDraft: true, draftPreference: nextPref };
        }
        throw fail('TEAM_ROOT_REQUIRED', '需要活跃的根会话才能应用团队设置');
      }
      const opKey = operationId && liveAgent.id ? JSON.stringify([liveAgent.id, operationId]) : '';
      if (opKey && recentOps.has(opKey)) {
        return { ...recentOps.get(opKey), enabled: svc.isEnabled(liveAgent) === true };
      }

      let persistError = null;
      try {
        await svc.setEnabled(liveAgent, Boolean(enabled), signal);
      } catch (error) {
        persistError = error;
      }

      // Always read back authoritative Host state.
      let actualEnabled = false;
      try {
        actualEnabled = svc.isEnabled(liveAgent) === true;
      } catch {
        throw fail('TEAM_STATE_UNVERIFIED', '无法核对原生团队开关状态');
      }

      if (persistError && actualEnabled !== Boolean(enabled)) {
        throw fail(
          String(persistError?.code || 'TEAM_TOGGLE_FAILED'),
          String(persistError?.message || '切换团队状态失败'),
          { actualEnabled },
        );
      }

      const result = { ok: true, enabled: actualEnabled, isDraft: false };
      rememberOp(opKey, result);
      return result;
    },

    async applyDraftPreferenceOnFirstSend({ liveAgent, draftKey, signal } = {}) {
      const pref = this.getDraftPreference(draftKey);
      if (!pref) return { ok: true, applied: false, enabled: false };
      if (!this.isAvailable()) {
        return { ok: false, code: 'TEAM_UNAVAILABLE', message: '原生团队能力不可用，已暂停需要团队协作的发送' };
      }
      try {
        const res = await this.setEnabled({ liveAgent, isChild: false, enabled: true, draftKey, signal });
        this.clearDraftPreference(draftKey);
        return { ok: res.enabled === true, applied: true, enabled: res.enabled === true };
      } catch (error) {
        return { ok: false, code: String(error?.code || 'TEAM_ENABLE_FAILED'), message: String(error?.message || '开启原生团队失败') };
      }
    },

    async getBoard({ liveAgent, rootSessionId, signal } = {}) {
      const svc = teams();
      const capacity = executionPort ? executionPort.capacityOf(liveAgent) : { known: false, running: 0, limit: 0, available: 0 };
      if (!svc || typeof svc.listTasks !== 'function' || !liveAgent) {
        return { available: false, enabled: false, tasks: [], members: [], capacity };
      }
      const enabled = typeof svc.isEnabled === 'function' ? svc.isEnabled(liveAgent) === true : false;
      let tasks = [];
      try {
        const raw = svc.listTasks(liveAgent);
        if (Array.isArray(raw)) tasks = raw;
      } catch {
        tasks = [];
      }
      const members = executionPort && rootSessionId
        ? await executionPort.listDescendants(rootSessionId, signal).catch(() => [])
        : [];
      return { available: true, enabled, tasks, members, capacity };
    },

    getTask(leadAgent, taskId) {
      return teams()?.getTask?.(leadAgent, taskId);
    },

    async createTask(leadAgent, request, signal) {
      const svc = teams();
      if (!svc || typeof svc.createTask !== 'function') {
        throw fail('TEAM_UNAVAILABLE', '当前 DSH 运行时未提供原生任务看板');
      }
      if (!leadAgent) throw fail('TEAM_LEAD_REQUIRED', '缺少总导演根代理实例');
      try {
        return await svc.createTask(leadAgent, request, signal);
      } catch (error) {
        if (error?.code === 'TEAM_TASK_PERSISTENCE_UNCONFIRMED' && typeof svc.listTasks === 'function') {
          let existing = null;
          try {
            const list = svc.listTasks(leadAgent);
            if (Array.isArray(list)) {
              existing = list.find(t => t?.subject === request?.subject && t?.status !== 'deleted') ?? null;
            }
          } catch { /* ignore */ }
          throw fail('TEAM_TASK_PERSISTENCE_UNCONFIRMED', '任务写入耐久状态待核对，已停止重复创建', { existingTask: existing });
        }
        throw error;
      }
    },

    async updateTask(leadAgent, request, signal) {
      const svc = teams();
      if (!svc || typeof svc.updateTask !== 'function') {
        throw fail('TEAM_UNAVAILABLE', '当前 DSH 运行时未提供原生任务看板');
      }
      if (!leadAgent) throw fail('TEAM_LEAD_REQUIRED', '缺少总导演根代理实例');
      try {
        return await svc.updateTask(leadAgent, request, signal);
      } catch (error) {
        let latestTask = null;
        if (typeof svc.getTask === 'function' && request?.taskId) {
          try { latestTask = svc.getTask(leadAgent, request.taskId) ?? null; } catch { /* ignore */ }
        }
        throw fail(
          String(error?.code || 'TEAM_TASK_UPDATE_FAILED'),
          String(error?.message || '更新团队任务失败'),
          { latestTask },
        );
      }
    },
  };
}
