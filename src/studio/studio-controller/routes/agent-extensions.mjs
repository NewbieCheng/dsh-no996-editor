import { isBrowserPeer } from '../browser-admission.mjs';
// Read-only capability report. Do not claim isolation or accept writes until the
// Host can establish tool ownership and both skill admission surfaces are tested.
export function registerAgentExtensionsRoute({ ctx, register }) {
  return register({
    kind: 'exact', path: '/api/no996-openfilm/agent-extensions',
    async handler(req, res) {
      const send = (status, value, headers = {}) => res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers,
      }).end(JSON.stringify(value));
      const admission = ctx.connection.admit({ headers: req.headers });
      if ('rejection' in admission) return send(admission.rejection, { code: 'EXTENSIONS_ACCESS' });
      if (!isBrowserPeer(ctx, req.headers, admission.peer)) return send(403, { code: 'EXTENSIONS_ACCESS' });
      if (req.method !== 'GET') return send(405, { code: 'METHOD' }, { allow: 'GET' });
      return send(200, {
        tools: { supported: false, reason: 'ISOLATION_UNVERIFIED', blocker: 'REGISTRANT_UNVERIFIED' },
        skills: { supported: false, reason: 'SKILL_ISOLATION_UNVERIFIED', blocker: 'EXPLICIT_LOAD_UNVERIFIED' },
        // The current Host may still expose global tools and skills independently.
        hostMayExpose: true,
      });
    },
  });
}
