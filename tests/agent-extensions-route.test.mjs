import test from 'node:test';
import assert from 'node:assert/strict';
import { registerAgentExtensionsRoute } from '../src/studio/studio-controller/routes/agent-extensions.mjs';

function mount(peer = 'browser') {
  let route;
  registerAgentExtensionsRoute({
    ctx: { connection: { browserPeer: { id: 'browser' }, admit: () => ({ peer: { id: peer } }) } },
    register: value => { route = value; return () => {}; },
  });
  return route;
}
function response() {
  return { writeHead(status, headers) { this.status = status; this.headers = headers; return this; },
    end(body) { this.body = JSON.parse(body); return this; } };
}

test('status never claims isolation when the Host contract has not been verified', async () => {
  const res = response();
  await mount().handler({ method: 'GET', headers: {} }, res);
  assert.equal(res.status, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.deepEqual(res.body, {
    tools: { supported: false, reason: 'ISOLATION_UNVERIFIED', blocker: 'REGISTRANT_UNVERIFIED' },
    skills: { supported: false, reason: 'SKILL_ISOLATION_UNVERIFIED', blocker: 'EXPLICIT_LOAD_UNVERIFIED' },
    hostMayExpose: true,
  });
});

test('writes and foreign peers cannot change third-party settings', async () => {
  const write = response();
  await mount().handler({ method: 'POST', headers: {} }, write);
  assert.equal(write.status, 405);
  assert.equal(write.headers.allow, 'GET');
  const foreign = response();
  await mount('foreign').handler({ method: 'GET', headers: {} }, foreign);
  assert.equal(foreign.status, 403);
});
