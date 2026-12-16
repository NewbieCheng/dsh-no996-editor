// Deleting one conversation from the editing sidebar is a recoverable move of
// exactly that conversation's own files inside the Worker's private DSH_HOME:
// the session folder under sessions/<project>/<sessionId>/ and its projection
// cache file under storages/session_projcache/sessions/<sessionId>.json.
// Project folders, other sessions, settings and logs are never touched.
import { mkdir, readdir, rename, stat } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';

const SESSION_ID = /^session-[\w-]{8,80}$/;
const failure = (code, message, cause) => Object.assign(new Error(message || code), { code, ...(cause ? { cause } : {}) });

export function createSessionTrash({ dshHome, now = () => Date.now() } = {}) {
  if (typeof dshHome !== 'string' || !dshHome.trim()) throw new TypeError('DSH_HOME is required for conversation deletion');
  const base = resolve(dshHome);
  return async function discardSession(sessionId) {
    if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) throw failure('SESSION_INPUT', 'Invalid session id');
    const sources = [];
    const sessionsDir = join(base, 'sessions');
    let roots = [];
    try { roots = await readdir(sessionsDir, { withFileTypes: true }); } catch { roots = []; }
    for (const root of roots) {
      if (!root.isDirectory()) continue;
      const source = join(sessionsDir, root.name, sessionId);
      try {
        if ((await stat(source)).isDirectory()) sources.push({ source, name: join('sessions', root.name, sessionId) });
      } catch { /* this project folder has no such conversation */ }
    }
    const cache = join(base, 'storages', 'session_projcache', 'sessions', `${sessionId}.json`);
    try {
      if ((await stat(cache)).isFile()) sources.push({ source: cache, name: join('storages', 'session_projcache', 'sessions', `${sessionId}.json`) });
    } catch { /* no projection cache */ }
    if (sources.length === 0) return { moved: 0, trashPath: null };

    const batch = join(base, 'no996-openfilm', 'session-trash', `${now()}-${sessionId}-${randomBytes(3).toString('hex')}`);
    const moved = [];
    try {
      for (const item of sources) {
        const destination = join(batch, item.name);
        await mkdir(dirname(destination), { recursive: true });
        await rename(item.source, destination);
        moved.push({ ...item, destination });
      }
    } catch (error) {
      // Keep the conversation whole: put back anything already moved before reporting failure.
      for (const item of moved.reverse()) {
        try { await rename(item.destination, item.source); } catch { /* best effort rollback */ }
      }
      throw failure('DELETE_FAILED', `Could not move conversation files: ${error?.code || error?.message || error}`, error);
    }
    return { moved: moved.length, trashPath: batch };
  };
}
