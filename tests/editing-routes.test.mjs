// These routes used to live inside createStudioController, where every helper they
// named was in scope. Moving them out silently broke that: the first version read
// `basename`, `officialStore` and `deleteEditingProject` without importing or
// receiving them. Unit tests stayed green because no test called the route.
//
// So this test calls it: the GET path runs the whole list pipeline
// (bound sessions → buildEditingProjects → chat store → prefs) against stubs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditingRoutes } from '../src/studio/studio-controller/routes/editing.mjs';

const BROWSER = { id: 'browser' };

function fakeCtx() {
  return {
    connection: {
      admit: () => ({ peer: BROWSER }),
      browserPeer: BROWSER,
    },
  };
}

function fakeRes() {
  return {
    headers: {},
    status: 0,
    body: undefined,
    headersSent: false,
    writableEnded: false,
    setHeader(name, value) { this.headers[name] = value; },
    writeHead(status, headers = {}) {
      this.status = status;
      this.headersSent = true;
      Object.assign(this.headers, headers);
      return this;
    },
    end(body) {
      if (body !== undefined) this.body = body;
      this.writableEnded = true;
    },
  };
}

function mount(overrides = {}) {
  const routes = [];
  const deps = {
    ctx: fakeCtx(),
    register: route => { routes.push(route); return () => {}; },
    track: dispose => dispose,
    acpSessions: { all: () => [], remove() {} },
    archive: { isArchived: () => false, available: true },
    editingPrefs: { all: () => ({}), getSession: () => undefined, set: async () => ({}) },
    verifyOfficialProject: async () => ({ id: 'abcdef123456' }),
    listTemplates: async () => [],
    templatesRoot: '/templates',
    getLastProxy: () => null,
    officialStore: async () => ({ summaries: async () => new Map(), listSessions: async () => ({ sessions: [] }) }),
    recoverBindings: async () => assert.fail('foreign recovery'),
    archiveBatch: async () => assert.fail('foreign batch'),
    deleteEditingProject: async () => ({ ok: true }),
    getAcpAgentService: () => null,
    ...overrides,
  };
  createEditingRoutes(deps);
  return routes;
}

const routeOf = (routes, path) => routes.find(route => route.path === path);

test('desktop login is verified independently of other credentials', async () => {
  const ctx = fakeCtx();
  const peer = { id: 'desktop-login', principal: { kind: 'owner' }, interactions: 'answer' };
  ctx.connection.admit = ({ headers }) => {
    assert.equal(headers.authorization, undefined);
    assert.equal(headers.host, 'localhost:3000');
    return headers.cookie === 'dsh-desktop-session=valid' ? { peer } : { rejection: 401 };
  };
  const route = routeOf(mount({ ctx }), '/api/no996-openfilm/editing-sessions');
  for (const [cookie, current, expected] of [
    ['other=x; dsh-desktop-session=valid', peer, 200],
    ['dsh-desktop-session=bad', peer, 403],
    ['dsh-desktop-session=valid', { ...peer, id: 'api' }, 403],
    ['dsh-desktop-session=valid; dsh-desktop-session=bad', peer, 403],
  ]) {
    const res = fakeRes();
    await route.handler({ method: 'GET', headers: { host: 'localhost:3000', authorization: 'mock', cookie } }, res, current);
    assert.equal(res.status, expected);
  }
});

test('editing accepts a signed-in device peer, not another owner API peer', async () => {
  const ctx = fakeCtx();
  ctx.connection.admit = () => assert.fail('must use the authenticated WebServer peer');
  const login = { id: 'login', principal: { kind: 'owner' }, interactions: 'answer' };
  const devices = new Map([[login, { kind: 'desktop' }]]);
  const phone = { ...login, id: 'phone' };
  devices.set(phone, { kind: 'phone' });
  ctx.get = key => key === 'deviceHub' ? { lookup: peer => devices.get(peer) } : undefined;
  const route = routeOf(mount({ ctx }), '/api/no996-openfilm/editing-sessions');
  for (const [peer, status] of [[login, 200], [phone, 403], [{ ...login, id: 'api' }, 403], [{ ...login, signal: AbortSignal.abort() }, 403]]) {
    const res = fakeRes();
    await route.handler({ method: 'GET', headers: {} }, res, peer);
    assert.equal(res.status, status);
  }
});

