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
import { applyWorkChange, createBatchDocument, findWork, publicBatchView, settleWork } from './batch-document.mjs';
import { rebaseForPart, workFolder } from './film-target.mjs';
import { describeDispatchSupport, startFilmChild } from './subagent-dispatch.mjs';

const fail = (code, message, cause) => Object.assign(new Error(message), { code, ...(cause ? { cause } : {}) });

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

export function createBatchService({ store, studio, subagents, resolveAgent, bindChild, childStatus, now = Date.now } = {}) {
  if (!store) throw fail('BATCH_DEPENDENCY', 'a batch store is required');
  if (!studio) throw fail('BATCH_DEPENDENCY', 'a Studio port is required');

  /** Whether this Host can produce a batch at all, for the panel to say plainly. */
  function capability() {
    const dispatch = describeDispatchSupport(subagents);
    return dispatch.ok
      ? { ok: true }
      : { ok: false, code: dispatch.code, reason: '这台 DSH 没有可用的本地子智能体，批量制片不可用；单条剪辑不受影响' };
  }

  async function startBatch({ batchId, projectId, sourceSessionId, sourceConversation, works, deliveryPolicy, templateRef, parent } = {}) {
    const ready = capability();
    if (!ready.ok) throw fail(ready.code, ready.reason);
    if (!Array.isArray(works) || works.length === 0) throw fail('BATCH_INPUT', 'a batch needs at least one work');
    if (works.length > MAX_IN_FLIGHT * 5) throw fail('BATCH_INPUT', 'a batch is at most ten works');

    const project = await studio.verifyProject(projectId);
    const base = await studio.readFilm(projectId);
    if (!base?.value?.tracks?.length) throw fail('BATCH_NO_TEMPLATE', 'this project has no film to start the works from');

    // The record exists before anything is created, so a crash leaves a batch that
    // can be continued instead of orphans nothing points at.
    let doc = createBatchDocument({
      batchId,
      projectId,
      ...(sourceSessionId ? { sourceSessionId } : {}),
      ...(sourceConversation ? { sourceConversation } : {}),
      ...(templateRef ? { templateRef } : {}),
      ...(deliveryPolicy ? { deliveryPolicy } : {}),
      works: works.map((work, index) => ({ workId: work.workId, title: work.title || `影片 ${index + 1}`, ...(work.styleRef ? { styleRef: work.styleRef } : {}) })),
      now: now(),
    });
    doc = await store.create(doc);

    const outcomes = [];
    for (const [index, work] of doc.works.entries()) {
      doc = await startWork({ doc, item: { work, prompt: works[index]?.prompt ?? '' }, project, baseValue: base.value, parent, outcomes });
    }
    // DSH's activation result is authoritative for the first child turn. Defer
    // these writes until the initial allocation finishes, and serialize per batch.
    let committed = Promise.resolve();
    for (const { workId, childId, terminal } of outcomes) {
      void terminal.then(outcome => {
        committed = committed.catch(() => {}).then(async () => {
          const current = store.get(batchId);
          if (!current || findWork(current, workId).childId !== childId) return;
          const next = settleWork(current, { workId, ...outcome, now: now() });
          if (next !== current) await store.save(next, { expectedRevision: current.revision });
        });
        return committed;
      }).catch(() => {});
    }
    return { doc, view: publicBatchView(doc) };
  }

  async function startWork({ doc, item, project, baseValue, parent, outcomes }) {
    const { work } = item;
    let next = doc;
    try {
      const film = rebaseForPart(baseValue);
      const created = await studio.createPart(project.projectId, { name: work.workId, film });
      const folder = created?.folder ?? workFolder(work.workId);
      const opened = await studio.openPart(project.projectId, folder);
      const workProjectId = opened?.projectId;
      if (!workProjectId || typeof opened.path !== 'string' || !opened.path) throw fail('BATCH_PART_UNOPENED', 'the part film could not be opened as its own project');

      // `resolveAgent` is the DSH session service's own lookup; it answers a live
      // Agent or nothing, and a batch never substitutes a different conversation.
      const parentAgent = parent ?? await resolveAgent?.(doc.sourceSessionId);
      if (!parentAgent) throw fail('BATCH_NO_PARENT', 'the conversation that asked for this batch is no longer live');

      const child = await startFilmChild({
        subagents,
        parent: parentAgent,
        prompt: instructionFor(work, item.prompt, doc),
        cwd: opened.path,
        label: work.title,
        name: work.workId,
      });

      // The work's chat is this child session. Record where it belongs so the left
      // panel can show and continue it later; a binding failure must not lose the
      // film that is already being made.
      const terminal = child.result?.then(
        result => ({ ok: result?.stopReason === 'completed', reason: `子智能体结束：${result?.stopReason ?? 'unknown'}` }),
        () => ({ ok: false, reason: '子智能体异常退出' }),
      );
      const conversation = workConversation(work.workId);
      let chatBound = false;
      if (typeof bindChild === 'function') {
        try {
          await bindChild({ projectId: workProjectId, conversation, title: work.title, childId: child.childId, parentSessionId: parentAgent?.session?.id ?? parentAgent?.sessionId ?? parentAgent?.id });
          chatBound = true;
        } catch { chatBound = false; }
      }

      next = applyWorkChange(doc, {
        workId: work.workId,
        expectedRevision: doc.revision,
        state: 'making',
        patch: { workProjectId, partFolder: folder, childId: child.childId, conversation, ...(chatBound ? {} : { chatUnbound: true }) },
        now: now(),
      });
      const saved = await store.save(next, { expectedRevision: doc.revision });
      if (terminal) outcomes.push({ workId: work.workId, childId: child.childId, terminal });
      return saved;
    } catch (error) {
      const stopped = applyWorkChange(doc, {
        workId: work.workId,
        expectedRevision: doc.revision,
        state: 'needsAttention',
        patch: { lastError: { code: String(error?.code ?? 'BATCH_WORK_FAILED').slice(0, 64), message: String(error?.message ?? error).slice(0, 300) } },
        now: now(),
      });
      return store.save(stopped, { expectedRevision: doc.revision });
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
  return {
    capability,
    startBatch,
    /** Read one batch for the panel. Never creates anything (it may record a settled state). */
    read(batchId) {
      const doc = store.get(batchId);
      if (!doc) throw fail('BATCH_NOT_FOUND', 'no such batch');
      return settled(batchId, doc);
    },
    /** Every batch of one project, or all of them newest first; the panel's list. */
    list(projectId, conversation) {
      if (projectId !== undefined && (typeof projectId !== 'string' || !projectId)) throw fail('BATCH_INPUT', 'a project id is required when one is given');
      const docs = typeof projectId === 'string' ? store.list(projectId) : store.listAll();
      return docs.filter(doc => !conversation || !doc.sourceConversation || doc.sourceConversation === conversation)
        .slice(0, 20).map(doc => settled(doc.batchId, doc));
    },
    findByChild: childId => store.findByChild?.(childId),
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
          await bindChild({ projectId: work.workProjectId, conversation: work.conversation, title: work.title, childId: work.childId, parentSessionId: doc.sourceSessionId });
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
    /** What the panel prints when the batch cannot run; read-only. */
    describe() {
      return capability();
    },
    close: () => store.close(),
  };
}
