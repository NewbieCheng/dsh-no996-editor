import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { desktopLibrary, importProjects } from '../src/editing-runtime/project-import.mjs';
import { createEditingRuntimePool } from '../src/editing-runtime/pool.mjs';
import { createEditingWorkerStudioBridge } from '../src/editing-runtime/route-bridge.mjs';

async function put(file, value) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, typeof value === 'string' ? value : JSON.stringify(value));
}
const json = async file => JSON.parse(await readFile(file, 'utf8'));
async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'editing-upgrade-'));
  t.after(() => rm(home, { recursive: true, force: true, maxRetries: 30, retryDelay: 150 }));
  const source = desktopLibrary({ OPENFILM_HOME: join(home, 'old'), OPENFILM_SHARED_HOME: join(home, 'shared'),
    DSH_HOME: join(home, 'desktop'), OPENFILM_LIBRARY: join(home, 'default') }, home);
  const root = join(home, 'runtime'), library = join(home, 'chosen'), external = join(home, 'other', 'outside');
  const oldPlugin = join(source.desktop, 'no996-openfilm');
  await put(join(source.shared, 'prefs.json'), { projectsFolder: library, savedFolder: join(home, 'saved'), secret: 'private' });
  await put(join(source.studio, 'studio.json'), { recent: [{ id: 'external0001', path: external, openedAt: Date.now(), folderId: 'group1', sessionId: 'private' }],
    folders: [{ id: 'group1', name: '旧分组', createdAt: 1 }] });
  await put(join(external, 'film.html'), '<!doctype html><html>old work</html>');
  await put(join(external, '.openfilm', 'id'), 'external0001\n');
  await put(join(oldPlugin, 'editing-prefs.json'), { version: 1, projects: { external0001: { title: '旧标题', pinned: true, directorSessionId: 'private' } } });
  await put(join(oldPlugin, 'preferences.json'), { onboardingCompleted: true, lastProjectId: 'external0001', cachedBalance: 'private' });
  await put(join(oldPlugin, 'session-ownership-v3.json'), { owner: 'private' });
  return { source, root, library, external, home };
}

test('upgrade imports registrations and paths once, not chat, and retries safely with the old backup', async t => {
  const { source, root, library, external, home } = await fixture(t);
  const old = join(source.studio, 'studio.json');
  const backup = await json(old);
  await put(old, '{');
  await assert.rejects(importProjects(root, source), /index/);
  await put(old + '.backup', backup);
  const extra = join(home, 'old-workers');
  await put(join(extra, 'w1', 'openfilm-home', 'studio.json'), { recent: [
    { id: 'duplicate001', path: external }, { id: 'other0000001', path: join(home, 'offline'), offSidebar: true },
  ] });
  const receipt = await importProjects(root, { ...source, previousWorkers: extra });
  assert.equal(receipt.count, 2);
  const studio = join(root, 'openfilm-home'), plugin = join(root, 'dsh-home', 'no996-openfilm');
  const state = await json(join(studio, 'studio.json'));
  assert.equal(state.folders[0].name, '旧分组');
  assert.equal(state.recent[0].folderId, 'group1');
  assert.equal(state.recent[1].offSidebar, true);
  assert.equal(state.recent[0].sessionId, undefined);
  assert.deepEqual(await json(join(studio, 'prefs.json')), { projectsFolder: library, savedFolder: join(home, 'saved') });
  assert.deepEqual((await json(join(plugin, 'editing-prefs.json'))).projects.external0001, { title: '旧标题', pinned: true });
  assert.deepEqual(await json(join(plugin, 'preferences.json')), { onboardingCompleted: true, lastProjectId: 'external0001' });
  await assert.rejects(readFile(join(plugin, 'session-ownership-v3.json')), { code: 'ENOENT' });
  await put(join(studio, 'studio.json'), { recent: [] });
  await put(join(studio, 'prefs.json'), { projectsFolder: null });
  await importProjects(root, source);
  assert.deepEqual(await json(join(studio, 'studio.json')), { recent: [] });
  assert.deepEqual(await json(join(studio, 'prefs.json')), { projectsFolder: null });
  assert.deepEqual(await json(old + '.backup'), backup);
  assert.equal(await readFile(old, 'utf8'), '{');
});

test('official Worker reopens legacy external and library projects in place across process restarts', async t => {
  const { source, root, library, external } = await fixture(t);
  const existing = join(library, 'original');
  await put(join(existing, 'film.html'), '<!doctype html><html>original</html>');
  await put(join(existing, '.openfilm', 'id'), 'original0001\n');
  const old = await readFile(join(source.studio, 'studio.json'), 'utf8');
  let firstRoot, newId;
  for (let round = 0; round < 2; round++) {
    const pool = createEditingRuntimePool({ root, librarySource: source });
    try {
      const bridge = createEditingWorkerStudioBridge({ acquireWorker: () => pool.acquire('studio') });
      const conn = await bridge.connection();
      const descriptor = await pool.acquire('studio');
      firstRoot ??= descriptor.root;
      assert.equal(descriptor.root, firstRoot);
      const response = await fetch(`${conn.studioOrigin}/api/projects`, { headers: { origin: conn.studioOrigin, cookie: conn.cookie } });
      assert.equal(response.status, 200);
      const { projects } = await response.json();
      assert.equal(projects.find(p => p.id === 'external0001')?.path, external);
      assert.equal(projects.find(p => p.id === 'original0001')?.path, existing);
      if (!round) {
        const created = await bridge.rpc('project:create-blank', { ratio: '16:9', seconds: 30, language: '中文' });
        assert.equal(dirname(created.path), library);
        newId = created.projectId;
      } else assert.ok(projects.some(p => p.id === newId));
    } finally { await pool.dispose(); }
  }
  assert.equal(await readFile(join(external, 'film.html'), 'utf8'), '<!doctype html><html>old work</html>');
  assert.equal(await readFile(join(existing, 'film.html'), 'utf8'), '<!doctype html><html>original</html>');
  assert.equal(await readFile(join(source.studio, 'studio.json'), 'utf8'), old);
});
