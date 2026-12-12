// Presentation, not the list's loading state or a timer, owns navigation.
export function createSidebarHandoff(send) {
  let disposed = false;
  return {
    update({ embedded }) { if (!disposed) send(embedded === true); },
    dispose() { disposed = true; },
  };
}
