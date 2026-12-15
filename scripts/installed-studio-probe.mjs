// Does the *installed* plugin still start Studio? A local `file:` install can
// prune dependencies the tarball bundled (see docs/playbooks/incident.md); this
// probe loads Studio exactly as the Host does, from the profile's copy, in a
// throwaway OPENFILM_HOME, and never touches a person's projects.
//
//   node scripts/installed-studio-probe.mjs [profile]
import { mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const profile = process.argv[2] || 'desktop';
const pkgDir = process.env.NO996_PROBE_PACKAGE_DIR ? resolve(process.env.NO996_PROBE_PACKAGE_DIR)
  : join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'profiles', profile, 'node_modules/@newbiecheng/dsh-no996-editor');
const temp = mkdtempSync(join(tmpdir(), 'openfilm-installed-probe-'));
process.env.OPENFILM_HOME = join(temp, 'home');
process.env.OPENFILM_SHARED_HOME = join(temp, 'home');
process.env.OPENFILM_SAVED = join(temp, 'saved');

process.env.OPENFILM_NO_UPDATE_CHECK = '1';
process.env.OPENFILM_NO_STATS = '1';
process.env.OPENFILM_NO_BROWSER = '1';
process.env.OPENFILM_LIBRARY = join(temp, 'library');
process.env.OPENFILM_LIBRARY_CACHE = join(temp, 'library-cache');
const realFetch = globalThis.fetch;
globalThis.fetch = (request, options) => {
  const url = new URL(request.url ?? request);
  return ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    ? realFetch(request, options) : Promise.reject(new Error('Only loopback is allowed in this probe'));
};
let studio;
try {
  const runtime = await import(pathToFileURL(join(pkgDir, 'src/studio/studio-runtime.mjs')).href);
  const { createBlankOfficialProject } = await import(pathToFileURL(join(pkgDir, 'src/official/official-templates.mjs')).href);
  const { resolveOfficialShell } = await import(pathToFileURL(join(pkgDir, 'src/official/official-shell.mjs')).href);
  const start = await runtime.loadPinnedStudio();
  const editorDir = await resolveOfficialShell();
  studio = await start({ port: 0, advertise: false, stays: true, editorDir, openBrowser: () => {} });
  const call = (path, body) => fetch(`http://127.0.0.1:${studio.port}${path}`, {
    headers: { 'x-studio-key': studio.key, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(15000),
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  });
  const health = await (await call('/api/health')).json();
  if (health.product !== 'openfilm-studio' || health.app !== true) throw new Error('Studio answered, but not as a running app');
  const { projectId } = await createBlankOfficialProject({ ratio: '16:9', parentDir: temp, createProject: async path => {
    const response = await call('/api/projects', { path });
    if (!response.ok) throw new Error(`Could not register probe project: HTTP ${response.status}`);
    const value = await response.json();
    return value.project ?? value;
  } });
  const routes = await Promise.all(['settings', 'markers', 'captions', 'preview-cache?fps=30'].map(async route => {
    const response = await call(`/api/plugins/film/projects/${encodeURIComponent(projectId)}/${route}`);
    if (!response.ok) {
      const detail = (await response.json().catch(() => null))?.error;
      throw new Error(`${route}: HTTP ${response.status}${typeof detail === 'string' && detail.includes('playwright') ? ' (Playwright load failed)' : ''}`);
    }
    return [route, response.status];
  }));
  console.log(JSON.stringify({ profile, version: runtime.OPENFILM_VERSION, electron: process.versions.electron ?? null, routes: Object.fromEntries(routes) }));
} finally {
  if (studio) await studio.close().catch(() => {});
  rmSync(temp, { recursive: true, force: true });
}
