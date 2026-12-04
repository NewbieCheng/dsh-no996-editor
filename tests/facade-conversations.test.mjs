import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { officialFacadeSource } from '../src/official/official-facade.mjs';

const plain = value => JSON.parse(JSON.stringify(value));
function setup(load) {
  const location = { pathname: '/projects/project1', search: '' }, calls = [];
  const history = { pushState: (_state, _title, url) => { location.pathname = url.split('?')[0]; assert.ok(url.startsWith('/projects/')); } };
  const factory = runInNewContext(officialFacadeSource, { location, history, URLSearchParams, PopStateEvent: Event, dispatchEvent: () => {}, setTimeout, clearTimeout });
  const facade = factory({ invoke: async (channel, payload) => { calls.push([channel, plain(payload)]); if (channel !== 'chat:navigation') throw new Error('unexpected write'); return load(payload); } });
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

test('sidebar reads other projects without opening them and isolates a failed list', async () => {
  const { facade, calls, location } = setup(async ({projectId}) => { if (projectId === 'project3') throw Error('denied'); return data; });
  const results = plain(await facade.conversations.listMany(['project1', 'project2', 'project3']));
  assert.deepEqual(Object.keys(results).sort(), ['project1', 'project2']);
  assert.deepEqual(results.project2, { current: 'conversation1', sessions: [{ id: 'conversation1', title: 'Existing', pinned: true }, { id: 'archived1', title: 'Archived', archived: true }] });
  assert.equal(location.pathname, '/projects/project1');
  assert.ok(calls.every(([channel]) => channel === 'chat:navigation'));
});

test('selection is explicit, project-scoped, existing, and never auto-sends', async () => {
  const { facade, calls, location } = setup(async () => data);
  const events = [];
  const off = facade.conversations.onSelect(event => events.push(plain(event)));
  assert.equal(await facade.conversations.open('project1', 'conversation1'), true);
  assert.equal(await facade.conversations.open('project1', null), true);
  assert.equal(await facade.conversations.open('project1', 'missing'), false);
  assert.equal(await facade.conversations.open('project1', 'archived1'), false);
  assert.equal(await facade.conversations.open('project2', 'conversation1'), true);
  assert.equal(location.pathname, '/projects/project2');
  assert.equal(await facade.conversations.open('project1', null, 'auto send'), false);
  assert.deepEqual(events, [{ projectId: 'project1', sessionId: 'conversation1' }, { projectId: 'project1', sessionId: null }, { projectId: 'project2', sessionId: 'conversation1' }]);
  assert.equal(await facade.conversations.edit('project1', 'conversation1', { deleted: true }), false);
  off();
  assert.equal(await facade.conversations.open('project1', 'conversation1'), false);
  assert.ok(calls.every(([channel]) => channel === 'chat:navigation'));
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
  assert.equal(await opening, false);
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
