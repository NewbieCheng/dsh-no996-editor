import { spawn, execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createNativeError, ERROR_CODES } from '../../contracts/errors.mjs';
import { formatTimecode, ticksToSeconds, TICKS_PER_SECOND } from '../../domain/edit/edit-engine.mjs';
import { assertInsideRoot } from '../../domain/projects/project-store.mjs';

const require = createRequire(import.meta.url);

function resolveBinaries() {
  let ffmpeg = null;
  let ffprobe = null;
  try { ffmpeg = require('ffmpeg-static'); } catch { /* optional */ }
  try {
    const fp = require('ffprobe-static');
    ffprobe = fp?.path ?? fp ?? null;
  } catch { /* optional */ }
  return { ffmpeg, ffprobe };
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatSrtTime(seconds) {
  const msTotal = Math.max(0, Math.round(seconds * 1000));
  const ms = msTotal % 1000;
  const sTotal = Math.floor(msTotal / 1000);
  const s = sTotal % 60;
  const mTotal = Math.floor(sTotal / 60);
  const m = mTotal % 60;
  const h = Math.floor(mTotal / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function escapeFilterPath(p) {
  return String(p).replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

export function createMediaAdapter() {
  const jobs = new Map();
  let cachedProbe = null;

  async function probe({ force = false } = {}) {
    if (cachedProbe && !force) return cachedProbe;
    const { ffmpeg, ffprobe } = resolveBinaries();
    let kernelVersion = 'unknown';
    let encodersAvailable = false;
    try {
      kernelVersion = require('openfilm/package.json').version;
      await import('openfilm/kernel/encoders');
      encodersAvailable = true;
    } catch { /* degraded */ }

    cachedProbe = {
      kernelVersion,
      encodersAvailable,
      ffmpegAvailable: Boolean(ffmpeg && existsSync(ffmpeg)),
      ffprobeAvailable: Boolean(ffprobe && existsSync(ffprobe)),
      ffmpegPath: ffmpeg ? 'resolved' : null,
      ffprobePath: ffprobe ? 'resolved' : null,
      checkedAt: new Date().toISOString(),
    };
    return cachedProbe;
  }

  async function compile(workDoc) {
    const tracks = workDoc.tracks || [];
    let maxEnd = 0;
    const segments = [];
    for (const track of tracks) {
      for (const clip of track.clips || []) {
        const end = clip.at + clip.duration;
        if (end > maxEnd) maxEnd = end;
        segments.push({
          trackId: track.id,
          trackKind: track.kind,
          clipId: clip.id,
          assetId: clip.assetId,
          atTicks: clip.at,
          inTicks: clip.in ?? 0,
          durationTicks: clip.duration,
          volume: clip.volume ?? 1,
          transitionIn: clip.transitionIn?.kind ?? null,
          transitionDurationTicks: clip.transitionIn?.durationTicks ?? 0,
        });
      }
    }
    for (const sub of workDoc.subtitles || []) {
      const end = sub.at + sub.duration;
      if (end > maxEnd) maxEnd = end;
    }
    const durationTicks = Math.max(TICKS_PER_SECOND, maxEnd);
    const planHash = createHash('sha256').update(JSON.stringify({
      workId: workDoc.workId,
      stage: workDoc.stage,
      segments,
      subtitles: workDoc.subtitles || [],
    })).digest('hex').slice(0, 16);

    return {
      workId: workDoc.workId,
      stage: workDoc.stage,
      durationTicks,
      durationSec: ticksToSeconds(durationTicks),
      segmentCount: segments.length,
      subtitleCount: (workDoc.subtitles || []).length,
      segments,
      planHash,
    };
  }

  async function seek({ project = null, workDoc, ticks = 0, resolveAssetPath = null }) {
    const safeTicks = Math.max(0, Math.round(Number(ticks) || 0));
    const fps = workDoc.stage?.fps ?? [30, 1];
    const width = workDoc.stage?.width ?? 1080;
    const height = workDoc.stage?.height ?? 1920;
    const activeClips = [];
    let primaryVideoClip = null;

    for (const track of workDoc.tracks || []) {
      for (const clip of track.clips || []) {
        if (safeTicks >= clip.at && safeTicks < clip.at + clip.duration) {
          activeClips.push({ trackId: track.id, kind: track.kind, clipId: clip.id, label: clip.label || clip.assetId });
          if (!primaryVideoClip && track.kind === 'video') {
            primaryVideoClip = clip;
          }
        }
      }
    }
    const activeSubs = (workDoc.subtitles || []).filter(s => safeTicks >= s.at && safeTicks < s.at + s.duration);
    const tc = formatTimecode(safeTicks, fps);

    // Real FFmpeg frame extraction when the active video clip has a registered media file
    if (primaryVideoClip && typeof resolveAssetPath === 'function' && project) {
      const assetPath = resolveAssetPath(primaryVideoClip.assetId);
      const { ffmpeg } = resolveBinaries();
      if (assetPath && ffmpeg && existsSync(ffmpeg)) {
        const offsetSec = Math.max(0, ticksToSeconds((safeTicks - primaryVideoClip.at) + (primaryVideoClip.in ?? 0)));
        try {
          const jpgBuf = execFileSync(ffmpeg, [
            '-ss', offsetSec.toFixed(3),
            '-i', assetPath,
            '-vframes', '1',
            '-vf', `scale=${Math.min(720, width)}:-2`,
            '-f', 'image2pipe',
            '-vcodec', 'mjpeg',
            '-',
          ], { timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] });
          if (Buffer.isBuffer(jpgBuf) && jpgBuf.length > 0) {
            return {
              ticks: safeTicks,
              timecode: tc,
              activeClips,
              activeSubtitles: activeSubs,
              renderMode: 'ffmpeg-frame',
              imageDataUrl: `data:image/jpeg;base64,${jpgBuf.toString('base64')}`,
            };
          }
        } catch { /* fall through to svg-preview */ }
      }
    }

    const clipBadges = activeClips.slice(0, 4).map((c, idx) =>
      `<rect x="40" y="${90 + idx * 54}" width="${Math.max(200, width - 80)}" height="42" rx="8" fill="rgba(255,255,255,0.12)"/>` +
      `<text x="56" y="${117 + idx * 54}" fill="#e4e4e7" font-family="sans-serif" font-size="22">${escapeXml(c.trackId)}: ${escapeXml(c.label)}</text>`).join('');

    const subText = activeSubs.map((s, idx) =>
      `<text x="${Math.round(width / 2)}" y="${height - 110 - idx * 46}" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="34" font-weight="600">${escapeXml(s.text)}</text>`).join('');

    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">`,
      `<rect width="${width}" height="${height}" fill="#121318"/>`,
      `<text x="40" y="54" fill="#a1a1aa" font-family="monospace" font-size="24">${escapeXml(workDoc.title)} · ${escapeXml(tc)}</text>`,
      clipBadges,
      activeClips.length === 0 ? `<text x="${Math.round(width / 2)}" y="${Math.round(height / 2)}" text-anchor="middle" fill="#71717a" font-family="sans-serif" font-size="28">空白帧 (${escapeXml(tc)})</text>` : '',
      subText,
      '</svg>',
    ].join('');

    return {
      ticks: safeTicks,
      timecode: tc,
      activeClips,
      activeSubtitles: activeSubs,
      renderMode: 'svg-preview',
      svgDataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    };
  }

  function buildTimelineFfmpegArgs({
    project,
    workDoc,
    width,
    height,
    fpsVal,
    durationSec,
    resolveAssetPath,
    srtPath,
    includeSubtitlesFilter,
    outPath,
  }) {
    const videoTracks = (workDoc.tracks || []).filter(t => t.kind === 'video' && !t.muted);
    const audioTracks = (workDoc.tracks || []).filter(t => t.kind === 'audio' && !t.muted);
    const videoClips = videoTracks.flatMap(t => t.clips || []).sort((a, b) => a.at - b.at);
    const audioClips = audioTracks.flatMap(t => t.clips || []).sort((a, b) => a.at - b.at);

    const inputs = [];
    const filterParts = [];
    const vLabels = [];
    let sourceClipCount = 0;

    if (videoClips.length === 0) {
      inputs.push('-f', 'lavfi', '-i', `color=c=#111827:s=${width}x${height}:r=${fpsVal}:d=${durationSec}`);
      filterParts.push(`[0:v]format=yuv420p,setsar=1[vconcat]`);
    } else {
      for (let i = 0; i < videoClips.length; i++) {
        const clip = videoClips[i];
        const dur = Math.max(0.2, ticksToSeconds(clip.duration));
        const inSec = Math.max(0, ticksToSeconds(clip.in ?? 0));
        const assetPath = typeof resolveAssetPath === 'function' && project ? resolveAssetPath(clip.assetId) : null;
        const idx = inputs.filter(x => x === '-i').length;
        if (assetPath && existsSync(assetPath)) {
          sourceClipCount += 1;
          inputs.push('-ss', inSec.toFixed(3), '-t', dur.toFixed(3), '-i', assetPath);
          filterParts.push(
            `[${idx}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=#000000,fps=${fpsVal},format=yuv420p,setsar=1[v${i}]`,
          );
        } else {
          inputs.push('-f', 'lavfi', '-i', `color=c=#111827:s=${width}x${height}:r=${fpsVal}:d=${dur.toFixed(3)}`);
          filterParts.push(`[${idx}:v]format=yuv420p,setsar=1[v${i}]`);
        }
        vLabels.push(`[v${i}]`);
      }

      if (vLabels.length === 1) {
        filterParts.push(`${vLabels[0]}copy[vconcat]`);
      } else {
        filterParts.push(`${vLabels.join('')}concat=n=${vLabels.length}:v=1:a=0[vconcat]`);
      }
    }

    let finalVideoLabel = 'vconcat';
    if (includeSubtitlesFilter && srtPath && existsSync(srtPath)) {
      filterParts.push(`[${finalVideoLabel}]subtitles='${escapeFilterPath(srtPath)}'[vsub]`);
      finalVideoLabel = 'vsub';
    }

    // Audio inputs: real audio clips if present, otherwise silent anullsrc (never a 440Hz tone)
    const aLabels = [];
    for (let j = 0; j < audioClips.length; j++) {
      const aClip = audioClips[j];
      const aPath = typeof resolveAssetPath === 'function' && project ? resolveAssetPath(aClip.assetId) : null;
      if (aPath && existsSync(aPath)) {
        sourceClipCount += 1;
        const idx = inputs.filter(x => x === '-i').length;
        const aDur = Math.max(0.2, ticksToSeconds(aClip.duration));
        const aIn = Math.max(0, ticksToSeconds(aClip.in ?? 0));
        const delayMs = Math.max(0, Math.round(ticksToSeconds(aClip.at) * 1000));
        const vol = Number.isFinite(aClip.volume) ? aClip.volume : 1;
        inputs.push('-ss', aIn.toFixed(3), '-t', aDur.toFixed(3), '-i', aPath);
        filterParts.push(`[${idx}:a]aresample=48000,volume=${vol},adelay=${delayMs}|${delayMs}[a${j}]`);
        aLabels.push(`[a${j}]`);
      }
    }

    let finalAudioLabel = 'aout';
    if (aLabels.length === 0) {
      const idx = inputs.filter(x => x === '-i').length;
      inputs.push('-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo:d=${durationSec}`);
      filterParts.push(`[${idx}:a]acopy[${finalAudioLabel}]`);
    } else if (aLabels.length === 1) {
      filterParts.push(`${aLabels[0]}acopy[${finalAudioLabel}]`);
    } else {
      filterParts.push(`${aLabels.join('')}amix=inputs=${aLabels.length}:duration=longest[${finalAudioLabel}]`);
    }

    const args = [
      '-y',
      ...inputs,
      '-filter_complex', filterParts.join(';'),
      '-map', `[${finalVideoLabel}]`,
      '-map', `[${finalAudioLabel}]`,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
      '-c:a', 'aac', '-b:a', '96k',
      '-shortest',
      outPath,
    ];
    return { args, sourceClipCount };
  }

  async function queueExport({ project, workDoc, revision, outputName, resolveAssetPath = null }) {
    const caps = await probe();
    if (!caps.ffmpegAvailable) {
      throw createNativeError({
        code: ERROR_CODES.MEDIA_UNAVAILABLE,
        message: 'FFmpeg is unavailable in this environment',
        retryable: false,
        stage: 'media-export',
      });
    }
    const { ffmpeg, ffprobe } = resolveBinaries();
    const exportsDir = assertInsideRoot(project.rootDir, 'exports');
    await mkdir(exportsDir, { recursive: true });

    const safeBase = String(outputName || `${workDoc.workId}-${revision.slice(0, 8)}`)
      .replace(/[^\w.-]+/g, '_')
      .replace(/\.mp4$/i, '');
    const finalPath = assertInsideRoot(exportsDir, `${safeBase}.mp4`);
    const tmpId = randomUUID().slice(0, 8);
    const tmpPath = assertInsideRoot(exportsDir, `.tmp-${tmpId}-${safeBase}.mp4`);
    const srtPath = (workDoc.subtitles || []).length > 0
      ? assertInsideRoot(exportsDir, `.tmp-${tmpId}.srt`)
      : null;

    if (srtPath) {
      const srtBody = (workDoc.subtitles || []).map((s, idx) => {
        const start = formatSrtTime(ticksToSeconds(s.at));
        const end = formatSrtTime(ticksToSeconds(s.at + s.duration));
        return `${idx + 1}\n${start} --> ${end}\n${s.text}\n`;
      }).join('\n');
      await writeFile(srtPath, srtBody, 'utf8');
    }

    const plan = await compile(workDoc);
    const durationSec = Math.min(60, Math.max(1, Math.round(plan.durationSec * 100) / 100));
    const width = Math.min(1920, Math.max(320, workDoc.stage?.width ?? 1080));
    const height = Math.min(1920, Math.max(240, workDoc.stage?.height ?? 1920));
    const fpsVal = Math.max(1, Math.round((workDoc.stage?.fps?.[0] ?? 30) / (workDoc.stage?.fps?.[1] ?? 1)));

    const built = buildTimelineFfmpegArgs({
      project,
      workDoc,
      width,
      height,
      fpsVal,
      durationSec,
      resolveAssetPath,
      srtPath,
      includeSubtitlesFilter: Boolean(srtPath),
      outPath: tmpPath,
    });

    const jobId = `exp-${randomUUID().slice(0, 10)}`;
    const job = {
      jobId,
      projectId: project.projectId,
      workId: workDoc.workId,
      revision,
      status: 'running',
      progress: 0.1,
      renderMode: 'ffmpeg-timeline',
      sourceClipCount: built.sourceClipCount,
      outputName: `${safeBase}.mp4`,
      outputPath: finalPath,
      tmpPath,
      srtPath,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      verified: false,
      error: null,
      _child: null,
      _cancelled: false,
    };
    jobs.set(jobId, job);

    const runFfmpeg = (args, allowSubtitleRetry) => {
      const child = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      job._child = child;
      let stderrTail = '';
      child.stderr?.on('data', chunk => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-800);
      });

      child.once('error', async (err) => {
        job._child = null;
        await rm(tmpPath, { force: true }).catch(() => {});
        if (srtPath) await rm(srtPath, { force: true }).catch(() => {});
        if (!job._cancelled) {
          job.status = 'failed';
          job.error = err.message;
          job.finishedAt = new Date().toISOString();
        }
      });

      child.once('close', async (code) => {
        job._child = null;
        if (job._cancelled) {
          await rm(tmpPath, { force: true }).catch(() => {});
          if (srtPath) await rm(srtPath, { force: true }).catch(() => {});
          return;
        }
        if (code !== 0 && allowSubtitleRetry && srtPath) {
          const fallbackBuilt = buildTimelineFfmpegArgs({
            project,
            workDoc,
            width,
            height,
            fpsVal,
            durationSec,
            resolveAssetPath,
            srtPath: null,
            includeSubtitlesFilter: false,
            outPath: tmpPath,
          });
          runFfmpeg(fallbackBuilt.args, false);
          return;
        }
        if (srtPath) await rm(srtPath, { force: true }).catch(() => {});
        if (code !== 0) {
          await rm(tmpPath, { force: true }).catch(() => {});
          job.status = 'failed';
          job.error = `FFmpeg exited with code ${code}: ${stderrTail.slice(-200)}`;
          job.finishedAt = new Date().toISOString();
          return;
        }
        try {
          const s = await stat(tmpPath);
          if (s.size <= 0) throw new Error('Exported file is empty');
          if (ffprobe && existsSync(ffprobe)) {
            const out = execFileSync(ffprobe, [
              '-v', 'error', '-show_format', '-show_streams', '-of', 'json', tmpPath,
            ], { encoding: 'utf8', timeout: 10000 });
            const parsed = JSON.parse(out);
            if (!Array.isArray(parsed.streams) || parsed.streams.length === 0) {
              throw new Error('Exported file has no media streams');
            }
          }
          await rename(tmpPath, finalPath);
          job.status = 'completed';
          job.progress = 1;
          job.verified = true;
          job.bytes = s.size;
          job.finishedAt = new Date().toISOString();
        } catch (err) {
          await rm(tmpPath, { force: true }).catch(() => {});
          job.status = 'failed';
          job.error = err.message;
          job.finishedAt = new Date().toISOString();
        }
      });
    };

    runFfmpeg(built.args, Boolean(srtPath));
    return publicJobView(job);
  }

  function publicJobView(job) {
    if (!job) return null;
    return {
      jobId: job.jobId,
      projectId: job.projectId,
      workId: job.workId,
      revision: job.revision,
      status: job.status,
      progress: job.progress,
      renderMode: job.renderMode,
      sourceClipCount: job.sourceClipCount,
      outputName: job.outputName,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      verified: job.verified,
      bytes: job.bytes ?? null,
      error: job.error,
    };
  }

  async function status(jobId) {
    const job = jobs.get(jobId);
    if (!job) {
      throw createNativeError({ code: ERROR_CODES.NOT_FOUND, message: `Export job "${jobId}" not found`, stage: 'media-export' });
    }
    return publicJobView(job);
  }

  async function cancel(jobId) {
    const job = jobs.get(jobId);
    if (!job) {
      throw createNativeError({ code: ERROR_CODES.NOT_FOUND, message: `Export job "${jobId}" not found`, stage: 'media-export' });
    }
    job._cancelled = true;
    if (job._child && !job._child.killed) {
      try { job._child.kill('SIGTERM'); } catch { /* ignore */ }
    }
    await rm(job.tmpPath, { force: true }).catch(() => {});
    if (job.srtPath) await rm(job.srtPath, { force: true }).catch(() => {});
    if (job.status === 'running' || job.status === 'queued') {
      job.status = 'cancelled';
      job.finishedAt = new Date().toISOString();
    }
    return publicJobView(job);
  }

  async function dispose() {
    for (const job of jobs.values()) {
      if (job.status === 'running' || job.status === 'queued') {
        await cancel(job.jobId).catch(() => {});
      }
    }
  }

  return { probe, compile, seek, queueExport, status, cancel, dispose };
}