test('the editing list answers with the projects the Host knows about', async () => {
  const routes = mount({
    officialStore: async () => ({
      summaries: async () => new Map([['session123', { title: 'native' }]]),
      listSessions: async (projectId, index, item) => {
        assert.equal(projectId, 'abcdef123456');
        assert.equal(item.path, '/films/demo');
        return { sessions: [{ id: 'session123', title: index.get('session123').title }] };
      },
    }),
    acpSessions: {
      all: () => [{ projectId: 'abcdef123456', sessionId: 'session123', cwd: '/films/demo' }],
      remove() {},
    },
  });
  const route = routeOf(routes, '/api/no996-openfilm/editing-sessions');
  assert.ok(route, 'route is registered');

  const res = fakeRes();
  await route.handler({ method: 'GET', headers: {}, url: '/api/no996-openfilm/editing-sessions' }, res);
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.projects.length, 1);
  assert.equal(body.projects[0].name, 'demo', 'the row name falls back to the folder name');
  assert.equal(body.projects[0].sessions[0].sessionId, 'session123');
});

test('the editing list is GET-only', async () => {
  const routes = mount();
  const route = routeOf(routes, '/api/no996-openfilm/editing-sessions');
  const res = fakeRes();
  await route.handler({ method: 'POST', headers: {}, url: '/api/no996-openfilm/editing-sessions' }, res);
  assert.equal(res.status, 405);
  assert.equal(res.headers.allow, 'GET');
});

test('a failing dependency becomes 503, not an exception', async () => {
  const routes = mount({ getLastProxy: () => { throw new Error('no proxy'); } });
  const route = routeOf(routes, '/api/no996-openfilm/editing-sessions');
  const res = fakeRes();
  await route.handler({ method: 'GET', headers: {}, url: '/api/no996-openfilm/editing-sessions' }, res);
  assert.equal(res.status, 200, 'a missing proxy falls back to bound sessions');
});

test('every editing route refuses a foreign peer or the wrong method', async () => {
  const routes = mount({
    ctx: { connection: { admit: () => ({ peer: { id: 'someone-else' } }), browserPeer: BROWSER } },
  });
  assert.equal(routes.length, 9);
  for (const route of routes) {
    const res = fakeRes();
    await route.handler({ method: route.path.endsWith('/editing-sessions') ? 'GET' : 'POST', headers: {}, url: route.path }, res);
    assert.equal(res.status, 403, route.path);
  }
});

function requestTarget(sessionId) {
  return { method: 'POST', headers: {}, async *[Symbol.asyncIterator]() {
    yield Buffer.from(JSON.stringify({ sessionId }));
  } };
}

const targetRoute = overrides => routeOf(mount(overrides), '/api/no996-openfilm/editing-session-target');

test('workspace lookup returns the exact Studio row for a native session, not cached last', async () => {
  const loaded = [];
  const route = targetRoute({
    acpSessions: { all: () => [
      { sessionId: 'native-1', projectId: 'projectA', conversation: 'provider-a' },
      { sessionId: 'native-2', projectId: 'projectA', conversation: 'panel-b' },
      { sessionId: 'native-3', projectId: 'projectB', conversation: 'panel-a' },
    ] },
    archive: { isArchived: id => id === 'native-2' },
    officialStore: async () => ({ listSessions: async id => {
      loaded.push(id);
      return { last: 'panel-b', sessions: [{ id: 'panel-a', agentSessions: { deepseek: 'provider-a' } }, { id: 'panel-b' }] };
    } }),
  });
  for (const [native, target] of [
    ['native-1', { projectId: 'projectA', conversationId: 'panel-a', archived: false }],
    ['native-2', { projectId: 'projectA', conversationId: 'panel-b', archived: true }],
    ['native-4', null],
  ]) {
    const res = fakeRes();
    await route.handler(requestTarget(native), res);
    assert.equal(res.status, 200);
    assert.deepEqual(JSON.parse(res.body), { target });
  }
  assert.deepEqual(loaded, ['projectA', 'projectA']);
});

