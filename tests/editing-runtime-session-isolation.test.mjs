import test from 'node:test';
import assert from 'node:assert/strict';
import { runEditingSessionIsolationSmoke } from '../src/editing-runtime/smoke-session-isolation.mjs';

test('original Studio native session is created, replied, persisted and resumed only by the worker', { timeout: 150000 }, async () => {
  const evidence = await runEditingSessionIsolationSmoke();
  assert.equal(evidence.accepted1, true);
  assert.equal(evidence.accepted2, true);
  assert.equal(evidence.resumed, true);
  assert.equal(evidence.resumedSessionId, evidence.sessionId);
  assert.notEqual(evidence.process1, evidence.process2);
  assert.equal(evidence.mockAllUseLocalFakeValue, true);
  assert.equal(evidence.turnsPersisted.length, 2);
  assert.equal(evidence.nativeTranscript.hasReplyOne, true);
  assert.equal(evidence.nativeTranscript.hasReplyTwo, true);
  assert.ok(evidence.nativeTranscript.assistantMessages >= 2);
  assert.ok(evidence.nativeTranscript.turnEnds >= 2);
  assert.deepEqual(evidence.aMentionsWorkerIds, []);
  assert.equal(evidence.aOwnershipLeak, false);
  assert.equal(evidence.stopped1, true);
  assert.equal(evidence.stopped2, true);
});
