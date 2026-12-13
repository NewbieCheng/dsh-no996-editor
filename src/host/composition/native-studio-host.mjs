import { join } from 'node:path';
import { homedir } from 'node:os';
import { z } from 'zod';
import { createNativeError, ERROR_CODES } from '../../contracts/errors.mjs';
import { EditOpSchema, OpaqueIdSchema } from '../../contracts/schema.mjs';
import { createRevisionStore } from '../revisions/revision-store.mjs';
import { createProjectStore } from '../../domain/projects/project-store.mjs';
import { applyEditOps, diffDocuments, mergeCandidate } from '../../domain/edit/edit-engine.mjs';
import { assertActionAllowed, normalizeWorkMode } from '../../domain/policy/work-policy.mjs';
import { createLibraryAdapter } from '../../engine/library/library-adapter.mjs';
import { createMediaAdapter } from '../../engine/openfilm/media-adapter.mjs';
import { createAccessGuard } from '../access/access-guard.mjs';
import { createNativeSessionAdapter } from '../../adapters/dsh/session/native-session-adapter.mjs';
import { createTeamAdapter } from '../../adapters/dsh/team/team-adapter.mjs';
import { createRouter } from '../../studio/studio-controller/router.mjs';
import { readJsonBody } from '../../studio/studio-controller/http-body.mjs';
import { isFilmAgent } from '../../native/mode-policy.mjs';

function parseQuery(urlObj) {
  const out = {};
  for (const [k, v] of urlObj.searchParams.entries()) out[k] = v;
  return out;
}