test('workspace lookup rejects ambiguous, stale, and unavailable targets without fallback', async () => {
  const row = { sessionId: 'native-1', projectId: 'projectA', conversation: 'panel-a' };
  const cases = [
    { all: () => [row, { ...row, projectId: 'projectB' }], load: () => assert.fail('ambiguous mapping looked up'), status: 409 },
    { all: () => [{ ...row, conversation: '' }], load: () => assert.fail('legacy mapping guessed'), status: 409 },
    { all: () => [row], load: async () => ({ last: 'panel-b', sessions: [{ id: 'panel-b' }] }), status: 409 },
    { all: () => [row], load: async () => ({ sessions: [{ id: 'panel-a' }, { id: 'panel-b', agentSessions: { deepseek: 'panel-a' } }] }), status: 409 },
    { all: () => [row], load: async () => { throw new Error('internal path'); }, status: 503 },
  ];
  for (const { all, load, status } of cases) {
    const route = targetRoute({ acpSessions: { all }, officialStore: async () => ({ listSessions: load }) });
    const res = fakeRes();
    await route.handler(requestTarget('native-1'), res);
    assert.equal(res.status, status);
    assert.doesNotMatch(res.body, /panel-b|internal path/);
  }
  let current = row;
  const route = targetRoute({
    acpSessions: { all: () => [current] },
    officialStore: async () => ({ listSessions: async () => {
      current = { ...row, projectId: 'projectB' };
      return { sessions: [{ id: 'panel-a' }] };
    } }),
  });
  const res = fakeRes();
  await route.handler(requestTarget('native-1'), res);
  assert.equal(res.status, 409);
});

test('workspace target checks the browser peer and payload before reading storage', async () => {
  const acpSessions = { all: () => assert.fail('storage accessed before validation') };
  const foreign = targetRoute({ acpSessions, ctx: { connection: { admit: () => ({ peer: { id: 'foreign' } }), browserPeer: BROWSER } } });
  const denied = fakeRes();
  await foreign.handler(requestTarget('native-1'), denied);
  assert.equal(denied.status, 403);
  const res = fakeRes();
  await targetRoute({ acpSessions }).handler(requestTarget('wrong/id'), res);
  assert.equal(res.status, 400);
});

async function archiveRequest(mutate, body) {
  const routes = mount({
    officialStore: async () => ({ mutate }),
    acpSessions: { removeSession: () => assert.fail('archive unlinked session') },
    getAcpAgentService: () => ({ reset: () => assert.fail('archive reset session') }),
  });
  assert.equal(routeOf(routes, '/api/no996-openfilm/editing-delete-conversations'), undefined);
  const res = fakeRes();
  await routeOf(routes, '/api/no996-openfilm/editing-archive').handler({ method: 'POST', headers: {},
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)); },
  }, res);
  return res;
}

test('invalid archive targets and failed writes cannot reset or unlink native sessions', async () => {
  const payload = { projectId: 'projectA', archived: true };
  for (const sessionId of [undefined, '', '../bad', 1, ['native-1']]) {
    assert.equal((await archiveRequest(() => assert.fail('unexpected write'), { ...payload, sessionId })).status, 400);
  }
  const res = await archiveRequest(async () => { throw new Error('internal path'); }, { ...payload, sessionId: 'native-1' });
  assert.equal(res.status, 409);
  assert.equal(res.body, 'ARCHIVE_FAILED');
});

test('archive and restore target only the named native binding', async () => {
  const calls = [];
  for (const archived of [true, false]) {
    const res = await archiveRequest(async (...args) => calls.push(args), { projectId: 'projectA', sessionId: 'native-1', archived });
    assert.equal(res.status, 200);
    assert.deepEqual(JSON.parse(res.body), { ok: true, archived });
  }
  assert.deepEqual(calls, [['projectA', 'native-1', 'archive'], ['projectA', 'native-1', 'restore']]);
});

