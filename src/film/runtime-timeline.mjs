import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { adaptLocalCharacterTheater, CHARACTER_EXCERPT_SECONDS, CHARACTER_PAGE, CHARACTER_TITLE_SELECTOR } from './character-theater-archive.mjs';
import { filmHtml, readFilmFile } from '../../vendor/film-doc.mjs';

export const DEMO_DURATION = 12;
export const DEMO_PAGE = 'motion-study.html';
const DEMO_TITLE_SELECTOR = '#motion-title';

// A pure edit for a trusted page source. Keep clip position/trim and unrelated
// overrides intact, and let the same native document drive preview and export.
export function overrideTimelineTitle(source, { clipId, page, selector, maxLength }, title) {
  const fail = code => { throw Object.assign(new Error(code), { code }); };
  if (typeof title !== 'string' || !title.trim() || [...title].length > maxLength || /[\x00-\x1f\x7f]/.test(title)) fail('RUNTIME_TITLE');
  const { value, problems } = readFilmFile(source);
  if (!value || problems.length) fail('RUNTIME_FILM');
  const matches = value.tracks.flatMap(track => (track.clips ?? []).filter(clip => clip.id === clipId).map(clip => ({ track, clip })));
  if (matches.length !== 1 || matches[0].clip.src !== page || matches[0].track.locked) fail('RUNTIME_CLIP');
  const { clip } = matches[0];
  const overrides = clip.overrides ?? [];
  const target = overrides.findIndex(entry => entry.at === selector && (entry.n ?? 1) === 1);
  if (target < 0) clip.overrides = [...overrides, { at: selector, text: title }];
  else clip.overrides = overrides.map((entry, index) => index === target ? { ...entry, text: title } : entry);
  return filmHtml(value, source);
}

export const DEMO_TITLE_TARGET = Object.freeze({ clipId: 'motion-study', page: DEMO_PAGE, selector: DEMO_TITLE_SELECTOR, maxLength: 6 });

// A native OpenFilm page source: the host supplies source seconds after applying
// the clip's position and in/out points. No private player or running timer.
export function timelineDemoPage() {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>文字实验室</title>
<style>html,body{margin:0;width:100%;height:100%;overflow:hidden}svg{display:block;width:100%;height:100%}</style>
</head><body>
<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="文字实验室" viewBox="0 0 960 540">
  <rect width="960" height="540" fill="#141b23"/>
  <path d="M36 118H924 M36 422H924 M480 36V504" stroke="#344858" stroke-dasharray="3 8"/>
  <ellipse cx="480" cy="270" rx="236" ry="130" fill="none" stroke="#426c70"/>
  <circle id="dot" r="30" fill="#9df3ce"/><circle id="halo" r="46" fill="none" stroke="#9df3ce" stroke-opacity="0.5"/>
  <text x="48" y="66" fill="#9df3ce" font-size="18" letter-spacing="4" font-family="monospace">MOTION STUDY / 01</text>
  <rect x="126" y="219" width="708" height="102" rx="18" fill="#141b23" opacity="0.95"/>
  <text id="${DEMO_TITLE_SELECTOR.slice(1)}" x="480" y="294" fill="#fff8e9" text-anchor="middle" font-size="76" font-weight="700" font-family="system-ui,sans-serif">文字实验室</text>
  <text id="clock" x="48" y="497" fill="#9df3ce" font-size="19" font-family="monospace"/>
</svg>
<script>
  const markers = [document.getElementById('dot'), document.getElementById('halo')];
  const clock = document.getElementById('clock');
  window.film = {
    duration: ${DEMO_DURATION}, width: 1920, height: 1080,
    frame(t) {
      const x = 480 + Math.cos(t * 1.25) * 236;
      const y = 270 + Math.sin(t * 1.25) * 130;
      for (const marker of markers) {
        marker.setAttribute('cx', String(x));
        marker.setAttribute('cy', String(y));
      }
      clock.textContent = t.toFixed(2) + 's / 12.00s';
    }
  };
  window.film.frame(0);
</script></body></html>
`;
}

export const CHARACTER_TITLE_TARGET = Object.freeze({ clipId: 'character-theater', page: CHARACTER_PAGE, selector: CHARACTER_TITLE_SELECTOR, maxLength: 6 });

export async function createCharacterTheaterProject({ bytes, allowLocalRenderer, parentDir, createProject }) {
  const { metadata, files } = adaptLocalCharacterTheater(bytes, { allowLocalRenderer });
  await mkdir(parentDir, { recursive: true });
  const target = await mkdtemp(join(parentDir, '字符剧场本机验证-'));
  files.set('film.html', filmHtml({
    stage: { w: metadata.width, h: metadata.height },
    tracks: [{ id: 'motion', title: '字符剧场', clips: [
      { id: CHARACTER_TITLE_TARGET.clipId, src: CHARACTER_PAGE, time: [0, CHARACTER_EXCERPT_SECONDS] },
    ] }],
  }));
  for (const [name, payload] of files) {
    const file = join(target, name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, payload, { flag: 'wx' });
  }
  const project = await createProject(target);
  if (!project || typeof project.id !== 'string' || typeof project.path !== 'string') throw new Error('Studio returned an invalid project');
  return { projectId: project.id, path: project.path };
}

export async function createTimelineDemoProject({ parentDir, createProject }) {
  await mkdir(parentDir, { recursive: true });
  const target = await mkdtemp(join(parentDir, '实时动效剪辑-'));
  const film = filmHtml({
    stage: { w: 1920, h: 1080 },
    tracks: [{ id: 'motion', title: '实时动效', clips: [
      { id: 'motion-study', title: '文字实验室', src: DEMO_PAGE, at: 0, time: [0, DEMO_DURATION] },
    ] }],
  });
  await writeFile(join(target, DEMO_PAGE), timelineDemoPage(), { flag: 'wx' });
  await writeFile(join(target, 'film.html'), film, { flag: 'wx' });
  const project = await createProject(target);
  if (!project || typeof project.id !== 'string' || typeof project.path !== 'string') throw new Error('Studio returned an invalid project');
  return { projectId: project.id, path: project.path };
}
