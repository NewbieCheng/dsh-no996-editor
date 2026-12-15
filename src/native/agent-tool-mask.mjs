// Experimental admission primitive. A caller must supply independently verified
// ToolDefinition identities and reject the model step if installation fails.
// It is deliberately not mounted until real Host scope/lifecycle tests pass.
const failure = reason => Object.assign(new Error(reason), { code: 'TOOL_MASK_UNAVAILABLE' });

export function createAgentToolMask({ globalTools } = {}) {
  if (typeof globalTools?.definitions !== 'function') throw new TypeError('global tools registry is required');
  const installed = new Map(); // exact Agent object, never just session id

  function remove(agent) {
    const current = installed.get(agent);
    if (!current) return;
    installed.delete(agent);
    try { current.guard(); } catch { /* scope already disposed */ }
    try { current.restrict(); } catch { /* scope already disposed */ }
  }

  function apply(agent, approved) {
    if (!(approved instanceof Map) || approved.size === 0) throw failure('No verified tool identities');
    approved = new Map(approved);
    const scoped = agent?.ctx?.get?.('tools');
    if (typeof scoped?.restrict !== 'function' || typeof scoped?.guard !== 'function' ||
        typeof scoped?.definitions !== 'function' || typeof scoped?.get !== 'function') throw failure('Scoped tool controls unavailable');
    const global = new Map(globalTools.definitions().map(definition => [definition.name, definition]));
    const allow = [];
    for (const [name, expected] of approved) {
      if (typeof name !== 'string' || expected?.name !== name) throw failure('Invalid verified tool identity');
      if (global.has(name)) {
        if (global.get(name) !== expected) throw failure('Global tool identity changed');
        allow.push(name);
      }
    }
    if (!allow.length) throw failure('No verified global tools');
    let unrestrict;
    let unguard;
    try {
      // Restrictions intersect: install the new one before removing our old one.
      unrestrict = scoped.restrict({ allow });
      if (typeof unrestrict !== 'function') throw failure('Scoped restriction has no disposer');
      unguard = scoped.guard(exec => {
        if (exec?.agent !== agent || !approved.has(exec.name)) return '此剪辑会话未允许此工具。';
        try {
          if (scoped.get(exec.name, agent) !== approved.get(exec.name)) return '工具来源已改变，请重新配置。';
        } catch { return '无法验证工具来源。'; }
        return undefined;
      });
      if (typeof unguard !== 'function') throw failure('Scoped guard has no disposer');
      for (const definition of scoped.definitions(agent)) {
        if (approved.get(definition.name) !== definition) throw failure('An unverified scoped tool remains visible');
      }
      const previous = installed.get(agent);
      installed.set(agent, { restrict: unrestrict, guard: unguard, approved, globalNames: allow });
      try { previous?.guard(); } catch { /* previous scope may already be disposed */ }
      try { previous?.restrict(); } catch { /* previous scope may already be disposed */ }
    } catch (error) {
      try { unguard?.(); } catch { /* already disposed */ }
      try { unrestrict?.(); } catch { /* already disposed */ }
      if (error?.code === 'TOOL_MASK_UNAVAILABLE') throw error;
      throw failure('Failed to install the scoped tool mask');
    }
  }

  // A scoped tool can register after apply(); the host must call this before
  // each managed request and reject that request if verification fails.
  function verify(agent) {
    const current = installed.get(agent);
    const scoped = agent?.ctx?.get?.('tools');
    if (!current || typeof scoped?.definitions !== 'function') throw failure('Scoped tool policy is unavailable');
    const global = new Map(globalTools.definitions().map(definition => [definition.name, definition]));
    for (const name of current.globalNames) {
      if (global.get(name) !== current.approved.get(name)) throw failure('Global tool identity changed');
    }
    for (const definition of scoped.definitions(agent)) {
      if (current.approved.get(definition.name) !== definition) throw failure('An unverified scoped tool remains visible');
    }
  }

  function dispose() { for (const agent of [...installed.keys()]) remove(agent); }
  return Object.freeze({ apply, verify, remove, dispose });
}
