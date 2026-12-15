import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionPermissions } from '../src/official/official-permission.mjs';

const full = 'danger-full-access';
const workspace = 'workspace-write';
const target = { projectId: 'film123', conversation: 'session-a' };
const draft = { ...target, conversation: 'draft-abc' };

function fixture() {
  const sets = [];
  const agents = new Map(['session-a', 'session-b'].map(id => [id, { session: { id, preset: workspace } }]));
  const service = {
    catalog: () => ({ defaultPreset: workspace, options: [{ value: workspace }, { value: full }] }),
    current: session => session.preset,
    resolve: () => ({ sandbox: full, approval: 'never' }),
    set(session, preset) { sets.push([session.id, preset]); session.preset = preset; },
  };
  const ctx = {
    get: name => name === 'permissionPresets' ? service : undefined, agents,
    get storageDomain() { assert.fail('never open, write or delete the old project permission domain'); },
  };
  const verify = projectId => { if (projectId !== target.projectId) throw new Error('wrong project'); };
  const gateway = { async resolve(projectId, conversation, write) {
    verify(projectId);
    if (!conversation || (write && conversation === 'archived')) throw new Error('invalid binding');
    if (conversation === 'child') return { sessionId: 'session-b', child: true };
    return { sessionId: conversation };
  } };
  const permissions = createSessionPermissions({ ctx, gateway, verify });
  return { permissions, service, sets, ctx, agent: agents.get('session-a') };
}

test('menu and export read the same live DSH session; DSH changes win immediately', async () => {
  const { permissions, agent, sets } = fixture();
  assert.equal((await permissions.request(target, false)).current, workspace);
  assert.equal(permissions.hasFullAccess(agent), false);
  assert.deepEqual(await permissions.request({ ...target, preset: full }, true), { ok: true, preset: full, applied: true });
  assert.equal(permissions.hasFullAccess(agent), true);
  assert.equal((await permissions.request(target, false)).current, full);
  assert.equal((await permissions.request({ ...target, conversation: 'session-b' }, false)).current, workspace);
  agent.session.preset = 'read-only';
  assert.equal((await permissions.request(target, false)).current, 'read-only');
  assert.equal(permissions.hasFullAccess(agent), false);
  assert.deepEqual(sets, [['session-a', full]]);
});

test('probe and new roots inherit DSH defaults without writing any preset', async () => {
  const { permissions, sets } = fixture();
  for (const conversation of ['', 'draft-abc']) {
    assert.equal((await permissions.request({ ...target, conversation }, false)).current, workspace);
  }
  permissions.applyDraft(target.projectId, draft.conversation, 'session-a');
  assert.deepEqual(sets, []);
});

test('draft choice is isolated and transfers to exactly one new root', async () => {
  const { permissions, sets } = fixture();
  assert.deepEqual(await permissions.request({ ...draft, preset: full }, true), { ok: true, preset: full, applied: false });
  assert.equal((await permissions.request(draft, false)).current, full);
  permissions.applyDraft('other123', draft.conversation, 'session-b');
  permissions.applyDraft(target.projectId, 'draft-other', 'session-b');
  assert.deepEqual(sets, []);
  permissions.applyDraft(target.projectId, draft.conversation, 'session-a');
  permissions.applyDraft(target.projectId, draft.conversation, 'session-b');
  assert.deepEqual(sets, [['session-a', full]]);
});

test('missing session, child, archive, wrong project, invalid input and unsupported preset cannot grant permission', async () => {
  const { permissions, sets, service, ctx } = fixture();
  for (const patch of [{ conversation: 'missing' }, { conversation: 'child' }, { conversation: 'archived' },
    { conversation: '' }, { conversation: undefined }, { projectId: 'other123' }, { ...draft, projectId: 'other123' }, { preset: 'root' }]) {
    await assert.rejects(permissions.request({ ...target, preset: full, ...patch }, true));
  }
  assert.equal((await permissions.request({ ...target, conversation: 'missing' }, false)).current, null);
  service.catalog = () => ({ options: [{ value: workspace }] });
  await assert.rejects(permissions.request({ ...draft, preset: full }, true));
  ctx.get = () => undefined;
  await assert.rejects(permissions.request({ ...target, preset: full }, true));
  assert.deepEqual(sets, []);
});

test('full access requires the actual live session and the full-access knob bundle', () => {
  const { agent, permissions, service } = fixture();
  agent.session.preset = full;
  assert.equal(permissions.hasFullAccess({ session: { ...agent.session } }), false);
  for (const spec of [{ sandbox: workspace, approval: 'never' }, { sandbox: full, approval: 'ask' }]) {
    service.resolve = () => spec;
    assert.equal(permissions.hasFullAccess(agent), false);
  }
});

test('failed session write does not claim success or replay the choice later', async () => {
  const { permissions, service, sets } = fixture();
  service.set = () => {};
  await assert.rejects(permissions.request({ ...target, preset: full }, true), { code: 'PROJECT_PERMISSION_NOT_APPLIED' });
  await permissions.request({ ...draft, preset: full }, true);
  assert.throws(() => permissions.applyDraft(target.projectId, draft.conversation, 'missing'), { code: 'PROJECT_PERMISSION_SESSION' });
  permissions.applyDraft(target.projectId, draft.conversation, 'session-b');
  assert.deepEqual(sets, []);
});
