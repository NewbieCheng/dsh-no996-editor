// Project-local controls for the original 38.2 second scene. Reload after editing.
window.PopupBookOriginalSettings = Object.freeze({
  captions: true,
  fps: 12, // 8 / 12 / 24
  jitter: 1,
  boil: 1,
  matter: 1,
  flicker: 1,
});
window.__hyperframes = { getVariables: () => window.PopupBookOriginalSettings };
