import { createHash } from 'node:crypto';
import { readZipEntries } from './motion-package.mjs';

export const CHARACTER_THEATER_SHA256 = 'de7d92d36d3d815ab3224b1002d5abe4f5936ad53b970dc53d3cddda1aa3321c';
export const CHARACTER_THEATER_TITLE_ID = 'copy-5eb9b2ee45ae';
const id = 'runtime-adunext-character-theater';
const prefix = 'runtime/view/';
const duration = 155.98333333333332;
const expectedEntries = new Set([
  'runtime/catalog/copy-slots.json', 'runtime/catalog/units.json', 'runtime/manifest.json', 'runtime/presets/skeleton.json',
  ...['binding.js', 'data/env.js', 'data/timeline.js', 'data/works.js', 'host.html', 'index.html',
    ...['core','draw','gl','main','media','ov','sA','sB','sC','sD','tl'].map(name => 'src/' + name + '.js'),
    ...[400,500,600,700,800].map(n => 'fonts/Geist-normal-' + n + '.woff2'),
    ...[400,500,600].map(n => 'fonts/GeistMono-normal-' + n + '.woff2'),
  ].map(name => prefix + name),
]);

const failure = code => Object.assign(new Error(code), { code });

// Identifies one local sample; this is neither permission to run arbitrary ZIP
// contents nor a license to redistribute the original renderer/fonts.
function verify(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 4 * 1024 * 1024) throw failure('MOTION_RUNTIME_INVALID');
  if (createHash('sha256').update(bytes).digest('hex') !== CHARACTER_THEATER_SHA256) throw failure('MOTION_RUNTIME_UNREVIEWED');
  const entries = readZipEntries(bytes);
  if (entries.size !== expectedEntries.size || [...entries.keys()].some(name => !expectedEntries.has(name))) throw failure('MOTION_RUNTIME_INVALID');
  const json = name => JSON.parse(entries.get(name).toString('utf8'));
  const manifest = json('runtime/manifest.json');
  const title = manifest.editable?.find(slot => slot.id === CHARACTER_THEATER_TITLE_ID);
  if (manifest.format !== 'no996-runtime-template/1' || manifest.id !== id || manifest.entry !== prefix + 'host.html' || manifest.durationSeconds !== duration || manifest.fps !== 60 || manifest.canvas?.w !== 1920 || manifest.canvas?.h !== 1080 || title?.kind !== 'text' || title.maxLength !== 6 || title.value !== '随便做点什么') {
    throw failure('MOTION_RUNTIME_INVALID');
  }
  const metadata = Object.freeze({ id, width: 1920, height: 1080, duration, fps: 60,
    title: Object.freeze({ id: title.id, maxLength: title.maxLength, defaultValue: title.value }), hasBundledAudio: false });
  return { metadata, entries };
}

export function inspectCharacterTheaterArchive(bytes) {
  return verify(bytes).metadata;
}

// Intentionally narrower than generic Motion import. The opening excerpt is
// the compatibility target; the source manifest includes a longer sequence
// whose external media are absent. Never install or start the archive's player.
export const CHARACTER_EXCERPT_SECONDS = 3;
export const CHARACTER_PAGE = 'character-theater/host.html';
export const CHARACTER_TITLE_SELECTOR = '#motion-title';

export function adaptLocalCharacterTheater(bytes, { allowLocalRenderer = false } = {}) {
  const { metadata, entries } = verify(bytes);
  if (allowLocalRenderer !== true) throw failure('MOTION_RUNTIME_CONSENT_REQUIRED');
  const original = entries.get(prefix + 'host.html').toString('utf8');
  const inputScript = original.match(/<script>(window[.]__mtInputs=.+?;)<\/script>/s)?.[1];
  const main = '<script type="module" src="src/main.js"></script>';
  if (!inputScript || !original.includes(main) || !original.includes('</head>')) throw failure('MOTION_RUNTIME_INVALID');
  const inputHash = createHash('sha256').update(inputScript.replace(/\r\n?/g, '\n')).digest('base64');
  const policy = "default-src 'none'; script-src 'self' 'sha256-" + inputHash + "'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; base-uri 'none'; object-src 'none'; form-action 'none'";
  const host = original.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">')
    .replace(main, '<span hidden id="motion-title">随便做点什么</span><script type="module" src="openfilm-frame.js"></script>');
  const files = new Map([...entries].filter(([name]) => name.startsWith(prefix) && !name.endsWith('/host.html') && !name.endsWith('/index.html'))
    .map(([name, payload]) => ['character-theater/' + name.slice(prefix.length), payload]));
  // The source package has no avatar. Substitute only this named dependency,
  // and make the replacement visible rather than claiming source fidelity.
  const mediaPath = 'character-theater/src/media.js';
  const media = files.get(mediaPath).toString('utf8');
  if (!media.includes('im.src = url;')) throw failure('MOTION_RUNTIME_INVALID');
  const mock = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" fill="#263946"/><circle cx="64" cy="42" r="16" fill="#8daabd"/><path d="M30 92a34 30 0 0 1 68 0" fill="#8daabd"/><text x="64" y="110" text-anchor="middle" fill="white" font-size="15" font-family="sans-serif">TEST</text></svg>');
  files.set(mediaPath, Buffer.from(media.replace('im.src = url;', 'im.src = url === "media/avatar.jpg" ? ' + JSON.stringify(mock) + ' : url;')));
  files.set(CHARACTER_PAGE, Buffer.from(host));
  files.set('character-theater/openfilm-frame.js', Buffer.from(`import './src/main.js';

const title = document.getElementById('motion-title');
const ready = new Promise((resolve, reject) => {
  function check() {
    if (document.title === 'done') { observer.disconnect(); resolve(); }
    else if (document.title.startsWith('error ')) { observer.disconnect(); reject(new Error(document.title)); }
  }
  const observer = new MutationObserver(check);
  observer.observe(document.head, { subtree: true, childList: true, characterData: true });
  check();
});
window.film = {
  width: 1920, height: 1080, duration: ${CHARACTER_EXCERPT_SECONDS}, ready, frameReadsOverrides: true,
  async frame(t) {
    await ready;
    const text = title.textContent;
    if ([...text].length > 6) throw new Error('MOTION_RUNTIME_TITLE');
    window.__mtInputs.copy[${JSON.stringify(metadata.title.id)}] = text;
    await window.renderAt(Math.min(${CHARACTER_EXCERPT_SECONDS} - 0.001, Math.max(0, t)));
  },
};
`));
  return { metadata, files };
}
