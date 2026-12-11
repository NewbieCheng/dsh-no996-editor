// In-process native DSH SessionController driver for the OpenFilm panel.
//
// Replaces the `dsh --profile acp` child process, `acp-stream-tap` TCP socket,
// and MCP loopback server with direct calls to `ctx.sessionController` inside
// the Host process. Each conversation opens a real DSH Session bound to the
// `openfilm-video-editing` preset (`cwd = project.path`).
import { selectedSkillContext } from './film-skill-selection.mjs';
import { randomUUID } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { parseToolArgs, mapToolCallForUi, planEntriesFromTool, convertToolContent } from './dsh-event-map.mjs';
import { WORK_MODES, WORK_MODE_META, normalizeWorkModeState, promptPrefixForWorkMode } from './work-mode.mjs';
import { presetOfAgent } from './film-mode.mjs';
import { inferAutoFilmPhase } from './film-intent.mjs';
import { setSimpleQuestionHint } from './film-prompt-context.mjs';

const PROJECT_ID = /^[A-Za-z0-9_-]{6,40}$/;
const CONVERSATION = /^[A-Za-z0-9_-]{1,64}$/;
const DEFAULT_PRESET = 'openfilm-video-editing';
// Video creation prefers the deepest tier the target model actually advertises.
// Never fabricated: a model without it (or Auto without a fixed list) runs on
// the service's own choice, exactly as before.
const PREFERRED_EFFORT = 'high';
const preferredEffort = allowed => (Array.isArray(allowed) && allowed.includes(PREFERRED_EFFORT) ? PREFERRED_EFFORT : undefined);

/**
 * Transport labels for DSH effort ids (English). The chat shell translates known
 * ids via composer.effortLevels.*; unknown ids stay as-is — never invent tiers.
 */
const EFFORT_LABEL = Object.freeze({
  off: 'Off', none: 'Off', disabled: 'Off', '关闭': 'Off',
  low: 'Low', '低': 'Low',
  medium: 'Medium', mid: 'Medium', '中': 'Medium',
  high: 'High', '高': 'High',
  max: 'Max', maximum: 'Max', '最高': 'Max',
  auto: 'Auto', '自动': 'Auto',
  default: 'Default', '默认': 'Default',
});

const failure = (code, detail, diag) => Object.assign(
  new Error(detail ? `${code}: ${detail}` : code),
  { code, ...(diag && typeof diag === 'object' ? { diag } : {}) },
);
const text = value => typeof value === 'string' && value.length > 0;
const effortId = value => {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') return value.id ?? value.value ?? '';
  return '';
};
const effortLabel = (value, providedName) => {
  const id = effortId(value);
  if (!id) return typeof providedName === 'string' && providedName ? providedName : '';
  if (EFFORT_LABEL[id]) return EFFORT_LABEL[id];
  const lower = id.toLowerCase();
  if (EFFORT_LABEL[lower]) return EFFORT_LABEL[lower];
  if (typeof providedName === 'string' && providedName) {
    if (EFFORT_LABEL[providedName] || EFFORT_LABEL[providedName.toLowerCase()]) {
      return EFFORT_LABEL[providedName] || EFFORT_LABEL[providedName.toLowerCase()];
    }
  }
  return providedName || id;
};
const effortIdsOf = model => {
  const efforts = model?.reasoning?.efforts;
  if (!Array.isArray(efforts)) return [];
  return efforts.map(effortId).filter(Boolean);
};

/**
 * Create an in-process native DSH conversation service matching the outward
 * contract expected by `official-chat-rpc` and `studio-controller`.
 *
 * @param {object} deps
 * @param {object} deps.ctx - DSH Cordis context (`sessionController`, `sessions`, `on`, `get`)
 * @param {(projectId: string) => Promise<{projectId: string, path: string}>} deps.verifier
 * @param {object} deps.store - `createDshSessionStore()` instance
 * @param {(projectId: string, event: object) => Promise<boolean>|boolean} deps.emit
 * @param {(projectId: string, projectPath: string) => Promise<void>} [deps.prepareProject]
 * @param {() => {provider?: string, model?: string, reasoningEffort?: string}|undefined} [deps.defaultSelection]
 * @param {string} [deps.agentPreset]
 * @param {(event: string, fields?: object) => void} [deps.log]
 */
