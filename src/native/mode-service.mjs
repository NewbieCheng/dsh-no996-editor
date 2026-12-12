/**
 * Single authoritative Host service for film mode state (Protocol 2).
 *
 * Owns:
 * - Address resolution (`draft` | `bound` | `native` | `work`)
 * - Serialized writes per verified address
 * - Optimistic concurrency (`expectedRevision` -> 409 with latest view)
 * - Short-lived `operationId` deduplication (same payload -> replay result; different payload -> 400)
 * - Durable persistence of `{ choice, autoExport, revision, updatedAt, seq }` via `ctx.storageDomain.open`
 *   (in-memory only for drafts and tests without storageDomain).
 * - One-shot draft -> bound transfer on session creation (discarding late draft writes).
 */
import {
  FILM_PRESET,
  initialState,
  isValidChoice,
  normalizeState,
  presetOfAgent,
  transition,
  view,
} from './mode-policy.mjs';

const STORAGE_DOMAIN_NAME = 'no996_film_mode_v2';
const OP_CACHE_TTL_MS = 60_000;
const OP_CACHE_MAX = 64;

function addressKey(address) {
  if (!address || typeof address !== 'object') return '';
  if (address.kind === 'draft') return `draft:${address.projectId}:${address.draftId}`;
  if (address.kind === 'work') return `work:${address.parentSessionId}:${address.sessionId}`;
  if (address.kind === 'bound') return `session:${address.sessionId}`;
  if (address.kind === 'native') return `session:${address.sessionId}`;
  return '';
}

function stablePatchDigest(patch) {
  return JSON.stringify({
    choice: patch?.choice ?? null,
    autoExport: typeof patch?.autoExport === 'boolean' ? patch.autoExport : null,
  });
}

function makeError(code, message, extra = {}) {
  return Object.assign(new Error(message || code), { code, ...extra });
}

function createChoiceSchema() {
  const parse = (raw) => {
    const obj = raw && typeof raw === 'object' ? raw : {};
    const choice = isValidChoice(obj.choice) ? obj.choice : 'auto';
    const autoExport = obj.autoExport === true;
    const updatedAt = Number.isFinite(Number(obj.updatedAt)) && Number(obj.updatedAt) >= 0 ? Number(obj.updatedAt) : 0;
    const seq = Number.isInteger(obj.seq) && obj.seq >= 0 ? obj.seq : 0;
    const revision = typeof obj.revision === 'string' && obj.revision.startsWith('v2:') ? obj.revision : undefined;
    return { choice, autoExport, updatedAt, seq, ...(revision ? { revision } : {}) };
  };
  return {
    parse,
    safeParse: (raw) => ({ success: true, data: parse(raw) }),
    '~standard': {
      version: 1,
      vendor: 'no996-editor',
      validate: (raw) => ({ value: parse(raw) }),
    },
  };
}

