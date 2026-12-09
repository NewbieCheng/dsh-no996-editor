import { readJsonBody } from '../http-body.mjs';
import { FILM_PRESET, defaultFilmMode, filmModeOptions, filmModeView, presetOfAgent } from '../../../native/film-mode.mjs';
import { toolVisibleForWorkMode } from '../../tool-exposure.mjs';

/**
 * The composer's 制片模式 door.
 *
 * One route, two actions, no side channels: the page asks for the state of one
 * session and writes one mode back. Admission is the same as every other panel
 * route — an admitted DSH connection whose peer is this window's browser peer;
 * a loopback request without that is not a person using the composer.
 *
 * The state itself is not this module's business: `read` / `write` come from the
 * controller, which keeps exactly one answer per session — the studio's
 * `(projectId, conversation)` state for a panel-bound conversation, the
 * per-session store for one started in DSH's own composer. Two sources here
 * would mean the button and the Studio pill disagreeing about the same film.
 *
 * Writes are refused unless the session is actually running the film preset.
 * The button is already gated client-side; this is the server's own answer, so
 * a stale page (or a hand-written POST) cannot switch modes on a session whose
 * agent never reads them.
 */
export function createFilmModeRoutes({ ctx, register, track, read, write, toolNames, onChange, scopeOf }) {
  const agentOf = id => {
    try { return ctx.agents?.get?.(id); } catch { return undefined; }
  };
  const presetOf = id => presetOfAgent(agentOf(id)) ?? null;
  // Which surface this session belongs to decides what the tool budget means: a
  // panel conversation really does trim 23 tools by mode, while a conversation
  // started in DSH's own composer only has the session-level tools — showing it
  // “本轮发送 14 / 共 23” there would be a number about tools it never had.
  const scope = id => (typeof scopeOf === 'function' ? scopeOf(id) : 'native');
  const toolsFor = state => {
    const names = typeof toolNames === 'function' ? toolNames() : [];
    const total = names.length;
    const visible = names.filter(name => toolVisibleForWorkMode(name, state)).length;
    return { visible, total };
  };
  const answer = (sessionId, state) => {
    // The tool budget belongs to the mode the page is about to show: a session
    // that never chose one is already running 自动 (chat phase), not "unknown".
    const shown = state ?? defaultFilmMode();
    return {
      ok: true,
      preset: presetOf(sessionId),
      visible: presetOf(sessionId) === FILM_PRESET,
      state: filmModeView(shown),
      options: filmModeOptions(),
      scope: scope(sessionId),
      tools: toolsFor(shown),
    };
  };

  return track(register({
    kind: 'exact',
    path: '/api/no996-openfilm/film-mode',
    async handler(req, res) {
      res.setHeader('cache-control', 'no-store');
      res.setHeader('content-type', 'application/json; charset=utf-8');
      const refuse = (status, code) => {
        res.writeHead(status).end(JSON.stringify({ ok: false, code }));
      };
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = ctx.connection.admit({ headers: req.headers });
      if ('rejection' in admission) {
        refuse(admission.rejection, admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED');
        return;
      }
      if (admission.peer.id !== ctx.connection.browserPeer.id) { refuse(403, 'DSH_BROWSER_REQUIRED'); return; }

      const body = await readJsonBody(req, 4 * 1024);
      const action = typeof body?.action === 'string' ? body.action : '';
      const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : '';
      if (!sessionId) { refuse(400, 'SESSION_REQUIRED'); return; }

      if (action === 'get') {
        res.writeHead(200).end(JSON.stringify(answer(sessionId, read(sessionId))));
        return;
      }
      if (action === 'set') {
        if (presetOf(sessionId) !== FILM_PRESET) { refuse(403, 'FILM_PRESET_REQUIRED'); return; }
        const saved = write(sessionId, {
          mode: typeof body?.mode === 'string' ? body.mode : undefined,
          effective: typeof body?.effective === 'string' ? body.effective : undefined,
          autoExport: typeof body?.autoExport === 'boolean' ? body.autoExport : undefined,
          reason: typeof body?.reason === 'string' ? body.reason : undefined,
        });
        try { onChange?.(sessionId, saved); } catch { /* the state is already stored */ }
        res.writeHead(200).end(JSON.stringify(answer(sessionId, saved)));
        return;
      }
      refuse(400, 'ACTION_REQUIRED');
    },
  }));
}
