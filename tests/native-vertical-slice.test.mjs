import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { join } from 'node:path';
import { createNativeStudioHost } from '../src/host/composition/native-studio-host.mjs';
import { inject as PLUGIN_INJECT } from '../index.js';
import { createNativeFixtureRoot, createMockDshServices, assertRealDshToolContract, createStrictCordisContext } from './native/fixtures/native-fixtures.mjs';

function makeReq(method, url, body = null, headers = {}) {
  const payload = body !== null ? JSON.stringify(body) : '';
  const req = Readable.from(payload ? [Buffer.from(payload, 'utf8')] : []);
  req.method = method;
  req.url = url;
  req.headers = { 'content-type': 'application/json', ...headers };
  return req;
}

function makeRes() {
  const state = { status: 200, headers: {}, body: '' };
  return {
    writeHead(status, headers = {}) {
      state.status = status;
      Object.assign(state.headers, headers);
      return this;
    },
    end(chunk = '') {
      state.body += String(chunk);
    },
    json() {
      return JSON.parse(state.body);
    },
    get status() { return state.status; },
  };
}

test('B1 vertical slice: cold start without Studio -> project/work -> edit -> AI candidate -> accept -> restart recovery', async () => {
  const fx = createNativeFixtureRoot();
  const dsh = createMockDshServices();
  const routes = new Map();
  const tools = new Map();

  const ctx = {
    connection: dsh.connection,
    sessionController: dsh.sessionController,
    webServer: {
      register({ path, handler }) {
        routes.set(path, handler);
        return () => routes.delete(path);
      },
    },
    tools: {
      register(tool) {
        assertRealDshToolContract(tool);
        tools.set(tool.name, tool);
        return () => tools.delete(tool.name);
      },
    },
    get(name) {
      return dsh[name] ?? null;
    },
  };

  let host = createNativeStudioHost(ctx, {
    storageRoot: fx.storageRoot,
    projectsBaseDir: join(fx.root, 'projects'),
  });

  try {
    const handler = routes.get('/api/no996-native');
    assert.ok(handler, 'Native host route must be registered');
    assert.ok(tools.has('native_studio_propose_edit'), 'native_studio_propose_edit tool must be registered');

    const call = async (method, path, body = null, headers = {}) => {
      const req = makeReq(method, `/api/no996-native${path}`, body, headers);
      const res = makeRes();
      await handler(req, res);
      return { status: res.status, data: res.json() };
    };

    // 1. Bootstrap without legacy Studio
    const boot = await call('GET', '/bootstrap');
    assert.equal(boot.status, 200);
    assert.equal(boot.data.nativeStudio, true);

    // 2. Create project & default work
    const created = await call('POST', '/projects', { name: '垂直切片项目', workTitle: '主片' });
    assert.equal(created.status, 201);
    const projectId = created.data.project.projectId;
    const workId = created.data.defaultWork.workId;

    // 3. Read snapshot
    const snap1 = await call('GET', `/works/${projectId}/${workId}/main/snapshot`);
    assert.equal(snap1.status, 200);
    const rev1 = snap1.data.snapshot.revision;

    // 4. User applies timeline edit
    const edited = await call('POST', `/works/${projectId}/${workId}/main/edit`, {
      baseRevision: rev1,
      opId: 'user-insert-1',
      ops: [{
        type: 'insertClip',
        trackId: 'v1',
        clip: { id: 'c1', assetId: 'intro', kind: 'video', at: 0, in: 0, duration: 480000, volume: 1 },
      }],
    });
    assert.equal(edited.status, 200);

    // 5. Agent proposes candidate via tool (assert DSH output.render + cross-project isolation)
    const proposeTool = tools.get('native_studio_propose_edit');
    const created2 = await call('POST', '/projects', { name: '另一个项目', workTitle: '作品2' });
    const otherProjectId = created2.data.project.projectId;
    await host.projectStore.bindSession({
      projectId: otherProjectId,
      workId: created2.data.defaultWork.workId,
      branchId: 'main',
      address: { kind: 'root', sessionId: 'sess-other-proj' },
    });
    await assert.rejects(
      proposeTool.execute({
        projectId,
        workId,
        branchId: 'main',
        summary: '跨项目越权尝试',
        ops: [{ type: 'setTrackLock', trackId: 'v1', locked: true }],
      }, { sessionId: 'sess-other-proj' }),
      err => err.code === 'ACCESS_DENIED',
    );

    const toolRes = await proposeTool.execute({
      projectId,
      workId,
      branchId: 'main',
      summary: 'AI 添加片头字幕',
      ops: [{
        type: 'setSubtitle',
        subtitle: { id: 'sub-ai-1', trackId: 'sub1', at: 0, duration: 240000, text: 'AI 片头' },
      }],
    });
    assert.ok(toolRes.candidateId);
    const rendered = proposeTool.output.render({}, toolRes);
    assert.equal(rendered[0].type, 'text');
    assert.match(rendered[0].text, /AI 添加片头字幕/);

    // 6. Accept candidate
    const accepted = await call('POST', `/works/${projectId}/${workId}/main/candidates/${toolRes.candidateId}/accept`, {});
    assert.equal(accepted.status, 200);
    assert.equal(accepted.data.document.subtitles[0].text, 'AI 片头');

    // 7. Dispose & cold-restart Host, verify persistence
    host.dispose();
    assert.equal(routes.size, 0);

    host = createNativeStudioHost(ctx, {
      storageRoot: fx.storageRoot,
      projectsBaseDir: join(fx.root, 'projects'),
    });
    const handler2 = routes.get('/api/no996-native');
    const req2 = makeReq('GET', `/api/no996-native/works/${projectId}/${workId}/main/snapshot`);
    const res2 = makeRes();
    await handler2(req2, res2);
    assert.equal(res2.status, 200);
    const snapAfterRestart = res2.json();
    assert.equal(snapAfterRestart.snapshot.document.tracks[0].clips.length, 1);
    assert.equal(snapAfterRestart.snapshot.document.subtitles[0].text, 'AI 片头');
  } finally {
    host.dispose();
    fx.cleanup();
  }
});

