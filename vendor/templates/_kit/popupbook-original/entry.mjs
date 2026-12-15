import './source/scene.js';
import { CUES, DURATION } from './source/timeline.js';

const settings = window.PopupBookOriginalSettings;
const captions = CUES.map(({ n }) => document.getElementById(`caption-${n}`));
const steps = (progress, count) => Math.min(count, Math.floor((count + 1) * Math.max(0, progress))) / count;

// The upstream picture still gets its original absolute seek time. Only the
// HyperFrames caption clock is bridged to DOM layers that remain editable.
let lastTime = 0;
function frame(seconds) {
  const time = lastTime = Math.min(DURATION, Math.max(0, Number(seconds) || 0));
  window.dispatchEvent(new CustomEvent('hf-seek', { detail: { time } }));
  for (const [i, cue] of CUES.entries()) {
    const style = captions[i].parentElement.style;
    const active = settings.captions !== false && time >= cue.start && time < cue.end;
    const inStep = steps((time - cue.start) / 0.24, 3);
    const outStep = steps((time - Math.max(cue.start + 0.3, cue.end - 0.12)) / 0.12, 2);
    style.visibility = active ? 'visible' : 'hidden';
    style.opacity = active ? String(inStep * (1 - outStep)) : '0';
    style.transform = `translateY(${14 * (1 - inStep)}px) scale(${0.97 + 0.03 * inStep})`;
  }
}

window.film = { width: 1920, height: 1080, duration: DURATION, frame,
  ready: window.__hf.buildReady['popup-book'].then(() => { frame(lastTime); return true; }),
};
