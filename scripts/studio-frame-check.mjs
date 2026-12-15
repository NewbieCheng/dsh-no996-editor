import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Studio 级抽帧验证：不是无头浏览器直开页面，而是让**同一个 Studio 渲染器**
 * 去画模板装成的项目。它复刻 no996_frame 的请求（/api/projects/:id/media），
 * 所以比"页面能打开"更接近用户看到的成片。
 *
 *   node scripts/studio-frame-check.mjs [templateId] [at] [--export] [--archive path/to/local.tgz] [--assets path/to/local.tgz --asset-sha256 digest]
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const templateId = process.argv[2] || 'motion-styles';
const at = Number(process.argv[3] ?? 2);
const archiveAt = process.argv.indexOf('--archive');
const archive = archiveAt === -1 ? null : process.argv[archiveAt + 1];
if (archiveAt !== -1 && (!archive || !archive.endsWith('.tgz'))) throw new Error('--archive needs the local test .tgz path');
const assetsAt = process.argv.indexOf('--assets');
const assets = assetsAt === -1 ? null : process.argv[assetsAt + 1];
const shaAt = process.argv.indexOf('--asset-sha256');
const assetSha = shaAt === -1 ? null : process.argv[shaAt + 1];
if (assetsAt !== -1 && (!assets?.endsWith('.tgz') || !/^[a-f0-9]{64}$/.test(assetSha))) throw new Error('--assets requires a local tarball and --asset-sha256');
const temp = mkdtempSync(join(tmpdir(), 'openfilm-studio-frame-'));
process.env.DSH_HOME = join(temp, 'dsh');
process.env.OPENFILM_HOME = join(temp, 'home');
process.env.OPENFILM_SHARED_HOME = join(temp, 'home');
process.env.OPENFILM_NO_BROWSER = '1';
process.env.OPENFILM_NO_STATS = '1';
process.env.OPENFILM_NO_UPDATE_CHECK = '1';
if (assets) {
  process.env.NODE_TEST_CONTEXT = 'child-v8';
  delete process.env.OPENFILM_COMMUNITY_LIBRARY_URL;
  delete process.env.OPENFILM_COMMUNITY_LIBRARY_V2_URL;
  const loopbackFetch = globalThis.fetch;
  globalThis.fetch = (input, options) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return Promise.reject(new Error('External fetch disabled for the packaged asset smoke'));
    return loopbackFetch(input, options);
  };
}

