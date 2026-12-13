import { isBrowserPeer } from '../browser-admission.mjs';
import { readJsonBody } from '../http-body.mjs';

/**
 * The batch panel's only door: one browser route, a small set of actions.
 *
 * The authenticated browser can read batches and open an exact work. It cannot
 * start a batch: dispatch is gated by confirmation in the active film turn.
 * `getService` is a function because the service
 * (and the Studio it talks to) is created on first use and can be replaced when
 * Studio restarts.
 *
 * Same admission as the other panel routes: an admitted DSH connection whose
 * peer is this window's browser peer. A loopback request without that is not a
 * person using the workbench.
 */
export function createBatchRoutes({ ctx, register, track, getService }) {
  const path = '/api/no996-openfilm/batch';
  const handler = async (req, res) => {
      res.setHeader('cache-control', 'no-store');
      res.setHeader('content-type', 'application/json; charset=utf-8');
      const refusal = (status, code) => { res.writeHead(status).end(JSON.stringify({ code })); };
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      /* 剪辑台代理源上调用时（P0′）：代理已用编辑器会话校验过这个浏览器，
         Host 的 cookie 在代理源上不存在，二次 admit 只会把合法请求判成 403。 */
      if (!req.__no996TrustedEditor) {
        const admission = ctx.connection.admit({ headers: req.headers });
        if ('rejection' in admission) { refusal(admission.rejection, admission.rejection === 403 ? 'DSH_ORIGIN_REJECTED' : 'DSH_SESSION_REQUIRED'); return; }
        if (!isBrowserPeer(ctx, req.headers, admission.peer)) { refusal(403, 'DSH_BROWSER_REQUIRED'); return; }
      }

      const body = await readJsonBody(req, 32 * 1024);
      const action = typeof body.action === 'string' ? body.action : '';
      if (action === 'start') { refusal(403, 'BATCH_CONFIRMATION_REQUIRED'); return; }
      if (!['capability', 'read', 'binding', 'list', 'open'].includes(action)) { refusal(400, 'BATCH_ACTION'); return; }

      let service;
      try {
        service = await getService();
      } catch (error) {
        res.writeHead(503).end(JSON.stringify({ code: 'BATCH_UNAVAILABLE', message: String(error?.message ?? error).slice(0, 200) }));
        return;
      }

      try {
        if (action === 'capability') {
          // A read that never creates anything, so the panel can explain a
          // missing provider instead of failing when Start is pressed.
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
        if (action === 'binding') {
          res.writeHead(200).end(JSON.stringify(service.binding(requireText(body.batchId, 'batchId'), requireText(body.workId, 'workId'))));
          return;
        }
        if (action === 'open') {
          // What the panel needs to open one work: its own project and the child
          // session that edits it. Navigation belongs to the page, not the Host.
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
          : ['BATCH_REVISION_CONFLICT', 'BATCH_WORK_NOT_READY', 'BATCH_PART_UNOPENED'].includes(code) ? 409
          : code.startsWith('BATCH_INPUT') || code.startsWith('SUBAGENT_') ? 400 : 500;
        res.writeHead(status).end(JSON.stringify({ code, message: String(error?.message ?? error).slice(0, 300) }));
      }
  };
  const dispose = track(register({ kind: 'exact', path, handler }));
  /* 剪辑台代理源需要同源直接调用它（P0′）：代理自己已完成编辑器会话校验。 */
  dispose.handler = (req, res) => {
    req.__no996TrustedEditor = true;
    return handler(req, res);
  };
  dispose.path = path;
  return dispose;
}

function requireText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw Object.assign(new Error(`${field} is required`), { code: 'BATCH_INPUT' });
  return value.trim();
}
