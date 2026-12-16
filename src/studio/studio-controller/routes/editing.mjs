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
  // In the isolated editing runtime the worker owns every editing session.
  // The desktop Host must neither list nor mutate its stale A-side bindings:
  // project folders stay shared, conversations belong to the worker alone.
  isolatedEditing = false,
  // For the desktop Host this forwards only fixed worker RPC channels; the
  // worker itself leaves it null and executes them against its own services.
  workerRpc = null,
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
      if (isolatedEditing) {
        // The editing sidebar is a read-only projection of the worker's native
        // DSH Workspace registry. No desktop project list or session store is
        // consulted here, and an unavailable worker is reported as unavailable.
        try {
          if (typeof workerRpc !== 'function') throw Object.assign(new Error('Editing worker bridge is unavailable'), { code: 'EDITING_WORKSPACE_UNAVAILABLE' });
          const payload = await workerRpc('editing:workspaces', {});
          const projects = Array.isArray(payload?.projects) ? payload.projects : [];
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({
            projects, isolated: true, native: true, waitingForStudio: false,
          }));
        } catch (err) {
          void log?.warn?.('editing-workspaces-unavailable', { code: String(err?.code || 'EDITING_WORKSPACE_UNAVAILABLE').slice(0, 48) });
          res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({
            error: 'EDITING_WORKSPACE_UNAVAILABLE', message: '剪辑工作区暂不可用，请稍后重试。', projects: [], isolated: true,
          }));
        }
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
        if (isolatedEditing) {
          // Worker-owned sessions are never projected into the desktop
          // sidebar. Rows are folders only; opening one lands in the
          // worker Studio, which owns its own conversation list.
          for (const item of items) item.sessions = [];
        } else try {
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
        for (const item of isolatedEditing ? [] : items) {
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
          ...(isolatedEditing ? { isolated: true } : {}),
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
      if (isolatedEditing) {
        // A desktop session id can never name a worker conversation. Report
        // "unbound" so the workspace header simply shows no editing action.
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({ target: null }));
        return;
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
      // In isolated mode projects live in the worker's Studio, not in A's
      // upstream. The worker catalog validates the id for forwarded mutations.
      if (!isolatedEditing) {
        try { await verifyOfficialProject(projectId); } catch { res.writeHead(404).end('UNKNOWN_PROJECT'); return; }
      }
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
        const sessionPatch = {};
        if (typeof body.favorite === 'boolean') sessionPatch.favorite = body.favorite;
        if (typeof body.unread === 'boolean') sessionPatch.unread = body.unread;
        if (Object.keys(sessionPatch).length > 0) {
          if (isolatedEditing) {
            if (typeof workerRpc !== 'function') { res.writeHead(503).end('EDITING_WORKSPACE_UNAVAILABLE'); return; }
            try {
              const result = await workerRpc('editing:session-prefs', { projectId, sessionId: body.sessionId, patch: sessionPatch });
              respondPref(result?.pref ?? sessionPatch);
            } catch (error) {
              const code = String(error?.code ?? 'SESSION_ACTION_FAILED');
              if (/EDITING_WORKSPACE_UNAVAILABLE|WORKER_RPC_FAILED|UNAVAILABLE/.test(code)) { res.writeHead(503).end('EDITING_WORKSPACE_UNAVAILABLE'); return; }
              res.writeHead(409).end(code);
            }
            return;
          }
          respondPref(editingPrefs.setSession(projectId, body.sessionId, sessionPatch));
          return;
        }
        if (isolatedEditing) {
          if (typeof workerRpc !== 'function') { res.writeHead(503).end('EDITING_WORKSPACE_UNAVAILABLE'); return; }
          try {
            const action = typeof body.pinned === 'boolean' ? 'pin' : 'rename';
            await workerRpc('chat:mutate', { projectId, conversation: body.sessionId, action, value: action === 'pin' ? body.pinned : body.title });
            respondPref(patch);
          } catch (error) { res.writeHead(409).end(error.code ?? 'SESSION_ACTION_FAILED'); }
          return;
        }
        try {
          const action = typeof body.pinned === 'boolean' ? 'pin' : 'rename';
          await (await officialStore()).mutate(projectId, body.sessionId, action, action === 'pin' ? body.pinned : body.title);
          respondPref(patch);
        } catch (error) { res.writeHead(409).end(error.code ?? 'SESSION_ACTION_FAILED'); }
        return;
      }
      if (isolatedEditing) {
        if (typeof workerRpc !== 'function') { res.writeHead(503).end('EDITING_WORKSPACE_UNAVAILABLE'); return; }
        try {
          const result = await workerRpc('editing:project-prefs', { projectId, ...(Object.hasOwn(patch, 'title') ? { title: patch.title } : {}), ...(Object.hasOwn(patch, 'pinned') ? { pinned: patch.pinned } : {}) });
          respondPref(result?.pref ?? patch);
        } catch (error) {
          if (error?.code === 'UNKNOWN_PROJECT' || error?.code === 'BAD_PROJECT') { res.writeHead(404).end('UNKNOWN_PROJECT'); return; }
          res.writeHead(503).end('EDITING_WORKSPACE_UNAVAILABLE');
        }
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
      if (isolatedEditing) { res.writeHead(409).end('SESSION_OWNED_BY_EDITING_WORKER'); return; }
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
      if (isolatedEditing) { res.writeHead(409).end('SESSION_OWNED_BY_EDITING_WORKER'); return; }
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
      if (isolatedEditing) {
        if (typeof workerRpc !== 'function') { res.writeHead(503).end('EDITING_WORKSPACE_UNAVAILABLE'); return; }
        try {
          await workerRpc('chat:mutate', { projectId, conversation: body.sessionId, action: body.archived ? 'archive' : 'restore' });
          res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, archived: body.archived }));
        } catch (error) { res.writeHead(409).end(error.code ?? 'ARCHIVE_FAILED'); }
        return;
      }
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
      if (isolatedEditing) {
        if (typeof workerRpc !== 'function') { res.writeHead(503).end('EDITING_WORKSPACE_UNAVAILABLE'); return; }
        try {
          const result = await workerRpc('editing:delete-project', { projectId, permanent });
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({ ok: true, ...(result ?? {}) }));
        } catch (error) {
          const code = String(error?.code ?? '');
          if (code === 'UNKNOWN_PROJECT' || code === 'OFFICIAL_CHAT_UNKNOWN_PROJECT') { res.writeHead(404).end('UNKNOWN_PROJECT'); return; }
          if (code === 'PROJECT_BUSY' || /BUSY/.test(code)) { res.writeHead(409).end('PROJECT_BUSY'); return; }
          res.writeHead(500).end('DELETE_FAILED');
        }
        return;
      }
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

  // Native conversation management beyond pin/rename/archive: fork and delete.
  // Both act on exactly one conversation owned by the Worker's Studio project.
  track(register({
    kind: 'exact', path: '/api/no996-openfilm/editing-session-action',
    async handler(req, res, peer) {
      res.setHeader('cache-control', 'no-store');
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = admitBrowser(ctx, req, peer);
      if (admission.browserRequired) { res.writeHead(403).end('DSH_BROWSER_REQUIRED'); return; }
      if ('rejection' in admission) { res.writeHead(admission.rejection).end(admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED'); return; }
      const body = await readJsonBody(req);
      const projectId = typeof body.projectId === 'string' ? body.projectId : '';
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
      if (!/^[A-Za-z0-9_-]{6,40}$/.test(projectId)) { res.writeHead(400).end('BAD_PROJECT'); return; }
      if (!/^[\w-]{1,64}$/.test(sessionId)) { res.writeHead(400).end('EXACT_SESSION_REQUIRED'); return; }
      const action = body.action === 'fork' || body.action === 'delete' ? body.action : '';
      if (!action) { res.writeHead(400).end('INVALID_SESSION_ACTION'); return; }
      if (!isolatedEditing) { res.writeHead(409).end('SESSION_OWNED_BY_EDITING_WORKER'); return; }
      if (typeof workerRpc !== 'function') { res.writeHead(503).end('EDITING_WORKSPACE_UNAVAILABLE'); return; }
      try {
        const result = await workerRpc('chat:mutate', { projectId, conversation: sessionId, action });
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({ ok: true, ...(result ?? {}) }));
      } catch (error) {
        const code = String(error?.code ?? 'SESSION_ACTION_FAILED');
        if (/EDITING_WORKSPACE_UNAVAILABLE|WORKER_RPC_FAILED|UNAVAILABLE/.test(code)) { res.writeHead(503).end('EDITING_WORKSPACE_UNAVAILABLE'); return; }
        if (/BUSY/.test(code)) { res.writeHead(409).end('SESSION_BUSY'); return; }
        if (/ARCHIVED/.test(code)) { res.writeHead(409).end('SESSION_ARCHIVED'); return; }
        if (/FORK/.test(code)) { res.writeHead(409).end('FORK_UNAVAILABLE'); return; }
        res.writeHead(409).end(code);
      }
    },
  }));

  // Archive every active conversation of one project in a single native
  // Workspace operation. If any conversation is working, nothing is archived.
  track(register({
    kind: 'exact', path: '/api/no996-openfilm/editing-archive-all',
    async handler(req, res, peer) {
      res.setHeader('cache-control', 'no-store');
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = admitBrowser(ctx, req, peer);
      if (admission.browserRequired) { res.writeHead(403).end('DSH_BROWSER_REQUIRED'); return; }
      if ('rejection' in admission) { res.writeHead(admission.rejection).end(admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED'); return; }
      const body = await readJsonBody(req);
      const projectId = typeof body.projectId === 'string' ? body.projectId : '';
      if (!/^[A-Za-z0-9_-]{6,40}$/.test(projectId)) { res.writeHead(400).end('BAD_PROJECT'); return; }
      if (!isolatedEditing) { res.writeHead(409).end('SESSION_OWNED_BY_EDITING_WORKER'); return; }
      if (typeof workerRpc !== 'function') { res.writeHead(503).end('EDITING_WORKSPACE_UNAVAILABLE'); return; }
      try {
        const result = await workerRpc('editing:archive-all', { projectId });
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({ ok: true, ...(result ?? {}) }));
      } catch (error) {
        const code = String(error?.code ?? 'ARCHIVE_FAILED');
        if (code === 'PROJECT_BUSY') { res.writeHead(409).end('PROJECT_BUSY'); return; }
        if (code === 'UNKNOWN_PROJECT' || code === 'BAD_PROJECT') { res.writeHead(404).end('UNKNOWN_PROJECT'); return; }
        if (/EDITING_WORKSPACE_UNAVAILABLE|WORKER_RPC_FAILED/.test(code)) { res.writeHead(503).end('EDITING_WORKSPACE_UNAVAILABLE'); return; }
        res.writeHead(500).end('ARCHIVE_FAILED');
      }
    },
  }));

  return { disposers: [] };
}
