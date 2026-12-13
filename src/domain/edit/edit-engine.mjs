import { createNativeError, ERROR_CODES } from '../../contracts/errors.mjs';
import { TICKS_PER_SECOND, WorkDocumentSchema } from '../../contracts/schema.mjs';

export { TICKS_PER_SECOND };

export function framesToTicks(frames, fps = [30, 1]) {
  const [num, den] = fps;
  return Math.round((frames * TICKS_PER_SECOND * den) / num);
}

export function secondsToTicks(seconds) {
  return Math.round(seconds * TICKS_PER_SECOND);
}

export function ticksToSeconds(ticks) {
  return ticks / TICKS_PER_SECOND;
}

export function formatTimecode(ticks, fps = [30, 1]) {
  const safe = Math.max(0, Math.round(ticks));
  const totalSec = Math.floor(safe / TICKS_PER_SECOND);
  const remTicks = safe - totalSec * TICKS_PER_SECOND;
  const frameTicks = (TICKS_PER_SECOND * fps[1]) / fps[0];
  const frame = Math.floor(remTicks / frameTicks);
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  const ff = String(frame).padStart(2, '0');
  return `${mm}:${ss}:${ff}`;
}

export function createEmptyWorkDocument({ workId, title = 'Untitled Work', width = 1080, height = 1920, fps = [30, 1], audioHz = 48000 }) {
  return {
    schemaVersion: 1,
    workId,
    title,
    kind: 'timeline',
    stage: { width, height, fps, ticksPerSecond: TICKS_PER_SECOND, audioHz },
    tracks: [
      { id: 'v1', name: '视频主轨', kind: 'video', locked: false, muted: false, clips: [] },
      { id: 'a1', name: '音频轨', kind: 'audio', locked: false, muted: false, clips: [] },
      { id: 'sub1', name: '字幕轨', kind: 'subtitle', locked: false, muted: false, clips: [] },
    ],
    subtitles: [],
  };
}

function cloneDoc(doc) {
  return structuredClone(doc);
}

function findTrack(doc, trackId) {
  const track = (doc.tracks || []).find(t => t.id === trackId);
  if (!track) {
    throw createNativeError({
      code: ERROR_CODES.NOT_FOUND,
      message: `Track "${trackId}" not found`,
      stage: 'edit-engine',
    });
  }
  return track;
}

function assertUnlocked(track) {
  if (track.locked) {
    throw createNativeError({
      code: ERROR_CODES.CONFLICT,
      message: `Track "${track.id}" is locked`,
      stage: 'edit-engine',
      details: { trackId: track.id },
    });
  }
}

function findClipIndex(track, clipId) {
  const idx = (track.clips || []).findIndex(c => c.id === clipId);
  if (idx === -1) {
    throw createNativeError({
      code: ERROR_CODES.NOT_FOUND,
      message: `Clip "${clipId}" not found on track "${track.id}"`,
      stage: 'edit-engine',
    });
  }
  return idx;
}

function assertNoOverlap(track, candidateClip, ignoreClipId = null) {
  const start = candidateClip.at;
  const end = candidateClip.at + candidateClip.duration;
  for (const existing of track.clips || []) {
    if (ignoreClipId && existing.id === ignoreClipId) continue;
    const eStart = existing.at;
    const eEnd = existing.at + existing.duration;
    if (start < eEnd && end > eStart) {
      throw createNativeError({
        code: ERROR_CODES.CONFLICT,
        message: `Clip "${candidateClip.id}" overlaps with "${existing.id}" on track "${track.id}"`,
        stage: 'edit-engine',
        details: { trackId: track.id, clipId: candidateClip.id, conflictClipId: existing.id },
      });
    }
  }
}

