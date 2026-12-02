(() => {
  'use strict';
  const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
  const smooth = v => v * v * (3 - 2 * v);
  const step = (time, start, end) => smooth(clamp((time - start) / (end - start)));

  // A sampled clock gives the reference film's hand-placed 12 fps feel without
  // timers or previous-frame state. Only the paper rig moves, never its editable children.
  function mount({ width, height, duration }) {
    const stage = document.querySelector('.book-stage');
    const rig = stage.style;
    const image = stage.querySelector('img');
    function frame(seconds) {
      const t = Math.floor(clamp(Number(seconds) || 0, 0, duration) * 12 + 1e-8) / 12;
      const pull = step(t, 0.75, 1.25);
      const rise = step(t, 0.93, 1.58);
      const turn = step(t, duration - 0.65, duration);
      const settle = Math.sin(Math.max(0, t - 1.58) * 8) * Math.exp(-Math.max(0, t - 1.58) * 5);
      const hinge = 83 * (1 - rise) - 3 * (t > 1.58 ? settle : 0) + 14 * turn;
      rig.setProperty('--paper-tilt', `${hinge.toFixed(4)}deg`);
      rig.setProperty('--paper-lift', `${(16 * (1 - rise)).toFixed(4)}%`);
      rig.setProperty('--tab-pull', `${(28 * pull).toFixed(4)}%`);
      rig.setProperty('--turn-in', `${(-100 * (1 - step(t, 0, 0.55))).toFixed(4)}deg`);
      rig.setProperty('--turn-out', `${(-112 * turn).toFixed(4)}deg`);
      rig.setProperty('--leaf-light', `${(0.12 + 0.29 * turn).toFixed(4)}`);
      rig.setProperty('--hinge-scale', `${(1 + 0.04 * step(t, 1.6, duration - 0.66)).toFixed(4)}`);
    }
    frame(0);
    const imageReady = typeof image?.decode === 'function' ? image.decode().catch(() => {}) : null;
    window.film = { width, height, duration, frame, ready: Promise.all([document.fonts?.ready, imageReady]).then(() => true) };
  }
  window.PopupBook = { mount };
})();
