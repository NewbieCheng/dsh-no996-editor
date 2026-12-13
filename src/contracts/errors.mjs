function nextTraceId() {
  const id = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2, 14);
  return `ns-${id.slice(0, 12)}`;
}

export const ERROR_CODES = Object.freeze({
  CONFLICT: 'CONFLICT',
  ACCESS_DENIED: 'ACCESS_DENIED',
  OUTCOME_UNKNOWN: 'OUTCOME_UNKNOWN',
  MODEL_UNAVAILABLE: 'MODEL_UNAVAILABLE',
  NOT_FOUND: 'NOT_FOUND',
  INVALID_INPUT: 'INVALID_INPUT',
  MODE_FORBIDDEN: 'MODE_FORBIDDEN',
  MEDIA_UNAVAILABLE: 'MEDIA_UNAVAILABLE',
  CAPACITY_EXCEEDED: 'CAPACITY_EXCEEDED',
  HOST_INACTIVE: 'HOST_INACTIVE',
});

const STATUS_BY_CODE = Object.freeze({
  [ERROR_CODES.CONFLICT]: 409,
  [ERROR_CODES.ACCESS_DENIED]: 403,
  [ERROR_CODES.OUTCOME_UNKNOWN]: 502,
  [ERROR_CODES.MODEL_UNAVAILABLE]: 503,
  [ERROR_CODES.NOT_FOUND]: 404,
  [ERROR_CODES.INVALID_INPUT]: 400,
  [ERROR_CODES.MODE_FORBIDDEN]: 403,
  [ERROR_CODES.MEDIA_UNAVAILABLE]: 503,
  [ERROR_CODES.CAPACITY_EXCEEDED]: 429,
  [ERROR_CODES.HOST_INACTIVE]: 503,
});

const SENSITIVE_KEY_RE = /^(cookie|authorization|token|secret|password|apikey|api_key|ticket|credential|sessionsecret|privatekey)$/i;

function sanitizeDetails(value, depth = 0) {
  if (depth > 4 || value == null) return undefined;
  if (typeof value === 'string') {
    return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 30).map(item => sanitizeDetails(item, depth + 1)).filter(v => v !== undefined);
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(key)) continue;
      if (key === 'stack' || key === 'headers' || key === 'rawBody') continue;
      const clean = sanitizeDetails(val, depth + 1);
      if (clean !== undefined) out[key] = clean;
    }
    return out;
  }
  return undefined;
}

export function httpStatusForCode(code) {
  return STATUS_BY_CODE[code] ?? 500;
}

export function createNativeError({
  code = ERROR_CODES.INVALID_INPUT,
  message = 'Operation failed',
  retryable = false,
  traceId = nextTraceId(),
  stage = 'host',
  details = undefined,
} = {}) {
  const err = new Error(String(message || code));
  err.name = 'NativeStudioError';
  err.code = ERROR_CODES[code] ? code : String(code);
  err.retryable = Boolean(retryable);
  err.traceId = String(traceId);
  err.stage = String(stage);
  err.httpStatus = httpStatusForCode(err.code);
  if (details !== undefined) err.details = sanitizeDetails(details);
  return err;
}

export function serializeNativeError(err, fallbackStage = 'host') {
  if (!err || typeof err !== 'object') {
    return {
      ok: false,
      error: {
        code: ERROR_CODES.INVALID_INPUT,
        message: 'Unknown error',
        retryable: false,
        traceId: nextTraceId(),
        stage: fallbackStage,
      },
    };
  }
  const code = typeof err.code === 'string' && err.code ? err.code : ERROR_CODES.INVALID_INPUT;
  const traceId = typeof err.traceId === 'string' && err.traceId ? err.traceId : nextTraceId();
  const stage = typeof err.stage === 'string' && err.stage ? err.stage : fallbackStage;
  const payload = {
    code,
    message: String(err.message || code).slice(0, 500),
    retryable: Boolean(err.retryable),
    traceId,
    stage,
  };
  if (err.details !== undefined) {
    const clean = sanitizeDetails(err.details);
    if (clean !== undefined) payload.details = clean;
  }
  return { ok: false, error: payload };
}
