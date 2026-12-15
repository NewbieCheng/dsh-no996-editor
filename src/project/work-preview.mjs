/**
 * P5 / R03-2 / Round-3: Strictly read-only work preview resolver.
 *
 * Distinguishes:
 * - waiting: work has not been bound to a sub-project or has no draft yet
 * - playable (exported_video): ONLY when a verified deliverable is resolved
 * - timeline_render (openfilm_timeline): non-empty OpenFilm timeline (including real `{ rev, value, doc }`) rendered via OpenFilm preview target
 * - revision_mismatch: expectedRevision does not match the live Studio rev (or draftRev fallback)
 * - unavailable: empty timeline (even if unverified deliveryIds exist) or missing target
 */

function hasNonEmptyTimeline(filmValue) {
  if (!filmValue || typeof filmValue !== 'object') return false;
  if (!Array.isArray(filmValue.tracks) || filmValue.tracks.length === 0) return false;
  return filmValue.tracks.some((track) => {
    if (!track || typeof track !== 'object') return false;
    if (Array.isArray(track.clips)) return track.clips.length > 0;
    if (Array.isArray(track.items)) return track.items.length > 0;
    return true;
  });
}

function unavailableResult(base, reason) {
  return {
    ...base,
    available: false,
    playable: false,
    status: 'unavailable',
    previewKind: null,
    mediaRef: null,
    openfilmPreviewTarget: null,
    reason,
  };
}

