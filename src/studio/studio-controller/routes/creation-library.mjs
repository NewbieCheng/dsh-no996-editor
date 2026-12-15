import { isBrowserPeer } from '../browser-admission.mjs';
import { readJsonBody } from '../http-body.mjs';

/** Local desktop settings only. The iframe can list reference IDs through its project-scoped RPC, not edit the library. */
export function registerCreationLibraryRoute({ ctx, register, library, verifyProject }) {
  return register({
    kind: 'exact', path: '/api/no996-openfilm/creation-library',
    async handler(req, res) {
      const send = (status, value, headers) => res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers,
      }).end(JSON.stringify(value));
      const admission = ctx.connection.admit({ headers: req.headers });
      if ('rejection' in admission || !isBrowserPeer(ctx, req.headers, admission.peer)) return send(403, { code: 'CREATION_LIBRARY_ACCESS' });
      try {
        if (req.method === 'GET') return send(200, { entries: await library.list() });
        if (req.method !== 'POST') return send(405, { code: 'METHOD' }, { allow: 'GET, POST' });
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) return send(415, { code: 'CONTENT_TYPE' });
        const input = await readJsonBody(req, 112 * 1024);
        if (input.action === 'delete' && Object.keys(input).length === 2) return send(200, { entries: await library.remove(input.id) });
        if (input.action !== 'save' || !input.entry || Object.keys(input).length !== 2 || Array.isArray(input.entry) ||
          Object.keys(input.entry).some(key => !['id', 'kind', 'title', 'body', 'projectId', 'enabled', 'projectDefault'].includes(key))) {
          return send(400, { code: 'CREATION_LIBRARY_INPUT', message: '无法识别此创作库操作。' });
        }
        if (input.entry.projectId) {
          if (typeof input.entry.projectId !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(input.entry.projectId)) return send(400, { code: 'CREATION_LIBRARY_INPUT' });
          try { await verifyProject(input.entry.projectId); }
          catch { return send(404, { code: 'CREATION_LIBRARY_PROJECT', message: '无法访问所选项目。' }); }
        }
        return send(200, { entries: await library.save(input.entry) });
      } catch (error) {
        if (error?.code === 'CREATION_LIBRARY_INPUT') return send(400, { code: error.code, message: error.message });
        return send(503, { code: 'CREATION_LIBRARY_UNAVAILABLE', message: '本地创作库暂不可用。' });
      }
    },
  });
}
