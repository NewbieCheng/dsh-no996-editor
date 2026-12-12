// Authorization for Agent exports only. Studio's manual export is independent.
// The token is the Native Host's actual in-flight turn, never a renderer/model ID.
export function createExportPolicy({ activeTurn, getWorkMode, verifyAutomatic, confirm } = {}) {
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
      const mayAutoExport = async () => {
        try {
          const mode = await Promise.resolve(getWorkMode?.(project.projectId, turn.conversation));
          return mode?.autoExport === true && (mode.effective === 'produce' || mode.phase === 'produce');
        } catch { return false; }
      };
      if (!(await mayAutoExport() && await verifyAutomatic?.(project, ask) === true && await mayAutoExport())) {
        if (!stillCurrent()) return { reason: '剪辑回合已经结束，未启动导出。' };
        const result = await confirm?.({ turn, ask, callId: exec.callId, signal: exec.signal });
        if (result !== 'allowed-once') return { reason: '未获得本轮导出确认，未启动导出。可先交付预览，或在剪辑台手动导出。' };
      }
    }
    return { stillCurrent };
  };
}
