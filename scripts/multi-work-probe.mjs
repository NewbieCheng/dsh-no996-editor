// G0-B probe: can one OpenFilm project hold several editable works, each its
// own draft and each invisible in the project library?
//
//   node scripts/multi-work-probe.mjs [--keep]
//
// It starts the pinned Studio in a throwaway OPENFILM_HOME (never a person's
// projects), registers one project, writes two part films under `parts/`, opens
// each through the film plugin's own route, and reports what changed. The
// evidence wanted: the library list does not grow, each work resolves to its
// own root, an edit reaches only that work, and the project's main film.html is
// untouched. A part film that the film plugin refuses, or an id that lands on
// the main film, is the failure this probe exists to catch.
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const keep = process.argv.includes('--keep');
const temp = mkdtempSync(join(tmpdir(), 'no996-multiwork-'));
process.env.OPENFILM_HOME = join(temp, 'home');
process.env.OPENFILM_SHARED_HOME = join(temp, 'home');
process.env.OPENFILM_SAVED = join(temp, 'saved');
process.env.OPENFILM_LIBRARY = join(temp, 'library');
process.env.OPENFILM_LIBRARY_CACHE = join(temp, 'library-cache');
process.env.OPENFILM_NO_BROWSER = '1';
process.env.OPENFILM_NO_STATS = '1';
process.env.OPENFILM_NO_UPDATE_CHECK = '1';
const realFetch = globalThis.fetch;
globalThis.fetch = (request, options) => {
  const url = new URL(typeof request === 'string' || request instanceof URL ? request : request.url);
  return ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    ? realFetch(request, options) : Promise.reject(new Error('Only loopback is allowed in this probe'));
};

const report = { steps: [], problems: [] };
const note = (step, value) => { report.steps.push({ step, ...value }); };
const problem = message => { report.problems.push(message); };

