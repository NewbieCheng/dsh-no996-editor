import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { filmHtml, readFilmFile } from '../vendor/film-doc.mjs';
import { FilmPage, folderFiles, launch, listenLocal } from '../.dev/native-v30/plugins/film/lib/host.mjs';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function makeSilentWavBuffer(durationSec = 9, sampleRate = 8000) {
  const numSamples = durationSec * sampleRate;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

async function readVisibleSceneState(filmPage) {
  return filmPage.page.evaluate(() => {
    const frames = Array.from(document.querySelectorAll('body > section > iframe'));
    const visible = frames.filter((f) => {
      const style = getComputedStyle(f);
      return style.visibility === 'visible' && style.display !== 'none' && Number(style.opacity || '1') > 0;
    });
    const active = visible[0] || null;
    const bg = active?.contentDocument?.body ? getComputedStyle(active.contentDocument.body).backgroundColor : null;
    const text = active?.contentDocument?.body ? active.contentDocument.body.innerText.trim() : null;
    const captions = Array.from(document.querySelectorAll('body > section > div, .film-caption, [data-film-caption]'))
      .map((el) => el.textContent?.trim() || '')
      .filter(Boolean)
      .join(' ');
    return {
      visibleCount: visible.length,
      src: active?.getAttribute('src') || null,
      bg,
      text,
      bodyText: document.body.innerText.trim(),
      captions,
    };
  });
}

function makePageClipHtml(color, label) {
  return `<!doctype html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;width:100vw;height:100vh;background:${color};color:#fff;display:grid;place-items:center;font:700 28px sans-serif">
  <div>${label}</div>
  <script>
    window.film = {
      width: 640,
      height: 360,
      duration: 3,
      ready() {},
      frame() {},
    };
  </script>
</body>
</html>`;
}

test('S01: real OpenFilm FilmPage + timeline.mjs renders 9s composite film (1s red, 4s blue + subtitle, 7s green, seek, zero writes)', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'no996-openfilm-s01-'));
  const pagesDir = join(dir, 'pages');
  const captionsDir = join(dir, 'captions');
  const audioDir = join(dir, 'audio');
  mkdirSync(pagesDir, { recursive: true });
  mkdirSync(captionsDir, { recursive: true });
  mkdirSync(audioDir, { recursive: true });

  writeFileSync(join(pagesDir, 'seg1.html'), makePageClipHtml('#dc2626', 'SEG1 RED'), 'utf8');
  writeFileSync(join(pagesDir, 'seg2.html'), makePageClipHtml('#2563eb', 'SEG2 BLUE'), 'utf8');
  writeFileSync(join(pagesDir, 'seg3.html'), makePageClipHtml('#16a34a', 'SEG3 GREEN'), 'utf8');
  writeFileSync(join(captionsDir, 'sub.vtt'), 'WEBVTT\n\n00:00:03.500 --> 00:00:05.500\n第二段字幕测试\n', 'utf8');
  writeFileSync(join(audioDir, 'tone.wav'), makeSilentWavBuffer(9));

  const filmSource = filmHtml({
    stage: { w: 640, h: 360 },
    tracks: [
      {
        clips: [
          { id: 'c1', src: 'pages/seg1.html', at: 0, time: [0, 3] },
          { id: 'c2', src: 'pages/seg2.html', at: 3, time: [0, 3] },
          { id: 'c3', src: 'pages/seg3.html', at: 6, time: [0, 3] },
        ],
      },
      {
        captions: { src: 'captions/sub.vtt' },
        clips: [],
      },
      {
        clips: [
          { id: 'a1', src: 'audio/tone.wav', at: 0, time: [0, 9] },
        ],
      },
    ],
  });
  const filmPath = join(dir, 'film.html');
  writeFileSync(filmPath, filmSource, 'utf8');

  const parsed = readFilmFile(filmSource);
  assert.equal(parsed.problems.length, 0, `film.html parse problems: ${JSON.stringify(parsed.problems)}`);
  const filmHashBefore = sha256(readFileSync(filmPath));

  let writeAttempted = false;
  const handler = folderFiles(dir, {
    headers: { 'access-control-allow-origin': '*' },
  });
  const server = createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      writeAttempted = true;
      res.writeHead(405).end();
      return;
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (handler(req, res, url.pathname, url.searchParams)) return;
    res.writeHead(404).end();
  });

  let origin;
  try {
    const port = await listenLocal(server);
    origin = typeof port === 'string' ? port : `http://127.0.0.1:${port}`;
  } catch (err) {
    rmSync(dir, { recursive: true, force: true });
    t.skip(`Unable to bind local server: ${err?.message || err}`);
    return;
  }

  let browser;
  try {
    browser = await launch();
  } catch (err) {
    await new Promise(r => server.close(r));
    rmSync(dir, { recursive: true, force: true });
    t.skip(`Chromium unavailable for real FilmPage verification: ${err?.message || err}`);
    return;
  }

  let filmPage = null;
  t.after(async () => {
    await filmPage?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await new Promise(r => server.close(r));
    rmSync(dir, { recursive: true, force: true });
  });

  filmPage = await FilmPage.open(browser, origin, 'film.html', {
    size: { w: 640, h: 360 },
    black: true,
    waitMs: 15_000,
    readyMs: 20_000,
  });

  assert.ok(Math.abs((filmPage.meta.duration ?? 0) - 9) < 0.1, `expected 9s duration, got ${filmPage.meta.duration}`);
  assert.ok(Array.isArray(filmPage.meta.sounds) && filmPage.meta.sounds.length >= 1, 'expected audio track in filmPage.meta.sounds');

  // 1s -> Red (#dc2626 -> rgb(220, 38, 38))
  await filmPage.seek(1.0, { preview: true });
  const shot1 = await filmPage.capture();
  assert.ok(shot1.subarray(0, 8).equals(PNG_SIG), 'capture at t=1s must return valid PNG');
  const s1 = await readVisibleSceneState(filmPage);
  assert.equal(s1.bg, 'rgb(220, 38, 38)', `expected red at t=1s, got ${JSON.stringify(s1)}`);
  assert.ok(!s1.bodyText.includes('第二段字幕测试'), 'caption must not appear at t=1s');

  // 4s -> Blue (#2563eb -> rgb(37, 99, 235)) + subtitle visible in DOM
  await filmPage.seek(4.0, { preview: true });
  const shot4 = await filmPage.capture();
  assert.ok(shot4.subarray(0, 8).equals(PNG_SIG), 'capture at t=4s must return valid PNG');
  const s4 = await readVisibleSceneState(filmPage);
  assert.equal(s4.bg, 'rgb(37, 99, 235)', `expected blue at t=4s, got ${JSON.stringify(s4)}`);
  assert.ok(s4.bodyText.includes('第二段字幕测试'), `expected caption at t=4s, got ${JSON.stringify(s4)}`);

  // 7s -> Green (#16a34a -> rgb(22, 163, 74)) + caption hidden
  await filmPage.seek(7.0, { preview: true });
  const shot7 = await filmPage.capture();
  assert.ok(shot7.subarray(0, 8).equals(PNG_SIG), 'capture at t=7s must return valid PNG');
  const s7 = await readVisibleSceneState(filmPage);
  assert.equal(s7.bg, 'rgb(22, 163, 74)', `expected green at t=7s, got ${JSON.stringify(s7)}`);
  assert.ok(!s7.bodyText.includes('第二段字幕测试'), `caption must be hidden at t=7s, got ${JSON.stringify(s7)}`);

  // Backward seek to 1s restores Red deterministically
  await filmPage.seek(1.0, { preview: true });
  const s1Back = await readVisibleSceneState(filmPage);
  assert.equal(s1Back.bg, 'rgb(220, 38, 38)', `expected red after backward seek, got ${JSON.stringify(s1Back)}`);

  await filmPage.close();
  filmPage = null;

  assert.equal(writeAttempted, false, 'playback must be strictly read-only');
  assert.equal(sha256(readFileSync(filmPath)), filmHashBefore, 'film.html must remain unmodified');
});

test('S01: WorkPreviewPane mounts OpenFilm VersionPreview (commit=null) for timeline_render', () => {
  const pane = readFileSync(resolve('packages/openfilm/studio/ui/src/components/WorkPreviewPane.tsx'.replace(/^packages\/openfilm/, '.dev/native-v30/packages/openfilm')), 'utf8');
  assert.ok(pane.includes("usePart('history.preview')"), 'WorkPreviewPane must consume OpenFilm history.preview part');
  assert.ok(pane.includes('commit={null}'), 'WorkPreviewPane must pass commit={null} to VersionPreview');
});
