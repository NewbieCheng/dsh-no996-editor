/**
 * DSH 0.3.0-rc.1 Subagent Execution Port (`src/collaboration/execution-port.mjs`).
 *
 * Wraps the live `subagents` service (`capacityOf`, `getProvider`, `startActivation`,
 * `listDescendants`, `interruptByUser`) with verified signatures, strict root/parent
 * verification, and honest stop state (`stopState: 'requested'`).
 */

import { describeDispatchSupport } from '../batch/subagent-dispatch.mjs';

const fail = (code, message, cause) => Object.assign(new Error(message), { code, ...(cause ? { cause } : {}) });

export function createExecutionPort({ getSubagents } = {}) {
  const subagents = () => (typeof getSubagents === 'function' ? getSubagents() : getSubagents);

  return {
    describeCapability() {
      return describeDispatchSupport(subagents());
    },

    /**
     * Read current capacity for a live tree caller (`running`, `limit`, `available`).
     * Never reserves capacity or borrows across roots.
     */
    capacityOf(caller) {
      const svc = subagents();
      if (!svc || typeof svc.capacityOf !== 'function' || !caller) {
        return { known: false, running: 0, limit: 0, available: 0 };
      }
      try {
        const cap = svc.capacityOf(caller);
        const running = Number.isFinite(cap?.running) ? Math.max(0, cap.running) : 0;
        const limit = Number.isFinite(cap?.limit) ? Math.max(0, cap.limit) : 0;
        const available = Math.max(0, limit - running);
        return { known: true, running, limit, available };
      } catch {
        return { known: false, running: 0, limit: 0, available: 0 };
      }
    },

    async listDescendants(rootSessionId, signal) {
      const svc = subagents();
      if (!svc || typeof svc.listDescendants !== 'function' || !rootSessionId) {
        return [];
      }
      const rows = await svc.listDescendants(rootSessionId, signal);
      if (!Array.isArray(rows)) return [];
      return rows.filter(row => row?.kind !== 'diagnostic').map(row => ({
        childSessionId: String(row?.sessionId ?? row?.childSessionId ?? row?.id ?? ''),
        parentSessionId: row.parentId ?? row.parentSessionId ?? null,
        rootSessionId: typeof row?.rootSessionId === 'string' ? row.rootSessionId : rootSessionId,
        name: typeof row?.name === 'string' ? row.name : (typeof row?.label === 'string' ? row.label : null),
        status: row.activity ?? row.status ?? 'unknown',
        resumable: row.mode === 'continuable',
      })).filter(r => r.childSessionId);
    },

    async verifyDescendant(rootSessionId, childSessionId, expectedParentSessionId, signal) {
      if (!rootSessionId || !childSessionId) return { ok: false, reason: 'missing_identity' };
      const svc = subagents();
      if (!svc || typeof svc.listDescendants !== 'function') {
        // When host does not expose listDescendants, fail closed for parallel team writes.
        return { ok: false, reason: 'descendants_unavailable' };
      }
      const list = await this.listDescendants(rootSessionId, signal);
      const found = list.find(entry => entry.childSessionId === childSessionId);
      if (!found) return { ok: false, reason: 'not_in_root_tree' };
      if (found.rootSessionId !== rootSessionId) return { ok: false, reason: 'root_mismatch' };
      if (!expectedParentSessionId || found.parentSessionId !== expectedParentSessionId) {
        return { ok: false, reason: 'parent_mismatch', entry: found };
      }
      if (!found.resumable) return { ok: false, reason: 'not_continuable' };
      return { ok: true, entry: found };
    },

    /**
     * Request stop via authorized `interruptByUser(childSessionId)`.
     * Acceptance is reported as `stopState: 'requested'`, never fabricated as final stopped.
     */
    async stopChild(childSessionId) {
      if (typeof childSessionId !== 'string' || !childSessionId) {
        throw fail('INVALID_CHILD', '缺少有效子智能体会话标识');
      }
      const svc = subagents();
      if (!svc || typeof svc.interruptByUser !== 'function') {
        return { ok: false, code: 'STOP_UNAVAILABLE', message: '当前运行时不支持从网关停止该子智能体' };
      }
      await svc.interruptByUser(childSessionId);
      return { ok: true, stopState: 'requested', childSessionId };
    },
  };
}
