/** The video panel: the official OpenFilm desktop shell, full width.
 *
 * The official shell carries its own Studio, its own chat column and its own
 * resizer, so this panel renders nothing beside it. Templates are offered from
 * inside that shell (injected picker) instead of a separate home page: one
 * surface, no "choose a template" detour before the editor.
 *
 * Workbench login lives inside the official shell (`assets/shell-login.js`),
 * not as a separate panel page. This panel always boots Studio; the shell
 * overlays a compact gate until Host auth is ready. Tokens never reach here.
 */


import { areaBus } from '../host/area-bus.mjs';
import { studioFailureSummary } from './panel-failure.mjs';
import { getStudioPresentation, setStudioPresentation, subscribeStudioPresentation } from './focus-layout.mjs';
import { STUDIO_FRAME_ALLOW } from './mic-delegation.mjs';
import { createFrameCaptureHost } from './frame-capture.mjs';
import { createSidebarHandoff } from './sidebar-handoff.mjs';

/** Shared project-URL guard. The injected template picker and the standalone
 * templates page both build `/projects/<id>`, so the rule lives in one place. */
export function templateProjectUrl(editorOrigin, projectId) {
  if (typeof projectId !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(projectId)) throw new Error('Invalid project');
  return `${new URL(editorOrigin).origin}/projects/${projectId}`;
}