function applySingleOp(doc, op, changedIds) {
  switch (op.type) {
    case 'setTrackLock': {
      const track = findTrack(doc, op.trackId);
      track.locked = Boolean(op.locked);
      changedIds.add(`track:${track.id}`);
      return `lock:${track.id}=${track.locked}`;
    }
    case 'insertClip': {
      const track = findTrack(doc, op.trackId);
      assertUnlocked(track);
      if ((track.clips || []).some(c => c.id === op.clip.id)) {
        throw createNativeError({ code: ERROR_CODES.CONFLICT, message: `Duplicate clip id "${op.clip.id}"`, stage: 'edit-engine' });
      }
      if (op.clip.at < 0 || op.clip.duration <= 0) {
        throw createNativeError({ code: ERROR_CODES.INVALID_INPUT, message: 'Clip bounds invalid', stage: 'edit-engine' });
      }
      assertNoOverlap(track, op.clip);
      track.clips.push(structuredClone(op.clip));
      track.clips.sort((a, b) => a.at - b.at);
      changedIds.add(`clip:${op.clip.id}`);
      return `insert:${op.clip.id}`;
    }
    case 'deleteClip': {
      const track = findTrack(doc, op.trackId);
      assertUnlocked(track);
      const idx = findClipIndex(track, op.clipId);
      track.clips.splice(idx, 1);
      changedIds.add(`clip:${op.clipId}`);
      return `delete:${op.clipId}`;
    }
    case 'moveClip': {
      const srcTrack = findTrack(doc, op.trackId);
      assertUnlocked(srcTrack);
      const idx = findClipIndex(srcTrack, op.clipId);
      const clip = structuredClone(srcTrack.clips[idx]);
      if (op.at < 0) {
        throw createNativeError({ code: ERROR_CODES.INVALID_INPUT, message: 'Clip at must be >= 0', stage: 'edit-engine' });
      }
      clip.at = op.at;
      const dstTrack = op.targetTrackId ? findTrack(doc, op.targetTrackId) : srcTrack;
      assertUnlocked(dstTrack);
      assertNoOverlap(dstTrack, clip, clip.id);
      srcTrack.clips.splice(idx, 1);
      dstTrack.clips.push(clip);
      dstTrack.clips.sort((a, b) => a.at - b.at);
      changedIds.add(`clip:${clip.id}`);
      return `move:${clip.id}@${op.at}`;
    }
    case 'trimClip': {
      const track = findTrack(doc, op.trackId);
      assertUnlocked(track);
      const idx = findClipIndex(track, op.clipId);
      const clip = structuredClone(track.clips[idx]);
      if (op.in !== undefined) clip.in = op.in;
      if (op.at !== undefined) clip.at = op.at;
      clip.duration = op.duration;
      if (clip.at < 0 || clip.duration <= 0) {
        throw createNativeError({ code: ERROR_CODES.INVALID_INPUT, message: 'Invalid trim bounds', stage: 'edit-engine' });
      }
      assertNoOverlap(track, clip, clip.id);
      track.clips[idx] = clip;
      changedIds.add(`clip:${clip.id}`);
      return `trim:${clip.id}`;
    }
    case 'splitClip': {
      const track = findTrack(doc, op.trackId);
      assertUnlocked(track);
      const idx = findClipIndex(track, op.clipId);
      const clip = track.clips[idx];
      if (op.splitAt <= clip.at || op.splitAt >= clip.at + clip.duration) {
        throw createNativeError({
          code: ERROR_CODES.INVALID_INPUT,
          message: `splitAt ${op.splitAt} must lie strictly inside clip [${clip.at}, ${clip.at + clip.duration})`,
          stage: 'edit-engine',
        });
      }
      const leftDur = op.splitAt - clip.at;
      const rightDur = clip.duration - leftDur;
      const rightId = op.newClipId || `${clip.id}-part2`;
      const rightClip = {
        ...structuredClone(clip),
        id: rightId,
        at: op.splitAt,
        in: (clip.in ?? 0) + leftDur,
        duration: rightDur,
      };
      clip.duration = leftDur;
      track.clips.splice(idx + 1, 0, rightClip);
      changedIds.add(`clip:${clip.id}`);
      changedIds.add(`clip:${rightId}`);
      return `split:${clip.id}->${rightId}`;
    }
    case 'replaceAsset': {
      const track = findTrack(doc, op.trackId);
      assertUnlocked(track);
      const idx = findClipIndex(track, op.clipId);
      track.clips[idx].assetId = op.assetId;
      if (op.assetRevision !== undefined) track.clips[idx].assetRevision = op.assetRevision;
      if (op.label !== undefined) track.clips[idx].label = op.label;
      changedIds.add(`clip:${op.clipId}`);
      return `replace:${op.clipId}`;
    }
    case 'setTransform': {
      const track = findTrack(doc, op.trackId);
      assertUnlocked(track);
      const idx = findClipIndex(track, op.clipId);
      track.clips[idx].transform = { ...(track.clips[idx].transform || {}), ...op.transform };
      changedIds.add(`clip:${op.clipId}`);
      return `transform:${op.clipId}`;
    }
    case 'setKeyframe': {
      const track = findTrack(doc, op.trackId);
      assertUnlocked(track);
      const idx = findClipIndex(track, op.clipId);
      const kfs = track.clips[idx].keyframes || [];
      const existing = kfs.findIndex(k => k.id === op.keyframe.id);
      if (existing === -1) kfs.push(structuredClone(op.keyframe));
      else kfs[existing] = structuredClone(op.keyframe);
      track.clips[idx].keyframes = kfs;
      changedIds.add(`clip:${op.clipId}`);
      return `keyframe:${op.clipId}`;
    }
    case 'setVolume': {
      const track = findTrack(doc, op.trackId);
      assertUnlocked(track);
      const idx = findClipIndex(track, op.clipId);
      track.clips[idx].volume = op.volume;
      changedIds.add(`clip:${op.clipId}`);
      return `volume:${op.clipId}`;
    }
    case 'setTransition': {
      const track = findTrack(doc, op.trackId);
      assertUnlocked(track);
      const idx = findClipIndex(track, op.clipId);
      if (op.edge === 'out') track.clips[idx].transitionOut = op.transition ? structuredClone(op.transition) : undefined;
      else track.clips[idx].transitionIn = op.transition ? structuredClone(op.transition) : undefined;
      changedIds.add(`clip:${op.clipId}`);
      return `transition:${op.clipId}:${op.edge}`;
    }
    case 'setSubtitle': {
      const list = doc.subtitles || (doc.subtitles = []);
      const idx = list.findIndex(s => s.id === op.subtitle.id);
      if (op.remove) {
        if (idx !== -1) list.splice(idx, 1);
      } else if (idx === -1) {
        list.push(structuredClone(op.subtitle));
      } else {
        list[idx] = structuredClone(op.subtitle);
      }
      list.sort((a, b) => a.at - b.at);
      changedIds.add(`subtitle:${op.subtitle.id}`);
      return `subtitle:${op.subtitle.id}`;
    }
    default:
      throw createNativeError({
        code: ERROR_CODES.INVALID_INPUT,
        message: `Unsupported edit operation "${op?.type}"`,
        stage: 'edit-engine',
      });
  }
}

