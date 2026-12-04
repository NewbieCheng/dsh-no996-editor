const VIEW_KEY = 'no996.openfilm.presentation';
const VIEW_EVENT = 'no996:studio-presentation';
let transientView;

export function getStudioPresentation() {
  try { return window.localStorage.getItem(VIEW_KEY) === 'embedded' ? 'embedded' : 'focus'; }
  catch { return transientView ?? 'focus'; }
}

export function setStudioPresentation(value) {
  if (value !== 'focus' && value !== 'embedded') return;
  transientView = value;
  try { window.localStorage.setItem(VIEW_KEY, value); } catch { /* private storage */ }
  window.dispatchEvent(new Event(VIEW_EVENT));
}

export function subscribeStudioPresentation(listener) {
  window.addEventListener(VIEW_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => { window.removeEventListener(VIEW_EVENT, listener); window.removeEventListener('storage', listener); };
}

// DSH exposes a sidebar toggle, not a setter. Identify the owning AppFrame
// from the selected main seat; never infer openness from the seat's x position
// (drawers don't reserve space and a right pane can change the track solve).
export function findSidebarFrame(seat) {
  for (let node = seat?.closest?.('[data-global-panel]')?.parentElement; node; node = node.parentElement) {
    if (node.hasAttribute('data-sidebar-collapsed') || node.hasAttribute('data-sidebar-drawer') ||
        node.style?.gridTemplateColumns?.includes('minmax(')) return node;
  }
  return null;
}

export function focusSidebar({ frame, toggle, Observer = globalThis.MutationObserver }) {
  if (!frame || typeof toggle !== 'function' || typeof Observer !== 'function' || frame.hasAttribute('data-sidebar-collapsed')) return () => {};
  let expectedCollapse = true;
  let restore = true;
  const observe = records => {
    for (const record of records) {
      // The first absent -> present transition is ours. Later host changes
      // belong to the user (including opening and closing it again).
      if (expectedCollapse && record.oldValue === null) expectedCollapse = false;
      else restore = false;
    }
  };
  const observer = new Observer(observe);
  observer.observe(frame, { attributes: true, attributeFilter: ['data-sidebar-collapsed'], attributeOldValue: true });
  toggle();
  return () => {
    observe(observer.takeRecords());
    observer.disconnect();
    if (restore && !expectedCollapse && frame.isConnected && frame.hasAttribute('data-sidebar-collapsed')) toggle();
    restore = false;
  };
}

// Selecting a global panel doesn't change DSH's current session. Keep the last
// non-Studio selection so opening from another panel returns there as well.
export function trackStudioReturn(layout, studioPanel) {
  const selection = layout?.panelInfo;
  let previous = null;
  const remember = () => {
    const current = selection?.getSnapshot?.()?.activePanelId ?? null;
    if (current !== studioPanel) previous = current;
  };
  remember();
  const stop = selection?.subscribe?.(remember);
  return {
    dispose: typeof stop === 'function' ? stop : () => {},
    returnToDsh() {
      try { layout?.selectPanel(previous); }
      catch { layout?.selectPanel(null); }
    },
  };
}
