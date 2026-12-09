import { readJsonBody } from '../http-body.mjs';

/**
 * The batch panel's only door: one browser route, a small set of actions.
 *
 * Everything a batch decides — how many works, which preset, which folder, which
 * project a work belongs to — is decided by the Host. The browser may name a
 * batch, a work and an instruction; it may not name a path, a preset, a project
 * id to create, or a session. `getService` is a function because the service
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
        if (admission.peer.id !== ctx.connection.browserPeer.id) { refusal(403, 'DSH_BROWSER_REQUIRED'); return; }
      }

      const body = await readJsonBody(req, 32 * 1024);
      const action = typeof body.action === 'string' ? body.action : '';
      if (!['capability', 'start', 'read', 'binding', 'list', 'open'].includes(action)) { refusal(400, 'BATCH_ACTION'); return; }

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
          res.writeHead(200).end(JSON.stringify({ batches: service.list(projectId) }));
          return;
        }
        if (action === 'binding') {
          res.writeHead(200).end(JSON.stringify(service.binding(requireText(body.batchId, 'batchId'), requireText(body.workId, 'workId'))));
          return;
        }
        if (action === 'open') {
          // What the panel needs to open one work: its own project and the child
          // session that edits it. Navigation belongs to the page, not the Host.
          const binding = service.binding(requireText(body.batchId, 'batchId'), requireText(body.workId, 'workId'));
          if (!binding.workProjectId) {
            res.writeHead(409).end(JSON.stringify({ code: 'BATCH_WORK_NOT_READY', message: '这条影片还没有自己的草稿' }));
            return;
          }
          res.writeHead(200).end(JSON.stringify({ projectId: binding.workProjectId, childId: binding.childId ?? null, conversation: binding.conversation ?? null, state: binding.state }));
          return;
        }
        const started = await service.startBatch({
          batchId: requireText(body.batchId, 'batchId'),
          projectId: requireText(body.projectId, 'projectId'),
          ...(typeof body.sourceSessionId === 'string' ? { sourceSessionId: body.sourceSessionId } : {}),
          ...(body.deliveryPolicy === 'reviewFirst' || body.deliveryPolicy === 'autoDeliver' ? { deliveryPolicy: body.deliveryPolicy } : {}),
          works: requireWorks(body.works),
        });
        res.writeHead(200).end(JSON.stringify(started.view));
      } catch (error) {
        const code = typeof error?.code === 'string' && /^[A-Z0-9_]{3,64}$/.test(error.code) ? error.code : 'BATCH_FAILED';
        const status = code === 'BATCH_NOT_FOUND' || code === 'BATCH_WORK_NOT_FOUND' ? 404
          : code === 'BATCH_REVISION_CONFLICT' ? 409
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

const BATCH_ID = /^[A-Za-z0-9_-]{6,64}$/;const WORK_ID = /^[A-Za-z0-9_-]{4,64}$/;

function requireText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw Object.assign(new Error(`${field} is required`), { code: 'BATCH_INPUT' });
  return value.trim();
}

function requireWorks(raw) {
  if (!Array.isArray(raw) || raw.length === 0) throw Object.assign(new Error('works is required'), { code: 'BATCH_INPUT' });
  if (raw.length > 10) throw Object.assign(new Error('at most ten works'), { code: 'BATCH_INPUT' });
  return raw.map((work, index) => {
    if (!work || typeof work !== 'object') throw Object.assign(new Error('a work must be an object'), { code: 'BATCH_INPUT' });
    const workId = typeof work.workId === 'string' ? work.workId : '';
    if (!WORK_ID.test(workId)) throw Object.assign(new Error(`work ${index + 1} needs an id`), { code: 'BATCH_INPUT' });
    return {
      workId,
      title: typeof work.title === 'string' ? work.title.slice(0, 120) : `影片 ${index + 1}`,
      ...(typeof work.prompt === 'string' ? { prompt: work.prompt.slice(0, 4000) } : {}),
      ...(typeof work.styleRef === 'string' && /^[A-Za-z0-9_./-]{1,120}$/.test(work.styleRef) ? { styleRef: work.styleRef } : {}),
    };
  });
}
