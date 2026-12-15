import { isBrowserPeer } from '../browser-admission.mjs';
import { readJsonBody } from '../http-body.mjs';
import { FILM_PRESET, defaultFilmMode, filmModeOptions, filmModeView, presetOfAgent } from '../../../native/film-mode.mjs';

/**
 * The composer's 制片模式 door (Protocol 2).
 *
 * One route, two actions (`get` / `set`), no side channels.
 * Delegates state reads/writes to the single Host `modeService` (or injected `read`/`write` adapters).
 * Rejects direct client writes to `effective` / `reason`; returns 409 with `latest` on revision conflict.
 */
export function createFilmModeRoutes({
  ctx,
  register,
  track,
  modeService,
  read,
  write,
  toolSummaryFor,
  toolNames,
  onChange,
  scopeOf,
}) {
  const agentOf = (id) => {
    try { return ctx.agents?.get?.(id); } catch { return undefined; }
  };
  const presetOf = (id) => {
    try { return presetOfAgent(agentOf(id), ctx.get?.('agentPresets') ?? ctx.agentPresets) ?? null; }
    catch { return null; }
  };
  const scope = (id) => (typeof scopeOf === 'function' ? scopeOf(id) : 'native');

  const toolsFor = (state, sessionId) => {
    if (typeof toolSummaryFor === 'function') return toolSummaryFor(state, sessionId);
    const names = typeof toolNames === 'function' ? toolNames() : [];
    return { total: names.length, measured: false, basis: 'static-catalog' };
  };

  const answer = (sessionId, stateView) => {
    const sc = scope(sessionId);
    const shown = stateView && stateView.protocol === 2 && typeof stateView.phase === 'string' && typeof stateView.label === 'string'
      ? stateView
      : filmModeView(stateView ?? defaultFilmMode(), sc);
    const preset = presetOf(sessionId);
    return {
      ok: true,
      protocol: 2,
      preset,
      visible: preset === FILM_PRESET,
      state: shown,
      options: filmModeOptions(),
      scope: shown.scope || sc,
      tools: toolsFor(shown, sessionId),
    };
  };

  return track(register({
    kind: 'exact',
    path: '/api/no996-openfilm/film-mode',
    async handler(req, res) {
      res.setHeader('cache-control', 'no-store');
      res.setHeader('content-type', 'application/json; charset=utf-8');
      const refuse = (status, code, extra = {}) => {
        res.writeHead(status).end(JSON.stringify({ ok: false, code, ...extra }));
      };
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = ctx.connection.admit({ headers: req.headers });
      if ('rejection' in admission) {
        refuse(admission.rejection, admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED');
        return;
      }
      if (!isBrowserPeer(ctx, req.headers, admission.peer)) { refuse(403, 'DSH_BROWSER_REQUIRED'); return; }

      const body = await readJsonBody(req, 4 * 1024);
      const action = typeof body?.action === 'string' ? body.action : '';
      const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : '';
      if (!sessionId) { refuse(400, 'SESSION_REQUIRED'); return; }

      if (action === 'get') {
        const current = modeService
          ? await modeService.read({ sessionId })
          : await Promise.resolve(read?.(sessionId));
        res.writeHead(200).end(JSON.stringify(answer(sessionId, current)));
        return;
      }

      if (action === 'set') {
        if (presetOf(sessionId) !== FILM_PRESET) { refuse(403, 'FILM_PRESET_REQUIRED'); return; }
        if (body?.effective !== undefined || body?.reason !== undefined) {
          refuse(400, 'INVALID_MODE_PATCH');
          return;
        }
        const choice = typeof body?.choice === 'string'
          ? body.choice
          : (typeof body?.mode === 'string' ? body.mode : undefined);
        const autoExport = typeof body?.autoExport === 'boolean' ? body.autoExport : undefined;
        const expectedRevision = typeof body?.expectedRevision === 'string' ? body.expectedRevision : undefined;
        const operationId = typeof body?.operationId === 'string' ? body.operationId : undefined;

        try {
          const saved = modeService
            ? await modeService.applyUserPatch(
              { sessionId },
              {
                ...(choice !== undefined ? { choice } : {}),
                ...(autoExport !== undefined ? { autoExport } : {}),
                ...(expectedRevision ? { expectedRevision } : {}),
                ...(operationId ? { operationId } : {}),
              },
              { source: 'native-composer', verifyPreset: false },
            )
            : await Promise.resolve(write?.(sessionId, {
              ...(choice !== undefined ? { choice, mode: choice } : {}),
              ...(autoExport !== undefined ? { autoExport } : {}),
              ...(expectedRevision ? { expectedRevision } : {}),
              ...(operationId ? { operationId } : {}),
            }));
          if (!saved) { refuse(503, 'FILM_MODE_UNAVAILABLE'); return; }
          try { onChange?.(sessionId, saved); } catch { /* already persisted */ }
          res.writeHead(200).end(JSON.stringify(answer(sessionId, saved)));
        } catch (error) {
          if (error?.code === 'MODE_REVISION_CONFLICT') {
            refuse(409, 'MODE_REVISION_CONFLICT', {
              latest: error.latest ?? null,
              state: error.latest ?? null,
            });
            return;
          }
          if (error?.code === 'OPERATION_ID_CONFLICT' || error?.code === 'INVALID_MODE_CHOICE' || error?.code === 'INVALID_MODE_PATCH') {
            refuse(400, error.code);
            return;
          }
          if (error?.code === 'FILM_PRESET_REQUIRED') {
            refuse(403, 'FILM_PRESET_REQUIRED');
            return;
          }
          refuse(503, 'FILM_MODE_UNAVAILABLE');
        }
        return;
      }

      refuse(400, 'ACTION_REQUIRED');
    },
  }));
}