test('R02: failed tool registration rolls back routes and inactive context refuses requests', async () => {
  const fx = createNativeFixtureRoot();
  const dsh = createMockDshServices();
  const routes = new Map();
  let connectionTouched = false;

  const ctx = {
    scope: { isActive: true },
    connection: {
      admit() {
        connectionTouched = true;
        return { peer: dsh.desktopPeer };
      },
    },
    webServer: {
      register({ path, handler }) {
        routes.set(path, handler);
        return () => routes.delete(path);
      },
    },
    tools: {
      register() {
        throw new Error('tool registration boom');
      },
    },
    get(name) {
      return dsh[name] ?? null;
    },
  };

  try {
    assert.throws(
      () => createNativeStudioHost(ctx, { storageRoot: fx.storageRoot, projectsBaseDir: join(fx.root, 'projects') }),
      /tool registration boom/,
    );
    assert.equal(routes.size, 0, 'All mounted routes must be rolled back if tool registration fails');

    // Disposed host guard
    ctx.tools.register = (tool) => {
      assertRealDshToolContract(tool);
      return () => {};
    };
    const host = createNativeStudioHost(ctx, { storageRoot: fx.storageRoot, projectsBaseDir: join(fx.root, 'projects') });
    const handler = routes.get('/api/no996-native');
    host.dispose();
    const req = makeReq('GET', '/api/no996-native/bootstrap');
    const res = makeRes();
    await handler(req, res);
    assert.equal(res.status, 503);
    assert.equal(res.json().error.code, 'HOST_INACTIVE');
    assert.equal(connectionTouched, false, 'Disposed host must fail before touching ctx.connection');
  } finally {
    fx.cleanup();
  }
});

