import { escapeHtml, page } from '../render.mjs';

const ART = new Set(['setting', 'question', 'insight', 'steps', 'takeaway']);
const textLayer = (tag, id, value) => `<${tag} id="${id}" data-element-id="${id}">${escapeHtml(value ?? '')}</${tag}>`;

export function render(shot, _catalog, { layout } = {}) {
  const size = layout?.size ?? [1080, 1920];
  const landscape = size[0] > size[1];
  if (!ART.has(shot.art) || !Number.isFinite(shot.duration) || shot.duration < 2) throw new TypeError('Invalid pop-up book card');
  const { label, title, body, tab } = shot.copy;
  return page({
    title: shot.title,
    size,
    styles: ['../assets/book.css'],
    scripts: ['../assets/book.js'],
    body: `<main class="book-stage ${landscape ? 'spread' : 'stack'}">
  <div class="book-shadow" aria-hidden="true"></div>
  <div class="book-cover">
    <div class="book-pages">
      <div class="copy-page">
        ${textLayer('span', 'chapter-label', label)}
        ${textLayer('h1', 'chapter-title', title)}
        ${textLayer('p', 'chapter-body', body)}
      </div>
      <div class="scene-page">
        <div class="paper-floor" aria-hidden="true"></div>
        <div class="paper-hinge">
          <img id="chapter-illustration" data-element-id="chapter-illustration" src="../assets/art/${shot.art}.svg" alt="" draggable="false">
        </div>
        <div class="tab-slider">
          <div class="tab-paper">${textLayer('span', 'chapter-tab', tab)}<span class="tab-arrow" aria-hidden="true">→</span></div>
        </div>
      </div>
      <div class="turning-page" aria-hidden="true"></div>
    </div>
  </div>
</main>`,
    script: `window.PopupBook.mount({ width: ${size[0]}, height: ${size[1]}, duration: ${shot.duration} });`,
  });
}
