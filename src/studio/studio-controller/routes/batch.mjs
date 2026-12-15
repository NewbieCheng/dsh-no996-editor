import { admitBrowser } from '../browser-admission.mjs';
import { readJsonBody } from '../http-body.mjs';
import { resolveWorkPreview } from '../../../project/work-preview.mjs';

/**
 * The batch panel's only door: one browser route, a small set of actions.
 *
 * The authenticated browser can read batches and open an exact work. It cannot
 * start a batch: dispatch is gated by confirmation in the active film turn.
 * `getService` is a function because the service
 * (and the Studio it talks to) is created on first use and can be replaced when
 * Studio restarts.
 */
export function createBatchRoutes({ ctx, register, track, getService, getStudio, getWorkTree, setDirector }) {
  const path = '/api/no996-openfilm/batch';
  const handler = async (req, res, peer) => {
    res.setHeader('cache-control', 'no-store');
    res.setHeader('content-type', 'application/json; charset=utf-8');
    const refusal = (status, code) => { res.writeHead(status).end(JSON.stringify({ code })); };
    if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
    /* 剪辑台代理源上调用时（P0′）：代理已用编辑器会话校验过这个浏览器，
       Host 的 cookie 在代理源上不存在，二次 admit 只会把合法请求判成 403。 */
    if (!req.__no996TrustedEditor) {
      const admission = admitBrowser(ctx, req, peer);
      if ('rejection' in admission) {
        refusal(
          admission.rejection,
          admission.browserRequired ? 'DSH_BROWSER_REQUIRED' : (admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED'),
        );
        return;
      }
    }

    const body = await readJsonBody(req, 32 * 1024);
    const action = typeof body.action === 'string' ? body.action : '';
    if (action === 'start') { refusal(403, 'BATCH_CONFIRMATION_REQUIRED'); return; }
    if (!['capability', 'read', 'binding', 'list', 'listPage', 'preview', 'workTree', 'setDirector', 'open'].includes(action)) {
      refusal(400, 'BATCH_ACTION');
      return;
    }

    let service;
    try {
      service = await getService();
    } catch (error) {
      res.writeHead(503).end(JSON.stringify({ code: 'BATCH_UNAVAILABLE', message: String(error?.message ?? error).slice(0, 200) }));
      return;
    }

    try {
      if (action === 'capability') {
        res.writeHead(200).end(JSON.stringify(service.describe()));
        return;
      }
      if (action === 'read') {
        res.writeHead(200).end(JSON.stringify(service.read(requireText(body.batchId, 'batchId'))));
        return;
      }
      if (action === 'list') {
        const projectId = typeof body.projectId === 'string' && body.projectId ? body.projectId : undefined;
        const conversation = typeof body.conversation === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(body.conversation) ? body.conversation : undefined;
        if (body.conversation !== undefined && !conversation) { refusal(400, 'BATCH_INPUT'); return; }
        res.writeHead(200).end(JSON.stringify({ batches: service.list(projectId, conversation) }));
        return;
      }
      if (action === 'listPage') {
        const projectId = typeof body.projectId === 'string' && body.projectId ? body.projectId : undefined;
        const conversation = typeof body.conversation === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(body.conversation) ? body.conversation : undefined;
        if (body.conversation !== undefined && !conversation) { refusal(400, 'BATCH_INPUT'); return; }
        const cursor = Number.isInteger(body.cursor) && body.cursor >= 0 ? body.cursor : 0;
        const limit = Number.isInteger(body.limit) && body.limit > 0 ? Math.min(100, body.limit) : 20;
        res.writeHead(200).end(JSON.stringify(service.listPage(projectId, {
          conversation,
          strictConversation: body.strictConversation === true,
          cursor,
          limit,
        })));
        return;
      }
      if (action === 'preview') {
        const preview = await resolveWorkPreview({
          batchService: service,
          studio: typeof getStudio === 'function' ? await getStudio() : null,
          projectId: requireText(body.projectId, 'projectId'),
          batchId: requireText(body.batchId, 'batchId'),
          workId: requireText(body.workId, 'workId'),
          expectedRevision: body.expectedRevision,
        });
        res.writeHead(200).end(JSON.stringify(preview));
        return;
      }
      if (action === 'setDirector') {
        if (typeof setDirector !== 'function') { refusal(503, 'WORK_TREE_UNAVAILABLE'); return; }
        const sessionId = body.sessionId === null ? null : requireText(body.sessionId, 'sessionId');
        const result = await setDirector(requireText(body.projectId, 'projectId'), sessionId);
        res.writeHead(200).end(JSON.stringify(result));
        return;
      }
      if (action === 'workTree') {
        if (typeof getWorkTree !== 'function') { refusal(503, 'WORK_TREE_UNAVAILABLE'); return; }
        const tree = await getWorkTree(requireText(body.projectId, 'projectId'), {
          cursor: Number.isInteger(body.cursor) && body.cursor >= 0 ? body.cursor : 0,
          limit: Number.isInteger(body.limit) && body.limit > 0 ? Math.min(100, body.limit) : 50,
          query: typeof body.query === 'string' ? body.query : '',
        });
        res.writeHead(200).end(JSON.stringify(tree));
        return;
      }
      if (action === 'binding') {
        res.writeHead(200).end(JSON.stringify(service.binding(requireText(body.batchId, 'batchId'), requireText(body.workId, 'workId'))));
        return;
      }
      if (action === 'open') {
        const binding = await service.open(requireText(body.batchId, 'batchId'), requireText(body.workId, 'workId'));
        if (!binding.workProjectId) {
          res.writeHead(409).end(JSON.stringify({ code: 'BATCH_WORK_NOT_READY', message: '这条影片还没有自己的草稿' }));
          return;
        }
        if (binding.chatUnbound || !binding.conversation) { refusal(409, 'BATCH_CHILD_CHAT_UNAVAILABLE'); return; }
        res.writeHead(200).end(JSON.stringify({ projectId: binding.workProjectId, childId: binding.childId ?? null, conversation: binding.conversation, state: binding.state }));
        return;
      }
    } catch (error) {
      const code = typeof error?.code === 'string' && /^[A-Z0-9_]{3,64}$/.test(error.code) ? error.code : 'BATCH_FAILED';
      const status = code === 'BATCH_NOT_FOUND' || code === 'BATCH_WORK_NOT_FOUND' ? 404
        : code === 'WORK_PREVIEW_FORBIDDEN' ? 403
        : ['BATCH_REVISION_CONFLICT', 'BATCH_WORK_NOT_READY', 'BATCH_PART_UNOPENED'].includes(code) ? 409
        : code.startsWith('BATCH_INPUT') || code.startsWith('WORK_PREVIEW_INPUT') || code.startsWith('SUBAGENT_') ? 400
        : (Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 ? error.status : 500);
      res.writeHead(status).end(JSON.stringify({ code, message: String(error?.message ?? error).slice(0, 300) }));
    }
  };
  const dispose = track(register({ kind: 'exact', path, handler }));
  /* 剪辑台代理源需要同源直接调用它（P0′）：代理自己已完成编辑器会话校验。 */
  dispose.handler = (req, res, peer) => {
    req.__no996TrustedEditor = true;
    return handler(req, res, peer);
  };
  dispose.path = path;
  return dispose;
}

function requireText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw Object.assign(new Error(`${field} is required`), { code: 'BATCH_INPUT' });
  return value.trim();
}
