import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { loadBuiltInLibraryModule } from '../../src/film/library-presets.mjs';

const require = createRequire(import.meta.url);

async function runProbe() {
  const encodersMod = await import('openfilm/kernel/encoders').catch(() => null);
  const mediaToolsMod = await import('openfilm/kernel/media-tools').catch(() => null);
  const libraryMod = await loadBuiltInLibraryModule();

  let libraryCount = 0;
  let sampleCategories = [];
  if (libraryMod) {
    const idx = libraryMod.libraryIndex();
    libraryCount = Array.isArray(idx?.items) ? idx.items.length : 0;
    sampleCategories = [...new Set((idx?.items ?? []).map(i => i.type || i.category).filter(Boolean))].slice(0, 8);
  }

  let ffmpegPath = null;
  let ffprobePath = null;
  try {
    ffmpegPath = require('ffmpeg-static');
  } catch { /* optional */ }
  try {
    const fp = require('ffprobe-static');
    ffprobePath = fp?.path ?? fp;
  } catch { /* optional */ }

  let exportTest = { attempted: false, ok: false, reason: 'ffmpeg-static or ffprobe-static unavailable' };
  if (ffmpegPath && ffprobePath) {
    const dir = mkdtempSync(join(tmpdir(), 'no996-p3-probe-'));
    const outMp4 = join(dir, 'probe-3s.mp4');
    try {
      execFileSync(ffmpegPath, [
        '-y',
        '-f', 'lavfi', '-i', 'color=c=#18181b:s=640x360:r=30:d=3',
        '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=3',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '96k',
        '-shortest', outMp4,
      ], { stdio: 'pipe', timeout: 25000 });
      const probeJson = execFileSync(ffprobePath, [
        '-v', 'error', '-show_format', '-show_streams', '-of', 'json', outMp4,
      ], { encoding: 'utf8', timeout: 10000 });
      const parsed = JSON.parse(probeJson);
      const stat = statSync(outMp4);
      exportTest = {
        attempted: true,
        ok: stat.size > 1000 && Array.isArray(parsed.streams) && parsed.streams.length >= 2,
        bytes: stat.size,
        durationSec: Number(parsed.format?.duration ?? 0),
        streams: parsed.streams.map(s => s.codec_type),
      };
    } catch (err) {
      exportTest = { attempted: true, ok: false, reason: err.message };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  const report = {
    probe: 'P3-headless-kernel',
    kernelVersion: require('openfilm/package.json').version,
    encodersModuleLoaded: Boolean(encodersMod),
    mediaToolsModuleLoaded: Boolean(mediaToolsMod),
    libraryLoaded: Boolean(libraryMod),
    libraryCount,
    sampleCategories,
    ffmpegAvailable: Boolean(ffmpegPath),
    ffprobeAvailable: Boolean(ffprobePath),
    exportTest,
    passed: Boolean(encodersMod && mediaToolsMod),
  };

  assert.equal(report.passed, true);
  console.log(JSON.stringify(report, null, 2));
}

runProbe().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
