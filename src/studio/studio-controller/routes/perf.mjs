import { isBrowserPeer } from '../browser-admission.mjs';
import { readJsonBody } from '../http-body.mjs';
import { needsReload, readStudioPrefs, saveStudioPrefs } from '../../studio-prefs.mjs';

/**
 * The performance page's read-only door.
 *
 * It answers one snapshot and nothing else: no reset, no "optimize", no
 * configuration. Same admission as the other panel routes (an admitted DSH
 * connection whose peer is this window's browser peer) — a loopback request
 * without that is not a person using the workbench.
 */
export function createPerfRoutes({ ctx, register, track, metrics }) {
  // 自适应模式的记忆：最近一次驻留采样与上次重建时间。只在本进程内，重启即重置。
  let lastSample = null;
  let lastReloadAt = 0;
  return track(register({
    kind: 'exact',
    path: '/api/no996-openfilm/perf',
    async handler(req, res) {
      res.setHeader('cache-control', 'no-store');
      res.setHeader('content-type', 'application/json; charset=utf-8');
      const refusal = (status, code) => { res.writeHead(status).end(JSON.stringify({ code })); };
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = ctx.connection.admit({ headers: req.headers });
      if ('rejection' in admission) { refusal(admission.rejection, admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED'); return; }
      if (!isBrowserPeer(ctx, req.headers, admission.peer)) { refusal(403, 'DSH_BROWSER_REQUIRED'); return; }

      const body = await readJsonBody(req, 4 * 1024);
      const action = typeof body.action === 'string' ? body.action : '';
      if (action === 'sample') {
        // The page reports what only it can see (its own rebuilds); everything it
        // sends is a number and a short label, never content.
        const kind = typeof body.kind === 'string' ? body.kind : '';
        const ms = Number(body.ms);
        const reason = typeof body.reason === 'string' ? body.reason.slice(0, 40) : undefined;
        let ok = false;
        if (kind === 'enter') ok = metrics.recordEnter(ms);
        else if (kind === 'rebuild') ok = metrics.recordRebuild(ms, { reason });
        else if (kind === 'export') ok = metrics.recordExport(ms);
        else if (kind === 'resident') {
          metrics.recordResident({ memoryMb: body.memoryMb, callbacksPerSecond: body.callbacksPerSecond });
          lastSample = {
            memoryMb: Number(body.memoryMb),
            jankMs: Number(body.jankMs),
            callbacksPerSecond: Number(body.callbacksPerSecond),
            at: Date.now(),
          };
          ok = true;
        }
        if (!ok) { refusal(400, 'PERF_SAMPLE'); return; }
        res.writeHead(204).end();
        return;
      }
      if (action === 'preferences') {
        const prefs = readStudioPrefs();
        res.writeHead(200).end(JSON.stringify({
          prefs,
          decide: { reload: needsReload(prefs, lastSample, lastReloadAt) },
        }));
        return;
      }
      if (action === 'preferences-save') {
        if (!body.prefs || typeof body.prefs !== 'object') { refusal(400, 'PERF_PREFS'); return; }
        const prefs = saveStudioPrefs(body.prefs);
        res.writeHead(200).end(JSON.stringify({ prefs, decide: { reload: needsReload(prefs, lastSample, lastReloadAt) } }));
        return;
      }
      if (action === 'consumed') {
        // 页面已经按建议重建过一次：进入冷却，避免来回切页反复重载。
        lastReloadAt = Date.now();
        res.writeHead(204).end();
        return;
      }
      if (action !== 'snapshot') { refusal(400, 'PERF_ACTION'); return; }

      let snapshot;
      try {
        snapshot = metrics.snapshot();
      } catch {
        res.writeHead(503).end(JSON.stringify({ code: 'PERF_UNAVAILABLE' }));
        return;
      }
      res.writeHead(200).end(JSON.stringify(snapshot));
    },
  }));
}
