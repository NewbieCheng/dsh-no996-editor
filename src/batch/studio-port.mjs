/**
 * The Studio side of a batch, as the batch service needs it: read a project's
 * film, write one part film, open that part as its own project.
 *
 * These are OpenFilm's own routes, not a Host invention:
 *   GET  /api/projects/:id                          → { rev, value, doc, filmMissing, outer? }
 *   POST /api/plugins/film/projects/:id/films       { name, film } → { folder }
 *   POST /api/plugins/film/projects/:id/films/open  { folder }     → { project }
 * The part routes live under the film plugin prefix on 0.5.2 (the same split the
 * Studio client already makes for `edit` and `exports`), so they are asked there
 * directly instead of guessing through the older prefix.
 *
 * `verifyProject` must be the Host's own verification — a project id from a
 * browser is never trusted on its own.
 */

const fail = (code, message, cause) => Object.assign(new Error(message), { code, ...(cause ? { cause } : {}) });

const PROJECT_ID = /^[A-Za-z0-9_-]{6,40}$/;

/**
 * @param {{ http: object, verifyProject: (projectId: string) => Promise<{projectId: string, path: string}> }} options
 */
export function createStudioBatchPort({ http, verifyProject, onPart } = {}) {
  if (typeof http?.get !== 'function' || typeof http?.post !== 'function') throw fail('BATCH_STUDIO_PORT', 'a Studio HTTP client is required');
  if (typeof verifyProject !== 'function') throw fail('BATCH_STUDIO_PORT', 'the Host project verification is required');

  const checked = projectId => {
    if (!PROJECT_ID.test(projectId ?? '')) throw fail('BATCH_STUDIO_INPUT', 'a project id is required');
    return projectId;
  };

  return {
    async verifyProject(projectId) {
      const verified = await verifyProject(checked(projectId));
      if (!verified?.projectId) throw fail('STUDIO_PROJECT', 'Project unavailable');
      return verified;
    },

    /** The film the works start from: the project's own, as the editor reads it now. */
    async readFilm(projectId) {
      const id = checked(projectId);
      const film = await http.get(`/api/projects/${encodeURIComponent(id)}`);
      if (!film || typeof film !== 'object') throw fail('BATCH_STUDIO_FILM', 'Studio did not describe the project film');
      if (film.filmMissing === true || !film.value) throw fail('BATCH_NO_TEMPLATE', 'this project has no film to start the works from');
      return { rev: typeof film.rev === 'string' ? film.rev : undefined, value: film.value, doc: film.doc };
    },

    /** Write one part film; the plugin names its folder and returns it. */
    async createPart(projectId, { name, film }) {
      const id = checked(projectId);
      if (!film || !Array.isArray(film.tracks)) throw fail('BATCH_STUDIO_FILM', 'a film value is required');
      const reply = await http.post(`/api/plugins/film/projects/${encodeURIComponent(id)}/films`, {
        body: { name: String(name ?? 'work'), film },
      });
      const folder = typeof reply?.folder === 'string' ? reply.folder : '';
      if (!/^parts\/[^/]+$/.test(folder)) throw fail('BATCH_STUDIO_PART', 'the film plugin did not return a part folder');
      return { folder };
    },

    /** Open that part as the project its editor and exporter address. */
    async openPart(projectId, folder, expectedId) {
      const id = checked(projectId);
      if (typeof folder !== 'string' || !/^parts\/[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(folder)) throw fail('BATCH_STUDIO_INPUT', 'a part folder is required');
      const reply = await http.post(`/api/plugins/film/projects/${encodeURIComponent(id)}/films/open`, { body: { folder } });
      const project = reply?.project;
      if (!PROJECT_ID.test(project?.id ?? '') || (expectedId && project.id !== expectedId)) {
        throw fail('BATCH_PART_UNOPENED', 'the requested draft no longer matches its saved project');
      }
      const opened = { projectId: project.id, path: typeof project.path === 'string' ? project.path : undefined };
      // The Host records the part projects it opened itself: they exist, but they
      // are deliberately absent from the project library the editor lists.
      try { onPart?.(opened); } catch { /* recording never blocks the open */ }
      return opened;
    },
  };
}