export function createNativeStudioHost(ctx, options = {}) {
  const storageRoot = options.storageRoot
    ?? ctx?.storageDomain?.getPluginStoragePath?.('@newbiecheng/dsh-no996-editor')
    ?? join(homedir(), '.dsh', 'storage', 'no996-native-studio');
  const projectsBaseDir = options.projectsBaseDir ?? join(storageRoot, 'projects');

  const revisionStore = createRevisionStore();
  const projectStore = createProjectStore({ storageRoot, projectsBaseDir, revisionStore });
  const libraryAdapter = options.libraryAdapter ?? createLibraryAdapter();
  const mediaAdapter = options.mediaAdapter ?? createMediaAdapter();
  const accessGuard = createAccessGuard(ctx);
  const sessionAdapter = createNativeSessionAdapter({ ctx, projectStore });
  const teamAdapter = createTeamAdapter({ ctx });

  const workModes = new Map();
  const disposers = [];
  let disposed = false;

  function getWorkMode(key) {
    return workModes.get(key) ?? 'auto';
  }

  function setWorkMode(key, mode) {
    const normalized = normalizeWorkMode(mode);
    workModes.set(key, normalized);
    return normalized;
  }

  async function resolveWorkSnapshot(projectId, workId, branchId = 'main') {
    const project = await projectStore.open(projectId);
    const workDir = projectStore.workDirOf(project, workId);
    const snap = await revisionStore.getSnapshot({ workDir, branchId });
    return { project, workDir, snap };
  }

  async function handleRequest(req, res, peer) {
    try {
      if (disposed) {
        throw createNativeError({
          code: ERROR_CODES.HOST_INACTIVE,
          message: 'Native Studio host context is inactive',
          retryable: true,
          stage: 'native-host',
        });
      }

      const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
      const fullPath = urlObj.pathname;
      const subPath = fullPath.replace(/^\/api\/no996-native/, '') || '/';
      const method = String(req.method || 'GET').toUpperCase();
      const query = parseQuery(urlObj);

      accessGuard.requireBrowserAccess(req, peer);

      // 1. Bootstrap (independent degradation for projects / media / models)
      if (method === 'GET' && subPath === '/bootstrap') {
        const degraded = { projects: false, media: false, models: false };
        const [projects, mediaCaps, modelsRes] = await Promise.all([
          projectStore.list({ filter: query.filter || 'all', query: query.q || '' }).catch(() => {
            degraded.projects = true;
            return [];
          }),
          mediaAdapter.probe().catch(() => {
            degraded.media = true;
            return { ffmpegAvailable: false, ffprobeAvailable: false, encodersAvailable: false };
          }),
          sessionAdapter.models().catch(() => {
            degraded.models = true;
            return { available: false, models: [] };
          }),
        ]);
        accessGuard.sendJson(res, 200, {
          ok: true,
          nativeStudio: true,
          projects,
          media: mediaCaps,
          models: modelsRes.models,
          degraded,
        });
        return;
      }

      // 2. Projects CRUD
      if (method === 'GET' && subPath === '/projects') {
        const projects = await projectStore.list({ filter: query.filter || 'all', query: query.q || '' });
        accessGuard.sendJson(res, 200, { ok: true, projects });
        return;
      }

      if (method === 'POST' && subPath === '/projects') {
        const body = await readJsonBody(req, 64 * 1024);
        const project = await projectStore.createProject({ name: body?.name, rootDir: body?.rootDir });
        let work = null;
        if (body?.createDefaultWork !== false) {
          work = await projectStore.createWork({ projectId: project.projectId, title: body?.workTitle || '主作品' });
        }
        const updated = await projectStore.open(project.projectId);
        accessGuard.sendJson(res, 201, { ok: true, project: updated, defaultWork: work });
        return;
      }

      let m = subPath.match(/^\/projects\/([^/]+)\/works$/);
      if (method === 'POST' && m) {
        const body = await readJsonBody(req, 64 * 1024);
        const work = await projectStore.createWork({
          projectId: decodeURIComponent(m[1]),
          title: body?.title,
          kind: body?.kind || 'timeline',
          stage: body?.stage || {},
        });
        accessGuard.sendJson(res, 201, { ok: true, work });
        return;
      }

      m = subPath.match(/^\/projects\/([^/]+)\/works\/([^/]+)\/branches$/);
      if (method === 'POST' && m) {
        const body = await readJsonBody(req, 32 * 1024);
        const branch = await projectStore.createBranch({
          projectId: decodeURIComponent(m[1]),
          workId: decodeURIComponent(m[2]),
          name: body?.name,
          fromRevision: body?.fromRevision,
        });
        accessGuard.sendJson(res, 201, { ok: true, branch });
        return;
      }

      m = subPath.match(/^\/projects\/([^/]+)\/view$/);
      if (method === 'PATCH' && m) {
        const body = await readJsonBody(req, 16 * 1024);
        const updated = await projectStore.setViewFlags({
          projectId: decodeURIComponent(m[1]),
          favorite: body?.favorite,
          archived: body?.archived,
        });
        accessGuard.sendJson(res, 200, { ok: true, project: updated });
        return;
      }

      // 3. Work Snapshot, Edit, Revisions, Candidates
      m = subPath.match(/^\/works\/([^/]+)\/([^/]+)\/([^/]+)\/snapshot$/);
      if (method === 'GET' && m) {
        const projectId = decodeURIComponent(m[1]);
        const workId = decodeURIComponent(m[2]);
        const branchId = decodeURIComponent(m[3]);
        const { snap, workDir } = await resolveWorkSnapshot(projectId, workId, branchId);
        const [revisions, candidates] = await Promise.all([
          revisionStore.listRevisions({ workDir, branchId }),
          revisionStore.listCandidates({ workDir, branchId }),
        ]);
        const mode = getWorkMode(`${projectId}:${workId}:${branchId}`);
        accessGuard.sendJson(res, 200, { ok: true, snapshot: snap, revisions, candidates, workMode: mode });
        return;
      }

      m = subPath.match(/^\/works\/([^/]+)\/([^/]+)\/([^/]+)\/mode$/);
      if (method === 'POST' && m) {
        const body = await readJsonBody(req, 16 * 1024);
        const key = `${decodeURIComponent(m[1])}:${decodeURIComponent(m[2])}:${decodeURIComponent(m[3])}`;
        const mode = setWorkMode(key, body?.mode);
        accessGuard.sendJson(res, 200, { ok: true, workMode: mode });
        return;
      }

      m = subPath.match(/^\/works\/([^/]+)\/([^/]+)\/([^/]+)\/edit$/);
      if (method === 'POST' && m) {
        const projectId = decodeURIComponent(m[1]);
        const workId = decodeURIComponent(m[2]);
        const branchId = decodeURIComponent(m[3]);
        const body = await readJsonBody(req, 256 * 1024);
        const { workDir, snap } = await resolveWorkSnapshot(projectId, workId, branchId);
        const ops = z.array(EditOpSchema).min(1).max(200).parse(body?.ops);
        const expectedRevision = OpaqueIdSchema.parse(body?.baseRevision || snap.revision);
        const opId = OpaqueIdSchema.parse(body?.opId || `edit-${Date.now()}`);

        const applied = applyEditOps(snap.document, ops);
        const committed = await revisionStore.commitRevision({
          workDir,
          branchId,
          expectedRevision,
          opId,
          payload: ops,
          document: applied.document,
          author: 'user',
          summary: body?.summary || applied.summary,
        });
        accessGuard.sendJson(res, 200, { ok: true, ...committed, changedObjectIds: applied.changedObjectIds });
        return;
      }

      m = subPath.match(/^\/works\/([^/]+)\/([^/]+)\/([^/]+)\/candidates$/);
      if (method === 'GET' && m) {
        const project = await projectStore.open(decodeURIComponent(m[1]));
        const workDir = projectStore.workDirOf(project, decodeURIComponent(m[2]));
        const candidates = await revisionStore.listCandidates({ workDir, branchId: decodeURIComponent(m[3]) });
        accessGuard.sendJson(res, 200, { ok: true, candidates });
        return;
      }

      if (method === 'POST' && m) {
        const projectId = decodeURIComponent(m[1]);
        const workId = decodeURIComponent(m[2]);
        const branchId = decodeURIComponent(m[3]);
        const body = await readJsonBody(req, 256 * 1024);
        const mode = getWorkMode(`${projectId}:${workId}:${branchId}`);
        assertActionAllowed({ mode, action: 'proposeCandidate', actorRole: body?.createdBy || 'agent' });

        const { workDir, snap } = await resolveWorkSnapshot(projectId, workId, branchId);
        const ops = z.array(EditOpSchema).min(1).max(200).parse(body?.ops);
        const baseRev = body?.baseRevision || snap.revision;
        const baseDoc = baseRev === snap.revision
          ? snap.document
          : (await revisionStore.getRevision({ workDir, revision: baseRev })).document;

        const applied = applyEditOps(baseDoc, ops);
        const candidate = await revisionStore.proposeCandidate({
          workDir,
          branchId,
          baseRevision: baseRev,
          ops,
          document: applied.document,
          summary: body?.summary || applied.summary,
          createdBy: body?.createdBy || 'agent',
        });
        accessGuard.sendJson(res, 201, { ok: true, candidate });
        return;
      }

      m = subPath.match(/^\/works\/([^/]+)\/([^/]+)\/([^/]+)\/candidates\/([^/]+)\/diff$/);
      if (method === 'GET' && m) {
        const project = await projectStore.open(decodeURIComponent(m[1]));
        const workDir = projectStore.workDirOf(project, decodeURIComponent(m[2]));
        const branchId = decodeURIComponent(m[3]);
        const cand = await revisionStore.getCandidate({ workDir, candidateId: decodeURIComponent(m[4]) });
        const headSnap = await revisionStore.getSnapshot({ workDir, branchId });
        const diff = diffDocuments(headSnap.document, cand.document);
        accessGuard.sendJson(res, 200, { ok: true, candidate: cand, headRevision: headSnap.revision, diff });
        return;
      }

      m = subPath.match(/^\/works\/([^/]+)\/([^/]+)\/([^/]+)\/candidates\/([^/]+)\/accept$/);
      if (method === 'POST' && m) {
        const projectId = decodeURIComponent(m[1]);
        const workId = decodeURIComponent(m[2]);
        const branchId = decodeURIComponent(m[3]);
        const candidateId = decodeURIComponent(m[4]);
        const { workDir, snap } = await resolveWorkSnapshot(projectId, workId, branchId);
        const cand = await revisionStore.getCandidate({ workDir, candidateId });
        if (cand.status !== 'pending') {
          throw createNativeError({ code: ERROR_CODES.CONFLICT, message: `Candidate already ${cand.status}`, stage: 'candidate-accept' });
        }
        const baseRec = await revisionStore.getRevision({ workDir, revision: cand.baseRevision });
        const merged = mergeCandidate({
          baseDoc: baseRec.document,
          headDoc: snap.document,
          candidateDoc: cand.document,
          candidateOps: cand.ops,
        });
        if (!merged.ok) {
          throw createNativeError({
            code: ERROR_CODES.CONFLICT,
            message: 'Candidate conflicts with current branch head',
            stage: 'candidate-accept',
            details: { conflicts: merged.conflicts },
          });
        }
        const committed = await revisionStore.commitRevision({
          workDir,
          branchId,
          expectedRevision: snap.revision,
          opId: `accept-${candidateId}`,
          payload: cand.ops,
          document: merged.mergedDocument,
          author: 'user',
          summary: `采纳候选: ${cand.summary || candidateId}`,
        });
        const updatedCand = await revisionStore.updateCandidateStatus({
          workDir,
          candidateId,
          status: 'accepted',
          mergedRevision: committed.revision,
        });
        accessGuard.sendJson(res, 200, { ok: true, ...committed, candidate: updatedCand });
        return;
      }

      m = subPath.match(/^\/works\/([^/]+)\/([^/]+)\/([^/]+)\/candidates\/([^/]+)\/reject$/);
      if (method === 'POST' && m) {
        const project = await projectStore.open(decodeURIComponent(m[1]));
        const workDir = projectStore.workDirOf(project, decodeURIComponent(m[2]));
        const updated = await revisionStore.updateCandidateStatus({
          workDir,
          candidateId: decodeURIComponent(m[4]),
          status: 'rejected',
        });
        accessGuard.sendJson(res, 200, { ok: true, candidate: updated });
        return;
      }

      m = subPath.match(/^\/works\/([^/]+)\/([^/]+)\/([^/]+)\/restore$/);
      if (method === 'POST' && m) {
        const body = await readJsonBody(req, 32 * 1024);
        const { workDir, snap } = await resolveWorkSnapshot(decodeURIComponent(m[1]), decodeURIComponent(m[2]), decodeURIComponent(m[3]));
        const target = await revisionStore.getRevision({ workDir, revision: OpaqueIdSchema.parse(body?.revision) });
        const committed = await revisionStore.commitRevision({
          workDir,
          branchId: decodeURIComponent(m[3]),
          expectedRevision: snap.revision,
          opId: body?.opId || `restore-${target.revision}-${Date.now()}`,
          payload: { restoreFrom: target.revision },
          document: target.document,
          author: 'user',
          summary: `恢复到版本 ${target.revision}`,
        });
        accessGuard.sendJson(res, 200, { ok: true, ...committed });
        return;
      }

      m = subPath.match(/^\/projects\/([^/]+)\/assets$/);
      if (method === 'POST' && m) {
        const body = await readJsonBody(req, 32 * 1024);
        const asset = await projectStore.registerAsset({
          projectId: decodeURIComponent(m[1]),
          filePath: String(body?.filePath || ''),
          label: body?.label ? String(body.label) : undefined,
        });
        accessGuard.sendJson(res, 201, { ok: true, asset });
        return;
      }

      // 4. Library & Media
      if (method === 'GET' && subPath === '/library') {
        const data = await libraryAdapter.search({ query: query.q || '', category: query.category || '', limit: query.limit || 40 });
        accessGuard.sendJson(res, 200, { ok: true, ...data });
        return;
      }

      if (method === 'POST' && subPath === '/media/preview') {
        const body = await readJsonBody(req, 32 * 1024);
        const { project, snap } = await resolveWorkSnapshot(body?.projectId, body?.workId, body?.branchId || 'main');
        const frame = await mediaAdapter.seek({
          project,
          workDoc: snap.document,
          ticks: body?.ticks ?? 0,
          resolveAssetPath: (assetId) => projectStore.resolveAssetPath(project, assetId),
        });
        accessGuard.sendJson(res, 200, { ok: true, revision: snap.revision, frame });
        return;
      }

      if (method === 'POST' && subPath === '/media/export') {
        const body = await readJsonBody(req, 32 * 1024);
        const projectId = OpaqueIdSchema.parse(body?.projectId);
        const workId = OpaqueIdSchema.parse(body?.workId);
        const branchId = OpaqueIdSchema.parse(body?.branchId || 'main');
        const mode = getWorkMode(`${projectId}:${workId}:${branchId}`);
        assertActionAllowed({ mode, action: 'export', actorRole: 'user' });
        const { project, snap } = await resolveWorkSnapshot(projectId, workId, branchId);
        const job = await mediaAdapter.queueExport({
          project,
          workDoc: snap.document,
          revision: snap.revision,
          outputName: body?.outputName,
          resolveAssetPath: (assetId) => projectStore.resolveAssetPath(project, assetId),
        });
        accessGuard.sendJson(res, 202, { ok: true, job });
        return;
      }

      m = subPath.match(/^\/media\/jobs\/([^/]+)$/);
      if (method === 'GET' && m) {
        const job = await mediaAdapter.status(decodeURIComponent(m[1]));
        accessGuard.sendJson(res, 200, { ok: true, job });
        return;
      }

      m = subPath.match(/^\/media\/jobs\/([^/]+)\/cancel$/);
      if (method === 'POST' && m) {
        const job = await mediaAdapter.cancel(decodeURIComponent(m[1]));
        accessGuard.sendJson(res, 200, { ok: true, job });
        return;
      }

      // 5. Sessions (Route B) & Team
      m = subPath.match(/^\/sessions\/([^/]+)$/);
      if (method === 'GET' && m) {
        const data = await sessionAdapter.listForWork(decodeURIComponent(m[1]), query.workId || null);
        accessGuard.sendJson(res, 200, { ok: true, ...data });
        return;
      }

      m = subPath.match(/^\/sessions\/([^/]+)\/bind$/);
      if (method === 'POST' && m) {
        const body = await readJsonBody(req, 32 * 1024);
        const created = await sessionAdapter.createOnFirstSend({
          projectId: decodeURIComponent(m[1]),
          workId: OpaqueIdSchema.parse(body?.workId),
          branchId: OpaqueIdSchema.parse(body?.branchId || 'main'),
          draftToken: String(body?.draftToken || `draft-${Date.now()}`),
          title: body?.title || '总导演对话',
        });
        accessGuard.sendJson(res, 201, { ok: true, ...created });
        return;
      }

      m = subPath.match(/^\/team\/([^/]+)\/board$/);
      if (method === 'GET' && m) {
        const data = await teamAdapter.board(decodeURIComponent(m[1]));
        accessGuard.sendJson(res, 200, { ok: true, ...data });
        return;
      }

      m = subPath.match(/^\/team\/([^/]+)\/configure$/);
      if (method === 'POST' && m) {
        const body = await readJsonBody(req, 16 * 1024);
        const data = await teamAdapter.configure({
          leadSessionId: decodeURIComponent(m[1]),
          enabled: Boolean(body?.enabled),
        });
        accessGuard.sendJson(res, 200, { ok: true, ...data });
        return;
      }

      m = subPath.match(/^\/team\/([^/]+)\/tasks$/);
      if (method === 'POST' && m) {
        const body = await readJsonBody(req, 32 * 1024);
        const task = await teamAdapter.createTask({
          leadSessionId: decodeURIComponent(m[1]),
          title: String(body?.title || '创作子任务'),
          description: body?.description || '',
          writeScopes: Array.isArray(body?.writeScopes) ? body.writeScopes : [],
        });
        accessGuard.sendJson(res, 201, { ok: true, task });
        return;
      }

      m = subPath.match(/^\/team\/([^/]+)\/reconcile$/);
      if (method === 'POST' && m) {
        const data = await teamAdapter.reconcile(decodeURIComponent(m[1]));
        accessGuard.sendJson(res, 200, { ok: true, ...data });
        return;
      }

      throw createNativeError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Unknown route: ${method} ${subPath}`,
        stage: 'native-router',
      });
    } catch (err) {
      if (err?.name === 'ZodError') {
        accessGuard.sendError(res, createNativeError({
          code: ERROR_CODES.INVALID_INPUT,
          message: err.issues?.[0]?.message || 'Validation failed',
          stage: 'validation',
        }), 'validation');
        return;
      }
      accessGuard.sendError(res, err, 'native-host');
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    void mediaAdapter.dispose().catch(() => {});
    while (disposers.length) {
      try { disposers.pop()(); } catch { /* ignore */ }
    }
  }

  const ProposeArgsSchema = z.object({
    projectId: OpaqueIdSchema,
    workId: OpaqueIdSchema,
    branchId: OpaqueIdSchema.default('main'),
    summary: z.string().min(1).max(300),
    ops: z.array(EditOpSchema).min(1).max(50),
  });

  try {
    if (ctx?.webServer) {
      const router = createRouter({ webServer: ctx.webServer, log: ctx?.logger });
      router.mount({ path: '/api/no996-native', handler: handleRequest });
      disposers.push(() => router.rollback());
    }

    if (ctx?.tools && typeof ctx.tools.register === 'function') {
      const proposeTool = {
        name: 'native_studio_propose_edit',
        description: 'Submit a structured timeline candidate revision to No996 Native Studio without mutating the main branch.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['projectId', 'workId', 'summary', 'ops'],
          properties: {
            projectId: { type: 'string', description: 'Target project opaque ID.' },
            workId: { type: 'string', description: 'Target work opaque ID.' },
            branchId: { type: 'string', description: 'Target branch ID (defaults to main).' },
            summary: { type: 'string', description: 'Short summary of the proposed candidate edits.' },
            ops: {
              type: 'array',
              minItems: 1,
              maxItems: 50,
              items: { type: 'object' },
              description: 'Structured EditOp objects.',
            },
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: false,
            required: ['text', 'candidateId', 'baseRevision', 'status'],
            properties: {
              text: { type: 'string' },
              candidateId: { type: 'string' },
              baseRevision: { type: 'string' },
              status: { type: 'string' },
            },
          },
          render: (_args, value) => [{ type: 'text', text: value?.text ?? '' }],
        },
        isConcurrencySafe: () => false,
        async execute(rawArgs, execCtx = {}) {
          const args = ProposeArgsSchema.parse(rawArgs);
          const callerSessionId = execCtx?.sessionId ?? execCtx?.agent?.sessionId ?? execCtx?.parentSessionId;
          if (callerSessionId) {
            const binding = await projectStore.findBindingBySession(callerSessionId);
            if (!binding || binding.projectId !== args.projectId || (binding.workId && binding.workId !== args.workId)) {
              throw createNativeError({
                code: ERROR_CODES.ACCESS_DENIED,
                message: 'Session is not authorized to propose edits for this project/work',
                stage: 'tool-auth',
              });
            }
          }
          const mode = getWorkMode(`${args.projectId}:${args.workId}:${args.branchId}`);
          assertActionAllowed({ mode, action: 'proposeCandidate', actorRole: execCtx?.parentSessionId ? 'subagent' : 'agent' });
          const { workDir, snap } = await resolveWorkSnapshot(args.projectId, args.workId, args.branchId);
          const applied = applyEditOps(snap.document, args.ops);
          const candidate = await revisionStore.proposeCandidate({
            workDir,
            branchId: args.branchId,
            baseRevision: snap.revision,
            ops: args.ops,
            document: applied.document,
            summary: args.summary,
            createdBy: execCtx?.parentSessionId ? 'subagent' : 'agent',
          });
          return {
            text: `已提交候选修改（${candidate.id}，基线 ${candidate.baseRevision}）：${candidate.summary}`,
            candidateId: candidate.id,
            baseRevision: candidate.baseRevision,
            status: candidate.status,
          };
        },
      };
      const disposeTool = ctx.tools.register(proposeTool, {
        when: ({ agent }) => isFilmAgent(agent, ctx.get?.('agentPresets')),
      });
      if (typeof disposeTool === 'function') disposers.push(disposeTool);
    }
  } catch (err) {
    dispose();
    throw err;
  }

  return {
    projectStore,
    revisionStore,
    mediaAdapter,
    libraryAdapter,
    sessionAdapter,
    teamAdapter,
    handleRequest,
    dispose,
  };
}
