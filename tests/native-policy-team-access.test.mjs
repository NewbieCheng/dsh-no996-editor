import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccessGuard } from '../src/host/access/access-guard.mjs';
import { intersectPermissions, assertActionAllowed } from '../src/domain/policy/work-policy.mjs';
import { createTeamAdapter } from '../src/adapters/dsh/team/team-adapter.mjs';
import { createMockDshServices } from './native/fixtures/native-fixtures.mjs';

test('A6: access guard rejects unauthenticated and non-browser API peers', () => {
  const services = createMockDshServices();
  const guard = createAccessGuard({ connection: services.connection });

  const peer = guard.requireBrowserAccess({ headers: {} });
  assert.equal(peer.id, services.desktopPeer.id);

  assert.throws(
    () => guard.requireBrowserAccess({ headers: { 'x-mock-peer': 'none' } }),
    err => err.code === 'ACCESS_DENIED',
  );
  assert.throws(
    () => guard.requireBrowserAccess({ headers: { 'x-mock-peer': 'api' } }),
    err => err.code === 'ACCESS_DENIED',
  );
});

test('A6: work policy mode restrictions and child permission intersection', () => {
  const child = intersectPermissions(
    { mode: 'plan', allowExport: false, allowedTools: ['read', 'propose'], maxBudget: 5 },
    { mode: 'produce', allowExport: true, allowedTools: ['propose', 'export'], maxBudget: 20 },
  );
  assert.equal(child.mode, 'plan');
  assert.equal(child.allowExport, false);
  assert.deepEqual(child.allowedTools, ['propose']);
  assert.equal(child.maxBudget, 5);

  assert.throws(
    () => assertActionAllowed({ mode: 'discuss', action: 'proposeCandidate', actorRole: 'agent' }),
    err => err.code === 'MODE_FORBIDDEN',
  );
  assert.throws(
    () => assertActionAllowed({ mode: 'produce', action: 'commitMain', actorRole: 'subagent' }),
    err => err.code === 'MODE_FORBIDDEN',
  );
  assert.equal(assertActionAllowed({ mode: 'produce', action: 'proposeCandidate', actorRole: 'agent' }), true);
});

test('A6: team adapter CAS claim, off-toggle vs stopBatch separation', async () => {
  const services = createMockDshServices();
  const ctx = {
    get(name) {
      if (name === 'agentTeams') return services.agentTeams;
      if (name === 'subagents') return services.subagents;
      return null;
    },
  };
  const team = createTeamAdapter({ ctx });

  const cfg = await team.configure({ leadSessionId: services.rootSessionId, enabled: true });
  assert.equal(cfg.enabled, true);

  const task = await team.createTask({ leadSessionId: services.rootSessionId, title: '片头动效' });
  const claim = await team.transition({
    leadSessionId: services.rootSessionId,
    taskId: task.id,
    expectedRevision: task.revision,
    patch: { owner: 'worker-1', status: 'in_progress' },
  });
  assert.equal(claim.revision, 2);

  await assert.rejects(
    team.transition({
      leadSessionId: services.rootSessionId,
      taskId: task.id,
      expectedRevision: task.revision,
      patch: { owner: 'worker-2' },
    }),
    err => err.code === 'CONFLICT',
  );

  const dispatched = await team.dispatch({
    leadSessionId: services.rootSessionId,
    label: 'worker-1',
    prompt: 'render intro',
    agentPreset: 'openfilm-video-editing',
  });
  assert.ok(dispatched.childId);

  const offCfg = await team.configure({ leadSessionId: services.rootSessionId, enabled: false });
  assert.equal(offCfg.enabled, false);
  const rec = await team.reconcile(services.rootSessionId);
  assert.equal(rec.activeDescendants.length, 1);

  const stopped = await team.stopBatch(services.rootSessionId);
  assert.equal(stopped.stopped, 1);
});
