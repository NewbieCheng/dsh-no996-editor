/**
 * Pure Creative Framework: EditorRegistry, ArtifactRegistry, and layout presets.
 * Deliberately has ZERO imports from OpenFilm, FFmpeg, or DSH internals so
 * independent editors (like a script editor) can reuse it cleanly.
 */

export const LAYOUT_PRESETS = Object.freeze({
  editing: { id: 'editing', label: '剪辑', leftOpen: true, rightOpen: true, leftWidth: 260, rightWidth: 340 },
  ai: { id: 'ai', label: 'AI', leftOpen: false, rightOpen: true, leftWidth: 240, rightWidth: 420 },
  immersive: { id: 'immersive', label: '沉浸', leftOpen: false, rightOpen: false, leftWidth: 240, rightWidth: 340 },
});

export function createEditorRegistry() {
  const editors = new Map();
  const listeners = new Set();

  function notify() {
    for (const fn of listeners) {
      try { fn(list()); } catch { /* ignore */ }
    }
  }

  function register(descriptor) {
    if (!descriptor?.id || typeof descriptor.load !== 'function') {
      throw new TypeError('Editor descriptor requires id and load()');
    }
    const entry = {
      id: String(descriptor.id),
      apiVersion: descriptor.apiVersion ?? 1,
      title: String(descriptor.title || descriptor.id),
      group: String(descriptor.group || '创作'),
      accepts: Array.isArray(descriptor.accepts) ? [...descriptor.accepts] : [],
      commands: Array.isArray(descriptor.commands) ? [...descriptor.commands] : ['open'],
      load: descriptor.load,
    };
    editors.set(entry.id, entry);
    notify();
    return () => {
      if (editors.get(entry.id) === entry) {
        editors.delete(entry.id);
        notify();
      }
    };
  }

  function get(id) {
    return editors.get(id) ?? null;
  }

  function list({ group = '', query = '' } = {}) {
    const q = String(query || '').trim().toLowerCase();
    let rows = [...editors.values()];
    if (group) rows = rows.filter(e => e.group === group);
    if (q) rows = rows.filter(e => e.title.toLowerCase().includes(q) || e.id.toLowerCase().includes(q));
    return rows;
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return { register, get, list, subscribe };
}

export function createArtifactRegistry() {
  const renderers = new Map();

  function register(kind, renderer) {
    if (!kind || typeof renderer !== 'function') {
      throw new TypeError('Artifact renderer requires kind and function');
    }
    renderers.set(kind, renderer);
    return () => {
      if (renderers.get(kind) === renderer) renderers.delete(kind);
    };
  }

  function resolve(kind) {
    return renderers.get(kind) ?? null;
  }

  function listKinds() {
    return [...renderers.keys()];
  }

  return { register, resolve, listKinds };
}

export function createLayoutState(initial = {}) {
  return {
    preset: initial.preset ?? 'editing',
    leftOpen: initial.leftOpen ?? true,
    rightOpen: initial.rightOpen ?? true,
    leftWidth: initial.leftWidth ?? 260,
    rightWidth: initial.rightWidth ?? 340,
    openTabs: Array.isArray(initial.openTabs) && initial.openTabs.length
      ? initial.openTabs
      : [{ id: 'no996.timeline', title: '时间轴剪辑' }],
    activeTabId: initial.activeTabId ?? 'no996.timeline',
  };
}
