/**
 * Lightweight replacement for A's embedded Studio runtime in experimental
 * mode. It owns only the authenticated worker tunnel: no pinned Studio child,
 * no browser listener of its own, no project/session state on A.
 */
export function createEditingWorkerRuntime({ upstream, onReady, onClose, isDisposed = () => false } = {}) {
  if (!upstream || typeof upstream.start !== 'function' || typeof upstream.close !== 'function') {
    throw new TypeError('editing worker runtime requires a tunnel upstream');
  }
  if (onReady !== undefined && typeof onReady !== 'function') throw new TypeError('onReady must be a function');
  if (onClose !== undefined && typeof onClose !== 'function') throw new TypeError('onClose must be a function');
  let ready = false;
  let starting = null;
  let closing = null;
  let closed = false;

  function status() {
    let port = null;
    try { port = Number(new URL(upstream.origin).port) || null; } catch { /* not listening */ }
    return Object.freeze({ running: ready, port: ready ? port : null });
  }

  async function ensureStarted() {
    if (closing) await closing;
    if (closed) throw Object.assign(new Error('Studio disposed'), { code: 'EDITING_WORKER_DISPOSED' });
    if (ready) return status();
    if (starting) return starting;
    starting = (async () => {
      try {
        await upstream.start();
        if (isDisposed()) throw Object.assign(new Error('Studio disposed'), { code: 'EDITING_WORKER_DISPOSED' });
        if (onReady) await onReady(upstream);
        ready = true;
        return status();
      } catch (error) {
        ready = false;
        throw error;
      } finally {
        starting = null;
      }
    })();
    return starting;
  }

  async function close() {
    if (closing) return closing;
    if (closed) return { closed: true };
    closing = (async () => {
      ready = false;
      try { await upstream.close(); } finally {
        try { await onClose?.(); } finally { closed = true; closing = null; }
      }
    })();
    return closing;
  }

  return Object.freeze({
    ensureStarted,
    close,
    status,
    health: async () => status(),
  });
}
