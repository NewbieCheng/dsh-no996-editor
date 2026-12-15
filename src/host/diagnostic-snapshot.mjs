// A portable, privacy-minimal report. Existing detailed logs remain local to the
// original log center; do not include exception text, paths, URLs or RPC bodies.
const layers = new Set(['host', 'ui', 'rpc', 'sse', 'native-agent', 'studio-upstream', 'auth', 'media']);
const levels = new Set(['error', 'warn', 'info']);
const marketFactors = new Set(['unconfigured', 'timeout', 'transport', 'upstream-status', 'body-read', 'size-limit', 'invalid-json', 'invalid-catalog']);
const status = n => Number.isInteger(n) && n >= 100 && n <= 599 ? n : null;
const phases = new Set(['browser', 'before-headers', 'response-body', 'complete', 'probe', 'wave', 'first-frame']);
const channels = new Set(['template:market-refresh', 'project:read', 'project:media', 'project:preview', 'project:media-probe', 'stream:events']);
const mediaFactors = new Set(['media-timeout', 'media-transport', 'media-http', 'media-rejected']);
const mediaTypes = new Set(['page', 'audio', 'video', 'image', 'other']);
const code = /^[A-Z][A-Z0-9_]{2,63}$/;
const trace = /^(?:(?:project|ui|http|req|rpc|bind|sse)-[a-z0-9-]{4,48})$/i;
const project = /^[A-Za-z0-9_-]{6,40}$/;
const time = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : '';
const ms = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.min(86_400_000, Math.round(value)) : null;
const version = value => typeof value === 'string' && /^[v\d][0-9A-Za-z.+-]{0,47}$/.test(value) ? value : 'unknown';

function scriptReason(entry) {
  if (entry?.code !== 'JS_ERROR') return '';
  const message = String(entry.detail?.message || entry.summary || '').slice(0, 500);
  const react = /Minified React error #(\d{1,4})\b/.exec(message);
  if (react) return `React #${react[1]}`;
  return /PROJECT_LIBRARY_RENDER|ReferenceError|TypeError|SyntaxError|RangeError/.exec(message)?.[0] ?? '';
}

export function diagnosticSnapshotEntry(entry) {
  const detail = entry?.detail;
  const id = entry?.projectId || (channels.has(entry?.channel) && detail?.projectId);
  return {
    ts: time(entry?.ts), level: levels.has(entry?.level) ? entry.level : 'info', layer: layers.has(entry?.layer) ? entry.layer : 'host',
    code: typeof entry?.code === 'string' && code.test(entry.code) ? entry.code : 'UNCLASSIFIED',
    traceId: typeof entry?.traceId === 'string' && trace.test(entry.traceId) ? entry.traceId : '',
    projectId: typeof id === 'string' && project.test(id) ? id : '',
    ...(entry?.pluginVersion ? { pluginVersion: version(entry.pluginVersion) } : {}),
    ...(entry?.code === 'JS_ERROR' ? { reason: scriptReason(entry) } : {}),
    httpStatus: status(entry?.httpStatus),
    channel: channels.has(entry?.channel) ? entry.channel : '',
    factor: entry?.channel === 'template:market-refresh' && marketFactors.has(detail?.marketFailure) ? detail.marketFailure :
      entry?.channel === 'project:media' && mediaFactors.has(detail?.factor) ? detail.factor : '',
    ...(entry?.channel === 'project:media' && mediaTypes.has(detail?.mediaType) ? { mediaType: detail.mediaType } : {}),
    ...(entry?.layer === 'sse' && Number.isSafeInteger(detail?.attempts) && detail.attempts >= 0 ? { attempts: detail.attempts } : {}),
    upstreamStatus: entry?.channel === 'template:market-refresh' ? status(entry?.detail?.upstreamStatus) : null,
    durationMs: ms(entry?.durationMs ?? detail?.durationMs), phase: phases.has(entry?.detail?.phase) ? entry.detail.phase : '',
    upstreamHeadersMs: ms(entry?.detail?.upstreamHeadersMs),
    ...(entry?.detail?.resultCode && /^[A-Z0-9_]{2,48}$/.test(String(entry.detail.resultCode)) ? { resultCode: String(entry.detail.resultCode) } : {}),
    ...(entry?.detail?.outcome && /^(?:ok|denied|error|cancelled)$/.test(String(entry.detail.outcome)) ? { outcome: String(entry.detail.outcome) } : {}),
    ...(entry?.detail?.tool && /^no996_[a-z0-9_]{1,40}$/.test(String(entry.detail.tool)) ? { tool: String(entry.detail.tool) } : {}),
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
    entries: entries.slice(0, 80).map(entry => ({ ...diagnosticSnapshotEntry(entry), current: source === 'memory' || Boolean(log.runId && entry.runId === log.runId && entry.pluginVersion === pluginVersion) })),
  };
}
