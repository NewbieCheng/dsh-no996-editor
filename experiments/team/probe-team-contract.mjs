import assert from 'node:assert/strict';
import { createMockDshServices } from '../../tests/native/fixtures/native-fixtures.mjs';

/**
 * P2 Probe: DSH 0.3.0-rc.1 agentTeams + subagents contract verification.
 */
const services = createMockDshServices();
const { agentTeams, subagents, connection, rootSessionId, childSessionId } = services;

// 1. Only live root can enable team mode
assert.throws(() => agentTeams.setEnabled(childSessionId, true), /root/i);
assert.equal(agentTeams.isEnabled(rootSessionId), false);
agentTeams.setEnabled(rootSessionId, true);
assert.equal(agentTeams.isEnabled(rootSessionId), true);

// 2. Two members see the same (leadSessionId, taskId) board; concurrent claim allows only 1 winner
const task = agentTeams.createTask({
  leadSessionId: rootSessionId,
  title: '生成片头动效候选',
  writeScopes: ['works/wA/candidates'],
});
const boardA = agentTeams.listTasks({ leadSessionId: rootSessionId });
const boardB = agentTeams.listTasks({ leadSessionId: rootSessionId });
assert.equal(boardA.length, 1);
assert.equal(boardB[0].id, task.id);

const claim1 = agentTeams.updateTask({
  leadSessionId: rootSessionId,
  taskId: task.id,
  expectedRevision: task.revision,
  patch: { owner: 'animator-1', status: 'in_progress' },
});
assert.equal(claim1.revision, 2);

let conflictCaught = false;
try {
  agentTeams.updateTask({
    leadSessionId: rootSessionId,
    taskId: task.id,
    expectedRevision: task.revision, // stale revision 1
    patch: { owner: 'animator-2', status: 'in_progress' },
  });
} catch (err) {
  conflictCaught = err.code === 'CONFLICT';
}
assert.equal(conflictCaught, true, 'Concurrent claim with stale revision must fail with CONFLICT');

// 3. Non-browser API peer must not qualify as desktop/browser peer
const apiAdmit = connection.admit({ headers: { 'x-mock-peer': 'api' } });
assert.equal(apiAdmit.peer.interactions, 'none');

// 4. Spawn provider supports agentPreset without inheriting parent context
const spawn = subagents.getProvider('spawn');
assert.equal(spawn.capabilities.agentPreset, true);
assert.equal(spawn.inheritsParentContext, false);
const activation = subagents.startActivation({ label: 'animator-1', prompt: 'test', parent: rootSessionId });
assert.ok(activation.childId);

// 5. Turning team toggle off does NOT falsely stop existing dispatched children
agentTeams.setEnabled(rootSessionId, false);
assert.equal(agentTeams.isEnabled(rootSessionId), false);
assert.equal(subagents.listDescendants(rootSessionId).length, 1);

console.log(JSON.stringify({
  probe: 'P2-team-contract',
  teamToggleVerified: true,
  casClaimWinner: 'animator-1',
  staleClaimRejected: conflictCaught,
  offTogglePreservesChildren: true,
  passed: true,
}, null, 2));
