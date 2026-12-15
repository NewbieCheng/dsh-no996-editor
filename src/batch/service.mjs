/**
 * The batch producer: one accepted request becomes its works, each a part film
 * in the person's project plus one DSH child session that edits it.
 *
 * This module owns the order and the record, not the transports. Studio is a
 * port (`createPart` / `openPart` / `readFilm` / `verifyProject`), the agents are
 * the DSH `subagents` service, and the record is the batch store. That keeps the
 * sequence testable without a browser, an encoder or a model.
 *
 * What it will not do: create a project, guess a directory, reuse another work's
 * child, or report a work finished. `making` means the child was started; the
 * draft and the delivery are decided elsewhere, from evidence.
 */
import { applyWorkChange, createBatchDocument, findWork, markBatchStopped, markWorkStopRequested, prepareWorkRetry, publicBatchView, recordDelivery as recordBatchDelivery, settleWork, workTreeBatchProjection } from './batch-document.mjs';
import { resolve } from 'node:path';
import { rebaseForPart, workFolder } from './film-target.mjs';
import { startFilmChild } from './subagent-dispatch.mjs';
import { createExecutionPort } from '../collaboration/execution-port.mjs';

const fail = (code, message, cause) => Object.assign(new Error(message), { code, ...(cause ? { cause } : {}) });
const readyToDispatch = w => ['plan_confirmed', 'waiting_capacity', 'waiting_dependency', 'retry_queued'].includes(w.checkpoint);

/** How many children may be working at once; a model limit must not become a render storm. */
export const MAX_IN_FLIGHT = 2;

/**
 * @param {object} options
 * @param {object} options.store    openBatchStore handle
 * @param {object} options.studio   { verifyProject, readFilm, createPart, openPart, partPathOf }
 * @param {object} options.subagents live DSH subagents service (may be undefined)
 * @param {(sessionId: string) => object|undefined} [options.resolveAgent]
 * @param {() => number} [options.now]
 */
