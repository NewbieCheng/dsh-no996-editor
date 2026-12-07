// A portable, privacy-minimal report. Existing detailed logs remain local to the
// original log center; do not include exception text, paths, URLs or RPC bodies.
const layers = new Set(['host', 'ui', 'rpc', 'sse', 'native-agent', 'studio-upstream', 'auth', 'media']);
const levels = new Set(['error', 'warn', 'info']);
const phases = new Set(['browser', 'before-headers', 'response-body', 'complete']);
const code = /^[A-Z][A-Z0-9_]{2,63}$/;
const trace = /^(?:(?:project|ui|http|req|rpc|bind|sse)-[a-z0-9-]{4,48})$/i;
const project = /^[A-Za-z0-9_-]{6,40}$/;
const time = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : '';
const ms = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.min(86_400_000, Math.round(value)) : null;
const version = value => typeof value === 'string' && /^[v\d][0-9A-Za-z.+-]{0,47}$/.test(value) ? value : 'unknown';

export function diagnosticSnapshotEntry(entry) {
  return {
    ts: time(entry?.ts), level: levels.has(entry?.level) ? entry.level : 'info', layer: layers.has(entry?.layer) ? entry.layer : 'host',
    code: typeof entry?.code === 'string' && code.test(entry.code) ? entry.code : 'UNCLASSIFIED',
    traceId: typeof entry?.traceId === 'string' && trace.test(entry.traceId) ? entry.traceId : '',
    projectId: typeof entry?.projectId === 'string' && project.test(entry.projectId) ? entry.projectId : '',
    httpStatus: Number.isInteger(entry?.httpStatus) && entry.httpStatus >= 100 && entry.httpStatus <= 599 ? entry.httpStatus : null,
    durationMs: ms(entry?.durationMs), phase: phases.has(entry?.detail?.phase) ? entry.detail.phase : '',
    upstreamHeadersMs: ms(entry?.detail?.upstreamHeadersMs),
  };
}

export async function createDiagnosticSnapshot(log, { pluginVersion, openfilmVersion, waitMs = 1200 } = {}) {
  let timer;
  let persisted;
  try {
    persisted = await Promise.race([
      Promise.resolve().then(() => log.list({ days: 1, limit: 80 })),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), waitMs); }),
    ]);
  } catch { /* disk unavailable; still show current process evidence */ }
  finally { clearTimeout(timer); }
  const source = Array.isArray(persisted?.items) ? 'recent' : 'memory';
  const entries = source === 'recent' ? persisted.items : (log.tail?.(80) ?? []).slice().reverse();
  return {
    schema: 1, exportedAt: new Date().toISOString(), pluginVersion: version(pluginVersion), openfilmVersion: version(openfilmVersion),
    platform: process.platform, node: process.version, source,
    entries: entries.slice(0, 80).map(diagnosticSnapshotEntry),
  };
}
