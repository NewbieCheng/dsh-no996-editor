import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createNativeError, ERROR_CODES } from '../../contracts/errors.mjs';

function hashPayload(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

async function atomicWriteJson(filePath, data) {
  const dir = join(filePath, '..');
  await mkdir(dir, { recursive: true });
  const tmpPath = join(dir, `.tmp-${randomUUID()}.json`);
  await writeFile(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await rename(tmpPath, filePath);
}

async function readJsonOrDefault(filePath, fallback) {
  if (!existsSync(filePath)) return fallback;
  const text = await readFile(filePath, 'utf8');
  return JSON.parse(text);
}

export function createRevisionStore() {
  const queues = new Map();

  function enqueue(workDir, fn) {
    const prev = queues.get(workDir) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    queues.set(workDir, next.catch(() => {}));
    return next;
  }

  async function initBranch({ workDir, branchId = 'main', document, author = 'user', summary = 'Initial revision' }) {
    return enqueue(workDir, async () => {
      const branchesPath = join(workDir, 'branches.json');
      const branches = await readJsonOrDefault(branchesPath, {});
      if (branches[branchId]) {
        return { branchId, revision: branches[branchId].headRevision, document };
      }
      const revId = `rev-${randomUUID().slice(0, 12)}`;
      const record = {
        revision: revId,
        parentRevision: null,
        branchId,
        opId: `init-${branchId}`,
        payloadHash: hashPayload(document),
        author,
        summary,
        createdAt: new Date().toISOString(),
        document,
      };
      await atomicWriteJson(join(workDir, 'revisions', `${revId}.json`), record);
      branches[branchId] = {
        headRevision: revId,
        updatedAt: record.createdAt,
      };
      await atomicWriteJson(branchesPath, branches);
      return { branchId, revision: revId, document };
    });
  }

  async function getSnapshot({ workDir, branchId = 'main' }) {
    const branches = await readJsonOrDefault(join(workDir, 'branches.json'), {});
    const branch = branches[branchId];
    if (!branch) {
      throw createNativeError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Branch "${branchId}" not found`,
        stage: 'revision-store',
      });
    }
    const revPath = join(workDir, 'revisions', `${branch.headRevision}.json`);
    const record = await readJsonOrDefault(revPath, null);
    if (!record) {
      throw createNativeError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Head revision "${branch.headRevision}" missing`,
        stage: 'revision-store',
      });
    }
    return {
      branchId,
      revision: record.revision,
      parentRevision: record.parentRevision,
      createdAt: record.createdAt,
      summary: record.summary,
      document: record.document,
    };
  }

  async function getRevision({ workDir, revision }) {
    const revPath = join(workDir, 'revisions', `${revision}.json`);
    const record = await readJsonOrDefault(revPath, null);
    if (!record) {
      throw createNativeError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Revision "${revision}" not found`,
        stage: 'revision-store',
      });
    }
    return record;
  }

  async function listRevisions({ workDir, branchId }) {
    const revDir = join(workDir, 'revisions');
    if (!existsSync(revDir)) return [];
    const files = (await readdir(revDir)).filter(f => f.endsWith('.json'));
    const rows = [];
    for (const file of files) {
      const rec = await readJsonOrDefault(join(revDir, file), null);
      if (rec && (!branchId || rec.branchId === branchId)) {
        rows.push({
          revision: rec.revision,
          parentRevision: rec.parentRevision,
          branchId: rec.branchId,
          author: rec.author,
          summary: rec.summary,
          createdAt: rec.createdAt,
        });
      }
    }
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return rows;
  }

  async function commitRevision({ workDir, branchId = 'main', expectedRevision, opId, payload, document, author = 'user', summary = 'Edit' }) {
    return enqueue(workDir, async () => {
      const branchesPath = join(workDir, 'branches.json');
      const opIndexPath = join(workDir, 'op-index.json');
      const branches = await readJsonOrDefault(branchesPath, {});
      const opIndex = await readJsonOrDefault(opIndexPath, {});
      const branch = branches[branchId];
      if (!branch) {
        throw createNativeError({
          code: ERROR_CODES.NOT_FOUND,
          message: `Branch "${branchId}" not found`,
          stage: 'revision-store',
        });
      }

      const payloadHash = hashPayload(payload ?? document);
      const opKey = `${branchId}:${opId}`;
      if (opId && opIndex[opKey]) {
        const prev = opIndex[opKey];
        if (prev.payloadHash === payloadHash) {
          const existing = await getRevision({ workDir, revision: prev.revision });
          return {
            branchId,
            revision: existing.revision,
            document: existing.document,
            deduplicated: true,
          };
        }
        throw createNativeError({
          code: ERROR_CODES.CONFLICT,
          message: `Operation "${opId}" was already used with a different payload`,
          stage: 'revision-store',
          details: { opId, existingRevision: prev.revision },
        });
      }

      if (branch.headRevision !== expectedRevision) {
        throw createNativeError({
          code: ERROR_CODES.CONFLICT,
          message: `Revision conflict: expected ${expectedRevision}, actual ${branch.headRevision}`,
          retryable: false,
          stage: 'revision-store',
          details: { expectedRevision, actualRevision: branch.headRevision },
        });
      }

      const revId = `rev-${randomUUID().slice(0, 12)}`;
      const record = {
        revision: revId,
        parentRevision: branch.headRevision,
        branchId,
        opId: opId ?? revId,
        payloadHash,
        author,
        summary,
        createdAt: new Date().toISOString(),
        document,
      };
      await atomicWriteJson(join(workDir, 'revisions', `${revId}.json`), record);
      branches[branchId] = {
        headRevision: revId,
        updatedAt: record.createdAt,
      };
      await atomicWriteJson(branchesPath, branches);
      if (opId) {
        opIndex[opKey] = { revision: revId, payloadHash, createdAt: record.createdAt };
        await atomicWriteJson(opIndexPath, opIndex);
      }

      return {
        branchId,
        revision: revId,
        parentRevision: record.parentRevision,
        document,
        deduplicated: false,
      };
    });
  }

  async function proposeCandidate({ workDir, branchId = 'main', baseRevision, ops = [], document, summary = '', createdBy = 'agent', artifactIds = [] }) {
    return enqueue(workDir, async () => {
      const candidateId = `cand-${randomUUID().slice(0, 10)}`;
      const record = {
        id: candidateId,
        branchId,
        baseRevision,
        revision: `candrev-${randomUUID().slice(0, 10)}`,
        artifactIds: [...artifactIds],
        status: 'pending',
        summary,
        createdBy,
        createdAt: new Date().toISOString(),
        ops,
        document,
      };
      await atomicWriteJson(join(workDir, 'candidates', `${candidateId}.json`), record);
      return record;
    });
  }

  async function listCandidates({ workDir, branchId }) {
    const dir = join(workDir, 'candidates');
    if (!existsSync(dir)) return [];
    const files = (await readdir(dir)).filter(f => f.endsWith('.json'));
    const out = [];
    for (const file of files) {
      const rec = await readJsonOrDefault(join(dir, file), null);
      if (rec && (!branchId || rec.branchId === branchId)) out.push(rec);
    }
    out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return out;
  }

  async function getCandidate({ workDir, candidateId }) {
    const filePath = join(workDir, 'candidates', `${candidateId}.json`);
    const rec = await readJsonOrDefault(filePath, null);
    if (!rec) {
      throw createNativeError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Candidate "${candidateId}" not found`,
        stage: 'revision-store',
      });
    }
    return rec;
  }

  async function updateCandidateStatus({ workDir, candidateId, status, mergedRevision = null }) {
    return enqueue(workDir, async () => {
      const filePath = join(workDir, 'candidates', `${candidateId}.json`);
      const rec = await readJsonOrDefault(filePath, null);
      if (!rec) {
        throw createNativeError({
          code: ERROR_CODES.NOT_FOUND,
          message: `Candidate "${candidateId}" not found`,
          stage: 'revision-store',
        });
      }
      rec.status = status;
      rec.reviewedAt = new Date().toISOString();
      if (mergedRevision) rec.mergedRevision = mergedRevision;
      await atomicWriteJson(filePath, rec);
      return rec;
    });
  }

  async function createBranchFrom({ workDir, newBranchId, fromRevision }) {
    return enqueue(workDir, async () => {
      const branchesPath = join(workDir, 'branches.json');
      const branches = await readJsonOrDefault(branchesPath, {});
      if (branches[newBranchId]) {
        throw createNativeError({
          code: ERROR_CODES.CONFLICT,
          message: `Branch "${newBranchId}" already exists`,
          stage: 'revision-store',
        });
      }
      const source = await getRevision({ workDir, revision: fromRevision });
      const revId = `rev-${randomUUID().slice(0, 12)}`;
      const record = {
        revision: revId,
        parentRevision: fromRevision,
        branchId: newBranchId,
        opId: `branch-${newBranchId}-${revId}`,
        payloadHash: hashPayload(source.document),
        author: 'user',
        summary: `Branched from ${fromRevision}`,
        createdAt: new Date().toISOString(),
        document: source.document,
      };
      await atomicWriteJson(join(workDir, 'revisions', `${revId}.json`), record);
      branches[newBranchId] = { headRevision: revId, updatedAt: record.createdAt };
      await atomicWriteJson(branchesPath, branches);
      return { branchId: newBranchId, revision: revId, document: source.document };
    });
  }

  return {
    initBranch,
    getSnapshot,
    getRevision,
    listRevisions,
    commitRevision,
    proposeCandidate,
    listCandidates,
    getCandidate,
    updateCandidateStatus,
    createBranchFrom,
  };
}