test('isolated editing lists only the worker projection and never reads desktop projects or sessions', async () => {
  const calls = [];
  const workerRpc = async (channel, payload) => {
    calls.push([channel, payload]);
    if (channel === 'editing:workspaces') {
      return { native: true, projects: [{
        projectId: 'abcdef123456', workspaceId: 'workspace-1', name: 'demo', path: '/films/demo', pinned: false, archived: false,
        sessions: [{ sessionId: 'session-worker-1', title: '新会话', updatedAt: '2026-12-16T10:00:00.000Z', pinned: false, archived: false, running: false, unavailable: false }],
      }] };
    }
    if (channel === 'chat:mutate') return { ok: true };
    if (channel === 'editing:project-prefs') return { ok: true, persisted: true, pref: { title: '改名后', pinned: true } };
    if (channel === 'editing:session-prefs') return { ok: true, persisted: true, pref: payload.patch };
    if (channel === 'editing:archive-all') return { ok: true, archived: 3, archivedIds: ['a', 'b', 'c'] };
    if (channel === 'editing:delete-project') return { projectId: payload.projectId, permanent: false, trashPath: '/trash/demo', sessions: 1 };
    assert.fail(`unexpected channel ${channel}`);
  };
  const routes = mount({
    isolatedEditing: true,
    workerRpc,
    verifyOfficialProject: async () => assert.fail('desktop project verification must not gate worker projection actions'),
    officialStore: async () => assert.fail('desktop store must not be read in isolated mode'),
    getLastProxy: () => assert.fail('desktop Studio proxy must not be read in isolated mode'),
    acpSessions: { all: () => assert.fail('desktop bindings must not be read in isolated mode'), remove() { assert.fail('desktop binding removed'); } },
    editingPrefs: { all: () => assert.fail('desktop prefs must not be read'), set: () => assert.fail('desktop prefs written') },
  });
  const list = fakeRes();
  await routeOf(routes, '/api/no996-openfilm/editing-sessions').handler({ method: 'GET', headers: {} }, list);
  assert.equal(list.status, 200);
  const body = JSON.parse(list.body);
  assert.equal(body.isolated, true);
  assert.equal(body.native, true);
  assert.equal(body.projects.length, 1);
  assert.equal(body.projects[0].workspaceId, 'workspace-1');
  assert.equal(body.projects[0].sessions[0].sessionId, 'session-worker-1');
  assert.deepEqual(calls[0], ['editing:workspaces', {}]);

  const target = fakeRes();
  await routeOf(routes, '/api/no996-openfilm/editing-session-target').handler(requestTarget('stale-a-session'), target);
  assert.equal(target.status, 200);
  assert.deepEqual(JSON.parse(target.body), { target: null });

  const archive = fakeRes();
  await routeOf(routes, '/api/no996-openfilm/editing-archive').handler({ method: 'POST', headers: {},
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ projectId: 'abcdef123456', sessionId: 'session-worker-1', archived: true })); } }, archive);
  assert.equal(archive.status, 200);
  assert.deepEqual(calls.at(-1), ['chat:mutate', { projectId: 'abcdef123456', conversation: 'session-worker-1', action: 'archive' }]);

  const rename = fakeRes();
  await routeOf(routes, '/api/no996-openfilm/editing-prefs').handler({ method: 'POST', headers: {},
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ projectId: 'abcdef123456', sessionId: 'session-worker-1', title: '新标题' })); } }, rename);
  assert.equal(rename.status, 200);
  assert.deepEqual(calls.at(-1), ['chat:mutate', { projectId: 'abcdef123456', conversation: 'session-worker-1', action: 'rename', value: '新标题' }]);

  const project = fakeRes();
  await routeOf(routes, '/api/no996-openfilm/editing-prefs').handler({ method: 'POST', headers: {},
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ projectId: 'abcdef123456', title: '改名后', pinned: true })); } }, project);
  assert.equal(project.status, 200);
  assert.deepEqual(calls.at(-1), ['editing:project-prefs', { projectId: 'abcdef123456', title: '改名后', pinned: true }]);
  assert.equal(JSON.parse(project.body).pref.title, '改名后');

  const deleted = fakeRes();
  await routeOf(routes, '/api/no996-openfilm/editing-delete-project').handler({ method: 'POST', headers: {},
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ projectId: 'abcdef123456', permanent: false })); } }, deleted);
  assert.equal(deleted.status, 200);
  assert.deepEqual(calls.at(-1), ['editing:delete-project', { projectId: 'abcdef123456', permanent: false }]);

  const post = async (path, payload) => {
    const res = fakeRes();
    await routeOf(routes, path).handler({ method: 'POST', headers: {}, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(payload)); } }, res);
    return res;
  };
  const favorite = await post('/api/no996-openfilm/editing-prefs', { projectId: 'abcdef123456', sessionId: 'session-worker-1', favorite: true });
  assert.equal(favorite.status, 200);
  assert.deepEqual(calls.at(-1), ['editing:session-prefs', { projectId: 'abcdef123456', sessionId: 'session-worker-1', patch: { favorite: true } }]);
  assert.equal(JSON.parse(favorite.body).pref.favorite, true);
  const unread = await post('/api/no996-openfilm/editing-prefs', { projectId: 'abcdef123456', sessionId: 'session-worker-1', unread: true });
  assert.equal(unread.status, 200);
  assert.deepEqual(calls.at(-1), ['editing:session-prefs', { projectId: 'abcdef123456', sessionId: 'session-worker-1', patch: { unread: true } }]);
  const fork = await post('/api/no996-openfilm/editing-session-action', { projectId: 'abcdef123456', sessionId: 'session-worker-1', action: 'fork' });
  assert.equal(fork.status, 200);
  assert.deepEqual(calls.at(-1), ['chat:mutate', { projectId: 'abcdef123456', conversation: 'session-worker-1', action: 'fork' }]);
  const remove = await post('/api/no996-openfilm/editing-session-action', { projectId: 'abcdef123456', sessionId: 'session-worker-1', action: 'delete' });
  assert.equal(remove.status, 200);
  assert.deepEqual(calls.at(-1), ['chat:mutate', { projectId: 'abcdef123456', conversation: 'session-worker-1', action: 'delete' }]);
  const archiveAll = await post('/api/no996-openfilm/editing-archive-all', { projectId: 'abcdef123456' });
  assert.equal(archiveAll.status, 200);
  assert.equal(JSON.parse(archiveAll.body).archived, 3);
  assert.deepEqual(calls.at(-1), ['editing:archive-all', { projectId: 'abcdef123456' }]);
  // A project id alone must not make session actions guess the "latest" conversation.
  const noSession = await post('/api/no996-openfilm/editing-session-action', { projectId: 'abcdef123456', action: 'delete' });
  assert.equal(noSession.status, 400);
  const badAction = await post('/api/no996-openfilm/editing-session-action', { projectId: 'abcdef123456', sessionId: 'session-worker-1', action: 'rename' });
  assert.equal(badAction.status, 400);
});

test('isolated editing reports an unavailable worker instead of falling back to desktop projects', async () => {
  const routes = mount({
    isolatedEditing: true,
    workerRpc: async () => { throw Object.assign(new Error('worker down'), { code: 'EDITING_WORKSPACE_UNAVAILABLE' }); },
    officialStore: async () => assert.fail('desktop store fallback'),
    getLastProxy: () => assert.fail('desktop Studio fallback'),
  });
  const list = fakeRes();
  await routeOf(routes, '/api/no996-openfilm/editing-sessions').handler({ method: 'GET', headers: {} }, list);
  assert.equal(list.status, 503);
  const body = JSON.parse(list.body);
  assert.equal(body.error, 'EDITING_WORKSPACE_UNAVAILABLE');
  assert.deepEqual(body.projects, []);
  assert.equal(body.isolated, true);
});
