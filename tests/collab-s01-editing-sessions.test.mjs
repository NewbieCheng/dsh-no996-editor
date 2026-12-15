import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEditingRoutes } from '../src/studio/studio-controller/routes/editing.mjs';
import { createSessionGateway } from '../src/native/session/gateway.mjs';

function makeRouteHarness(opts = {}) {
  const handlers = new Map();
  const warnings = [];
  const dir1 = mkdtempSync(join(tmpdir(), 'no996-s01-p1-'));
  const dir2 = mkdtempSync(join(tmpdir(), 'no996-s01-p2-'));

  let controllerItems = [
    { sessionId: 'sess-1', cwd: dir1, updatedAt: Date.now(), projections: { values: { title: '项目一对话' } } },
    { sessionId: 'sess-bad-date', cwd: dir2, updatedAt: 'not-a-valid-date', projections: { values: { title: '坏日期对话' } } },
    { sessionId: 'sess-2', cwd: dir2, updatedAt: Date.now() - 1000, projections: { values: { title: '项目二对话' } } },
  ];
  let studioMode = 'ok';
  let summariesMode = 'ok';

  const rows = [
    { projectId: 'proj_one1', conversation: 'sess-1', sessionId: 'sess-1', cwd: dir1, child: false },
    { projectId: 'proj_two2', conversation: 'sess-bad-date', sessionId: 'sess-bad-date', cwd: dir2, child: false },
    { projectId: 'proj_two2', conversation: 'sess-2', sessionId: 'sess-2', cwd: dir2, child: false },
  ];
  const bindings = {
    all: () => rows,
    hasExactSession: (pid, conv) => rows.some(r => r.projectId === pid && r.conversation === conv),
    getSession: (pid, conv) => rows.find(r => r.projectId === pid && r.conversation === conv),
    childOf: () => false,
  };
  const gateway = createSessionGateway({
    controller: {
      list: async () => {
        if (summariesMode === 'error') throw new Error('DSH_DOWN');
        return { items: controllerItems };
      },
      events: async () => ({ records: [], hasMore: false }),
      state: async () => ({}),
    },
    bindings,
    archive: { state: () => 'active' },
    verify: async pid => {
      if (pid === 'proj_missing') throw Object.assign(new Error('missing dir'), { code: 'ENOENT' });
      return { projectId: pid, path: pid === 'proj_one1' ? dir1 : dir2 };
    },
  });

  let studioProjects = [
    { id: 'proj_one1', name: '正常项目一', path: dir1 },
    { id: 'proj_two2', name: '正常项目二', path: dir2 },
    { id: 'proj_empty', name: '空会话项目', path: dir1 },
  ];

  const BROWSER = { id: 'browser-test', principal: { kind: 'owner' }, interactions: 'answer' };
  createEditingRoutes({
    ctx: { connection: { admit: () => ({ peer: BROWSER }), browserPeer: BROWSER } },
    register: def => { handlers.set(def.path, def.handler); return () => {}; },
    track: () => {},
    acpSessions: { all: () => rows },
    archive: {},
    editingPrefs: { all: () => ({}) },
    verifyOfficialProject: async pid => ({ projectId: pid, path: dir1 }),
    log: { warn: (ev, data) => warnings.push({ ev, data }) },
    getLastProxy: () => ({
      async listProjects() {
        if (studioMode === 'error') throw new Error('STUDIO_DOWN');
        return studioProjects;
      },
    }),
    officialStore: async () => ({
      ...gateway,
      async listSessions(pid, idx, proj) {
        if (pid === 'proj_missing') throw Object.assign(new Error('missing dir'), { code: 'ENOENT' });
        return gateway.listSessions(pid, idx, proj);
      },
    }),
    ...opts,
  });

  const callEditingSessions = async ({ origin = 'http://127.0.0.1:1', peer = BROWSER } = {}) => {
    let status = 0;
    let body = '';
    const headers = {};
    const res = {
      setHeader(k, v) { headers[k.toLowerCase()] = v; },
      writeHead(code, h = {}) { status = code; Object.assign(headers, h); return res; },
      end(chunk = '') { body = String(chunk); },
    };
    const handler = handlers.get('/api/no996-openfilm/editing-sessions');
    await handler({ method: 'GET', headers: { host: '127.0.0.1:1', origin, 'sec-fetch-site': 'same-origin' } }, res, peer);
    return { status, headers, body: body.startsWith('{') ? JSON.parse(body) : body };
  };

  return {
    dir1,
    callEditingSessions,
    warnings,
    setStudioMode: m => { studioMode = m; },
    setSummariesMode: m => { summariesMode = m; },
    setStudioProjects: list => { studioProjects = list; },
    cleanup: () => {
      rmSync(dir1, { recursive: true, force: true });
      rmSync(dir2, { recursive: true, force: true });
    },
  };
}

