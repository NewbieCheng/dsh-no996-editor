import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { escapeHtml, page } from '../render.mjs';
import { CUES, DURATION } from './source/timeline.js';

export async function buildAssets() {
  const path = rel => fileURLToPath(new URL(rel, import.meta.url));
  const built = await build({
    entryPoints: [path('entry.mjs')], alias: { three: path('three/three.module.js') },
    bundle: true, format: 'iife', minify: true, legalComments: 'eof', write: false,
  });
  return [{ name: 'original.js', body: built.outputFiles[0].text }];
}

export function render(shot) {
  if (shot.duration !== DURATION) throw new RangeError('The original timeline must remain intact');
  return page({
    title: '立体书 · 原作完整版', size: [1920, 1080], styles: ['../assets/original.css'],
    scripts: ['../assets/settings.js'],
    body: `<main class="original-stage">
  <canvas id="stage" data-composite-reason="Original continuous Three.js paper set" width="1920" height="1080"></canvas>
  <div class="captions">${CUES.map((cue, i) => {
    const rotation = ((i * 4 % 11 - 5) * 0.14).toFixed(2);
    return `\n    <div class="cap"><div class="caption-pose"><span class="cap-paper" id="caption-${cue.n}" data-element-id="caption-${cue.n}" style="rotate: ${rotation}deg">${escapeHtml(cue.text)}</span></div></div>`;
  }).join('')}
  </div>
</main>
<script src="../assets/original.js"></script>`,
  });
}
