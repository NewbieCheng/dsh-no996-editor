import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFilmToolRegistrar } from '../src/studio/register-film-tools.mjs';
import { createExportDeliveryTracker } from '../src/tools/export-tool.mjs';

test('ChatPane initializes the workbench subscription before reading the navigation context', () => {
  const diff = readFileSync(new URL('../patches/010-App.patch', import.meta.url), 'utf8');
  const init = diff.indexOf('+  const workbench = React.useSyncExternalStore(app.onWorkbench, app.workbench)');
  const firstRead = diff.indexOf('workbenchCurrent: workbench?.current');
  assert.ok(init >= 0 && firstRead > init);
});

test('child write permission is checked again at each execution, not just when listing tools', async () => {
  let allowed = false, writes = 0;
  const agent = { session: { id: 'child', header: { agentPreset: 'openfilm-video-editing' } } };
  const registrar = createFilmToolRegistrar({
    ctx: { tools: { register: tool => tool } },
    isProjectAgent: () => true, isChildWorkAgent: () => true,
    projectOfAgent: () => ({ projectId: 'part' }), getModeSync: () => ({ choice: 'produce' }),
    canWriteWork: (caller, binding) => allowed && caller === agent && binding.projectId === 'part',
  });
  const tool = registrar.registerTool({ name: 'no996_sfx', execute: () => ++writes });
  const run = () => tool.execute({ mode: 'stem' }, { agent });
  await assert.rejects(run, { code: 'BATCH_WRITE_UNVERIFIED' });
  allowed = true;
  await run();
  allowed = false;
  await assert.rejects(run, { code: 'BATCH_WRITE_UNVERIFIED' });
  assert.equal(writes, 1);
});

test('poster and unrelated video status cannot mark a work as rendering or delivered', async () => {
  const calls = [];
  const tracker = createExportDeliveryTracker({ readFilmRev: () => 'abcdef12', getBatchService: () => ({
    findWorkByProjectId: () => ({ batchId: 'b', workId: 'w' }),
    markRendering: (...args) => calls.push(args), recordDelivery: () => calls.push('unexpected'),
  }) });
  await tracker.onExportStarted({ projectId: 'p', jobId: 'a', kind: 'poster' });
  await tracker.onExportStatus({ projectId: 'p', jobs: [{ id: 'a', status: 'done' }, { id: 'b', status: 'done' }] });
  await tracker.onExportStarted({ projectId: 'p', jobId: 'c', kind: 'video' });
  assert.deepEqual(calls, [['b', 'w', { jobId: 'c', draftRev: 'abcdef12' }]]);
});