export function workConversation(workId) {
  const slug = String(workId ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  return slug ? `work-${slug}`.slice(0, 64) : 'work';
}

export function createBatchService({ store, studio, subagents, teamPort, executionPort: suppliedExecutionPort, resolveAgent, bindChild, childStatus, verifyWriteIsolation, now = Date.now } = {}) {
  if (!store) throw fail('BATCH_DEPENDENCY', 'a batch store is required');
  if (!studio) throw fail('BATCH_DEPENDENCY', 'a Studio port is required');
  const executionPort = suppliedExecutionPort ?? createExecutionPort({ getSubagents: () => subagents });
  const activePumps = new Map();
  const activeLeads = new Map();
  const activeChildren = new Set();
  let closed = false;
  // Serialize dispatch per outer project, including immediately resolving activations.
  function serialize(projectId, run) {
    const pending = (activePumps.get(projectId) ?? Promise.resolve()).catch(() => {}).then(() => {
      if (!closed) return run();
    });
    activePumps.set(projectId, pending);
    const release = () => { if (activePumps.get(projectId) === pending) activePumps.delete(projectId); };
    pending.then(release, release);
    return pending;
  }
  function checkRoot(doc, agent) {
    if (!agent) return;
    const id = agent.id ?? agent.session?.id ?? agent.sessionId;
    if (!id || (doc.rootSessionId && id !== doc.rootSessionId) || (doc.sourceSessionId && id !== doc.sourceSessionId)
      || (subagents?.rootOf && subagents.rootOf(agent) !== agent)) {
      throw fail('BATCH_ROOT_MISMATCH', '只有原批次的总导演根会话可以派发或恢复制作');
    }
  }
  let attemptSeq = 0;
  const nextAttemptId = workId => `att-${workId}-${(++attemptSeq).toString(36)}-${now().toString(36)}`;

  /** Whether this Host can produce a batch at all, for the panel to say plainly. */
  function capability() {
    const dispatch = executionPort.describeCapability();
    return dispatch.ok
      ? { ok: true }
      : { ok: false, code: dispatch.code, reason: '这台 DSH 没有可用的本地子智能体，批量制片不可用；单条剪辑不受影响' };
  }

  function hasUnfinishedDependency(doc, work) {
    if (!Array.isArray(work.blockedBy) || work.blockedBy.length === 0) return false;
    return work.blockedBy.some(depId => {
      const dep = doc.works.find(w => w.workId === depId);
      if (!dep) return true;
      return !['checking', 'reviewable', 'delivered'].includes(dep.state);
    });
  }

  function attachSettlementWatcher({ batchId, workId, childId, attemptId, terminal, parentAgent }) {
    if (!terminal) return;
    activeChildren.add(childId);
    const projectId = store.get(batchId).projectId;
    void terminal.then(outcome => serialize(projectId, async () => {
        activeChildren.delete(childId);
        const current = store.get(batchId);
        if (!current) return;
        const currentWork = findWork(current, workId);
        // Reject stale late results from superseded attempts.
        if (currentWork.childId !== childId || (currentWork.attemptId && currentWork.attemptId !== attemptId)) return;
        if (currentWork.state !== 'making') return dispatchQueued(batchId, parentAgent);
        let updated = settleWork(current, { workId, ...outcome, now: now() });
        if (updated !== current) {
          updated = await store.save(updated, { expectedRevision: current.revision });
          // Complete native team task if applicable
          if (updated.executionMode === 'team' && teamPort && currentWork.taskId && outcome.ok && Number.isInteger(currentWork.taskRevision)) {
            try {
              const task = teamPort.getTask(parentAgent, currentWork.taskId);
              if (task?.ownerId !== childId || task.revision !== currentWork.taskRevision) return dispatchQueued(batchId, parentAgent);
              const res = await teamPort.updateTask(parentAgent, {
                taskId: currentWork.taskId,
                expectedRevision: currentWork.taskRevision,
                action: 'complete',
              });
              if (Number.isInteger(res?.revision)) {
                updated = applyWorkChange(updated, {
                  workId,
                  expectedRevision: updated.revision,
                  patch: { taskRevision: res.revision, checkpoint: 'checking' },
                  now: now(),
                });
                updated = await store.save(updated, { expectedRevision: updated.revision - 1 });
              }
            } catch { /* non-fatal; native board may already be updated */ }
          }
          await dispatchQueued(batchId, parentAgent);
        }
    })).catch(() => {});
  }

  function pumpQueue(batchId, parentAgent) {
    return serialize(store.get(batchId)?.projectId, () => dispatchQueued(batchId, parentAgent));
  }

  async function dispatchQueued(batchId, parentAgent) {
    let doc = store.get(batchId);
    if (!doc || doc.batchStopped === true || !doc.works.some(w => w.state === 'queued')) return doc;
    const parent = parentAgent ?? await resolveAgent?.(doc.sourceSessionId);

    // If team mode was turned off, pause dispatching remaining queued team works without killing active ones.
    checkRoot(doc, parent);
    if (doc.executionMode === 'team' && !teamPort) throw fail('TEAM_UNAVAILABLE', '原生团队不可用，未派发');
    if (parent && doc.executionMode === 'team') {
      const teamState = await teamPort.getState({ liveAgent: parent, rootSessionId: doc.rootSessionId ?? doc.sourceSessionId, isChild: false }).catch(() => null);
      if (!teamState?.available || !teamState.enabled) {
        return doc;
      }
    }

    const project = await studio.verifyProject(doc.projectId);
    const base = await studio.readFilm(doc.projectId);
    if (!base?.value?.tracks?.length) return doc;

    const queued = doc.works.filter(w => w.state === 'queued');
    for (const work of queued) {
      doc = store.get(batchId);
      const liveWork = findWork(doc, work.workId);
      if (doc.batchStopped || closed) break;
      if (liveWork.state !== 'queued' || liveWork.stopState) continue;
      // A crash between a side effect and its receipt must not replay that step.
      if (!readyToDispatch(liveWork)) {
        const frozen = applyWorkChange(doc, { workId: work.workId, expectedRevision: doc.revision, state: 'needsAttention',
          patch: { checkpoint: 'needs_verification', lastError: { code: 'BATCH_UNCONFIRMED', message: '上次派发结果待核实，未重复执行' } }, now: now() });
        doc = await store.save(frozen, { expectedRevision: doc.revision });
        continue;
      }

      if (hasUnfinishedDependency(doc, liveWork)) {
        if (liveWork.queueReason !== 'dependency') {
          const marked = applyWorkChange(doc, {
            workId: liveWork.workId,
            expectedRevision: doc.revision,
            patch: { queueReason: 'dependency', checkpoint: 'waiting_dependency' },
            now: now(),
          });
          doc = await store.save(marked, { expectedRevision: doc.revision });
        }
        continue;
      }

      const cap = executionPort.capacityOf(parent);
      const active = (store.list?.(doc.projectId) ?? [doc]).flatMap(b => b.works).filter(w =>
        activeChildren.has(w.childId) || w.state === 'making' || (w.childId && w.checkpoint === 'needs_verification')).length;
      const isolated = parent && await verifyWriteIsolation?.({ parent, project, work: liveWork, batchId }) === true;
      if (parent && (!cap.known || cap.available <= 0 || active >= (isolated ? MAX_IN_FLIGHT : 1))) {
        if (liveWork.queueReason !== 'capacity') {
          const marked = applyWorkChange(doc, {
            workId: liveWork.workId,
            expectedRevision: doc.revision,
            patch: { queueReason: 'capacity', checkpoint: 'waiting_capacity' },
            now: now(),
          });
          doc = await store.save(marked, { expectedRevision: doc.revision });
        }
        continue;
      }

      doc = await startWork({
        doc,
        item: { work: liveWork, prompt: liveWork.prompt ?? '' },
        project,
        baseValue: base.value,
        parent,
      });
    }
    return store.get(batchId) ?? doc;
  }

  function startBatch(input = {}) {
    return serialize(input.projectId, () => startConfirmedBatch(input));
  }

  async function startConfirmedBatch({ batchId, projectId, sourceSessionId, sourceConversation, works, deliveryPolicy, templateRef, operationId, planDigest, executionMode = 'independent', rootSessionId, parent } = {}) {
    const ready = capability();
    if (!ready.ok) throw fail(ready.code, ready.reason);
    if (!Array.isArray(works) || works.length === 0) throw fail('BATCH_INPUT', 'a batch needs at least one work');
    if (works.length > MAX_IN_FLIGHT * 5) throw fail('BATCH_INPUT', 'a batch is at most ten works');

    if (typeof operationId === 'string' && operationId) {
      const existing = store.list(projectId).find(d => d.operationId === operationId);
      if (existing) {
        checkRoot(existing, parent);
        if ((planDigest && planDigest !== existing.planDigest) || (sourceSessionId && sourceSessionId !== existing.sourceSessionId)) {
          throw fail('BATCH_OPERATION_CONFLICT', '该操作已用于其他计划或会话');
        }
        return { doc: existing, view: publicBatchView(existing), deduplicated: true };
      }
    }

    checkRoot({ sourceSessionId, rootSessionId }, parent);
    await studio.verifyProject(projectId);
    const base = await studio.readFilm(projectId);
    if (!base?.value?.tracks?.length) throw fail('BATCH_NO_TEMPLATE', 'this project has no film to start the works from');

    // The record exists before anything is created, so a crash leaves a batch that
    // can be continued instead of orphans nothing points at.
    let doc = createBatchDocument({
      batchId,
      projectId,
      ...(sourceSessionId ? { sourceSessionId } : {}),
      ...(sourceConversation ? { sourceConversation } : {}),
      ...(operationId ? { operationId } : {}),
      ...(planDigest ? { planDigest } : {}),
      executionMode: executionMode === 'team' ? 'team' : 'independent',
      ...(rootSessionId ? { rootSessionId } : {}),
      ...(templateRef ? { templateRef } : {}),
      ...(deliveryPolicy ? { deliveryPolicy } : {}),
      works: works.map((work, index) => ({
        workId: work.workId,
        title: work.title || `影片 ${index + 1}`,
        ...(work.styleRef ? { styleRef: work.styleRef } : {}),
        ...(typeof work.prompt === 'string' && work.prompt.trim() ? { prompt: work.prompt.trim() } : {}),
        ...(Array.isArray(work.blockedBy) && work.blockedBy.length > 0 ? { blockedBy: work.blockedBy } : {}),
        checkpoint: 'plan_confirmed',
      })),
      now: now(),
    });
    doc = await store.create(doc);

    const parentAgent = parent ?? (doc.sourceSessionId ? await resolveAgent?.(doc.sourceSessionId) : null);
    doc = await dispatchQueued(doc.batchId, parentAgent);
    return { doc, view: publicBatchView(doc) };
  }

  async function startWork({ doc, item, project, baseValue, parent }) {
    const { work } = item;
    const attemptId = work.attemptId ?? nextAttemptId(work.workId);
    const attemptCount = work.attemptCount ?? 1;
    let current = doc;
    let startedChild;
    async function checkpoint(name, patch = {}) {
      const next = applyWorkChange(current, { workId: work.workId, expectedRevision: current.revision,
        patch: { attemptId, attemptCount, checkpoint: name, ...patch }, now: now() });
      current = await store.save(next, { expectedRevision: current.revision });
    }
    try {
      // Pre-check live parent before creating any part folder on disk so a dead
      // or missing parent never leaves orphan parts/.
      const parentAgent = parent;
      if (!parentAgent) throw fail('BATCH_NO_PARENT', 'the conversation that asked for this batch is no longer live');
      checkRoot(current, parentAgent);
      const parentSid = parentAgent.id ?? parentAgent.session?.id ?? parentAgent.sessionId;
      const rootId = current.rootSessionId ?? current.sourceSessionId ?? parentSid;

      let taskId = work.taskId ?? null;
      let taskRevision = work.taskRevision ?? null;
      if (current.executionMode === 'team' && teamPort && !taskId) {
        await checkpoint('creating_task');
        const createdTask = await teamPort.createTask(parentAgent, {
          subject: work.title,
          description: item.prompt || `制作作品：${work.title}`,
          blockedBy: (work.blockedBy ?? [])
            .map(depWorkId => current.works.find(w => w.workId === depWorkId)?.taskId)
            .filter(Boolean),
        });
        taskId = createdTask?.id ?? null;
        taskRevision = createdTask?.revision;
        if (!taskId || !Number.isInteger(taskRevision)) throw fail('BATCH_UNCONFIRMED', '原生任务创建回执待核实');
        await checkpoint('task_created', { taskId, taskRevision });
        if (createdTask.ready === false) throw fail('TEAM_TASK_BLOCKED', '原生任务仍有未完成的依赖');
      }

      if (taskId && work.taskId) {
        const task = teamPort.getTask(parentAgent, taskId);
        if (!task || task.revision !== taskRevision || (task.ownerId && task.ownerId !== work.childId) || ['deleted', 'completed'].includes(task.status) || (task.status === 'pending' && task.ready === false)) {
          throw fail('TEAM_TASK_CHANGED', '任务归属或版本已变化，未重新派发');
        }
      }
      // Reuse existing part folder on retry instead of creating duplicates.
      let folder = work.partFolder ?? null;
      let workProjectId = work.workProjectId ?? null;
      let openedPath = null;
      if (workProjectId && folder) {
        const reopened = await studio.openPart(project.projectId, folder, workProjectId);
        if (reopened?.projectId !== workProjectId || typeof reopened.path !== 'string' || !reopened.path) {
          throw fail('BATCH_PART_UNOPENED', 'the part film could not be reopened as its own project');
        }
        openedPath = reopened.path;
      } else {
        const film = rebaseForPart(baseValue);
        await checkpoint('creating_part');
        const created = await studio.createPart(project.projectId, { name: work.workId, film });
        folder = created?.folder;
        if (!folder) throw fail('BATCH_UNCONFIRMED', '作品目录待核实');
        await checkpoint('opening_part', { partFolder: folder });
        const opened = await studio.openPart(project.projectId, folder);
        workProjectId = opened?.projectId;
        if (!workProjectId || typeof opened.path !== 'string' || !opened.path) throw fail('BATCH_PART_UNOPENED', 'the part film could not be opened as its own project');
        openedPath = opened.path;
      }

      const collision = (store.list?.(doc.projectId) ?? [current]).some(b => b.works.some(w =>
        (b.batchId !== doc.batchId || w.workId !== work.workId) && (w.workProjectId === workProjectId || w.partFolder === folder)));
      if (workProjectId === project.projectId || collision) {
        throw fail('BATCH_PART_COLLISION', '作品目标与其他影片重复，禁止派发');
      }
      if (!work.workProjectId) await checkpoint('work_created', { workProjectId, partFolder: folder });
      await checkpoint('starting_child');
      const child = await startFilmChild({
        subagents,
        parent: parentAgent,
        prompt: instructionFor(work, item.prompt, current),
        cwd: openedPath,
        label: work.title,
        name: `film-${work.workId.toLowerCase().replace(/_/g, '-').slice(0, 20)}-${attemptCount}`,
      });
      startedChild = child.childId;
      const terminal = child.result?.then(
        result => ({ ok: result?.stopReason === 'completed', reason: `子智能体结束：${result?.stopReason ?? 'unknown'}` }),
        () => ({ ok: false, reason: '子智能体异常退出' }),
      );

      await checkpoint('child_started', { childId: child.childId });
      const verified = await executionPort.verifyDescendant(rootId, child.childId, parentSid);
      if (!verified.ok) throw fail('TEAM_IDENTITY_UNVERIFIED', `子智能体归属无法核验（${verified.reason}），已禁止写入`);
      const conversation = work.conversation || workConversation(work.workId);
      try {
        await bindChild({ projectId: workProjectId, conversation, title: work.title, childId: child.childId, parentSessionId: parentSid });
      } catch (bindErr) {
        await checkpoint('chat_bind_failed', { conversation, chatUnbound: true });
        throw fail('BATCH_CHAT_BIND_FAILED', '作品已建，聊天待恢复', bindErr);
      }
      await checkpoint('chat_bound', { conversation, chatUnbound: false });

      if (current.executionMode === 'team') {
        if (teamPort && taskId && Number.isInteger(taskRevision)) {
          try {
            const reassigned = await teamPort.updateTask(parentAgent, {
              taskId,
              expectedRevision: taskRevision,
              action: 'reassign',
              owner: child.childId,
            });
            const confirmed = teamPort.getTask(parentAgent, taskId);
            if (!confirmed || confirmed.ownerId !== child.childId || confirmed.revision !== reassigned?.revision || confirmed.status !== 'in_progress') {
              throw fail('TEAM_TASK_UNCONFIRMED', '原生任务分配结果待核对');
            }
            taskRevision = confirmed.revision;
          } catch (reassignErr) {
            throw fail(
              'TEAM_TASK_REASSIGN_FAILED',
              String(reassignErr?.message || '原生团队任务分配失败，已停止子智能体执行'),
              reassignErr,
            );
          }
        }
      }

      const next = applyWorkChange(current, {
        workId: work.workId,
        expectedRevision: current.revision,
        state: 'making',
        patch: {
          workProjectId,
          partFolder: folder,
          childId: child.childId,
          conversation,
          attemptId,
          attemptCount,
          queueReason: null,
          stopState: null,
          checkpoint: 'making',
          ...(Number.isInteger(taskRevision) ? { taskRevision } : {}),
        },
        now: now(),
      });
      const saved = await store.save(next, { expectedRevision: current.revision });
      if (saved.executionMode === 'team') activeLeads.set(saved.batchId, new WeakRef(parentAgent));
      attachSettlementWatcher({
        batchId: saved.batchId,
        workId: work.workId,
        childId: child.childId,
        attemptId,
        terminal,
        parentAgent,
      });
      return saved;
    } catch (error) {
      if (startedChild) await executionPort.stopChild(startedChild).catch(() => {});
      const latest = store.get(current.batchId) ?? current;
      const step = findWork(current, work.workId).checkpoint;
      const uncertain = ['creating_task', 'creating_part', 'opening_part', 'starting_child'].includes(step) || error?.code === 'TEAM_TASK_PERSISTENCE_UNCONFIRMED';
      const stopped = applyWorkChange(latest, {
        workId: work.workId,
        expectedRevision: latest.revision,
        state: 'needsAttention',
        patch: {
          attemptId,
          attemptCount,
          queueReason: null,
          checkpoint: uncertain ? 'needs_verification' : 'failed',
          lastError: { code: /^[A-Z0-9_]{3,64}$/.test(error?.code) ? error.code : 'BATCH_WORK_FAILED', message: String(error?.message ?? error).slice(0, 300) },
        },
        now: now(),
      });
      return store.save(stopped, { expectedRevision: latest.revision });
    }
  }

  /**
   * The instruction a child starts with. It states the preset's job in plain
   * words and names the film it must not touch — the tool whitelist is what
   * actually limits it.
   */
  function instructionFor(work, extra, doc) {
    const parts = [
      `你在为一个批量制片任务做其中一条影片：${work.title}。`,
      '这个会话绑定的是它自己的 part 影片，直接在这条影片上工作；不要修改同项目里的其他影片或主影片。',
      '完成或需要人决定时，用一句话说明当前状态与下一步。',
    ];
    if (extra) parts.push('', extra);
    return parts.join('\n');
  }

  /* 读时派生：子任务没有完成回调，所以每次读批次时问一次每个子会话的真实状态，
     并用 settleWork 落盘（幂等）。失败一律吞掉：读不能因为一次查询而读不出来。 */
  const settled = (batchId, doc) => {
    if (typeof childStatus !== 'function') return publicBatchView(doc);
    let current = doc;
    for (const work of doc.works) {
      if (!work.childId || !['making', 'checking'].includes(work.state)) continue;
      let outcome;
      try { outcome = childStatus({ childId: work.childId, conversation: work.conversation, projectId: work.workProjectId, workId: work.workId }); } catch { continue; }
      if (!outcome || typeof outcome !== 'object' || typeof outcome.done !== 'boolean' || !outcome.done) continue;
      try {
        current = settleWork(current, { workId: work.workId, ok: outcome.ok !== false, reason: outcome.reason, now: now() });
        if (current !== doc) break; // storage requires one transition per revision
      } catch { /* a state the machine refuses stays as it is */ }
    }
    if (current !== doc) { try { void Promise.resolve(store.save(current, { expectedRevision: doc.revision })).catch(() => {}); } catch { /* the next read tries again */ } }
    return publicBatchView(current);
  };
  async function verifiedDelivery(doc, work) {
    if (!work.renderJobId || !work.draftRev || !work.workProjectId || !studio.resolveDeliverable) return null;
    // Only outer projects appear in the Studio library. The part folder was
    // validated against the returned project id and path at open time.
    const project = await studio.verifyProject?.(doc.projectId);
    const resolved = await studio.resolveDeliverable(work.workProjectId, [work.renderJobId], {
      projectPath: project?.path && work.partFolder ? resolve(project.path, work.partFolder) : undefined,
      targetRevision: work.draftRev,
      deliveryRevisions: { [work.renderJobId]: work.draftRev },
      requireFile: true,
    });
    const output = resolved?.current;
    return output?.src && output.deliveryId === work.renderJobId && output.revision === work.draftRev ? output : null;
  }
  return {
    capability,
    startBatch,
    /** Read one batch for the panel. Never creates anything (it may record a settled state). */
    read(batchId) {
      const doc = store.get(batchId);
      if (!doc) throw fail('BATCH_NOT_FOUND', 'no such batch');
      return settled(batchId, doc);
    },
    /** Strictly read-only batch snapshot (never settles or writes storage). */
    readSnapshot(batchId) {
      const doc = store.get(batchId);
      if (!doc) throw fail('BATCH_NOT_FOUND', 'no such batch');
      return workTreeBatchProjection(doc);
    },
    /** Strictly read-only paginated work-tree batches (supports >100 batches, preserves bindings). */
    listWorkTreeBatches(projectId, { cursor = 0, limit = 50 } = {}) {
      if (typeof projectId !== 'string' || !projectId) throw fail('BATCH_INPUT', 'a project id is required');
      const docs = store.list(projectId);
      const start = Math.max(0, Number.isInteger(cursor) ? cursor : 0);
      const pageLimit = Math.min(100, Math.max(1, Number.isInteger(limit) ? limit : 50));
      const slice = docs.slice(start, start + pageLimit);
      const nextCursor = start + slice.length < docs.length ? start + slice.length : null;
      return {
        batches: slice.map(workTreeBatchProjection),
        nextCursor,
        total: docs.length,
      };
    },
    /** Every batch of one project, or all of them newest first; the panel's list. */
    list(projectId, conversation, options = {}) {
      if (projectId !== undefined && (typeof projectId !== 'string' || !projectId)) throw fail('BATCH_INPUT', 'a project id is required when one is given');
      const docs = typeof projectId === 'string' ? store.list(projectId) : store.listAll();
      const strict = options?.strictConversation === true;
      const limit = Number.isInteger(options?.limit) && options.limit > 0 ? Math.min(100, options.limit) : 20;
      const filtered = docs.filter(doc => {
        if (!conversation) return true;
        if (strict) return doc.sourceConversation === conversation;
        return !doc.sourceConversation || doc.sourceConversation === conversation;
      });
      return filtered.slice(0, limit).map(doc => settled(doc.batchId, doc));
    },
    /** Paginated project batch listing so the 21st+ batch is reachable and legacy unattributed batches are tagged. */
    listPage(projectId, { conversation, strictConversation = false, cursor = 0, limit = 20 } = {}) {
      if (projectId !== undefined && (typeof projectId !== 'string' || !projectId)) throw fail('BATCH_INPUT', 'a project id is required when one is given');
      const docs = typeof projectId === 'string' ? store.list(projectId) : store.listAll();
      const filtered = docs.filter(doc => {
        if (!conversation) return true;
        if (strictConversation) return doc.sourceConversation === conversation;
        return !doc.sourceConversation || doc.sourceConversation === conversation;
      });
      const start = Math.max(0, Number.isInteger(cursor) ? cursor : 0);
      const pageLimit = Math.min(100, Math.max(1, Number.isInteger(limit) ? limit : 20));
      const slice = filtered.slice(start, start + pageLimit);
      const nextCursor = start + slice.length < filtered.length ? start + slice.length : null;
      return {
        batches: slice.map(doc => ({
          ...settled(doc.batchId, doc),
          unattributed: !doc.sourceConversation,
        })),
        nextCursor,
        total: filtered.length,
      };
    },
    findByChild: childId => store.findByChild?.(childId),
    /** Locate the batch work that owns a part project id, read-only. */
    findWorkByProjectId(workProjectId) {
      if (typeof workProjectId !== 'string' || !workProjectId) return null;
      const docs = store.listAll(Infinity);
      for (const doc of docs) {
        const work = doc.works.find(w => w.workProjectId === workProjectId);
        if (work) {
          return {
            batchId: doc.batchId,
            projectId: doc.projectId,
            workId: work.workId,
            state: work.state,
            draftRev: work.draftRev ?? null,
          };
        }
      }
      return null;
    },
    /** Advance a work with a ready draft into rendering when an export starts. */
    async markRendering(batchId, workId, { jobId, draftRev } = {}) {
      const doc = store.get(batchId);
      if (!doc) throw fail('BATCH_NOT_FOUND', 'no such batch');
      let current = doc;
      let work = findWork(current, workId);
      if (!jobId || !draftRev) throw fail('BATCH_RENDER_UNKNOWN', '缺少导出任务或影片版本');
      if (work.state === 'rendering' && work.renderJobId === jobId) return { updated: false, batch: publicBatchView(current) };
      const steps = {
        making: ['checking', 'renderQueued', 'rendering'],
        checking: ['renderQueued', 'rendering'],
        reviewable: ['renderQueued', 'rendering'],
        renderQueued: ['rendering'],
        rendering: ['rendering'],
      }[work.state];
      if (!steps) return { updated: false, batch: publicBatchView(current) };
      for (const nextState of steps) {
        const prevRev = current.revision;
        current = applyWorkChange(current, { workId, state: nextState, patch: { renderJobId: jobId, draftRev }, expectedRevision: prevRev, now: now() });
        await store.save(current, { expectedRevision: prevRev });
      }
      return { updated: true, batch: publicBatchView(current) };
    },
    /** Record a verified completed export delivery idempotently, freezing its start-time draftRev. */
    async recordDelivery(batchId, workId, { deliveryId, draftRev } = {}) {
      const doc = store.get(batchId);
      if (!doc) throw fail('BATCH_NOT_FOUND', 'no such batch');
      const work = findWork(doc, workId);
      if (typeof deliveryId === 'string' && work.deliveryIds.includes(deliveryId)) {
        return { recorded: false, duplicate: true, batch: publicBatchView(doc) };
      }
      if (work.renderJobId !== deliveryId || work.draftRev !== draftRev || !await verifiedDelivery(doc, work)) {
        throw fail('BATCH_DELIVERY_UNVERIFIED', '导出任务、影片版本或产物尚未核实');
      }
      const next = recordBatchDelivery(doc, {
        workId,
        deliveryId,
        draftRev,
        expectedRevision: doc.revision,
        now: now(),
      });
      await store.save(next, { expectedRevision: doc.revision });
      return { recorded: true, duplicate: false, batch: publicBatchView(next) };
    },
    /** Restore exactly the stored part before the next page asks for its chat. */
    async open(batchId, workId) {
      const doc = store.get(batchId);
      if (!doc) throw fail('BATCH_NOT_FOUND', 'no such batch');
      const work = findWork(doc, workId);
      if (!work.workProjectId) throw fail('BATCH_WORK_NOT_READY', '这条影片还没有自己的草稿');
      await studio.verifyProject(doc.projectId);
      const part = await studio.openPart(doc.projectId, work.partFolder ?? workFolder(workId), work.workProjectId);
      if (part?.projectId !== work.workProjectId) throw fail('BATCH_PART_UNOPENED', '这条作品草稿不再对应原项目');
      if (work.chatUnbound && work.childId && work.conversation && doc.sourceSessionId && typeof bindChild === 'function') {
        try {
          await this.repairWorkBinding(batchId, workId);
          return { ...work, chatUnbound: false };
        } catch { /* do not select a nonexistent child conversation */ }
      }
      return work;
    },
    /** A work's stored binding. Not part of the public view. */
    binding(batchId, workId) {
      const doc = store.get(batchId);
      if (!doc) throw fail('BATCH_NOT_FOUND', 'no such batch');
      const work = findWork(doc, workId);
      return { workId: work.workId, workProjectId: work.workProjectId, childId: work.childId, conversation: work.conversation, state: work.state, draftRev: work.draftRev, ...(work.chatUnbound ? { chatUnbound: true } : {}) };
    },
    /** Request stop for a single work via authorized interruptByUser without touching sibling works. */
    async stopWork(batchId, workId) {
      const doc = store.get(batchId);
      if (!doc) throw fail('BATCH_NOT_FOUND', 'no such batch');
      const work = findWork(doc, workId);
      if (!work.childId) {
        return { ok: false, code: 'STOP_UNAVAILABLE', message: '该作品尚未绑定可停止的子智能体', batch: publicBatchView(doc) };
      }
      const stopRes = await executionPort.stopChild(work.childId);
      if (!stopRes.ok) {
        return { ...stopRes, batch: publicBatchView(doc) };
      }
      const next = markWorkStopRequested(doc, { workId, expectedRevision: doc.revision, now: now() });
      const saved = await store.save(next, { expectedRevision: doc.revision });
      return { ok: true, stopState: 'requested', workId, batch: publicBatchView(saved) };
    },
    /** Freeze batch dispatch first, cancel queued works, then stop active works without faking success. */
    async stopBatch(batchId) {
      let doc = store.get(batchId);
      if (!doc) throw fail('BATCH_NOT_FOUND', 'no such batch');
      if (doc.batchStopped !== true) {
        const frozen = markBatchStopped(doc, { expectedRevision: doc.revision, now: now() });
        doc = await store.save(frozen, { expectedRevision: doc.revision });
      }
      const results = [];
      let failedCount = 0;
      for (const work of doc.works) {
        if (!work.childId || !['making', 'checking', 'rendering'].includes(work.state)) continue;
        try {
          const r = await this.stopWork(batchId, work.workId);
          if (!r.ok) failedCount += 1;
          results.push({ workId: work.workId, ok: r.ok, stopState: r.stopState ?? null, ...(r.code ? { code: r.code } : {}) });
        } catch (err) {
          failedCount += 1;
          results.push({ workId: work.workId, ok: false, stopState: null, code: err?.code ?? 'STOP_FAILED' });
        }
        doc = store.get(batchId) ?? doc;
      }
      return {
        ok: failedCount === 0,
        partialFailure: failedCount > 0,
        batchStopped: true,
        results,
        batch: publicBatchView(doc),
      };
    },
    /** Retry ONLY the specified failed/stopped work, preserving sibling works and existing draft. */
    retryWork(batchId, workId, { parent } = {}) {
      return serialize(store.get(batchId)?.projectId, async () => {
      const ready = capability();
      if (!ready.ok) throw fail(ready.code, ready.reason);
      const doc = store.get(batchId);
      if (!doc) throw fail('BATCH_NOT_FOUND', 'no such batch');
      const work = findWork(doc, workId);
      checkRoot(doc, parent);
      if (work.state !== 'needsAttention' || work.checkpoint === 'needs_verification' || doc.batchStopped || work.chatUnbound) {
        throw fail('BATCH_RETRY_INVALID', '当前作品状态不需要重试');
      }
      const attemptId = nextAttemptId(workId);
      const prepared = prepareWorkRetry(doc, { workId, attemptId, expectedRevision: doc.revision, now: now() });
      const saved = await store.save(prepared, { expectedRevision: doc.revision });
      const pumped = await dispatchQueued(batchId, parent);
      return { ok: true, attemptId, batch: publicBatchView(pumped ?? saved) };
      });
    },
    /** Reconcile stored checkpoints against live Host/Studio state after restart without recreating works. */
    reconcileBatch(batchId, { liveAgent } = {}) {
      return serialize(store.get(batchId)?.projectId, async () => {
      let doc = store.get(batchId);
      if (!doc) throw fail('BATCH_NOT_FOUND', 'no such batch');
      checkRoot(doc, liveAgent);
      if (doc.batchStopped === true && doc.works.some(w => w.state === 'queued' && w.stopState !== 'stopped')) {
        const frozen = markBatchStopped(doc, { expectedRevision: doc.revision, now: now() });
        doc = await store.save(frozen, { expectedRevision: doc.revision });
      }
      const rootId = doc.rootSessionId ?? doc.sourceSessionId;
      const descendants = rootId
        ? await executionPort.listDescendants(rootId).catch(() => null)
        : null;
      const board = (doc.executionMode === 'team' && teamPort && liveAgent)
        ? await teamPort.getBoard({ liveAgent, rootSessionId: doc.rootSessionId }).catch(() => null)
        : null;

      for (const work of doc.works) {
        doc = store.get(batchId) ?? doc;
        const currentWork = findWork(doc, work.workId);
        if (currentWork.state === 'queued' && !currentWork.stopState && !readyToDispatch(currentWork)) {
          const frozen = applyWorkChange(doc, { workId: work.workId, expectedRevision: doc.revision, state: 'needsAttention',
            patch: { checkpoint: 'needs_verification', lastError: { code: 'BATCH_UNCONFIRMED', message: '上次派发结果待核实，未重复执行' } }, now: now() });
          doc = await store.save(frozen, { expectedRevision: doc.revision });
        }
        // 1. Reconcile team task revision if native board has it
        if (board?.available && currentWork.taskId) {
          const nativeTask = board.tasks.find(t => t.id === currentWork.taskId);
          if (nativeTask && Number.isInteger(nativeTask.revision) && nativeTask.revision !== currentWork.taskRevision) {
            const patched = applyWorkChange(doc, {
              workId: currentWork.workId,
              expectedRevision: doc.revision,
              patch: { taskRevision: nativeTask.revision },
              now: now(),
            });
            doc = await store.save(patched, { expectedRevision: doc.revision });
          }
        }
        // 2. Reconcile part film revision when workProjectId exists
        if (currentWork.workProjectId && typeof studio.readFilm === 'function') {
          const film = await studio.readFilm(currentWork.workProjectId).catch(() => null);
          if (film?.rev && film.rev !== currentWork.draftRev && !currentWork.renderJobId) {
            const patched = applyWorkChange(doc, {
              workId: currentWork.workId,
              expectedRevision: doc.revision,
              patch: { draftRev: film.rev },
              now: now(),
            });
            doc = await store.save(patched, { expectedRevision: doc.revision });
          } else if (!film && ['making', 'checking', 'rendering'].includes(currentWork.state)) {
            const marked = applyWorkChange(doc, {
              workId: currentWork.workId,
              expectedRevision: doc.revision,
              patch: { checkpoint: 'needs_verification' },
              now: now(),
            });
            doc = await store.save(marked, { expectedRevision: doc.revision });
          }
        }
        // 3. Reconcile active child against live Host descendants
        const latestWork = findWork(doc, work.workId);
        if (latestWork.state === 'making' && latestWork.childId) {
          const liveChild = descendants?.find(d => d.childSessionId === latestWork.childId && d.parentSessionId === rootId && d.rootSessionId === rootId && d.resumable);
          if (liveChild && liveAgent && board?.available) activeLeads.set(batchId, new WeakRef(liveAgent));
          if ((!liveChild || liveChild.status === 'inactive') && latestWork.checkpoint !== 'needs_verification') {
            const marked = applyWorkChange(doc, {
              workId: latestWork.workId,
              expectedRevision: doc.revision,
              patch: { checkpoint: 'needs_verification' },
              now: now(),
            });
            doc = await store.save(marked, { expectedRevision: doc.revision });
          }
        }
        // 4. Reconcile completed export whose delivery record was lost before crash
        if (latestWork.state === 'rendering' && latestWork.workProjectId && latestWork.draftRev && typeof studio.resolveDeliverable === 'function') {
          const finished = await verifiedDelivery(doc, latestWork).catch(() => null);
          if (finished?.deliveryId && finished.src && !latestWork.deliveryIds?.includes(finished.deliveryId)) {
            const delivered = recordBatchDelivery(doc, {
              workId: latestWork.workId,
              deliveryId: finished.deliveryId,
              draftRev: latestWork.draftRev,
              expectedRevision: doc.revision,
              now: now(),
            });
            doc = await store.save(delivered, { expectedRevision: doc.revision });
          } else if (!finished && latestWork.checkpoint !== 'needs_verification') {
            const pending = applyWorkChange(doc, { workId: latestWork.workId, expectedRevision: doc.revision, patch: { checkpoint: 'needs_verification' }, now: now() });
            doc = await store.save(pending, { expectedRevision: doc.revision });
          }
        }
      }
      return { ok: true, batch: publicBatchView(doc) };
      });
    },
    pumpQueue,
    /** M2-R02: Pre-write execution gate for team works awaiting identity/task verification. */
    isWorkWriteAllowed(workProjectId, childId) {
      if (closed) return false;
      for (const doc of store.listAll(Infinity)) {
        const work = doc.works.find(w => w.workProjectId === workProjectId || (childId && w.childId === childId));
        if (!work) continue;
        if (doc.batchStopped || work.stopState || work.chatUnbound || work.workProjectId !== workProjectId || !childId || childId !== work.childId
          || work.checkpoint === 'needs_verification' || !['making', 'checking', 'reviewable', 'rendering', 'delivered'].includes(work.state)) return false;
        if (doc.executionMode !== 'team') return true;
        const lead = activeLeads.get(doc.batchId)?.deref();
        if (!lead) return false;
        try {
          const task = teamPort.getTask(lead, work.taskId);
          return task?.ownerId === childId && task.revision === work.taskRevision && ['in_progress', 'completed'].includes(task.status);
        } catch { return false; }
      }
      return true;
    },
    /** M2-R01: Repair an unbound child chat without recreating the existing part film. */
    async repairWorkBinding(batchId, workId) {
      const doc = store.get(batchId);
      if (!doc) throw fail('BATCH_NOT_FOUND', 'no such batch');
      const work = findWork(doc, workId);
      if (!work.workProjectId || !work.childId || !work.conversation || typeof bindChild !== 'function') {
        throw fail('BATCH_BIND_UNREPAIRABLE', '当前作品缺少可恢复的会话或项目绑定');
      }
      const rootId = doc.rootSessionId ?? doc.sourceSessionId;
      if (!work.chatUnbound || !(await executionPort.verifyDescendant(rootId, work.childId, doc.sourceSessionId)).ok) {
        throw fail('TEAM_IDENTITY_UNVERIFIED', '无法核实子智能体身份，拒绝恢复绑定');
      }
      await bindChild({
        projectId: work.workProjectId,
        conversation: work.conversation,
        title: work.title,
        childId: work.childId,
        parentSessionId: doc.sourceSessionId ?? doc.rootSessionId ?? null,
      });
      const patched = applyWorkChange(doc, {
        workId,
        expectedRevision: doc.revision,
        patch: { chatUnbound: false, checkpoint: 'chat_bound' },
        now: now(),
      });
      const saved = await store.save(patched, { expectedRevision: doc.revision });
      return { ok: true, batch: publicBatchView(saved) };
    },
    /** What the panel prints when the batch cannot run; read-only. */
    describe() {
      return capability();
    },
    async close() {
      closed = true;
      await Promise.allSettled([...activePumps.values()]);
      activeLeads.clear();
      activeChildren.clear();
      await store.close();
    },
  };
}
