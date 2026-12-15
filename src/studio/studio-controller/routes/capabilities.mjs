import { isBrowserPeer } from '../browser-admission.mjs';
import { readJsonBody } from '../http-body.mjs';

export function registerCapabilityRoute({ ctx, register, settings, policy, onChange }) {
  return register({
    kind: 'exact', path: '/api/no996-openfilm/creation-capabilities',
    async handler(req, res) {
      const send = (status, value, headers) => res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers,
      }).end(JSON.stringify(value));
      const admitted = ctx.connection.admit({ headers: req.headers });
      if ('rejection' in admitted) return send(admitted.rejection, { code: 'CAPABILITY_ACCESS' });
      if (!isBrowserPeer(ctx, req.headers, admitted.peer)) return send(403, { code: 'CAPABILITY_ACCESS' });
      if (req.method !== 'GET' && req.method !== 'POST') return send(405, { code: 'METHOD' }, { allow: 'GET, POST' });
      if (req.method === 'POST') {
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) return send(415, { code: 'CONTENT_TYPE' });
        try {
          const body = await readJsonBody(req, 2048);
          if (!body || Object.keys(body).length !== 2 || typeof body.id !== 'string' || typeof body.enabled !== 'boolean') return send(400, { code: 'CAPABILITY_INPUT' });
          await settings.set(body.id, body.enabled);
          onChange();
        } catch (error) {
          return send(error?.code === 'CAPABILITY_INPUT' || error instanceof SyntaxError ? 400 : 503,
            { code: error?.code === 'CAPABILITY_INPUT' ? 'CAPABILITY_INPUT' : 'CAPABILITY_SAVE' });
        }
      }
      try { return send(200, { groups: await policy.list() }); }
      catch { return send(503, { code: 'CAPABILITY_UNAVAILABLE' }); }
    },
  });
}
