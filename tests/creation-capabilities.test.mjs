import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createCapabilitySettings } from '../src/host/capability-settings.mjs';
import { createCapabilityPolicy } from '../src/host/creation-capabilities.mjs';

test('capability preferences are explicit, durable and independent', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'no996-caps-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'capabilities.json');
  const settings = createCapabilitySettings(file);
  assert.equal((await settings.get()).creationCapabilities.generation, true);
  await Promise.all([settings.set('generation', false), settings.set('export', false)]);
  assert.deepEqual((await createCapabilitySettings(file).get()).creationCapabilities, { network: true, generation: false, speech: true, vision: true, export: false });
  assert.throws(() => settings.set('core', false), { code: 'CAPABILITY_INPUT' });
});

test('settings catalogue, tool visibility and execute share the switches', async () => {
  const current = { network: false, export: false, vision: true, speech: true, generation: false };
  const policy = createCapabilityPolicy({ preferences: { get: () => ({ creationCapabilities: current }) }, readiness: { vision: () => 'missing-component' } });
  assert.equal(await policy.visible('no996_film'), true);
  assert.equal(await policy.visible('no996_export'), false);
  assert.equal(await policy.visible('no996_get'), true);
  assert.deepEqual((await policy.list()).find(x => x.id === 'vision'), { id: 'vision', label: '抠像与构图分析', enabled: true, status: 'missing-component' });
  assert.equal(await policy.allowed('no996_get', { verb: 'tts' }), true);
  assert.equal(await policy.allowed('no996_get', { verb: ' VIDEO ' }), false);
  assert.equal(await policy.allowed('no996_get', { verb: 'image-search' }), false);
  const mixed = policy.wrap({ name: 'no996_assets', async execute() { return 'worked'; } }, agent => agent === 'project');
  await assert.rejects(() => mixed.execute({ inspectUrl: 'https://example.test' }, { agent: 'project' }), { code: 'CREATION_CAPABILITY_DISABLED' });
  await assert.rejects(() => mixed.execute({ list: true }, { agent: 'workspace' }), /仅剪辑项目会话/);
  assert.equal(await mixed.execute({ list: true }, { agent: 'project' }), 'worked');
  current.network = true;
  assert.equal(await mixed.execute({ inspectUrl: 'https://example.test' }, { agent: 'project' }), 'worked');
});
