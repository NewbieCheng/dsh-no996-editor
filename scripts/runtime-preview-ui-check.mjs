import assert from 'node:assert/strict';
import { execFile as execFileCallback } from 'node:child_process';
import { promisify } from 'node:util';
const execFile = promisify(execFileCallback);
import fs, { existsSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { filmHtml, readFilmFile } from '../vendor/film-doc.mjs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { createCharacterTheaterProject, createTimelineDemoProject } from '../src/film/runtime-timeline.mjs';
import { chromium } from 'playwright-core';
import { createBlankOfficialProject } from '../src/official/official-templates.mjs';
import { resolveOfficialShell } from '../src/official/official-shell.mjs';
import { createOfficialEventHub } from '../src/official/official-event-hub.mjs';
import { attachOfficialEventStream } from '../src/official/official-event-stream.mjs';
import { startStudioProxy } from '../src/studio/studio-proxy.mjs';
import { createRuntimePreview, createRuntimePreviewTool } from '../src/studio/runtime-preview.mjs';

// A 12s mono tone, used only in the temporary browser project.
function toneWav() {
  const rate = 16000, samples = rate * 12;
  const data = Buffer.alloc(44 + samples * 2);
  data.write('RIFF', 0); data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) data.writeInt16LE(Math.round(3000 * Math.sin(2 * Math.PI * 440 * i / rate)), 44 + i * 2);
  return data;
}