export function applyEditOps(document, ops = []) {
  const next = cloneDoc(document);
  const changedIds = new Set();
  const summaries = [];
  for (const op of ops) {
    summaries.push(applySingleOp(next, op, changedIds));
  }
  const validated = WorkDocumentSchema.parse(next);
  return {
    document: validated,
    changedObjectIds: [...changedIds],
    summary: summaries.join(', '),
  };
}

function indexClips(doc) {
  const map = new Map();
  for (const track of doc.tracks || []) {
    for (const clip of track.clips || []) {
      map.set(`clip:${clip.id}`, { trackId: track.id, clip });
    }
  }
  return map;
}

function indexSubtitles(doc) {
  const map = new Map();
  for (const sub of doc.subtitles || []) {
    map.set(`subtitle:${sub.id}`, sub);
  }
  return map;
}

export function diffDocuments(baseDoc, targetDoc) {
  const added = [];
  const removed = [];
  const modified = [];

  if (JSON.stringify(baseDoc.stage) !== JSON.stringify(targetDoc.stage)) {
    modified.push({ objectId: 'stage', base: baseDoc.stage, target: targetDoc.stage });
  }

  const baseClips = indexClips(baseDoc);
  const targetClips = indexClips(targetDoc);
  for (const [id, item] of targetClips) {
    if (!baseClips.has(id)) added.push({ objectId: id, value: item });
    else if (JSON.stringify(baseClips.get(id)) !== JSON.stringify(item)) {
      modified.push({ objectId: id, base: baseClips.get(id), target: item });
    }
  }
  for (const [id, item] of baseClips) {
    if (!targetClips.has(id)) removed.push({ objectId: id, value: item });
  }

  const baseSubs = indexSubtitles(baseDoc);
  const targetSubs = indexSubtitles(targetDoc);
  for (const [id, item] of targetSubs) {
    if (!baseSubs.has(id)) added.push({ objectId: id, value: item });
    else if (JSON.stringify(baseSubs.get(id)) !== JSON.stringify(item)) {
      modified.push({ objectId: id, base: baseSubs.get(id), target: item });
    }
  }
  for (const [id, item] of baseSubs) {
    if (!targetSubs.has(id)) removed.push({ objectId: id, value: item });
  }

  const changedIds = new Set([
    ...added.map(x => x.objectId),
    ...removed.map(x => x.objectId),
    ...modified.map(x => x.objectId),
  ]);

  return {
    added,
    removed,
    modified,
    changedObjectIds: [...changedIds],
    hasChanges: changedIds.size > 0,
  };
}

export function mergeCandidate({ baseDoc, headDoc, candidateDoc, candidateOps = [] }) {
  if (JSON.stringify(baseDoc) === JSON.stringify(headDoc)) {
    return { ok: true, mergedDocument: cloneDoc(candidateDoc), fastForward: true };
  }
  const headDiff = diffDocuments(baseDoc, headDoc);
  const candDiff = diffDocuments(baseDoc, candidateDoc);

  if (headDiff.changedObjectIds.includes('stage') || candDiff.changedObjectIds.includes('stage')) {
    return {
      ok: false,
      code: ERROR_CODES.CONFLICT,
      conflicts: [{ objectId: 'stage', reason: 'Global stage change requires manual review' }],
    };
  }

  const headSet = new Set(headDiff.changedObjectIds);
  const overlapping = candDiff.changedObjectIds.filter(id => headSet.has(id));
  if (overlapping.length > 0) {
    return {
      ok: false,
      code: ERROR_CODES.CONFLICT,
      conflicts: overlapping.map(id => ({ objectId: id, reason: 'Modified by both branch head and candidate' })),
    };
  }

  if (candidateOps.length > 0) {
    try {
      const replayed = applyEditOps(headDoc, candidateOps);
      return { ok: true, mergedDocument: replayed.document, fastForward: false };
    } catch (err) {
      return {
        ok: false,
        code: ERROR_CODES.CONFLICT,
        conflicts: [{ objectId: 'timeline', reason: err.message }],
      };
    }
  }

  return {
    ok: false,
    code: ERROR_CODES.CONFLICT,
    conflicts: [{ objectId: 'timeline', reason: 'Cannot replay candidate without structured ops' }],
  };
}
