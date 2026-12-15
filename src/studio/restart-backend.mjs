import { isStudioDependencyFailure } from './panel-failure.mjs';

export const STUDIO_WAIT_SECONDS = 45;
export const STUDIO_WAIT_MS = STUDIO_WAIT_SECONDS * 1000;

// A timeout stops waiting, not the underlying teardown. Keep it single-flight
// until teardown really settles, so retries never launch a second restart.
export function createBackendRestart({ close, start, log, timeoutMs = STUDIO_WAIT_MS }) {
  let pending;
  return async function restart() {
    if (pending) return { ok: false, code: 'RESTART_IN_PROGRESS' };
    let stage = 'close';
    const task = Promise.resolve().then(async () => {
      log?.warn('backend-restart', { stage });
      await close();
      stage = 'start';
      log?.info('backend-restart', { stage });
      await start();
      log?.info('backend-restart', { stage: 'done' });
      return { ok: true };
    }).catch(error => {
      const candidate = error?.code;
      const code = isStudioDependencyFailure(candidate) || ['RESTART_REQUIRED', 'STUDIO_START', 'STUDIO_CLOSE', 'OFFICIAL_SHELL_UNAVAILABLE'].includes(candidate) ? candidate : 'RESTART_FAILED';
      log?.warn('backend-restart-failed', { stage, code });
      return { ok: false, code };
    }).finally(() => { pending = undefined; });
    pending = task;
    let timer;
    try {
      return await Promise.race([task, new Promise(resolve => {
        timer = setTimeout(() => {
          log?.warn('backend-restart-timeout', { stage, timeoutMs });
          resolve({ ok: false, code: 'RESTART_TIMEOUT' });
        }, timeoutMs);
      })]);
    } finally { clearTimeout(timer); }
  };
}

export async function requestBackendRestart(fetcher = fetch, timeoutMs = STUDIO_WAIT_MS) {
  try {
    const response = await fetcher('/api/no996-openfilm/restart-backend', {
      method: 'POST', credentials: 'same-origin', signal: AbortSignal.timeout(timeoutMs),
    });
    const result = await response.json();
    if (response.ok && result?.ok === true) return { ok: true };
    return { ok: false, code: result?.code };
  } catch (error) {
    return { ok: false, code: error?.name === 'TimeoutError' ? 'RESTART_TIMEOUT' : 'RESTART_FAILED' };
  }
}
