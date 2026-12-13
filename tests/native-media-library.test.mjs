import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createLibraryAdapter } from '../src/engine/library/library-adapter.mjs';
import { createMediaAdapter } from '../src/engine/openfilm/media-adapter.mjs';
import { createRevisionStore } from '../src/host/revisions/revision-store.mjs';
import { createProjectStore } from '../src/domain/projects/project-store.mjs';
import { createEmptyWorkDocument, applyEditOps, TICKS_PER_SECOND } from '../src/domain/edit/edit-engine.mjs';
import { createNativeFixtureRoot } from './native/fixtures/native-fixtures.mjs';

const require = createRequire(import.meta.url);

test('P3/A4: headless library search and media compile/seek', async () => {
  const lib = createLibraryAdapter();
  const res = await lib.search({ limit: 10 });
  assert.equal(res.available, true);
  assert.ok(res.total > 0);

  const media = createMediaAdapter();
  const caps = await media.probe();
  assert.equal(caps.encodersAvailable, true);

  const doc = applyEditOps(createEmptyWorkDocument({ workId: 'w1', title: 'Preview Test' }), [
    {
      type: 'setSubtitle',
      subtitle: { id: 's1', trackId: 'sub1', at: 0, duration: TICKS_PER_SECOND * 2, text: '测试字幕' },
    },
  ]).document;

  const plan = await media.compile(doc);
  assert.equal(plan.subtitleCount, 1);
  assert.ok(plan.planHash);

  const frame = await media.seek({ workDoc: doc, ticks: TICKS_PER_SECOND });
  assert.ok(frame.svgDataUrl.startsWith('data:image/svg+xml'));
  assert.equal(frame.activeSubtitles.length, 1);
});

test('P3/A4: headless export produces verified MP4 and cleans up on cancel', async () => {
  const fx = createNativeFixtureRoot();
  try {
    const media = createMediaAdapter();
    const caps = await media.probe();
    if (!caps.ffmpegAvailable) return;

    const doc = createEmptyWorkDocument({ workId: 'w1', title: 'Export Test', width: 320, height: 240 });
    const job = await media.queueExport({
      project: { projectId: 'p1', rootDir: fx.projectPDir },
      workDoc: doc,
      revision: 'rev-1',
      outputName: 'test-export',
    });
    assert.equal(job.status, 'running');

    let finalJob = job;
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 200));
      finalJob = await media.status(job.jobId);
      if (finalJob.status !== 'running') break;
    }
    assert.equal(finalJob.status, 'completed');
    assert.equal(finalJob.verified, true);
    assert.ok(finalJob.bytes > 1000);

    // Cancel path
    const job2 = await media.queueExport({
      project: { projectId: 'p1', rootDir: fx.projectPDir },
      workDoc: doc,
      revision: 'rev-1',
      outputName: 'test-cancel',
    });
    const cancelled = await media.cancel(job2.jobId);
    assert.equal(cancelled.status, 'cancelled');

    // R05: Real source clip seek (ffmpeg-frame) + real timeline export (ffmpeg-timeline)
    const ffmpeg = require('ffmpeg-static');
    const srcMp4 = join(fx.root, 'source-red.mp4');
    execFileSync(ffmpeg, [
      '-y', '-f', 'lavfi', '-i', 'color=c=#dc2626:s=320x240:r=30:d=2',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', srcMp4,
    ], { stdio: 'pipe', timeout: 15000 });

    const revStore = createRevisionStore();
    const projStore = createProjectStore({
      storageRoot: fx.storageRoot,
      projectsBaseDir: join(fx.root, 'projects'),
      revisionStore: revStore,
    });
    const proj = await projStore.createProject({ name: '真实渲染测试' });
    const asset = await projStore.registerAsset({ projectId: proj.projectId, filePath: srcMp4, label: '红色素材' });
    const fullProj = await projStore.open(proj.projectId);
    const workDoc = applyEditOps(createEmptyWorkDocument({ workId: 'w-real', title: 'Real', width: 320, height: 240 }), [
      {
        type: 'insertClip',
        trackId: 'v1',
        clip: { id: 'c-real', assetId: asset.assetId, kind: 'video', at: 0, in: 0, duration: TICKS_PER_SECOND * 2, volume: 1 },
      },
      {
        type: 'setSubtitle',
        subtitle: { id: 's-real', trackId: 'sub1', at: 0, duration: TICKS_PER_SECOND * 2, text: '真实素材导出' },
      },
    ]).document;

    const realFrame = await media.seek({
      project: fullProj,
      workDoc,
      ticks: TICKS_PER_SECOND / 2,
      resolveAssetPath: (id) => projStore.resolveAssetPath(fullProj, id),
    });
    assert.equal(realFrame.renderMode, 'ffmpeg-frame');
    assert.ok(realFrame.imageDataUrl.startsWith('data:image/jpeg;base64,'));

    const realJob = await media.queueExport({
      project: fullProj,
      workDoc,
      revision: 'rev-real',
      outputName: 'real-timeline',
      resolveAssetPath: (id) => projStore.resolveAssetPath(fullProj, id),
    });
    assert.equal(realJob.renderMode, 'ffmpeg-timeline');
    assert.equal(realJob.sourceClipCount, 1);

    let doneReal = realJob;
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 200));
      doneReal = await media.status(realJob.jobId);
      if (doneReal.status !== 'running') break;
    }
    assert.equal(doneReal.status, 'completed');
    assert.equal(doneReal.verified, true);
    assert.ok(doneReal.bytes > 1000);

    await media.dispose();
  } finally {
    fx.cleanup();
  }
});
