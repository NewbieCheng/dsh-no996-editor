/**
 * Host-only view of DSH's durable archive set.
 *
 * Archiving is a Workspace-registry fact, not a Session-header field:
 * `sessionController.list()` has no archived flag, while
 * `workspaceController.follow()` streams `archivedSessionIds` and
 * `archiveSession`/`unarchiveSession` mutate exactly that set. The set is also
 * what the `agent/pre-step` gate reads, so an archived Session ends every new
 * turn as `blocked` — which is why the video bridge must consult this before it
 * sends anything.
 *
 * This module owns one subscription and one Set; it never invents a second
 * record of "archived" and never deletes a Session.
 */
const ID = /^[A-Za-z0-9_-]{8,120}$/;
const failure = (code, message) => Object.assign(new Error(message), { code });

function archiveSet(value) {
  const ids = new Set();
  if (Array.isArray(value)) for (const id of value) if (typeof id === 'string' && ID.test(id)) ids.add(id);
  return ids;
}

/**
 * @param ctx Host context. `workspaceController` is optional: profiles without
 *   it still load the plugin, but archive awareness is reported as unavailable
 *   instead of guessed.
 * @returns frozen capability object; `available` is false when the service is
 *   missing and every mutation rejects with ARCHIVE_UNAVAILABLE.
 */
export function createArchiveWatcher(ctx) {
  const controller = typeof ctx?.get === 'function' ? ctx.get('workspaceController') : undefined;
  const usable = controller && typeof controller.follow === 'function' &&
    typeof controller.archiveSession === 'function' && typeof controller.unarchiveSession === 'function';
  if (!usable) {
    return Object.freeze({
      available: false,
      // Unknown is not "live": callers must not treat a missing service as proof
      // that a Session is open. They may still send and rely on DSH's own gate.
      isArchived: () => false,
      state: () => 'unknown',
      archivedIds: () => [],
      subscribe: () => () => {},
      archive: async () => { throw failure('ARCHIVE_UNAVAILABLE', 'The Workspace registry is not available'); },
      unarchive: async () => { throw failure('ARCHIVE_UNAVAILABLE', 'The Workspace registry is not available'); },
      ready: Promise.resolve(false),
      close: () => {},
    });
  }

  const ids = new Set();
  let pins = new Set();
  let retry;
  const listeners = new Set();
  const abort = new AbortController();
  let closed = false;
  let known = false;
  let resolveReady;
  const ready = new Promise(resolve => { resolveReady = resolve; });

  const publish = () => {
    for (const listener of [...listeners]) {
      try { listener(); } catch { /* one closed view */ }
    }
  };
  const replace = next => {
    ids.clear();
    for (const id of next) ids.add(id);
    known = true;
    publish();
  };
  const settle = value => { const resolve = resolveReady; resolveReady = undefined; resolve?.(value); };

  async function watch() {
    try {
      for await (const frame of controller.follow(abort.signal)) {
        if (closed) break;
        if (!frame || typeof frame !== 'object') continue;
        // `baseline` and `replace` carry the complete filtered state; `archived`
        // carries the complete archive set after one mutation.
        if (frame.type === 'baseline' || frame.type === 'replace') {
          pins = archiveSet(frame.value.pinnedSessionIds);
          replace(archiveSet(frame.value.archivedSessionIds));
        } else if (frame.type === 'pinned') { pins = archiveSet(frame.pinnedSessionIds); publish(); }
        else if (frame.type === 'archived') replace(archiveSet(frame.archivedSessionIds));
        settle(true);
      }
    } catch {
      // Preserve the last display, but never authorize writes against stale state.
    }
    known = false;
    settle(false);
    if (!closed) { retry = setTimeout(watch, 1500); retry.unref?.(); }
  }
  void watch();

  const check = sessionId => {
    if (typeof sessionId !== 'string' || !ID.test(sessionId)) throw failure('ARCHIVE_INPUT', 'A Session ID is required');
  };

  return Object.freeze({
    available: true,
    ready,
    isArchived: sessionId => typeof sessionId === 'string' && ids.has(sessionId),
    state: sessionId => (!known ? 'unknown' : ids.has(sessionId) ? 'archived' : 'live'),
    isPinned: id => pins.has(id),
    async pin(sessionId, value) {
      check(sessionId);
      const result = await (value ? controller.pinSession({ sessionId }) : controller.unpinSession({ sessionId }));
      pins = archiveSet(result.pinnedSessionIds);
      publish();
      if (pins.has(sessionId) !== value) throw failure('PIN_FAILED', 'Pin not confirmed');
    },
    archivedIds: () => [...ids],
    subscribe(listener) {
      if (typeof listener !== 'function') return () => {};
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async archive(sessionId, { stopActivity = false } = {}) {
      check(sessionId);
      if (closed) throw failure('ARCHIVE_CLOSED', 'The archive subscription is closed');
      const value = await controller.archiveSession({ sessionId, ...(stopActivity ? { stopActivity: true } : {}) });
      const next = archiveSet(value?.archivedSessionIds);
      if (!next.has(sessionId)) throw failure('ARCHIVE_FAILED', 'Archive not confirmed');
      replace(next);
      pins.delete(sessionId);
      return { archived: true, archivedIds: [...ids] };
    },
    /** Archive every live conversation of one native Workspace; refuses as a whole if any is working. */
    async archiveAll(workspaceId) {
      if (typeof workspaceId !== 'string' || !workspaceId || typeof controller.archiveAllSessions !== 'function') {
        throw failure('ARCHIVE_UNAVAILABLE', 'Native Workspace archive-all is unavailable');
      }
      const value = await controller.archiveAllSessions({ workspaceId });
      if (!Array.isArray(value?.archivedSessionIds) || !Array.isArray(value?.newlyArchivedSessionIds)) {
        throw failure('ARCHIVE_FAILED', 'Workspace archive-all was not confirmed');
      }
      const next = archiveSet(value.archivedSessionIds);
      replace(next);
      pins = new Set([...pins].filter(id => !value.newlyArchivedSessionIds.includes(id)));
      return { archivedIds: [...ids], newlyArchivedIds: value.newlyArchivedSessionIds };
    },
    async unarchive(sessionId) {
      check(sessionId);
      if (closed) throw failure('ARCHIVE_CLOSED', 'The archive subscription is closed');
      const value = await controller.unarchiveSession({ sessionId });
      const next = archiveSet(value?.archivedSessionIds);
      if (!Array.isArray(value?.archivedSessionIds) || next.has(sessionId)) throw failure('ARCHIVE_FAILED', 'Restore not confirmed');
      replace(next);
      return { archived: false, archivedIds: [...ids] };
    },
    close() {
      if (closed) return;
      closed = true;
      clearTimeout(retry);
      abort.abort();
      listeners.clear();
    },
  });
}