export async function resolveWorkPreview({
  batchService,
  studio = null,
  resolveDeliverable = null,
  projectId,
  batchId,
  workId,
  expectedRevision = undefined,
} = {}) {
  const base = {
    projectId: projectId ?? null,
    batchId: batchId ?? null,
    workId: workId ?? null,
    workProjectId: null,
    revision: null,
    liveRevision: null,
    draftRevision: null,
    workState: null,
    workStatus: null,
    readOnly: true,
    deliveryIds: [],
  };

  if (!batchService || !projectId || !batchId || !workId) {
    return unavailableResult(base, 'invalid_arguments');
  }

  const readFn = typeof batchService.readSnapshot === 'function'
    ? batchService.readSnapshot.bind(batchService)
    : batchService.read?.bind(batchService);
  if (!readFn) {
    return unavailableResult(base, 'batch_reader_unavailable');
  }

  const batch = await readFn(batchId);
  if (!batch || batch.projectId !== projectId) {
    return unavailableResult(base, 'batch_not_found');
  }

  const works = Array.isArray(batch.works) ? batch.works : [];
  const work = works.find((item) => item && (item.workId === workId || item.id === workId));
  if (!work) {
    return unavailableResult(base, 'work_not_found');
  }

  const workProjectId = typeof work.workProjectId === 'string' && work.workProjectId ? work.workProjectId : null;
  const draftRevision = work.draftRev ?? null;
  const workState = work.state ?? work.status ?? null;
  const deliveryIds = Array.isArray(work.deliveryIds) ? [...work.deliveryIds] : [];

  if (!workProjectId && (workState === 'queued' || workState === 'pending' || !draftRevision)) {
    const waitingBase = {
      ...base,
      workProjectId,
      revision: draftRevision,
      draftRevision,
      workState,
      workStatus: workState,
      deliveryIds,
    };
    if (expectedRevision !== undefined && expectedRevision !== null && draftRevision !== expectedRevision) {
      return {
        ...waitingBase,
        available: false,
        playable: false,
        status: 'revision_mismatch',
        previewKind: null,
        mediaRef: null,
        openfilmPreviewTarget: null,
        expectedRevision,
        reason: 'revision_mismatch',
      };
    }
    return {
      ...waitingBase,
      available: false,
      playable: false,
      status: 'waiting',
      previewKind: null,
      mediaRef: null,
      openfilmPreviewTarget: null,
      reason: 'waiting_for_work',
    };
  }

  let film = null;
  if (workProjectId && studio && typeof studio.readFilm === 'function') {
    try {
      film = await studio.readFilm(workProjectId);
    } catch {
      film = null;
    }
  }

  const liveRevision = typeof film?.rev === 'string' && film.rev ? film.rev : null;
  const revision = liveRevision ?? draftRevision ?? null;
  const filmValue = film && typeof film === 'object' && film.value && typeof film.value === 'object'
    ? film.value
    : film;

  const nextBase = {
    ...base,
    workProjectId,
    revision,
    liveRevision,
    draftRevision,
    workState,
    workStatus: workState,
    deliveryIds,
  };

  if (expectedRevision !== undefined && expectedRevision !== null && revision !== expectedRevision) {
    return {
      ...nextBase,
      available: false,
      playable: false,
      status: 'revision_mismatch',
      previewKind: null,
      mediaRef: null,
      openfilmPreviewTarget: null,
      expectedRevision,
      reason: 'revision_mismatch',
    };
  }

  const timelineReady = hasNonEmptyTimeline(filmValue);
  const rawFolder = typeof film?.folder === 'string' && film.folder.trim() ? film.folder.trim().replace(/\/?$/, '/') : null;
  const playerUrl = rawFolder
    ? `${rawFolder}film.html${revision != null ? `?rev=${encodeURIComponent(String(revision))}` : ''}`
    : null;
  const openfilmPreviewTarget = workProjectId && timelineReady
    ? { workProjectId, revision, readOnly: true, playerUrl }
    : null;

  const deliverableResolver = typeof resolveDeliverable === 'function'
    ? resolveDeliverable
    : (workProjectId && typeof studio?.resolveDeliverable === 'function'
        ? ({ deliveryIds: ids, targetRevision, deliveryRevisions }) => studio.resolveDeliverable(workProjectId, ids, { targetRevision, deliveryRevisions })
        : null);

  const historicalDeliverables = [];
  if (deliverableResolver && deliveryIds.length > 0) {
    try {
      const resolved = await deliverableResolver({
        projectId,
        batchId,
        workId,
        work,
        film,
        deliveryIds,
        deliveryRevisions: work.deliveryRevisions ?? null,
        targetRevision: revision,
        expectedRevision,
      });
      let candidate = null;
      if (resolved && typeof resolved === 'object' && ('current' in resolved || 'historical' in resolved)) {
        candidate = resolved.current ?? null;
        if (Array.isArray(resolved.historical)) {
          historicalDeliverables.push(...resolved.historical);
        }
      } else if (resolved && typeof resolved.src === 'string') {
        candidate = resolved;
      }

      if (candidate && typeof candidate.src === 'string' && candidate.src.trim()) {
        const candidateRev = candidate.revision !== undefined && candidate.revision !== null && candidate.revision !== ''
          ? candidate.revision
          : null;
        const revisionMatches = revision !== null && revision !== undefined
          ? (candidateRev !== null ? String(candidateRev) === String(revision) : false)
          : (expectedRevision === undefined || expectedRevision === null || candidateRev === null || String(candidateRev) === String(expectedRevision));
        if (revisionMatches) {
          return {
            ...nextBase,
            available: true,
            playable: true,
            status: 'playable',
            previewKind: 'exported_video',
            mediaRef: candidate.src,
            deliverable: candidate,
            historicalDeliverables,
            openfilmPreviewTarget,
            reason: null,
          };
        }
        historicalDeliverables.push({
          ...candidate,
          revision: candidateRev,
          isHistorical: true,
          reason: candidateRev ? 'older_revision' : 'unverified_revision',
        });
      }
    } catch {
      // Fall through to timeline preview or unavailable state without exposing internal errors.
    }
  }

  if (timelineReady && openfilmPreviewTarget) {
    return {
      ...nextBase,
      available: true,
      playable: false,
      status: 'timeline_render',
      previewKind: 'openfilm_timeline',
      mediaRef: null,
      historicalDeliverables,
      openfilmPreviewTarget,
      reason: historicalDeliverables.length > 0 ? 'historical_export_only' : 'requires_openfilm_render',
    };
  }

  return {
    ...unavailableResult(
      nextBase,
      deliveryIds.length > 0 ? 'unverified_delivery' : 'empty_timeline',
    ),
    historicalDeliverables,
  };
}
