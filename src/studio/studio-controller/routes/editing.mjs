import { admitBrowser } from '../browser-admission.mjs';
import { basename } from 'node:path';

import { buildEditingProjects } from '../../../project/editing-sessions.mjs';
import { NATIVE_EDITING_SESSION_ID, resolveEditingSessionTarget } from '../../../project/editing-session-target.mjs';
import { readJsonBody } from '../http-body.mjs';

// Editing routes: the sidebar's project list, per-project preferences, archive,
// delete and the recycle-bin flow.
//
// These handlers are read-mostly, but the delete path moves a real folder, so the
// admission checks and the bounded wait for `proxy` are kept exactly as they were
// inside the controller. `getLastProxy` and `getAcpAgentService` are functions
// because both are replaced when Studio restarts; `officialStore` and
// `deleteEditingProject` stay in the controller because they own the Host's
// lifetime and logging.
export function createEditingRoutes({
  ctx,
  register,
  track,
  acpSessions,
  resolveBatchChild,
  archive,
  archiveBatch,
  recoverBindings,
  editingPrefs,
  verifyOfficialProject,
  resolveDeleteTarget,
  log,
  listTemplates,
  templatesRoot,
  getLastProxy,
  officialStore,
  deleteEditingProject,
  getAcpAgentService,
  onConversationsDeleted,
}) {
  track(register({
    kind: 'exact', path: '/api/no996-openfilm/editing-sessions',
    async handler(req, res, peer) {
      res.setHeader('cache-control', 'no-store');
      if (req.method !== 'GET') { res.writeHead(405, { allow: 'GET' }).end(); return; }
      const admission = admitBrowser(ctx, req, peer);
      if (admission.browserRequired) { res.writeHead(403).end('DSH_BROWSER_REQUIRED'); return; }
      if ('rejection' in admission) {
        res.writeHead(admission.rejection).end(admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED');
        return;
      }
      const startedAt = Date.now();
      let stage = 'init';
      const withBudget = (promise, ms, label) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Object.assign(new Error(`${label} timed out`), { code: 'TIMEOUT' })), ms);
        Promise.resolve(promise).then(
          v => { clearTimeout(timer); resolve(v); },
          e => { clearTimeout(timer); reject(e); },
        );
      });
      try {
        stage = 'proxy-wait';
        let proxy;
        try {
          proxy = await withBudget(getLastProxy(), 1500, 'proxy');
        } catch { proxy = undefined; }

        stage = 'bindings-read';
        const bound = new Map(acpSessions.all().map(record => [record.projectId, record]));
        const prefs = editingPrefs.all();

        stage = 'studio-projects';
        let studioDegraded = false;
        let studioProjects = [];
        if (proxy && typeof proxy.listProjects === 'function') {
          try {
            const listed = await withBudget(proxy.listProjects(), 2500, 'studio-list-projects');
            studioProjects = Array.isArray(listed) ? listed : [];
          } catch (err) {
            studioDegraded = true;
            void log?.warn?.('editing-sessions-studio-degraded', {
              stage,
              code: String(err?.code || 'STUDIO_UNAVAILABLE').slice(0, 48),
              durationMs: Date.now() - startedAt,
            });
          }
        }
        const projects = (proxy && !studioDegraded)
          ? studioProjects
          : [...bound.values()].map(record => ({
            id: record.projectId,
            name: basename(String(record.cwd ?? '')) || record.projectId,
            path: typeof record.cwd === 'string' ? record.cwd : '',
          }));
        const items = buildEditingProjects(projects.filter(project => project && project.offSidebar !== true), { prefs });

        stage = 'dsh-summaries';
        let store = null;
        let index = null;
        let sessionsUnavailable = false;
        try {
          store = await withBudget(officialStore(), 1500, 'official-store');
          index = bound.size ? await withBudget(store.summaries(), 3500, 'dsh-summaries') : new Map();
        } catch (err) {
          sessionsUnavailable = true;
          void log?.warn?.('editing-sessions-dsh-degraded', {
            stage,
            code: String(err?.code || 'DSH_SUMMARIES_UNAVAILABLE').slice(0, 48),
            durationMs: Date.now() - startedAt,
          });
        }

        stage = 'project-sessions';
        for (const item of items) {
          if (sessionsUnavailable || !store) {
            item.sessions = [];
            item.sessionsUnavailable = true;
            continue;
          }
          try {
            const { sessions } = await store.listSessions(item.projectId, index, item);
            item.sessions = (Array.isArray(sessions) ? sessions : []).map(({ id, title, updatedAt, pinned, archived, running, unavailable }) =>
              ({ sessionId: id, title, updatedAt, pinned, archived, running, unavailable }));
          } catch (err) {
            item.sessions = [];
            item.sessionsUnavailable = true;
            void log?.warn?.('editing-sessions-project-failed', {
              stage,
              projectId: item.projectId,
              code: String(err?.code || 'PROJECT_SESSIONS_FAILED').slice(0, 48),
              durationMs: Date.now() - startedAt,
            });
          }
        }
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({
          projects: items,
          waitingForStudio: !proxy,
          ...(studioDegraded ? { studioDegraded: true } : {}),
          ...(sessionsUnavailable ? { sessionsUnavailable: true } : {}),
        }));
      } catch (err) {
        const code = String(err?.code || 'EDITING_SESSIONS_UNAVAILABLE').slice(0, 48);
        void log?.warn?.('editing-sessions-failed', { stage, code, durationMs: Date.now() - startedAt });
        res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({
          ok: false,
          code: 'EDITING_SESSIONS_UNAVAILABLE',
          stage,
        }));
      }
    },
  }));
  // A workspace header supplies the original DSH session ID, not an OpenFilm
  // conversation ID. Authorize the Owner browser, then read only that binding.
  track(register({
    kind: 'exact', path: '/api/no996-openfilm/editing-session-target',
    async handler(req, res, peer) {
      res.setHeader('cache-control', 'no-store');
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = admitBrowser(ctx, req, peer);
      if (admission.browserRequired) { res.writeHead(403).end('DSH_BROWSER_REQUIRED'); return; }
      if ('rejection' in admission) {
        res.writeHead(admission.rejection).end(admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED');
        return;
      }
      const body = await readJsonBody(req, 512);
      if (Object.keys(body).some(key => !['sessionId', 'open'].includes(key)) ||
          (body.open !== undefined && body.open !== true) || typeof body.sessionId !== 'string' || !NATIVE_EDITING_SESSION_ID.test(body.sessionId)) {
        res.writeHead(400).end('BAD_SESSION'); return;
      }
      try {
        const batchTarget = await resolveBatchChild?.(body.sessionId, { open: body.open === true });
        if (batchTarget) {
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({ target: batchTarget }));
          return;
        }
        const result = await resolveEditingSessionTarget({
          bindings: () => acpSessions.all(),
          loadChat: async projectId => (await officialStore()).listSessions(projectId),
          isArchived: sessionId => archive?.isArchived?.(sessionId),
        }, body.sessionId);
        if (result.status === 'ready' || result.status === 'unbound') {
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
            .end(JSON.stringify({ target: result.target ?? null }));
        } else {
          res.writeHead(409).end('EDITING_SESSION_TARGET_UNRESOLVED');
        }
      } catch {
        res.writeHead(503).end('EDITING_SESSION_TARGET_UNAVAILABLE');
      }
    },
  }));
  // Project presentation is local; session preferences are DSH operations.
  track(register({
    kind: 'exact', path: '/api/no996-openfilm/editing-prefs',
    async handler(req, res, peer) {
      res.setHeader('cache-control', 'no-store');
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = admitBrowser(ctx, req, peer);
      if (admission.browserRequired) { res.writeHead(403).end('DSH_BROWSER_REQUIRED'); return; }
      if ('rejection' in admission) { res.writeHead(admission.rejection).end(admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED'); return; }
      const body = await readJsonBody(req);
      const projectId = typeof body.projectId === 'string' ? body.projectId : '';
      if (!/^[A-Za-z0-9_-]{6,40}$/.test(projectId)) { res.writeHead(400).end('BAD_PROJECT'); return; }
      try { await verifyOfficialProject(projectId); } catch { res.writeHead(404).end('UNKNOWN_PROJECT'); return; }
      const patch = {};
      if (body.pinned !== undefined) patch.pinned = body.pinned === true;
      if (body.title !== undefined) patch.title = typeof body.title === 'string' ? body.title : '';
      const respondPref = value => {
        const { ok, code, ...pref } = value ?? {};
        const persisted = ok !== false;
        if (!persisted) void log?.warn?.('editing-pref-write-failed', { projectId, code: String(code ?? 'WRITE_FAILED') });
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({ ok: true, persisted, pref }));
      };
      if (Object.hasOwn(body, 'sessionId')) {
        try {
          const action = typeof body.pinned === 'boolean' ? 'pin' : 'rename';
          await (await officialStore()).mutate(projectId, body.sessionId, action, action === 'pin' ? body.pinned : body.title);
          respondPref(patch);
        } catch (error) { res.writeHead(409).end(error.code ?? 'SESSION_ACTION_FAILED'); }
        return;
      }
      respondPref(editingPrefs.set(projectId, patch));
    },
  }));
  if (recoverBindings) track(register({
    kind: 'exact', path: '/api/no996-openfilm/editing-recovery',
    async handler(req, res, peer) {
      res.setHeader('cache-control', 'no-store');
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = admitBrowser(ctx, req, peer);
      if (admission.browserRequired) { res.writeHead(403).end('DSH_BROWSER_REQUIRED'); return; }
      if ('rejection' in admission) { res.writeHead(admission.rejection).end(); return; }
      const body = await readJsonBody(req, 512);
      const apply = body?.action === 'restore' && body.confirmed === true && typeof body.token === 'string';
      if (!apply && body?.action !== 'preview') { res.writeHead(400).end(); return; }
      try {
        const result = await recoverBindings(apply ? body.token : undefined);
        res.writeHead(result.stale ? 409 : 200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(result));
      } catch { res.writeHead(503).end('RECOVERY_UNAVAILABLE'); }
    },
  }));
  if (archiveBatch) track(register({
    kind: 'exact', path: '/api/no996-openfilm/editing-archive-batch',
    async handler(req, res, peer) {
      res.setHeader('cache-control', 'no-store');
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = admitBrowser(ctx, req, peer);
      if (admission.browserRequired) { res.writeHead(403).end('DSH_BROWSER_REQUIRED'); return; }
      if ('rejection' in admission) { res.writeHead(admission.rejection).end(); return; }
      const body = await readJsonBody(req);
      if (!['preview', 'archive', 'restore'].includes(body.action) || (body.action !== 'preview' && body.confirmed !== true)) {
        res.writeHead(400).end('INVALID_ARCHIVE_ACTION'); return;
      }
      try {
        const result = await archiveBatch(body.action);
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(result));
      } catch { res.writeHead(503).end('ARCHIVE_BATCH_FAILED'); }
    },
  }));
  // Archive / restore the project's bound conversation from the editing list.
  track(register({
    kind: 'exact', path: '/api/no996-openfilm/editing-archive',
    async handler(req, res, peer) {
      res.setHeader('cache-control', 'no-store');
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = admitBrowser(ctx, req, peer);
      if (admission.browserRequired) { res.writeHead(403).end('DSH_BROWSER_REQUIRED'); return; }
      if ('rejection' in admission) { res.writeHead(admission.rejection).end(admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED'); return; }
      const body = await readJsonBody(req);
      const projectId = typeof body.projectId === 'string' ? body.projectId : '';
      if (!/^[A-Za-z0-9_-]{6,40}$/.test(projectId)) { res.writeHead(400).end('BAD_PROJECT'); return; }
      if (typeof body.archived !== 'boolean' || typeof body.sessionId !== 'string' || !/^[\w-]{1,64}$/.test(body.sessionId)) { res.writeHead(400).end('EXACT_SESSION_REQUIRED'); return; }
      try {
        await (await officialStore()).mutate(projectId, body.sessionId, body.archived ? 'archive' : 'restore');
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, archived: body.archived }));
      } catch (error) { res.writeHead(409).end(error.code ?? 'ARCHIVE_FAILED'); }
    },
  }));
  // Delete the project itself: its OpenFilm folder (default: a recoverable trash
  // beside the projects root), every Studio conversation it has, the ACP binding,
  // pins/titles, and archive the bound DSH Sessions. The folder move is the
  // irreversible step, so it runs first and aborts the whole request on failure:
  // chat records are never dropped for a project that stayed on disk.
  track(register({
    kind: 'exact', path: '/api/no996-openfilm/editing-delete-project',
    async handler(req, res, peer) {
      res.setHeader('cache-control', 'no-store');
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = admitBrowser(ctx, req, peer);
      if (admission.browserRequired) { res.writeHead(403).end('DSH_BROWSER_REQUIRED'); return; }
      if ('rejection' in admission) { res.writeHead(admission.rejection).end(admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED'); return; }
      const body = await readJsonBody(req);
      const projectId = typeof body.projectId === 'string' ? body.projectId : '';
      if (!/^[A-Za-z0-9_-]{6,40}$/.test(projectId)) { res.writeHead(400).end('BAD_PROJECT'); return; }
      const permanent = body.permanent === true;
      let result;
      try { result = await deleteEditingProject(projectId, { permanent }); }
      catch (error) {
        const code = String(error?.code ?? '');
        void log?.warn?.('delete-failed', { what: 'project', projectId, code: code.slice(0, 40) });
        if (code === 'UNKNOWN_PROJECT') { res.writeHead(404).end('UNKNOWN_PROJECT'); return; }
        if (code === 'PROJECT_BUSY') { res.writeHead(409).end('PROJECT_BUSY'); return; }
        if (code === 'PROJECT_NOT_OPENFILM' || code === 'PROJECT_PATH_INVALID') { res.writeHead(422).end(code); return; }
        res.writeHead(500).end('DELETE_FAILED');
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({ ok: true, ...result }));
    },
  }));

  return { disposers: [] };
}
