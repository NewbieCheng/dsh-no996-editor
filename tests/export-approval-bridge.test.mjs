import assert from 'node:assert/strict';
import test from 'node:test';
import { createOfficialApprovals } from '../src/official/official-approvals.mjs';
import { createOfficialEventHub } from '../src/official/official-event-hub.mjs';

const owner = { projectId: 'proj1234', key: 'conversation-a-key', agentId: 'native-a' };

test('only the live project, conversation and native agent may approve; grants are consumed', async () => {
  const hub = createOfficialEventHub();
  const broker = createOfficialApprovals({ deliver: (projectId, event) => hub.publish(projectId, event, { replay: false }) });
  try {
    hub.publish(owner.projectId, { kind: 'update' });
    let shown;
    hub.subscribe(owner.projectId, data => (shown = JSON.parse(data), true));
    const pending = broker.request({ ...owner, toolName: 'no996_export', displayTitle: '导出成片 · video' });
    assert.equal(shown.params.toolCall.title, '导出成片 · video');
    assert.equal(shown.key, owner.key);
    const payload = { ...owner, requestId: shown.requestId, optionId: 'allow-once' };
    assert.equal(broker.answer({ ...payload, projectId: 'project-other' }), false);
    assert.equal(broker.answer({ ...payload, key: 'conversation-b-key' }), false);
    assert.equal(broker.answer({ ...payload, agentId: 'native-b' }), false);
    assert.equal(broker.answer(payload), true);
    assert.equal(broker.answer(payload), false);
    assert.equal(await pending, 'allowed-once');
    const replay = [];
    hub.subscribe(owner.projectId, data => replay.push(JSON.parse(data)), { afterSeq: 0 });
    assert.deepEqual(replay.map(e => e.kind), ['update']);
  } finally { broker.close(); hub.close(); }
});

test('no listener or an aborted tool call cannot grant an export', async () => {
  const broker = createOfficialApprovals({ deliver: () => false });
  assert.equal(await broker.request({ ...owner, toolName: 'no996_export' }), 'unavailable');
  broker.close();
  const live = createOfficialApprovals({ deliver: () => true });
  const controller = new AbortController();
  const pending = live.request({ ...owner, toolName: 'no996_export', signal: controller.signal });
  controller.abort();
  assert.equal(await pending, 'cancelled');
  live.close();
});
