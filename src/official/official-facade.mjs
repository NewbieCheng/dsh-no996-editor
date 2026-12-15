/**
 * Source for an injectable expression, not an installed bridge. Evaluating it
 * produces a factory: factory({ invoke, on, platform }). The host must supply
 * these capabilities from a trusted isolated context, never from the page.
 * invoke(channel) and on(channel, listener) are optional; on returns an
 * unsubscribe function. No URL, credential, or project path is embedded here.
 *
 * The UI-only preferences and layout last for this facade instance only. All
 * agent, history, file, permission, tab and installation operations fail closed
 * unless their specific capability is supplied by an authenticated host bridge.
 */
function officialFacadeFactory(bridge) {
  bridge = bridge && typeof bridge === 'object' ? bridge : {};
  /* How long a running turn may wait for its stream to return before the page gives
     up visibly. A brief loopback hiccup or a laptop lid must not lose the turn. */
  const RECONCILE_MS = 10000;
  const RECOVERY_MS = Number.isFinite(bridge.recoveryMs) && bridge.recoveryMs > 0 ? Math.min(600000, bridge.recoveryMs) : 60000;
  const unavailable = (operation) => {
    const error = new Error('OpenFilm capability unavailable: ' + operation);
    error.code = 'OPENFILM_UNAVAILABLE';
    return error;
  };
  const denied = (operation) => () => Promise.reject(unavailable(operation));
  const methods = (prefix, names) => Object.fromEntries(names.map((name) => [name, denied(prefix + '.' + name)]));
  const emitters = new Map();
  const listenLocal = (name) => (listener) => {
    if (typeof listener !== 'function') return () => {};
    let listeners = emitters.get(name);
    if (!listeners) emitters.set(name, listeners = new Set());
    listeners.add(listener);
    let active = true;
    return () => { if (active) { active = false; listeners.delete(listener); } };
  };
  const emit = (name, value) => {
    for (const listener of [...(emitters.get(name) || [])]) listener(value);
  };

  // Only these fixed RPC and event channels may reach the supplied bridge.
  // The Host must independently authorize project IDs and validate all payloads.
  // The permission row the composer menu renders. Upstream draws the model and
  // the thinking effort; one patched upstream file (vendor/official-shell/patch.diff)
  // also draws a `permission` row, and this is what the facade puts in it.
  // Two choices, because a row without a real choice is not drawn at all.
  const permissionOption = state => {
    if (!state || typeof state !== 'object') return null;
    // English transport labels; the chat shell translates known ids via
    // composer.permission / composer.permissionLevels.*.
    const choices = [
      { value: 'danger-full-access', name: 'Full access' },
      { value: 'workspace-write', name: 'Workspace only' },
    ];
    // `current` is what the Host applied. A value we do not name is still shown,
    // as itself: hiding the whole row lost the choice entirely (the row went
    // missing whenever the Host reported a preset this build did not know).
    const current = typeof state.current === 'string' ? state.current : '';
    if (!current) return null;
    const options = choices.some(choice => choice.value === current)
      ? choices
      : [...choices, { value: current, name: current }];
    return {
      id: 'permission',
      name: 'Permission',
      category: 'permission',
      type: 'select',
      currentValue: current,
      options,
    };
  };
  const rpcAllow = new Set(['cover:authorize-draft', 'chat:load', 'chat:navigation', 'chat:work-tree', 'chat:director-set', 'work:preview', 'work:enter', 'agent:collaboration', 'agent:team-set', 'team:board', 'team:task-update', 'batch:stop-work', 'batch:stop-batch', 'batch:retry-work', 'batch:reconcile', 'chat:starters', 'chat:log', 'chat:create', 'chat:history', 'chat:mutate', 'chat:archive-state', 'editor:link', 'client:log', 'agent:prompt', 'skills:list', 'agent:cancel', 'agent:models', 'agent:select-model', 'agent:thinking', 'agent:select-thinking', 'agent:attach', 'agent:turn-state', 'agent:running', 'agent:mode', 'agent:mode-set', 'agent:answer-permission', 'agent:permission', 'agent:permission-set', 'agent:session', 'agent:trace', 'probe:drag', 'client:version', 'prefs:get', 'prefs:set', 'template:list', 'template:create', 'project:create-blank', 'template:recipe-preview', 'template:recipe-slots', 'template:recipe-save', 'template:local-list', 'template:local-get', 'template:local-delete', 'template:local-import', 'template:local-import-motion', 'template:local-export', 'template:local-create', 'template:market-get', 'template:market-set', 'template:market-refresh', 'template:market-install', 'account:balance', 'account:overview', 'account:traces', 'account:pricing', 'auth:status', 'auth:logout', 'auth:action', 'auth:remember-get', 'auth:remember-set', 'auth:remember-clear', 'diag:list', 'diag:export', 'diag:clear', 'diag:prefs', 'asr:status', 'asr:install', 'asr:cancel', 'asr:choice-get', 'asr:choice-set', 'dictation:transcribe', 'search:status', 'search:choice-set', 'models:list', 'models:preview', 'models:install', 'models:cancel', 'models:remove', 'models:import-local', 'models:pre-migrate', 'vision:authorize', 'stage:deliverable-check']);
  const eventAllow = new Set(['desktop:full-screen', 'desktop:toggle-chat', 'desktop:open-settings']);
  const rpc = async (channel, payload) => {
    if (!rpcAllow.has(channel) || typeof bridge.invoke !== 'function') throw unavailable(channel);
    try { return await bridge.invoke(channel, payload); }
    catch (error) {
      // Keep the Host's reason: replacing it with a bare 'unavailable' is what
      // made a 503 look like a missing capability and cost a round of diagnosis.
      const wrapped = unavailable(channel);
      const detail = error && error.message ? String(error.message).slice(0, 300) : '';
      if (detail) wrapped.message = wrapped.message + ' — ' + detail;
      if (error && typeof error.code === 'string') wrapped.code = error.code;
      throw wrapped;
    }
  };
  // Do not forward the path supplied by a page. Match it to the official
  // shell's current project and send only the opaque ID; the Host must also
  // authorize that ID against Studio's project registry on every request.
  const projectId = async (projectPath) => {
    const match = /^\/projects\/([A-Za-z0-9_-]{6,40})\/?$/.exec(globalThis.location?.pathname || '');
    if (!match || typeof projectPath !== 'string' || typeof globalThis.openfilmDesktop?.hello !== 'function') throw unavailable('project');
    const current = (await globalThis.openfilmDesktop.hello())?.project;
    // The chat may address a project before the shell reports it as current
    // (or with a re-cased path), so fall back to Studio's own registry instead
    // of refusing: the ID still has to match the page and an existing project.
    let known = current && current.id === match[1] && current.path === projectPath ? current : null;
    if (!known) {
      try {
        const listed = await (await fetch('/api/projects', { credentials: 'same-origin' })).json();
        const items = Array.isArray(listed) ? listed : (Array.isArray(listed?.projects) ? listed.projects : []);
        known = items.find(item => item && item.id === match[1] &&
          (item.path === projectPath || String(item.path || '').replace(/[\\/]+$/, '') === projectPath.replace(/[\\/]+$/, ''))) || null;
      } catch { known = null; }
    }
    if (!known) throw unavailable('project');
    return match[1];
  };
  const remoteEvent = (channel, convert) => (listener) => {
    if (typeof listener !== 'function' || !eventAllow.has(channel) || typeof bridge.on !== 'function') return () => {};
    let active = true;
    let stop;
    try {
      stop = bridge.on(channel, (value) => { if (active) listener(convert(value)); });
    } catch { return () => {}; }
    return () => {
      if (!active) return;
      active = false;
      if (typeof stop === 'function') stop();
    };
  };
  const silentEvent = () => () => {};
  let prefs = { developer: false, changes: true, notify: true };
  let layout = { chatOpen: true, chatWidth: 420 };
  // Studio's layout editor saves the whole workspace arrangement through
  // saveLayout; keeping every field is what makes a docked-right chat stick.
  try {
    const saved = JSON.parse(localStorage.getItem('no996.openfilm.layout') || 'null');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) layout = { ...layout, ...saved };
  } catch { /* no stored layout */ }
  let theme = 'light';
  let language = 'en';
  const prefView = () => ({ ...prefs });
  // One DSH-backed agent in the official roster: the composer can pick it and
  // send; every turn still goes through the Host's own session and policy.
  const DSH_AGENT_ID = 'deepseek';
  const roster = [{ id: DSH_AGENT_ID, name: 'DeepSeek Harness', shown: true, status: 'ready', configurationRevision: 1 }];
  const agents = {
    ...methods('agents', ['connect', 'cancelSignIn', 'disconnect', 'switchAccount', 'usage', 'setShown', 'saveOpenFilmModels', 'locate', 'useAutomatic', 'install', 'diagnose', 'openSetup', 'report', 'copyReport', 'saveOwnModel', 'removeOwnModel', 'mcp', 'skills', 'allowSkill', 'allowMcp']),
    list: async () => roster,
    refresh: async () => roster,
    onChange: silentEvent,
  };
  // Studio treats a host that exposes `tabs` as a tabbed app: its "open project"
  // then goes through tabs.open and never routes the page, and its project cards
  // await tabs.list without a catch. This window has one document and no tab
  // bar, so the shape must be absent rather than present-but-rejecting.
  const tabs = undefined;
  // key -> { projectId, conversation }. The panel's key is per turn, the conversation
  // is per chat: the Host keeps one ACP Session per conversation, so every call must
  // name which one it means (otherwise a new chat continues the previous one).
  const agentKeys = new Map();
  const activeConversationByProject = new Map();
  const scopeOf = (key) => {
    const value = agentKeys.get(key);
    if (!value) return undefined;
    if (typeof value === 'string') return { projectId: value, conversation: '' };
    return { projectId: value.projectId, conversation: typeof value.conversation === 'string' ? value.conversation : '' };
  };
  const pendingAgentPrompts = new Map();
  const agentListeners = new Set();
  const agentSources = new Map();
  const inflightStarts = new Map();
  const lastEmittedUsage = new Map();
  const lastEmittedMode = new Map();
  const facadeHealth = {
    duplicateAttachBlocked: 0,
    sseReconnects: 0,
    sseRecovered: 0,
    sseRecoveryFailures: 0,
  };
  const publishFacadeHealth = () => {
    try {
      globalThis.__no996FacadeHealth = {
        activeConnections: agentKeys.size,
        inflightConnections: inflightStarts.size,
        sseSubscriptions: agentSources.size,
        duplicateAttachBlocked: facadeHealth.duplicateAttachBlocked,
        sseReconnects: facadeHealth.sseReconnects,
        sseRecovered: facadeHealth.sseRecovered,
        sseRecoveryFailures: facadeHealth.sseRecoveryFailures,
      };
    } catch { /* ignore */ }
  };
  publishFacadeHealth();
  // What this window actually received, per project. Sent back once at the end
  // of every turn so `/diagnose` can separate "never published" from "published
  // and lost" from "received and ignored by the shell".
  const traceByProject = new Map();
  const traceFor = (id) => {
    let entry = traceByProject.get(id);
    if (!entry) traceByProject.set(id, entry = { seen: 0, kinds: Object.create(null) });
    return entry;
  };
  const emitAgent = (event) => { for (const listener of [...agentListeners]) { try { listener(event); } catch { /* one closed view */ } } };
  const ensureAgentSource = (id) => {
    const current = agentSources.get(id);
    if (current) return current.ready;
    if (typeof EventSource !== 'function') return Promise.reject(unavailable('agent.events'));
    let resolveReady, rejectReady;
    const entry = {
      source: null,
      lastSeq: -1,
      ready: new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; }),
      waiting: true,
      closed: false,
      attempts: 0,
      deadline: 0,
      timer: 0,
      readyTimer: 0,
    };
    agentSources.set(id, entry);
    publishFacadeHealth();
    const reportStream = (code, message, level) => {
      try {
        globalThis.__no996ShowError?.(message, {
          layer: 'sse', channel: 'stream:events', code, level,
          quiet: currentProjectId() !== id,
          detail: { attempts: entry.attempts },
        });
      } catch { /* diagnostics cannot block recovery */ }
    };
    const disconnect = () => {
      const old = entry.source;
      entry.source = null;
      clearTimeout(entry.readyTimer);
      try { old?.close(); } catch { /* already gone */ }
    };
    const fail = () => {
      if (entry.closed || agentSources.get(id) !== entry) return;
      if (awaiting()) {
        facadeHealth.sseRecoveryFailures += 1;
        reportStream('SSE_RECOVERY_FAILED', '实时连接未恢复，任务可能仍在运行。请查看原生会话，不要重复发送。', 'error');
      }
      entry.closed = true;
      agentSources.delete(id);
      publishFacadeHealth();
      clearTimeout(entry.timer);
      clearTimeout(entry.reconcileTimer);
      disconnect();
      if (entry.waiting) { entry.waiting = false; rejectReady(unavailable('agent.events')); }
      for (const pending of pendingAgentPrompts.values()) {
        if (pending.source === entry && pending.dispatched) pending.rejectTerminal(unavailable('连接中断，任务可能仍在运行，请先查看原生会话，不要重复发送。'));
      }
    };
    /** Is some dispatched turn of this project still waiting for its terminal frame? */
    const awaiting = () => {
      for (const pending of pendingAgentPrompts.values()) {
        if (pending.source === entry && pending.dispatched && !pending.terminalSeen) return true;
      }
      return false;
    };
    /**
     * The stream is back. A turn that ended while it was down may have no terminal
     * left to replay, so ask the Host what actually happened rather than leaving the
     * answer looking unfinished (or claiming a success nobody saw).
     */
    const readOutcomes = async () => {
      for (const [key, pending] of [...pendingAgentPrompts]) {
        if (pending.source !== entry || !pending.dispatched || pending.terminalSeen) continue;
        let state;
        try {
          const scope = scopeOf(key);
          state = await rpc('agent:turn-state', { projectId: id, conversation: scope ? scope.conversation : '', turnId: pending.turnId });
        } catch { state = null; }
        if (entry.closed || agentSources.get(id) !== entry || pendingAgentPrompts.get(key) !== pending || pending.terminalSeen) continue;
        if (state?.active) { pending.unknownSince = 0; continue; }
        const settled = state?.lastSettled;
        if (!settled || settled.turnId !== pending.turnId) {
          if (entry.deadline) continue; // Transport recovery has its own bounded deadline.
          pending.unknownSince ||= Date.now();
          if (Date.now() - pending.unknownSince > 30000) pending.rejectTerminal(new Error('暂时无法确认运行结果，请查看 DSH 原生会话，不要重复发送。'));
          continue;
        }
        const stopReason = settled.stopReason === 'cancelled' ? 'cancelled' : 'end_turn';
        const outcome = settled.ok
          ? { ok: true, stopReason }
          : { ok: false, error: String(settled.error || 'turn failed') };
        pending.terminalSeen = true;
        emitAgent({ key, kind: 'done', turnId: pending.turnId, ...outcome });
        pending.resolveTerminal(outcome);
      }
    };
    let checking = null;
    const reconcile = () => {
      if (!checking) checking = readOutcomes().finally(() => { checking = null; });
      return checking;
    };
    // Only a dispatched turn needs a watchdog. Idle project streams should not
    // keep a timer alive, and a slow check must not overlap its successor.
    entry.watchTurn = () => {
      if (entry.reconcileTimer || entry.closed || !awaiting()) return;
      entry.reconcileTimer = setTimeout(async () => {
        try {
          if (!entry.closed && agentSources.get(id) === entry && awaiting()) await reconcile();
        } finally {
          entry.reconcileTimer = 0;
          if (agentSources.get(id) === entry) entry.watchTurn();
        }
      }, RECONCILE_MS);
    };
    entry.close = fail;
    entry.releaseIdle = () => {
      if (awaiting()) return;
      clearTimeout(entry.reconcileTimer);
      entry.reconcileTimer = 0;
      if (entry.deadline || currentProjectId() !== id) fail();
    };
    const retry = () => {
      disconnect();
      if (!awaiting()) { fail(); return; }
      const now = Date.now();
      const first = !entry.deadline;
      if (first) entry.deadline = now + RECOVERY_MS;
      if (now >= entry.deadline) { fail(); return; }
      entry.attempts += 1;
      facadeHealth.sseReconnects += 1;
      publishFacadeHealth();
      if (first) reportStream('SSE_RECONNECTING', '实时连接中断，正在恢复。请勿重复发送。', 'warn');
      try {
        void rpc('client:log', { event: 'CHAT_STREAM_RECONNECT', detail: { attempts: entry.attempts } }).catch(() => {});
      } catch { /* ignore */ }
      const delay = Math.min(entry.deadline - now, 15000, 500 * 2 ** Math.min(entry.attempts - 1, 5));
      clearTimeout(entry.timer);
      entry.timer = setTimeout(connect, delay);
    };
    const connect = () => {
      if (entry.closed || agentSources.get(id) !== entry) return;
      if (entry.deadline && (!awaiting() || Date.now() >= entry.deadline)) { fail(); return; }
      let source;
      try {
        // Resume from the last sequence this page applied: the Host replays only what
        // came after it, so a turn continues instead of repeating its middle.
        const suffix = entry.lastSeq >= 0 ? `&afterSeq=${entry.lastSeq}` : '';
        source = new EventSource('/__dsh/official-events?projectId=' + encodeURIComponent(id) + suffix);
      } catch { retry(); return; }
      entry.source = source;
      const currentSource = () => !entry.closed && entry.source === source && agentSources.get(id) === entry;
      // Browser OPEN is not the Host's ready handshake. Bound every attempt, not just admission.
      let ready = false;
      const wait = entry.deadline ? Math.max(0, Math.min(10000, entry.deadline - Date.now())) : 10000;
      entry.readyTimer = setTimeout(() => { if (currentSource() && !ready) retry(); }, wait);
      source.addEventListener('ready', () => {
        if (!currentSource() || ready) return;
        if (entry.deadline && Date.now() >= entry.deadline) { fail(); return; }
        ready = true;
        clearTimeout(entry.readyTimer);
        if (entry.waiting) { entry.waiting = false; resolveReady(entry); }
        if (entry.deadline && awaiting()) {
          facadeHealth.sseRecovered += 1;
          publishFacadeHealth();
          reportStream('SSE_RECOVERED', '实时连接已恢复，正在核对任务状态。', 'info');
        }
        entry.attempts = 0;
        entry.deadline = 0;
        if (awaiting()) void reconcile();
        entry.watchTurn();
      });
      source.onerror = () => { if (currentSource()) retry(); };
      source.onmessage = (message) => {
        if (!currentSource()) return;
        let value;
        try { value = JSON.parse(message.data); } catch { fail(); return; }
        if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.key !== 'string' || typeof value.kind !== 'string') { fail(); return; }
        if (typeof value.seq === 'number' && Number.isFinite(value.seq)) entry.lastSeq = Math.max(entry.lastSeq, value.seq);
        if (value.kind === 'conversation_archived') {
          try { globalThis.dispatchEvent(new CustomEvent('no996-openfilm:sessions-changed', { detail: { projectId: id, reason: value.reason || 'archived' } })); } catch {}
          return;
        }
        if (value.kind === 'done') {
          const pending = pendingAgentPrompts.get(value.key);
          if (!pending || pending.source !== entry || !pending.dispatched || value.turnId !== pending.turnId || pending.terminalSeen) return;
          if (typeof value.ok !== 'boolean' || (value.ok && !['end_turn', 'cancelled'].includes(value.stopReason)) || (!value.ok && typeof value.error !== 'string')) { fail(); return; }
          pending.terminalSeen = true;
          emitAgent(value);
          pending.resolveTerminal(value.ok ? { ok: true, stopReason: value.stopReason } : { ok: false, error: value.error });
        } else {
          const counts = traceFor(id);
          counts.seen += 1;
          // Live frames are not `session/update`s, so they would otherwise be invisible in the
          // trace: a turn that streamed shows stream=N beside the committed update kinds.
          const name = value.kind === 'stream'
            ? 'stream'
            : value.update && typeof value.update.sessionUpdate === 'string' ? value.update.sessionUpdate : '';
          if (/^[a-z_]{1,40}$/.test(name)) counts.kinds[name] = (counts.kinds[name] || 0) + 1;
          emitAgent(value);
        }
      };
    };
    connect();
    return entry.ready;
  };
  const closeAgent = key => {
    const scope = scopeOf(key);
    if (!scope) return;
    const pending = pendingAgentPrompts.get(key);
    if (pending) {
      if (!pending.dispatched) { pending.cancelled = true; pending.cancelWait(); }
      else {
        pending.terminalSeen = true;
        pending.rejectTerminal(new Error('当前连接已关闭，任务可能仍在运行，请查看原生会话，不要重复发送。'));
      }
      pendingAgentPrompts.delete(key);
    }
    agentKeys.delete(key);
    lastEmittedUsage.delete(key);
    lastEmittedMode.delete(key);
    const id = scope.projectId;
    const remaining = [...agentKeys.values()].filter(row => row.projectId === id);
    if (!remaining.length) {
      activeConversationByProject.delete(id);
      traceByProject.delete(id);
      agentSources.get(id)?.close();
    } else if (activeConversationByProject.get(id) === scope.conversation) {
      activeConversationByProject.set(id, remaining.at(-1).conversation);
    }
    publishFacadeHealth();
  };
  const localAgents = {
    ...methods('localAgents', ['signIn', 'disconnect', 'probe', 'running', 'ack', 'steer', 'adopt', 'cancel', 'setOption', 'answerPermission', 'answerQuestion', 'close']),
    list: async () => [],
    ack: async () => ({ ok: true }),
    probe: async (_agent, model) => {
      // The model menu calls probe() and reads `info.configOptions`; returning a
      // bare {ok} crashed it with "cannot read properties of undefined".
      const info = { sessionId: 'probe', agentInfo: { name: 'DeepSeek Harness' }, authMethods: [], mcp: false, models: null, modes: null, configOptions: [] };
      const match = /^\/projects\/([A-Za-z0-9_-]{6,40})\/?$/.exec(globalThis.location?.pathname || '');
      if (match) {
        const conversation = activeConversationByProject.get(match[1]) || '';
        const modelArg = typeof model === 'string' && model ? { model } : {};
        // Never query session-scoped model/thinking catalogs before a valid conversation
        // identity is attached; otherwise Host rejects empty conversation with 503.
        if (conversation) {
          try {
            const option = await rpc('agent:models', { projectId: match[1], conversation, ...modelArg });
            if (option && option.id === 'model' && Array.isArray(option.options)) info.configOptions = [option];
          } catch { /* keep the empty list */ }
          // The thinking menu is a second select option; a model with no declared
          // efforts omits it rather than showing a dead control.
          try {
            const thinking = await rpc('agent:thinking', { projectId: match[1], conversation, ...modelArg });
            if (thinking && thinking.id === 'thinking' && Array.isArray(thinking.options) && thinking.options.length > 0) {
              info.configOptions = [...info.configOptions, thinking];
            }
          } catch { /* keep the model option alone */ }
        }
        // Permission lives in the same menu (the one patched row): choosing there
        // is choosing the preset the video tools run under.
        try {
          const permission = permissionOption(await rpc('agent:permission', { projectId: match[1], conversation }));
          if (permission) info.configOptions = [...info.configOptions, permission];
        } catch { /* the menu keeps its other rows */ }
      }
      return { ok: true, info };
    },
    // Turns this project still runs. The shell puts one back after a reload and
    // waits on the same key's terminal, so a running turn no longer looks like a
    // prompt that failed to send (and its retry is never answered with BUSY).
    running: async () => {
      const match = /^\/projects\/([A-Za-z0-9_-]{6,40})\/?$/.exec(globalThis.location?.pathname || '');
      if (!match) return [];
      let list;
      try { list = await rpc('agent:running', { projectId: match[1] }); } catch { return []; }
      if (!Array.isArray(list)) return [];
      return list
        .filter(entry => entry && typeof entry.key === 'string' && entry.meta && typeof entry.meta.turnId === 'string')
        .map(entry => ({
          key: entry.key,
          agent: typeof entry.agent === 'string' && entry.agent ? entry.agent : 'deepseek',
          cwd: typeof entry.cwd === 'string' ? entry.cwd : '',
          meta: entry.meta,
          done: entry.done ?? null,
          events: Array.isArray(entry.events) ? entry.events : [],
        }));
    },
    adopt: async () => ({ ok: true }),
    close: async key => { closeAgent(key); return { ok: true }; },
    onEvent: (listener) => {
      if (typeof listener !== 'function') return () => {};
      agentListeners.add(listener);
      return () => { agentListeners.delete(listener); };
    },
    start: async (agent, cwd, resume, meta) => {
      // The chat's bridge contract is a result object, not a throw: `{ok:false}`
      // is what turns into a readable error bubble.
      if (typeof agent !== 'string' || !agent) return { ok: false, error: 'No agent selected' };
      let id;
      try {
        id = (meta && typeof meta.projectId === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(meta.projectId)) ? meta.projectId : await projectId(cwd);
      } catch (error) {
        return { ok: false, error: `Cannot resolve project: ${String((error && error.message) || error)}` };
      }
      const conversationId = meta?.sessionId || resume;
      if (!conversationId || (resume && resume !== conversationId)) return { ok: false, error: '对话身份不匹配，请重新选择。' };
      const startKey = `${id}\0${conversationId}\0${agent}\0${cwd || ''}`;
      const existingStart = inflightStarts.get(startKey);
      if (existingStart) {
        facadeHealth.duplicateAttachBlocked += 1;
        publishFacadeHealth();
        return existingStart;
      }
      const runStart = (async () => {
      const key = 'dsh-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      agentKeys.set(key, { projectId: id, conversation: conversationId });
      activeConversationByProject.set(id, conversationId);
      publishFacadeHealth();
      // Open the EventSource before attach so a replayed usage_update has a live
      // SSE client; otherwise the ring stays at 0% until the first prompt.
      try { await ensureAgentSource(id); } catch { /* prompt will retry */ }
      // Bind the page key and push context usage before the menus are read.
      // Failures used to be swallowed — then usage stayed at 0% with no log line.
      let attachedUsage = null;
      let attachedWorkMode = null;
      let adoptedKey = null;
      let activeTurn = null;
      try {
        const attachResult = await rpc('agent:attach', { projectId: id, conversation: conversationId, key });
        // A turn that is still running keeps the key its events carry. Adopting that
        // key is what lets a reloaded page put the turn back instead of leaving it
        // looking interrupted (and answering its retry with OFFICIAL_AGENT_BUSY).
        if (typeof attachResult?.key === 'string' && attachResult.key && attachResult.key !== key) {
          adoptedKey = attachResult.key;
          agentKeys.set(adoptedKey, { projectId: id, conversation: conversationId });
          agentKeys.delete(key);
        }
        const effectiveKey = adoptedKey ?? key;
        if (attachResult?.activeTurn && typeof attachResult.activeTurn === 'object') {
          activeTurn = attachResult.activeTurn;
        }
        if (attachResult?.usage && typeof attachResult.usage.used === 'number' && typeof attachResult.usage.size === 'number' && attachResult.usage.size >= 0) {
          attachedUsage = { used: attachResult.usage.used, size: attachResult.usage.size };
          const prevUsage = lastEmittedUsage.get(effectiveKey);
          if (!prevUsage || prevUsage.used !== attachedUsage.used || prevUsage.size !== attachedUsage.size) {
            lastEmittedUsage.set(effectiveKey, attachedUsage);
            emitAgent({ key: effectiveKey, kind: 'update', update: { sessionUpdate: 'usage_update', used: attachedUsage.used, size: attachedUsage.size } });
          }
        }
        if (attachResult?.workMode && typeof attachResult.workMode === 'object') {
          attachedWorkMode = attachResult.workMode;
          const modeSig = `${attachedWorkMode.mode}:${attachedWorkMode.effective}:${attachedWorkMode.autoExport}:${attachedWorkMode.revision || ''}`;
          if (lastEmittedMode.get(effectiveKey) !== modeSig) {
            lastEmittedMode.set(effectiveKey, modeSig);
            emitAgent({ key: effectiveKey, kind: 'update', update: { sessionUpdate: 'mode_update', ...attachedWorkMode } });
          }
        }
      } catch (error) {
        closeAgent(adoptedKey ?? key);
        return { ok: false, error: String(error.message || error) };
      }
      // The composer's model menu reads ACP config options, so publish the Host
      // catalog here; a missing catalog leaves the menu empty instead of broken.
      // Thinking intensity rides along: without it the menu shows its built-in
      // "default" row until the model probe answers, which reads as "no choice".
      let configOptions = [];
      try {
        const option = await rpc('agent:models', { projectId: id, conversation: conversationId });
        if (option && option.id === 'model' && Array.isArray(option.options)) configOptions = [option];
      } catch { configOptions = []; }
      try {
        const thinking = await rpc('agent:thinking', { projectId: id, conversation: conversationId });
        if (thinking && thinking.id === 'thinking' && Array.isArray(thinking.options) && thinking.options.length > 0) configOptions = [...configOptions, thinking];
      } catch { /* the model row alone still works */ }
      try {
        const permission = permissionOption(await rpc('agent:permission', { projectId: id, conversation: conversationId }));
        if (permission) configOptions = [...configOptions, permission];
      } catch { /* the menu keeps its other rows */ }
      // The Host knows whether the stored ACP Session was reopened; only then may
      // the shell skip its "could not open the previous session" hand-over.
      const resumed = !conversationId.startsWith('draft-');
      let appliedModel = null;
      let modelFallback = null;
      try {
        const state = await rpc('agent:session', { projectId: id, conversation: conversationId });
        if (typeof state?.model === 'string' && state.model) appliedModel = state.model.slice(0, 80);
        if (state?.modelFallback && typeof state.modelFallback === 'object') modelFallback = state.modelFallback;
      } catch { /* an older Host: leave it unknown rather than claiming a resume */ }
      return {
        ok: true,
        key: adoptedKey ?? key,
        info: {
          sessionId: conversationId,
          resumed,
          ...(activeTurn ? { activeTurn } : {}),
          ...(attachedUsage ? { usage: attachedUsage } : {}),
          ...(attachedWorkMode ? { workMode: attachedWorkMode } : {}),
          ...(appliedModel ? { appliedModel } : {}),
          ...(modelFallback ? { modelFallback } : {}),
          agentInfo: { name: 'DeepSeek Harness' },
          authMethods: [],
          mcp: false,
          models: null,
          modes: null,
          configOptions,
        },
      };
      })().finally(() => {
        if (inflightStarts.get(startKey) === runStart) inflightStarts.delete(startKey);
        publishFacadeHealth();
      });
      inflightStarts.set(startKey, runStart);
      publishFacadeHealth();
      return runStart;
    },
    cancel: async (key, turnId) => {
      const scope = scopeOf(key);
      if (!scope) throw unavailable('localAgents.cancel');
      const pending = pendingAgentPrompts.get(key);
      if (pending && !pending.dispatched) {
        pending.cancelled = true;
        pending.cancelWait();
        return { ok: true };
      }
      if (!pending || pending.turnId !== turnId) throw unavailable('agent:cancel');
      return await rpc('agent:cancel', { projectId: scope.projectId, conversation: scope.conversation, turnId });
    },
    setOption: async (key, optionId, value) => {
      const scope = scopeOf(key);
      if (!scope) throw unavailable('localAgents.setOption');
      if (typeof value !== 'string') throw unavailable('localAgents.setOption');
      const refreshMenu = async () => {
        const configOptions = [];
        try {
          const option = await rpc('agent:models', { projectId: scope.projectId, conversation: scope.conversation });
          if (option && option.id === 'model' && Array.isArray(option.options)) configOptions.push(option);
        } catch { /* keep whatever we have */ }
        try {
          const thinking = await rpc('agent:thinking', { projectId: scope.projectId, conversation: scope.conversation });
          if (thinking && thinking.id === 'thinking' && Array.isArray(thinking.options) && thinking.options.length > 0) {
            configOptions.push(thinking);
          }
        } catch { /* model row alone still works */ }
        try {
          const permission = permissionOption(await rpc('agent:permission', { projectId: scope.projectId, conversation: scope.conversation }));
          if (permission) configOptions.push(permission);
        } catch { /* keep other rows */ }
        return configOptions;
      };
      if (optionId === 'model') {
        await rpc('agent:select-model', { projectId: scope.projectId, conversation: scope.conversation, value });
        // Shell replaces configOptions from result when present — required so the
        // thought_level row switches to the new model's real effort list.
        return { ok: true, result: { configOptions: await refreshMenu() } };
      }
      // Thinking intensity travels as its own option: the Host applies it through
      // the model selection, so the two can never disagree.
      if (optionId === 'thinking') {
        await rpc('agent:select-thinking', { projectId: scope.projectId, conversation: scope.conversation, value });
        return { ok: true, result: { configOptions: await refreshMenu() } };
      }
      // The permission row in the same menu sets the preset the tools run under:
      // it replaces the floating chip that used to cover the timeline.
      if (optionId === 'permission') {
        const result = await rpc('agent:permission-set', { projectId: scope.projectId, conversation: scope.conversation, preset: value });
        if (!result || result.ok !== true) throw new Error('Could not apply — retry, or change the permission in DSH');
        return { ok: true, result: { configOptions: await refreshMenu() } };
      }
      if (optionId === 'work_mode') {
        const raw = value && typeof value === 'object' ? value : { choice: value };
        const choice = typeof raw.choice === 'string' ? raw.choice : (typeof raw.mode === 'string' ? raw.mode : undefined);
        const payload = {
          projectId: scope.projectId,
          conversation: scope.conversation,
          ...(choice !== undefined ? { choice } : {}),
          ...(typeof raw.autoExport === 'boolean' ? { autoExport: raw.autoExport } : {}),
          ...(typeof raw.expectedRevision === 'string' ? { expectedRevision: raw.expectedRevision } : {}),
          ...(typeof raw.operationId === 'string' ? { operationId: raw.operationId } : {}),
        };
        const workMode = await rpc('agent:mode-set', payload);
        if (!workMode || typeof workMode !== 'object') return { ok: false, error: 'FILM_MODE_UNAVAILABLE' };
        emitAgent({ key, kind: 'update', update: { sessionUpdate: 'mode_update', ...workMode } });
        return { ok: true, result: { workMode } };
      }
      throw unavailable('localAgents.setOption');
    },
    // Approvals are answered from either window: DSH's own panel still owns them
    // through its answerers, and this forwards the view's answer for the same
    // one-shot decision. The Host picks the winner and resolves the owning agent
    // from its own record, so the page never names a session.
    answerPermission: async (key, requestId, optionId) => {
      const match = /^\/projects\/([A-Za-z0-9_-]{6,40})\/?$/.exec(globalThis.location?.pathname || '');
      if (!match || typeof requestId !== 'string' || typeof key !== 'string' || !key ||
          (optionId !== 'allow-once' && optionId !== 'reject-once')) {
        return { ok: false, error: '这个确认无法在这里回答（缺少项目或会话信息）' };
      }
      try {
        const result = await rpc('agent:answer-permission', { projectId: match[1], key, requestId, optionId });
        return result && result.ok === true ? { ok: true } : { ok: false, error: '这个确认已经失效（可能已在别处回答或超时）' };
      } catch (error) {
        return { ok: false, error: String((error && error.message) || error).slice(0, 200) };
      }
    },
    answerQuestion: async () => ({ ok: false, error: '当前会话没有待回答的问题' }),
    prompt: async (key, text, meta, images) => {
      const scope = scopeOf(key);
      if (!scope) throw unavailable('localAgents.prompt');
      const id = scope.projectId;
      if (typeof text !== 'string' || text.length > 200000) throw unavailable('localAgents.prompt');
      // The official composer hands over reference pictures as ACP image parts;
      // forward only well-formed inline images and let the Host re-validate.
      const stills = Array.isArray(images) ? images.filter(image => image && typeof image === 'object' &&
        typeof image.data === 'string' && typeof image.mediaType === 'string' && image.mediaType.startsWith('image/')).slice(0, 4)
        .map(image => ({ mediaType: image.mediaType, data: image.data, ...(typeof image.name === 'string' ? { name: image.name.slice(0, 120) } : {}) })) : [];
      const skillIds = Array.isArray(meta?.filmSkillIds) ? meta.filmSkillIds : undefined;
      if (!text.trim() && stills.length === 0 && !skillIds?.length) throw unavailable('localAgents.prompt');
      const turnId = typeof meta?.turnId === 'string' ? meta.turnId : '';
      if (pendingAgentPrompts.has(key)) throw unavailable('localAgents.prompt.busy');
      let cancelWait;
      const cancelled = new Promise(resolve => { cancelWait = resolve; });
      let resolveTerminal, rejectTerminal;
      const terminal = new Promise((resolve, reject) => { resolveTerminal = resolve; rejectTerminal = reject; });
      terminal.catch(() => {});
      const pending = { dispatched: false, cancelled: false, cancelWait, turnId, resolveTerminal, rejectTerminal, terminalSeen: false };
      pendingAgentPrompts.set(key, pending);
      try {
        const sourceEntry = await Promise.race([ensureAgentSource(id), cancelled]);
        // A cancelled pre-admission prompt must never be sent after ready arrives.
        if (pending.cancelled) return { ok: true, stopReason: 'cancelled' };
        if (agentSources.get(id) !== sourceEntry) throw unavailable('agent.events');
        if (sourceEntry.deadline) throw unavailable('实时连接正在恢复，本条消息尚未发送。');
        if (sourceEntry.source?.readyState !== 1) {
          sourceEntry.close();
          throw unavailable('agent.events');
        }
        pending.source = sourceEntry;
        pending.dispatched = true;
        sourceEntry.watchTurn();
        // RPC completion is not an ordering barrier for SSE. Only the matching
        // terminal on this exact stream can finish the visible turn.
        const request = rpc('agent:prompt', {
          projectId: id,
          conversation: scope.conversation,
          key,
          turnId,
          text: text.trim() ? text : (skillIds?.length ? '请应用我选中的技能。' : '（参考图）'),
          ...(stills.length ? { images: stills } : {}),
          ...(skillIds?.length ? { skillIds } : {}),
          meta: {
            turnId,
            projectId: id,
            projectTitle: typeof meta?.projectTitle === 'string' ? meta.projectTitle.slice(0, 200) : '',
            sessionId: scope.conversation,
            agent: 'deepseek',
            prompt: typeof text === 'string' ? text.slice(0, 8000) : '',
            turnNo: Number.isSafeInteger(meta?.turnNo) ? meta.turnNo : 0,
            startedAt: Number.isFinite(meta?.startedAt) ? meta.startedAt : Date.now(),
            ...(meta?.turn && typeof meta.turn === 'object' ? { turn: meta.turn } : {}),
          },
        });
        void request.catch(error => {
          if (/fetch|network|timeout|aborted/i.test(error.message)) return;
          pending.rejectTerminal(error);
        });
        return await terminal;
      } finally {
        // Report what this window received for this turn. Fire-and-forget: a
        // trace that fails must never change the turn's outcome.
        if (pending.dispatched && agentKeys.has(key)) {
          const counts = traceFor(id);
          try {
            void rpc('agent:trace', { projectId: id, seen: counts.seen, kinds: { ...counts.kinds } }).catch(() => {});
          } catch { /* unavailable channel */ }
        }
        if (pendingAgentPrompts.get(key) === pending) pendingAgentPrompts.delete(key);
        pending.source?.releaseIdle();
      }
    },
  };
  // Sidebar reads only navigation metadata for verified projects. Opening a
  // conversation first verifies its exact project and id, then selects it.
  const currentProjectId = () => /^\/projects\/([A-Za-z0-9_-]{6,40})\/?$/.exec(globalThis.location?.pathname || '')?.[1] || null;
  // Keep cached chat keys, not idle sockets for every previously opened project.
  // Dispatched tasks retain their subscription until a terminal or the deadline.
  globalThis.addEventListener?.('popstate', () => {
    const visible = currentProjectId();
    for (const [id, entry] of agentSources) {
      if (id !== visible) entry.releaseIdle();
    }
  });
  const conversationId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
  const selectListeners = new Set();
  const editListeners = new Set();
  const changeListeners = new Set();
  const subscribe = listeners => listener => {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const sidebarProjectId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(value);
  const readNavigation = async id => {
    if (!sidebarProjectId(id)) throw unavailable('conversations.project');
    const result = await rpc('chat:navigation', { projectId: id });
    if (!result || !Array.isArray(result.sessions)) throw unavailable('conversations.project');
    if (result.archived === true) return { archived: true, list: { current: null, sessions: [] } };
    const sessions = result.sessions.filter(row => row && conversationId(row.id) && typeof row.title === 'string').map(row => ({
      id: row.id, title: row.title.slice(0, 200),
      ...(row.pinned === true ? { pinned: true } : {}),
      ...(row.archived === true ? { archived: true } : {}),
      ...(row.unread === true ? { unread: true } : {}),
      ...(typeof row.updatedAt === 'string' && row.updatedAt.length <= 40 ? { updatedAt: row.updatedAt } : {}),
    }));
    return { archived: false, list: { current: sessions.some(row => row.id === result.last) ? result.last : null, sessions } };
  };
  let sidebarNavigation = 0;
  const conversations = {
    list: async id => (await readNavigation(id)).list,
    listMany: async ids => {
      if (!Array.isArray(ids) || ids.length > 100 || ids.some(id => !sidebarProjectId(id))) throw unavailable('conversations.project');
      const out = Object.create(null);
      const distinct = [...new Set(ids)];
      for (let index = 0; index < distinct.length; index += 4) {
        await Promise.allSettled(distinct.slice(index, index + 4).map(async id => { out[id] = (await readNavigation(id)).list; }));
      }
      return out;
    },
    open: async (id, sessionId, message) => {
      if (!sidebarProjectId(id) || (sessionId !== null && !conversationId(sessionId)) || message !== undefined || !selectListeners.size) return false;
      const request = ++sidebarNavigation;
      const from = currentProjectId();
      const loaded = await readNavigation(id);
      if (request !== sidebarNavigation || from !== currentProjectId() || loaded.archived || !selectListeners.size || (sessionId !== null && !loaded.list.sessions.some(row => row.id === sessionId && !row.archived))) return false;
      if (id !== from) {
        const path = '/projects/' + id;
        const key = new URLSearchParams(location.search).get('key');
        history.pushState(null, '', key ? path + '?' + new URLSearchParams({ key }) : path);
        globalThis.dispatchEvent(new PopStateEvent('popstate'));
      }
      for (const listener of [...selectListeners]) listener({ projectId: id, sessionId });
      return true;
    },
    // Other tabs/windows are not present in this embedded surface. The active
    // shell handles its own in-page edits; never claim a remote edit succeeded.
    edit: async () => false,
    onSelect: subscribe(selectListeners),
    onEdit: subscribe(editListeners),
    onChanged: subscribe(changeListeners),
    publish: (id, list) => {
      if (id !== currentProjectId()) return;
      if (list !== null && (!list || typeof list !== 'object' || !Array.isArray(list.sessions))) return;
      for (const listener of [...changeListeners]) listener({ projectId: id });
    },
  };
  const chat = {
    ...methods('chat', ['reveal', 'saveRefImage', 'unsaved', 'snapshot', 'changes', 'undo']),
    // Read-only check: the Host resolves the Session; the UI owns the draft.
    authorizeCoverDraft: async (project, conversation, requestId) => {
      if (!conversationId(conversation) || typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) throw unavailable('cover.draft');
      const id = await projectId(project);
      if (id !== currentProjectId()) throw unavailable('cover.draft');
      const result = await rpc('cover:authorize-draft', { projectId: id, conversation, requestId });
      if (id !== currentProjectId() || result?.ok !== true || result.requestId !== requestId) throw unavailable('cover.draft');
      return { ok: true, requestId };
    },
    // A dropped file already named by the host (Electron webUtils / __no996HostPath)
    // must not round-trip through a Host fs probe: that capability was never wired,
    // and denying it left every path-referenced pill in `failed` so the composer
    // refused to send ("移除后再发送"). Size comes from the File record
    // (`one.size ?? item.size`); folders are rare for media drops.
    describePaths: async (paths) => {
      if (!Array.isArray(paths)) return [];
      return paths.map((path) => {
        if (typeof path !== 'string' || !path.trim()) return { error: 'That is not a file.' };
        return { path };
      });
    },
    // The trace tab: what this turn called and what came back, one event a line.
    // A turn the Host never watched has no log, which the tab draws as "nothing".
    log: async (project, turnId) => {
      const id = await projectId(project);
      if (typeof turnId !== 'string' || !turnId) return null;
      const result = await rpc('chat:log', { projectId: id, turnId });
      return result && typeof result === 'object' && Array.isArray(result.events) ? result : null;
    },
    load: async (project) => {
      const id = await projectId(project);
      const result = await rpc('chat:load', { projectId: id });
      if (!Array.isArray(result?.sessions)) throw unavailable('chat:load');
      void ensureAgentSource(id).catch(() => {});
      return result;
    },
    saveAttachment: async (project, name, bytes) => {
      if (!(bytes instanceof ArrayBuffer)) throw new Error('无法读取附件，请重新选择文件。');
      // Path-referenced drops never reach here (describePaths). This gate only
      // covers the copy-into-project fallback; large video belongs on disk.
      if (bytes.byteLength > 256 * 1024 * 1024) throw new Error('大视频请用本机路径引用（不上传会话），或从素材库导入；会话附件上限 256 MiB。');
      if (bytes.byteLength < 1) throw new Error('附件为空，请选择非空文件。');
      if (typeof name !== 'string' || !name) throw new Error('附件文件名无效，请重命名后重试。');
      if (typeof bridge.upload !== 'function') throw new Error('附件上传暂不可用，请稍后重试。');
      let id;
      try { id = await projectId(project); }
      catch { throw new Error('无法确认当前项目，附件未上传；请刷新后重试。'); }
      const result = await bridge.upload(id, name, bytes);
      let current;
      try { current = await projectId(project); } catch { /* project changed or is unavailable */ }
      if (current !== id || !result || typeof result.path !== 'string' || !result.path.startsWith('assets/upload/')) throw new Error('附件上传结果无法确认，文件可能已导入，请先检查项目素材。');
      return { path: result.path };
    },
    create: async (project, draft) => rpc('chat:create', { projectId: await projectId(project), draft }),
    history: async (project, conversation, beforeSeq) => rpc('chat:history', { projectId: await projectId(project), conversation, beforeSeq }),
    mutate: async (project, conversation, action, value) => rpc('chat:mutate', { projectId: await projectId(project), conversation, action, value }),
    workTree: async (project, opts) => rpc('chat:work-tree', { projectId: await projectId(project), ...(opts && typeof opts === 'object' ? opts : {}) }),
    setDirector: async (project, sessionId) => rpc('chat:director-set', { projectId: await projectId(project), sessionId }),
    previewWork: async (project, batchId, workId, expectedRevision) => rpc('work:preview', { projectId: await projectId(project), batchId, workId, ...(expectedRevision !== undefined ? { expectedRevision } : {}) }),
    enterWork: async (project, batchId, workId, navigationEpoch, conversation) => rpc('work:enter', { projectId: await projectId(project), batchId, workId, ...(navigationEpoch !== undefined ? { navigationEpoch } : {}), ...(conversation !== undefined ? { conversation } : {}) }),
    collaboration: async (project, conversation) => rpc('agent:collaboration', { projectId: await projectId(project), ...(conversation ? { conversation } : {}) }),
    setTeamEnabled: async (project, conversation, enabled, operationId) => rpc('agent:team-set', { projectId: await projectId(project), enabled: Boolean(enabled), ...(conversation ? { conversation } : {}), ...(operationId ? { operationId } : {}) }),
    teamBoard: async (project, conversation) => rpc('team:board', { projectId: await projectId(project), ...(conversation ? { conversation } : {}) }),
    teamTaskUpdate: async (project, conversation, request) => rpc('team:task-update', { projectId: await projectId(project), ...(conversation ? { conversation } : {}), ...(request && typeof request === 'object' ? request : {}) }),
    stopBatchWork: async (project, batchId, workId, conversation) => rpc('batch:stop-work', { projectId: await projectId(project), batchId, workId, ...(conversation ? { conversation } : {}) }),
    stopBatch: async (project, batchId, conversation) => rpc('batch:stop-batch', { projectId: await projectId(project), batchId, ...(conversation ? { conversation } : {}) }),
    retryBatchWork: async (project, batchId, workId, conversation) => rpc('batch:retry-work', { projectId: await projectId(project), batchId, workId, ...(conversation ? { conversation } : {}) }),
    reconcileBatch: async (project, batchId, conversation) => rpc('batch:reconcile', { projectId: await projectId(project), batchId, ...(conversation ? { conversation } : {}) }),
  };
  const skills = {
    ...methods('skills', ['allow', 'preview', 'previewFolder', 'commit', 'discard', 'reveal']),
    listFilm: async (path) => rpc('skills:list', { projectId: await projectId(path) }),
    list: async (path) => rpc('skills:list', { projectId: await projectId(path) }),
    changed: async () => ({ ok: true }),
  };
  return {
    platform: ['darwin', 'win32', 'linux'].includes(bridge.platform) ? bridge.platform : 'unknown',
    // 0.5 桌面壳在模块初始化时就调用 zoomFactor()/zoomed()：缺了会让 #root 永远空着
    // （表现为 BOOT_RENDER_TIMEOUT → IFRAME_SILENT_TIMEOUT）。嵌入态按页面自身 DPR 作答。
    zoomFactor: () => (Number.isFinite(globalThis.devicePixelRatio) && globalThis.devicePixelRatio > 0 ? globalThis.devicePixelRatio : 1),
    zoomed: () => {},
    hello: async () => ({ flavor: 'dsh', version: '0.3.1', ffmpeg: null, update: null, ...layout, chatMin: 340, studioMin: 640, fullScreen: false }),
    // Browsers cannot reveal an OS path for a File. The official composer will
    // use its upload path and report an explicit error until that is connected.
    pathForFile: () => '',
    revealPath: denied('revealPath'), pickFolder: denied('pickFolder'), capture: denied('capture'),
    tabs, agents, localAgents, chat, skills, conversations,
    prefs: {
      get: async () => prefView(),
      set: async (next) => {
        if (!next || typeof next !== 'object' || Array.isArray(next)) throw new TypeError('Invalid preferences');
        for (const key of ['developer', 'changes', 'notify']) if (typeof next[key] === 'boolean') prefs[key] = next[key];
        emit('prefs', prefView());
        return prefView();
      },
      onChange: listenLocal('prefs'),
    },
    saveLayout: (next) => {
      if (!next || typeof next !== 'object' || Array.isArray(next)) return;
      layout = { ...layout, ...next };
      try { localStorage.setItem('no996.openfilm.layout', JSON.stringify(layout)); } catch { /* private mode */ }
    },
    setTheme: (next) => { theme = next === 'dark' ? 'dark' : 'light'; },
    setLanguage: (next) => { if (typeof next === 'string' && /^[a-zA-Z0-9-]{1,35}$/.test(next)) language = next; },
    onFullScreen: remoteEvent('desktop:full-screen', (value) => value === true),
    onToggleChat: remoteEvent('desktop:toggle-chat', () => undefined),
    onOpenSettings: remoteEvent('desktop:open-settings', () => undefined),
    // The 0.4 desktop shell calls these even without a pending link. The embedded
    // workbench is not registered as an openfilm:// protocol handler.
    takeLink: async () => null,
    onOpenLink: silentEvent,
    onStudioBrowser: silentEvent, onFfmpeg: silentEvent, onUpdate: silentEvent,
    restartToUpdate: denied('restartToUpdate'),
    updateState: async () => ({ status: 'disabled', availableVersion: null, error: null }),
    checkForUpdate: denied('checkForUpdate'),
    hostPrefs: {
      get: () => rpc('prefs:get', {}),
      set: (patch) => rpc('prefs:set', patch && typeof patch === 'object' ? patch : {}),
    },
    models: {
      list: () => rpc('models:list', {}),
      preview: (id) => rpc('models:preview', { id }),
      install: (id, opts) => rpc('models:install', { id, ...(opts && typeof opts === 'object' ? opts : {}) }),
      cancel: (id) => rpc('models:cancel', { id }),
      remove: (id, opts) => rpc('models:remove', { id, ...(opts && typeof opts === 'object' ? opts : {}) }),
      importLocal: (path) => rpc('models:import-local', { path }),
      preMigrate: () => rpc('models:pre-migrate', {}),
    },
    asr: {
      status: () => rpc('asr:status', {}),
      install: () => rpc('asr:install', {}),
      cancel: () => rpc('asr:cancel', {}),
      choiceGet: (purpose = 'media') => rpc('asr:choice-get', { purpose }),
      choiceSet: (choice) => rpc('asr:choice-set', { choice }),
      transcribeDictation: (payload) => rpc('dictation:transcribe', payload),
      reportMicFailure: (reason) => rpc('client:log', { event: 'dictation-mic-failed', detail: reason }).catch(() => {}),
    },
    search: {
      status: () => rpc('search:status', {}),
      choiceSet: (source) => rpc('search:choice-set', { source }),
    },
    visionAuth: {
      authorize: (payload) => rpc('vision:authorize', payload),
    },
    deliverable: {
      check: (payload) => rpc('stage:deliverable-check', payload),
    },
  };
}

/** JavaScript expression yielding the factory; it does not install itself. */
export const officialFacadeSource = `(${officialFacadeFactory.toString()})`;
export default officialFacadeSource;
