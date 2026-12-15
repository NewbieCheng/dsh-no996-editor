import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, transition, view, MODE_CHOICES } from '../src/native/mode-policy.mjs';
import { createModeService } from '../src/native/mode-service.mjs';
import { decide, authorizeAction, summarizeCatalogForMode } from '../src/native/step-policy.mjs';
import { FILM_TOOL_CATALOG, catalogEntryOf } from '../src/tools/film-tool-catalog.mjs';
import { createSkillCatalog } from '../src/native/skill-catalog.mjs';
import { registerFilmSkillProvider } from '../src/native/film-skill-provider.mjs';
import { createFilmTrace } from '../src/host/film-trace.mjs';
import { createBatchTool } from '../src/tools/batch-tool.mjs';
import { apply as applyPrompt } from '../src/native/openfilm-prompt.mjs';

test('PR1: mode-policy separates 4 choices from batch and enforces manual override', () => {
  assert.deepEqual([...MODE_CHOICES], ['auto', 'chat', 'design', 'produce']);
  const s0 = initialState();
  assert.equal(s0.choice, 'auto');
  assert.equal(s0.effective, 'chat');
  assert.equal(s0.autoExport, false);

  const s1 = transition(s0, { type: 'agent_phase', phase: 'design', reason: 'planning' });
  assert.equal(s1.effective, 'design');
  assert.notEqual(s1.revision, s0.revision);

  const s2 = transition(s1, { type: 'user_patch', choice: 'chat' });
  assert.equal(s2.choice, 'chat');
  assert.equal(s2.effective, 'chat');
  assert.equal(s2.reason, '');

  assert.throws(() => transition(s2, { type: 'agent_phase', phase: 'produce' }), /Manual mode/);
  const v = view(s2, 'bound');
  assert.equal(v.protocol, 2);
  assert.equal(v.workflow, 'single');
});

test('PR1: mode-service handles revision conflict (409), operationId dedup, and one-shot draft transfer', async () => {
  const persisted = new Map();
  const fakeDomain = {
    table: () => ({
      get: async (k) => persisted.get(k),
      put: async (row) => { persisted.set(row.key, row); },
    }),
    close: async () => {},
  };
  const svc = createModeService({
    ctx: { storageDomain: { open: async () => fakeDomain } },
  });

  const draftView = await svc.applyUserPatch(
    { kind: 'draft', projectId: 'proj001', draftId: 'draft-1' },
    { choice: 'design', operationId: 'op-1' },
  );
  assert.equal(draftView.choice, 'design');
  assert.equal(persisted.size, 0, 'draft must stay in memory');

  // Same operationId + same payload replays result
  const replay = await svc.applyUserPatch(
    { kind: 'draft', projectId: 'proj001', draftId: 'draft-1' },
    { choice: 'design', operationId: 'op-1' },
  );
  assert.equal(replay.revision, draftView.revision);

  // Same operationId + different payload rejects
  await assert.rejects(
    () => svc.applyUserPatch(
      { kind: 'draft', projectId: 'proj001', draftId: 'draft-1' },
      { choice: 'chat', operationId: 'op-1' },
    ),
    (err) => err.code === 'OPERATION_ID_CONFLICT',
  );

  // Transfer draft -> bound once
  const bound = await svc.transferDraft('proj001', 'draft-1', 'sess-abc');
  assert.equal(bound.choice, 'design');
  assert.equal(persisted.size, 1);

  // Late write to transferred draft is rejected
  await assert.rejects(
    () => svc.applyUserPatch(
      { kind: 'draft', projectId: 'proj001', draftId: 'draft-1' },
      { choice: 'chat' },
    ),
    (err) => err.code === 'DRAFT_ALREADY_TRANSFERRED',
  );

  // Revision conflict returns 409 with latest
  await assert.rejects(
    () => svc.applyUserPatch(
      { projectId: 'proj001', conversation: 'sess-abc', sessionId: 'sess-abc' },
      { choice: 'produce', expectedRevision: 'v2:stale' },
    ),
    (err) => err.code === 'MODE_REVISION_CONFLICT' && err.status === 409 && err.latest?.choice === 'design',
  );

  await svc.close();
});

