/** Desktop forwarding can return a bare 400 even when Studio is ready. */
export async function startDesktopStudio(bootstrap, consoleFallback, signal) {
  try { return await bootstrap(signal); }
  catch (error) {
    if (signal?.aborted || error?.code) throw error;
    if (error?.httpStatus === 400 && error.emptyResponse === true) {
      try { return await consoleFallback(signal); }
      catch (fallbackError) {
        if (signal?.aborted || /HTTP 503\b/.test(fallbackError?.message)) throw fallbackError;
        throw error;
      }
    }
    if (Number.isInteger(error?.httpStatus) && error.httpStatus !== 404) throw error;
    return consoleFallback(signal);
  }
}

const CODES = new Set(['PANEL_BOOTSTRAP_FAILED', 'IFRAME_SILENT_TIMEOUT', 'RESTART_REQUIRED', 'VERSION_INCOMPATIBLE', 'OFFICIAL_SHELL_UNAVAILABLE', 'STUDIO_START', 'STUDIO_CLOSE', 'STUDIO_DEPENDENCY', 'STUDIO_PROXY_LISTEN_FAILED', 'STUDIO_DISPOSED', 'DSH_ORIGIN_REJECTED', 'DSH_SESSION_REQUIRED', 'DSH_BROWSER_REQUIRED']);

/** One allowlist for every surface that shows a failure code. */
export function safeStudioFailureCode(code) {
  return CODES.has(code) ? code : 'PANEL_BOOTSTRAP_FAILED';
}

/** The shareable report is assembled from an allowlist, never raw error text or iframe data. */
export function studioFailureSummary({ code, httpStatus, traceId, at = new Date(), attempt = 0 } = {}) {
  const safeCode = safeStudioFailureCode(code);
  const stage = safeCode === 'IFRAME_SILENT_TIMEOUT' ? 'shell-boot' : 'host-bootstrap';
  return ['No996 Studio · Startup diagnostic', `Time: ${at.toISOString()}`, `Stage: ${stage}`,
    `Code: ${safeCode}`, Number.isInteger(httpStatus) && httpStatus >= 400 && httpStatus <= 599 ? `HTTP: ${httpStatus}` : '',
    safeCode === 'STUDIO_PROXY_LISTEN_FAILED' && /^bind-[0-9a-f]{8}$/.test(traceId || '') ? `Trace: ${traceId}` : '',
    `Attempt: ${Number.isSafeInteger(attempt) && attempt >= 0 ? attempt + 1 : 1}`].filter(Boolean).join('\n');
}
