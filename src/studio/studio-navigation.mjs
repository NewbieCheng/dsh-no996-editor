// Browser half of the exact editing handoff. Kept self-contained because the
// proxy serializes it into its same-origin shell bootstrap script.
export function installStudioNavigation({ win, parentOrigin, targetOrigin, desktop, reportProject }) {
  const historyKey = '__no996EditingTarget';
  const projectPattern = /^[A-Za-z0-9_-]{6,40}$/;
  const sessionPattern = /^[A-Za-z0-9_-]{1,64}$/;
  const validTarget = value => value && typeof value.projectId === 'string' && projectPattern.test(value.projectId) &&
    typeof value.sessionId === 'string' && sessionPattern.test(value.sessionId) &&
    Number.isSafeInteger(value.requestId) && value.requestId > 0;
  const routeProject = () => /^\/projects\/([\w-]{6,40})\/?$/.exec(win.location.pathname)?.[1];
  const historyRecord = () => {
    const value = win.history.state;
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  };
  const same = (left, right) => left && right && left.projectId === right.projectId && left.sessionId === right.sessionId && left.requestId === right.requestId;
  const restored = historyRecord()[historyKey];
  let target = validTarget(restored) && restored.projectId === routeProject() ? restored : undefined;
  let shown = false;
  win.__no996PendingSession = target;
  // Bootstrap runs before the Studio root renders. Never paint the native
  // project drawer in an undecided embedded frame while awaiting the Host.
  if (win.parent !== win) win.__no996ExternalNavigation = true;

  function publishSelection() {
    win.dispatchEvent(new win.CustomEvent('no996-openfilm:select-session', { detail: win.__no996PendingSession }));
  }
  function result(status) {
    if (!target || win.parent === win) return;
    try { win.parent.postMessage({ type: 'no996-openfilm:navigation-result', version: 1, ...target, status }, targetOrigin); }
    catch { /* a replaced parent is no longer listening */ }
  }
  function clearHistory() {
    const current = historyRecord();
    if (!Object.hasOwn(current, historyKey)) return;
    const rest = { ...current };
    delete rest[historyKey];
    try { win.history.replaceState(rest, ''); } catch { /* document may have left */ }
  }
  win.addEventListener('popstate', () => {
    if (!target || routeProject() === target.projectId) return;
    if (!shown) result('cancelled');
    target = undefined;
    shown = false;
    win.__no996PendingSession = undefined;
    publishSelection();
    reportProject(true);
  });
  win.addEventListener('no996-openfilm:editing-shown', event => {
    const current = event.detail;
    if (!target || current?.projectId !== target.projectId || routeProject() !== target.projectId) return;
    if (same(current, target)) {
      shown = true;
      result('ready');
    } else if (shown && current.sessionId !== target.sessionId) {
      // The person selected another conversation in the editor. Refresh must
      // not reopen the older explicit handoff over that new selection.
      target = undefined;
      shown = false;
      clearHistory();
    }
  });
  const sendChrome = (type, detail = {}) => {
    if (win.parent !== win) win.parent.postMessage({ type: `no996-openfilm:${type}`, version: 1, ...detail }, targetOrigin);
  };
  win.addEventListener('no996:studio-chrome-ready', () => sendChrome('chrome-ready'));
  win.addEventListener('no996:show-editing-area', () => sendChrome('show-editing-area'));
  win.addEventListener('no996:workbench-summary', event => {
    const points = event.detail?.points;
    sendChrome('workbench-summary', { points: typeof points === 'number' && Number.isFinite(points) ? points : null });
  });
  win.addEventListener('message', event => {
    if (win.parent === win || event.source !== win.parent ||
        !(event.origin === parentOrigin || (desktop && event.origin === 'null'))) return;
    const data = event.data;
    if (data?.version === 1 && data.type === 'no996-openfilm:account-changed') {
      win.dispatchEvent(new win.Event('no996-auth-changed'));
      return;
    }
    if (data?.version === 1 && data.type === 'no996-openfilm:surface-visible' && typeof data.visible === 'boolean') {
      if (win.__no996SurfaceVisible !== data.visible) {
        win.__no996SurfaceVisible = data.visible;
        win.dispatchEvent(new win.Event('no996:surface-visible'));
      }
      return;
    }
    if (data?.version === 1 && data.type === 'no996-openfilm:presentation-state') {
      const theme = data.mode === 'embedded' && (data.theme === 'light' || data.theme === 'dark') ? data.theme : null;
      if (win.__no996HostTheme !== theme) {
        win.__no996HostTheme = theme;
        win.dispatchEvent(new win.Event('no996:host-theme'));
      }
      return;
    }
    if (data?.version === 1 && data.type === 'no996-openfilm:sidebar-state' && typeof data.external === 'boolean') {
      win.__no996ExternalNavigation = data.external;
      win.dispatchEvent(new win.Event('no996:sidebar-state'));
      return;
    }
    if (data?.version === 1 && data.type === 'no996-openfilm:chrome-command') {
      const { action, projectId } = data;
      const scoped = ['new-chat', 'archived', 'reveal', 'unlist'].includes(action);
      if (scoped ? typeof projectId !== 'string' || !projectPattern.test(projectId) : projectId !== undefined ||
        !['projects', 'library', 'search', 'new-project', 'account', 'diagnostics', 'reload', 'settings'].includes(action)) return;
      win.dispatchEvent(new win.CustomEvent('no996:chrome-command', { detail: { action, projectId } }));
      return;
    }
    if (data?.type !== 'no996-openfilm:navigate' || data.version !== 1 || typeof data.projectId !== 'string' || !projectPattern.test(data.projectId)) return;
    if (data.sessionId !== undefined && !validTarget(data)) return;
    const { projectId, sessionId, requestId } = data;
    const explicit = sessionId ? { projectId, sessionId, requestId } : undefined;
    if (same(target, explicit) && routeProject() === projectId) {
      if (shown) result('ready');
      return;
    }
    target = explicit;
    shown = false;
    win.__no996PendingSession = target;
    if (routeProject() !== projectId) {
      try {
        win.history.pushState(target ? { [historyKey]: target } : {}, '', '/projects/' + projectId);
        win.dispatchEvent(new win.PopStateEvent('popstate', { state: win.history.state }));
      } catch {
        // Do not degrade an exact request into an ordinary project navigation.
        if (!target) try { win.location.assign('/projects/' + projectId); } catch { /* document gone */ }
      }
    } else if (target) {
      try { win.history.replaceState({ ...historyRecord(), [historyKey]: target }, ''); } catch { /* in-memory request still works */ }
    } else {
      clearHistory();
    }
    publishSelection();
    if (!target) reportProject(true);
  });
}
