import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { officialFacadeSource } from '../src/official/official-facade.mjs';

const plain = value => JSON.parse(JSON.stringify(value));
function setup(load) {
  const location = { pathname: '/projects/project1' }, calls = [];
  const factory = runInNewContext(officialFacadeSource, { location, setTimeout, clearTimeout });
  const facade = factory({ invoke: async (channel, payload) => { calls.push([channel, plain(payload)]); if (channel !== 'chat:load') throw new Error('unexpected write'); return load(payload); } });
  return { facade, location, calls };
}
const data = { revision: 7, last: 'conversation1', sessions: [{ id: 'conversation1', title: 'Existing', pinned: true, secret: 'never exposed' }, { id: 'archived1', title: 'Archived', archived: true }], turns: [{ private: 'never exposed' }], archived: false };

test('cover draft authorization is project-scoped, read-only, and rejects late replies', async () => {
  const location = { pathname: '/projects/project1' }, calls = [];
  let finish, called;
  const deferred = new Promise(resolve => { finish = resolve; });
  const started = new Promise(resolve => { called = resolve; });
  const factory = runInNewContext(officialFacadeSource, { location, setTimeout, clearTimeout, openfilmDesktop: { hello: async () => ({ project: { id: 'project1', path: 'C:/film' } }) } });
  const facade = factory({ invoke: async (channel, payload) => { calls.push([channel, plain(payload)]); called(); return deferred; } });
  await assert.rejects(facade.chat.authorizeCoverDraft('C:/film', '', 'request-1'));
  assert.equal(calls.length, 0);
  const pending = facade.chat.authorizeCoverDraft('C:/film', 'conv1', 'request-1');
  await started;
  assert.deepEqual(calls, [['cover:authorize-draft', { projectId: 'project1', conversation: 'conv1', requestId: 'request-1' }]]);
  location.pathname = '/projects/project2';
  finish({ ok: true, requestId: 'request-1' });
  await assert.rejects(pending);
  location.pathname = '/projects/project1';
  const accepted = factory({ invoke: async (_channel, payload) => ({ ok: true, requestId: payload.requestId, sessionId: 'must-not-leak' }) });
  assert.deepEqual(plain(await accepted.chat.authorizeCoverDraft('C:/film', 'conv1', 'request-2')), { ok: true, requestId: 'request-2' });
  const wrongAck = factory({ invoke: async () => ({ ok: true, requestId: 'different' }) });
  await assert.rejects(wrongAck.chat.authorizeCoverDraft('C:/film', 'conv1', 'request-2'));
});

test('list reads only the active project and projects no messages or secrets', async () => {
  const { facade, calls } = setup(async () => data);
  assert.deepEqual(plain(await facade.conversations.list('project1')), { current: 'conversation1', sessions: [{ id: 'conversation1', title: 'Existing', pinned: true }, { id: 'archived1', title: 'Archived', archived: true }] });
  await assert.rejects(facade.conversations.list('project2'));
  await assert.rejects(facade.conversations.listMany(['project1', 'project2']));
  assert.deepEqual(calls, [['chat:load', { projectId: 'project1' }]]);
});

test('selection is explicit, project-scoped, existing, and never auto-sends', async () => {
  const { facade, calls } = setup(async () => data);
  const events = [];
  const off = facade.conversations.onSelect(event => events.push(plain(event)));
  assert.equal(await facade.conversations.open('project1', 'conversation1'), true);
  assert.equal(await facade.conversations.open('project1', null), true);
  assert.equal(await facade.conversations.open('project1', 'missing'), false);
  assert.equal(await facade.conversations.open('project1', 'archived1'), false);
  assert.equal(await facade.conversations.open('project2', 'conversation1'), false);
  assert.equal(await facade.conversations.open('project1', null, 'auto send'), false);
  assert.deepEqual(events, [{ projectId: 'project1', sessionId: 'conversation1' }, { projectId: 'project1', sessionId: null }]);
  assert.equal(await facade.conversations.edit('project1', 'conversation1', { deleted: true }), false);
  off();
  assert.equal(await facade.conversations.open('project1', 'conversation1'), false);
  assert.ok(calls.every(([channel]) => channel === 'chat:load'));
});

test('archive and project switches block selection and late responses', async () => {
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  const { facade, location } = setup(() => pending);
  const events = [];
  facade.conversations.onSelect(event => events.push(event));
  const opening = facade.conversations.open('project1', 'conversation1');
  location.pathname = '/projects/project2';
  resolve(data);
  await assert.rejects(opening);
  assert.equal(events.length, 0);
  const archived = setup(async () => ({ ...data, archived: true }));
  archived.facade.conversations.onSelect(() => assert.fail('must not select archived project'));
  assert.equal(await archived.facade.conversations.open('project1', null), false);
  assert.deepEqual(plain(await archived.facade.conversations.list('project1')), { current: null, sessions: [] });
});

test('published navigation changes never mutate chat storage', async () => {
  const { facade, calls } = setup(async () => data);
  const events = [];
  const off = facade.conversations.onChanged(event => events.push(plain(event)));
  facade.conversations.publish('project2', { sessions: [] });
  facade.conversations.publish('project1', { sessions: [] });
  off();
  facade.conversations.publish('project1', null);
  assert.deepEqual(events, [{ projectId: 'project1' }]);
  assert.deepEqual(calls, []);
});
