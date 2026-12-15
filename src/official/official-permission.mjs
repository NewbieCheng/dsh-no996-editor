const FULL_ACCESS = 'danger-full-access';
const WORKSPACE_WRITE = 'workspace-write';

const fail = code => { throw Object.assign(new Error(code), { code }); };

// A draft has no DSH Session yet. Only an explicit choice for this exact draft
// may transfer to its new root; project hints never change a live permission.
export function createSessionPermissions({ ctx, gateway, verify }) {
  const pending = new Map();
  const presets = () => ctx.get?.('permissionPresets');
  const available = () => typeof presets()?.set === 'function';
  const names = () => presets()?.catalog?.().options.map(option => option.value) ?? [];
  const live = id => {
    const session = ctx.agents?.get?.(id)?.session;
    return session?.id === id ? session : undefined;
  };
  function apply(sessionId, preset) {
    const session = live(sessionId);
    if (!session) fail('PROJECT_PERMISSION_SESSION');
    const service = presets();
    if (!service?.set || !service.current) fail('PROJECT_PERMISSION_UNAVAILABLE');
    service.set(session, preset);
    if (service.current(session) !== preset) fail('PROJECT_PERMISSION_NOT_APPLIED');
  }
  async function request({ projectId, conversation, preset }, write) {
    if (typeof projectId !== 'string' || !/^[\w-]{6,40}$/.test(projectId) || typeof conversation !== 'string') fail('PERMISSION_INPUT');
    if (write && preset !== FULL_ACCESS && preset !== WORKSPACE_WRITE) fail('PERMISSION_INPUT');
    const draft = /^draft-[\w-]{1,56}$/.test(conversation);
    const key = `${projectId}:${conversation}`;
    const probe = !write && !conversation;
    const row = draft || probe ? null : await gateway.resolve(projectId, conversation, write);
    if (!row) await verify(projectId);
    if (write) {
      if (row?.child) fail('PROJECT_PERMISSION_CHILD');
      if (!available() || !names().includes(preset)) fail('PROJECT_PERMISSION_UNAVAILABLE');
      if (draft) pending.set(key, preset);
      else apply(row.sessionId, preset);
      return { ok: true, preset, applied: !draft };
    }
    const session = row && live(row.sessionId);
    const current = !row ? pending.get(key) ?? presets()?.catalog?.().defaultPreset
      : session && presets()?.current?.(session);
    return { available: available() && !row?.child && (!row || !!session), current: current ?? null, names: names(),
      fullAccess: FULL_ACCESS, workspace: WORKSPACE_WRITE };
  }
  return {
    available, names, request,
    applyDraft(projectId, draft, sessionId) {
      const key = `${projectId}:${draft}`;
      const preset = pending.get(key);
      if (!pending.delete(key)) return;
      apply(sessionId, preset);
    },
    hasFullAccess(agent) {
      const session = agent?.session;
      if (!session?.id || live(session.id) !== session) return false;
      const service = presets();
      if (service?.current?.(session) !== FULL_ACCESS) return false;
      const spec = service.resolve(FULL_ACCESS);
      return spec.sandbox === FULL_ACCESS && spec.approval === 'never';
    },
    close: () => pending.clear(),
  };
}