let studio;
try {
  const runtime = await import('../src/studio/studio-runtime.mjs');
  const { createBlankOfficialProject } = await import('../src/official/official-templates.mjs');
  const start = await runtime.loadPinnedStudio();
  studio = await start({ port: 0, advertise: false, stays: true, openBrowser: () => {} });
  const call = async (path, body = null, method = body ? 'POST' : 'GET') => {
    const response = await fetch(`http://127.0.0.1:${studio.port}${path}`, {
      method,
      headers: { 'x-studio-key': studio.key, 'content-type': 'application/json' },
      signal: AbortSignal.timeout(20000),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    let value = null;
    try { value = text ? JSON.parse(text) : null; } catch { value = text; }
    return { status: response.status, value };
  };
  /** The film plugin answers under its own prefix first; the older prefix is the fallback. */
  const filmCall = async (path, body = null, method = body ? 'POST' : 'GET') => {
    const first = await call(`/api/plugins/film${path}`, body, method);
    if (first.status !== 404) return first;
    return call(`/api${path}`, body, method);
  };

  const health = (await call('/api/health')).value;
  note('runtime', { version: runtime.OPENFILM_VERSION, product: health?.product, app: health?.app });

  const { projectId } = await createBlankOfficialProject({ ratio: '16:9', parentDir: temp, createProject: async path => {
    const response = await call('/api/projects', { path });
    if (response.status !== 200) throw new Error(`Could not register probe project: HTTP ${response.status}`);
    return response.value?.project ?? response.value;
  } });
  const listed = (await call('/api/projects')).value;
  const rows = listed?.projects ?? listed ?? [];
  const row = rows.find(entry => entry.id === projectId);
  if (!row?.path) throw new Error('the probe project is not in the project list');
  const root = row.path;
  const mainFilm = join(root, 'film.html');
  if (!existsSync(mainFilm)) throw new Error('the probe project has no film.html to compare against');
  const blank = readFileSync(mainFilm, 'utf8');
  const mainBefore = blank;
  note('project', { projectId, root, mainBytes: blank.length });

  const before = (await call('/api/projects')).value;
  const beforeIds = (before?.projects ?? before ?? []).map(row => row.id);
  note('library-before', { count: beforeIds.length, ids: beforeIds });

  /** One work: its film under parts/<slug>, its own distinguishable text. */
  const makeWork = async (slug, marker) => {
    const folder = `parts/${slug}`;
    mkdirSync(join(root, 'parts', slug), { recursive: true });
    writeFileSync(join(root, folder, 'film.html'), `${blank}\n<!-- work:${marker} -->\n`);
    const opened = await filmCall(`/projects/${encodeURIComponent(projectId)}/films/open`, { folder });
    return { slug, folder, marker, opened };
  };

  const works = [];
  for (const [slug, marker] of [['work-a', 'A'], ['work-b', 'B']]) {
    const work = await makeWork(slug, marker);
    works.push(work);
    note(`open-${slug}`, { status: work.opened.status, value: work.opened.value });
  }

  for (const work of works) {
    const id = work.opened.value?.project?.id;
    work.id = typeof id === 'string' ? id : undefined;
    if (!work.id) { problem(`${work.slug}: the film plugin did not return a project id`); continue; }
    if (work.id === projectId) problem(`${work.slug}: the returned id is the main project itself`);
    const film = await filmCall(`/projects/${encodeURIComponent(work.id)}`);
    const text = JSON.stringify(film.value ?? '');
    work.text = text;
    work.rev = typeof film.value?.rev === 'string' ? film.value.rev : null;
    note(`read-${work.slug}`, { status: film.status, hasMarker: text.includes(`work:${work.marker}`), rev: work.rev });
    if (!text.includes(`work:${work.marker}`)) problem(`${work.slug}: reading its project id does not reach its own film`);
  }

  // The person's edit path: a real operation through the standard route must
  // land on that work only. `stage` is harmless and always valid.
  const a = works.find(work => work.slug === 'work-a');
  const b = works.find(work => work.slug === 'work-b');
  if (a?.id) {
    const edited = await filmCall(`/projects/${encodeURIComponent(a.id)}/edit`, { base: a.rev, ops: [{ op: 'stage', w: 1080, h: 1920 }] });
    note('edit-work-a', { status: edited.status, rev: edited.value?.rev ?? null });
    if (edited.status !== 200) problem(`work-a: the standard edit route refused a valid operation (HTTP ${edited.status})`);
    else {
      if (edited.value?.rev === a.rev) problem('work-a: the edit returned the same revision');
      const again = await filmCall(`/projects/${encodeURIComponent(a.id)}`);
      const reText = JSON.stringify(again.value ?? '');
      note('reread-work-a', { rev: again.value?.rev ?? null, resized: reText.includes('1920') });
      if (!reText.includes('1920')) problem('work-a: the saved stage change is not there after a re-read');
      if (b?.id) {
        const other = await filmCall(`/projects/${encodeURIComponent(b.id)}`);
        note('reread-work-b-after-a-edit', { rev: other.value?.rev ?? null, unchanged: other.value?.rev === b.rev });
        if (other.value?.rev !== b.rev) problem('editing work-a changed work-b');
      }
    }
  }

  const after = (await call('/api/projects')).value;
  const afterIds = (after?.projects ?? after ?? []).map(row => row.id);
  note('library-after', { count: afterIds.length, ids: afterIds });
  if (afterIds.length !== beforeIds.length) problem(`the library list grew by ${afterIds.length - beforeIds.length}`);
  for (const work of works) if (work.id && afterIds.includes(work.id)) problem(`${work.slug} appears in the project list`);

  if (readFileSync(mainFilm, 'utf8') !== mainBefore) problem('the project main film.html changed');
  const crossRead = works.every(work => {
    if (!work.id) return true;
    const other = works.find(w => w !== work);
    return !other?.text || work.text.includes(`work:${other.marker}`) === false;
  });
  note('isolation', { mainUnchanged: readFileSync(mainFilm, 'utf8') === mainBefore, crossRead });

  // Exports need a real render; report whether the work project at least sees
  // the export route, and leave actual encoding evidence to the batch gate.
  for (const work of works) {
    if (!work.id) continue;
    const queue = await filmCall(`/projects/${encodeURIComponent(work.id)}/exports`, null);
    note(`exports-${work.slug}`, { status: queue.status, running: Array.isArray(queue.value?.exports) ? queue.value.exports.length : null });
  }
} catch (failure) {
  problem(`probe threw: ${failure?.message ?? failure}`);
} finally {
  if (studio) await studio.close().catch(() => {});
  if (!keep) rmSync(temp, { recursive: true, force: true });
}

report.ok = report.problems.length === 0;
console.log(JSON.stringify({ ok: report.ok, problems: report.problems, steps: report.steps }, null, 1));
if (keep) console.log(`kept: ${temp}`);
process.exitCode = report.ok ? 0 : 1;