test('PR2: step-policy fails closed on unknown/chat/work and batch refuses missing confirmStart', async () => {
  const clip = catalogEntryOf('no996_clip');
  const batch = catalogEntryOf('no996_batch');
  assert.ok(clip && batch);

  // Unknown scope or undefined phase never unlocks produce
  assert.equal(decide(clip, { isFilmPreset: true, scope: 'unknown', phase: undefined }).allow, false);
  assert.equal(decide(clip, { isFilmPreset: true, scope: 'bound', phase: undefined }).allow, false);
  assert.equal(decide(clip, { isFilmPreset: true, scope: 'bound', phase: 'chat' }).allow, false);
  assert.equal(decide(clip, { isFilmPreset: true, scope: 'bound', phase: 'produce' }).allow, true);

  // Child work cannot recursively batch
  assert.equal(decide(batch, { isFilmPreset: true, scope: 'work', phase: 'produce', isChildWork: true }).allow, false);

  // Pre-execution action guard blocks batch start in design phase, allows plan
  assert.equal(authorizeAction(batch, { action: 'plan' }, { isFilmPreset: true, scope: 'bound', phase: 'design' }).allow, true);
  assert.equal(authorizeAction(batch, { action: 'start' }, { isFilmPreset: true, scope: 'bound', phase: 'design' }).allow, false);

  // Missing confirmStart refuses start
  const batchTool = createBatchTool({
    isProjectAgent: () => true,
    projectOf: () => ({ projectId: 'proj001', conversation: 'sess-1' }),
    service: async () => ({ describe: () => ({ ok: true }) }),
  });
  await assert.rejects(
    () => batchTool.execute({ action: 'start', works: [{ title: 'A' }] }, { agent: {} }),
    (err) => err.code === 'BATCH_CONFIRM_REQUIRED',
  );

  const summary = summarizeCatalogForMode({ choice: 'chat', effective: 'chat' }, 'bound');
  assert.equal(summary.measured, false);
  assert.ok(summary.eligible < FILM_TOOL_CATALOG.length);
});

test('PR4: skill-catalog revision guard, provider isolation, and compact permanent prompt', async () => {
  let content = 'v1 body';
  const catalog = createSkillCatalog({
    builtin: () => [{ name: 'test-builtin', description: 'b', content: 'builtin text', resourceBase: { path: '/skills/b' } }],
    openfilm: async () => ({ offeredSkills: () => ({ usable: [] }) }),
    localProvider: async () => [{ id: 'local-1', name: 'My Skill', description: 'd', revision: 'rev-1', allowAuto: true, load: async () => content }],
  });

  const listed = await catalog.list({ projectId: 'proj1', projectPath: '/p' });
  assert.equal(listed.complete, true);
  assert.ok(listed.items.some((i) => i.id === 'local-1' && i.source === 'local'));

  // Stale revision rejected
  await assert.rejects(
    () => catalog.resolve([{ id: 'local-1', revision: 'rev-old' }], { projectId: 'proj1', projectPath: '/p' }),
    (err) => err.code === 'OFFICIAL_SKILL_CHANGED',
  );

  // Provider returns empty when scope cannot be verified
  let registered = null;
  const prov = registerFilmSkillProvider(
    { skills: { registerProvider: (fn) => { registered = fn({ invalidate: () => {} }); return () => {}; } } },
    { catalog, resolveVerifiedScope: async () => null },
  );
  assert.equal(prov.ok, true);
  const res = await registered.list({ cwd: '/unverified' });
  assert.deepEqual(res.candidates, []);
  prov.dispose();

  // Prompt permanent section shrunk by >= 35% from 5,433 bytes
  const sections = [];
  applyPrompt({ systemPrompt: { section: (s) => sections.push(s) } });
  const coreBytes = Buffer.byteLength(sections[0].text, 'utf8');
  assert.ok(coreBytes < 5433 * 0.65, `Expected permanent prompt < 3531 B, got ${coreBytes} B`);
});

test('PR5: film-trace redacts paths and respects whitelist', () => {
  const entries = [];
  const trace = createFilmTrace({ diagLog: { info: (e) => entries.push(e), warn: (e) => entries.push(e), error: (e) => entries.push(e) } });
  const rec = trace.emit('MODE_CHANGE', {
    source: 'C:\\Users\\secret\\file.txt',
    from: 'auto',
    to: 'chat',
    prompt: 'MUST_NOT_APPEAR',
    resultCode: 'OK',
  });
  assert.equal(rec.detail.source, '[redacted]');
  assert.equal(rec.detail.prompt, undefined);
  assert.equal(entries.length, 1);
});
