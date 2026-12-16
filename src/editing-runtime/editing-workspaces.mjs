// Editing-area adapter over DSH's native Workspace registry.
//
// The worker owns one DSH profile. Every OpenFilm project directory listed in
// that profile becomes a native Workspace (same canonical path), and native
// Workspaces are the ordered source of the editing sidebar rows. OpenFilm's
// own project registry is kept as the content adapter (film folders, Studio
// pages, media endpoints); it is reconciled into the native registry here and
// never copied into a second editing navigation store.
//
// Reconciliation is idempotent:
//   * a project directory that already has a Workspace reuses it (title kept);
//   * a Workspace title is seeded once from the imported display title;
//   * native sessions are attached to their cwd Workspace if not yet members;
//   * removing a project from the Studio sidebar deregisters its Workspace
//     registration without touching files or session logs.
import { realpath, stat } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

const PROJECT_ID = /^[A-Za-z0-9_-]{6,40}$/;
const SESSION_ID = /^[\w-]{1,64}$/;
const pathKey = value => {
  const normalized = resolve(String(value ?? '')).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
};
// Windows may hand us an 8.3/short or differently-cased path while DSH's
// Workspace registry stores the canonical realpath. Compare canonical keys so
// the same project directory never becomes a second workspace or loses its rows.
const canonicalKey = async value => {
  try { return pathKey(await realpath(String(value))); }
  catch { return pathKey(value); }
};
const titleOf = (value, fallback = '') => {
  const text = typeof value === 'string' ? value.trim().slice(0, 120) : '';
  return text || fallback;
};
const failure = (code, message) => Object.assign(new Error(message || code), { code });

