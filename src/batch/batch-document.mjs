/**
 * The batch document: pure validation, normalization and transitions for one
 * batch (one user request that became several films).
 *
 * Nothing here touches the filesystem, a session or the Studio. It is the shape
 * the Host persists, the shape the panel renders, and the only place a work's
 * state may change — so a stored batch can never hold a status this module did
 * not allow, and a stale write is rejected instead of overwriting newer state.
 *
 * A work is NOT a project id. `workId` is the batch's own opaque handle;
 * `workProjectId` is what OpenFilm's `films/open` returned for the work's part
 * film, and `childId` is the DSH child session that edits it. All three are
 * kept apart on purpose.
 */

export const BATCH_SCHEMA_VERSION = 1;

/** A work's life, in the one order the Host allows. */
export const WORK_STATES = Object.freeze([
  'queued',        // planned, nothing created yet
  'making',        // part film created, child working
  'checking',      // child stopped; the Host is verifying the draft
  'reviewable',    // draft good, waiting for the person (only when asked to preview)
  'renderQueued',  // approved, handed to the encoder
  'rendering',     // encoder running
  'delivered',     // file committed locally, verified
  'needsAttention' // stopped for the person: a decision or a fix is needed
]);

const NEXT_STATES = Object.freeze({
  queued: ['making', 'needsAttention'],
  making: ['checking', 'needsAttention'],
  checking: ['reviewable', 'renderQueued', 'needsAttention'],
  reviewable: ['renderQueued', 'making', 'needsAttention'],
  renderQueued: ['rendering', 'needsAttention'],
  rendering: ['delivered', 'needsAttention'],
  delivered: ['making'], // a new revision of the same work
  needsAttention: ['making', 'renderQueued'],
});

export const DELIVERY_POLICIES = Object.freeze(['autoDeliver', 'reviewFirst']);

const BATCH_ID = /^[A-Za-z0-9_-]{6,64}$/;
const WORK_ID = /^[A-Za-z0-9_-]{4,64}$/;
const PROJECT_ID = /^[A-Za-z0-9_-]{6,40}$/;
const SESSION_ID = /^[A-Za-z0-9_-]{1,128}$/;
// The page's own conversation id for a work chat (`work-<workId>`), never a session id.
const CONVERSATION_ID = /^[A-Za-z0-9_-]{1,64}$/;
const ERROR_CODE = /^[A-Z0-9_]{3,64}$/;

const invalid = (message, cause) => Object.assign(new Error(message), { code: 'BATCH_INVALID', cause });
const conflict = message => Object.assign(new Error(message), { code: 'BATCH_REVISION_CONFLICT' });

const isText = (value, max = 200) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const optionalText = (value, pattern) => value === undefined || value === null || (typeof value === 'string' && pattern.test(value));

function normalizeError(raw) {
  if (raw === undefined || raw === null) return null;
  if (!raw || typeof raw !== 'object' || !ERROR_CODE.test(raw.code ?? '')) throw invalid('a work error needs an uppercase code');
  const message = typeof raw.message === 'string' ? raw.message.trim().slice(0, 300) : '';
  return { code: raw.code, ...(message ? { message } : {}) };
}

