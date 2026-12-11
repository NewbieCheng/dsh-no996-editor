import { officialModelOptions } from './official-model-catalog.mjs';
import { EFFECTIVE_PHASES, WORK_MODES } from '../native/work-mode.mjs';

const PROJECT_ID = /^[A-Za-z0-9_-]{6,40}$/;
const failure = () => Object.assign(new Error('OpenFilm chat request is invalid or unavailable'), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
// A deliberate, user-actionable state. It carries no path, credential or history,
// so it is the one error this dispatcher may relay instead of the fixed message.
const archivedFailure = () => Object.assign(new Error('This conversation is archived. Restore it in DSH or the video panel before continuing.'), { code: 'OFFICIAL_CHAT_ARCHIVED' });
const exact = (value, keys, optional = []) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length <= keys.length + optional.length &&
  keys.every(key => Object.hasOwn(value, key)) &&
  Object.keys(value).every(key => keys.includes(key) || optional.includes(key));
/** The conversation a call is about; '' is the project's default conversation. */
const conversationOf = payload => (typeof payload?.conversation === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(payload.conversation) ? payload.conversation : '');

/** Host-only dispatcher. The caller must authenticate the peer and origin and
 * supply a store whose verifier checks each project against the active Studio.
 * This is not a network endpoint; it never accepts filesystem paths or session
 * identities from the caller. Errors are deliberately not serialized here.
 *
 * Archive state comes from the Host's single Workspace-view subscription
 * (`options.state`), never from renderer input: an archived project's history
 * is withheld and its writes are refused, but nothing is deleted.
 */
export function createOfficialChatRpc(store, agent, options = {}) {
  if (!store || typeof store.load !== 'function' || typeof store.saveSessions !== 'function' || typeof store.saveTurn !== 'function') throw new TypeError('Official chat store is required');
  const state = typeof options.state === 'function' ? options.state : null;
  const archive = typeof options.archive === 'function' ? options.archive : null;
  const unarchive = typeof options.unarchive === 'function' ? options.unarchive : null;
  // A turn's own log, as the panel's trace tab reads it. Absent when the Host
  // keeps no such record: the channel then stays refused, as before.
  const turnLog = typeof options.turnLog === 'function' ? options.turnLog : null;
  // Which openers a fresh conversation offers. The Host decides from project
  // facts; the page owns the words. Absent means the surface is simply not
  // offered, never a guessed set.
  const starters = typeof options.starters === 'function' ? options.starters : null;
  // Optional adapter for the same work-mode store when the chat agent adapter is absent.
  const workMode = options.workMode && typeof options.workMode === 'object' ? options.workMode : null;
  /* 列表类变更后通知两侧：归档/恢复/保存会话清单都会改变"另一侧该看到什么"。
     通知失败不能让这次操作失败——状态已经写下去了。 */
  const changed = typeof options.changed === 'function' ? options.changed : null;
  const announce = async (projectId, reason) => { try { await changed?.(projectId, reason); } catch { /* 只是通知 */ } };
  const inspect = async projectId => {
    if (!state) return { archived: false, available: false };
    const value = await state(projectId);
    if (!value || typeof value !== 'object') throw failure();
    return { archived: value.archived === true, available: value.available !== false, ...(typeof value.sessionId === 'string' ? { sessionId: value.sessionId } : {}) };
  };
  return async (channel, payload) => {
    try {
      if (!payload || typeof payload.projectId !== 'string' || !PROJECT_ID.test(payload.projectId)) throw failure();
      if (channel === 'chat:archive-state' && exact(payload, ['projectId'])) return await inspect(payload.projectId);
      // Cover handoff authorizes only; it neither creates a session nor sends a prompt.
      if (channel === 'cover:authorize-draft' && exact(payload, ['projectId', 'conversation', 'requestId'])) {
        if (typeof payload.conversation !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(payload.conversation) ||
            typeof payload.requestId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(payload.requestId) ||
            typeof options.hasExactSession !== 'function' || !state) throw failure();
        const [loaded, current] = await Promise.all([store.load(payload.projectId), inspect(payload.projectId)]);
        const matches = Array.isArray(loaded?.sessions) && loaded.sessions.some(row => row?.id === payload.conversation && row.archived !== true);
        if (loaded.last !== payload.conversation) throw Object.assign(new Error('OFFICIAL_CHAT_COVER_CONTEXT_CHANGED'), { code: 'OFFICIAL_CHAT_COVER_CONTEXT_CHANGED' });
        if (!current.available || current.archived || !matches ||
            options.hasExactSession(payload.projectId, payload.conversation) !== true) {
          throw Object.assign(new Error('OFFICIAL_CHAT_COVER_SESSION_UNAVAILABLE'), { code: 'OFFICIAL_CHAT_COVER_SESSION_UNAVAILABLE' });
        }
        return { ok: true, requestId: payload.requestId };
      }
      // The panel's trace tab asks for a turn's log: one event per line, with what
      // the turn called. Without this the tab exists but can never show anything.
      if (channel === 'chat:log' && exact(payload, ['projectId', 'turnId'])) {
        if (!turnLog) throw failure();
        if (typeof payload.turnId !== 'string' || !payload.turnId || payload.turnId.length > 120) throw failure();
        const log = await turnLog(payload.projectId, payload.turnId);
        if (log === null || log === undefined) return null;
        if (typeof log !== 'object' || !Array.isArray(log.events)) throw failure();
        return log;
      }
      if (channel === 'chat:starters' && exact(payload, ['projectId'])) {
        if (!starters) throw failure();
        const ids = await starters(payload.projectId);
        if (!Array.isArray(ids) || ids.length === 0 || ids.length > 5 || ids.some(id => typeof id !== 'string' || !/^[a-z][a-z0-9-]{2,63}$/.test(id))) throw failure();
        return { ids };
      }
      if (channel === 'chat:navigation' && exact(payload, ['projectId'])) {
        const current = await inspect(payload.projectId);
        if (current.archived) return { sessions: [], last: null, archived: true };
        const loaded = await store.load(payload.projectId);
        const sessions = loaded.sessions.filter(row => row.archived !== true && typeof row.title === 'string').slice(0, 500).map(row => ({
          id: row.id, title: row.title.slice(0, 200), pinned: row.pinned === true, unread: row.unread === true,
          ...(typeof row.updatedAt === 'string' && row.updatedAt.length <= 40 ? { updatedAt: row.updatedAt } : {}),
        }));
        return { sessions, last: sessions.some(row => row.id === loaded.last) ? loaded.last : null, archived: false };
      }
      if (channel === 'chat:load' && exact(payload, ['projectId'])) {
        const loaded = await store.load(payload.projectId);
        const current = await inspect(payload.projectId);
        // An archived conversation disappears from the surface, but the stored
        // record is untouched: restoring returns exactly what was there.
        return current.archived
          ? { sessions: [], last: null, turns: [], revision: loaded.revision, archived: true }
          : { ...loaded, archived: false };
      }
      if (channel === 'chat:archive' && exact(payload, ['projectId'])) {
        if (!archive) throw failure();
        await archive(payload.projectId);
        await announce(payload.projectId, 'archived');
        return await inspect(payload.projectId);
      }
      if (channel === 'chat:unarchive' && exact(payload, ['projectId'])) {
        if (!unarchive) throw failure();
        await unarchive(payload.projectId);
        await announce(payload.projectId, 'unarchived');
        return await inspect(payload.projectId);
      }
      if (channel === 'agent:models' && exact(payload, ['projectId'], ['conversation', 'model']) && typeof agent?.modelCatalog === 'function') {
        const model = typeof payload.model === 'string' && payload.model.length > 0 && payload.model.length <= 512 ? payload.model : undefined;
        return officialModelOptions(await agent.modelCatalog(payload.projectId, conversationOf(payload), model)).option;
      }
      if (channel === 'agent:select-model' && exact(payload, ['projectId', 'value'], ['conversation']) &&
          typeof payload.value === 'string' && typeof agent?.modelCatalog === 'function' && typeof agent?.selectModel === 'function') {
        const conversation = conversationOf(payload);
        const { choices } = officialModelOptions(await agent.modelCatalog(payload.projectId, conversation));
        const choice = choices.get(payload.value);
        if (!choice) {
          throw Object.assign(new Error('OFFICIAL_AGENT_INPUT'), {
            code: 'OFFICIAL_AGENT_INPUT',
            diag: {
              location: 'src/official/official-chat-rpc.mjs:agent:select-model',
              projectId: payload.projectId,
              conversation,
              requestedValue: payload.value.slice(0, 160),
              allowedCount: choices.size,
              reason: 'selected model choice not found in live catalog',
            },
          });
        }
        await agent.selectModel(payload.projectId, choice, conversation);
        return { ok: true };
      }
      // Thinking intensity: the option for the project's current model, and the
      // person's choice. Both are validated against the live catalog in the
      // Host; the page only names a value it was shown.
      //
      // The option list is a convenience — a menu that can also offer "auto" — so
      // a failure here must never fail the panel that asked for it. It used to
      // throw, the catch below turned that into OFFICIAL_CHAT_UNAVAILABLE, and the
      // person saw a red 503 toast for a menu nobody opened. Degrading to null
      // keeps the reason in the log and the panel usable.
      if (channel === 'agent:thinking' && exact(payload, ['projectId'], ['conversation', 'model'])) {
        if (typeof agent?.thinkingOption !== 'function') return null;
        try {
          const model = typeof payload.model === 'string' && payload.model.length > 0 && payload.model.length <= 512 ? payload.model : undefined;
          return await agent.thinkingOption(payload.projectId, conversationOf(payload), model);
        } catch (error) {
          const reason = String(error?.code ?? error?.message ?? error).slice(0, 120);
          if (typeof options.log === 'function') options.log('agent-thinking-unavailable', { reason });
          return null;
        }
      }

      if (channel === 'agent:select-thinking' && exact(payload, ['projectId', 'value'], ['conversation']) &&
          typeof payload.value === 'string' && typeof agent?.selectThinking === 'function') {
        return await agent.selectThinking(payload.projectId, payload.value, conversationOf(payload));
      }
      // Bind the page agent key and push context usage before the first prompt.
      // Without this the composer ring stays at 0% until a message is sent.
      if (channel === 'agent:attach' && exact(payload, ['projectId', 'key'], ['conversation']) &&
          typeof payload.key === 'string' && payload.key.length > 0 && payload.key.length <= 80 &&
          typeof agent?.attach === 'function') {
        return await agent.attach(payload.projectId, conversationOf(payload), { key: payload.key });
      }
      // Read-only reconciliation after a dropped stream: it never creates a Session
      // and never prompts, so a reconnect cannot start work.
      if (channel === 'agent:turn-state' && exact(payload, ['projectId'], ['conversation', 'key', 'turnId']) &&
          (payload.conversation === undefined || typeof payload.conversation === 'string') &&
          (payload.turnId === undefined || typeof payload.turnId === 'string') &&
          typeof agent?.turnState === 'function') {
        return await agent.turnState(payload.projectId, {
          conversation: typeof payload.conversation === 'string' ? payload.conversation : '',
          ...(typeof payload.turnId === 'string' ? { turnId: payload.turnId } : {}),
        });
      }
      if (channel === 'agent:mode' && exact(payload, ['projectId'], ['conversation'])) {
        if (typeof agent?.getWorkMode === 'function') return await agent.getWorkMode(payload.projectId, conversationOf(payload));
        if (typeof workMode?.get === 'function') return await workMode.get(payload.projectId, conversationOf(payload));
        throw failure();
      }
      if (channel === 'agent:mode-set') {
        if (!exact(payload, ['projectId'], ['conversation', 'mode', 'effective', 'autoExport', 'reason']) ||
            (payload.conversation !== undefined && payload.conversation !== '' && !conversationOf(payload)) ||
            (payload.mode !== undefined && !WORK_MODES.includes(payload.mode)) ||
            (payload.effective !== undefined && !EFFECTIVE_PHASES.includes(payload.effective)) ||
            (payload.autoExport !== undefined && typeof payload.autoExport !== 'boolean') ||
            (payload.mode === undefined && payload.effective === undefined && payload.autoExport === undefined)) {
          throw Object.assign(new Error('Invalid work mode'), { code: 'OFFICIAL_AGENT_INPUT' });
        }
        if (state) {
          const current = await inspect(payload.projectId);
          if (current.archived) throw archivedFailure();
          if (!current.available) throw failure();
        }
        const apply = typeof agent?.setWorkMode === 'function' ? agent.setWorkMode.bind(agent) : workMode?.set;
        if (typeof apply !== 'function') throw failure();
        return await apply(payload.projectId, conversationOf(payload), {
          ...(typeof payload.mode === 'string' ? { mode: payload.mode } : {}),
          ...(typeof payload.effective === 'string' ? { effective: payload.effective } : {}),
          ...(typeof payload.autoExport === 'boolean' ? { autoExport: payload.autoExport } : {}),
          ...(typeof payload.reason === 'string' ? { reason: payload.reason.slice(0, 160) } : {}),
        });
      }
      // One-shot permission answer from the panel. The Host resolves the owning
      // DSH agent from its own pending record; the page only names the question.
      if (channel === 'agent:answer-permission' && exact(payload, ['projectId', 'key', 'requestId', 'optionId']) &&
          typeof payload.key === 'string' && typeof payload.requestId === 'string' &&
          ['allow-once', 'reject-once'].includes(payload.optionId) &&
          typeof agent?.answerPermission === 'function') {
        return await agent.answerPermission(payload.projectId, { key: payload.key, requestId: payload.requestId, optionId: payload.optionId });
      }
      if (channel === 'chat:save-sessions' && exact(payload, ['projectId', 'sessions', 'last', 'expectedRevision'])) {
        // The Studio chat syncs its session list on every open; on the desktop
        // scheme the panel cannot learn the archive state, so refusing here only
        // paints a 503 over a conversation whose history is hidden anyway. Accept
        // the sync without writing. `chat:save-turn` stays refused: archived
        // messages never reach storage.
        if ((await inspect(payload.projectId)).archived) return { ok: true, revision: payload.expectedRevision };
        const revision = await store.saveSessions(payload.projectId, { sessions: payload.sessions, last: payload.last, expectedRevision: payload.expectedRevision });
        return { ok: true, revision };
      }
      if (channel === 'chat:save-turn' && exact(payload, ['projectId', 'turn', 'items', 'expectedRevision'])) {
        if ((await inspect(payload.projectId)).archived) throw archivedFailure();
        const revision = await store.saveTurn(payload.projectId, { turn: payload.turn, items: payload.items, expectedRevision: payload.expectedRevision });
        return { ok: true, revision };
      }
      throw failure();
    } catch (error) {
      // Storage failures and user-controlled data must never expose a path,
      // upstream key, history or stack to the renderer.
      if (error?.code === 'OFFICIAL_CHAT_ARCHIVED') throw error;
      // Our own codes name the cause without carrying a path or a stack, so they
      // are kept: collapsing them into OFFICIAL_CHAT_UNAVAILABLE is what made a
      // 503 unreadable in the first place.
      if (typeof error?.code === 'string' && /^OFFICIAL_(AGENT|CHAT)_[A-Z][A-Z_]{2,40}$/.test(error.code) &&
          error.code !== 'OFFICIAL_CHAT_UNAVAILABLE') {
        throw Object.assign(new Error(error.code), {
          code: error.code,
          ...(error?.diag && typeof error.diag === 'object' ? { diag: error.diag } : {}),
        });
      }
      throw Object.assign(failure(), {
        ...(error?.diag && typeof error.diag === 'object' ? { diag: error.diag } : {}),
        ...(typeof error?.message === 'string' && !error?.diag ? { diag: { reason: error.message.slice(0, 300), stack: typeof error?.stack === 'string' ? error.stack.split('\n').slice(0, 5).join('\n') : undefined } } : {}),
      });
    }
  };
}