test('S01: editing-sessions handles healthy, empty, invalid updatedAt, missing folder, Studio failure, DSH summaries failure, and retry recovery without 503', async (t) => {
  const h = makeRouteHarness();
  t.after(h.cleanup);

  // 1. Healthy + empty project + invalid updatedAt session -> 200 (bad date falls back cleanly, never 503!)
  const okRes = await h.callEditingSessions();
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.projects.length, 3);
  assert.equal(okRes.body.projects.find(p => p.projectId === 'proj_one1').sessions.length, 1);
  assert.equal(okRes.body.projects.find(p => p.projectId === 'proj_two2').sessions.length, 2);
  assert.equal(okRes.body.projects.find(p => p.projectId === 'proj_empty').sessions.length, 0);

  // 2. Mixed healthy + missing project folder -> healthy projects stay visible, bad project isolated
  h.setStudioProjects([
    { id: 'proj_one1', name: '正常项目一', path: h.dir1 },
    { id: 'proj_missing', name: '缺失目录项目', path: '/tmp/missing' },
  ]);
  const mixedRes = await h.callEditingSessions();
  assert.equal(mixedRes.status, 200);
  assert.equal(mixedRes.body.projects.find(p => p.projectId === 'proj_one1').sessions.length, 1);
  assert.equal(mixedRes.body.projects.find(p => p.projectId === 'proj_missing').sessionsUnavailable, true);

  // 3. Studio listProjects failure -> falls back to verified bound projects + studioDegraded: true (200)
  h.setStudioMode('error');
  const studioFailRes = await h.callEditingSessions();
  assert.equal(studioFailRes.status, 200);
  assert.equal(studioFailRes.body.studioDegraded, true);
  assert.ok(studioFailRes.body.projects.length >= 2);

  // 4. DSH summaries failure -> still returns known projects with sessionsUnavailable: true (200)
  h.setStudioMode('ok');
  h.setSummariesMode('error');
  const dshFailRes = await h.callEditingSessions();
  assert.equal(dshFailRes.status, 200);
  assert.equal(dshFailRes.body.sessionsUnavailable, true);
  assert.ok(dshFailRes.body.projects.every(p => p.sessionsUnavailable === true));

  // 5. Retry recovery -> returns 200 healthy again
  h.setSummariesMode('ok');
  const recoveredRes = await h.callEditingSessions();
  assert.equal(recoveredRes.status, 200);
  assert.equal(recoveredRes.body.sessionsUnavailable, undefined);
  assert.equal(recoveredRes.body.projects.find(p => p.projectId === 'proj_one1').sessions.length, 1);
  assert.ok(h.warnings.length > 0, 'degraded stages must emit sanitized diagnostics');

  // 6. Unauthorized peer stays rejected (403, never weakened)
  const deniedRes = await h.callEditingSessions({ peer: { id: 'api-peer', principal: { kind: 'api' } } });
  assert.equal(deniedRes.status, 403);
});
