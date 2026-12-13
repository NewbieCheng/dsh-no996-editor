import { createNativeError, ERROR_CODES, serializeNativeError } from '../../contracts/errors.mjs';
import { admitBrowser } from '../../studio/studio-controller/browser-admission.mjs';

export function createAccessGuard(ctx) {
  function requireBrowserAccess(req, peer) {
    if (!ctx?.connection || typeof ctx.connection.admit !== 'function') {
      throw createNativeError({
        code: ERROR_CODES.ACCESS_DENIED,
        message: 'Host connection service unavailable',
        stage: 'access-guard',
      });
    }
    const result = admitBrowser(ctx, req, peer);
    if ('rejection' in result) {
      throw createNativeError({
        code: ERROR_CODES.ACCESS_DENIED,
        message: result.browserRequired
          ? 'Browser or desktop session required for this operation'
          : 'Authentication required',
        retryable: false,
        stage: 'access-guard',
        details: { rejection: result.rejection },
      });
    }
    return result.peer;
  }

  function sendError(res, err, stage = 'host') {
    const body = serializeNativeError(err, stage);
    const status = Number.isInteger(err?.httpStatus) ? err.httpStatus : 500;
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  }

  function sendJson(res, status, data) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  }

  return {
    requireBrowserAccess,
    sendError,
    sendJson,
  };
}