const tmp = await mkdtemp(join(tmpdir(), 'no996-runtime-browser-'));
process.env.OPENFILM_HOME = join(tmp, 'openfilm');
process.env.OPENFILM_SHARED_HOME = process.env.OPENFILM_HOME;
process.env.NO996_OPENFILM_EDITOR_PORT = '0';
process.env.OPENFILM_NO_STATS = '1';
process.env.OPENFILM_NO_UPDATE_CHECK = '1';
// The temporary upstream watch tree hits a libuv assertion on Windows. This UI test
// exercises real SSE/RPC, not filesystem watcher delivery. Do not patch production.
const watch = fs.watch;
if (process.platform === 'win32') {
  fs.watch = () => Object.assign(new EventEmitter(), { close() {}, ref() { return this; }, unref() { return this; } });
  syncBuiltinESMExports();
}
const hub = createOfficialEventHub();
let upstream, proxy, browser;
try {
  const { startStudio } = await import('openfilm/server');
  upstream = await startStudio({ port: 0, advertise: false, stays: true, openBrowser: () => {}, editorDir: process.env.NO996_TIMELINE_TEST_SHELL ? resolve(process.env.NO996_TIMELINE_TEST_SHELL) : await resolveOfficialShell() });
  const projects = new Map();
  const verifyProject = async id => { if (!projects.has(id)) throw new Error('Unknown test project'); return projects.get(id); };
  const preview = createRuntimePreview({ root: join(tmp, 'states'), verifyProject, canWrite: async () => {},
    onCommit: (id, revision) => hub.publish(id, { type: 'runtime_revision', revision }, { replay: false }) });
  let character;
  const editor = 'http://127.0.0.1:' + upstream.port;
  proxy = await startStudioProxy({ upstream: { origin: editor, filmOrigin: upstream.pagesOrigin, pluginOrigin: upstream.pluginOrigin, port: upstream.port, key: upstream.key },
    authenticateBrowser: () => true, webOrigin: 'http://127.0.0.1:47821', officialShell: true,
    authorizeOfficialProject: async (_request, id) => projects.has(id),
    attachOfficialEvents: async ({ projectId, res }) => attachOfficialEventStream({ hub, projectId, response: res }),
    officialRpc: async (channel, payload, { proxy: current } = {}) => {
      if (channel === 'runtime:character-create') {
        assert(Buffer.isBuffer(payload.bytes));
        character = await createCharacterTheaterProject({ bytes: payload.bytes, allowLocalRenderer: true,
          parentDir: join(tmp, 'projects'), async createProject(path) {
            const file = join(path, 'film.html');
            const original = await readFile(file, 'utf8');
            const { value } = readFilmFile(original);
            value.tracks.push({ id: 'audio', clips: [{ id: 'tone', src: 'tone.wav', at: 0, time: [0, 3] }] });
            await writeFile(join(path, 'tone.wav'), toneWav(), { flag: 'wx' });
            await writeFile(file, filmHtml(value, original));
            return current.createProject(path);
          },
        });
        projects.set(character.projectId, character);
        return { projectId: character.projectId };
      }
      if (channel === 'runtime:read') return preview.read(payload.projectId);
      if (channel === 'runtime:edit') return preview.edit(payload.projectId, payload.operation);
      if (channel === 'runtime:demo-create') return payload === 'timeline' ? openTimeline(current) : open(current, true);
      if (channel === 'auth:status') return { loggedIn: true, guest: true, configured: true };
      if (channel === 'environment:check') return { ready: true, ok: true };
      if (channel === 'template:list') return { templates: [], prefs: { onboarded: true }, localTemplates: [] };
      if (channel === 'chat:load') return { sessions: [], turns: [] };
      if (channel === 'agent:models') return [];
      if (channel === 'skills:list') return { openfilm: [], own: { agent: 'deepseek', filtered: false, skills: [] }, mine: '' };
      return {};
    },
  });
  async function open(current, runtime) {
    const result = await createBlankOfficialProject({ ratio: '16:9', parentDir: join(tmp, 'projects'),
      namePrefix: runtime ? '运行时演示-' : '普通项目-', createProject: target => current.createProject(target) });
    projects.set(result.projectId, result);
    if (runtime) await preview.initialize(result.projectId);
    return { projectId: result.projectId };
  }
  async function openTimeline(current) {
    const result = await createTimelineDemoProject({ parentDir: join(tmp, 'projects'), async createProject(path) {
      const file = join(path, 'film.html');
      const original = await readFile(file, 'utf8');
      const { value } = readFilmFile(original);
      value.tracks.push({ id: 'audio', clips: [{ id: 'tone', src: 'tone.wav', at: 0, time: [0, 12] }] });
      await writeFile(join(path, 'tone.wav'), toneWav(), { flag: 'wx' });
      await writeFile(file, filmHtml(value, original));
      return current.createProject(path);
    } });
    projects.set(result.projectId, result);
    return { projectId: result.projectId };
  }
  const regular = await open(proxy, false);
  const timeline = await openTimeline(proxy);
  const demo = await open(proxy, true);
  const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
  await page.addInitScript(() => {
    const calls = window.__no996Audio = [];
    const streamPlay = HTMLMediaElement.prototype.play;
    const streamPause = HTMLMediaElement.prototype.pause;
    function trackTone(element) { return (element.currentSrc || element.src).includes('/tone.wav'); }
    HTMLMediaElement.prototype.play = function (...args) {
      const result = streamPlay.apply(this, args);
      if (trackTone(this)) result.then(() => calls.push(['start', this.currentTime]), () => {});
      return result;
    };
    HTMLMediaElement.prototype.pause = function (...args) {
      if (trackTone(this) && !this.paused) calls.push(['stop']);
      return streamPause.apply(this, args);
    };
    const start = AudioBufferSourceNode.prototype.start;
    const stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const result = start.apply(this, args);
      if (this.buffer?.duration === 12) calls.push(['start', args[1] ?? 0]);
      return result;
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      const result = stop.apply(this, args);
      if (this.buffer?.duration === 12) calls.push(['stop']);
      return result;
    };
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const go = id => page.goto(proxy.editorOrigin + '/projects/' + id);
  await go(demo.projectId);
  const stage = page.locator('[data-no996-live-stage]');
  await stage.waitFor({ timeout: 25000 });
  const title = stage.locator('[data-live-title]');
  assert.equal(await title.textContent(), '文字实验室');
  const agent = { ...projects.get(demo.projectId), conversation: 'smoke' };
  const tool = createRuntimePreviewTool({ preview, projectOf: seen => seen === agent ? agent : null });
  await tool.execute({ action: 'set_title', revision: 0, title: '需求又改了' }, { agent });
  await stage.locator('[data-live-title]').filter({ hasText: '需求又改了' }).waitFor();
  await tool.execute({ action: 'set_playback_rate', revision: 1, speed: 1.25 }, { agent });
  await stage.getByText(/9.60 s/).waitFor();
  await tool.execute({ action: 'set_caption', revision: 2, caption: { start: 1, end: 2, text: '字幕测试' } }, { agent });
  await stage.locator('[data-live-frame="3"]').waitFor();
  await stage.locator('input[type=range]').fill('1.5');
  await stage.locator('[data-live-caption]').filter({ hasText: '字幕测试' }).waitFor();
  await stage.locator('input[type=range]').fill('2.5');
  assert.equal(await stage.locator('[data-live-caption]').count(), 0);
  await page.reload();
  await stage.locator('[data-live-title]').filter({ hasText: '需求又改了' }).waitFor();
  await go(regular.projectId);
  await stage.waitFor({ state: 'detached' });
  await go(timeline.projectId);
  await page.locator('[data-block-id^="motion-study#"]').waitFor({ timeout: 15000 }).catch(async error => {
    console.error('Timeline browser state:', JSON.stringify(await page.evaluate(() => ({
      text: document.body.innerText.slice(0, 2000),
      blocks: [...document.querySelectorAll('[data-block-id]')].map(node => node.getAttribute('data-block-id')),
      frames: [...document.querySelectorAll('iframe')].map(node => new URL(node.src, location.href).pathname),
    }))), errors);
    throw error;
  });
  const motion = page.frameLocator('iframe[src*="/film.html"]:not([data-loading])').frameLocator('iframe[src*="motion-study.html"]');
  await motion.getByRole('img', { name: '文字实验室' }).waitFor({ timeout: 15000 });
  await stage.waitFor({ state: 'detached' });
  const block = page.locator('[data-block-id^="motion-study#"]');
  const tone = page.locator('[data-block-id^="tone#"]');
  await tone.waitFor();
  const projectRoot = projects.get(timeline.projectId).path;
  const currentMotion = async () => readFilmFile(await readFile(join(projectRoot, 'film.html'), 'utf8')).doc.tracks.flatMap(track => track.clips).find(clip => clip.id === 'motion-study');
  const waitMotion = async (predicate) => {
    for (let i = 0; i < 50; i++) {
      const clip = await currentMotion();
      if (clip && predicate(clip)) return clip;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.fail('Unexpected persisted clip: ' + JSON.stringify(await currentMotion()));
  };
  const drag = async (x, y, distance) => {
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + distance, y, { steps: 14 }); await page.mouse.up();
  };
  const tour = page.getByRole('button', { name: '跳过', exact: true });
  if (await tour.isVisible()) await tour.click();
  for (const setting of ['magnet', 'snap', 'linkage']) {
    const enabled = page.locator('[data-timeline-' + setting + '="1"] button').first();
    if (await enabled.isVisible()) await enabled.click();
  }
  assert.equal(await block.getAttribute('data-can-move'), '1');
  const before = await block.boundingBox();
  const px = before.width / 12;
  await drag(before.x + Math.min(60, before.width / 4), before.y + before.height / 2, 3 * px);
  await waitMotion(clip => Math.abs(clip.at - 3) < 0.15);
  await block.click();
  const handle = await block.locator('[data-trim="start"]').boundingBox();
  assert.ok(handle, 'Missing left trim handle');
  await drag(handle.x + handle.width / 2, handle.y + handle.height / 2, 2 * px);
  await waitMotion(clip => Math.abs(clip.time[0] - 2) < 0.15 && Math.abs(clip.at - 5) < 0.2);
  await page.reload();
  await block.waitFor();
  await tone.waitFor();
  await waitMotion(clip => Math.abs(clip.time[0] - 2) < 0.15);
  const ruler = page.locator('[data-timeline] [role="slider"][data-zoom-layer="content"]');
  const clock = motion.locator('#clock');
  const edited = await currentMotion();
  const audioClip = readFilmFile(await readFile(join(projectRoot, 'film.html'), 'utf8')).doc.tracks.flatMap(track => track.clips).find(clip => clip.id === 'tone');
  assert.equal(audioClip?.at ?? 0, 0, 'Independent audio must remain at zero');
  assert.deepEqual(audioClip?.time, [0, 12]);
  const seek = async sec => {
    const box = await ruler.boundingBox();
    const clipBox = await block.boundingBox();
    const scale = clipBox.width / (edited.time[1] - edited.time[0]);
    await page.mouse.click(box.x + sec * scale, box.y + box.height / 2);
    const filmTime = Number(await ruler.getAttribute('aria-valuenow')) / 1000;
    assert.ok(Math.abs(sec - filmTime) < 0.18, 'Unexpected seek: ' + filmTime);
    const source = filmTime - edited.at + edited.time[0];
    await clock.filter({ hasText: source.toFixed(2) + 's /' }).waitFor({ timeout: 6000 });
    return filmTime;
  };
  const where = await seek(6);
  const play = page.getByRole('button', { name: /^(播放|Play)$/ });
  const pause = page.getByRole('button', { name: /^(暂停|Pause)$/ });
  await play.click();
  await page.waitForFunction(at => window.__no996Audio.some(([action, offset]) => action === 'start' && Math.abs(offset - at) < 0.3), where, { timeout: 8000 }).catch(async error => {
    console.error('Audio scheduling', where, await page.evaluate(() => window.__no996Audio), await ruler.getAttribute('aria-valuenow'));
    throw error;
  });
  await page.waitForFunction(at => Number(document.querySelector('[data-timeline] [role="slider"][data-zoom-layer="content"]').getAttribute('aria-valuenow')) / 1000 > at + 0.3, where);
  const beforePause = await page.evaluate(() => window.__no996Audio.length);
  await pause.click();
  await page.waitForFunction(index => window.__no996Audio.slice(index).some(([action]) => action === 'stop'), beforePause);
  await seek(8);
  console.log('Native Chromium timeline: motion + independent audio, drag, trim, reopen, source-time seek, audio scheduling and pause.');
  if (process.env.NO996_CHARACTER_SAMPLE) {
    await page.goto(proxy.editorOrigin + '/');
    await page.getByRole('button', { name: /新建/ }).first().click({ timeout: 10000 }).catch(async error => {
      console.error((await page.locator('body').innerText()).slice(0, 2200)); throw error;
    });
    const dialog = page.locator('[data-no996-template-start]');
    await dialog.getByRole('button', { name: '打开已有项目' }).click({ timeout: 10000 });
    assert.equal(await dialog.getByText('字符剧场 · 本机验证').count(), 0);
    assert.equal(await dialog.locator('[data-no996-runtime-create]').count(), 0);
    const upload = bytes => page.request.post(proxy.editorOrigin + '/__dsh/official-rpc', { headers: { 'content-type': 'application/vnd.no996.motion-runtime', origin: proxy.editorOrigin }, data: bytes });
    const unreviewed = await upload(Buffer.from('fixture'));
    assert.match(await unreviewed.text(), /MOTION_RUNTIME_UNREVIEWED/);
    assert.equal(character, undefined);
    const accepted = await upload(await readFile(process.env.NO996_CHARACTER_SAMPLE));
    assert.equal(accepted.status(), 200);
    assert(character);
    await page.goto(proxy.editorOrigin + '/projects/' + character.projectId);
    const sampleErrors = [];
    page.on('console', message => { if (message.type() === 'error') sampleErrors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400 && new URL(response.url()).pathname.includes('character-theater')) sampleErrors.push([response.status(), new URL(response.url()).pathname]); });
    await page.locator('[data-timeline]').waitFor({ timeout: 12000 }).catch(async error => {
      console.error('Character editor:', (await page.locator('body').innerText()).slice(0, 1400), sampleErrors.slice(-10));
      throw error;
    });
    await page.locator('[data-block-id]').first().waitFor({ timeout: 10000 }).catch(async error => {
      console.error('Viewer details:', await page.locator('details').allTextContents());
      console.error((await page.locator('body').innerText()).slice(0, 1400), sampleErrors.slice(-15));
      console.error(await Promise.all(page.frames().filter(f => f.url().includes('character-theater')).map(f => f.evaluate(() => [document.title, typeof window.film]).catch(() => null))));
      throw error;
    });
    assert.equal(await page.locator('[data-block-id^="host#"]').count(), 1);
    const iframe = page.frameLocator('iframe[src*="/film.html"]:not([data-loading])').frameLocator('iframe[src*="character-theater/host.html"]');
    const hud = iframe.locator('#c2');
    const samplePixels = async title => hud.evaluate(async (canvas, text) => {
      if (!window.film) throw new Error('Missing film API: ' + document.title);
      await window.film.ready;
      await window.film.frame(0.35);
      const actual = window.__mtInputs.copy['copy-5eb9b2ee45ae'];
      if (actual !== text) throw new Error('Unexpected title at renderer: ' + actual);
      const context = canvas.getContext('2d');
      return context.getImageData(360, 180, 1200, 340).data.reduce((total, byte, index) => (Math.imul(total, 16777619) ^ byte ^ index) >>> 0, 2166136261);
    }, title);
    const beforeTitle = await samplePixels('随便做点什么');
    const filmPath = join(character.path, 'film.html');
    const input = page.getByRole('textbox', { name: '动效主标题' });
    const save = page.getByRole('button', { name: '保存标题' });
    await input.fill('老板又改需求了');
    assert.equal(await save.isDisabled(), true);
    await input.fill('需求又改了');
    await save.click();
    await iframe.locator('#motion-title').filter({ hasText: '需求又改了' }).waitFor({ state: 'attached' });
    assert.match(await readFile(filmPath, 'utf8'), /需求又改了/);
    assert.notEqual(await samplePixels('需求又改了'), beforeTitle);
    await page.reload();
    await page.locator('[data-block-id^="host#"]').waitFor({ timeout: 20000 });
    const afterTitle = await samplePixels('需求又改了');
    assert.notEqual(beforeTitle, afterTitle, 'same frame must change pixels when the original renderer receives a new title');
    console.log('Real character theater: consent and digest checks, live title redraw and reopen.');
    if (process.env.NO996_CHARACTER_EXPORT === '1') {
      const endpoint = '/api/plugins/film/projects/' + character.projectId + '/exports';
      const queued = await page.evaluate(async endpoint => {
        const result = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jobs: [
          { kind: 'video', codec: 'h264', audio: true, range: [0, 2], shortEdge: 360, fps: 12, workers: 1, name: 'character-test' },
        ] }) });
        if (!result.ok) throw new Error(await result.text());
        return (await result.json()).exports[0];
      }, endpoint);
      let job = queued;
      for (const deadline = Date.now() + 120000; Date.now() < deadline && !['done', 'failed', 'cancelled'].includes(job.status);) {
        await new Promise(resolve => setTimeout(resolve, 750));
        job = await page.evaluate(async ({ endpoint, id }) => {
          const result = await fetch(endpoint + '?view=queue', { cache: 'no-store' });
          return (await result.json()).exports.find(job => job.id === id);
        }, { endpoint, id: queued.id });
        assert(job, 'export should stay in the native queue');
      }
      assert.equal(job.status, 'done', JSON.stringify(job));
      const files = job.outputs.filter(name => name.endsWith('.mp4'));
      assert.equal(files.length, 1, JSON.stringify(job));
      const mp4 = resolve(files[0]);
      assert(mp4.startsWith(resolve(tmp) + sep), 'export must stay in the isolated test folder');
      const probe = await execFile('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', mp4]);
      const { streams, format } = JSON.parse(probe.stdout);
      assert(streams.some(stream => stream.codec_type === 'video' && stream.codec_name === 'h264' && stream.height === 360));
      assert(streams.some(stream => stream.codec_type === 'audio' && Number(stream.duration) >= 1.9));
      assert(Math.abs(Number(format.duration) - 2) < 0.15);
      const audio = await execFile('ffmpeg', ['-v', 'info', '-i', mp4, '-vn', '-af', 'volumedetect', '-f', 'null', '-']);
      const peak = /max_volume: (-?[0-9.]+) dB/.exec(audio.stderr);
      assert(peak && Number(peak[1]) > -30, audio.stderr);
      const frames = await execFile('ffmpeg', ['-v', 'error', '-i', mp4, '-an', '-f', 'framemd5', '-']);
      const hashes = frames.stdout.split('\n').filter(line => /^0,/.test(line)).map(line => line.split(',').at(-1).trim());
      assert(hashes.length >= 20 && new Set(hashes).size > 5, 'exported video must animate');
      console.log('Native MP4 export: ' + format.duration + 's, H.264 360p, changing image, audible audio peak ' + peak[1] + ' dB.');
    }
  }
  assert.deepEqual(errors, []);
  console.log('Isolated Chromium: runtime project, simulated agent → SSE → SVG, speed, timed caption, reload and ordinary project verified.');
} finally {
  await browser?.close();
  hub.close();
  await proxy?.close();
  await upstream?.close();
  fs.watch = watch;
  syncBuiltinESMExports();
  await rm(tmp, { recursive: true, force: true, maxRetries: 6, retryDelay: 125 });
}
