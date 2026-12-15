/**
 * Experimental Canvas Pause Policy (M2 C01–C03).
 *
 * Canvas is an experimental feature temporarily paused for user operations.
 * Existing `.openfilm/canvas.json` / `.openfilm/canvases/*.json` data is
 * preserved untouched on disk; all UI mounts and Host write routes fail closed.
 */

export const CANVAS_PAUSED = true;

export const CANVAS_PAUSE_COPY = Object.freeze({
  badge: '实验功能 · 暂不可用',
  title: '画布暂不可用',
  body: '画布是实验功能，目前暂停开放。已有画布内容会保留。',
  action: '返回剪辑',
  fallbackAction: '返回视频创作台',
});

const CANVAS_ROUTE_RE = /^\/api\/(?:plugins\/canvas(?:\/|$)|projects\/[A-Za-z0-9_-]{6,40}\/canvas(?:\/|$))/i;
const CANVAS_FILE_RE = /(?:^|\/)\.openfilm\/(?:canvas\.json|canvases\/[^/]+\.json)$/i;
const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function isCanvasWriteRequest(method, pathname) {
  const m = String(method || 'GET').toUpperCase();
  if (READ_ONLY_METHODS.has(m)) return false;
  const path = String(pathname || '');
  if (CANVAS_ROUTE_RE.test(path)) return true;
  if (CANVAS_FILE_RE.test(path)) return true;
  return false;
}

export function canvasPausedPayload() {
  return {
    ok: false,
    code: 'CANVAS_PAUSED',
    paused: true,
    badge: CANVAS_PAUSE_COPY.badge,
    title: CANVAS_PAUSE_COPY.title,
    message: CANVAS_PAUSE_COPY.body,
  };
}
