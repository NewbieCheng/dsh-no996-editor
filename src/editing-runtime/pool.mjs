import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { createEditingRuntimeWorker } from './worker.mjs';

function positiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function idleMillis(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

/**
 * Bounded, on-demand official DSH worker pool for the original Studio.
 *
 * A key is sticky: every request that asks for the same key reaches the same
 * worker. A worker is started only by acquire(), may serve concurrent requests
 * for that key, and is stopped after idleMs with no active HTTP/RPC/SSE/WS
 * activity. If all slots are busy, another key queues instead of exceeding the
 * configured worker limit. There is deliberately no fallback to the desktop A
 * runtime on failure.
 */
export function createEditingRuntimePool({
  root = process.env.NO996_EDITING_RUNTIME_ROOT || join(homedir(), 'no996-openfilm', 'editing-runtime'),
  maxWorkers = process.env.NO996_EDITING_RUNTIME_MAX_WORKERS ?? 2,
  idleMs = process.env.NO996_EDITING_RUNTIME_IDLE_MS ?? 60_000,
  createWorker = options => createEditingRuntimeWorker(options),
  librarySource,
  onRetire,
  now = () => Date.now(),
  log,
} = {}) {
  const baseRoot = resolve(root);
  const limit = positiveInt(maxWorkers, 2);
  const ttl = idleMillis(idleMs, 60_000);
  if (typeof createWorker !== 'function') throw new TypeError('createWorker must be a function');
  if (onRetire !== undefined && typeof onRetire !== 'function') throw new TypeError('onRetire must be a function');
  const entries = new Map();
  const waiters = [];
  let nextId = 1;
  let disposed = false;
  const metrics = { started: 0, stopped: 0, startLatencyMs: [], stopLatencyMs: [] };
  const debug = (event, fields = {}) => { try { log?.(event, fields); } catch { /* diagnostics only */ } };

  function status() {
    return Object.freeze({
      maxWorkers: limit,
      idleMs: ttl,
      disposed,
      waiting: waiters.length,
      workers: [...entries.values()].map(entry => Object.freeze({
        id: entry.id, key: entry.key, state: entry.state, pid: entry.pid,
        root: entry.root, active: entry.active, lastUsedAt: entry.lastUsedAt, startedAt: entry.startedAt,
      })),
      metrics: Object.freeze({
        started: metrics.started, stopped: metrics.stopped,
        lastStartMs: metrics.startLatencyMs.at(-1) ?? null,
        lastStopMs: metrics.stopLatencyMs.at(-1) ?? null,
      }),
    });
  }

  function wakeWaiters() {
    if (disposed) {
      while (waiters.length) waiters.shift().reject(Object.assign(new Error('Editing runtime pool is disposed'), { code: 'EDITING_WORKER_POOL_DISPOSED' }));
      return;
    }
    const wake = waiters.splice(0);
    for (const waiter of wake) waiter.resolve();
  }

  function clearIdle(entry) {
    if (entry.idleTimer) { clearTimeout(entry.idleTimer); entry.idleTimer = null; }
  }

  function scheduleIdle(entry) {
    clearIdle(entry);
    if (disposed || entry.active > 0 || entry.state !== 'ready' || entry.stopping) return;
    if (waiters.length && entries.size >= limit) { void retire(entry, 'reclaim-for-waiter'); return; }
    entry.idleTimer = setTimeout(() => { entry.idleTimer = null; void idleReap(entry); }, ttl);
    entry.idleTimer.unref?.();
  }

  async function idleReap(entry) {
    if (entries.get(entry.key) !== entry || entry.active > 0 || entry.state !== 'ready') return;
    if (now() - entry.lastUsedAt < ttl) { scheduleIdle(entry); return; }
    debug('editing-worker-idle', { id: entry.id, key: entry.key, idleMs: now() - entry.lastUsedAt });
    await retire(entry, 'idle');
    wakeWaiters();
  }

  async function retire(entry, reason) {
    if (!entry || entry.stopping) return entry?.stopping;
    clearIdle(entry);
    entry.stopping = (async () => {
      const started = now();
      const wasReady = entry.state === 'ready';
      // Withdraw cached cookies/origins before stopping the process: a request
      // arriving at the idle boundary must acquire a fresh worker, never race
      // the one being retired.
      entry.state = 'stopping';
      try { onRetire?.(entry.key, entry.id, reason); } catch { /* listener must not keep a dead worker reachable */ }
      try { await entry.worker.stop(reason); } catch { /* process kill is best-effort; entry is still discarded */ }
      if (entries.get(entry.key) === entry) entries.delete(entry.key);
      entry.state = 'stopped';
      if (wasReady) { metrics.stopped += 1; metrics.stopLatencyMs.push(Math.max(0, now() - started)); if (metrics.stopLatencyMs.length > 32) metrics.stopLatencyMs.shift(); }
      debug('editing-worker-retired', { id: entry.id, key: entry.key, reason, ms: now() - started });
      if (waiters.length) wakeWaiters();
    })();
    return entry.stopping;
  }

  function makeDescriptor(entry) {
    return Object.freeze({
      id: entry.id,
      key: entry.key,
      root: entry.root,
      get url() { return entry.webUrl; },
      get pid() { return entry.pid; },
      /** Mark an in-flight HTTP/RPC/SSE/WS operation; returned release is idempotent. */
      begin() {
        if (entry.state !== 'ready' || entry.stopping || entries.get(entry.key) !== entry) return () => {};
        entry.active += 1;
        clearIdle(entry);
        entry.lastUsedAt = now();
        let ended = false;
        return () => {
          if (ended) return;
          ended = true;
          entry.active = Math.max(0, entry.active - 1);
          entry.lastUsedAt = now();
          scheduleIdle(entry);
          if (waiters.length) wakeWaiters();
        };
      },
      touch() { if (entries.get(entry.key) === entry && entry.state === 'ready') { entry.lastUsedAt = now(); scheduleIdle(entry); } },
    });
  }

  function waitForCapacity() {
    return new Promise((resolveWait, rejectWait) => waiters.push({ resolve: resolveWait, reject: rejectWait }));
  }

  function chooseIdleVictim() {
    let chosen = null;
    for (const entry of entries.values()) {
      if (entry.stopping || entry.state !== 'ready' || entry.active > 0) continue;
      if (!chosen || entry.lastUsedAt < chosen.lastUsedAt) chosen = entry;
    }
    return chosen;
  }

  async function acquire(rawKey = 'default') {
    const key = String(rawKey || 'default');
    if (!key || key.length > 128) throw Object.assign(new Error('Invalid editing worker key'), { code: 'EDITING_WORKER_KEY_INVALID' });
    for (;;) {
      if (disposed) throw Object.assign(new Error('Editing runtime pool is disposed'), { code: 'EDITING_WORKER_POOL_DISPOSED' });
      const existing = entries.get(key);
      if (existing) {
        await existing.ready;
        if (existing.stopping) { await existing.stopping; continue; }
        existing.lastUsedAt = now();
        return existing.descriptor;
      }
      if (entries.size >= limit) {
        const victim = chooseIdleVictim();
        if (victim) { await retire(victim, 'capacity'); continue; }
        await waitForCapacity();
        continue;
      }
      const id = `w${nextId++}`;
      // Process IDs and credentials rotate; the editing profile must not.
      // Standalone smoke workers without a desktop library stay disposable.
      const root = librarySource ? join(baseRoot, 'profiles', createHash('sha256')
        .update(JSON.stringify([librarySource.desktop, librarySource.studio, key])).digest('hex').slice(0, 24))
        : join(baseRoot, 'workers', id);
      const entry = { id, key, root, worker: null, descriptor: null, state: 'starting', pid: null, webUrl: null, active: 0, lastUsedAt: now(), startedAt: now(), idleTimer: null, stopping: null, ready: null };
      entries.set(key, entry);
      entry.ready = (async () => {
        const started = now();
        try {
          entry.worker = createWorker({ id, key, root, librarySource: librarySource && {
            ...librarySource, ...(key === 'studio' ? { previousWorkers: join(baseRoot, 'workers') } : {}),
          } });
          if (!entry.worker || typeof entry.worker.start !== 'function' || typeof entry.worker.stop !== 'function') throw new Error('Invalid editing worker factory result');
          const ready = await entry.worker.start();
          entry.pid = ready?.pid ?? entry.worker.status?.().pid ?? null;
          entry.webUrl = ready?.webUrl || (ready?.webOrigin && ready?.token ? `${ready.webOrigin}/?token=${ready.token}` : '');
          if (!entry.webUrl) throw new Error('Editing worker did not publish its authenticated URL');
          entry.descriptor = makeDescriptor(entry);
          entry.state = 'ready';
          entry.lastUsedAt = now();
          metrics.started += 1;
          metrics.startLatencyMs.push(Math.max(0, now() - started));
          if (metrics.startLatencyMs.length > 32) metrics.startLatencyMs.shift();
          debug('editing-worker-ready', { id, key, ms: now() - started, pid: entry.pid });
          return entry;
        } catch (error) {
          if (entries.get(key) === entry) entries.delete(key);
          entry.state = 'failed';
          try { await entry.worker?.stop?.('start-failed'); } catch { /* best effort */ }
          wakeWaiters();
          throw Object.assign(new Error('Editing worker failed to start'), { code: 'EDITING_WORKER_START_FAILED', cause: error });
        }
      })();
      return entry.ready.then(readyEntry => readyEntry.descriptor);
    }
  }

  async function dispose(reason = 'pool-dispose') {
    if (disposed) return { disposed: true };
    disposed = true;
    wakeWaiters();
    const current = [...new Set(entries.values())];
    await Promise.all(current.map(entry => retire(entry, reason)));
    entries.clear();
    return { disposed: true };
  }

  return Object.freeze({ acquire, dispose, status, baseRoot, maxWorkers: limit, idleMs: ttl });
}
