import { nativeFixture } from './native-gateway-fixture.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const facade = readFileSync(new URL('../src/official/official-facade.mjs', import.meta.url), 'utf8');

test('the facade turns an archive broadcast into the list-refresh event', () => {
  assert.match(facade, /value\.kind === 'conversation_archived'/);
  assert.match(facade, /no996-openfilm:sessions-changed', \{ detail: \{ projectId: id, reason:/);
});

test('only completed native mutations announce once each', async () => {
  const calls = [];
  const { dispatch, controller } = nativeFixture({ changed: (...args) => calls.push(args) });
  const mutate = action => dispatch('chat:mutate', { action, projectId: 'project1', conversation: 's1' });
  controller.state = async () => ({ running: true });
  await assert.rejects(mutate('archive'), { code: 'OFFICIAL_CHAT_BUSY' });
  assert.deepEqual(calls, []);
  controller.state = async () => ({ running: false });
  await mutate('archive');
  await mutate('restore');
  assert.deepEqual(calls, [['project1', 'archive'], ['project1', 'restore']]);
});