/** One work, as stored. Unknown fields are refused so a wrong producer is loud. */
function normalizeWork(raw, { now }) {
  if (!raw || typeof raw !== 'object') throw invalid('a work must be an object');
  const allowed = new Set(['workId', 'title', 'styleRef', 'prompt', 'state', 'workProjectId', 'partFolder', 'childId', 'conversation', 'chatUnbound', 'draftRev', 'deliveryIds', 'deliveryRevisions', 'lastError', 'taskId', 'taskRevision', 'attemptId', 'attemptCount', 'queueReason', 'stopState', 'checkpoint', 'blockedBy', 'createdAt', 'updatedAt']);
  allowed.add('renderJobId');
  if (raw.renderJobId !== undefined && !isText(raw.renderJobId, 80)) throw invalid('invalid render job id');
  for (const key of Object.keys(raw)) if (!allowed.has(key)) throw invalid(`unknown work field: ${key}`);
  if (!WORK_ID.test(raw.workId ?? '')) throw invalid('a work needs an id');
  if (!WORK_STATES.includes(raw.state)) throw invalid(`unknown work state: ${raw.state}`);
  if (!isText(raw.title, 120)) throw invalid('a work needs a title');
  if (!optionalText(raw.styleRef, /^[A-Za-z0-9_./-]{1,120}$/)) throw invalid('styleRef must be a short token');
  if (!optionalText(raw.workProjectId, PROJECT_ID)) throw invalid('workProjectId must be an OpenFilm project id');
  if (!optionalText(raw.partFolder, /^parts\/[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/)) throw invalid('partFolder must name one part');
  if (!optionalText(raw.childId, SESSION_ID)) throw invalid('childId must be a session id');
  if (!optionalText(raw.conversation, CONVERSATION_ID)) throw invalid('conversation must be a conversation id');
  if (raw.draftRev !== undefined && raw.draftRev !== null && (typeof raw.draftRev !== 'string' || !/^[a-f0-9]{8,64}$/.test(raw.draftRev))) {
    throw invalid('draftRev must be a film revision');
  }
  const deliveryIds = raw.deliveryIds === undefined ? [] : raw.deliveryIds;
  if (!Array.isArray(deliveryIds) || deliveryIds.length > 50 || !deliveryIds.every(id => isText(id, 80))) {
    throw invalid('deliveryIds must be a short list of ids');
  }
  let deliveryRevisions;
  if (raw.deliveryRevisions !== undefined) {
    if (!raw.deliveryRevisions || typeof raw.deliveryRevisions !== 'object' || Array.isArray(raw.deliveryRevisions)) {
      throw invalid('deliveryRevisions must be a map');
    }
    const entries = Object.entries(raw.deliveryRevisions);
    if (entries.length > 50) throw invalid('deliveryRevisions is too large');
    deliveryRevisions = {};
    for (const [k, v] of entries) {
      if (!isText(k, 80) || typeof v !== 'string' || !/^[a-f0-9]{8,64}$/.test(v)) {
        throw invalid('deliveryRevisions entry is invalid');
      }
      deliveryRevisions[k] = v;
    }
  }
  return {
    workId: raw.workId,
    title: raw.title.trim(),
    state: raw.state,
    ...(raw.styleRef ? { styleRef: raw.styleRef } : {}),
    ...(typeof raw.prompt === 'string' && raw.prompt.trim() ? { prompt: raw.prompt.trim().slice(0, 2000) } : {}),
    ...(raw.workProjectId ? { workProjectId: raw.workProjectId } : {}),
    ...(raw.partFolder ? { partFolder: raw.partFolder } : {}),
    ...(raw.childId ? { childId: raw.childId } : {}),
    ...(raw.conversation ? { conversation: raw.conversation } : {}),
    ...(raw.chatUnbound === true ? { chatUnbound: true } : {}),
    ...(raw.draftRev ? { draftRev: raw.draftRev } : {}),
    ...(raw.renderJobId ? { renderJobId: raw.renderJobId } : {}),
    ...(typeof raw.taskId === 'string' && raw.taskId ? { taskId: raw.taskId.slice(0, 80) } : {}),
    ...(Number.isInteger(raw.taskRevision) && raw.taskRevision >= 0 ? { taskRevision: raw.taskRevision } : {}),
    ...(typeof raw.attemptId === 'string' && raw.attemptId ? { attemptId: raw.attemptId.slice(0, 80) } : {}),
    ...(Number.isInteger(raw.attemptCount) && raw.attemptCount >= 0 ? { attemptCount: raw.attemptCount } : {}),
    ...(raw.queueReason === 'capacity' || raw.queueReason === 'dependency' ? { queueReason: raw.queueReason } : {}),
    ...(raw.stopState === 'requested' || raw.stopState === 'stopped' ? { stopState: raw.stopState } : {}),
    ...(typeof raw.checkpoint === 'string' && raw.checkpoint ? { checkpoint: raw.checkpoint.slice(0, 64) } : {}),
    ...(Array.isArray(raw.blockedBy) && raw.blockedBy.length > 0 ? { blockedBy: raw.blockedBy.filter(x => typeof x === 'string' && x).slice(0, 20) } : {}),
    deliveryIds: [...new Set(deliveryIds)],
    ...(deliveryRevisions ? { deliveryRevisions } : {}),
    ...(normalizeError(raw.lastError) ? { lastError: normalizeError(raw.lastError) } : {}),
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : now,
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : now,
  };
}

/**
 * A new batch document. The Host calls this once per accepted request, before
 * any project, part film or child session exists.
 *
 * @param {{ batchId: string, projectId: string, sourceSessionId?: string, deliveryPolicy?: string,
 *           templateRef?: string, outputRoot?: string, works: object[], now?: number }} input
 */
export function createBatchDocument(input = {}) {
  const now = Number.isFinite(input.now) ? input.now : Date.now();
  if (!BATCH_ID.test(input.batchId ?? '')) throw invalid('a batch needs an id');
  if (!PROJECT_ID.test(input.projectId ?? '')) throw invalid('a batch needs the project it belongs to');
  if (input.sourceSessionId !== undefined && !SESSION_ID.test(input.sourceSessionId)) throw invalid('sourceSessionId must be a session id');
  if (!optionalText(input.sourceConversation, CONVERSATION_ID)) throw invalid('sourceConversation must be a conversation id');
  const deliveryPolicy = input.deliveryPolicy ?? 'autoDeliver';
  if (!DELIVERY_POLICIES.includes(deliveryPolicy)) throw invalid('deliveryPolicy must be autoDeliver or reviewFirst');
  if (!Array.isArray(input.works) || input.works.length === 0) throw invalid('a batch needs at least one work');
  if (input.works.length > 20) throw invalid('a batch is at most 20 works');
  const works = input.works.map((work, index) => normalizeWork({ title: `影片 ${index + 1}`, state: 'queued', createdAt: now, updatedAt: now, ...work }, { now }));
  if (new Set(works.map(work => work.workId)).size !== works.length) throw invalid('work ids must be unique');
  if (works.some(work => work.state !== 'queued')) throw invalid('a new batch starts with every work queued');
  return {
    schemaVersion: BATCH_SCHEMA_VERSION,
    batchId: input.batchId,
    projectId: input.projectId,
    ...(input.sourceSessionId ? { sourceSessionId: input.sourceSessionId } : {}),
    ...(input.sourceConversation ? { sourceConversation: input.sourceConversation } : {}),
    ...(typeof input.operationId === 'string' && input.operationId ? { operationId: input.operationId.slice(0, 120) } : {}),
    ...(typeof input.planDigest === 'string' && input.planDigest ? { planDigest: input.planDigest.slice(0, 120) } : {}),
    ...(input.executionMode === 'team' || input.executionMode === 'independent' ? { executionMode: input.executionMode } : {}),
    ...(typeof input.rootSessionId === 'string' && SESSION_ID.test(input.rootSessionId) ? { rootSessionId: input.rootSessionId } : {}),
    ...(input.batchStopped === true ? { batchStopped: true } : {}),
    ...(Number.isFinite(input.batchStoppedAt) ? { batchStoppedAt: input.batchStoppedAt } : {}),
    deliveryPolicy,
    ...(input.templateRef ? { templateRef: input.templateRef } : {}),
    ...(input.outputRoot ? { outputRoot: input.outputRoot } : {}),
    revision: 0,
    createdAt: now,
    updatedAt: now,
    works,
  };
}

/** Read a stored batch back, refusing anything a newer/older producer would not write. */
export function parseBatchDocument(raw) {
  if (!raw || typeof raw !== 'object') throw invalid('a stored batch must be an object');
  if (raw.schemaVersion !== BATCH_SCHEMA_VERSION) throw invalid('unknown batch schema version');
  if (!BATCH_ID.test(raw.batchId ?? '')) throw invalid('a batch needs an id');
  if (!PROJECT_ID.test(raw.projectId ?? '')) throw invalid('a batch needs the project it belongs to');
  if (raw.sourceSessionId !== undefined && !SESSION_ID.test(raw.sourceSessionId)) throw invalid('sourceSessionId must be a session id');
  if (!optionalText(raw.sourceConversation, CONVERSATION_ID)) throw invalid('sourceConversation must be a conversation id');
  const deliveryPolicy = raw.deliveryPolicy ?? 'autoDeliver';
  if (!DELIVERY_POLICIES.includes(deliveryPolicy)) throw invalid('deliveryPolicy must be autoDeliver or reviewFirst');
  if (!Array.isArray(raw.works) || raw.works.length === 0) throw invalid('a batch needs at least one work');
  if (raw.works.length > 20) throw invalid('a batch is at most 20 works');
  if (!Number.isSafeInteger(raw.revision) || raw.revision < 0) throw invalid('a stored batch needs a revision');
  const now = Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now();
  const works = raw.works.map(work => normalizeWork(work, { now }));
  if (new Set(works.map(work => work.workId)).size !== works.length) throw invalid('work ids must be unique');
  return {
    schemaVersion: BATCH_SCHEMA_VERSION,
    batchId: raw.batchId,
    projectId: raw.projectId,
    ...(raw.sourceSessionId ? { sourceSessionId: raw.sourceSessionId } : {}),
    ...(raw.sourceConversation ? { sourceConversation: raw.sourceConversation } : {}),
    ...(typeof raw.operationId === 'string' && raw.operationId ? { operationId: raw.operationId.slice(0, 120) } : {}),
    ...(typeof raw.planDigest === 'string' && raw.planDigest ? { planDigest: raw.planDigest.slice(0, 120) } : {}),
    ...(raw.executionMode === 'team' || raw.executionMode === 'independent' ? { executionMode: raw.executionMode } : {}),
    ...(typeof raw.rootSessionId === 'string' && SESSION_ID.test(raw.rootSessionId) ? { rootSessionId: raw.rootSessionId } : {}),
    ...(raw.batchStopped === true ? { batchStopped: true } : {}),
    ...(Number.isFinite(raw.batchStoppedAt) ? { batchStoppedAt: raw.batchStoppedAt } : {}),
    deliveryPolicy,
    ...(raw.templateRef ? { templateRef: String(raw.templateRef).slice(0, 200) } : {}),
    ...(raw.outputRoot ? { outputRoot: String(raw.outputRoot).slice(0, 500) } : {}),
    revision: raw.revision,
    createdAt: now,
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : now,
    works,
  };
}

export function findWork(doc, workId) {
  const work = doc.works.find(entry => entry.workId === workId);
  if (!work) throw Object.assign(invalid(`no such work: ${workId}`), { code: 'BATCH_WORK_NOT_FOUND' });
  return work;
}

/**
 * One work's next state, checked against the only allowed order. A write that
 * names an older revision is refused — the person's manual edit and the model's
 * instruction both come through here, so a stale one must not win.
 *
 * @param {object} doc
 * @param {{ workId: string, expectedRevision: number, state?: string, patch?: object, now?: number }} change
 */
export function applyWorkChange(doc, change = {}) {
  if (change.expectedRevision !== doc.revision) throw conflict('the batch changed since this edit was read');
  const work = findWork(doc, change.workId);
  const now = Number.isFinite(change.now) ? change.now : Date.now();
  const next = { ...work };
  const patch = change.patch ?? {};
  const allowedPatch = new Set(['workProjectId', 'partFolder', 'childId', 'conversation', 'chatUnbound', 'draftRev', 'lastError', 'taskId', 'taskRevision', 'attemptId', 'attemptCount', 'queueReason', 'stopState', 'checkpoint']);
  allowedPatch.add('renderJobId');
  if (patch.renderJobId !== undefined) {
    if (!isText(patch.renderJobId, 80)) throw invalid('invalid render job id');
    next.renderJobId = patch.renderJobId;
  }
  if (patch.taskId !== undefined) {
    if (patch.taskId === null) delete next.taskId;
    else if (typeof patch.taskId === 'string' && patch.taskId) next.taskId = patch.taskId.slice(0, 80);
  }
  if (patch.taskRevision !== undefined) {
    if (patch.taskRevision === null) delete next.taskRevision;
    else if (Number.isInteger(patch.taskRevision) && patch.taskRevision >= 0) next.taskRevision = patch.taskRevision;
  }
  if (patch.attemptId !== undefined) {
    if (patch.attemptId === null) delete next.attemptId;
    else if (typeof patch.attemptId === 'string' && patch.attemptId) next.attemptId = patch.attemptId.slice(0, 80);
  }
  if (patch.attemptCount !== undefined) {
    if (patch.attemptCount === null) delete next.attemptCount;
    else if (Number.isInteger(patch.attemptCount) && patch.attemptCount >= 0) next.attemptCount = patch.attemptCount;
  }
  if (patch.queueReason !== undefined) {
    if (patch.queueReason === null) delete next.queueReason;
    else if (patch.queueReason === 'capacity' || patch.queueReason === 'dependency') next.queueReason = patch.queueReason;
  }
  if (patch.stopState !== undefined) {
    if (patch.stopState === null) delete next.stopState;
    else if (patch.stopState === 'requested' || patch.stopState === 'stopped') next.stopState = patch.stopState;
  }
  if (patch.checkpoint !== undefined) {
    if (patch.checkpoint === null) delete next.checkpoint;
    else if (typeof patch.checkpoint === 'string' && patch.checkpoint) next.checkpoint = patch.checkpoint.slice(0, 64);
  }
  if (patch.partFolder !== undefined) {
    if (!/^parts\/[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(patch.partFolder)) throw invalid('invalid partFolder');
    next.partFolder = patch.partFolder;
  }
  for (const key of Object.keys(patch)) if (!allowedPatch.has(key)) throw invalid(`a work change may not set ${key}`);
  if (patch.workProjectId !== undefined) {
    if (!PROJECT_ID.test(patch.workProjectId)) throw invalid('workProjectId must be an OpenFilm project id');
    next.workProjectId = patch.workProjectId;
  }
  if (patch.childId !== undefined) {
    if (!SESSION_ID.test(patch.childId)) throw invalid('childId must be a session id');
    next.childId = patch.childId;
  }
  if (patch.conversation !== undefined) {
    if (!CONVERSATION_ID.test(patch.conversation)) throw invalid('conversation must be a conversation id');
    next.conversation = patch.conversation;
  }
  if (patch.chatUnbound !== undefined) {
    if (patch.chatUnbound === true) next.chatUnbound = true; else delete next.chatUnbound;
  }
  if (patch.draftRev !== undefined) {
    if (patch.draftRev !== null && (typeof patch.draftRev !== 'string' || !/^[a-f0-9]{8,64}$/.test(patch.draftRev))) throw invalid('draftRev must be a film revision');
    if (patch.draftRev === null) delete next.draftRev; else next.draftRev = patch.draftRev;
  }
  if (patch.lastError !== undefined) {
    const error = normalizeError(patch.lastError);
    if (error) next.lastError = error; else delete next.lastError;
  }
  if (change.state !== undefined) {
    if (!WORK_STATES.includes(change.state)) throw invalid(`unknown work state: ${change.state}`);
    if (change.state !== work.state && !NEXT_STATES[work.state].includes(change.state)) {
      throw Object.assign(invalid(`${work.state} cannot become ${change.state}`), { code: 'BATCH_TRANSITION' });
    }
    next.state = change.state;
    if (change.state === 'needsAttention') {
      if (!next.lastError) throw invalid('needsAttention needs a reason');
    } else if (change.state !== 'delivered') {
      // A reason belongs to the stoppage it explains, not to the recovery.
      delete next.lastError;
    }
  }
  next.updatedAt = now;
  return {
    ...doc,
    revision: doc.revision + 1,
    updatedAt: now,
    works: doc.works.map(entry => (entry.workId === work.workId ? next : entry)),
  };
}

/**
 * A finished film, once its file is committed: the delivery id is what the
 * person opens, and the work keeps every earlier one.
 */
/**
 * 子任务收工时推进作品状态。
 *
 * 之前没有任何调用点把「子任务完成」变成作品的 delivered：作品一直停在 making，
 * 面板于是永远显示「制作中」。这里只做状态机允许的推进，并让同一个调用点也处理
 * 失败（needsAttention）。返回新的 doc；状态没变时原样返回。
 */
export function settleWork(doc, { workId, ok, reason, now = Date.now() } = {}) {
  const work = findWork(doc, workId);
  const target = ok ? 'checking' : 'needsAttention';
  if (!(NEXT_STATES[work.state] ?? []).includes(target)) {
    if (ok && work.state === 'checking') return doc;
    if (!ok && work.state === 'needsAttention') return doc;
    throw Object.assign(invalid(`a ${work.state} work cannot settle to ${target}`), { code: 'BATCH_TRANSITION' });
  }
  const works = doc.works.map((entry) => entry.workId === work.workId
    ? { ...entry, state: target, checkpoint: ok ? 'checking' : 'failed', updatedAt: now,
      ...(entry.stopState === 'requested' ? { stopState: 'stopped' } : {}),
      ...(ok ? {} : { lastError: { code: 'BATCH_CHILD_FAILED', message: String(reason ?? 'the child stopped without a draft').slice(0, 300) } }) }
    : entry);
  return { ...doc, works, revision: doc.revision + 1, updatedAt: now };
}

export function recordDelivery(doc, { workId, deliveryId, draftRev, expectedRevision, now = Date.now() } = {}) {
  if (expectedRevision !== doc.revision) throw conflict('the batch changed since this delivery was read');
  const work = findWork(doc, workId);
  if (!isText(deliveryId, 80)) throw invalid('a delivery needs an id');
  if (work.deliveryIds.includes(deliveryId)) throw invalid('that delivery is already recorded');
  if (work.state !== 'rendering') throw Object.assign(invalid('only a rendering work can be delivered'), { code: 'BATCH_TRANSITION' });
  if (typeof draftRev !== 'string' || !/^[a-f0-9]{8,64}$/.test(draftRev)) throw invalid('a delivery names the revision it froze');
  return {
    ...doc,
    revision: doc.revision + 1,
    updatedAt: now,
    works: doc.works.map(entry => (entry.workId === workId
      ? {
          ...entry,
          state: 'delivered',
          deliveryIds: [...entry.deliveryIds, deliveryId],
          deliveryRevisions: { ...(entry.deliveryRevisions || {}), [deliveryId]: draftRev },
          checkpoint: 'delivered',
          updatedAt: now,
        }
      : entry)),
  };
}

export function markWorkStopRequested(doc, { workId, expectedRevision, now = Date.now() } = {}) {
  if (expectedRevision !== doc.revision) throw conflict('the batch changed since this edit was read');
  findWork(doc, workId);
  return {
    ...doc,
    revision: doc.revision + 1,
    updatedAt: now,
    works: doc.works.map(entry => (entry.workId === workId
      ? { ...entry, stopState: 'requested', updatedAt: now }
      : entry)),
  };
}

export function markBatchStopped(doc, { expectedRevision, now = Date.now() } = {}) {
  if (expectedRevision !== doc.revision) throw conflict('the batch changed since this edit was read');
  return {
    ...doc,
    batchStopped: true,
    batchStoppedAt: now,
    revision: doc.revision + 1,
    updatedAt: now,
    works: doc.works.map(entry => {
      if (entry.state !== 'queued') return entry;
      const copy = { ...entry };
      delete copy.queueReason;
      return { ...copy, stopState: 'stopped', checkpoint: 'cancelled', updatedAt: now };
    }),
  };
}

export function prepareWorkRetry(doc, { workId, attemptId, expectedRevision, now = Date.now() } = {}) {
  if (expectedRevision !== doc.revision) throw conflict('the batch changed since this edit was read');
  const work = findWork(doc, workId);
  if (work.state === 'delivered') throw Object.assign(invalid('cannot retry an already delivered work'), { code: 'BATCH_TRANSITION' });
  const nextCount = (Number.isInteger(work.attemptCount) ? work.attemptCount : 0) + 1;
  return {
    ...doc,
    revision: doc.revision + 1,
    updatedAt: now,
    works: doc.works.map(entry => {
      if (entry.workId !== workId) return entry;
      const copy = { ...entry };
      delete copy.lastError;
      delete copy.renderJobId;
      delete copy.stopState;
      delete copy.queueReason;
      return {
        ...copy,
        state: 'queued',
        attemptId: String(attemptId || `att-${nextCount}`),
        attemptCount: nextCount,
        checkpoint: 'retry_queued',
        updatedAt: now,
      };
    }),
  };
}

/** The snapshot the panel and the model read: no paths, no credentials, no internals. */
export function publicBatchView(doc) {
  return {
    batchId: doc.batchId,
    projectId: doc.projectId,
    revision: doc.revision,
    deliveryPolicy: doc.deliveryPolicy,
    ...(doc.executionMode ? { executionMode: doc.executionMode } : {}),
    ...(doc.operationId ? { operationId: doc.operationId } : {}),
    ...(doc.batchStopped === true ? { batchStopped: true, batchStoppedAt: doc.batchStoppedAt ?? null } : {}),
    ...(doc.templateRef ? { templateRef: doc.templateRef } : {}),
    works: doc.works.map(work => ({
      workId: work.workId,
      title: work.title,
      state: work.state,
      ...(work.styleRef ? { styleRef: work.styleRef } : {}),
      ...(work.draftRev ? { draftRev: work.draftRev } : {}),
      /* 这条作品对应的会话：侧栏要按它打「批量」标识，页面不该去猜标题。 */
      ...(work.conversation ? { conversation: work.conversation } : {}),
      ...(work.workProjectId ? { editorReady: true } : {}),
      ...(work.taskId ? { taskId: work.taskId } : {}),
      ...(work.attemptId ? { attemptId: work.attemptId } : {}),
      ...(Number.isInteger(work.attemptCount) ? { attemptCount: work.attemptCount } : {}),
      ...(work.queueReason ? { queueReason: work.queueReason } : {}),
      ...(work.stopState ? { stopState: work.stopState } : {}),
      ...(work.checkpoint ? { checkpoint: work.checkpoint } : {}),
      ...(work.blockedBy ? { blockedBy: [...work.blockedBy] } : {}),
      deliveryIds: [...work.deliveryIds],
      ...(work.lastError ? { lastError: { ...work.lastError } } : {}),
    })),
  };
}

/**
 * Host-authorized internal projection for the project work tree.
 * Keeps verified binding fields (sourceConversation, sourceSessionId,
 * workProjectId, childId, chatUnbound) without weakening publicBatchView.
 */
export function workTreeBatchProjection(doc) {
  return {
    batchId: doc.batchId,
    projectId: doc.projectId,
    revision: doc.revision,
    createdAt: doc.createdAt ?? null,
    sourceConversation: doc.sourceConversation ?? null,
    sourceSessionId: doc.sourceSessionId ?? null,
    rootSessionId: doc.rootSessionId ?? null,
    executionMode: doc.executionMode ?? 'independent',
    operationId: doc.operationId ?? null,
    batchStopped: doc.batchStopped === true,
    unattributed: !doc.sourceConversation,
    deliveryPolicy: doc.deliveryPolicy,
    works: doc.works.map(work => ({
      workId: work.workId,
      title: work.title,
      state: work.state,
      workProjectId: work.workProjectId ?? null,
      partFolder: work.partFolder ?? null,
      childId: work.childId ?? null,
      conversation: work.conversation ?? null,
      chatUnbound: Boolean(work.chatUnbound),
      draftRev: work.draftRev ?? null,
      taskId: work.taskId ?? null,
      taskRevision: work.taskRevision ?? null,
      attemptId: work.attemptId ?? null,
      attemptCount: work.attemptCount ?? 0,
      queueReason: work.queueReason ?? null,
      stopState: work.stopState ?? null,
      checkpoint: work.checkpoint ?? null,
      blockedBy: [...(work.blockedBy || [])],
      deliveryIds: [...(work.deliveryIds || [])],
      ...(work.deliveryRevisions ? { deliveryRevisions: { ...work.deliveryRevisions } } : {}),
      ...(work.lastError ? { lastError: { ...work.lastError } } : {}),
    })),
  };
}
