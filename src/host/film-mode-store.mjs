/**
 * Durable 制片模式 per DSH session.
 *
 * Same directory and same write discipline as `preferences.json` and
 * `studio-prefs.json` in this package: read once, keep the parsed map in
 * memory, write a debounced whole-file rename. A broken or unreadable file is
 * "no stored mode", never an exception — the composer then shows the default.
 *
 * Bounded by LRU on `updatedAt` so a year of sessions cannot grow one file.
 */
import { readFileSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { normalizeWorkModeState } from '../native/work-mode.mjs';

export const FILM_MODE_FILE = 'film-modes.json';
const CAP = 200;

export function defaultFilmModePath(home = process.env.DSH_HOME || join(homedir(), '.dsh')) {
  return join(home, 'no996-openfilm', FILM_MODE_FILE);
}

/**
 * @param {{ file?: string | null, cap?: number }} [options]
 *   `file: null` keeps everything in memory (tests).
 */
export function createFilmModeStore({ file = defaultFilmModePath(), cap = CAP } = {}) {
  let loaded = false;
  let sessions = new Map();
  let timer = null;
  let writing = Promise.resolve();

  function ensureLoaded() {
    if (loaded || !file) { loaded = true; return; }
    loaded = true;
    try {
      // Synchronous by design: one small file, read once, before the first answer
      // to a UI question; an async first read would race the composer's mount.
      const raw = requireRead(file);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const source = parsed && typeof parsed === 'object' && parsed.sessions && typeof parsed.sessions === 'object'
        ? parsed.sessions : {};
      for (const [id, state] of Object.entries(source)) {
        if (typeof id !== 'string' || !id) continue;
        sessions.set(id, normalizeWorkModeState(state));
      }
    } catch { /* unreadable or malformed: behave as empty */ }
  }

  function trim() {
    // Map iteration order is insertion order, and `set` re-inserts (see below),
    // so the front of the map is always the least recently written session.
    while (sessions.size > cap) {
      const oldest = sessions.keys().next();
      if (oldest.done) return;
      sessions.delete(oldest.value);
    }
  }

  function schedule() {
    if (!file) return;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      const payload = JSON.stringify({
        version: 1,
        sessions: Object.fromEntries(sessions),
      });
      writing = writing
        .then(async () => {
          await mkdir(dirname(file), { recursive: true });
          const tmp = `${file}.${process.pid}.tmp`;
          await writeFile(tmp, payload, 'utf8');
          await rename(tmp, file);
        })
        .catch(() => { /* a failed write must not break the conversation */ });
    }, 120);
    timer.unref?.();
  }

  return Object.freeze({
    /** Stored state for one session, or `undefined` when it never chose one. */
    get(sessionId) {
      if (typeof sessionId !== 'string' || !sessionId) return undefined;
      ensureLoaded();
      const found = sessions.get(sessionId);
      return found ? { ...found } : undefined;
    },
    set(sessionId, state) {
      if (typeof sessionId !== 'string' || !sessionId) return undefined;
      ensureLoaded();
      const normalized = normalizeWorkModeState(state);
      // Re-insert so this session becomes the newest entry for the LRU cap.
      sessions.delete(sessionId);
      sessions.set(sessionId, normalized);
      trim();
      schedule();
      return { ...normalized };
    },
    clear(sessionId) {
      ensureLoaded();
      if (!sessions.delete(sessionId)) return false;
      schedule();
      return true;
    },
    /** Test hook: write now and resolve when the file is on disk. */
    async flush() {
      if (timer) { clearTimeout(timer); timer = null; schedule(); }
      await writing;
      if (timer) {
        clearTimeout(timer);
        timer = null;
        const payload = JSON.stringify({ version: 1, sessions: Object.fromEntries(sessions) });
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, payload, 'utf8');
      }
      return true;
    },
    size() { ensureLoaded(); return sessions.size; },
  });
}

function requireRead(file) {
  // One small synchronous read at first use: the composer may ask before any
  // await would resolve, and an async first read would paint the default mode
  // and then jump. Never called on a hot path.
  return readFileSync(file, 'utf8');
}
