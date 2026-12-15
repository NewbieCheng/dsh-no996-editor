import { officialModelOptions } from './official-model-catalog.mjs';
import { EFFECTIVE_PHASES, WORK_MODES } from '../native/work-mode.mjs';

const PROJECT_ID = /^[A-Za-z0-9_-]{6,40}$/;
const failure = () => Object.assign(new Error('OpenFilm chat request is invalid or unavailable'), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
const exact = (value, keys, optional = []) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length <= keys.length + optional.length &&
  keys.every(key => Object.hasOwn(value, key)) &&
  Object.keys(value).every(key => keys.includes(key) || optional.includes(key));
// Invalid or absent identity never routes to a default session.
const conversationOf = payload => (typeof payload?.conversation === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(payload.conversation) ? payload.conversation : '');

/** Host-only dispatcher for project-verified native conversation operations. */
export function createOfficialChatRpc(store, agent, options = {}) {
  if (!store?.load) throw new TypeError('Native session gateway required');
  // A turn's own log, as the panel's trace tab reads it. Absent when the Host
  // keeps no such record: the channel then stays refused, as before.
  const turnLog = typeof options.turnLog === 'function' ? options.turnLog : null;
  // Which openers a fresh conversation offers. The Host decides from project
  // facts; the page owns the words. Absent means the surface is simply not
  // offered, never a guessed set.
  const starters = typeof options.starters === 'function' ? options.starters : null;
  // Optional adapter for the same work-mode store when the chat agent adapter is absent.
  const workMode = options.workMode && typeof options.workMode === 'object' ? options.workMode : null;
  const workTree = typeof options.workTree === 'function' ? options.workTree : null;
  const setDirector = typeof options.setDirector === 'function' ? options.setDirector : null;
  const workPreview = typeof options.workPreview === 'function' ? options.workPreview : null;
  const workEnter = typeof options.workEnter === 'function' ? options.workEnter : null;
  const collaboration = options.collaboration && typeof options.collaboration === 'object' ? options.collaboration : null;
  const batchControl = options.batchControl && typeof options.batchControl === 'object' ? options.batchControl : null;
  return async (channel, payload) => {
    try {
      if (!payload || typeof payload.projectId !== 'string' || !PROJECT_ID.test(payload.projectId)) throw failure();
      const { projectId, conversation, action, value } = payload;
      if (channel === 'chat:archive-state' && exact(payload, ['projectId'])) return { archived: false, available: false };
      if (['chat:load', 'chat:navigation'].includes(channel) && exact(payload, ['projectId'])) return await store.load(projectId);
      if (channel === 'chat:work-tree' && exact(payload, ['projectId'], ['cursor', 'limit', 'query'])) {
        if (!workTree) throw failure();
        return await workTree(projectId, {
          cursor: Number.isInteger(payload.cursor) && payload.cursor >= 0 ? payload.cursor : 0,
          limit: Number.isInteger(payload.limit) && payload.limit > 0 ? Math.min(100, payload.limit) : 50,
          query: typeof payload.query === 'string' ? payload.query : '',
        });
      }
      if (channel === 'chat:director-set' && exact(payload, ['projectId', 'sessionId'])) {
        if (!setDirector) throw failure();
        if (payload.sessionId !== null && (typeof payload.sessionId !== 'string' || !payload.sessionId.trim())) throw failure();
        return await setDirector(projectId, payload.sessionId);
      }
      if (channel === 'work:preview' && exact(payload, ['projectId', 'batchId', 'workId'], ['expectedRevision'])) {
        if (!workPreview) throw failure();
        if (typeof payload.batchId !== 'string' || !payload.batchId || typeof payload.workId !== 'string' || !payload.workId) throw failure();
        return await workPreview(projectId, payload.batchId, payload.workId, payload.expectedRevision);
      }
      if (channel === 'work:enter' && exact(payload, ['projectId', 'batchId', 'workId'], ['navigationEpoch', 'conversation'])) {
        if (!workEnter) throw failure();
        if (typeof payload.batchId !== 'string' || !payload.batchId || typeof payload.workId !== 'string' || !payload.workId) throw failure();
        if (payload.conversation !== undefined && (typeof payload.conversation !== 'string' || !payload.conversation)) throw failure();
        return await workEnter(projectId, payload.batchId, payload.workId, payload.navigationEpoch, payload.conversation);
      }
      if (channel === 'agent:collaboration' && exact(payload, ['projectId'], ['conversation'])) {
        if (!collaboration?.getState) throw failure();
        const conv = conversationOf(payload);
        if (conv && !conv.startsWith('draft-')) await store.resolve(projectId, conv, false).catch(() => null);
        return await collaboration.getState(projectId, conv);
      }
      if (channel === 'agent:team-set' && exact(payload, ['projectId', 'enabled'], ['conversation', 'operationId'])) {
        if (!collaboration?.setEnabled || typeof payload.enabled !== 'boolean') throw failure();
        const conv = conversationOf(payload);
        if (conv && !conv.startsWith('draft-')) await store.resolve(projectId, conv, false).catch(() => null);
        return await collaboration.setEnabled(projectId, conv, payload.enabled, typeof payload.operationId === 'string' ? payload.operationId : undefined);
      }
      if (channel === 'team:board' && exact(payload, ['projectId'], ['conversation'])) {
        if (!collaboration?.getBoard) throw failure();
        const conv = conversationOf(payload);
        if (conv && !conv.startsWith('draft-')) await store.resolve(projectId, conv, false).catch(() => null);
        return await collaboration.getBoard(projectId, conv);
      }
      if (channel === 'team:task-update' && exact(payload, ['projectId', 'taskId', 'expectedRevision', 'action'], ['conversation', 'owner', 'subject', 'description', 'blockedBy', 'writeScopes'])) {
        if (!collaboration?.updateTask) throw failure();
        const conv = conversationOf(payload);
        if (!conv || conv.startsWith('draft-')) throw failure();
        await store.resolve(projectId, conv, false);
        return await collaboration.updateTask(projectId, conv, payload);
      }
      if (channel === 'batch:stop-work' && exact(payload, ['projectId', 'batchId', 'workId'], ['conversation'])) {
        if (!batchControl?.stopWork) throw failure();
        return await batchControl.stopWork(projectId, payload.batchId, payload.workId, conversationOf(payload) || undefined);
      }
      if (channel === 'batch:stop-batch' && exact(payload, ['projectId', 'batchId'], ['conversation'])) {
        if (!batchControl?.stopBatch) throw failure();
        return await batchControl.stopBatch(projectId, payload.batchId, conversationOf(payload) || undefined);
      }
      if (channel === 'batch:retry-work' && exact(payload, ['projectId', 'batchId', 'workId'], ['conversation'])) {
        if (!batchControl?.retryWork) throw failure();
        return await batchControl.retryWork(projectId, payload.batchId, payload.workId, conversationOf(payload) || undefined);
      }
      if (channel === 'batch:reconcile' && exact(payload, ['projectId', 'batchId'], ['conversation'])) {
        if (!batchControl?.reconcileBatch) throw failure();
        return await batchControl.reconcileBatch(projectId, payload.batchId, conversationOf(payload) || undefined);
      }
      if (channel === 'chat:create' && exact(payload, ['projectId', 'draft'])) return await store.mutate(projectId, undefined, 'create', payload.draft);
      if (channel === 'chat:history' && exact(payload, ['projectId', 'conversation'], ['beforeSeq'])) return await store.history(projectId, conversation, payload.beforeSeq);
      if (channel === 'chat:mutate' && action !== 'create' && exact(payload, ['projectId', 'conversation', 'action'], ['value'])) return await store.mutate(projectId, conversation, action, value);
      if (channel.startsWith('agent:') && !['agent:answer-permission', 'agent:turn-state'].includes(channel)) {
        if (!conversationOf(payload)) throw failure();
        if (!conversation.startsWith('draft-')) await store.resolve(projectId, conversation, ['agent:mode-set', 'agent:select-model', 'agent:select-thinking'].includes(channel));
      }
      // Cover handoff authorizes only; it neither creates a session nor sends a prompt.
      if (channel === 'cover:authorize-draft' && exact(payload, ['projectId', 'conversation', 'requestId'])) {
        if (typeof payload.conversation !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(payload.conversation) ||
            typeof payload.requestId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(payload.requestId)) throw failure();
        await store.resolve(projectId, conversation, true);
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
        return await store.turnState(projectId, conversation, payload.turnId, await agent.turnState(projectId, payload));
      }
      if (channel === 'agent:mode' && exact(payload, ['projectId'], ['conversation'])) {
        if (typeof agent?.getWorkMode === 'function') return await agent.getWorkMode(payload.projectId, conversationOf(payload));
        if (typeof workMode?.get === 'function') return await workMode.get(payload.projectId, conversationOf(payload));
        throw failure();
      }
      if (channel === 'agent:mode-set') {
        if (!exact(payload, ['projectId'], ['conversation', 'choice', 'mode', 'autoExport', 'expectedRevision', 'operationId']) ||
            (payload.conversation !== undefined && payload.conversation !== '' && !conversationOf(payload)) ||
            (payload.choice !== undefined && !WORK_MODES.includes(payload.choice)) ||
            (payload.mode !== undefined && !WORK_MODES.includes(payload.mode)) ||
            (payload.autoExport !== undefined && typeof payload.autoExport !== 'boolean') ||
            (payload.expectedRevision !== undefined && typeof payload.expectedRevision !== 'string') ||
            (payload.operationId !== undefined && typeof payload.operationId !== 'string') ||
            (payload.choice === undefined && payload.mode === undefined && payload.autoExport === undefined)) {
          throw Object.assign(new Error('Invalid work mode'), { code: 'OFFICIAL_AGENT_INPUT' });
        }
        const apply = typeof agent?.setWorkMode === 'function' ? agent.setWorkMode.bind(agent) : workMode?.set;
        if (typeof apply !== 'function') throw failure();
        const choice = typeof payload.choice === 'string' ? payload.choice : (typeof payload.mode === 'string' ? payload.mode : undefined);
        return await apply(payload.projectId, conversationOf(payload), {
          ...(choice !== undefined ? { choice, mode: choice } : {}),
          ...(typeof payload.autoExport === 'boolean' ? { autoExport: payload.autoExport } : {}),
          ...(typeof payload.expectedRevision === 'string' ? { expectedRevision: payload.expectedRevision } : {}),
          ...(typeof payload.operationId === 'string' ? { operationId: payload.operationId } : {}),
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
      throw failure();
    } catch (error) {
      // Storage failures and user-controlled data must never expose a path,
      // upstream key, history or stack to the renderer.
      if (error?.code === 'OFFICIAL_CHAT_ARCHIVED') throw error;
      if (error?.code === 'MODE_REVISION_CONFLICT') {
        throw Object.assign(new Error('MODE_REVISION_CONFLICT'), {
          code: 'MODE_REVISION_CONFLICT',
          status: 409,
          latest: error.latest ?? null,
        });
      }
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