test('R01/R02/R03 strict Cordis Proxy: real index.js inject, desktop auth, projects, sessions, team', async () => {
  assert.equal(PLUGIN_INJECT.includes('connection.authentication'), true, 'index.js must inject connection.authentication');
  const fx = createNativeFixtureRoot();
  const dsh = createMockDshServices();
  const routes = new Map();
  const tools = new Map();

  let strictCtx;
  const authService = {
    authenticate(headers = {}) {
      if (headers['x-mock-peer'] === 'none') return { rejection: 401 };
      if (headers['x-mock-peer'] === 'api') return { peer: dsh.apiPeer };
      if (headers.cookie === 'dsh-desktop-session=invalid') return { rejection: 401 };
      if (headers.cookie === 'dsh-desktop-session=valid') return { peer: dsh.desktopPeer };
      return { rejection: 401 };
    },
  };

  strictCtx = createStrictCordisContext({
    'connection.authentication': authService,
    connection: {
      browserPeer: dsh.desktopPeer,
      admit({ headers } = {}) {
        // Real DSH HostConnectionService reads ctx['connection.authentication']
        const auth = strictCtx['connection.authentication'];
        return auth.authenticate(headers);
      },
    },
    sessionController: dsh.sessionController,
    agentTeams: dsh.agentTeams,
    subagents: dsh.subagents,
    modelController: {
      catalog() { throw new Error('model catalog offline'); },
    },
    webServer: {
      register({ path, handler }) {
        routes.set(path, handler);
        return () => routes.delete(path);
      },
    },
    tools: {
      register(tool, opts) {
        assertRealDshToolContract(tool);
        if (typeof opts?.when === 'function') opts.when({ agent: { preset: 'openfilm-video-editing' } });
        tools.set(tool.name, tool);
        return () => tools.delete(tool.name);
      },
    },
  }, PLUGIN_INJECT);

  const failingMediaAdapter = {
    async probe() { throw new Error('media probe failed'); },
    async dispose() {},
  };

  const host = createNativeStudioHost(strictCtx, {
    storageRoot: fx.storageRoot,
    projectsBaseDir: join(fx.root, 'projects'),
    mediaAdapter: failingMediaAdapter,
  });

  try {
    const handler = routes.get('/api/no996-native');
    const call = async (method, path, body = null, headers = { cookie: 'dsh-desktop-session=valid' }) => {
      const req = makeReq(method, `/api/no996-native${path}`, body, headers);
      const res = makeRes();
      await handler(req, res);
      return { status: res.status, data: res.json() };
    };

    // Invalid, missing, and API-only credentials must all be rejected (403)
    const missingCred = await call('GET', '/bootstrap', null, {});
    assert.equal(missingCred.status, 403);
    assert.equal(missingCred.data.error.code, 'ACCESS_DENIED');

    const badCookie = await call('GET', '/bootstrap', null, { cookie: 'dsh-desktop-session=invalid' });
    assert.equal(badCookie.status, 403);
    assert.equal(badCookie.data.error.code, 'ACCESS_DENIED');

    const apiOnly = await call('GET', '/bootstrap', null, { 'x-mock-peer': 'api' });
    assert.equal(apiOnly.status, 403);
    assert.equal(apiOnly.data.error.code, 'ACCESS_DENIED');

    // Valid desktop credential succeeds across bootstrap, projects, works, library, sessions, team
    const boot = await call('GET', '/bootstrap');
    assert.equal(boot.status, 200);
    assert.equal(boot.data.ok, true);
    assert.equal(boot.data.degraded.media, true);
    assert.deepEqual(boot.data.models, []);
    assert.equal(boot.data.degraded.projects, false);

    const created = await call('POST', '/projects', { name: '严格上下文测试', workTitle: '主作品' });
    assert.equal(created.status, 201);
    const projectId = created.data.project.projectId;

    const workRes = await call('POST', `/projects/${projectId}/works`, { title: '第二作品' });
    assert.equal(workRes.status, 201);

    const listed = await call('GET', '/projects');
    assert.equal(listed.status, 200);
    assert.equal(listed.data.projects.length, 1);

    const lib = await call('GET', '/library');
    assert.equal(lib.status, 200);
    assert.equal(lib.data.ok, true);

    const sessRes = await call('POST', `/sessions/${projectId}/bind`, {
      workId: workRes.data.work.workId,
      branchId: 'main',
      draftToken: 'draft-strict-1',
    });
    assert.equal(sessRes.status, 201);
    assert.ok(sessRes.data.sessionId);

    const teamRes = await call('GET', `/team/${sessRes.data.sessionId}/board`);
    assert.equal(teamRes.status, 200);
    assert.equal(teamRes.data.available, true);
  } finally {
    host.dispose();
    fx.cleanup();
  }
});