export function createModeService({
  ctx,
  resolveBinding,
  workflowOf,
  onNotify,
  onTrace,
} = {}) {
  const states = new Map(); // addressKey -> normalized state
  const queues = new Map(); // addressKey -> Promise chain
  const opHistory = new Map(); // addressKey -> Map<operationId, { digest, result, at }>
  const transferredDrafts = new Set(); // draftKey -> already transferred to bound session

  let domain = null;
  let domainOpening = null;
  let closed = false;

  async function ensureDomain() {
    if (closed) return null;
    if (domain) return domain;
    const sd = ctx?.storageDomain ?? ctx?.get?.('storageDomain');
    if (typeof sd?.open !== 'function') return null;
    if (!domainOpening) {
      domainOpening = (async () => {
        try {
          const schema = createChoiceSchema();
          const opened = await sd.open({
            name: STORAGE_DOMAIN_NAME,
            version: 1,
            tables: {
              choices: {
                keyPath: 'key',
                schema: {
                  parse: (raw) => ({
                    key: typeof raw?.key === 'string' ? raw.key : '',
                    ...schema.parse(raw),
                  }),
                  '~standard': {
                    version: 1,
                    vendor: 'no996-editor',
                    validate: (raw) => ({
                      value: {
                        key: typeof raw?.key === 'string' ? raw.key : '',
                        ...schema.parse(raw),
                      },
                    }),
                  },
                },
              },
            },
          });
          if (closed) {
            try { await opened?.close?.(); } catch { /* ignore */ }
            return null;
          }
          domain = opened;
          return domain;
        } catch {
          return null;
        } finally {
          domainOpening = null;
        }
      })();
    }
    return domainOpening;
  }

  async function readPersisted(key) {
    const opened = await ensureDomain();
    const table = opened?.table?.('choices');
    if (!table || typeof table.get !== 'function') return undefined;
    try {
      const row = await table.get(key);
      if (!row || typeof row !== 'object') return undefined;
      return normalizeState({
        choice: row.choice,
        effective: row.choice === 'auto' ? 'chat' : row.choice,
        autoExport: row.autoExport === true,
        updatedAt: row.updatedAt,
        seq: row.seq,
        revision: row.revision,
      });
    } catch {
      return undefined;
    }
  }

  async function writePersisted(key, state) {
    const opened = await ensureDomain();
    const table = opened?.table?.('choices');
    if (!table || typeof table.put !== 'function') return;
    await table.put({
      key,
      choice: state.choice,
      autoExport: state.autoExport,
      revision: state.revision,
      updatedAt: state.updatedAt,
      seq: state.seq,
    });
  }

  function enqueue(key, fn) {
    const prev = queues.get(key) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const tail = next.then(() => {}, () => {}).finally(() => {
      if (queues.get(key) === tail) queues.delete(key);
    });
    queues.set(key, tail);
    return next;
  }

  function pruneOps(map, now) {
    for (const [id, entry] of map) {
      if (now - entry.at > OP_CACHE_TTL_MS) map.delete(id);
    }
    while (map.size > OP_CACHE_MAX) {
      const oldest = map.keys().next();
      if (oldest.done) break;
      map.delete(oldest.value);
    }
  }

  function resolveAddress(input = {}) {
    if (input.kind === 'draft' && input.projectId && input.draftId) {
      return { kind: 'draft', projectId: input.projectId, draftId: input.draftId };
    }
    if (input.kind === 'work' && input.projectId && input.sessionId && input.parentSessionId) {
      return {
        kind: 'work',
        projectId: input.projectId,
        conversation: input.conversation || input.sessionId,
        sessionId: input.sessionId,
        parentSessionId: input.parentSessionId,
      };
    }
    if (input.projectId && input.conversation) {
      if (String(input.conversation).startsWith('draft-')) {
        return { kind: 'draft', projectId: input.projectId, draftId: input.conversation };
      }
      const bound = typeof resolveBinding === 'function' ? resolveBinding(input) : null;
      if (bound?.kind === 'work') return bound;
      const sid = bound?.sessionId || input.sessionId || input.conversation;
      return {
        kind: 'bound',
        projectId: input.projectId,
        conversation: input.conversation,
        sessionId: sid,
      };
    }
    if (input.sessionId) {
      const bound = typeof resolveBinding === 'function' ? resolveBinding({ sessionId: input.sessionId }) : null;
      if (bound?.kind === 'work' || bound?.kind === 'bound') return bound;
      return { kind: 'native', sessionId: input.sessionId };
    }
    return null;
  }

  function presetForSession(sessionId) {
    if (!sessionId) return undefined;
    try {
      const agent = ctx?.agents?.get?.(sessionId);
      if (!agent) return undefined;
      return presetOfAgent(agent, ctx?.get?.('agentPresets') ?? ctx?.agentPresets);
    } catch {
      return undefined;
    }
  }

  function buildView(address, state, extra = {}) {
    const workflow = typeof workflowOf === 'function' ? workflowOf(address) : (extra.workflow ?? 'single');
    return view(state, address?.kind ?? 'native', {
      workflow,
      status: extra.status ?? (address?.kind === 'native' ? 'unbound' : 'ready'),
      applies: extra.applies ?? 'next-assembly',
    });
  }

  function getSync(input) {
    const address = resolveAddress(input);
    const key = addressKey(address);
    const state = (key && states.get(key)) || initialState();
    return buildView(address, state);
  }

  async function read(input) {
    if (closed) throw makeError('MODE_SERVICE_CLOSED', 'Mode service is closed');
    const address = resolveAddress(input);
    if (!address) throw makeError('INVALID_MODE_ADDRESS', 'Unable to resolve mode address');
    const key = addressKey(address);
    let state = states.get(key);
    if (!state) {
      if (address.kind !== 'draft') {
        const persisted = await readPersisted(key);
        state = persisted ?? initialState();
      } else {
        state = initialState();
      }
      if (!states.has(key)) states.set(key, state);
    }
    return buildView(address, states.get(key));
  }

  async function applyUserPatch(input, patch = {}, meta = {}) {
    if (closed) throw makeError('MODE_SERVICE_CLOSED', 'Mode service is closed');
    const address = resolveAddress(input);
    if (!address) throw makeError('INVALID_MODE_ADDRESS', 'Unable to resolve mode address');
    const key = addressKey(address);

    if (address.kind === 'draft' && transferredDrafts.has(key)) {
      throw makeError('DRAFT_ALREADY_TRANSFERRED', 'Draft has already been bound to a session');
    }

    // Reject client attempts to directly set effective phase or reason.
    if (patch.effective !== undefined || patch.reason !== undefined) {
      throw makeError('INVALID_MODE_PATCH', 'Clients cannot set effective phase or reason directly');
    }

    const choice = patch.choice ?? patch.mode;
    const autoExport = patch.autoExport;
    if (choice === undefined && typeof autoExport !== 'boolean') {
      throw makeError('INVALID_MODE_PATCH', 'Either choice or autoExport is required');
    }
    if (choice !== undefined && !isValidChoice(choice)) {
      throw makeError('INVALID_MODE_CHOICE', `Invalid mode choice: ${String(choice)}`);
    }

    // Native sessions must be verified as running the film preset.
    if (address.kind === 'native' && meta.verifyPreset !== false) {
      const preset = presetForSession(address.sessionId);
      if (preset !== FILM_PRESET) {
        onTrace?.('SCOPE_CHECK', {
          presetMatch: false,
          scopeKind: 'native',
          resultCode: 'FILM_PRESET_REQUIRED',
        });
        throw makeError('FILM_PRESET_REQUIRED', 'Session is not running the film preset', { status: 403 });
      }
    }

    const startedAt = Date.now();
    return enqueue(key, async () => {
      if (closed) throw makeError('MODE_SERVICE_CLOSED', 'Mode service is closed');
      if (address.kind === 'draft' && transferredDrafts.has(key)) {
        throw makeError('DRAFT_ALREADY_TRANSFERRED', 'Draft has already been bound to a session');
      }

      // Check operationId deduplication
      const operationId = typeof patch.operationId === 'string' && patch.operationId.trim()
        ? patch.operationId.trim().slice(0, 80)
        : '';
      const digest = stablePatchDigest({ choice, autoExport });
      if (operationId) {
        let map = opHistory.get(key);
        if (!map) { map = new Map(); opHistory.set(key, map); }
        pruneOps(map, Date.now());
        const existing = map.get(operationId);
        if (existing) {
          if (existing.digest !== digest) {
            throw makeError('OPERATION_ID_CONFLICT', 'operationId reused with different payload', { status: 400 });
          }
          return existing.result;
        }
      }

      let current = states.get(key);
      if (!current) {
        const persisted = address.kind === 'draft' ? undefined : await readPersisted(key);
        current = persisted ?? initialState();
        states.set(key, current);
      }

      if (typeof patch.expectedRevision === 'string' && patch.expectedRevision && patch.expectedRevision !== current.revision) {
        const latestView = buildView(address, current);
        onTrace?.('MODE_CHANGE', {
          source: meta.source || 'user',
          from: current.choice,
          to: choice ?? current.choice,
          revision: current.revision,
          applyStatus: 'conflict',
          durationMs: Date.now() - startedAt,
          resultCode: 'MODE_REVISION_CONFLICT',
        });
        throw makeError('MODE_REVISION_CONFLICT', 'Mode state changed concurrently', {
          status: 409,
          latest: latestView,
        });
      }

      const next = transition(current, {
        type: 'user_patch',
        ...(choice !== undefined ? { choice } : {}),
        ...(typeof autoExport === 'boolean' ? { autoExport } : {}),
      });

      // Commit to durable storage BEFORE updating memory or notifying subscribers.
      if (address.kind !== 'draft') {
        await writePersisted(key, next);
      }
      states.set(key, next);

      const nextView = buildView(address, next);
      const result = {
        ...nextView,
        ...(operationId ? { operationId } : {}),
      };
      if (operationId) {
        let map = opHistory.get(key);
        if (!map) { map = new Map(); opHistory.set(key, map); }
        map.set(operationId, { digest, result, at: Date.now() });
      }

      onTrace?.('MODE_CHANGE', {
        source: meta.source || 'user',
        from: current.choice,
        to: next.choice,
        revision: next.revision,
        applyStatus: 'committed',
        durationMs: Date.now() - startedAt,
        resultCode: 'OK',
      });
      try { onNotify?.(address, result); } catch { /* notification failure must not undo committed state */ }
      return result;
    });
  }

  async function setAgentPhase(input, { phase, reason = '', reasonCode = 'AGENT_PHASE_SET', type = 'agent_phase' } = {}) {
    if (closed) throw makeError('MODE_SERVICE_CLOSED', 'Mode service is closed');
    const address = resolveAddress(input);
    if (!address) throw makeError('INVALID_MODE_ADDRESS', 'Unable to resolve mode address');
    const key = addressKey(address);
    const startedAt = Date.now();

    return enqueue(key, async () => {
      if (closed) throw makeError('MODE_SERVICE_CLOSED', 'Mode service is closed');
      let current = states.get(key);
      if (!current) {
        const persisted = address.kind === 'draft' ? undefined : await readPersisted(key);
        current = persisted ?? initialState();
        states.set(key, current);
      }
      const next = transition(current, { type, phase, reason, reasonCode });
      // Auto effective phase is runtime-only (not persisted to choices table).
      states.set(key, next);
      const nextView = buildView(address, next);
      onTrace?.('MODE_CHANGE', {
        source: type === 'auto_hint' ? 'auto-hint' : 'agent-tool',
        from: current.effective,
        to: next.effective,
        revision: next.revision,
        applyStatus: 'committed',
        durationMs: Date.now() - startedAt,
        resultCode: 'OK',
      });
      try { onNotify?.(address, nextView); } catch { /* ignore */ }
      return nextView;
    });
  }

  async function resetAutoPhase(input) {
    if (closed) return undefined;
    const address = resolveAddress(input);
    if (!address) return undefined;
    const key = addressKey(address);
    return enqueue(key, async () => {
      const current = states.get(key);
      if (!current || current.choice !== 'auto' || current.effective === 'chat') {
        return current ? buildView(address, current) : undefined;
      }
      const next = transition(current, { type: 'reset_auto_phase' });
      states.set(key, next);
      const nextView = buildView(address, next);
      try { onNotify?.(address, nextView); } catch { /* ignore */ }
      return nextView;
    });
  }

  async function transferDraft(projectId, draftId, sessionId) {
    if (closed || !projectId || !draftId || !sessionId) return undefined;
    const draftAddr = { kind: 'draft', projectId, draftId };
    const boundAddr = { kind: 'bound', projectId, conversation: sessionId, sessionId };
    const draftKey = addressKey(draftAddr);
    const boundKey = addressKey(boundAddr);
    if (transferredDrafts.has(draftKey)) return read(boundAddr);
    transferredDrafts.add(draftKey);

    const draftState = states.get(draftKey);
    states.delete(draftKey);
    opHistory.delete(draftKey);
    if (!draftState) return read(boundAddr);

    return enqueue(boundKey, async () => {
      await writePersisted(boundKey, draftState);
      states.set(boundKey, draftState);
      const boundView = buildView(boundAddr, draftState);
      try { onNotify?.(boundAddr, boundView); } catch { /* ignore */ }
      return boundView;
    });
  }

  async function close() {
    if (closed) return;
    closed = true;
    const opened = domain;
    domain = null;
    if (opened && typeof opened.close === 'function') {
      try { await opened.close(); } catch { /* ignore */ }
    }
  }

  return Object.freeze({
    resolveAddress,
    getSync,
    read,
    applyUserPatch,
    setAgentPhase,
    resetAutoPhase,
    transferDraft,
    close,
  });
}