export function createEditingWorkspaceCatalog({
  getRegistry,
  gateway,
  archive,
  prefs,
  listStudioProjects,
  listNativeSessions,
  log = () => {},
  now = () => Date.now(),
}) {
  let queue = Promise.resolve();
  const knownPaths = new Map(); // projectId -> canonical/project path seen during reconciliation
  const discardedSessions = new Set(); // moved to the recycle bin in this Worker process
  const serial = run => {
    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return next;
  };
  const registryOrThrow = () => {
    const registry = getRegistry?.();
    if (!registry || typeof registry.list !== 'function' || typeof registry.create !== 'function' || typeof registry.delete !== 'function') {
      throw failure('EDITING_WORKSPACE_UNAVAILABLE', 'Native DSH Workspace registry is unavailable');
    }
    return registry;
  };
  const prefsOf = projectId => {
    try { return prefs?.get?.(projectId) ?? prefs?.all?.()?.[projectId] ?? {}; } catch { return {}; }
  };
  const studioProjects = async () => {
    const listed = await listStudioProjects?.();
    if (!Array.isArray(listed)) throw failure('EDITING_WORKSPACE_UNAVAILABLE', 'Studio project registry is unavailable');
    return listed.filter(project => project && typeof project.id === 'string' && typeof project.path === 'string' && project.path);
  };
  const isDirectory = async path => {
    try { return (await stat(path)).isDirectory(); } catch { return false; }
  };

  async function ensureWorkspace(project) {
    const registry = registryOrThrow();
    const key = await canonicalKey(project.path);
    const listed = registry.list();
    const found = listed.find(entity => pathKey(entity.path) === key);
    if (found) return { entity: found, created: false };
    const prefsRecord = prefsOf(project.id);
    const title = titleOf(prefsRecord.title) || titleOf(project.name) || basename(project.path) || project.id;
    const entity = await registry.create(project.path, title);
    return { entity, created: true };
  }

  async function doSnapshot() {
    const registry = registryOrThrow();
    const studio = await studioProjects();
    // Create in reverse Studio order: WorkspaceRegistry.create prepends, so the
    // first Studio project becomes the first native row after a fresh migration.
    for (const project of [...studio].reverse()) {
      knownPaths.set(project.id, project.path);
      if (project.missing || project.offSidebar === true) continue;
      if (!await isDirectory(project.path)) continue;
      try { await ensureWorkspace(project); }
      catch (error) {
        log('editing-workspace-create-failed', { projectId: project.id, code: String(error?.code || error?.name || 'ERROR') });
      }
    }
    // "Remove from navigation" is a native deregistration: the directory and
    // logs stay untouched, and the project can be registered again later.
    for (const project of studio.filter(item => item.offSidebar === true)) {
      const key = await canonicalKey(project.path);
      const entity = registry.list().find(item => pathKey(item.path) === key);
      if (!entity) continue;
      try { await registry.delete(entity.id); }
      catch (error) { log('editing-workspace-hide-failed', { projectId: project.id, code: String(error?.code || error?.name || 'ERROR') }); }
    }
    let nativeSessions = [];
    try {
      const rows = await listNativeSessions?.();
      if (Array.isArray(rows)) nativeSessions = rows;
    } catch (error) {
      log('editing-workspace-sessions-unavailable', { code: String(error?.code || error?.name || 'ERROR') });
    }
    const sessionIndex = new Map(nativeSessions.filter(row => row && typeof row.sessionId === 'string').map(row => [row.sessionId, row]));
    const entities = registry.list();
    const byPath = new Map(entities.map(entity => [pathKey(entity.path), entity]));
    for (const session of sessionIndex.values()) {
      if (typeof session.cwd !== 'string' || session.origin === 'subagent') continue;
      if (discardedSessions.has(session.sessionId)) continue;
      const entity = byPath.get(await canonicalKey(session.cwd));
      if (!entity || (Array.isArray(entity.sessionIds) && entity.sessionIds.includes(session.sessionId))) continue;
      try { await entity.attachSession(session.sessionId); }
      catch (error) {
        log('editing-workspace-attach-failed', { projectId: session.projectId, code: String(error?.code || error?.name || 'ERROR') });
      }
    }
    const visible = new Map();
    for (const project of studio.filter(item => item.offSidebar !== true && item.missing !== true)) {
      visible.set(await canonicalKey(project.path), project);
    }
    const rows = [];
    for (const entity of registryOrThrow().list()) {
      const project = visible.get(pathKey(entity.path));
      if (!project) continue;
      let sessions = [];
      let sessionsUnavailable = false;
      try {
        const result = await gateway.listSessions(project.id, sessionIndex, { projectId: project.id, path: entity.path });
        sessions = (Array.isArray(result?.sessions) ? result.sessions : []).map(({ id, title, createdAt, updatedAt, pinned, archived, running, unavailable }) => {
          const sessionPrefs = prefs?.getSession?.(project.id, id) ?? {};
          return {
            sessionId: id, title, createdAt, updatedAt, pinned, archived, running, unavailable,
            favorite: sessionPrefs.favorite === true,
            unread: sessionPrefs.unread === true,
          };
        });
      } catch (error) {
        sessionsUnavailable = true;
        log('editing-workspace-sessions-failed', { projectId: project.id, code: String(error?.code || error?.name || 'ERROR') });
      }
      const prefsRecord = prefsOf(project.id);
      rows.push({
        projectId: project.id,
        workspaceId: entity.id,
        name: titleOf(entity.title) || titleOf(project.name) || basename(entity.path) || project.id,
        path: entity.path,
        pinned: prefsRecord.pinned === true,
        archived: false,
        sessions,
        ...(sessionsUnavailable ? { sessionsUnavailable: true } : {}),
      });
    }
    return { projects: rows, native: true, generatedAt: new Date(now()).toISOString() };
  }

  async function doUpdatePrefs(projectId, patch) {
    if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) throw failure('BAD_PROJECT');
    const project = (await studioProjects()).find(item => item.id === projectId);
    if (!project) throw failure('UNKNOWN_PROJECT');
    knownPaths.set(projectId, project.path);
    let persisted = true;
    if (Object.hasOwn(patch ?? {}, 'title') && project.path && await isDirectory(project.path)) {
      const title = titleOf(patch.title) || titleOf(project.name) || basename(project.path);
      const { entity } = await ensureWorkspace(project);
      if (typeof entity.setTitle === 'function') await entity.setTitle(title);
      const written = prefs?.setProjectTitle?.(projectId, title) ?? prefs?.set?.(projectId, { title });
      if (written?.ok === false) persisted = false;
    }
    if (typeof patch?.pinned === 'boolean') {
      const written = prefs?.set?.(projectId, { pinned: patch.pinned });
      if (written?.ok === false) persisted = false;
    }
    const pref = prefsOf(projectId);
    return { ok: true, persisted, pref };
  }

  async function doForget(projectId) {
    if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) return false;
    const projectPath = knownPaths.get(projectId);
    if (!projectPath) return false;
    const registry = registryOrThrow();
    const key = await canonicalKey(projectPath);
    const entity = registry.list().find(item => pathKey(item.path) === key);
    if (!entity) return false;
    await registry.delete(entity.id);
    return true;
  }

  async function doUpdateSessionPrefs(projectId, sessionId, patch) {
    if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) throw failure('BAD_PROJECT');
    if (typeof sessionId !== 'string' || !/^[\w-]{1,64}$/.test(sessionId)) throw failure('BAD_SESSION');
    // Only a conversation owned by this project may carry editing-area markers.
    await gateway.resolve(projectId, sessionId);
    const next = {};
    if (typeof patch?.favorite === 'boolean') next.favorite = patch.favorite;
    if (typeof patch?.unread === 'boolean') next.unread = patch.unread;
    if (Object.keys(next).length === 0) throw failure('BAD_SESSION_PREF');
    const written = prefs?.setSession?.(projectId, sessionId, next);
    if (!written) throw failure('EDITING_WORKSPACE_UNAVAILABLE');
    const { ok, code, ...rest } = written;
    return { ok: true, persisted: ok !== false, pref: prefs.getSession?.(projectId, sessionId) ?? rest };
  }

  async function doArchiveAll(projectId) {
    if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) throw failure('BAD_PROJECT');
    const project = (await studioProjects()).find(item => item.id === projectId);
    if (!project) throw failure('UNKNOWN_PROJECT');
    if (typeof archive?.archiveAll !== 'function') throw failure('EDITING_WORKSPACE_UNAVAILABLE');
    const key = await canonicalKey(project.path);
    const entity = registryOrThrow().list().find(item => pathKey(item.path) === key);
    if (!entity) throw failure('UNKNOWN_PROJECT');
    const result = await archive.archiveAll(entity.id);
    const archived = Array.isArray(result?.newlyArchivedIds) ? result.newlyArchivedIds : [];
    return { ok: true, archived: archived.length, archivedIds: archived };
  }

  /** Forget one deleted conversation's native workspace membership; its files are already in the recycle bin. */
  async function doDetachSession(projectId, sessionId) {
    if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) return;
    discardedSessions.add(sessionId);
    const project = (await studioProjects()).find(item => item.id === projectId);
    if (!project?.path) return;
    const key = await canonicalKey(project.path);
    const entity = registryOrThrow().list().find(item => pathKey(item.path) === key);
    if (!entity || typeof entity.detachSession !== 'function') return;
    if (Array.isArray(entity.sessionIds) && !entity.sessionIds.includes(sessionId)) return;
    await entity.detachSession(sessionId);
  }

  return {
    snapshot: () => serial(doSnapshot),
    updateProjectPrefs: (projectId, patch) => serial(() => doUpdatePrefs(projectId, patch)),
    updateSessionPrefs: (projectId, sessionId, patch) => serial(() => doUpdateSessionPrefs(projectId, sessionId, patch)),
    archiveAll: projectId => serial(() => doArchiveAll(projectId)),
    detachSession: (projectId, sessionId) => serial(() => doDetachSession(projectId, sessionId)),
    removeProjectRegistration: projectId => serial(() => doForget(projectId)),
    // Used by tests and diagnostics; never exposed to the browser.
    reconcile: () => serial(doSnapshot),
  };
}

export const editingWorkspacePathKey = pathKey;
