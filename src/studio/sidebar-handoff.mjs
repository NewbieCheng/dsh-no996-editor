// The DSH sidebar owns the embedded layout as soon as its controls mount, even
// while its data loads. A short grace period absorbs a replaced DSH header.
export function createSidebarHandoff(send, { graceMs = 900, later = setTimeout, cancel = clearTimeout } = {}) {
  let timer;
  let missing = false;
  let external = false;
  return {
    update({ embedded, mounted, useStudioSidebar }) {
      if (!embedded || useStudioSidebar || mounted) {
        cancel(timer);
        timer = undefined;
        missing = false;
        external = embedded && !useStudioSidebar;
        send(external);
        return;
      }
      if (!missing) {
        missing = true;
        external = true;
        timer = later(() => { timer = undefined; external = false; send(false); }, graceMs);
      }
      send(external);
    },
    dispose() { cancel(timer); timer = undefined; },
  };
}
