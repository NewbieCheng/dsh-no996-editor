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

import { resolve } from 'node:path';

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
      if (verified?.projectId !== projectId || !verified.path) throw fail('STUDIO_PROJECT', 'Project unavailable');
      return verified;
    },

    /** The film the works start from: the project's own, as the editor reads it now. */
    async readFilm(projectId) {
      const id = checked(projectId);
      const film = await http.get(`/api/projects/${encodeURIComponent(id)}`);
      if (!film || typeof film !== 'object') throw fail('BATCH_STUDIO_FILM', 'Studio did not describe the project film');
      if (film.filmMissing === true || !film.value) throw fail('BATCH_NO_TEMPLATE', 'this project has no film to start the works from');
      return {
        rev: typeof film.rev === 'string' ? film.rev : undefined,
        folder: typeof film.folder === 'string' && film.folder ? film.folder : undefined,
        value: film.value,
        doc: film.doc,
      };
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
      const outer = await verifyProject(id);
      if (outer?.projectId !== id || !outer.path) throw fail('STUDIO_PROJECT', 'Project unavailable');
      const reply = await http.post(`/api/plugins/film/projects/${encodeURIComponent(id)}/films/open`, { body: { folder } });
      const project = reply?.project;
      if (!PROJECT_ID.test(project?.id ?? '') || project.id === id || (expectedId && project.id !== expectedId)
        || !project.path || resolve(project.path) !== resolve(outer.path, folder)) {
        throw fail('BATCH_PART_UNOPENED', 'the requested draft no longer matches its saved project');
      }
      const opened = { projectId: project.id, path: typeof project.path === 'string' ? project.path : undefined };
      // The Host records the part projects it opened itself: they exist, but they
      // are deliberately absent from the project library the editor lists.
      try { onPart?.(opened); } catch { /* recording never blocks the open */ }
      return opened;
    },

    /** Strictly read-only: verify whether any recorded deliveryId corresponds to a completed video export matching targetRevision. */
    async resolveDeliverable(projectId, deliveryIds = [], opts = {}) {
      const id = checked(projectId);
      if (!Array.isArray(deliveryIds) || deliveryIds.length === 0) return null;
      const wanted = new Set(deliveryIds.filter(item => typeof item === 'string' && item));
      if (wanted.size === 0) return null;
      const targetRevision = typeof opts?.targetRevision === 'string' && opts.targetRevision ? opts.targetRevision : null;
      const allowUnversioned = opts?.allowUnversioned === true;
      const deliveryRevisions = opts?.deliveryRevisions && typeof opts.deliveryRevisions === 'object' ? opts.deliveryRevisions : {};
      const rawProjectPath = typeof opts?.projectPath === 'string' && opts.projectPath ? opts.projectPath.replace(/\\/g, '/').replace(/\/+$/, '') : '';
      let result;
      try {
        result = await http.get(`/api/projects/${encodeURIComponent(id)}/exports`);
      } catch {
        return null;
      }
      const jobs = Array.isArray(result?.exports) ? result.exports : [];
      let current = null;
      const historical = [];
      for (const job of jobs) {
        if (!job || !wanted.has(job.id)) continue;
        const status = String(job.status || '').toLowerCase();
        if (!['completed', 'done', 'succeeded'].includes(status)) continue;
        const outputs = Array.isArray(job.outputs) ? job.outputs : [];
        const videoOutput = outputs.find(item => typeof item === 'string' && /\.(mp4|webm|mov)$/i.test(item));
        if (!videoOutput) continue;

        let normalized = null;
        const fwd = videoOutput.replace(/\\/g, '/');
        if (!fwd.startsWith('/') && !fwd.includes(':') && !fwd.split('/').includes('..')) {
          normalized = fwd;
        } else if (rawProjectPath && fwd.toLowerCase().startsWith(`${rawProjectPath.toLowerCase()}/`)) {
          const rel = fwd.slice(rawProjectPath.length + 1);
          if (rel && !rel.split('/').includes('..')) normalized = rel;
        }
        // Absolute outputs outside the project root (e.g. ~/Desktop or OPENFILM_EXPORTS)
        // cannot be served over /api/projects/:id/files/*; skip so preview degrades to VersionPreview.
        if (!normalized) continue;

        const src = `/api/projects/${encodeURIComponent(id)}/files/${normalized.split('/').map(encodeURIComponent).join('/')}`;
        if (opts.requireFile && typeof http.head !== 'function') continue;
        if (typeof http.head === 'function') {
          try {
            const headRes = await http.head(src);
            if (headRes === false || headRes?.ok === false || (typeof headRes?.status === 'number' && headRes.status >= 400)) {
              continue;
            }
          } catch {
            continue;
          }
        }
        const rawJobRev = typeof job.rev === 'string' && job.rev ? job.rev : null;
        const mappedRev = typeof deliveryRevisions[job.id] === 'string' && deliveryRevisions[job.id] ? deliveryRevisions[job.id] : null;
        const jobRev = rawJobRev ?? mappedRev;
        const isCurrent = targetRevision
          ? jobRev === targetRevision
          : allowUnversioned;
        if (isCurrent && !current) {
          current = {
            deliveryId: job.id,
            src,
            output: normalized,
            ...(jobRev ? { revision: jobRev } : {}),
          };
        } else {
          historical.push({
            deliveryId: job.id,
            src,
            output: normalized,
            revision: jobRev,
            isHistorical: true,
            reason: jobRev ? 'older_revision' : 'unverified_revision',
          });
        }
      }
      if (!current && historical.length === 0) return null;
      return { current, historical };
    },
  };
}
