// Authorization for Agent exports only. Studio's manual export is independent.
// The token is the Native Host's actual in-flight turn, never a renderer/model ID.
export function createExportPolicy({ activeTurn, getWorkMode, verifyAutomatic, confirm, hasFullAccess } = {}) {
  const attempts = new WeakMap();
  return async function reserve({ project, exec, ask }) {
    const turn = activeTurn?.(exec.agent);
    if (!turn || turn.projectId !== project.projectId || turn.conversation !== (project.conversation ?? '')) {
      return { reason: '没有可核实的剪辑回合。请在剪辑台使用手动导出。' };
    }
    let seen = attempts.get(turn.token);
    if (!seen) attempts.set(turn.token, seen = new Set());
    const request = JSON.stringify(ask);
    if (seen.has(request)) return { reason: '这一轮已请求过相同的导出，不重复提交。请查看导出状态。' };
    seen.add(request);
    const stillCurrent = () => !exec.signal?.aborted && activeTurn?.(exec.agent)?.token === turn.token;
    if (!stillCurrent()) return { reason: '剪辑回合已经结束，未启动导出。' };
    if (ask.kind !== 'stills') {
      // Full access replaces the one-off prompt, not phase admission or a
      // request to export. Re-read it at dispatch in case the user switched.
      const fullAccess = () => {
        try { return hasFullAccess?.(exec.agent) === true; }
        catch { return false; }
      };
      const productionMode = async () => {
        try {
          const mode = await Promise.resolve(getWorkMode?.(project.projectId, turn.conversation));
          return (mode?.effective ?? mode?.phase) === 'produce' ? mode : null;
        } catch { return null; }
      };
      const mode = await productionMode();
      if (!(mode?.autoExport === true && await verifyAutomatic?.(project, ask) === true && (await productionMode())?.autoExport === true)) {
        if (!stillCurrent()) return { reason: '剪辑回合已经结束，未启动导出。' };
        if (mode && fullAccess()) {
          if (mode.autoExport === true) return { reason: '自动导出校验未通过或设置已变更，未启动导出。请检查影片和导出设置。' };
          return { stillCurrent: () => stillCurrent() && fullAccess() };
        }
        const result = await confirm?.({ turn, ask, callId: exec.callId, signal: exec.signal });
        if (result !== 'allowed-once') return { reason: '未获得本轮导出确认，未启动导出。可先交付预览，或在剪辑台手动导出。' };
      }
    }
    return { stillCurrent };
  };
}