let studio;
try {
  if (archive) execFileSync('tar', ['-xf', resolve(archive), '-C', temp], { stdio: 'inherit' });
  const packageRoot = archive ? join(temp, 'package') : root;
  const moduleAt = path => import(pathToFileURL(join(packageRoot, path)).href);
  const { loadPinnedStudio, OPENFILM_VERSION } = await moduleAt('src/studio/studio-runtime.mjs');
  const { createStudioHttp } = await moduleAt('src/studio/studio-http.mjs');
  const { resolveOfficialShell } = await moduleAt('src/official/official-shell.mjs');
  if (!(await resolveOfficialShell())) throw new Error('The package shell did not validate');
  if (assets) {
    const { installVerifiedOfflineAssets } = await moduleAt('src/film/offline-asset-store.mjs');
    await installVerifiedOfflineAssets(readFileSync(resolve(assets)), { expectedSha256: assetSha, expectedVersion: '0.1.0' });
  }
  const startStudio = await loadPinnedStudio();
  studio = await startStudio({ port: 0, advertise: false, stays: true, openBrowser: () => {} });

  const { installTemplate } = await moduleAt('src/official/official-templates.mjs');
  const { openProject } = await moduleAt('node_modules/openfilm/studio/server/projects.mjs');
  const health = await (await fetch(studio.origin + '/api/health', { signal: AbortSignal.timeout(5000) })).json();
  if (health.version !== OPENFILM_VERSION || health.app !== true || health.product !== 'openfilm-studio') throw new Error('Unexpected Studio health');
  console.log(JSON.stringify({ source: archive ? 'extracted local archive' : 'workspace', kernel: OPENFILM_VERSION, shell: 'verified' }));
  if (assets) {
    const catalog = await fetch(studio.origin + '/api/library', { headers: { 'x-studio-key': studio.key } });
    const index = await catalog.json();
    if (!catalog.ok || !index.items?.some(item => item.id === 'transitions/glitch') || !index.items?.some(item => item.cat === 'template')) throw new Error('Installed assets were not visible to Studio');
    console.log(JSON.stringify({ assetPack: '0.1.0', catalogItems: index.items.length, transition: true, templates: true }));
  }
  const installed = await installTemplate({
    root: join(packageRoot, 'vendor', 'templates'),
    id: templateId,
    parentDir: join(temp, 'library'),
    createProject: async (path) => {
      const project = await openProject(path);
      return { id: project.id, path: project.path };
    },
    titleFor: () => templateId,
  });

  const url = new URL('/api/projects/' + encodeURIComponent(installed.projectId) + '/media', 'http://127.0.0.1:' + studio.port);
  url.searchParams.set('what', 'frame');
  url.searchParams.set('path', 'film.html');
  url.searchParams.set('ms', String(Math.round(at * 1000)));
  url.searchParams.set('w', '1920');
  const response = await fetch(url, { headers: { 'x-studio-key': studio.key, 'accept-encoding': 'identity' } });
  if (!response.ok) throw new Error('Studio refused frame: HTTP ' + response.status + ' ' + (await response.text()).slice(0, 200));
  const bytes = new Uint8Array(await response.arrayBuffer());
  const out = join(root, '.tmp-frames', 'studio-' + templateId + '-t' + at + '.jpg');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, bytes);
  console.log(JSON.stringify({ templateId, projectId: installed.projectId, at, bytes: bytes.byteLength, out, type: response.headers.get('content-type') }, null, 1));
  if (process.argv.includes('--export')) {
    const { isAbsolute, relative } = await import('node:path');
    const http = createStudioHttp({ studio: async () => ({ origin: studio.origin, key: studio.key, version: OPENFILM_VERSION }) });
    const base = '/api/projects/' + encodeURIComponent(installed.projectId);
    const before = await http.get(base);
    const clips = before.doc?.tracks?.flatMap(track => track.clips) ?? [];
    const clip = clips.at(-1);
    if (!before.rev || !clip?.id || !Number.isFinite(clip.at)) throw new Error('Studio did not report an editable clip');
    const edited = await http.post(base + '/edit', { body: { base: before.rev, ops: [{ op: 'move', clip: clip.id, at: clip.at + 1 }] } });
    if (!edited.rev || edited.rev === before.rev) throw new Error('The film revision did not move after editing');
    const folder = join(temp, 'exports');
    mkdirSync(folder);
    const route = base + '/exports';
    const { exports: [started] } = await http.post(route, { body: { folder, jobs: [{ kind: 'video', codec: 'h264', fps: 12, shortEdge: 180, range: [0, 1] }] } });
    if (!started?.id) throw new Error('Studio did not queue the export');
    const deadline = Date.now() + 60_000;
    let job;
    do {
      const { exports } = await http.get(route, { query: { view: 'queue' } });
      job = exports?.find(candidate => candidate.id === started.id);
      if (job && !['waiting', 'running'].includes(job.status)) break;
      await new Promise(done => setTimeout(done, 250));
    } while (Date.now() < deadline);
    if (job?.status !== 'done' || !job.outputs?.[0]) throw new Error('Export did not finish: ' + JSON.stringify(job));
    const output = job.outputs[0];
    const name = relative(folder, output);
    if (!name || name.startsWith('..') || isAbsolute(name) || statSync(output).size === 0) throw new Error('Export is missing from the temporary folder');
    const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_frames:format=duration', '-of', 'json', output], { encoding: 'utf8' }));
    const video = info.streams?.[0];
    const duration = Number(info.format?.duration);
    if (video?.codec_name !== 'h264' || Number(video.nb_frames) !== 12 || Math.abs(duration - 1) > 0.1) throw new Error('Unexpected encoded media: ' + JSON.stringify(info));
    console.log(JSON.stringify({ edit: 'accepted', export: job.status, codec: video.codec_name, frames: Number(video.nb_frames), duration, bytes: statSync(output).size }));
  }

} finally {
  if (studio) await studio.close().catch(() => {});
  rmSync(temp, { recursive: true, force: true });
}
