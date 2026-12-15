import { isBrowserPeer } from '../browser-admission.mjs';
// The diagnose route: one JSON answer to "why does the panel show nothing".
//
// It deliberately reports evidence, not guesses — Studio health, preset activation,
// proxy diagnostics, archive availability, bridge counters, permission store, and
// per-turn frames. It is also the only place that logs a health change, so the
// previous value lives here now.
export function createDiagnoseRoute({
  ctx,
  register,
  track,
  log,
  officialShell,
  archive,
  bridgeTrace,
  runtime,
  permissions,
  agentService,
  getLastProxy,
  // What the child's instruction chain would read, and who it is told to be: the
  // two facts behind "the agent talks about the repository" (see
  // src/instruction-inventory.mjs). Optional so older callers keep working.
  instructions = null,
  projectPathOf = null,
  // What the kernel CLI is being told on its default port: `held` means a shell-run
  // `openfilm open` cannot start a second Studio; `occupied` means a real (or
  // leftover) Studio owns the port and the CLI would use that one. A function keeps
  // the guard's construction order free (see studio-controller assembly).
  cliGuard = null,
  // What this plugin grants the Studio frame for microphone dictation. The OS /
  // DSH desktop grant is outside the plugin; this reports the part we own so a
  // denied mic can be told apart from a delegation that was turned off.
  mic = null,
}) {
  const guardStatus = () => {
    try {
      const guard = typeof cliGuard === 'function' ? cliGuard() : cliGuard;
      return guard?.status?.() ?? null;
    } catch { return null; }
  };
  let lastHealthRunning;
  const unregisterDiagnose = track(register({
    kind: 'exact', path: '/api/no996-openfilm/diagnose',
    async handler(req, res) {
      res.setHeader('cache-control', 'no-store');
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      const admission = ctx.connection.admit({ headers: req.headers });
      if ('rejection' in admission || !isBrowserPeer(ctx, req.headers, admission.peer)) { res.writeHead(403).end('{}'); return; }
      const proxy = await getLastProxy()?.catch(() => undefined);
      // Which project the page is asking about, if it named one. Both the turn
      // record and the grouping state are per project.
      const diagnoseRequest = await (async () => {
        try {
          const chunks = [];
          for await (const chunk of req) { chunks.push(chunk); if (Buffer.concat(chunks).byteLength > 4096) return {}; }
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          const projectId = typeof parsed?.projectId === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(parsed.projectId) ? parsed.projectId : '';
          const conversation = typeof parsed?.conversation === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(parsed.conversation) ? parsed.conversation : '';
          return { projectId, conversation };
        } catch { return {}; }
      })();
      const diagnoseProject = diagnoseRequest.projectId ?? '';
      const diagnoseConversation = diagnoseRequest.conversation ?? '';
      // Whether the video-editing preset actually activated, not just whether its
      // row exists: the roster carries each preset's activation diagnostic.
      let preset = null;
      try {
        const registry = ctx.get?.('agentPresets');
        const roster = typeof registry?.list === 'function' ? await registry.list() : [];
        const found = roster.find(item => item?.id === 'openfilm-video-editing');
        preset = found ? { id: 'openfilm-video-editing', ok: !found.error && !found.failure, detail: String(found.error ?? found.failure ?? 'ok').slice(0, 200) } : { id: 'openfilm-video-editing', ok: false, detail: 'not registered' };
      } catch (error) { preset = { id: 'openfilm-video-editing', ok: false, detail: String(error?.message || error).slice(0, 200) }; }
      const studio = await runtime.health();
      if (studio.running !== lastHealthRunning) {
        log.info('studio-health', { running: studio.running });
        lastHealthRunning = studio.running;
      }
      const body = JSON.stringify({
        mode: officialShell ? 'official' : 'dsh',
        studio,
        // Whether a shell-run OpenFilm CLI is kept from starting a second Studio.
        cli: guardStatus(),
        // The microphone grant we delegate to the Studio frame. A `micDenied`
        // failure is an OS/app setting, not a plugin permission we can flip.
        mic: typeof mic === 'function' ? mic() : mic,
        preset,
        proxy: proxy?.diagnostics?.() ?? null,
        // Whether this Host can see DSH's archive set, and how many Sessions it
        // currently hides. A zero count on an available watcher means "none".
        archive: { available: archive.available, archivedCount: archive.archivedIds().length },
        // The three-link evidence for "the panel shows nothing": what the bridge
        // published, whether a live stream took it, and what the page counted.
        bridge: bridgeTrace.snapshot(),
        // Whether this build can switch a Session's permission at all, and what it
        // offers — the first thing to check when the consent card stays silent.
        permission: await (async () => {
          try {
            const store = await permissions();
            return { available: store.available(), names: store.names() };
          } catch (error) { return { available: false, error: String(error?.code ?? 'PERMISSION_UNAVAILABLE') }; }
        })(),
        // Per-turn evidence for "the panel shows nothing": frames received, updates
        // emitted, and which frames died in translation. Without this, exhausted
        // agent output and dropped events look identical.
        turns: agentService ? agentService.diagnose(diagnoseProject, diagnoseConversation) : null,
        // Who the agent is told to be, and which instruction files it reads. A film
        // chat must not carry a repository's manual: `outside` lists files above the
        // film folder that the chain would have read, so a regression shows here.
        instructions: await (async () => {
          if (!instructions || !diagnoseProject) return null;
          try {
            const path = projectPathOf ? await projectPathOf(diagnoseProject) : null;
            if (typeof path !== 'string' || !path) return null;
            return { ...instructions(path), conversation: diagnoseConversation };
          } catch (error) { return { error: String(error?.code ?? error?.message ?? error).slice(0, 120) }; }
        })(),
        // Whether the conversation is really grouped under the project's folder.
        grouping: 'acp',
        // The last few events, so a support message can carry the history that
        // explains the symptom without asking for a file path.
        log: { file: log.file, tail: log.tail(12) },
      });
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) }).end(body);
    },
  }));

  return { disposers: [unregisterDiagnose] };
}