export function createStudioPanel(React) {
  const h = React.createElement;
  return function StudioPanel({ t, startStudio, recover, recoverLabel, brandIcon, openDiagnostics }) {
    const HOST_HTTP = typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol);
    const [state, setState] = React.useState({ status: 'idle' });
    const [attempt, setAttempt] = React.useState(0);
    const [silent, setSilent] = React.useState(false);
    const [preset, setPreset] = React.useState(null);
    // Archive state of the project whose editor is open. It is read from the
    // Host, which owns DSH's durable archive set; this panel keeps no copy.
    const [projectId, setProjectId] = React.useState(null);
    const [archive, setArchive] = React.useState(null);
    const [archiveBusy, setArchiveBusy] = React.useState(false);
    // The official shell can keep painting after Studio dies. Watch the Host
    // and silently re-bootstrap — no stopped card.
    const autoRetriedRef = React.useRef(false);
    const iframeRef = React.useRef(null);
    const heardRef = React.useRef(false);
    const watchNavigationRef = React.useRef(null);
    const readyRef = React.useRef(false);
    const urlRef = React.useRef(null);
    // One renewal is in flight at a time; the frame answers with whether the
    // cookie was extended.
    const renewAckRef = React.useRef(null);
    // Dictation capture host: created lazily for the frame's origin (see receive).
    const captureRef = React.useRef(null);

    const reportPanelDiag = (payload) => {
      try {
        void fetch('/api/no996-openfilm/client-diag', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(() => {});
      } catch { /* ignore */ }
    };

    // Ask the official shell to show one project (and optionally select a conversation).
    // The injected bridge owns the history call and session selection event; this side
    // only has to reach a frame that is really loaded.
    const postNavigate = target => {
      const frame = iframeRef.current;
      if (!target || !frame?.contentWindow || !readyRef.current || !urlRef.current) return false;
      try {
        frame.contentWindow.postMessage({
          type: 'no996-openfilm:navigate', version: 1,
          projectId: target.projectId, requestId: target.requestId,
          ...(target.sessionId ? { sessionId: target.sessionId } : {}),
        }, new URL(urlRef.current).origin);
        return true;
      } catch { return false; }
    };

    React.useEffect(() => {
      const off = areaBus.subscribe(event => {
        if (event.type === 'navigate') postNavigate(event);
      });
      return off;
    }, []);

    React.useEffect(() => {
      // A custom-scheme page (dsh-app://app) cannot reach /api/... at all; the
      // app protocol handler answers 404. Skip instead of logging noise.
      if (!HOST_HTTP) return undefined;
      let live = true;
      // Read the Host's own view of the video preset so a silent activation
      // failure is visible here instead of surfacing later as a broken chat.
      fetch('/api/no996-openfilm/diagnose', { method: 'POST', credentials: 'same-origin' })
        .then(response => (response.ok ? response.json() : null))
        .then(data => { if (live && data?.preset) setPreset(data.preset); })
        .catch(() => {});
      return () => { live = false; };
    }, [HOST_HTTP]);

    React.useEffect(() => {
      const controller = new AbortController();
      setState({ status: 'loading' });
      heardRef.current = false;
      // A plugin reload removes the route for a moment; a request landing in that
      // gap returns 404, and the panel used to keep that error until someone
      // pressed 重试. Two quiet retries cover the gap without hiding real faults.
      // Desktop console can 503 while Studio is still warming; give it a few
      // quiet retries before surfacing the error (AGENTS §10).
      const attemptOnce = retries => Promise.resolve()
        .then(() => startStudio(controller.signal))
        .catch(async error => {
          const transient = /HTTP (404|503)\b/.test(String(error?.message || error));
          if (transient && retries > 0 && !controller.signal.aborted) {
            await new Promise(resolve => setTimeout(resolve, 1500));
            if (controller.signal.aborted) throw error;
            return attemptOnce(retries - 1);
          }
          throw error;
        });
      attemptOnce(4).then(result => {
        if (controller.signal.aborted) return;
        const target = new URL(result.editorOrigin);
        const desktop = window.location.hostname === 'app' && ['dsh-app:', 'app:'].includes(window.location.protocol);
        const hostAllowed = desktop ? ['127.0.0.1', '127.0.0.2'].includes(target.hostname) : ['127.0.0.1', 'localhost'].includes(target.hostname) && target.hostname === window.location.hostname;
        if (target.protocol !== 'http:' || !hostAllowed || !target.port || target.username || target.password || target.pathname !== '/' || target.search || target.hash) {
          throw new Error(`Invalid local Studio address (${window.location.hostname || 'none'} → ${target.hostname || 'none'})`);
        }
        if (desktop && (typeof result.ticket !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(result.ticket))) throw new Error('Invalid Studio desktop ticket');
        const url = desktop ? `${target.origin}/__dsh/open#${result.ticket}` : `${target.origin}/`;
        setState({
          status: 'ready', url,
          webOrigin: typeof result.webOrigin === 'string' ? result.webOrigin : '',
          // How long the frame's own credential lasts. Zero means this surface
          // authenticates with DSH's cookie and there is nothing to renew.
          sessionExpiresIn: desktop && Number.isFinite(result.sessionExpiresIn) && result.sessionExpiresIn > 0
            ? Math.round(result.sessionExpiresIn) : 0,
        });
      }).catch(error => {
        if (!controller.signal.aborted) {
          const message = String(error?.message || error);
          reportPanelDiag({ level: 'error', layer: 'ui', code: 'PANEL_BOOTSTRAP_FAILED', location: 'src/studio/studio-panel.mjs:startStudio', summary: `面板启动 Studio 失败: ${message.slice(0, 200)}`, detail: { message } });
          setState({ status: 'error', message, code: error?.code, httpStatus: error?.httpStatus, traceId: error?.traceId });
        }
      });
      return () => controller.abort();
    }, [attempt, startStudio]);

    React.useEffect(() => {
      if (state.status !== 'ready') return undefined;
      const editorOrigin = new URL(state.url).origin;
      urlRef.current = state.url;
      readyRef.current = false;
      let timer;
      const watchNavigation = () => {
        heardRef.current = false;
        setSilent(false);
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!heardRef.current) {
            reportPanelDiag({ level: 'error', layer: 'ui', code: 'IFRAME_SILENT_TIMEOUT', location: 'src/studio/studio-panel.mjs:watchNavigation', summary: '工作台 iframe 20 秒未收到 boot 信号' });
            setSilent(true);
          }
        }, 20000);
      };
      watchNavigationRef.current = watchNavigation;
      watchNavigation();
      const rememberProject = id => {
        setProjectId(id);
        try {
          if (id) localStorage.setItem('no996.openfilm.lastProject', id);
          else localStorage.removeItem('no996.openfilm.lastProject');
        } catch { /* private mode */ }
      };
      const root = globalThis.document?.documentElement;
      const mediaTheme = window.matchMedia?.('(prefers-color-scheme: dark)');
      const postPresentation = () => {
        const mode = getStudioPresentation();
        const attribute = root?.getAttribute('data-theme');
        const scheme = root && window.getComputedStyle?.(root).colorScheme;
        const theme = attribute === 'dark' || attribute === 'light' ? attribute : scheme === 'dark' || scheme === 'light' ? scheme : mediaTheme?.matches ? 'dark' : 'light';
        iframeRef.current?.contentWindow?.postMessage({ type: 'no996-openfilm:presentation-state', version: 1, mode, theme: mode === 'embedded' ? theme : null }, editorOrigin);
      };
      const themeObserver = root && typeof MutationObserver === 'function' ? new MutationObserver(postPresentation) : null;
      themeObserver?.observe(root, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
      mediaTheme?.addEventListener?.('change', postPresentation);
      let chromeReady = false;
      const postChrome = message => iframeRef.current?.contentWindow?.postMessage({ version: 1, ...message }, editorOrigin);
      const sidebarHandoff = createSidebarHandoff(external => postChrome({ type: 'no996-openfilm:sidebar-state', external }));
      const syncSidebar = () => {
        if (!chromeReady) return;
        sidebarHandoff.update({ ...areaBus.sidebar(), embedded: getStudioPresentation() === 'embedded' });
      };
      const deliverCommand = () => {
        const command = areaBus.pendingCommand();
        if (!chromeReady || !command || !iframeRef.current?.contentWindow) return;
        const { action, projectId } = command;
        postChrome({ type: 'no996-openfilm:chrome-command', action, ...(projectId ? { projectId } : {}) });
        areaBus.clearCommand(command);
      };
      const stopPresentation = subscribeStudioPresentation(() => { postPresentation(); syncSidebar(); });
      const stopChrome = areaBus.subscribe(event => {
        if (event.type === 'sidebar') syncSidebar();
        if (event.type === 'command') deliverCommand();
      });
      const receive = event => {
        if (event.origin !== editorOrigin || event.source !== iframeRef.current?.contentWindow) return;
        const data = event.data;
        if (data?.type === 'no996-openfilm:presentation' && data.version === 1) {
          if (data.mode === 'focus' || data.mode === 'embedded') setStudioPresentation(data.mode);
          else if (data.mode === undefined) postPresentation();
          return;
        }
        if (data?.version === 1) {
          if (data.type === 'no996-openfilm:open-diagnostics') {
            if (typeof document === 'undefined' || document.visibilityState !== 'hidden') openDiagnostics?.();
            return;
          }
          if (data.type === 'no996-openfilm:chrome-ready') {
            chromeReady = true;
            postPresentation();
            syncSidebar();
            deliverCommand();
            return;
          }
          if (data.type === 'no996-openfilm:show-editing-area' && getStudioPresentation() === 'embedded') {
            areaBus.requestEditing();
            return;
          }
          if (data.type === 'no996-openfilm:workbench-summary') {
            areaBus.setPoints(data.points);
            return;
          }
        }
        // Dictation capture: the main frame is the only caller DSH's microphone
        // policy grants, so the panel records on the shell frame's behalf. The
        // clip is handed straight back to the frame and never stored or logged.
        captureRef.current ??= createFrameCaptureHost({
          post: payload => {
            const frame = iframeRef.current;
            if (frame?.contentWindow) frame.contentWindow.postMessage(payload, editorOrigin);
          },
          mediaDevices: globalThis.navigator?.mediaDevices,
          AudioContext: globalThis.AudioContext ?? globalThis.webkitAudioContext,
        });
        if (captureRef.current.handle(data)) return;
        if (data && typeof data === 'object' && data.type === 'no996-openfilm:boot' && data.version === 1) {
          if (data.rendered === true) {
            heardRef.current = true;
            readyRef.current = true;
            setSilent(false);
            clearTimeout(timer);
            // Delivery may have been interrupted. Repost until either the
            // matching target was shown or a newer request supersedes it.
            postNavigate(areaBus.pendingTarget());
          }
        }
        if (data && typeof data === 'object' && data.type === 'no996-openfilm:restart' && data.version === 1) {
          setSilent(false);
          setAttempt(value => value + 1);
        }
        if (data && typeof data === 'object' && data.type === 'no996-openfilm:renewed' && data.version === 1) {
          const acknowledge = renewAckRef.current;
          renewAckRef.current = null;
          if (acknowledge) acknowledge(data.ok === true);
        }
        // Login/logout are handled inside the official shell overlay. Keep the
        // iframe up so logout only reopens the compact gate, never tears Studio down.
        if (data?.type === 'no996-openfilm:archive' && data.version === 1 && typeof data.projectId === 'string' &&
            data.projectId === (areaBus.pendingTarget()?.projectId ?? areaBus.snapshot().projectId)) {
          setArchive({ available: data.available !== false, archived: data.archived === true });
        }
        if (data?.type === 'no996-openfilm:navigation-result' && data.version === 1) {
          if (areaBus.acknowledge(data) && data.status === 'ready') rememberProject(data.projectId);
        }
        if (data?.type === 'no996-openfilm:project' && data.version === 1) {
          if (data.projectId !== null && (typeof data.projectId !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(data.projectId))) return;
          if (areaBus.reportProject(data.projectId)) rememberProject(data.projectId);
        }
      };
      window.addEventListener('message', receive);
      // A frame that never boots cannot report its own failure; surface silence.

      return () => {
        clearTimeout(timer);
        watchNavigationRef.current = null;
        window.removeEventListener('message', receive);
        stopPresentation();
        themeObserver?.disconnect();
        mediaTheme?.removeEventListener?.('change', postPresentation);
        stopChrome();
        sidebarHandoff.dispose();
        areaBus.setPoints(null);
        // A replaced frame must not leave the microphone open behind it.
        captureRef.current?.stopAll();
        captureRef.current = null;
      };
    }, [state.status, state.url, attempt]);

    const retry = () => { setSilent(false); setAttempt(value => value + 1); };
    // A desktop frame authenticates with the proxy's own session cookie, and that
    // cookie lapses. Reloading the frame to refresh it (what this panel used to do
    // after the credential expired) throws away unsaved edits and every live
    // connection, and reads to the person as "the editor keeps disconnecting".
    // Instead, ask the Host for a fresh one-use grant before the deadline and hand
    // it to the frame that is already open, which redeems it in place.
    React.useEffect(() => {
      if (state.status !== 'ready' || !(state.sessionExpiresIn > 0)) return undefined;
      let frameOrigin;
      try { frameOrigin = new URL(state.url).origin; } catch { return undefined; }
      const lifetimeMs = state.sessionExpiresIn * 1000;
      // Keep a fifth of the lifetime (at most five minutes, never more than half)
      // as the safety margin; a long-lived editor renews well before it can be
      // refused, and a short-lived one never schedules itself in the past.
      const leadFor = lifetime => Math.min(300000, Math.max(1000, Math.round(lifetime * 0.2)), Math.floor(lifetime / 2));
      let live = true;
      let timer = 0;
      let failures = 0;
      let due = Date.now() + lifetimeMs - leadFor(lifetimeMs);
      const schedule = delay => { clearTimeout(timer); timer = setTimeout(() => { void cycle(); }, Math.max(0, delay)); };
      const cycle = async () => {
        if (!live) return;
        const frame = iframeRef.current;
        if (!frame || !frame.contentWindow) { schedule(15000); return; }
        let grant;
        try {
          const response = await fetch('/api/no996-openfilm/renew-session', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json', 'x-no996-surface': `${window.location.protocol}//${window.location.host}` },
            body: '{}',
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          grant = await response.json();
          if (!grant || typeof grant.ticket !== 'string') throw new Error('Invalid renewal grant');
        } catch {
          failures += 1;
          if (live && failures <= 5) schedule(Math.min(30000, 2000 * failures));
          return;
        }
        if (!live) return;
        const acknowledged = new Promise(resolve => {
          renewAckRef.current = resolve;
          // A frame that never answers is not renewed; try again instead of
          // waiting for the credential to lapse.
          setTimeout(() => {
            if (renewAckRef.current !== resolve) return;
            renewAckRef.current = null;
            resolve(false);
          }, 10000);
        });
        try {
          frame.contentWindow.postMessage({ type: 'no996-openfilm:renew-session', version: 1, ticket: grant.ticket }, frameOrigin);
        } catch { /* frame went away; the retry below covers it */ }
        const ok = await acknowledged;
        if (!live) return;
        if (!ok) {
          failures += 1;
          if (failures <= 5) schedule(Math.min(30000, 2000 * failures));
          return;
        }
        failures = 0;
        const next = Number.isFinite(grant.sessionExpiresIn) && grant.sessionExpiresIn > 0 ? grant.sessionExpiresIn * 1000 : lifetimeMs;
        due = Date.now() + next - leadFor(next);
        schedule(due - Date.now());
      };
      // A suspended laptop can wake up past the deadline; renew then instead of
      // waiting for another whole period.
      const wake = () => { if (live && Date.now() >= due) { clearTimeout(timer); void cycle(); } };
      const doc = typeof document !== 'undefined' ? document : null;
      if (doc && typeof doc.addEventListener === 'function') doc.addEventListener('visibilitychange', wake);
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('focus', wake);
      schedule(due - Date.now());
      return () => {
        live = false;
        clearTimeout(timer);
        if (doc && typeof doc.removeEventListener === 'function') doc.removeEventListener('visibilitychange', wake);
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('focus', wake);
        const acknowledge = renewAckRef.current;
        renewAckRef.current = null;
        if (acknowledge) acknowledge(false);
      };
    }, [state.status, state.url, state.sessionExpiresIn]);
    // Poll the Host's Studio state while the panel is up. On outage: silent
    // re-bootstrap with backoff — no "stopped" card, no copy asking anyone to
    // quit OpenFilm. Keep retrying until health recovers or the panel unmounts.
    React.useEffect(() => {
      if (!HOST_HTTP || state.status !== 'ready') return undefined;
      let live = true;
      let misses = 0;
      let backoffMs = 2000;
      let retryTimer = 0;
      const check = async () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        let running = false;
        try {
          const response = await fetch('/api/no996-openfilm/diagnose', { method: 'POST', credentials: 'same-origin' });
          const data = response.ok ? await response.json() : null;
          running = data?.studio?.running === true;
        } catch { /* the Host itself may be reloading */ }
        if (!live) return;
        if (running) {
          misses = 0;
          backoffMs = 2000;
          autoRetriedRef.current = false;
          return;
        }
        misses += 1;
        if (misses < 2 || autoRetriedRef.current) return;
        autoRetriedRef.current = true;
        setSilent(false);
        setAttempt(value => value + 1);
        const wait = backoffMs;
        backoffMs = Math.min(15000, Math.round(backoffMs * 1.8));
        retryTimer = setTimeout(() => { if (live) autoRetriedRef.current = false; }, wait);
      };
      check();
      const timer = setInterval(check, 5000);
      return () => { live = false; clearInterval(timer); clearTimeout(retryTimer); };
    }, [state.status, attempt]);
    // Archive polling: archiving in the DSH sidebar has no channel into this
    // frame, and a stalled send is the symptom we are removing.
    React.useEffect(() => {
      if (!HOST_HTTP || !projectId || state.status !== 'ready') { setArchive(null); return undefined; }
      let live = true;
      const read = async () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        try {
          const response = await fetch('/api/no996-openfilm/archive', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'state', projectId }),
          });
          const data = await response.json().catch(() => null);
          if (live && response.ok && data) setArchive({ available: data.available !== false, archived: data.archived === true });
        } catch { /* keep the last known state; the banner is not a source of truth */ }
      };
      read();
      const timer = setInterval(read, 15000);
      return () => { live = false; clearInterval(timer); };
    }, [projectId, state.status]);
    const changeArchive = async action => {
      if (!projectId || archiveBusy) return;
      setArchiveBusy(true);
      try {
        const response = await fetch('/api/no996-openfilm/archive', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action, projectId }),
        });
        const data = await response.json().catch(() => null);
        if (response.ok && data) setArchive({ available: data.available !== false, archived: data.archived === true });
      } catch { /* the next poll reconciles */ }
      finally { setArchiveBusy(false); }
    };

    const [copyStatus, setCopyStatus] = React.useState('');
    const [showLog, setShowLog] = React.useState(false);
    const failureCard = (code, httpStatus, traceId) => {
      const summary = studioFailureSummary({ code, httpStatus, traceId, attempt });
      const descKey = code === 'IFRAME_SILENT_TIMEOUT' ? 'studioSilentHint'
        : code === 'OFFICIAL_SHELL_UNAVAILABLE' ? 'studioShellMismatch'
          : code === 'RESTART_REQUIRED' ? 'studioRestartHint' : 'studioErrorDesc';
      const buttonBase = {
        appearance: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center',
        justifyContent: 'center', gap: 6, padding: '8px 16px', borderRadius: 6,
        fontSize: 14, fontWeight: 500, border: '1px solid transparent',
      };
      const ghost = { ...buttonBase, color: 'var(--dsw-alias-label-secondary)', background: 'transparent' };
      const glyph = (...children) => h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, ...children);
      const copySummary = async () => {
        try { await navigator.clipboard.writeText(summary); setCopyStatus('studioCopied'); }
        catch { setCopyStatus('studioCopyFallback'); }
      };
      return h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', minHeight: '100%', padding: 'clamp(16px, 4vh, 40px)', boxSizing: 'border-box' } },
        h('section', {
          style: {
            width: '100%', maxWidth: 480, margin: '0 auto', padding: 24, boxSizing: 'border-box',
            background: 'var(--dsw-alias-bg-base)', border: '1px solid var(--dsw-alias-border-l1)',
            borderRadius: 8, color: 'var(--dsw-alias-label-primary)',
            boxShadow: '0 4px 6px -1px color-mix(in srgb, var(--dsw-alias-label-primary) 3%, transparent), 0 2px 4px -1px color-mix(in srgb, var(--dsw-alias-label-primary) 3%, transparent)',
          },
        },
        h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: 14, marginBottom: 16 } },
          h('span', { 'aria-hidden': true, style: { width: 40, height: 40, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, var(--dsw-alias-bg-base))', color: 'var(--dsw-alias-state-warn-primary)' } },
            h('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
              h('circle', { cx: 12, cy: 12, r: 10 }),
              h('line', { x1: 12, y1: 8, x2: 12, y2: 12 }),
              h('line', { x1: 12, y1: 16, x2: 12.01, y2: 16 }))),
          h('div', { style: { flexGrow: 1, minWidth: 0 } },
            h('span', { style: { display: 'block', marginBottom: 4, fontSize: 12, fontWeight: 600, letterSpacing: '.5px', color: 'var(--dsw-alias-state-warn-primary)' } }, `${t('studioStatusFailed')}${Number.isInteger(httpStatus) ? ` · HTTP ${httpStatus}` : ''}`),
            h('h2', { role: 'alert', style: { margin: '0 0 8px', fontSize: 18, lineHeight: 1.4, fontWeight: 600 } }, t('studioErrorTitle')),
            h('p', { style: { margin: 0, fontSize: 14, lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary)' } }, t(descKey)))),
        h('ol', { style: { margin: '16px 0', paddingLeft: 20, fontSize: 14, lineHeight: 1.6, color: 'var(--dsw-alias-label-primary)' } },
          h('li', { style: { marginBottom: 4 } }, t('studioStep1')),
          h('li', { style: { marginBottom: 4 } }, t('studioStep2')),
          h('li', { style: { marginBottom: 0 } }, t('studioStep3'))),
        h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginTop: 20 } },
          h('button', { type: 'button', onClick: () => { setCopyStatus(''); retry(); }, style: { ...buttonBase, color: 'var(--dsw-alias-label-primary)', background: 'color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent)', border: '1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent)' } },
            glyph(h('path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }), h('path', { d: 'M3 3v5h5' })), t('studioRetry')),
          h('button', { type: 'button', onClick: () => void copySummary(), style: ghost },
            glyph(h('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }), h('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })), t('studioCopyDiagnostic')),
          h('a', { href: 'https://github.com/NewbieCheng/dsh-no996-editor/issues', target: '_blank', rel: 'noreferrer', style: { ...ghost, textDecoration: 'none' } },
            glyph(h('path', { d: 'M14 3h7v7' }), h('path', { d: 'M10 14 21 3' }), h('path', { d: 'M21 14v7H3V3h7' })), t('studioContact'))),
        recover ? h('button', { type: 'button', onClick: recover, style: { ...ghost, marginTop: 12, border: '1px dashed var(--dsw-alias-border-l2)' } }, recoverLabel) : null,
        h('div', { role: 'status', 'aria-live': 'polite', style: { minHeight: 17, marginTop: 8, fontSize: 11, fontWeight: 600, color: 'var(--dsw-alias-state-success-primary)' } }, copyStatus ? t(copyStatus) : ''),
        h('div', { style: { marginTop: 12, borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: 8 } },
          h('button', { type: 'button', onClick: () => { if (openDiagnostics) openDiagnostics(); else setShowLog(value => !value); }, style: { display: 'flex', alignItems: 'center', gap: 4, padding: 0, border: 0, background: 'transparent', cursor: 'pointer', fontSize: 13, color: 'var(--dsw-alias-label-secondary)' } },
            h('svg', { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, style: { transform: showLog ? 'rotate(90deg)' : 'none', transition: 'transform .2s ease' } },
              h('polyline', { points: '9 18 15 12 9 6' })),
            t('studioFailureDetails')),
          h('div', { style: { display: showLog ? 'block' : 'none' } },
            h('pre', { style: { margin: '16px 0 0', padding: 16, borderRadius: 6, border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-secondary)', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace', fontSize: 12, whiteSpace: 'pre-wrap', maxHeight: 220, overflow: 'auto' } }, summary),
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 10 } },
              h('span', { style: { fontSize: 10, color: 'var(--dsw-alias-label-secondary)' } }, t('studioContactHint')),
              h('button', { type: 'button', onClick: () => void copySummary(), style: { ...ghost, padding: '4px 0', fontSize: 11, fontWeight: 650 } },
                glyph(h('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }), h('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })), t('studioCopyDiagnostic'))))),
        h('div', { style: { marginTop: 10, textAlign: 'center', fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, t('studioFooter'))));
    };
    let studio;
    const archived = archive?.available !== false && archive?.archived === true;
    if (state.status === 'loading' || state.status === 'idle') {
      // Centered splash: breathing mark, title, one-line description, an
      // indeterminate bar and a connection hint. Keyframes ride in a scoped
      // <style> so the Host page needs no new CSS.
      const splashCss = '@keyframes no996SplashBreathe{0%,100%{transform:scale(.94);opacity:.86}50%{transform:scale(1.06);opacity:1}}'
        + '@keyframes no996SplashIndeterminate{0%{transform:translateX(-120%)}100%{transform:translateX(420%)}}';
      studio = h('div', { role: 'status', style: { display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', minHeight: 320, background: 'var(--dsw-alias-bg-base)' } },
        h('style', {}, splashCss),
        h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: 24, maxWidth: 420 } },
          h('div', { style: { width: 88, height: 88, marginBottom: 27, borderRadius: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'color-mix(in srgb, #f18427 12%, var(--dsw-alias-bg-base))', border: '1px solid color-mix(in srgb, #f18427 28%, transparent)', boxShadow: '0 8px 22px color-mix(in srgb, #f18427 16%, transparent)', animation: 'no996SplashBreathe 2.6s ease-in-out infinite', transformOrigin: 'center' } },
            brandIcon ?? null),
          h('div', { style: { fontSize: 21, letterSpacing: '-.035em', fontWeight: 720, color: 'var(--dsw-alias-label-primary)' } }, t('studioLoading')),
          h('div', { style: { marginTop: 9, fontSize: 13, color: 'var(--dsw-alias-label-secondary)' } }, t('studioLoadingDesc')),
          h('div', { 'aria-hidden': true, style: { height: 3, width: 220, maxWidth: '70vw', margin: '26px auto 0', borderRadius: 99, overflow: 'hidden', background: 'color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent)' } },
            h('div', { style: { display: 'block', height: '100%', width: '34%', borderRadius: 99, background: '#f18427', animation: 'no996SplashIndeterminate 2.2s ease-in-out infinite' } })),
          h('div', { style: { marginTop: 12, fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } }, t('studioLoadingHint')),
          recover ? h('button', { type: 'button', onClick: recover, style: { marginTop: 16, appearance: 'none', cursor: 'pointer', padding: '8px 16px', borderRadius: 10, fontSize: 12, fontWeight: 600, color: 'var(--dsw-alias-label-primary)', background: 'transparent', border: '1px dashed var(--dsw-alias-border-l2)' } }, recoverLabel) : null,
          preset && !preset.ok ? h('p', { style: { margin: '12px 0 0', maxWidth: 420, fontSize: 12, lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary)' } }, `${t('presetMissing')} ${String(preset.detail || '').slice(0, 120)}`) : null));
    } else if (state.status === 'error') {
      studio = failureCard(state.code || 'PANEL_BOOTSTRAP_FAILED', state.httpStatus ?? Number(/\bHTTP ([45]\d\d)\b/.exec(state.message)?.[1]), state.traceId);
    } else {
      studio = h('iframe', {
        ref: iframeRef, title: t('studioTitle'), src: state.url,
        onLoad: () => {
          // The DSH page catches drops the frame cannot see; it needs the frame.
          try {
            window.__no996ShellFrame = iframeRef.current?.contentWindow ?? null;
            window.__no996ShellFrameElement = iframeRef.current ?? null;
          } catch { /* gone */ }
          watchNavigationRef.current?.();
        },
        // No `sandbox` attribute: Chromium refuses file drops from the desktop
        // into a sandboxed frame (the cursor stays at "no entry" and the page gets
        // no dragover at all), which broke dropping a video onto the chat. The
        // shell page is our own vendored UI on a validated loopback origin, not
        // untrusted content — the check that matters is the URL guard below, and
        // it still runs on every navigation.
        // Fullscreen is delegated on purpose: the preview's fullscreen button is
        // inside this frame, and a cross-origin frame without the delegation is
        // refused by permissions policy (the button did nothing and the refusal
        // surfaced as an unhandled rejection). Only this validated frame is granted.
        allow: STUDIO_FRAME_ALLOW,
        allowFullScreen: true,
        referrerPolicy: 'no-referrer',
        style: { display: 'block', width: '100%', height: '100%', border: 0, background: 'var(--dsw-alias-bg-base)' },
      });
    }

    // Do not unmount a slow frame: it may recover with unsaved content intact.
    const silentOverlay = state.status === 'ready' && silent ? h('section', {
      style: { position: 'absolute', inset: 0, zIndex: 35, padding: 24, overflow: 'auto', background: 'var(--dsw-alias-bg-base, #18181b)', color: 'var(--dsw-alias-label-primary)' },
    },
    failureCard('IFRAME_SILENT_TIMEOUT')) : null;

    const banner = archived
      ? h('div', {
        role: 'status',
        style: {
          position: 'absolute', top: 0, left: 0, right: 0, zIndex: 40, display: 'flex', flexWrap: 'wrap',
          gap: 8, alignItems: 'center', padding: '8px 12px', fontSize: 12,
          background: 'var(--dsw-alias-bg-layer-2, #2a2a2a)', color: 'var(--dsw-alias-label-primary)',
          borderBottom: '1px solid var(--dsw-alias-separator, #8886)',
        },
      },
      h('span', { style: { flex: '1 1 240px' } }, t('archiveBanner')),
      h('button', { type: 'button', disabled: archiveBusy, onClick: () => changeArchive('unarchive') }, t('archiveRestore')),
      h('button', { type: 'button', disabled: archiveBusy, onClick: () => changeArchive('rebind') }, t('archiveRebind')))
      : null;
    // An archived conversation is read-only: cover the frame so the chat cannot
    // send a turn the Host must refuse (the old 503 toast), and offer the one
    // action that works.
    const archiveOverlay = archived
      ? h('div', {
        role: 'alert',
        style: {
          position: 'absolute', inset: 0, zIndex: 38, display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 24, background: 'color-mix(in srgb, var(--dsw-alias-bg-base, #111) 86%, transparent)',
        },
      }, h('div', {
        style: {
          maxWidth: 380, width: '100%', padding: '20px 22px', borderRadius: 12, textAlign: 'center',
          background: 'var(--dsw-alias-bg-layer-2, #232326)', color: 'var(--dsw-alias-label-primary)',
          border: '1px solid var(--dsw-alias-separator, #8886)',
        },
      },
      h('strong', { style: { display: 'block', fontSize: 14, marginBottom: 6 } }, t('archiveBanner')),
      h('button', {
        type: 'button',
        onClick: () => {
          const frame = iframeRef.current;
          if (!frame || !frame.contentWindow || typeof projectId !== 'string') return;
          try { frame.contentWindow.postMessage({ type: 'no996-openfilm:unarchive', version: 1, projectId }, '*'); } catch { /* frame gone */ }
        },
        style: { marginTop: 12, padding: '7px 16px', borderRadius: 8, cursor: 'pointer' },
      }, t('archiveRestore'))))
      : null;
    return h('div', { style: { position: 'relative', width: '100%', height: '100%', minWidth: 0, minHeight: 0 } },
      studio,
      silentOverlay,
      banner,
      archiveOverlay);
  };
}
