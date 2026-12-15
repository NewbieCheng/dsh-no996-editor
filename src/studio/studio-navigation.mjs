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
  let localWork = target?.localWork === true;
  let nextWorkRequest = Math.max(Date.now(), target?.requestId ?? 0);
  let lastParentRequest = 0;
  // Project-only clicks must never enter the exact chat/history selection path.
  // Keep the editor intent beyond the chat ACK until the correct frame is ready.
  win.__no996PendingCut = undefined;
  win.__no996PendingSession = target;
  // Bootstrap runs before the Studio root renders. Never paint the native
  // project drawer in an undecided embedded frame while awaiting the Host.
  if (win.parent !== win) win.__no996ExternalNavigation = true;

  function publishSelection() {
    win.dispatchEvent(new win.CustomEvent('no996-openfilm:select-session', { detail: win.__no996PendingSession }));
  }
  function result(status) {
    if (!target || localWork || win.parent === win) return;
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
    if (win.__no996PendingCut?.projectId !== routeProject()) win.__no996PendingCut = undefined;
    const record = historyRecord()[historyKey];
    const fromHistory = record?.localWork === true && validTarget(record) && record.projectId === routeProject() ? record : undefined;
    if (fromHistory ? same(target, fromHistory) : !target || routeProject() === target.projectId) return;
    if (!shown) result('cancelled');
    target = fromHistory;
    win.__no996PendingCut = undefined;
    localWork = Boolean(fromHistory);
    shown = false;
    win.__no996PendingSession = target;
    publishSelection();
    reportProject(true);
  });
  win.addEventListener('no996-openfilm:editing-shown', event => {
    const current = event.detail;
    if (!target || current?.projectId !== target.projectId || routeProject() !== target.projectId) return;
    if (same(current, target)) {
      if (!shown && target.editor === 'cut') {
        win.__no996PendingCut = target;
        win.dispatchEvent(new win.Event('no996-openfilm:cut-request'));
      }
      shown = true;
      result('ready');
    } else if (shown && current.requestId === undefined && current.sessionId !== target.sessionId) {
      // The person selected another conversation in the editor. Refresh must
      // not reopen the older explicit handoff over that new selection.
      target = undefined;
      win.__no996PendingCut = undefined;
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
  // Same-document UI intent: the Host already resolved this work's project and conversation.
  // It is not a privileged RPC or a parent navigation acknowledgement.
  win.addEventListener('no996-openfilm:open-work', event => {
    const next = { projectId: event.detail?.projectId, sessionId: event.detail?.conversation, requestId: ++nextWorkRequest, editor: 'cut', localWork: true };
    if (!validTarget(next)) return;
    if (event.detail?.returnTarget && typeof event.detail.returnTarget === 'object') {
      try { win.sessionStorage?.setItem('no996:directorReturnTarget', JSON.stringify(event.detail.returnTarget)); } catch { /* ignore storage errors */ }
    }
    const sameProject = routeProject() === next.projectId;
    const record = { ...(sameProject ? historyRecord() : {}), [historyKey]: next };
    try {
      if (sameProject) win.history.replaceState(record, '');
      else win.history.pushState(record, '', '/projects/' + next.projectId);
    } catch { return; }
    if (target && !shown && !localWork) result('cancelled');
    target = next;
    win.__no996PendingCut = undefined;
    shown = false;
    localWork = true;
    win.__no996PendingSession = target;
    event.preventDefault();
    if (!sameProject) win.dispatchEvent(new win.PopStateEvent('popstate', { state: record }));
    publishSelection();
    reportProject(true);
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
    if (data.editor !== undefined && data.editor !== 'cut') return;
    const { projectId, sessionId, requestId, editor } = data;
    if (editor || requestId !== undefined) {
      if (!Number.isSafeInteger(requestId) || requestId <= 0 || requestId < lastParentRequest) return;
      if (requestId === lastParentRequest) {
        if (!localWork && shown && same(target, data) && routeProject() === projectId) result('ready');
        return;
      }
      lastParentRequest = requestId;
    }
    const explicit = sessionId ? { projectId, sessionId, requestId, ...(editor ? { editor } : {}) } : undefined;
    if (!localWork && same(target, explicit) && routeProject() === projectId) {
      if (shown) result('ready');
      return;
    }
    target = explicit;
    win.__no996PendingCut = !sessionId && editor === 'cut' ? { projectId, requestId } : undefined;
    localWork = false;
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
    if (win.__no996PendingCut) win.dispatchEvent(new win.Event('no996-openfilm:cut-request'));
    if (!target) reportProject(true);
  });
}