export function createDshNativeAgentService({
  ctx,
  verifier,
  restoreVerifier = verifier,
  store,
  emit,
  prepareProject,
  approvals,
  creationReferences,
  templateReference,
  beforeSend,
  defaultSelection = () => undefined,
  agentPreset = DEFAULT_PRESET,
  filmModeOf,
  setFilmMode,
  canRestoreAgent = () => false,
  log,
  diag,
}) {
  if (!ctx?.sessionController || typeof verifier !== 'function' || typeof emit !== 'function' ||
      !store || typeof store.get !== 'function' || typeof store.set !== 'function') {
    throw new TypeError('ctx.sessionController, verifier, store and emit are required');
  }

  const projects = new Map();
  const sessionProjects = new Map();
  const pendingAutoIntents = new WeakMap();
  const questionHints = new Map();
  const clearQuestionHint = agent => { questionHints.get(agent)?.(); questionHints.delete(agent); };
  let closed = false;
  function currentPreset(agent) {
    try { return presetOfAgent(agent, ctx.get?.('agentPresets') ?? ctx.agentPresets); }
    catch { return undefined; }
  }
  function isBoundProjectAgent(agent) {
    const id = agent?.session?.id;
    if (closed || !text(id) || agent?.id !== id || !sessionProjects.has(id) || currentPreset(agent) !== agentPreset) return false;
    try { return typeof ctx.agents?.get !== 'function' || ctx.agents.get(id) === agent; } catch { return false; }
  }

  const projectStateOf = projectId => {
    if (!PROJECT_ID.test(projectId)) {
      throw failure('OFFICIAL_AGENT_INPUT', 'invalid project', {
        location: 'src/native/dsh-native-agent-service.mjs:projectStateOf',
        reason: 'invalid projectId format',
      });
    }
    let state = projects.get(projectId);
    if (state) return state;
    state = { projectId, projectPath: '', sessions: new Map() };
    projects.set(projectId, state);
    return state;
  };

  const sessionStateOf = (projectState, conversation) => {
    const id = typeof conversation === 'string' && CONVERSATION.test(conversation) ? conversation : '';
    let session = projectState.sessions.get(id);
    if (session) return session;
    session = {
      conversation: id,
      sessionId: undefined,
      reopened: false,
      key: undefined,
      ready: undefined,
      followAbort: undefined,
      followPromise: undefined,
      inflight: undefined,
      model: undefined,
      reasoningEffort: undefined,
      modelSource: undefined,
      lastUsage: undefined,
      lastUsed: Date.now(),
      turnStats: { deltas: 0, seals: 0, syncs: 0, textCommits: 0 },
    };
    projectState.sessions.set(id, session);
    return session;
  };

  const sessionById = sessionId => {
    for (const projectState of projects.values()) {
      for (const session of projectState.sessions.values()) {
        if (session.sessionId === sessionId) return { projectState, session };
      }
    }
    return undefined;
  };

  // A native DSH entry may resume a saved film session before the panel opens it.
  // Restore only a unique, still-live, verified binding; never trust cwd alone.
  async function restoreAgentBinding(agent) {
    const id = agent?.id;
    if (closed || !text(id) || agent?.session?.id !== id || sessionProjects.has(id) ||
        currentPreset(agent) !== agentPreset || typeof store.all !== 'function' ||
        ctx.agents?.get?.(id) !== agent || !text(agent.session?.header?.cwd)) return;
    try {
      const candidates = store.all().filter(row => row?.sessionId === id && typeof row.projectId === 'string' && PROJECT_ID.test(row.projectId) &&
        typeof row.conversation === 'string' && (row.conversation === '' || CONVERSATION.test(row.conversation)));
      if (candidates.length !== 1 || !await canRestoreAgent(agent)) return;
      const { projectId, conversation } = candidates[0];
      const known = store.getSession?.(projectId, conversation);
      if (!known || known.sessionId !== id || known.child || !text(known.cwd)) return;
      const project = await restoreVerifier(projectId);
      if (!text(project?.path)) return;
      const [projectPath, sessionPath, storedPath] = await Promise.all([
        realpath(project.path), realpath(agent.session.header.cwd), realpath(known.cwd),
      ]);
      if (projectPath !== sessionPath || projectPath !== storedPath || closed ||
          ctx.agents?.get?.(id) !== agent || currentPreset(agent) !== agentPreset ||
          !await canRestoreAgent(agent) || sessionProjects.has(id)) return;
      const still = store.all().filter(row => row?.sessionId === id);
      const current = store.getSession?.(projectId, conversation);
      if (still.length !== 1 || still[0].projectId !== projectId || still[0].conversation !== conversation ||
          current?.sessionId !== id || current.child || current.cwd !== known.cwd || closed ||
          ctx.agents?.get?.(id) !== agent || currentPreset(agent) !== agentPreset) return;
      const projectState = projectStateOf(projectId);
      const session = sessionStateOf(projectState, conversation);
      if (session.sessionId && session.sessionId !== id) return;
      projectState.projectPath = projectPath;
      session.sessionId = id;
      session.reopened = true;
      sessionProjects.set(id, { projectId, path: projectPath, conversation });
      void log?.('native-binding-restored', { restored: true });
    } catch {
      // Unknown, inaccessible or changed bindings never acquire project tools.
    }
  }

  // Register on the Agent context itself, not on an assumed assembly scope key.
  // Keep the provider live so changing phase between steps needs no new message.
  const workModeContexts = new Map();
  function registerWorkModeContext(agent) {
    const id = agent?.id;
    if (closed || !text(id) || workModeContexts.has(agent) || currentPreset(agent) !== agentPreset) return;
    const prompts = agent.ctx?.get?.('systemPrompt');
    if (typeof prompts?.context !== 'function') return;
    const dispose = prompts.context({
      name: 'no996-work-mode', order: 130, interpolate: false, required: true,
      text: () => {
        if (closed) return '';
        if (!sessionProjects.has(id)) {
          // A film-preset conversation started from DSH's own composer has no
          // project binding: its mode lives per session, and is the only context
          // the persona needs to follow the same workflow rules.
          const film = typeof filmModeOf === 'function' ? filmModeOf(agent) : undefined;
          return film ? promptPrefixForWorkMode(film) : '';
        }
        const current = ctx.agents?.get?.(id);
        if (current && current !== agent) return '';
        const bound = sessionById(id);
        if (!bound) return '';
        const mode = promptPrefixForWorkMode(readWorkMode(bound.projectState.projectId, bound.session));
        return [mode, bound.session.inflight?.templateContext, bound.session.inflight?.skillContext].filter(Boolean).join('\n\n');
      },
    });
    workModeContexts.set(agent, dispose);
    // `/film-mode` is registered on this agent's own context, so the slash menu
    // only offers it in conversations that actually run the film preset — and it
    // writes the same state the composer button and `no996_mode` read.
    const commands = agent.ctx?.get?.('commands');
    if (typeof commands?.register === 'function') {
      const read = () => {
        if (!sessionProjects.has(id)) return typeof filmModeOf === 'function' ? filmModeOf(agent) : undefined;
        const bound = sessionById(id);
        return bound ? readWorkMode(bound.projectState.projectId, bound.session) : undefined;
      };
      const write = patch => {
        if (!sessionProjects.has(id)) return typeof setFilmMode === 'function' ? setFilmMode(id, patch) : undefined;
        const bound = sessionById(id);
        return bound ? applyWorkMode(bound.projectState.projectId, bound.session, patch) : undefined;
      };
      try {
        const offCommand = commands.register({
          name: 'film-mode',
          description: '查看或切换本会话的制片模式（auto / chat / design / batch / produce）',
          input: { hint: 'auto | chat | design | batch | produce' },
          handler: ({ rawInput } = {}) => {
            const wanted = String(rawInput ?? '').trim().toLowerCase();
            const current = normalizeWorkModeState(read() ?? {});
            if (!wanted) {
              return { kind: 'success', text: `制片模式：${WORK_MODE_META[current.mode]?.label ?? current.mode}（${current.mode}）｜阶段 ${current.effective}｜自动导出 ${current.autoExport ? '开' : '关'}` };
            }
            if (!WORK_MODES.includes(wanted)) {
              return { kind: 'success', text: `未知的制片模式：${wanted}（可用 ${WORK_MODES.join(' / ')}）` };
            }
            const saved = write({ mode: wanted });
            if (!saved) return { kind: 'success', text: '这个会话暂时不能切换制片模式。' };
            return { kind: 'success', text: `已切换到 ${WORK_MODE_META[saved.mode]?.label ?? saved.mode}（${saved.mode}）｜阶段 ${saved.effective}` };
          },
        });
        if (typeof offCommand === 'function') {
          const stopPrompt = workModeContexts.get(agent);
          workModeContexts.set(agent, () => { try { offCommand(); } catch { /* already gone */ } try { stopPrompt?.(); } catch { /* already gone */ } });
        }
      } catch { /* a host without commands still gets the mode line */ }
    }
  }
  const offAgentCreated = ctx.on?.('agent/created', async ({ agent }) => {
    await restoreAgentBinding(agent);
    registerWorkModeContext(agent);
  });
  // DSH claims inbox messages before resolving the current step's tool set.
  // Capture only a phase hint, never text or authorization; consume it while
  // resolving film-tool conditions, after the project binding is verified.
  const offClaimed = ctx.on?.('agent/inbox/claimed', ({ agent, message, turn }) => {
    if (!agent || ctx.agents?.get?.(agent.id) !== agent) return;
    clearQuestionHint(agent);
    if (message?.role !== 'user' || message?.source?.kind !== 'user') return;
    let boundary;
    try { boundary = ctx.agents.turnBoundaryOf(agent.session); } catch { return; }
    if (boundary?.openTurnStartSeq == null || (boundary.lastStepStartSeq != null && boundary.lastStepStartSeq >= boundary.openTurnStartSeq)) return;
    const blocks = Array.isArray(message.content) ? message.content.filter(block => block?.type === 'text' && typeof block.text === 'string') : [];
    const previous = pendingAutoIntents.get(agent);
    const count = previous?.turn === turn ? previous.count + 1 : 1;
    pendingAutoIntents.set(agent, { turn, count, phase: count === 1 && blocks.length === 1 ? inferAutoFilmPhase(blocks[0].text) : undefined });
  });
  const offAgentDisposed = ctx.on?.('agent/disposed', ({ agent }) => { clearQuestionHint(agent); pendingAutoIntents.delete(agent); workModeContexts.delete(agent); });
  for (const agent of ctx.agents?.list?.() ?? []) {
    registerWorkModeContext(agent);
    void restoreAgentBinding(agent);
  }

  const offError = typeof ctx.on === 'function'
    ? ctx.on('api-session/error', (sessionId, message) => {
        const hit = sessionById(sessionId);
        if (!hit?.session.inflight) return;
        diag?.error?.({
          layer: 'native-agent',
          code: 'API_SESSION_ERROR',
          projectId: hit.projectState.projectId,
          conversation: hit.session.conversation,
          sessionId,
          location: 'src/native/dsh-native-agent-service.mjs:api-session/error',
          summary: `宿主会话报错：${String(message || 'Session error').slice(0, 180)}`,
          detail: { reason: String(message || 'Session error').slice(0, 500) },
        });
        hit.session.inflight.reject(new Error(String(message || 'Session error')));
      })
    : undefined;

  const offStatus = typeof ctx.on === 'function'
    ? ctx.on('api-session/status', (sessionId, running) => {
        if (running !== false) return;
        const hit = sessionById(sessionId);
        if (!hit?.session.inflight) return;
        // Give durable `turn/end` frames a brief moment to arrive before settling.
        const { projectState, session } = hit;
        const timer = setTimeout(() => {
          if (!session.inflight) return;
          settleTurn(projectState.projectId, session, {
            ok: true,
            stopReason: session.inflight.cancelled ? 'cancelled' : 'end_turn',
          });
        }, 120);
        timer.unref?.();
      })
    : undefined;

  function stopFollow(session) {
    if (session.followAbort) {
      try { session.followAbort.abort(); } catch { /* already aborted */ }
      session.followAbort = undefined;
    }
    session.followPromise = undefined;
  }

  /** The open reasoning of this turn, closed once: a seal ends the row instead of a later frame. */
  function sealThought(projectId, session, streamState) {
    if (!streamState || !streamState.thought) return;
    const text = streamState.thought;
    streamState.thought = '';
    void Promise.resolve(emit(projectId, {
      key: session.key ?? 'dsh-native',
      kind: 'stream',
      stream: { t: 'seal', seal: true, attempt: streamState.attempt, turn: streamState.turn, kind: 'thought', sessionId: session.sessionId, text },
    })).catch(() => {});
  }

  /** How long a cancelled turn may keep DSH busy before the chat stops waiting on it. */
  const CANCEL_SETTLE_MS = 6000;

  function settleTurn(projectId, session, { ok, stopReason, error } = {}) {
    const inflight = session.inflight;
    if (!inflight) return;
    if (inflight.cancelTimer) { clearTimeout(inflight.cancelTimer); inflight.cancelTimer = undefined; }
    session.inflight = undefined;
    // What this turn ended with, kept for a page that lost the terminal frame and
    // asks later (agent:turn-state) instead of leaving the answer "still running".
    session.lastSettled = {
      turnId: inflight.turnId ?? null,
      ok: ok === true,
      stopReason: stopReason || (ok ? 'end_turn' : 'error'),
      ...(error ? { error: String(error).slice(0, 300) } : {}),
      at: Date.now(),
    };
    if (ok) {
      inflight.resolve({ ok: true, stopReason: stopReason || 'end_turn' });
    } else {
      inflight.reject(new Error(error || 'turn failed'));
    }
  }

  /**
   * The page's own record of a turn, kept small enough to hold in memory while it
   * runs. A reloaded page asks for the running turn back and rebuilds its row from
   * this; anything missing or oversized is dropped rather than stored half.
   */
  function turnMeta(meta, session, projectId, turnId) {
    if (!meta || typeof meta !== 'object' || typeof meta.turnId !== 'string' || meta.turnId !== turnId) return null;
    const pick = (value, max) => (typeof value === 'string' && value ? value.slice(0, max) : '');
    let turn = null;
    try {
      const encoded = JSON.stringify(meta.turn);
      if (typeof encoded === 'string' && encoded.length <= 64 * 1024) turn = JSON.parse(encoded);
    } catch { turn = null; }
    return {
      turnId,
      projectId,
      projectTitle: pick(meta.projectTitle, 200),
      sessionId: session.conversation,
      agent: pick(meta.agent, 40) || 'deepseek',
      prompt: pick(meta.prompt, 8000),
      turnNo: Number.isSafeInteger(meta.turnNo) ? meta.turnNo : 0,
      startedAt: Number.isFinite(meta.startedAt) ? meta.startedAt : Date.now(),
      ...(turn ? { turn } : {}),
    };
  }

  function emitUsage(projectId, session, used, size) {
    if (typeof used !== 'number' || !Number.isFinite(used) || used < 0 ||
        typeof size !== 'number' || !Number.isFinite(size) || size < 0) return false;
    session.lastUsage = { used: Math.round(used), size: Math.round(size) };
    void Promise.resolve(emit(projectId, {
      key: session.key ?? 'dsh-native',
      kind: 'update',
      update: { sessionUpdate: 'usage_update', used: session.lastUsage.used, size: session.lastUsage.size },
    })).catch(() => {});
    return true;
  }

  function readWorkMode(projectId, session) {
    if (!session.workMode) {
      const stored = typeof store.getWorkMode === 'function' ? store.getWorkMode(projectId, session.conversation) : undefined;
      session.workMode = normalizeWorkModeState(stored);
    }
    return session.workMode;
  }

  /** The one writer for panel conversations: the public setter and `/film-mode` share it. */
  function applyWorkMode(projectId, session, next = {}) {
    const current = readWorkMode(projectId, session);
    const updated = normalizeWorkModeState({
      ...current,
      ...(next.mode === 'auto' && next.effective === undefined ? { effective: 'chat', reason: '' } : {}),
      ...(next.mode && next.mode !== current.mode ? { reason: '' } : {}),
      ...next,
      updatedAt: Math.max(Date.now(), current.updatedAt + 1),
    });
    session.workMode = updated;
    if (typeof store.setWorkMode === 'function') {
      store.setWorkMode(projectId, session.conversation, updated);
    }
    emitWorkMode(projectId, session);
    return updated;
  }

  function prepareAutoPhase(projectId, session, phase) {
    const current = readWorkMode(projectId, session);
    if (phase && current.mode === 'auto' && current.effective !== phase) {
      applyWorkMode(projectId, session, { effective: phase, reason: '根据本轮明确需求准备工具' });
    }
  }

  function prepareAutoWorkMode(projectId, session, promptText) {
    prepareAutoPhase(projectId, session, inferAutoFilmPhase(promptText));
  }

  async function ensureAgentBinding(agent, signal) {
    if (!agent || ctx.agents?.get?.(agent.id) !== agent || currentPreset(agent) !== agentPreset || signal?.aborted) return false;
    if (!sessionProjects.has(agent.id)) await restoreAgentBinding(agent);
    if (signal?.aborted || !isBoundProjectAgent(agent)) return false;
    const bound = sessionById(agent.id);
    if (!bound) return false;
    const hint = pendingAutoIntents.get(agent);
    if (hint) {
      pendingAutoIntents.delete(agent);
      let current;
      try { current = ctx.agents.turnBoundaryOf(agent.session); } catch { /* do not guess */ }
      if (hint.count === 1 && current?.lastTurn === hint.turn && current.openTurnStartSeq != null &&
          (current.lastStepStartSeq == null || current.lastStepStartSeq < current.openTurnStartSeq)) {
        prepareAutoPhase(bound.projectState.projectId, bound.session, hint.phase);
        const mode = readWorkMode(bound.projectState.projectId, bound.session);
        if (hint.phase === 'chat' && mode.mode === 'auto' && mode.effective === 'chat') {
          const start = current.openTurnStartSeq;
          clearQuestionHint(agent);
          questionHints.set(agent, setSimpleQuestionHint(agent, () => {
            if (!isBoundProjectAgent(agent)) return false;
            const boundary = ctx.agents.turnBoundaryOf(agent.session);
            const liveMode = readWorkMode(bound.projectState.projectId, bound.session);
            return boundary.lastTurn === hint.turn && boundary.openTurnStartSeq === start &&
              (boundary.lastStepStartSeq == null || boundary.lastStepStartSeq < start) &&
              liveMode.mode === 'auto' && liveMode.effective === 'chat';
          }));
        }
      }
    }
    return true;
  }

  function emitWorkMode(projectId, session) {    const modeState = readWorkMode(projectId, session);
    void Promise.resolve(emit(projectId, {
      key: session.key ?? 'dsh-native',
      kind: 'update',
      update: { sessionUpdate: 'mode_update', ...modeState },
    })).catch(() => {});
    return modeState;
  }

  function breakdownTokens(values) {
    const breakdown = values?.contextBreakdown;
    if (!breakdown || typeof breakdown !== 'object') return undefined;
    const parts = [breakdown.systemTokens, breakdown.toolsTokens, breakdown.messageTokens]
      .filter(value => typeof value === 'number' && Number.isFinite(value) && value >= 0);
    if (parts.length === 0) return undefined;
    const sum = parts.reduce((acc, value) => acc + value, 0);
    return sum > 0 ? sum : undefined;
  }

  function applyProjectionUsage(projectId, session, projections) {
    const values = projections?.values ?? projections;
    const pressure = values?.contextPressure;
    if (!pressure || typeof pressure !== 'object') return false;
    const size = pressure.contextWindow;
    if (!(size > 0)) return false;
    const pressureUsed = pressure.projectedTokens ?? pressure.pressureTokens;
    const used = (typeof pressureUsed === 'number' && pressureUsed > 0)
      ? pressureUsed
      : (breakdownTokens(values) ?? pressureUsed);
    return emitUsage(projectId, session, used, size);
  }

  async function resolveModelMeta(provider, modelId) {
    if (text(provider) && text(modelId) && typeof ctx.llm?.resolveModelInfo === 'function') {
      try {
        const info = await ctx.llm.resolveModelInfo(provider, modelId);
        if (info && typeof info === 'object') return info;
      } catch { /* fall back to catalog */ }
    }
    return undefined;
  }

  function decodeModelValue(raw) {
    if (!text(raw) || raw.length > 512) return undefined;
    try {
      const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
      if (Array.isArray(parsed) && parsed.length === 2 && text(parsed[0]) && text(parsed[1])) {
        return { provider: parsed[0], model: parsed[1] };
      }
    } catch { /* not a base64url model value */ }
    return undefined;
  }

  async function contextWindowOf(session, overrideTarget) {
    try {
      const catalog = await ctx.sessionController.modelCatalog?.();
      const target = overrideTarget ?? session?.model ?? catalog?.default;
      if (text(target?.provider) && text(target?.model)) {
        const info = await resolveModelMeta(target.provider, target.model);
        const resolvedSize = info?.context?.contextWindow ?? info?.contextWindow;
        if (typeof resolvedSize === 'number' && resolvedSize > 0) return resolvedSize;
      }
      const group = catalog?.groups?.find(g => g.id === target?.provider);
      const model = group?.models?.find(m => m.id === target?.model);
      const size = model?.context?.contextWindow ?? model?.contextWindow ?? model?.limits?.contextWindow ?? session?.lastUsage?.size;
      return typeof size === 'number' && size > 0 ? size : undefined;
    } catch {
      return session?.lastUsage?.size;
    }
  }

  async function syncUsage(projectId, session, fallbackUsage) {
    const target = session.model;
    if (target?.provider === 'no996') {
      // Restored projections may carry a previous window. Retain their token
      // estimate, but show only the window currently advertised by the gateway.
      let values;
      if (text(session.sessionId) && typeof ctx.sessionController.projections === 'function') {
        try {
          const snap = await ctx.sessionController.projections({ sessionId: session.sessionId }, new AbortController().signal);
          values = snap?.values ?? snap;
        } catch { /* use per-turn usage */ }
      }
      const info = await resolveModelMeta(target.provider, target.model);
      if (session.model !== target) return false;
      const pressure = values?.contextPressure;
      const estimate = pressure?.projectedTokens ?? pressure?.pressureTokens;
      const used = (estimate > 0 ? estimate : breakdownTokens(values))
        ?? fallbackUsage?.inputTokens ?? fallbackUsage?.promptTokens ?? session.lastUsage?.used ?? 0;
      return emitUsage(projectId, session, used, info?.context?.contextWindow ?? 0);
    }
    if (text(session?.sessionId)) {
      try {
        if (typeof ctx.sessionController.projections === 'function') {
          const snap = await ctx.sessionController.projections({ sessionId: session.sessionId }, new AbortController().signal);
          if (applyProjectionUsage(projectId, session, snap)) return true;
          const values = snap?.values ?? snap;
          const pressure = values?.contextPressure;
          const pressureUsed = pressure?.projectedTokens ?? pressure?.pressureTokens;
          const used = (typeof pressureUsed === 'number' && pressureUsed > 0)
            ? pressureUsed
            : (breakdownTokens(values) ?? pressureUsed);
          if (typeof used === 'number' && used >= 0) {
            const size = await contextWindowOf(session);
            if (typeof size === 'number' && size > 0) return emitUsage(projectId, session, used, size);
          }
        }
      } catch { /* fall through to fallbackUsage */ }
    }
    if (fallbackUsage && typeof fallbackUsage === 'object') {
      const used = fallbackUsage.inputTokens ?? fallbackUsage.promptTokens ?? fallbackUsage.totalTokens;
      if (typeof used === 'number' && used >= 0) {
        const size = await contextWindowOf(session);
        if (typeof size === 'number' && size > 0) return emitUsage(projectId, session, used, size);
      }
    }
    // Last resort so the ring is not stuck on "发一条消息后才有": publish the
    // model's window even when projections omit contextPressure or no turn ran yet.
    const size = await contextWindowOf(session);
    if (typeof size === 'number' && size > 0) {
      return emitUsage(projectId, session, session?.lastUsage?.used ?? 0, size);
    }
    return false;
  }

  function replayUsage(projectId, session) {
    if (!session?.lastUsage) return false;
    return emitUsage(projectId, session, session.lastUsage.used, session.lastUsage.size);
  }

  function persistSelection(projectId, session) {
    if (!session?.model) return;
    const selection = {
      provider: session.model.provider,
      model: session.model.model,
      ...(text(session.reasoningEffort) ? { reasoningEffort: session.reasoningEffort } : {}),
      ...(session.followEffort === true ? { follow: true } : {}),
    };
    try {
      if (typeof store.setSelection === 'function') store.setSelection(projectId, session.conversation, selection);
      else if (text(session.sessionId) && typeof store.setSession === 'function') {
        store.setSession(projectId, session.conversation, { sessionId: session.sessionId, selection });
      }
    } catch { /* mapping loss only costs a default on next reopen */ }
  }

  function selectionFromUnknown(raw, effortFallback) {
    if (!raw || typeof raw !== 'object') return undefined;
    const provider = raw.provider ?? raw.providerId;
    const model = raw.model ?? raw.modelId ?? raw.id;
    if (!text(provider) || !text(model)) return undefined;
    const effort = raw.reasoningEffort ?? raw.effort ?? effortFallback;
    return {
      provider,
      model,
      ...(text(effort) ? { reasoningEffort: effort } : {}),
    };
  }

  function readLiveSelection(sessionId) {
    if (!text(sessionId)) return undefined;
    // Prefer the in-memory Session table; fall back to sessionController.list —
    // some Host builds refuse ctx.get('sessions') without an inject declaration.
    try {
      if (typeof ctx.get === 'function') {
        const live = ctx.get('sessions')?.get?.(sessionId);
        const hit = selectionFromUnknown(
          live?.selectedModel ?? live?.modelSelection ?? live?.selection ?? live?.model,
          live?.reasoningEffort,
        );
        if (hit) return { ...hit, source: 'live' };
      }
    } catch { /* try list() */ }
    return undefined;
  }

  async function readListedSelection(sessionId) {
    if (!text(sessionId) || typeof ctx.sessionController?.list !== 'function') return undefined;
    try {
      const listed = await ctx.sessionController.list({}, AbortSignal.timeout(1500));
      const rows = Array.isArray(listed?.sessions) ? listed.sessions : (Array.isArray(listed) ? listed : []);
      const row = rows.find(item => item?.id === sessionId || item?.sessionId === sessionId);
      if (!row) return undefined;
      const hit = selectionFromUnknown(
        row.selectedModel ?? row.modelSelection ?? row.selection ?? row.model,
        row.reasoningEffort ?? row.effort,
      );
      return hit ? { ...hit, source: 'list' } : undefined;
    } catch {
      return undefined;
    }
  }

  function applySelection(session, selection, source) {
    if (!selection || !text(selection.provider) || !text(selection.model)) return false;
    session.model = { provider: selection.provider, model: selection.model };
    session.reasoningEffort = text(selection.reasoningEffort) ? selection.reasoningEffort : undefined;
    session.followEffort = selection.follow === true;
    session.modelSource = source;
    return true;
  }

  async function hydrateSelection(projectId, session) {
    // Live / list win over our store; store wins over leaving model unset
    // (which would fall through to catalog.default and lie in the menu).
    const known = (typeof store.getSession === 'function' ? store.getSession(projectId, session.conversation) : undefined)
      ?? (session.conversation === '' ? store.get(projectId) : undefined);
    const storedSelection = known?.selection
      ?? (typeof store.getSelection === 'function' ? store.getSelection(projectId, session.conversation) : undefined);
    const live = readLiveSelection(session.sessionId) ?? await readListedSelection(session.sessionId);
    if (live) {
      const sameStoredModel = storedSelection?.provider === live.provider && storedSelection?.model === live.model;
      const merged = (!text(live.reasoningEffort) && sameStoredModel && text(storedSelection?.reasoningEffort))
        ? { ...live, reasoningEffort: storedSelection.reasoningEffort }
        : live;
      if (applySelection(session, merged, live.source || 'live')) {
        if (!text(live.reasoningEffort) && text(merged.reasoningEffort) && text(session.sessionId)) {
          try {
            await ctx.sessionController.selectModel({
              sessionId: session.sessionId,
              provider: merged.provider,
              model: merged.model,
              reasoningEffort: merged.reasoningEffort,
            });
          } catch { /* best-effort reapply */ }
        }
        persistSelection(projectId, session);
        void log?.('native-model-hydrate', {
          projectId,
          conversation: session.conversation,
          source: live.source || 'live',
          model: `${merged.provider}/${merged.model}`,
          effort: merged.reasoningEffort ?? null,
        });
        return;
      }
    }
    if (session.model) return;
    if (storedSelection && applySelection(session, storedSelection, 'store')) {
      // Re-apply onto the live Session so the agent and the menu cannot diverge
      // (menu used to show catalog.default while the Session kept GPT/etc.).
      try {
        await ctx.sessionController.selectModel({
          sessionId: session.sessionId,
          provider: storedSelection.provider,
          model: storedSelection.model,
          ...(text(storedSelection.reasoningEffort) ? { reasoningEffort: storedSelection.reasoningEffort } : {}),
        });
      } catch (error) {
        void log?.('native-model-reapply-failed', {
          projectId,
          reason: String(error?.code ?? error?.message ?? error).slice(0, 80),
        });
      }
      void log?.('native-model-hydrate', {
        projectId,
        conversation: session.conversation,
        source: 'store',
        model: `${storedSelection.provider}/${storedSelection.model}`,
        effort: storedSelection.reasoningEffort ?? null,
      });
    }
  }

  async function resolveModelEntry(session, overrideTarget) {
    const catalog = await ctx.sessionController.modelCatalog();
    const target = overrideTarget ?? session?.model ?? catalog?.default;
    const group = catalog?.groups?.find(g => g.id === target?.provider);
    let model = group?.models?.find(m => m.id === target?.model);
    if (text(target?.provider) && text(target?.model) && (!model?.reasoning || !Array.isArray(model.reasoning.efforts) || model.reasoning.efforts.length === 0)) {
      const resolved = await resolveModelMeta(target.provider, target.model);
      if (resolved?.reasoning && Array.isArray(resolved.reasoning.efforts) && resolved.reasoning.efforts.length > 0) {
        model = { ...(model ?? { id: target.model, name: resolved.name ?? target.model }), reasoning: resolved.reasoning };
      }
    }
    return { catalog, target, group, model };
  }

  function buildThinkingOption(session, model, { isPreview = false } = {}) {
    const efforts = model?.reasoning?.efforts;
    if (!Array.isArray(efforts) || efforts.length === 0) return null;
    const options = [];
    for (const entry of efforts) {
      const value = effortId(entry);
      if (!value) continue;
      const provided = typeof entry === 'string' ? undefined : (entry?.name ?? entry?.label);
      options.push({ value, name: effortLabel(value, provided) });
    }
    if (options.length === 0) return null;
    const allowed = options.map(o => o.value);
    const candidate = isPreview ? undefined : session?.reasoningEffort;
    const current = allowed.includes(candidate) ? candidate : '__no996_default__';
    const defaultName = options.find(o => o.value === model?.reasoning?.defaultEffort)?.name;
    options.unshift({
      value: '__no996_default__',
      name: defaultName ? `Default (${defaultName})` : 'Default',
    });
    return {
      id: 'thinking',
      name: 'Effort',
      category: 'thought_level',
      type: 'select',
      ...(text(current) ? { currentValue: current } : {}),
      options,
    };
  }

  async function handleFollowFrame(projectState, session, frame, streamState) {
    const { projectId } = projectState;
    const key = session.key ?? 'dsh-native';

    if (!frame || typeof frame !== 'object') return;
    if (frame.type === 'snapshot') {
      if (session.model?.provider === 'no996') void syncUsage(projectId, session);
      else applyProjectionUsage(projectId, session, frame.projections);
      return;
    }

    if (frame.type === 'assistant-stream') {
      const inner = frame.frame;
      if (!inner || typeof inner !== 'object') return;
      if (inner.type === 'start') {
        if (inner.turn !== streamState.turn) {
          streamState.turn = inner.turn;
          streamState.thought = '';
          streamState.streamedThought = false;
        }
        streamState.attempt = inner.attemptId ?? streamState.attempt;
        streamState.text = '';
        streamState.streamedText = false;
        void Promise.resolve(emit(projectId, {
          key,
          kind: 'stream',
          stream: { t: 'start', attempt: streamState.attempt, turn: inner.turn, step: inner.step, sessionId: session.sessionId },
        })).catch(() => {});
        return;
      }
      if (inner.type === 'chunk') {
        const chunk = inner.chunk;
        if (!chunk || typeof chunk !== 'object') return;
        if (chunk.type === 'reasoning-delta' && text(chunk.text)) {
          streamState.thought += chunk.text;
          streamState.streamedThought = true;
          session.turnStats.deltas += 1;
          void Promise.resolve(emit(projectId, {
            key,
            kind: 'stream',
            stream: { t: 'delta', attempt: streamState.attempt, index: inner.index, kind: 'thought', turn: streamState.turn, sessionId: session.sessionId, text: chunk.text },
          })).catch(() => {});
        } else if (chunk.type === 'text-delta' && text(chunk.text)) {
          streamState.text += chunk.text;
          streamState.streamedText = true;
          session.turnStats.deltas += 1;
          void Promise.resolve(emit(projectId, {
            key,
            kind: 'stream',
            stream: { t: 'delta', attempt: streamState.attempt, index: inner.index, kind: 'text', turn: streamState.turn, sessionId: session.sessionId, text: chunk.text },
          })).catch(() => {});
        }
        return;
      }
      if (inner.type === 'end') {
        if (streamState.text !== '') {
          session.turnStats.seals += 1;
          void Promise.resolve(emit(projectId, {
            key,
            kind: 'stream',
            stream: { t: 'seal', seal: true, attempt: streamState.attempt, turn: streamState.turn, kind: 'text', sessionId: session.sessionId, text: streamState.text },
          })).catch(() => {});
        }
        if (streamState.thought !== '') {
          session.turnStats.seals += 1;
          void Promise.resolve(emit(projectId, {
            key,
            kind: 'stream',
            stream: { t: 'seal', seal: true, attempt: streamState.attempt, turn: streamState.turn, kind: 'thought', sessionId: session.sessionId, text: streamState.thought },
          })).catch(() => {});
        }
        streamState.text = '';
      }
      return;
    }

    // DSH `follow()` wraps durable events as `{ type: 'event', event: { type, data, seq, time } }`.
    const event = frame.type === 'event' && frame.event && typeof frame.event === 'object' ? frame.event : frame;
    const data = event.data && typeof event.data === 'object' ? event.data : {};

    if (event.type === 'tool/call') {
      const input = parseToolArgs(data.arguments);
      const mapped = mapToolCallForUi(data.name, input);
      const plan = planEntriesFromTool(data.name, input);
      if (plan && typeof data.callId === 'string' && session.inflight) {
        (session.inflight.plans ??= new Map()).set(data.callId, plan);
      }
      void Promise.resolve(emit(projectId, {
        key,
        kind: 'update',
        update: {
          sessionUpdate: 'tool_call',
          toolCallId: data.callId,
          title: mapped.title,
          toolName: mapped.toolName,
          kind: mapped.kind,
          status: 'in_progress',
          rawInput: mapped.rawInput,
        },
      })).catch(() => {});
      return;
    }

    if (event.type === 'tool/result') {
      const msg = data.message && typeof data.message === 'object' ? data.message : {};
      const content = convertToolContent(msg.content);
      const error = data.error && typeof data.error === 'object' ? data.error : null;
      const errorCode = typeof error?.code === 'string' && /^[a-z0-9_/-]{1,80}$/i.test(error.code) ? error.code : undefined;
      const rawOutput = content.map(item => item?.content?.text ?? '').filter(Boolean).join('\n').slice(0, 8000);
      const failed = msg.isError === true || Boolean(error);
      const plans = session.inflight?.plans;
      const plan = plans?.get(msg.toolCallId);
      plans?.delete(msg.toolCallId);
      void Promise.resolve(emit(projectId, {
        key,
        kind: 'update',
        update: {
          sessionUpdate: 'tool_call_update',
          toolCallId: msg.toolCallId,
          status: failed ? 'failed' : 'completed',
          ...(errorCode ? { errorCode } : {}),
          content,
          ...(rawOutput ? { rawOutput } : {}),
        },
      })).catch(() => {});
      if (plan && !failed) {
        void Promise.resolve(emit(projectId, { key, kind: 'update', update: { sessionUpdate: 'plan', entries: plan } })).catch(() => {});
      }
      return;
    }

    if (event.type === 'assistant/message') {
      const msg = data.message && typeof data.message === 'object' ? data.message : {};
      const blocks = Array.isArray(msg.content) ? msg.content : [];
      for (const block of blocks) {
        if (!block || typeof block !== 'object') continue;
        // 052 chat drops kind:'stream' frames, so streamed reasoning would never
        // show if we suppressed the committed block. Always emit it: the turn
        // merges it into a "thought for Xs" row.
        if (block.type === 'reasoning' && text(block.text)) {
          void Promise.resolve(emit(projectId, {
            key,
            kind: 'update',
            update: { sessionUpdate: 'agent_thought_chunk', messageId: msg.id, content: { type: 'text', text: block.text } },
          })).catch(() => {});
        } else if (block.type === 'text' && text(block.text)) {
          session.turnStats.textCommits += 1;
          // Always emit the committed paragraph so `LocalAgentTurn.claimAttempt`
          // takes over the streamed row and `reduceTranscript` closes `正在思考`.
          void Promise.resolve(emit(projectId, {
            key,
            kind: 'update',
            update: { sessionUpdate: 'agent_message_chunk', messageId: msg.id, content: { type: 'text', text: block.text } },
          })).catch(() => {});
        }
      }
      streamState.streamedText = false;
      streamState.streamedThought = false;
      void syncUsage(projectId, session, data.usage);
      return;
    }

    if (event.type === 'compaction/start') {
      const compactId = `compact:${event.seq ?? Date.now()}`;
      streamState.activeCompactId = compactId;
      void Promise.resolve(emit(projectId, {
        key,
        kind: 'update',
        update: {
          sessionUpdate: 'tool_call',
          toolCallId: compactId,
          title: 'read',
          toolName: 'compaction',
          kind: 'read',
          status: 'in_progress',
          rawInput: { path: '自动压缩历史上下文…' },
        },
      })).catch(() => {});
      return;
    }

    if (event.type === 'compaction/end') {
      const compactId = streamState.activeCompactId ?? `compact:${event.seq ?? Date.now()}`;
      streamState.activeCompactId = undefined;
      void Promise.resolve(emit(projectId, {
        key,
        kind: 'update',
        update: {
          sessionUpdate: 'tool_call_update',
          toolCallId: compactId,
          status: 'completed',
          content: [{ type: 'content', content: { type: 'text', text: '上下文已自动压缩' } }],
          rawOutput: '上下文已自动压缩',
        },
      })).catch(() => {});
      void syncUsage(projectId, session);
      return;
    }

    if (event.type === 'turn/end') {
      sealThought(projectId, session, streamState);
      void syncUsage(projectId, session);
      const reason = data.stopReason === 'cancelled' || session.inflight?.cancelled ? 'cancelled' : 'end_turn';
      settleTurn(projectId, session, { ok: true, stopReason: reason });
      return;
    }

    if (event.type === 'turn/error' || event.type === 'turn/aborted') {
      sealThought(projectId, session, streamState);
      const cancelled = event.type === 'turn/aborted' || session.inflight?.cancelled;
      if (cancelled) {
        settleTurn(projectId, session, { ok: true, stopReason: 'cancelled' });
      } else {
        const errMsg = String(data.error ?? data.message ?? event.type);
        diag?.error?.({
          layer: 'native-agent',
          code: 'NATIVE_TURN_ERROR',
          projectId,
          conversation: session.conversation,
          sessionId: session.sessionId,
          location: 'src/native/dsh-native-agent-service.mjs:handleFollowFrame',
          summary: `会话回合异常结束：${errMsg.slice(0, 180)}`,
          detail: { eventType: event.type, reason: errMsg.slice(0, 500), model: session.model ? `${session.model.provider}/${session.model.model}` : null },
        });
        settleTurn(projectId, session, { ok: false, error: errMsg });
      }
    }
  }

  function ensureFollow(projectState, session) {
    if (session.followPromise) return;
    const controller = new AbortController();
    session.followAbort = controller;
    const streamState = { turn: -1, attempt: -1, text: '', thought: '', streamedText: false, streamedThought: false };
    session.followPromise = (async () => {
      try {
        const iterable = ctx.sessionController.follow(
          { address: session.child
            ? { kind: 'subagent', parentSessionId: session.child.parentSessionId, childSessionId: session.sessionId, mode: session.child.mode }
            : { kind: 'session', sessionId: session.sessionId }, assistantStream: true },
          controller.signal,
        );
        for await (const frame of iterable) {
          if (controller.signal.aborted || closed) break;
          await handleFollowFrame(projectState, session, frame, streamState);
        }
      } catch (error) {
        if (!controller.signal.aborted && !closed) {
          const reason = String(error?.code ?? error?.message ?? error).slice(0, 120);
          void log?.('native-follow-error', { projectId: projectState.projectId, conversation: session.conversation, reason });
          diag?.error?.({
            layer: 'native-agent',
            code: 'NATIVE_FOLLOW_ERROR',
            projectId: projectState.projectId,
            conversation: session.conversation,
            sessionId: session.sessionId,
            location: 'src/native/dsh-native-agent-service.mjs:ensureFollow',
            summary: `事件流订阅中断：${reason}`,
            detail: { reason },
          });
          settleTurn(projectState.projectId, session, { ok: false, error: reason });
        }
      } finally {
        if (session.followAbort === controller) {
          session.followAbort = undefined;
          session.followPromise = undefined;
        }
      }
    })();
  }

  async function sessionExists(sessionId) {
    if (!text(sessionId) || typeof ctx.sessionController.projections !== 'function') return false;
    try {
      const res = await ctx.sessionController.projections({ sessionId }, new AbortController().signal);
      return res !== null && res !== undefined;
    } catch {
      return false;
    }
  }

  function workspaceIdOf(value) {
    if (!value || typeof value !== 'object') return undefined;
    if (text(value.id)) return value.id;
    if (text(value.workspaceId)) return value.workspaceId;
    const nested = value.workspace;
    if (nested && typeof nested === 'object') {
      if (text(nested.id)) return nested.id;
      if (text(nested.workspaceId)) return nested.workspaceId;
    }
    return undefined;
  }

  function pathMatchesFilm(candidate, filmPath) {
    if (!text(candidate) || !text(filmPath)) return false;
    const a = candidate.replace(/[\\/]+$/, '').toLowerCase();
    const b = filmPath.replace(/[\\/]+$/, '').toLowerCase();
    return a === b;
  }

  /**
   * Look up an existing DSH workspace for a film folder without creating one.
   * Film sessions run under `{ cwd: project.path, agentPreset }` so uninstalling
   * or switching plugins never leaves orphaned folders in DSH's main Workspace list.
   */
  async function resolveFilmWorkspaceId(filmPath) {
    if (!text(filmPath) || typeof ctx.get !== 'function') return undefined;
    const registry = ctx.get('workspaceRegistry');
    if (!registry || typeof registry.list !== 'function') return undefined;

    try {
      const listed = await registry.list();
      const rows = Array.isArray(listed) ? listed
        : (Array.isArray(listed?.workspaces) ? listed.workspaces : []);
      for (const row of rows) {
        const path = row?.path ?? row?.root ?? row?.cwd ?? row?.workspace?.path;
        if (!pathMatchesFilm(path, filmPath)) continue;
        const id = workspaceIdOf(row) ?? workspaceIdOf(row?.workspace);
        if (text(id)) return id;
      }
    } catch { /* fall back to { cwd: filmPath } */ }

    return undefined;
  }

  async function adoptDefaultSelection(projectId, session, { persist = true, force = false } = {}) {
    if (session.model && !force) return;
    if (force && session.modelSource === 'selected') return;
    let selection;
    try { selection = await defaultSelection(); } catch { return; }
    if (!selection || !text(selection.provider) || !text(selection.model)) return;
    // A conversation that already remembers a choice keeps it. Only a genuinely
    // fresh one gets the video-creation preference, and only when the target
    // model advertises that tier — never on a guess.
    const stored = typeof store.getSelection === 'function'
      ? store.getSelection(projectId, session.conversation) : undefined;
    if (!text(selection.reasoningEffort) && selection.follow !== true && !stored && session.followEffort !== true) {
      try {
        const { model } = await resolveModelEntry(session, { provider: selection.provider, model: selection.model });
        const effort = preferredEffort(effortIdsOf(model));
        if (effort) selection = { ...selection, reasoningEffort: effort };
      } catch { /* the catalog is optional; follow the service when unknown */ }
    }
    if (session.model?.provider === selection.provider && session.model?.model === selection.model &&
        session.reasoningEffort === selection.reasoningEffort) return;
    if (!text(session.sessionId)) {
      applySelection(session, selection, 'default');
      return;
    }
    try {
      await ctx.sessionController.selectModel({
        sessionId: session.sessionId,
        provider: selection.provider,
        model: selection.model,
        ...(text(selection.reasoningEffort) ? { reasoningEffort: selection.reasoningEffort } : {}),
      });
      applySelection(session, selection, 'default');
      if (persist) persistSelection(projectId, session);
      void log?.('native-default-model', { projectId, conversation: session.conversation, provider: selection.provider, model: selection.model });
    } catch (error) {
      void log?.('native-default-model-failed', { projectId, reason: String(error?.code ?? error?.message ?? error).slice(0, 80) });
    }
  }

  async function peekSession(projectId, conversation) {
    if (closed) throw failure('OFFICIAL_AGENT_CLOSED');
    const projectState = projectStateOf(projectId);
    const session = sessionStateOf(projectState, conversation);
    if (session.ready) {
      try { await session.ready; } catch { /* fall back to store/default */ }
    }
    if (!session.sessionId) {
      const known = (typeof store.getSession === 'function' ? store.getSession(projectId, session.conversation) : undefined)
        ?? (session.conversation === '' ? store.get(projectId) : undefined);
      if (known?.sessionId && await sessionExists(known.sessionId)) {
        session.sessionId = known.sessionId;
        session.reopened = true;
      } else if (!session.model && known?.selection) {
        applySelection(session, known.selection, 'store');
      }
    }
    if (session.sessionId && !session.model) {
      await hydrateSelection(projectId, session);
    }
    if (!session.model) {
      await adoptDefaultSelection(projectId, session, { persist: false });
    }
    return session;
  }

  async function ensure(projectId, conversation) {
    if (closed) throw failure('OFFICIAL_AGENT_CLOSED');
    const projectState = projectStateOf(projectId);
    const session = sessionStateOf(projectState, conversation);
    if (session.ready) return await session.ready;

    session.ready = (async () => {
      const project = await verifier(projectId);
      if (!project || !text(project.path)) throw failure('OFFICIAL_AGENT_UNAVAILABLE', 'project has no folder');
      projectState.projectPath = project.path;

      try { await prepareProject?.(projectId, project.path); }
      catch (error) { void log?.('prepare-project-failed', { projectId, reason: String(error?.code ?? error).slice(0, 60) }); }

      const known = (typeof store.getSession === 'function' ? store.getSession(projectId, session.conversation) : undefined)
        ?? (session.conversation === '' ? store.get(projectId) : undefined);

      // A batch work's conversation is a DSH child session that already exists.
      // It is never created or resumed as an ordinary Session: `follow` and
      // `prompt` below use the subagent seam instead.
      if (known?.child === true && known.sessionId) {
        if (!text(known.parentSessionId)) throw failure('OFFICIAL_AGENT_UNAVAILABLE', 'the work has no parent session');
        session.sessionId = known.sessionId;
        session.child = { parentSessionId: known.parentSessionId, mode: known.mode === 'one-shot' ? 'one-shot' : 'continuable' };
        session.reopened = true;
        sessionProjects.set(session.sessionId, { projectId, path: project.path, conversation: session.conversation });
        ensureFollow(projectState, session);
        void log?.('native-child-session', { projectId, conversation: session.conversation, parent: known.parentSessionId });
        return session;
      }

      if (known?.sessionId && await sessionExists(known.sessionId)) {
        // An older Studio could physically rename the folder after the Session
        // had bound its cwd. Keep the binding/history, but don't prompt it in the
        // wrong directory. Case/symlink aliases of the same folder still work.
        if (text(known.cwd) && known.cwd !== project.path &&
            await realpath(known.cwd).catch(() => null) !== project.path) {
          throw failure('OFFICIAL_AGENT_PROJECT_FOLDER_CHANGED', 'stored conversation folder no longer matches the project', {
            projectId, conversation: session.conversation, sessionId: known.sessionId,
          });
        }
        session.sessionId = known.sessionId;
        session.reopened = true;
        sessionProjects.set(session.sessionId, { projectId, path: project.path, conversation: session.conversation });
        await hydrateSelection(projectId, session);
        ensureFollow(projectState, session);
        void syncUsage(projectId, session);
        void log?.('native-session', {
          projectId,
          conversation: session.conversation,
          resumed: true,
          model: session.model ? `${session.model.provider}/${session.model.model}` : null,
          effort: session.reasoningEffort ?? null,
          modelSource: session.modelSource ?? null,
        });
        return session;
      }

      // Bind the film folder itself — never its parent `Projects` directory.
      // Using dirname() made every film under different `…/Projects` trees show
      // up as duplicate side-bar folders all named "Projects".
      let createParams = { cwd: project.path, agentPreset };
      try {
        const workspaceId = await resolveFilmWorkspaceId(project.path);
        if (text(workspaceId)) {
          createParams = { workspaceId, agentPreset };
          void log?.('native-workspace', { projectId, workspaceId, path: project.path });
        }
      } catch (error) {
        void log?.('native-workspace-fallback', { projectId, reason: String(error?.code ?? error?.message ?? error).slice(0, 80) });
      }

      const created = await ctx.sessionController.create(createParams);
      if (!created || !text(created.sessionId)) throw failure('OFFICIAL_AGENT_UNAVAILABLE', 'sessionController returned no sessionId');
      session.sessionId = created.sessionId;
      session.reopened = false;
      sessionProjects.set(session.sessionId, { projectId, path: project.path, conversation: session.conversation });
      if (typeof store.setSession === 'function') store.setSession(projectId, session.conversation, { sessionId: created.sessionId, cwd: project.path });
      else store.set(projectId, { sessionId: created.sessionId, cwd: project.path });

      if (session.model) {
        try {
          await ctx.sessionController.selectModel({
            sessionId: session.sessionId,
            provider: session.model.provider,
            model: session.model.model,
            ...(text(session.reasoningEffort) ? { reasoningEffort: session.reasoningEffort } : {}),
          });
          persistSelection(projectId, session);
        } catch (error) {
          void log?.('native-preselected-model-failed', { projectId, reason: String(error?.code ?? error?.message ?? error).slice(0, 80) });
        }
      } else {
        await adoptDefaultSelection(projectId, session);
      }
      ensureFollow(projectState, session);
      void syncUsage(projectId, session);
      void log?.('native-session', {
        projectId,
        conversation: session.conversation,
        created: true,
        agentPreset: created.agentPreset ?? agentPreset,
        model: session.model ? `${session.model.provider}/${session.model.model}` : null,
        effort: session.reasoningEffort ?? null,
        modelSource: session.modelSource ?? null,
      });
      return session;
    })();

    try {
      return await session.ready;
    } catch (error) {
      session.ready = undefined;
      throw error;
    }
  }

  return Object.freeze({
    ensureAgentBinding,
    /** Check whether a live DSH Agent belongs to an active OpenFilm native session. */
    isProjectAgent(agent) {
      return isBoundProjectAgent(agent);
    },

    /** Resolve the bound project `{ projectId, path }` for a live DSH Agent. */
    projectOfAgent(agent) {
      return isBoundProjectAgent(agent) ? sessionProjects.get(agent.session.id) : undefined;
    },

    /**
     * Bind an existing DSH child session to one work conversation. The child was
     * created by the batch through the subagent service; this only records where
     * it belongs, so the left panel can read and continue it as its own chat.
     */
    bindChildSession(projectId, conversation, value = {}) {
      const childId = typeof value.childId === 'string' ? value.childId : '';
      const parentSessionId = typeof value.parentSessionId === 'string' ? value.parentSessionId : '';
      if (!childId) throw failure('OFFICIAL_AGENT_INPUT', 'childId is required');
      if (!parentSessionId) throw failure('OFFICIAL_AGENT_INPUT', 'parentSessionId is required');
      const projectState = projectStateOf(projectId);
      const session = sessionStateOf(projectState, conversation);
      if (session.sessionId && session.sessionId !== childId && session.inflight) {
        throw failure('OFFICIAL_AGENT_BUSY', 'this conversation is running another session');
      }
      store.setChildSession(projectId, conversation, { sessionId: childId, parentSessionId });
      session.sessionId = childId;
      session.child = { parentSessionId, mode: 'continuable' };
      if (text(value.path)) sessionProjects.set(childId, { projectId, conversation: session.conversation, path: value.path });
      session.ready = undefined;
      return { sessionId: childId, parentSessionId };
    },

    async send(projectId, { conversation, key, turnId, text: promptText, images, skillIds, meta } = {}) {
      if (typeof promptText !== 'string' || promptText.length > 200000) {
        throw failure('OFFICIAL_AGENT_INPUT', 'bad prompt', {
          location: 'src/native/dsh-native-agent-service.mjs:send',
          projectId,
          reason: typeof promptText !== 'string' ? 'prompt text must be string' : 'prompt exceeds 200000 chars',
        });
      }
      const projectState = projectStateOf(projectId);
      const session = await ensure(projectId, conversation);
      let local = [];
      try { local = await creationReferences?.(projectId) ?? []; }
      catch { void log?.('creation-references-unavailable', { projectId }); }
      const skillContext = await selectedSkillContext(projectState.projectPath, skillIds, undefined, local);
      let templateContext = '';
      try { templateContext = await templateReference?.(projectState.projectPath, projectId) ?? ''; }
      catch { void log?.('template-reference-unavailable', { projectId }); }
      // Creation/resume notifications are opportunistic (not all scopes expose them
      // to the Host listener). Ensure registration for ordinary prompts as well.
      let live = ctx.agents?.get?.(session.sessionId);
      if (!live && typeof ctx.sessionController.resolveAgent === 'function') {
        const resolved = await ctx.sessionController.resolveAgent(session.sessionId);
        live = ctx.agents?.get?.(session.sessionId) ?? resolved?.agent;
      }
      registerWorkModeContext(live);
      if (!workModeContexts.has(live)) {
        if (skillContext) throw failure('OFFICIAL_SKILL_UNAVAILABLE', 'Session skill context unavailable');
        void log?.('native-work-mode-context-unavailable', { projectId, conversation: session.conversation, sessionId: session.sessionId });
      }
      if (session.inflight) {
        throw failure('OFFICIAL_AGENT_BUSY', 'a turn is already running', {
          location: 'src/native/dsh-native-agent-service.mjs:send',
          projectId,
          conversation: session.conversation,
          sessionId: session.sessionId,
        });
      }

      session.key = text(key) ? key : session.key;
      session.lastUsed = Date.now();
      session.turnStats = { deltas: 0, seals: 0, syncs: 0, textCommits: 0 };

      const content = [];
      for (const image of (Array.isArray(images) ? images : []).slice(0, 8)) {
        if (text(image?.data) && text(image?.mediaType) && image.mediaType.startsWith('image/')) {
          content.push({ type: 'image', mediaType: image.mediaType, data: image.data, ...(text(image.name) ? { name: image.name } : {}) });
        }
      }
      // The film preset reads live mode via no996_mode; never put it in user history.
      if (promptText.trim()) content.push({ type: 'text', text: promptText });
      if (content.length === 0) throw failure('OFFICIAL_AGENT_INPUT', 'empty prompt');

      // Only a narrowly recognized, explicit request can initialize Auto's
      // phase before the first model step; manual modes always win. A phase is
      // not export or batch authorization and does not change either gate.
      prepareAutoWorkMode(projectId, session, promptText);
      ensureFollow(projectState, session);
      if (typeof beforeSend === 'function') {
        await beforeSend({ projectId, conversation: session.conversation, session }).catch(() => {});
      }
      const requestId = randomUUID();
      const turnDone = new Promise((resolve, reject) => {
        // The key and the page's turn meta ride with the turn: a page reloaded
        // mid-turn asks for it back and must get the same key its events carry.
        session.inflight = { turnId, cancelled: false, resolve, reject, skillContext, templateContext, key: session.key ?? null, meta: turnMeta(meta, session, projectId, turnId), startedAt: Date.now() };
      });

      try {
        void log?.('native-prompt-start', { projectId, conversation: session.conversation, sessionId: session.sessionId });
        if (session.child) {
          // A work's child session is reached through the subagent service; the
          // Session controller owns only ordinary Sessions.
          const subagents = ctx.get?.('subagents');
          if (!subagents || typeof subagents.prompt !== 'function') {
            throw failure('OFFICIAL_AGENT_UNAVAILABLE', 'the child session of this work cannot be reached');
          }
          await subagents.prompt(
            { requestId, childSessionId: session.sessionId, delivery: 'queue', content },
            new AbortController().signal,
          );
        } else {
          await ctx.sessionController.prompt(
            { requestId, sessionId: session.sessionId, mode: 'queue', content },
            new AbortController().signal,
          );
        }
        const outcome = await turnDone;
        const stopReason = outcome?.stopReason === 'cancelled' ? 'cancelled' : 'end_turn';
        void log?.('native-prompt-done', { projectId, conversation: session.conversation, stopReason, deltas: session.turnStats.deltas, textCommits: session.turnStats.textCommits });
        if (await emit(projectId, { key: session.key, kind: 'done', turnId, ok: true, stopReason }) === false) {
          throw failure('OFFICIAL_AGENT_STREAM_LOST', 'no live event stream accepted the terminal event');
        }
        return { ok: true, stopReason };
      } catch (error) {
        session.inflight = undefined;
        if (error?.code === 'OFFICIAL_AGENT_STREAM_LOST') throw error;
        const reason = String(error?.code ?? error?.message ?? error).slice(0, 300);
        void log?.('native-prompt-failed', { projectId, reason: reason.slice(0, 120) });
        diag?.error?.({
          layer: 'native-agent',
          code: typeof error?.code === 'string' ? error.code : 'NATIVE_PROMPT_FAILED',
          projectId,
          conversation: session.conversation,
          sessionId: session.sessionId,
          location: 'src/native/dsh-native-agent-service.mjs:send',
          summary: `发送消息失败：${reason.slice(0, 180)}`,
          detail: {
            reason,
            model: session.model ? `${session.model.provider}/${session.model.model}` : null,
            effort: session.reasoningEffort ?? null,
            turnStats: session.turnStats,
          },
        });
        // Turn/model failures (e.g. 429 rate limit, cooldown) are surfaced inside
        // the chat transcript via `done: { ok: false, error }` — returning cleanly
        // avoids a redundant HTTP 503 global error banner at the bottom of the screen.
        await emit(projectId, { key: session.key, kind: 'done', turnId, ok: false, error: reason }).catch(() => {});
        return { ok: false, error: reason };
      }
    },

    async cancel(projectId, conversation) {
      const projectState = projects.get(projectId);
      const session = projectState ? sessionStateOf(projectState, conversation) : undefined;
      if (!projectState || !session || !session.sessionId || !session.inflight) throw failure('OFFICIAL_AGENT_NOT_RUNNING');
      const inflight = session.inflight;
      inflight.cancelled = true;
      let reached = true;
      try {
        if (session.child) {
          const subagents = ctx.get?.('subagents');
          if (subagents && typeof subagents.interrupt === 'function') {
            await subagents.interrupt({ childSessionId: session.sessionId });
          }
        } else {
          await ctx.sessionController.cancel({ sessionId: session.sessionId });
        }
      } catch {
        /* the turn may already be over: the chat still must stop waiting on it */
        reached = false;
      }
      /*
       * A session that does not report its abort keeps the chat on "正在处理" and makes the next message wait on a turn
       * that is gone (the same turn then never settles). Give DSH a moment to say it stopped, then settle it here: the
       * page returns to ready, and the next message is a new turn.
       */
      // A child session reports its stop through the subagent seam we just called;
      // waiting on the ordinary-session grace period would keep the work spinning.
      if (session.child && reached) {
        settleTurn(projectId, session, { ok: true, stopReason: 'cancelled' });
        return { ok: true };
      }
      if (!inflight.cancelTimer) {
        inflight.cancelTimer = setTimeout(() => {
          if (session.inflight !== inflight) return;
          void log?.('native-cancel-timeout', {
            projectId,
            conversation: session.conversation,
            sessionId: session.sessionId,
            reached,
          });
          settleTurn(projectId, session, { ok: true, stopReason: 'cancelled' });
        }, CANCEL_SETTLE_MS);
      }
      return { ok: true };
    },

    async modelCatalog(projectId, conversation, modelValue) {
      const session = await peekSession(projectId, conversation);
      if (!session.model || session.modelSource === 'default' || session.modelSource === 'catalog') {
        await adoptDefaultSelection(projectId, session, { persist: false, force: true });
      }
      const catalog = await ctx.sessionController.modelCatalog();
      if (!catalog || !Array.isArray(catalog.groups) || catalog.groups.length === 0) {
        throw failure('OFFICIAL_AGENT_MODEL_UNAVAILABLE', 'no models advertised');
      }
      if (session.key && session.model?.provider === 'no996') void syncUsage(projectId, session);
      const override = decodeModelValue(modelValue);
      if (override && catalog.groups.some(g => g.id === override.provider && g.models?.some(m => m.id === override.model))) {
        return { ...catalog, default: override };
      }
      // Prefer this conversation's selection so the menu currentValue matches the
      // Session, not the Host-wide default.
      if (session.model?.provider && session.model?.model) {
        return { ...catalog, default: { provider: session.model.provider, model: session.model.model } };
      }
      return catalog;
    },

    async refreshDefaultModels() {
      for (const [projectId, projectState] of projects.entries()) {
        for (const session of projectState.sessions.values()) {
          if (session.modelSource !== 'selected' && session.modelSource !== 'store') {
            await adoptDefaultSelection(projectId, session, { persist: false, force: true });
          }
        }
      }
    },

    async selectModel(projectId, selection, conversation) {
      const session = await peekSession(projectId, conversation);
      const provider = selection?.provider;
      const modelId = selection?.model;
      if (!text(provider) || !text(modelId)) {
        throw failure('OFFICIAL_AGENT_INPUT', 'invalid model', {
          location: 'src/native/dsh-native-agent-service.mjs:selectModel',
          projectId,
          conversation: session.conversation,
          reason: 'provider or modelId is empty',
        });
      }
      const catalog = await ctx.sessionController.modelCatalog();
      const group = catalog?.groups?.find(g => g.id === provider);
      let model = group?.models?.find(m => m.id === modelId);
      if (!model?.reasoning || !Array.isArray(model.reasoning.efforts) || model.reasoning.efforts.length === 0) {
        const resolved = await resolveModelMeta(provider, modelId);
        if (resolved?.reasoning && Array.isArray(resolved.reasoning.efforts) && resolved.reasoning.efforts.length > 0) {
          model = { ...(model ?? { id: modelId, name: resolved.name ?? modelId }), reasoning: resolved.reasoning };
        }
      }
      const allowed = effortIdsOf(model);
      const catalogDefault = allowed.includes(model?.reasoning?.defaultEffort) ? model.reasoning.defaultEffort : undefined;
      const effort = session.followEffort === true ? undefined
        : allowed.includes(session.reasoningEffort) ? session.reasoningEffort
        : preferredEffort(allowed) ?? catalogDefault;
      const requested = { provider, model: modelId, ...(text(effort) ? { reasoningEffort: effort } : {}) };
      const applied = text(session.sessionId)
        ? await ctx.sessionController.selectModel({ sessionId: session.sessionId, ...requested })
        : undefined;
      applySelection(session, applied?.selected ?? requested, 'selected');
      persistSelection(projectId, session);
      if (session.key) void syncUsage(projectId, session);
      void log?.('native-select-model', {
        projectId,
        conversation: session.conversation,
        model: `${provider}/${modelId}`,
        effort: session.reasoningEffort ?? null,
        efforts: allowed,
      });
      return { ok: true };
    },

    async thinkingOption(projectId, conversation, modelValue) {
      const session = await peekSession(projectId, conversation);
      const override = decodeModelValue(modelValue);
      const { model } = await resolveModelEntry(session, override);
      const isPreview = Boolean(override && (override.provider !== session?.model?.provider || override.model !== session?.model?.model));
      return buildThinkingOption(session, model, { isPreview });
    },

    async selectThinking(projectId, value, conversation) {
      const session = await peekSession(projectId, conversation);
      if (!text(value)) {
        throw failure('OFFICIAL_AGENT_INPUT', 'invalid thinking effort', {
          location: 'src/native/dsh-native-agent-service.mjs:selectThinking',
          projectId,
          conversation: session.conversation,
          sessionId: session.sessionId,
          model: session.model ? `${session.model.provider}/${session.model.model}` : null,
          requestedValue: value ?? null,
          reason: 'empty thinking effort value',
        });
      }
      const { target, model } = await resolveModelEntry(session);
      if (!text(target?.provider) || !text(target?.model)) {
        throw failure('OFFICIAL_AGENT_MODEL_UNAVAILABLE', 'no active model', {
          location: 'src/native/dsh-native-agent-service.mjs:selectThinking',
          projectId,
          conversation: session.conversation,
          requestedValue: value,
          reason: 'no active model in session or catalog',
        });
      }
      const allowed = effortIdsOf(model);
      // Refuse inventing a tier the model did not advertise.
      const useDefault = value === '__no996_default__';
      if (!allowed.length || (!useDefault && !allowed.includes(value))) {
        throw failure('OFFICIAL_AGENT_INPUT', `thinking effort not supported: ${value}`, {
          location: 'src/native/dsh-native-agent-service.mjs:selectThinking',
          projectId,
          conversation: session.conversation,
          sessionId: session.sessionId,
          model: `${target.provider}/${target.model}`,
          modelSource: session.modelSource ?? null,
          requestedValue: value,
          allowedValues: allowed,
          reason: `thinking effort '${value}' not in model allowed list [${allowed.join(', ')}]`,
        });
      }
      const requested = { provider: target.provider, model: target.model, ...(useDefault ? {} : { reasoningEffort: value }) };
      const applied = text(session.sessionId)
        ? await ctx.sessionController.selectModel({ sessionId: session.sessionId, ...requested })
        : undefined;
      applySelection(session, applied?.selected ?? requested, 'selected');
      // "Default" here means "whatever the service decides", so it must survive
      // a later model switch; it is not the same state as never having chosen.
      session.followEffort = useDefault;
      persistSelection(projectId, session);
      void log?.('native-select-thinking', {
        projectId,
        conversation: session.conversation,
        model: `${target.provider}/${target.model}`,
        effort: value,
        efforts: allowed,
      });
      return { ok: true };
    },

    /**
     * Bind the page's agent key and push current context usage before the first
     * prompt. Existing stored sessions are resumed; blank conversations stay in
     * memory until the first prompt so opening a panel never creates ghost sessions.
     */
    /**
     * Read-only: is this conversation's turn still running, and what did the last one
     * end with? A page whose stream dropped asks this instead of leaving the answer
     * shimmering as "still working" or inventing a success it never saw.
     */
    turnState(projectId, { conversation = '', turnId } = {}) {
      if (closed) return { known: false, active: false };
      const projectState = projects.get(projectId);
      const session = projectState ? projectState.sessions.get(conversation) : undefined;
      if (!session) return { known: false, active: false };
      const active = Boolean(session.inflight);
      const settled = session.lastSettled ?? null;
      return {
        known: true,
        active,
        turnId: session.inflight?.turnId ?? null,
        lastSettled: settled && (turnId === undefined || settled.turnId === turnId) ? settled : null,
      };
    },

    async attach(projectId, conversation, { key } = {}) {
      if (closed) throw failure('OFFICIAL_AGENT_CLOSED');
      const projectState = projectStateOf(projectId);
      const session = sessionStateOf(projectState, conversation);
      const project = await verifier(projectId);
      if (!project || !text(project.path)) throw failure('OFFICIAL_AGENT_UNAVAILABLE', 'project has no folder');
      projectState.projectPath = project.path;

      const known = (typeof store.getSession === 'function' ? store.getSession(projectId, session.conversation) : undefined)
        ?? (session.conversation === '' ? store.get(projectId) : undefined);

      if (known?.sessionId && await sessionExists(known.sessionId)) {
        try { await ensure(projectId, conversation); }
        catch (error) {
          if (error?.code !== 'OFFICIAL_AGENT_PROJECT_FOLDER_CHANGED') throw error;
          // History belongs to the same id. Browsing it does not grant the old
          // native Session access to the new folder; send still verifies its cwd.
          if (text(key)) session.key = key;
          return { ok: true, sessionId: known.sessionId, resumed: true, key: session.key ?? null, activeTurn: null };
        }
        // A turn still running keeps its key: a reloaded page must receive the same
        // events it would have received before, and must not mint a key nobody
        // publishes under. The next send binds the page's fresh key.
        if (session.inflight?.key) session.key = session.inflight.key;
        else if (text(key)) session.key = key;
        await hydrateSelection(projectId, session);
        await syncUsage(projectId, session);
      } else {
        if (text(key)) session.key = key;
        const pendingSelection = known?.selection
          ?? (typeof store.getSelection === 'function' ? store.getSelection(projectId, session.conversation) : undefined);
        if (!session.model && pendingSelection) applySelection(session, pendingSelection, 'store');
        if (!session.model) await adoptDefaultSelection(projectId, session, { persist: false });
        if (!session.model) {
          try {
            const catalog = await ctx.sessionController.modelCatalog?.();
            if (catalog?.default && text(catalog.default.provider) && text(catalog.default.model)) {
              applySelection(session, catalog.default, 'catalog');
            }
          } catch { /* catalog optional */ }
        }
        await syncUsage(projectId, session);
      }

      // Always re-emit under the page key: an earlier follow snapshot may have
      // published usage under the placeholder `dsh-native` key.
      if (session.lastUsage) replayUsage(projectId, session);
      const workMode = emitWorkMode(projectId, session);
      // EventSource can finish "ready" a tick after the first write; one delayed
      // replay covers that race without waiting on the first user prompt.
      const replayKey = session.key;
      const replayProjectId = projectId;
      setTimeout(() => {
        const currentProject = projects.get(replayProjectId);
        const current = currentProject ? sessionStateOf(currentProject, session.conversation) : undefined;
        if (current && current.key === replayKey) {
          if (current.lastUsage) replayUsage(replayProjectId, current);
          emitWorkMode(replayProjectId, current);
        }
      }, 120).unref?.();
      void log?.('native-attach', {
        projectId,
        conversation: session.conversation,
        key: session.key ?? null,
        sessionId: session.sessionId ?? null,
        model: session.model ? `${session.model.provider}/${session.model.model}` : null,
        effort: session.reasoningEffort ?? null,
        modelSource: session.modelSource ?? null,
        usage: session.lastUsage ? { used: session.lastUsage.used, size: session.lastUsage.size } : null,
        workMode,
      });
      return {
        ok: true,
        sessionId: session.sessionId ?? null,
        resumed: session.reopened === true,
        key: session.key ?? null,
        // A reloaded page adopts this instead of sending again: the turn is still
        // running in this Host, so a new prompt would only be answered OFFICIAL_AGENT_BUSY.
        activeTurn: session.inflight
          ? {
            turnId: session.inflight.turnId ?? null,
            key: session.key ?? null,
            startedAt: session.inflight.startedAt ?? null,
            sessionId: session.sessionId ?? null,
          }
          : null,
        model: session.model ? `${session.model.provider}/${session.model.model}` : null,
        effort: session.reasoningEffort ?? null,
        modelSource: session.modelSource ?? null,
        usage: session.lastUsage ? { used: session.lastUsage.used, size: session.lastUsage.size } : null,
        workMode,
      };
    },

    getWorkMode(projectId, conversation) {
      if (closed) throw failure('OFFICIAL_AGENT_CLOSED');
      const projectState = projectStateOf(projectId);
      const session = sessionStateOf(projectState, conversation);
      return readWorkMode(projectId, session);
    },

    setWorkMode(projectId, conversation, next = {}) {
      if (closed) throw failure('OFFICIAL_AGENT_CLOSED');
      const projectState = projectStateOf(projectId);
      const session = sessionStateOf(projectState, conversation);
      return applyWorkMode(projectId, session, next);
    },

    activeToolTurn(agent) {
      const sid = agent?.session?.id;
      if (closed || !sessionProjects.has(sid) || ctx.agents?.get?.(sid) !== agent) return undefined;
      const hit = sessionById(sid);
      const turn = hit?.session.inflight;
      if (!turn || turn.cancelled || !text(turn.key)) return undefined;
      return { token: turn, projectId: hit.projectState.projectId, conversation: hit.session.conversation, key: turn.key, agentId: sid };
    },

    answerPermission(projectId, { key, requestId, optionId } = {}) {
      const project = projects.get(projectId);
      const session = project && [...project.sessions.values()].find(value => value.inflight?.key === key && !value.inflight.cancelled);
      if (closed || !session?.sessionId) return { ok: false };
      return { ok: approvals?.answer({ projectId, key, agentId: session.sessionId, requestId, optionId }) === true };
    },

    /**
     * Turns this project is still running, in the shape the page uses to put one
     * back after a reload. Only the terminal event and the events after this point
     * are live; the page already saved what it saw before reloading.
     */
    running(projectId) {
      if (closed) return [];
      const projectState = projects.get(projectId);
      if (!projectState) return [];
      const out = [];
      for (const session of projectState.sessions.values()) {
        const inflight = session.inflight;
        if (!inflight?.meta) continue;
        out.push({
          key: inflight.key ?? session.key ?? null,
          agent: inflight.meta.agent,
          cwd: projectState.projectPath ?? '',
          meta: inflight.meta,
          done: null,
          events: [],
        });
      }
      return out;
    },

    async resetConversation(projectId, conversation) {
      const projectState = projects.get(projectId);
      const session = projectState?.sessions.get(conversation);
      if (!session) return { ok: true };
      projectState.sessions.delete(conversation);
      stopFollow(session);
      if (session.sessionId) sessionProjects.delete(session.sessionId);
      if (session.inflight) settleTurn(projectId, session, { ok: true, stopReason: 'cancelled' });
      return { ok: true };
    },

    async reset(projectId) {
      const projectState = projects.get(projectId);
      if (!projectState) return { ok: true };
      projects.delete(projectId);
      for (const session of projectState.sessions.values()) {
        stopFollow(session);
        if (session.sessionId) sessionProjects.delete(session.sessionId);
        if (session.inflight) settleTurn(projectId, session, { ok: true, stopReason: 'cancelled' });
      }
      return { ok: true };
    },

    activeKey(projectId, conversation) {
      const projectState = projects.get(projectId);
      if (!projectState) return null;
      return sessionStateOf(projectState, conversation).key ?? null;
    },

    diagnose(projectId, conversation) {
      const projectState = projects.get(projectId);
      const session = projectState ? sessionStateOf(projectState, conversation) : undefined;
      let thinking = null;
      try {
        // Best-effort snapshot of what the menu would show right now (sync path:
        // diagnose must stay fast and never open a Session).
        if (session?.model) {
          thinking = {
            model: `${session.model.provider}/${session.model.model}`,
            effort: session.reasoningEffort ?? null,
            modelSource: session.modelSource ?? null,
          };
        }
      } catch { /* diagnose stays partial */ }
      return {
        driver: 'native',
        agentPreset,
        sessionId: session?.sessionId ?? null,
        key: session?.key ?? null,
        inflight: Boolean(session?.inflight),
        model: session?.model ? `${session.model.provider}/${session.model.model}` : null,
        effort: session?.reasoningEffort ?? null,
        modelSource: session?.modelSource ?? null,
        usage: session?.lastUsage
          ? { used: session.lastUsage.used, size: session.lastUsage.size, key: session.key ?? null }
          : null,
        thinking,
        stream: {
          connected: Boolean(session?.followPromise),
          deltas: session?.turnStats?.deltas ?? 0,
          seals: session?.turnStats?.seals ?? 0,
          syncs: session?.turnStats?.syncs ?? 0,
          textCommits: session?.turnStats?.textCommits ?? 0,
        },
        sessions: projectState ? [...projectState.sessions.values()].map(item => ({
          conversation: item.conversation,
          sessionId: item.sessionId ?? null,
          resumed: item.reopened === true,
          inflight: Boolean(item.inflight),
          model: item.model ? `${item.model.provider}/${item.model.model}` : null,
          effort: item.reasoningEffort ?? null,
          modelSource: item.modelSource ?? null,
          usage: item.lastUsage ? { used: item.lastUsage.used, size: item.lastUsage.size } : null,
          lastUsed: item.lastUsed,
        })) : [],
      };
    },

    sessionState(projectId, conversation) {
      const projectState = projects.get(projectId);
      if (!projectState) return undefined;
      const session = sessionStateOf(projectState, conversation);
      if (!session.sessionId) return undefined;
      const snapshot = this.diagnose(projectId, conversation);
      return {
        sessionId: session.sessionId,
        resumed: session.reopened === true,
        model: snapshot.model,
        effort: snapshot.effort,
        modelSource: snapshot.modelSource,
        usage: snapshot.usage,
        key: snapshot.key,
      };
    },

    async close() {
      closed = true;
      offError?.();
      offStatus?.();
      offAgentCreated?.();
      offClaimed?.();
      offAgentDisposed?.();
      for (const dispose of questionHints.values()) dispose();
      questionHints.clear();
      for (const dispose of workModeContexts.values()) dispose?.();
      workModeContexts.clear();
      const pending = [];
      for (const projectState of projects.values()) {
        for (const session of projectState.sessions.values()) {
          const follow = session.followPromise;
          stopFollow(session);
          if (follow) pending.push(follow.catch(() => {}));
        }
      }
      projects.clear();
      sessionProjects.clear();
      if (pending.length) await Promise.all(pending);
    },
  });
}
