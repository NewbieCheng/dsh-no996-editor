import { isBrowserPeer } from './studio-controller/browser-admission.mjs';
import { projectTemplateContext } from '../film/template-reference.mjs';
import { filmSkillCatalog, skillListing } from '../native/film-skill-selection.mjs';
import { createElevationProbe } from '../host/elevation.mjs';
import { OPENFILM_VERSION, createStudioRuntime } from './studio-runtime.mjs';
import { LIVE_CHANNELS, createRuntimePreview, createRuntimePreviewTool } from './runtime-preview.mjs';
import { createEditingWorkerRuntime } from '../editing-runtime/worker-runtime.mjs';
import { createCharacterTheaterProject, createTimelineDemoProject } from '../film/runtime-timeline.mjs';
import { createSpokenCreation, spokenCreationResult } from './spoken-creation.mjs';
import { BRAND_RPC_CHANNELS, createBrandRpc } from './brand-rpc.mjs';
import { openBrandMemory } from '../host/brand-memory.mjs';
import { studioSystemCode } from './studio-proxy/upstream.mjs';
import { createHostComponentDetector } from '../host/host-components.mjs';
import { createBlankOfficialProject, finishTemplateCreation, installTemplate, listTemplates } from '../official/official-templates.mjs';
import {
  balanceCachePatch,
  balanceFromPrefs,
  clearBalanceCachePatch,
  createPreferencesStore,
  onboardingCopy,
  productMeta,
} from '../host/preferences.mjs';
import { createToolInstaller } from '../tools/tool-installer.mjs';
import { createComponentUpdates } from '../host/component-updates.mjs';
import { createOfflineTemplateProject, listOfflineTemplates } from '../official/offline-pack-templates.mjs';
import { installedOfflineAssetVersion } from '../film/offline-asset-store.mjs';
import { augmentPath } from '../host/download-sources.mjs';
import { configureChromiumCache, createChromiumSetup } from '../host/chromium-setup.mjs';
import { applyStudioLibraryPatch } from './studio-library-patch.mjs';
import { readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { basename, dirname, join } from 'node:path';
import { homedir, tmpdir } from 'node:os';

// The running Host's own build identity. A plugin reload that re-imports this
// module rewrites the marker; a stale marker proves the process kept old code.
// Read fresh on every evaluation: require() caches JSON, which made this
// report the version from the first load after a hot reload.
const HOST_VERSION = (() => { try { return String(JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version); } catch { return 'unknown'; } })();

const templatesRoot = fileURLToPath(new URL('../../vendor/templates/', import.meta.url));
const externalTemplateRoot = () => join(homedir(), '.openfilm', 'Templates');

/** The ACP path is the default; an explicit 0 is the escape hatch. */
/** Page events the Host will record; anything else is refused. */
const CLIENT_EVENTS = new Set(['recovery-shown', 'restart-click', 'picker-placed', 'session-expired', 'permission-shown', 'permission-chosen', 'switch-lost', 'switch-remounted', 'agent-attach-failed']);
import { startDesktopLoopback } from './desktop-loopback.mjs';
import { createDiagnosticLog } from '../host/diagnostic-log.mjs';
import { isReleasePackage } from '../host/distribution.mjs';
import { createDshAskAgent } from '../host/dsh-ai.mjs';
import { reportPresetStatus } from '../host/preset-report.mjs';
import { createGuideTool } from '../tools/guide-tool.mjs';
import { FILM_PRESET, isFilmAgent } from '../native/film-mode.mjs';
import { phaseOfWorkMode } from '../native/work-mode.mjs';
import { createModeService } from '../native/mode-service.mjs';
import { summarizeCatalogForMode } from '../native/step-policy.mjs';
import { createFilmToolRegistrar } from './register-film-tools.mjs';
import { CHAT_DIAG_EVENTS, TOOL_MODE_DIAG_EVENTS, WORKBENCH_DIAG_EVENTS, createFilmTrace } from '../host/film-trace.mjs';
const CHAT_DIAG_EVENT_SET = new Set([...CHAT_DIAG_EVENTS, ...TOOL_MODE_DIAG_EVENTS, ...WORKBENCH_DIAG_EVENTS]);
import { createStoryboardTool } from '../tools/storyboard-tool.mjs';
import { createTemplateTool } from '../tools/template-tool.mjs';
import { createBrandTool } from '../tools/brand-tool.mjs';
import { createLocalTemplateStore } from '../official/local-template-store.mjs';
import { createTemplateRecipeRpc, RECIPE_RPC_CHANNELS } from './template-recipe-rpc.mjs';
import { templateCatalog, templateDetails } from '../film/template-catalog.mjs';

import { readActiveTemplates, writeActiveTemplates } from '../film/template-prompts.mjs';
import { PERSONA } from '../native/openfilm-persona.mjs';
import { instructionChain } from '../native/instruction-inventory.mjs';
import { createStudioHttp } from './studio-http.mjs';
import { createFrameTool } from '../tools/frame-tool.mjs';
import { createFilmTool } from '../tools/film-tool.mjs';
import { createFontsTool } from '../tools/fonts-tool.mjs';
import { createLibraryTool } from '../tools/library-tool.mjs';
import { createVisionTools } from '../tools/vision-tool.mjs';
import { createGetTool } from '../tools/get-tool.mjs';

import { createClipTool } from '../tools/clip-tool.mjs';
import { createBatchTool } from '../tools/batch-tool.mjs';import { createAssetsTool } from '../tools/assets-tool.mjs';
import { createAudioTool } from '../tools/audio-tool.mjs';
import { createExportDeliveryTracker, createExportTool, exportConfirmationTitle } from '../tools/export-tool.mjs';
import { createCliTool } from '../tools/cli-tool.mjs';
import { createTranscribeTool } from '../tools/transcribe-tool.mjs';
import { createKitTool } from '../tools/kit-tool.mjs';
import { createRhythmTool } from '../tools/rhythm-tool.mjs';
import { createSfxTool } from '../tools/sfx-tool.mjs';
import { createModeTool } from '../tools/mode-tool.mjs';
import { createTranscribeService } from '../asr/transcribe-service.mjs';
import { refineTranscript } from '../asr/asr-refine.mjs';
import { resolveOfficialShell } from '../official/official-shell.mjs';
import { createBindingRecovery } from '../native/session/recovery.mjs';
import { createSessionGateway } from '../native/session/gateway.mjs';
import { createOfficialChatRpc } from '../official/official-chat-rpc.mjs';
import { createProjectWorkTreeLoader } from '../project/work-tree-loader.mjs';
import { resolveWorkPreview } from '../project/work-preview.mjs';
import { createOfficialEventHub } from '../official/official-event-hub.mjs';
import { createOfficialApprovals } from '../official/official-approvals.mjs';
import { createDshNativeAgentService } from '../native/dsh-native-agent-service.mjs';
import { createProjectStarters } from '../native/starter-prompts.mjs';
import { createDshSessionStore } from '../native/dsh-session-store.mjs';
import { createEditingPrefs } from '../project/editing-prefs.mjs';
import { createProjectTrash } from '../project/project-trash.mjs';
import { createEditingProjectDelete } from '../project/editing-project-delete.mjs';
import { buildEditingProjects } from '../project/editing-sessions.mjs';
import { ensureProjectInstructions, upgradeProjectInstructions } from '../project/project-instructions.mjs';
import { attachOfficialEventStream } from '../official/official-event-stream.mjs';
import { z } from 'zod';
import { realpath } from 'node:fs/promises';
import { registerTemplateBridge } from '../film/template-bridge.mjs';
import { registerArchiveBridge } from '../project/archive-bridge.mjs';
import { registerAuthBridge, dispatchAuthAction } from '../auth/auth-bridge.mjs';
import { createWorkbenchAuth, parseAuthActionBody } from '../auth/workbench-auth.mjs';
import { createLoginRememberStore } from '../auth/login-remember.mjs';
import { installVoiceBridgeGlobal } from '../voice/voice-bridge.mjs';
import { createNo996StudioBridge } from '../media/no996-studio-bridge.mjs';
import { createNo996VoiceSettings } from '../voice/no996-voice-settings.mjs';
import { installNo996Provider, preferNo996Defaults } from '../voice/install-no996-provider.mjs';
import { createArchiveWatcher } from '../project/workspace-archive.mjs';
import { createEditingAssetIndex } from '../editing-runtime/editing-assets.mjs';
import { createEditingWorkspaceCatalog } from '../editing-runtime/editing-workspaces.mjs';
import { createSessionTrash } from '../editing-runtime/session-trash.mjs';
import { createPluginLog } from '../host/plugin-log.mjs';
import { createBridgeTrace } from '../host/bridge-trace.mjs';
import { createChatTrace } from '../host/chat-trace.mjs';
import { createSessionPermissions } from '../official/official-permission.mjs';
import { createProjectFiles } from '../project/project-files.mjs';
import { readJsonBody } from './studio-controller/http-body.mjs';
import { createRouter } from './studio-controller/router.mjs';
import { createAssetRoutes } from './studio-controller/routes/assets.mjs';
import { createCreationLibrary } from '../host/creation-library.mjs';
import { registerCreationLibraryRoute } from './studio-controller/routes/creation-library.mjs';
import { createCapabilitySettings } from '../host/capability-settings.mjs';
import { createCapabilityPolicy } from '../host/creation-capabilities.mjs';
import { registerCapabilityRoute } from './studio-controller/routes/capabilities.mjs';
import { registerAgentExtensionsRoute } from './studio-controller/routes/agent-extensions.mjs';
import { createBootstrapRoute } from './studio-controller/routes/bootstrap.mjs';
import { createDiagnoseRoute } from './studio-controller/routes/diagnose.mjs';
import { createDiagLogsController } from './studio-controller/routes/diag-logs.mjs';
import { createEnvironmentRoute } from './studio-controller/routes/environment.mjs';
import { createBackendRestart } from './restart-backend.mjs';
import { createDiagnosticsRoutes } from './studio-controller/routes/diagnostics.mjs';
import { createEditingRoutes } from './studio-controller/routes/editing.mjs';
import { createBatchRoutes } from './studio-controller/routes/batch.mjs';
import { createPerfRoutes } from './studio-controller/routes/perf.mjs';
import { createFilmModeRoutes } from './studio-controller/routes/film-mode.mjs';
import { createBrandRoutes } from './studio-controller/routes/brand.mjs';
import { createPerfMetrics } from '../host/perf-metrics.mjs';
import { openBatchStore } from '../batch/batch-store.mjs';
import { createBatchService } from '../batch/service.mjs';
import { createStudioBatchPort } from '../batch/studio-port.mjs';
import { createExecutionPort } from '../collaboration/execution-port.mjs';
import { createTeamPort } from '../collaboration/team-port.mjs';
import { resolveLiveSessionIdentity } from '../collaboration/session-identity.mjs';
import { createEditingArchiveBatch } from '../project/editing-archive-batch.mjs';
import { createSystemRoutes } from './studio-controller/routes/system.mjs';
import { createTurnLog } from './studio-controller/turns.mjs';
import { buildFallbackPayload } from '../host/fallback-prompt.mjs';
import { createVisionPackManager, VISION_PACK_ID } from '../vision/vision-pack.mjs';
import { createVisionAuthStore, computeSourceRevision } from '../host/vision-auth-store.mjs';
import { createStudioCliGuard } from './studio-cli-guard.mjs';
import { createModelCatalogService } from '../host/model-catalog-service.mjs';
import { createAsrChoiceResolver } from '../native/asr-choice.mjs';
import { micFailureCode } from '../native/mic-failure.mjs';
import { micDelegation } from './mic-delegation.mjs';
import { createWorkbenchSearchRouter } from '../native/search-routing.mjs';
import { checkEditableDeliverable } from '../film/editable-check.mjs';
import { mountShellRoutes } from '../official/shell-static.mjs';

/**
 * Host-only route and Studio lifecycle. `createProxy` receives the private
 * upstream instance; only its key-free editor origin may reach the browser.
 * The proxy must enforce its own cookie, Host, Origin and WebSocket checks.
 * This is a localhost integration, not an OS or network sandbox.
 */
const isElevated = createElevationProbe();

export function createStudioController(ctx, createProxy, {
  officialShell = false,
  workbenchAuth: providedAuth = null,
  onAuthChanged = undefined,
  searchProvider = undefined,
  draftTool = undefined,
  registerWalletDirtyListener = undefined,
  editingWorkerBridge = null,
  editingWorkerUpstream = null,
} = {}) {
  const log = createPluginLog();
  // Created before anything that reads it: reading a `const` declared further down
  // is a TDZ crash at assembly (the hazard router.mjs was split out to avoid), and it
  // takes the whole plugin down — every RPC then answers 503. Starting the listener
  // is deferred to the host-start block below; construction only reads the env.
  const studioCliGuard = createStudioCliGuard({
    port: Number(process.env.NO996_STUDIO_CLI_GUARD_PORT || 4747),
    log,
    enabled: () => process.env.NO996_STUDIO_CLI_GUARD !== 'off',
  });
  const diagLog = createDiagnosticLog({ pluginVersion: HOST_VERSION });
  // What the bridge actually published to the panel, and what the page reported
  // receiving. Read through /diagnose; never exposed as user content.
  const bridgeTrace = createBridgeTrace();
  const openedAt = Date.now();
  if (!ctx?.connection || !ctx?.webServer || typeof createProxy !== 'function') throw new TypeError('Connection, webServer and proxy are required');
  if (typeof officialShell !== 'boolean') throw new TypeError('officialShell must be a boolean');
  if (editingWorkerBridge !== null && (typeof editingWorkerBridge?.rpc !== 'function' || typeof editingWorkerBridge?.events !== 'function')) {
    throw new TypeError('editingWorkerBridge must provide rpc and events');
  }
  if (editingWorkerUpstream !== null && (typeof editingWorkerUpstream?.start !== 'function' || typeof editingWorkerUpstream?.close !== 'function' || typeof editingWorkerUpstream?.setPublicOrigins !== 'function')) {
    throw new TypeError('editingWorkerUpstream must provide start, close and setPublicOrigins');
  }
  const webOrigin = ctx.webServer.getOrigin();
  const origin = new URL(webOrigin);
  if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || !origin.port || ctx.connection.allowsRemoteAuthorities) {
    throw new Error('OpenFilm integration requires a local HTTP DSH origin');
  }
  let upstream;
  let disposed = false;
  let lastHealthRunning;
  // The one live view of DSH's durable archive set. Optional: a profile without
  // the Workspace registry reports `available: false` instead of guessing.
  const releaseBuild = isReleasePackage();
  const guestAllowed = !releaseBuild && process.env.NO996_OPENFILM_ALLOW_GUEST === '1';
  const archive = createArchiveWatcher(ctx);
  const workbenchAuth = providedAuth || createWorkbenchAuth({
    dev: !releaseBuild && process.env.NO996_OPENFILM_DEV === '1',
    allowGuest: guestAllowed,
  });
  let walletDirtyAt = 0;
  const markWalletDirty = () => { walletDirtyAt = Date.now(); };
  registerWalletDirtyListener?.(markWalletDirty);
  const voiceBridge = createNo996StudioBridge({ auth: workbenchAuth, onWalletDirty: markWalletDirty });
  const disposeVoiceBridge = installVoiceBridgeGlobal(voiceBridge);
  const voiceSettings = createNo996VoiceSettings({ auth: workbenchAuth, bridge: voiceBridge });
  const refreshVoiceChoice = () => {
    voiceSettings.invalidate();
    return voiceSettings.prepare().then(
      choice => { log.info('no996-voice-ready', { status: choice.status, automatic: choice.automatic }); },
      error => { log.warn('no996-voice-ready', { message: String(error?.message || error).slice(0, 200) }); },
    );
  };
  void refreshVoiceChoice();
  const installVoiceProvider = installNo996Provider().then(async (info) => {
    if (info.written) log.info('no996-provider-installed', { file: info.providerFile });
    // Official added.mjs drops providers with empty id/name/env — catch that here.
    try {
      const mod = await import(`${pathToFileURL(info.providerFile).href}?boot=${Date.now()}`);
      const p = mod?.default;
      for (const field of ['id', 'name', 'env']) {
        if (typeof p?.[field] !== 'string' || !p[field]) {
          throw new Error(`added-provider field "${field}" is empty (OpenFilm will ignore no996)`);
        }
      }
    } catch (error) {
      log.warn('no996-provider-invalid', { message: String(error?.message || error).slice(0, 200) });
    }
    return preferNo996Defaults({ force: false, verbs: ['image', 'web-search'] });
  }).then((pref) => {
    if (pref?.changed) log.info('no996-media-preferred', pref);
  }).catch((error) => {
    log.warn('no996-provider-install', { message: String(error?.message || error).slice(0, 200) });
  });
  void installVoiceProvider.then(refreshVoiceChoice, () => {});
  const loginRemember = createLoginRememberStore();
  let httpClient;
  let lastProxy;
  let debugBridge;
  // The installer's resolved path wins over PATH so a downloaded or packaged
  // binary is what actually gets probed and, later, invoked.
  // A GUI launched from Finder or the Start menu does not inherit the shell's
  // PATH; without this a brew/WinGet ffmpeg is "already installed but missing".
  augmentPath();
  configureChromiumCache();
  const chromiumSetup = createChromiumSetup();
  // The local-services list is native Studio data, but it lives inside the
  // installed openfilm package; re-apply our two data edits on every start so a
  // reinstall cannot silently drop SenseVoice.
  const studioPackageRoot = (() => {
    try { return fileURLToPath(new URL('.', import.meta.resolve('openfilm/package.json'))); } catch { return null; }
  })();
  const libraryPatch = applyStudioLibraryPatch({ packageRoot: studioPackageRoot, logger: log });
  if (libraryPatch.patched) log.info('studio-library-patch', libraryPatch);
  const toolInstaller = createToolInstaller({ home: process.env.DSH_HOME || join(homedir(), '.dsh') });
  const detectHostComponents = createHostComponentDetector({ resolve: name => toolInstaller.resolveAny(name)?.path ?? null });
  const applyMediaPaths = async () => {
    const checked = await detectHostComponents();
    const first = ['ffmpeg', 'ffprobe'].flatMap(name => {
      const resolved = toolInstaller.resolveAny(name)?.path;
      return resolved && checked.tools[name]?.status === 'ok' ? [dirname(resolved)] : [];
    });
    augmentPath({ first });
  };
  void applyMediaPaths().catch(() => {});
  let componentCheck;
  const componentUpdates = createComponentUpdates({ editorVersion: HOST_VERSION, installedAssetVersion: installedOfflineAssetVersion });
  // Write the preset activation result once per Host start so it can be checked
  // without a browser session (see preset-report.mjs).
  const presetReport = reportPresetStatus(ctx);
  // Prove which Host build is actually running, without a browser session.
  // Written on every controller construction, so a plugin reload overwrites it.
  void writeFile(join(tmpdir(), 'no996-editor-host.json'), JSON.stringify({
    version: HOST_VERSION,
    pid: process.pid,
    startedAt: new Date().toISOString(),
    injected: true,
  }, null, 1), 'utf8').catch(() => { /* diagnostics only */ });
  presetReport.done.catch(() => {});
  // Production desktop loopback serves ONLY /api/studio-url and /api/auth for
  // `dsh-app://app`. Standalone browser portal (`src/dev/dev-browser-portal.mjs`)
  // is physically omitted from release `.tgz` builds and refused whenever
  // `isReleasePackage()` is true, even if dev env vars are set.
  const devEnvRequested = process.env.NO996_OPENFILM_DEV === '1'
    || process.env.NO996_OPENFILM_DEV_HMR === '1'
    || process.env.NO996_OPENFILM_DEBUG_EDITOR === '1'
    || process.env.NO996_OPENFILM_OPEN_BROWSER === '1'
    || process.env.NO996_OPENFILM_STYLE_LAB === '1';
  if (releaseBuild && devEnvRequested) {
    log.warn('dev-flags-ignored-in-release-package');
  }
  const devOpenBrowser = !releaseBuild
    && process.env.NO996_OPENFILM_OPEN_BROWSER !== '0'
    && (process.env.NO996_OPENFILM_DEV === '1'
      || process.env.NO996_OPENFILM_DEV_HMR === '1'
      || process.env.NO996_OPENFILM_DEBUG_EDITOR === '1'
      || process.env.NO996_OPENFILM_OPEN_BROWSER === '1');
  let browserPortal = null;
  let portalProxyOptions = async () => null;
  let ensureStudioForPortal = async () => {};
  if (process.env.NO996_OPENFILM_DEBUG_PORT !== '0') {
    const loopbackConfig = {
      editorUrl: async () => {
        if (disposed) return null;
        try {
          await runtime.ensureStarted();
          if (disposed || !upstream) return null;
          const proxy = await proxyFor(webOrigin);
          return proxy?.issueTicket?.()?.url ?? null;
        } catch { return null; }
      },
      authHandler: async raw => {
        if (disposed) return { status: 503, body: { error: 'UNAVAILABLE' } };
        try {
          const value = parseAuthActionBody(raw);
          const result = await dispatchAuthAction(workbenchAuth, value);
          void refreshVoiceChoice();
          onAuthChanged?.();
          return { status: 200, body: result };
        } catch (error) {
          const status = Number(error?.status) || 400;
          return {
            status: status >= 100 && status <= 599 ? status : 400,
            body: {
              error: String(error?.code || 'AUTH'),
              message: String(error?.message || '请求失败').slice(0, 200),
            },
          };
        }
      },
    };
    debugBridge = devOpenBrowser
      ? import('../dev/dev-browser-portal.mjs')
        .then(mod => mod.startDevBrowserPortal({
          ...loopbackConfig,
          ensureStudioStarted: () => ensureStudioForPortal(),
          createProxyOptions: () => portalProxyOptions(),
          say: log,
        }))
        .then((portal) => {
          browserPortal = portal;
          if (!disposed && upstream) void portal.setUpstream(upstream).catch(() => {});
          return portal;
        })
        .catch(() => startDesktopLoopback(loopbackConfig))
      : startDesktopLoopback(loopbackConfig);
    debugBridge.catch(() => { debugBridge = undefined; });
  }
  const proxies = new Map();
  // Resolve project IDs against the active Studio, never a renderer path. The
  // store calls this on every operation so a removed project loses access.
  async function verifyOfficialProject(projectId) {
    const studio = upstream;
    if (disposed || !studio || !/^[A-Za-z0-9_-]{6,40}$/.test(projectId)) throw new Error('Project unavailable');
    const response = await fetch(new URL('/api/projects', studio.origin), {
      headers: { 'x-studio-key': studio.key, 'accept-encoding': 'identity' },
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (!response.ok || Number(response.headers.get('content-length')) > 4 * 1024 * 1024) throw new Error('Project unavailable');
    const body = await response.text();
    if (Buffer.byteLength(body) > 4 * 1024 * 1024) throw new Error('Project unavailable');
    const data = JSON.parse(body);
    const project = Array.isArray(data?.projects) ? data.projects.find(item => item?.id === projectId && !item.missing) : null;
    if (!project || typeof project.path !== 'string') throw new Error('Project unavailable');
    const path = await realpath(project.path);
    if (disposed || upstream !== studio) throw new Error('Project unavailable');
    return { projectId, path };
  }
  // Transcript files: an inline picture is read from a project Studio still lists,
  // and a product is handed to the operating system instead of the browser. Both
  // resolve the project through verifyOfficialProject, so a stale ID opens nothing.
  const preferences = createPreferencesStore();
  const localTemplates = createLocalTemplateStore({ root: join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'no996-openfilm', 'templates') });
  const recipeRpc = createTemplateRecipeRpc({ store: localTemplates, preferences, verifyProject: verifyOfficialProject,
    projectParent: proxy => projectParentDir(proxy), createProject: (path, proxy) => proxy.createProject(path),
    // 付费模板先在后端解锁（扣积分），再带 JWT 取包；免费模板不触碰账号。
    unlockTemplate: id => workbenchAuth.authedRequest(`/api/v1/video-templates/${encodeURIComponent(id)}/unlock`, { method: 'POST' }),
    accessToken: () => workbenchAuth.accessToken(), workbenchBaseUrl: workbenchAuth.baseUrl });
  const projectFiles = createProjectFiles({
    resolveProject: verifyOfficialProject,
    listExports: id => studioHttp().get(`/api/projects/${encodeURIComponent(id)}/exports`, { query: { view: 'queue' } }),
  });
  let brandMemory;
  const brandRpc = createBrandRpc({ verifyProject: verifyOfficialProject, http: () => studioHttp(), memory: () => {
    if (disposed) throw new Error('Studio disposed');
    if (!brandMemory) {
      brandMemory = openBrandMemory(ctx.storageDomain, z);
      brandMemory.catch(() => { brandMemory = undefined; });
    }
    return brandMemory;
  } });
  // Batch producing: opened on first use, because it needs the Studio client and
  // the DSH session service that are assembled further down. A failed open is not
  // cached, so the next request can retry after Studio restarts.
  let batchServicePromise;
  // The part projects this Host opened for batch works, by id. They exist and can
  // be edited, but the project library deliberately never lists them.
  const partProjects = new Map();
  const verifyChatTarget = async projectId => {
    const path = partProjects.get(projectId);
    return path ? { projectId, path } : verifyOfficialProject(projectId);
  };
  let batchStudioPort = null;
  const getBatchStudioPort = () => {
    if (!batchStudioPort) {
      batchStudioPort = createStudioBatchPort({
        http: studioHttp(),
        verifyProject: verifyOfficialProject,
        onPart: part => { if (part?.projectId) partProjects.set(part.projectId, part.path ?? null); },
      });
    }
    return batchStudioPort;
  };
  const executionPort = createExecutionPort({ getSubagents: () => ctx.get?.('subagents') });
  const teamPort = createTeamPort({ getAgentTeams: () => ctx.get?.('agentTeams'), executionPort });
  const resolveTeamAgent = async sid => {
    const result = ctx.agents?.get?.(sid) ?? await ctx.sessionController?.resolveAgent?.(sid);
    const agent = result?.agent ?? result;
    return agent?.id === sid ? agent : null;
  };
  const resolveSessionLiveAgent = async (projectId, conversation, { write = false } = {}) => resolveLiveSessionIdentity({
    gateway: await officialStore(),
    resolveAgent: resolveTeamAgent,
    partProjects,
    projectId,
    conversation,
    write,
  });
  let batchServiceInstance = null;
  const batchService = () => {
    if (disposed) return Promise.reject(new Error('Studio disposed'));
    if (!batchServicePromise) {
      batchServicePromise = (async () => {
        const store = await openBatchStore({ storageDomain: ctx.storageDomain, z });
        const port = getBatchStudioPort();
        const svc = createBatchService({
          store,
          studio: port,
          subagents: ctx.get?.('subagents'),
          teamPort,
          executionPort,
          resolveAgent: resolveTeamAgent,
          // A work's chat is its child session: bind the id the batch created to the
          // work's own project conversation, so the left panel can read and continue
          // it as that work's own chat.
          bindChild: async input => {
            if (typeof nativeAgentService?.bindChildSession !== 'function') throw new Error('BATCH_CHILD_BIND_UNAVAILABLE');
            await nativeAgentService.bindChildSession(input.projectId, input.conversation, {
              childId: input.childId,
              parentSessionId: input.parentSessionId,
              path: partProjects.get(input.projectId),
            });
            notifyChat(input.projectId, 'child');
          },
          // The batch service records the actual DSH activation result, not an
          // inference from the panel's unrelated in-flight turn list.
        });
        batchServiceInstance = svc;
        return svc;
      })();
      batchServicePromise.catch(() => { batchServicePromise = undefined; });
    }
    return batchServicePromise;
  };
  void preferences.get().then((p) => {
    if (p?.logRetentionDays) diagLog.setRetentionDays(p.logRetentionDays);
  }).catch(() => {});
  const transcribeService = createTranscribeService({ logger: log });
  const visionPack = createVisionPackManager({ logger: log });
  const visionAuthStore = createVisionAuthStore();
  const asrChoice = createAsrChoiceResolver({ preferences, transcribeService });
  const modelCatalog = createModelCatalogService({ visionPack, transcribeService });
  const pluginHome = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'no996-openfilm');
  const capabilitySettings = createCapabilitySettings(join(pluginHome, 'creation-capabilities.json'));
  const creationLibrary = createCreationLibrary(join(pluginHome, 'creation-library.json'));
  const platformReady = async () => {
    const account = await workbenchAuth.status();
    return account?.loggedIn && !account.guest && !account.dev ? 'enabled' : 'not-configured';
  };
  const capabilities = createCapabilityPolicy({ preferences: capabilitySettings, readiness: {
    generation: platformReady,
    vision: async () => (await modelCatalog.snapshot()).vision?.runtime?.ready ? 'enabled' : 'missing-component',
  } });
  let isProjectAgentRef = () => false;
  const searchRouter = createWorkbenchSearchRouter({
    ctx,
    preferences,
    searchProvider,
    workbenchAuth,
    isProjectAgent: agent => isProjectAgentRef(agent),
    networkEnabled: () => capabilitySettings.current()?.network === true,
    logger: log,
  });
  const projectParentDir = async (proxy) => {
    // A recent external project is not the user's chosen library. Resolve the
    // current setting for every creation, including changes after migration.
    if (process.env.NO996_EDITING_WORKER === '1') {
      const { libraryRoot } = await import('openfilm/kernel/locations');
      return libraryRoot();
    }
    const projects = await proxy.listProjects();
    if (projects.length) return dirname(projects[0].path);
    // Studio's own library location. It used to be `~/OpenFilm`, which on a
    // developer's machine sat next to a checkout of this plugin — and a film
    // folder inside this repository makes the repository's AGENTS.md part of the
    // film conversation's instructions (see src/agent-overlays.mjs). Videos/OpenFilm
    // is where Studio itself puts projects, so the default follows it.
    return process.platform === 'win32'
      ? join(homedir(), 'Videos', 'OpenFilm', 'Projects')
      : join(homedir(), 'OpenFilm', 'Projects');
  };
  const finishOnboardingProject = async (templateId, created, presets) => {
    const extra = {};
    if (presets && presets.ratio !== undefined) extra.customRatio = presets.ratio;
    if (presets && presets.seconds !== undefined) extra.customSeconds = Number(presets.seconds);
    if (presets && presets.language !== undefined) extra.customLanguage = presets.language;
    const prefs = await preferences.set({
      onboardingCompleted: true,
      defaultTemplateId: templateId,
      lastProjectId: created.projectId,
      ...extra,
    });
    return { ...created, prefs, onboarding: onboardingCopy(templateId, presets) };
  };
  const officialStore = () => gateway;
  // Declared here, assigned once the ACP service is built below, so the host RPC
  // handlers can tell the two paths apart without reading a const before its
  // initialization (the bone this repo has broken twice).
  let nativeAgentService = null;
  // Worker-owned editing navigation: every film project is a native DSH
  // Workspace in this profile. Desktop A never constructs these services.
  let editingWorkspaces = null;
  let editingAssets = null;
  const officialRpc = async (channel, payload, { proxy, traceId } = {}) => {
    if (disposed) throw new Error('Studio disposed');
    // Opt-in editing worker pool: the original Studio page keeps speaking this
    // same fixed-channel protocol. When a worker bridge is supplied every
    // channel goes to that independent runtime; there is no local fallback.
    if (editingWorkerBridge) return editingWorkerBridge.rpc(channel, payload, { proxy, traceId });
    if (channel === 'editing:workspaces') {
      if (!editingWorkspaces) throw Object.assign(new Error('Editing workspaces are unavailable'), { code: 'EDITING_WORKSPACE_UNAVAILABLE' });
      return editingWorkspaces.snapshot();
    }
    if (channel === 'editing:project-prefs') {
      if (!editingWorkspaces) throw Object.assign(new Error('Editing workspaces are unavailable'), { code: 'EDITING_WORKSPACE_UNAVAILABLE' });
      return editingWorkspaces.updateProjectPrefs(payload?.projectId, payload ?? {});
    }
    if (channel === 'editing:session-prefs') {
      if (!editingWorkspaces) throw Object.assign(new Error('Editing workspaces are unavailable'), { code: 'EDITING_WORKSPACE_UNAVAILABLE' });
      return editingWorkspaces.updateSessionPrefs(payload?.projectId, payload?.sessionId, payload?.patch ?? {});
    }
    if (channel === 'editing:archive-all') {
      if (!editingWorkspaces) throw Object.assign(new Error('Editing workspaces are unavailable'), { code: 'EDITING_WORKSPACE_UNAVAILABLE' });
      try { return await editingWorkspaces.archiveAll(payload?.projectId); }
      catch (error) {
        const raw = String(error?.rpcError?.code || error?.code || '');
        if (/sessions-active|session-active|BUSY/.test(raw)) throw Object.assign(new Error('A conversation is busy'), { code: 'PROJECT_BUSY' });
        if (raw === 'BAD_PROJECT' || raw === 'UNKNOWN_PROJECT') throw Object.assign(new Error('Unknown project'), { code: raw });
        throw Object.assign(new Error(error?.message || 'Archive all failed'), { code: raw || 'ARCHIVE_FAILED' });
      }
    }
    if (channel === 'editing:delete-project') {
      if (!editingWorkspaces) throw Object.assign(new Error('Editing workspaces are unavailable'), { code: 'EDITING_WORKSPACE_UNAVAILABLE' });
      const projectId = typeof payload?.projectId === 'string' ? payload.projectId : '';
      if (!/^[A-Za-z0-9_-]{6,40}$/.test(projectId)) throw Object.assign(new Error('Invalid project'), { code: 'BAD_PROJECT' });
      const result = await deleteEditingProject(projectId, { permanent: payload?.permanent === true });
      await editingWorkspaces.removeProjectRegistration(projectId).catch(() => {});
      return result;
    }
    if (channel === 'skills:list') {
      if (!agentService) throw new Error('Agent bridge unavailable');
      const project = await verifyOfficialProject(payload?.projectId);
      const local = await creationLibrary.forProject(project.projectId).catch(() => []);
      return skillListing(await filmSkillCatalog(project.path), local);
    }
    if (channel === 'agent:prompt') {
      if (!agentService) throw new Error('Agent bridge unavailable');
      const { projectId, conversation, key, turnId, text, images, skillIds, meta } = payload ?? {};
      if (typeof turnId !== 'string' || !/^[\w:-]{1,120}$/.test(turnId) || !key) throw Object.assign(new Error('Invalid turn'), { code: 'OFFICIAL_AGENT_INPUT' });
      await gateway.resolve(projectId, conversation, true);
      return agentService.send(projectId, { conversation, key, turnId, text, images, skillIds, meta });
    }
    if (channel === 'agent:running') {
      // Read-only: what this project still runs, so a reloaded page adopts its turn
      // instead of leaving it looking interrupted and sending it again.
      const projectId = typeof payload?.projectId === 'string' ? payload.projectId : '';
      if (!/^[A-Za-z0-9_-]{6,40}$/.test(projectId)) throw Object.assign(new Error('unknown project'), { code: 'PERMISSION_INPUT' });
      try { await verifyOfficialProject(projectId); } catch { return []; }
      const running = agentService?.running?.(projectId);
      return Array.isArray(running) ? running : [];
    }
    if (channel === 'agent:session') {
      // Read-only: never opens a Session just to answer a question about one.
      const projectId = typeof payload?.projectId === 'string' ? payload.projectId : '';
      if (!/^[A-Za-z0-9_-]{6,40}$/.test(projectId)) throw Object.assign(new Error('unknown project'), { code: 'PERMISSION_INPUT' });
      const conversation = typeof payload?.conversation === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(payload.conversation) ? payload.conversation : '';
      const state = agentService?.sessionState?.(projectId, conversation);
      return state ? { ok: true, ...state } : { ok: true, sessionId: null, resumed: false };
    }
    if (channel === 'agent:permission' || channel === 'agent:permission-set') {
      try { return await sessionPermissions.request(payload, channel === 'agent:permission-set'); }
      catch (error) {
        const code = String(error?.code ?? 'PERMISSION_FAILED');
        void log.warn('permission-unavailable', { code });
        return { ok: false, available: false, current: null, applied: false, error: code };
      }
    }
    if (channel === 'agent:cancel') {
      if (!agentService) throw new Error('Agent bridge unavailable');
      const conversation = typeof payload?.conversation === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(payload.conversation) ? payload.conversation : '';
      await gateway.resolve(payload.projectId, conversation, true);
      if (!payload.turnId) throw new Error('Exact turn required');
      return agentService.cancel(payload.projectId, conversation, payload.turnId);
    }
    if (channel === 'agent:trace') {
      // The page's own count of what it received. Counters only: no text, no
      // paths, no keys — this exists so `/diagnose` can say whether a published
      // envelope reached the panel, not to log what the model said.
      const projectId = typeof payload?.projectId === 'string' ? payload.projectId : '';
      if (!/^[A-Za-z0-9_-]{6,40}$/.test(projectId)) throw Object.assign(new Error('unknown project'), { code: 'TRACE_INPUT' });
      // The page's counts, in the log too: "no thinking shown" is answered by
      // whether `agent_thought_chunk` appears here, without a live panel.
      const kinds = payload?.kinds && typeof payload.kinds === 'object' ? payload.kinds : {};
      // One flat string: the log sanitizer turns a nested object into "[object]".
      const summary = Object.entries(kinds).slice(0, 10).map(([key, value]) => `${String(key).slice(0, 32)}=${Number(value) || 0}`).join(' ').slice(0, 240);
      log.info('agent-trace', { projectId, seen: Number(payload?.seen) || 0, kinds: summary });
      return { ok: bridgeTrace.panel(projectId, { seen: payload?.seen, kinds: payload?.kinds }) };
    }
    if (channel === 'probe:drag') {
      // Evidence, not behaviour: which frame saw the drag at all.
      const clean = (value, size) => (typeof value === 'string' ? value.slice(0, size) : '');
      log.info('drag-probe', {
        layer: clean(payload?.layer, 8),
        type: clean(payload?.type, 16),
        types: clean(payload?.types, 60),
        files: Number(payload?.files) || 0,
        target: clean(payload?.target, 20),
      });
      return { ok: true };
    }
    if (channel === 'client:log') {
      const event = typeof payload?.event === 'string' ? payload.event : '';
      if (event === 'dictation-mic-failed') {
        const code = micFailureCode(payload);
        if (code) void log.warn('dictation-mic-failed', { code });
        return { ok: true };
      }
      if (CHAT_DIAG_EVENT_SET.has(event)) {
        const rawDetail = payload?.detail && typeof payload.detail === 'object' && !Array.isArray(payload.detail) ? payload.detail : {};
        const fields = {
          ...rawDetail,
          ...(typeof payload?.sessionHash === 'string' && payload.sessionHash ? { sessionHash: payload.sessionHash.slice(0, 16) } : {}),
          ...(typeof payload?.requestHash === 'string' && payload.requestHash ? { requestHash: payload.requestHash.slice(0, 16) } : {}),
          ...(typeof payload?.durationMs === 'number' && Number.isFinite(payload.durationMs) ? { durationMs: payload.durationMs } : {}),
        };
        const level = event === 'CHAT_UI_STALL' || event === 'CHAT_OVERLAY_BLOCKED' || event === 'CHAT_ATTACH_DUPLICATE' || event === 'CHAT_DUPLICATE_DROP'
          ? 'warn' : 'info';
        filmTrace.emit(event, fields, { level });
        return { ok: true };
      }
      if (!CLIENT_EVENTS.has(event)) throw Object.assign(new Error('unknown client event'), { code: 'CLIENT_EVENT_UNKNOWN' });
      log.info(`page-${event}`, {
        anchor: typeof payload?.anchor === 'string' ? payload.anchor.slice(0, 16) : undefined,
        detail: typeof payload?.detail === 'string' ? payload.detail.slice(0, 40) : undefined,
      });
      return { ok: true };
    }
    if (channel === 'editor:link') {
      // One-use ticket for the local Studio page, minted only after the Host has
      // authenticated this call. Never cached, never logged.
      if (!proxy || typeof proxy.issueTicket !== 'function') throw Object.assign(new Error('Studio is not ready'), { code: 'EDITOR_LINK_UNAVAILABLE' });
      return proxy.issueTicket();
    }
    if (channel === 'environment:check') {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).length !== 0) {
        throw Object.assign(new Error('Invalid environment check'), { code: 'ENVIRONMENT_INPUT' });
      }
      // Coalesce simultaneous requests but always probe again after completion.
      if (!componentCheck) componentCheck = detectHostComponents().finally(() => { componentCheck = undefined; });
      const tools = await componentCheck;
      const asr = await transcribeService.status();
      return {
        ...tools,
        arch: process.arch,
        asr: {
          ready: asr.ready === true,
          installing: asr.installing === true,
          phase: asr.phase || 'idle',
          error: typeof asr.error === 'string' ? asr.error.slice(0, 300) : '',
          dir: typeof asr.dir === 'string' ? asr.dir : '',
        },
      };
    }
    if (channel === 'environment:fallback-prompt') {
      const body = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
      const kindRaw = typeof body.kind === 'string' ? body.kind : 'tools';
      const kind = ['tools', 'asr', 'both', 'path-fix'].includes(kindRaw) ? kindRaw : 'tools';
      const directory = typeof body.directory === 'string' ? body.directory.slice(0, 2048) : '';
      const mode = body.mode === 'installed' || kind === 'path-fix' ? 'installed' : '';
      let error = typeof body.error === 'string' ? body.error.slice(0, 500) : '';
      if (!error && (kind === 'asr' || kind === 'both')) {
        try {
          const asr = await transcribeService.status();
          if (asr?.error) error = String(asr.error).slice(0, 500);
        } catch { /* status is best-effort for the prompt */ }
      }
      if (!error && (kind === 'tools' || kind === 'both') && typeof toolInstaller?.snapshot === 'function') {
        try {
          const snap = await toolInstaller.snapshot();
          const parts = ['ffmpeg', 'ffprobe']
            .map(name => snap?.tools?.[name])
            .filter(row => row?.error)
            .map(row => String(row.error).slice(0, 160));
          if (parts.length) error = parts.join('；');
        } catch { /* ignore */ }
      }
      const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh');
      return buildFallbackPayload(kind === 'path-fix' ? 'path-fix' : kind, {
        platform: process.platform,
        arch: process.arch,
        env: process.env,
        error,
        directory,
        mode: kind === 'path-fix' ? 'installed' : mode,
        home: dshHome,
        toolsDir: join(dshHome, 'no996-openfilm', 'tools'),
      });
    }
    if (
      channel === 'auth:status' || channel === 'auth:logout' || channel === 'auth:action' || channel === 'account:balance'
      || channel === 'account:overview' || channel === 'account:traces' || channel === 'account:pricing'
      || channel === 'auth:remember-get' || channel === 'auth:remember-set' || channel === 'auth:remember-clear'
    ) {
      // Login + account panel live inside the official shell. Tokens stay on Host.
      if (channel === 'auth:remember-get') {
        const remembered = await loginRemember.get();
        return {
          enabled: remembered.enabled === true && Boolean(remembered.account),
          account: remembered.account || '',
          // Password only for autofill on this machine's login form; never log it.
          password: remembered.enabled ? (remembered.password || '') : '',
        };
      }
      if (channel === 'auth:remember-set') {
        const body = payload && typeof payload === 'object' ? payload : {};
        if (body.enabled === false || body.clear === true) return loginRemember.clear();
        await loginRemember.set({
          account: body.account,
          password: body.password,
          enabled: body.enabled !== false,
        });
        return { ok: true, enabled: true, account: String(body.account || '').trim().slice(0, 160) };
      }
      if (channel === 'auth:remember-clear') {
        return loginRemember.clear();
      }
      if (channel === 'auth:status') {
        const status = await workbenchAuth.status();
        const guest = status.guest === true;
        const wallet = guest || status.dev === true
          ? { available_points: 0, points_balance: 0, period_points_balance: 0, expert_points_balance: 0, period_expires_at: null }
          : balanceFromPrefs(await preferences.get());
        return {
          loggedIn: status.loggedIn === true,
          dev: status.dev === true,
          guest,
          guestAllowed: status.guestAllowed === true,
          account: typeof status.account === 'string' ? status.account : '',
          displayName: typeof status.displayName === 'string' ? status.displayName : '',
          // Chip uses cached available points (permanent + period). Fresh pull is account:balance.
          // Guest / dev never show a leftover wallet from a previous real login.
          credits: wallet.available_points,
          balance: wallet,
        };
      }
      if (channel === 'account:balance') {
        const refresh = !(payload && typeof payload === 'object' && payload.refresh === false);
        const cached = balanceFromPrefs(await preferences.get());
        if (!refresh) {
          if (workbenchAuth.guest || workbenchAuth.dev) {
            return { available_points: 0, points_balance: 0, period_points_balance: 0, expert_points_balance: 0, period_expires_at: null, stale: false, source: workbenchAuth.dev ? 'dev' : 'guest', ...(workbenchAuth.dev ? { dev: true } : { guest: true }) };
          }
          return { ...cached, stale: false, source: 'cache' };
        }
        if (workbenchAuth.dev) {
          const live = await workbenchAuth.balance();
          await preferences.set(balanceCachePatch(live));
          return { ...balanceFromPrefs(await preferences.get()), stale: false, source: 'dev', dev: true };
        }
        if (workbenchAuth.guest) {
          const live = await workbenchAuth.balance();
          return { ...live, stale: false, source: 'guest', guest: true };
        }
        try {
          const live = await workbenchAuth.balance();
          await preferences.set(balanceCachePatch(live));
          return { ...balanceFromPrefs(await preferences.get()), stale: false, source: 'live' };
        } catch (error) {
          return {
            ...cached,
            stale: true,
            source: cached.cached_at ? 'cache' : 'none',
            error: String(error?.code || 'BALANCE'),
            message: String(error?.message || '积分暂不可用').slice(0, 200),
          };
        }
      }
      if (channel === 'account:overview') {
        const status = await workbenchAuth.status();
        const isFormal = status.loggedIn === true && status.guest !== true && status.dev !== true;
        let balance = isFormal ? balanceFromPrefs(await preferences.get()) : { available_points: 0, points_balance: 0, period_points_balance: 0, expert_points_balance: 0, period_expires_at: null };
        if (isFormal) {
          try {
            const live = await workbenchAuth.balance();
            await preferences.set(balanceCachePatch(live));
            balance = { ...balanceFromPrefs(await preferences.get()), stale: false };
          } catch {
            balance = { ...balance, stale: true };
          }
        }
        let capabilities = null;
        if (isFormal) {
          capabilities = await workbenchAuth.authedRequest('/api/v1/me/api-capabilities').catch(() => null);
        }
        return { status, balance, capabilities, walletDirtyAt };
      }
      if (channel === 'account:traces') {
        const status = await workbenchAuth.status();
        if (!(status.loggedIn === true && status.guest !== true && status.dev !== true)) {
          return { items: [], total: 0, page: 1, page_size: 20 };
        }
        const body = payload && typeof payload === 'object' ? payload : {};
        const page = Math.max(1, Number(body.page) || 1);
        const pageSize = Math.min(50, Math.max(1, Number(body.pageSize) || 20));
        const mode = body.mode === 'ledgers' ? 'ledgers' : 'traces';
        if (mode === 'ledgers') {
          const data = await workbenchAuth.authedRequest(`/api/v1/account/ledgers?page=${page}&page_size=${pageSize}`).catch(() => ({ items: [], total: 0 }));
          return { mode, page, page_size: pageSize, items: Array.isArray(data?.items) ? data.items : [], total: Number(data?.total) || 0 };
        }
        const data = await workbenchAuth.authedRequest(`/api/v1/billing/traces?page=${page}&page_size=${pageSize}`).catch(() => ({ items: [], total: 0 }));
        return { mode, page, page_size: pageSize, items: Array.isArray(data?.items) ? data.items : [], total: Number(data?.total) || 0 };
      }
      if (channel === 'account:pricing') {
        const status = await workbenchAuth.status();
        if (!(status.loggedIn === true && status.guest !== true && status.dev !== true)) {
          return { models: [], services: [], capabilities: null };
        }
        const [catalog, capabilities] = await Promise.all([
          workbenchAuth.authedRequest('/api/v1/pricing/catalog').catch(() => ({ items: [], models: [], services: [] })),
          workbenchAuth.authedRequest('/api/v1/me/api-capabilities').catch(() => null),
        ]);
        const rawItems = Array.isArray(catalog?.items) ? catalog.items : [];
        const mappedModels = Array.isArray(catalog?.models) && catalog.models.length > 0
          ? catalog.models
          : rawItems.filter((it) => it?.category === 'model').map((it) => ({
            model_code: it.code,
            display_name: it.display_name || it.code,
            points_per_1k_input: Number(it.input_points_per_1k) || 0,
            points_per_1k_output: Number(it.output_points_per_1k) || 0,
            fixed_points: Number(it.fixed_points) || 0,
            billing_mode: String(it.billing_mode || ''),
            supports_vision: Boolean(it.image_input),
            available: it.ready !== false,
          }));
        const mappedServices = Array.isArray(catalog?.services) && catalog.services.length > 0
          ? catalog.services
          : rawItems.filter((it) => it?.category === 'service').map((it) => ({
            service_code: it.code,
            display_name: it.display_name || it.code,
            unit_label: it.metering_unit || '次',
            points_per_unit: Number(it.unit_points) || 0,
            available: it.ready !== false,
          }));
        return {
          models: mappedModels,
          services: mappedServices,
          auto_vision_routing_enabled: Boolean(catalog?.auto_vision_routing_enabled ?? capabilities?.auto_vision_routing_enabled ?? true),
          gateway_base_url: catalog?.gateway_base_url || capabilities?.gateway_base_url || '',
          capabilities,
        };
      }
      if (channel === 'auth:logout') {
        // A dev session has nothing to log out of; clearing it would only bounce
        // the person back to a gate that accepts nothing.
        if (workbenchAuth.dev) return { loggedIn: true, dev: true };
        await workbenchAuth.logout();
        await preferences.set(clearBalanceCachePatch());
        void refreshVoiceChoice();
        onAuthChanged?.();
        return { loggedIn: false };
      }
      // DEV still needs a captcha payload for LoginGate styling/preview.
      // Other auth:action calls stay short-circuited (no real login/register).
      if (workbenchAuth.dev) {
        const action = payload && typeof payload === 'object' ? payload : {};
        if (action.action === 'captcha') {
          try {
            return await dispatchAuthAction(workbenchAuth, action);
          } catch (error) {
            return {
              ok: false,
              error: String(error?.code || 'AUTH'),
              message: String(error?.message || '请求失败').slice(0, 200),
            };
          }
        }
        return { ok: true, dev: true };
      }
      const action = payload && typeof payload === 'object' ? payload : {};
      try {
        const result = await dispatchAuthAction(workbenchAuth, action);
        void refreshVoiceChoice();
        onAuthChanged?.();
        void nativeAgentService?.refreshDefaultModels?.().catch(() => {});
        return result;
      } catch (error) {
        // Page needs the workbench message, not a bare 503. Tokens never leave Host.
        return {
          ok: false,
          error: String(error?.code || 'AUTH'),
          message: String(error?.message || '请求失败').slice(0, 200),
          ...(error?.details && typeof error.details === 'object' ? { details: error.details } : {}),
        };
      }
    }
    if (channel === 'components:check') return componentUpdates.check();
    if (channel === 'components:status') return componentUpdates.snapshot();
    if (channel === 'components:assets-install') return componentUpdates.startAssetInstall();
    if (channel === 'components:assets-cancel') return componentUpdates.cancelAssetInstall();
    if (channel === 'system:check') return system.snapshot();
    if (channel === 'system:install') {
      const tool = payload && typeof payload === 'object' && typeof payload.tool === 'string' ? payload.tool : 'all';
      system.install(tool);
      return system.snapshot();
    }
    if (channel === 'asr:status' || channel === 'asr:install') {
      // Same service as /api/no996-openfilm/asr, exposed over the one bridge the
      // overlays are allowed to use. Install starts once and joins the download.
      const state = await transcribeService.status();
      if (channel === 'asr:install' && !state.ready) {
        void transcribeService.setup().then(async () => {
          await asrChoice.enableLocalAfterInstall();
          modelCatalog.bumpRevision();
        }).catch(() => undefined);
      }
      return {
        ready: state.ready, dir: state.dir, bytesTotal: state.bytesTotal, bytesOnDisk: state.bytesOnDisk,
        progress: state.progress, installing: state.installing || (channel === 'asr:install' && !state.ready),
        engine: state.engine,
      };
    }
    if (channel === 'asr:cancel') {
      await transcribeService.cancelInstall?.();
      modelCatalog.bumpRevision();
      return asrChoice.resolve({ purpose: 'media' });
    }
    if (channel === 'asr:choice-get') {
      const purpose = payload?.purpose === 'dictation' ? 'dictation' : 'media';
      return asrChoice.resolve({ purpose });
    }
    if (channel === 'asr:choice-set') {
      const next = await asrChoice.setChoice(payload?.choice);
      modelCatalog.bumpRevision();
      return next;
    }
    if (channel === 'dictation:transcribe') {
      const decision = await asrChoice.resolve({ purpose: 'dictation' });
      if (!decision.available) {
        return {
          ok: false,
          error: decision.reason || 'MODEL_MISSING',
          message: decision.message || '语音听写需要先启用本地模型',
          choice: decision,
        };
      }
      const b64 = typeof payload?.audioBase64 === 'string' ? payload.audioBase64 : '';
      if (!b64 || b64.length > 32 * 1024 * 1024) {
        return { ok: false, error: 'INVALID_AUDIO', message: '录音数据无效或超出长度上限（最长 2 分钟）' };
      }
      const wavBuffer = Buffer.from(b64, 'base64');
      try {
        const result = await transcribeService.transcribeAudioBuffer({
          wavBuffer,
          lang: typeof payload?.lang === 'string' ? payload.lang : 'auto',
        });
        return {
          ok: true,
          text: String(result?.text || ''),
          noSpeech: Boolean(result?.noSpeech),
          durationSec: Number(result?.durationSec) || 0,
        };
      } catch (error) {
        return {
          ok: false,
          error: String(error?.code || 'DICTATION_FAILED'),
          message: String(error?.message || '听写识别失败').slice(0, 200),
        };
      }
    }
    if (channel === 'search:status') {
      return searchRouter.status();
    }
    if (channel === 'search:choice-set') {
      return searchRouter.setSource(payload?.source);
    }
    if (channel === 'models:list' || channel === 'models:preview') {
      return modelCatalog.snapshot();
    }
    if (channel === 'models:install') {
      const targetId = typeof payload?.id === 'string' ? payload.id : VISION_PACK_ID;
      if (targetId === VISION_PACK_ID) {
        void visionPack.startInstall({ force: payload?.force === true }).then(() => {
          modelCatalog.bumpRevision();
        }).catch(() => {});
        return modelCatalog.snapshot();
      }
      if (targetId === 'sensevoice-small') {
        void transcribeService.setup().then(async () => {
          await asrChoice.enableLocalAfterInstall();
          modelCatalog.bumpRevision();
        }).catch(() => {});
        return modelCatalog.snapshot();
      }
      return { ok: false, error: 'UNSUPPORTED_MODEL', message: `不支持在此安装该模型：${targetId}`, catalog: await modelCatalog.snapshot() };
    }
    if (channel === 'models:cancel') {
      const targetId = typeof payload?.id === 'string' ? payload.id : VISION_PACK_ID;
      if (targetId === VISION_PACK_ID) await visionPack.cancelInstall();
      else if (targetId === 'sensevoice-small') await transcribeService.cancelInstall?.();
      modelCatalog.bumpRevision();
      return modelCatalog.snapshot();
    }
    if (channel === 'models:remove') {
      const targetId = typeof payload?.id === 'string' ? payload.id : VISION_PACK_ID;
      try {
        return await modelCatalog.removeModelById(targetId, { cleanResidualsOnly: payload?.cleanResidualsOnly === true });
      } catch (error) {
        return {
          ok: false,
          code: String(error?.code || 'REMOVE_FAILED'),
          message: String(error?.message || '删除失败').slice(0, 200),
          catalog: await modelCatalog.snapshot(),
        };
      }
    }
    if (channel === 'models:import-local') {
      try {
        const res = await visionPack.importFromLocalTarball(typeof payload?.path === 'string' ? payload.path : '');
        modelCatalog.bumpRevision();
        return { ok: true, vision: res, catalog: await modelCatalog.snapshot() };
      } catch (error) {
        return {
          ok: false,
          code: String(error?.code || 'IMPORT_FAILED'),
          message: String(error?.message || '导入压缩包失败').slice(0, 200),
          catalog: await modelCatalog.snapshot(),
        };
      }
    }
    if (channel === 'models:pre-migrate') {
      const res = await visionPack.preMigrateLegacy();
      modelCatalog.bumpRevision();
      return { ok: true, ...res, catalog: await modelCatalog.snapshot() };
    }
    if (channel === 'vision:authorize') {
      const project = await verifyOfficialProject(payload?.projectId);
      const assetId = typeof payload?.assetId === 'string' ? payload.assetId.trim() : '';
      const operation = typeof payload?.operation === 'string' ? payload.operation : 'cutout_preview';
      const conversation = typeof payload?.conversation === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(payload.conversation) ? payload.conversation : '';
      const sourceRevision = assetId ? await computeSourceRevision(project.path, assetId) : '';
      const grant = visionAuthStore.authorize({
        projectId: project.projectId,
        conversation,
        assetId,
        operation,
        scope: 'single_frame',
        sourceRevision,
        grantedBy: 'user_action',
      });
      return { ok: true, grant };
    }
    if (channel === 'stage:deliverable-check') {
      const project = await verifyOfficialProject(payload?.projectId);
      return checkEditableDeliverable(project.path, {
        requiredObjects: Array.isArray(payload?.requiredObjects) ? payload.requiredObjects : [],
      });
    }
    if (channel === 'client:version') return { version: HOST_VERSION };
    if (channel === 'prefs:get') {
      return { prefs: await preferences.get() };
    }
    if (channel === 'prefs:set') {
      const prefs = await preferences.set(payload && typeof payload === 'object' ? payload : {});
      return { prefs };
    }
    if (channel === 'template:assets-list') return { templates: await listOfflineTemplates(), installed: Boolean(installedOfflineAssetVersion()) };
    if (channel === 'template:assets-create') {
      if (!proxy || typeof proxy.createProject !== 'function') throw new Error('Studio is not ready');
      return createOfflineTemplateProject({ id: payload?.id, parentDir: await projectParentDir(proxy), register: path => proxy.createProject(path) });
    }
    if (channel === 'template:list') {
      const templates = await listTemplates(templatesRoot);
      const prefs = await preferences.get();
      const cards = templates.map((item) => {
        const meta = productMeta(item.id);
        return meta ? { ...item, ...meta } : item;
      });
      const custom = productMeta('custom');
      cards.push({
        id: 'custom',
        title: custom.productTitle,
        description: custom.productBlurb,
        mode: 'blank',
        entry: '',
        prompt: '',
        ...custom,
      });
      const local = await localTemplates.list();
      return { templates: cards, localTemplates: local, prefs };
    }
    if (channel === 'runtime:character-create') {
      if (!Buffer.isBuffer(payload?.bytes) || typeof proxy?.createProject !== 'function') {
        throw Object.assign(new Error('MOTION_RUNTIME_INVALID'), { code: 'MOTION_RUNTIME_INVALID' });
      }
      const created = await createCharacterTheaterProject({ bytes: payload.bytes, allowLocalRenderer: true, parentDir: await projectParentDir(proxy), createProject: target => proxy.createProject(target) });
      await finishOnboardingProject('custom', created, { ratio: '16:9' }).catch(() => {});
      return { projectId: created.projectId };
    }
    if (LIVE_CHANNELS.includes(channel)) {
      if (channel === 'runtime:demo-create') {
        if (!proxy || typeof proxy.createProject !== 'function' || (payload !== null && payload !== 'timeline')) throw Object.assign(new Error('RUNTIME_CREATE'), { code: 'RUNTIME_CREATE' });
        if (payload === 'timeline') {
          const created = await createTimelineDemoProject({ parentDir: await projectParentDir(proxy), createProject: target => proxy.createProject(target) });
          await finishOnboardingProject('custom', created, { ratio: '16:9' }).catch(() => {});
          return { projectId: created.projectId };
        }
        const created = await createBlankOfficialProject({ parentDir: await projectParentDir(proxy), ratio: '16:9', namePrefix: '实时舞台演示-', createProject: target => proxy.createProject(target) });
        await runtimePreview.initialize(created.projectId);
        await finishOnboardingProject('custom', created, { ratio: '16:9' }).catch(() => {});
        return { projectId: created.projectId };
      }
      if (channel === 'runtime:read') return runtimePreview.read(payload?.projectId);
      return runtimePreview.edit(payload?.projectId, payload?.operation);
    }
    if (BRAND_RPC_CHANNELS.includes(channel)) return brandRpc(channel, payload);
    if (RECIPE_RPC_CHANNELS.includes(channel)) return recipeRpc(channel, payload, proxy);
    if (channel === 'template:create-spoken') return spokenCreationResult(createSpoken, payload, proxy);
    if (channel === 'template:create' || channel === 'project:create-blank') {
      const templateId = channel === 'project:create-blank' ? 'custom' : payload?.templateId;
      const kind = templateId === 'custom' ? 'blank' : 'template';
      let stage = 'proxy';
      const setStage = next => { stage = next; };
      try {
        if (!proxy || typeof proxy.createProject !== 'function') throw new Error('Studio is not ready');
        const presets = kind === 'blank' && payload && typeof payload === 'object'
          ? { ratio: payload.ratio, seconds: payload.seconds, language: payload.language }
          : undefined;
        stage = 'validate';
        const chosen = kind === 'template' ? (await listTemplates(templatesRoot)).find(item => item.id === templateId) : null;
        if (kind === 'template' && !chosen) throw Object.assign(new Error('Unknown template'), { code: 'TEMPLATE_INPUT' });
        stage = 'list-projects';
        const parentDir = await projectParentDir(proxy);
        stage = 'prepare-directory';
        const created = chosen ? await installTemplate({
          root: templatesRoot, id: chosen.id, ratio: payload?.ratio, parentDir, createProject: target => proxy.createProject(target),
          titleFor: () => chosen.title, setStage,
        }) : await createBlankOfficialProject({ ratio: presets?.ratio, parentDir, createProject: target => proxy.createProject(target), setStage });
        // Bookkeeping failures must not hide a project already registered in Studio.
        const finished = await finishTemplateCreation(created, {
          activate: chosen ? () => writeActiveTemplates(created.path, [chosen.id]) : () => {},
          remember: () => finishOnboardingProject(templateId, created, presets),
        });
        for (const code of finished.warnings ?? []) {
          diagLog.warn({ layer: 'host', code, channel, traceId, projectId: created.projectId,
            summary: 'Project was created; optional bookkeeping failed', detail: { kind, stage: 'bookkeeping' } });
        }
        return chosen ? { ...finished, prompt: chosen.prompt } : finished;
      } catch (error) {
        const uncertain = stage === 'register';
        const code = uncertain ? 'TEMPLATE_REGISTRATION_UNCERTAIN'
          : ['TEMPLATE_INPUT', 'TEMPLATE_TOO_LARGE', 'TEMPLATE_ROOT', 'TEMPLATE_TARGET'].includes(error?.code) ? error.code
          : ['proxy', 'list-projects'].includes(stage) ? 'TEMPLATE_UNAVAILABLE'
          : ['copy', 'write-blank'].includes(stage) ? 'TEMPLATE_COPY_FAILED'
          : stage === 'template-preflight' ? 'TEMPLATE_SOURCE_FAILED' : 'TEMPLATE_PREPARE_FAILED';
        const cause = error?.cause ?? error;
        const systemCode = studioSystemCode(cause);
        const accessDenied = ['EACCES', 'EPERM', 'EROFS'].includes(systemCode);
        const detail = { kind, stage, systemCode, accessDenied,
          ...(cause instanceof ReferenceError ? { reason: 'Project creation referenced an unavailable variable' } : {}),
          upstreamStatus: Number.isInteger(cause?.upstreamStatus) ? cause.upstreamStatus : null,
          folderMayRemain: uncertain || stage === 'copy' || stage === 'write-blank', registrationUnknown: uncertain };
        const location = 'src/studio/studio-controller.mjs:project-create';
        if (!traceId) diagLog.error({ layer: 'host', code, channel, location, summary: code, detail });
        throw Object.assign(new Error(code), { code, diag: { ...detail, layer: 'host', location } });
      }
    }
    if (channel === 'diag:list' || channel === 'diag:export' || channel === 'diag:clear' || channel === 'diag:prefs') {
      return diagLogs.handleRpc(channel, payload);
    }
    // Every conversation action is authorized against the native ownership registry.
    return createOfficialChatRpc(await officialStore(), agentService, {
      // The trace tab's reading: what this turn called and what came back.
      turnLog: turnLogOf,
      // Openers for an empty conversation: only public project facts (clips,
      // storyboard) decide, and only the ids cross the wire.
      starters: createProjectStarters(verifyOfficialProject),
      /* 官方聊天门面短暂不可用时，模式切换仍写进同一份会话模式存储。 */
      workMode: {
        get: (projectId, conversation) => nativeAgentService?.getWorkMode?.(projectId, conversation),
        set: (projectId, conversation, patch) => nativeAgentService?.setWorkMode?.(projectId, conversation, patch),
      },
      workTree: (projectId, opts) => loadProjectWorkTree(projectId, opts),
      setDirector: (projectId, sessionId) => setProjectDirector(projectId, sessionId),
      workPreview: async (projectId, batchId, workId, expectedRevision) => {
        const svc = await batchService();
        return resolveWorkPreview({ batchService: svc, studio: getBatchStudioPort(), projectId, batchId, workId, expectedRevision });
      },
      workEnter: async (projectId, batchId, workId, navigationEpoch, requestedConversation) => {
        const svc = await batchService();
        const batch = svc.read(batchId);
        if (!batch || batch.projectId !== projectId) {
          throw Object.assign(new Error('Work does not belong to this project'), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
        }
        const binding = await svc.open(batchId, workId);
        const ready = Boolean(binding.workProjectId && binding.conversation && !binding.chatUnbound);
        if (!ready) {
          return {
            ok: false,
            ready: false,
            projectId: binding.workProjectId ?? null,
            workProjectId: binding.workProjectId ?? null,
            childId: binding.childId ?? null,
            conversation: binding.conversation ?? null,
            state: binding.state,
            reason: !binding.workProjectId ? 'WORK_NOT_READY' : 'WORK_CHAT_UNBOUND',
            ...(navigationEpoch !== undefined ? { navigationEpoch } : {}),
          };
        }
        let targetConversation = binding.conversation;
        if (typeof requestedConversation === 'string' && requestedConversation && requestedConversation !== binding.conversation) {
          const loadedSub = await officialStore().load(binding.workProjectId).catch(() => null);
          const subSessions = Array.isArray(loadedSub?.sessions) ? loadedSub.sessions : [];
          const found = subSessions.find(s => (s?.id ?? s?.conversation) === requestedConversation && s?.archived !== true && s?.unavailable !== true);
          if (!found) {
            return {
              ok: false,
              ready: false,
              projectId: binding.workProjectId,
              workProjectId: binding.workProjectId,
              childId: binding.childId ?? null,
              conversation: null,
              state: binding.state,
              reason: 'WORK_CONVERSATION_NOT_FOUND',
              ...(navigationEpoch !== undefined ? { navigationEpoch } : {}),
            };
          }
          targetConversation = requestedConversation;
        }
        return {
          ok: true,
          ready: true,
          projectId: binding.workProjectId,
          workProjectId: binding.workProjectId,
          childId: binding.childId ?? null,
          conversation: targetConversation,
          state: binding.state,
          ...(navigationEpoch !== undefined ? { navigationEpoch } : {}),
        };
      },
      collaboration: {
        getState: async (projectId, conversation) => {
          try {
            const { liveAgent, rootSessionId, isChild } = await resolveSessionLiveAgent(projectId, conversation);
            return await teamPort.getState({
              projectId,
              conversation,
              liveAgent,
              rootSessionId,
              isChild,
              draftKey: conversation ? `${projectId}:${conversation}` : '',
            });
          } catch (error) {
            // The Studio shell may still be polling the conversation the person
            // just archived or deleted from the sidebar. Archived/deleted chats
            // are unavailable by design; answer with a quiet disabled state
            // instead of a 503 that floods both diagnostic logs and retries.
            if (error?.code !== 'OFFICIAL_CHAT_UNAVAILABLE') throw error;
            return {
              available: false,
              enabled: false,
              isDraft: false,
              isLead: false,
              followLead: false,
              canToggle: false,
              rootSessionId: null,
              reason: '会话已归档或不可用',
              members: [],
              tasks: [],
              capacity: { known: false, running: 0, limit: 0, available: 0 },
            };
          }
        },
        setEnabled: async (projectId, conversation, enabled, operationId) => {
          const { liveAgent, isChild } = await resolveSessionLiveAgent(projectId, conversation, { write: true });
          return teamPort.setEnabled({
            liveAgent,
            isChild,
            enabled,
            operationId,
            draftKey: conversation ? `${projectId}:${conversation}` : '',
          });
        },
        getBoard: async (projectId, conversation) => {
          try {
            const { liveAgent, rootSessionId } = await resolveSessionLiveAgent(projectId, conversation);
            return await teamPort.getBoard({ liveAgent, rootSessionId });
          } catch (error) {
            if (error?.code !== 'OFFICIAL_CHAT_UNAVAILABLE') throw error;
            return { available: false, enabled: false, tasks: [], members: [], capacity: { known: false, running: 0, limit: 0, available: 0 } };
          }
        },
        updateTask: async (projectId, conversation, request) => {
          const { liveAgent, isChild } = await resolveSessionLiveAgent(projectId, conversation, { write: true });
          if (isChild || !liveAgent) {
            throw Object.assign(new Error('仅总导演根会话可执行该任务操作'), { code: 'TEAM_LEAD_REQUIRED' });
          }
          return teamPort.updateTask(liveAgent, request);
        },
      },
      batchControl: {
        stopWork: async (projectId, batchId, workId, conversation) => {
          const svc = await batchService();
          const snap = svc.readSnapshot?.(batchId) ?? svc.read(batchId);
          if (!snap || snap.projectId !== projectId) throw Object.assign(new Error('Batch does not belong to this project'), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
          if (conversation && snap.sourceConversation && snap.sourceConversation !== conversation) {
            throw Object.assign(new Error('Batch does not belong to this root conversation'), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
          }
          return svc.stopWork(batchId, workId);
        },
        stopBatch: async (projectId, batchId, conversation) => {
          const svc = await batchService();
          const snap = svc.readSnapshot?.(batchId) ?? svc.read(batchId);
          if (!snap || snap.projectId !== projectId) throw Object.assign(new Error('Batch does not belong to this project'), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
          if (conversation && snap.sourceConversation && snap.sourceConversation !== conversation) {
            throw Object.assign(new Error('Batch does not belong to this root conversation'), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
          }
          return svc.stopBatch(batchId);
        },
        retryWork: async (projectId, batchId, workId, conversation) => {
          const svc = await batchService();
          const snap = svc.readSnapshot?.(batchId) ?? svc.read(batchId);
          if (!snap || snap.projectId !== projectId) throw Object.assign(new Error('Batch does not belong to this project'), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
          if (conversation && snap.sourceConversation && snap.sourceConversation !== conversation) {
            throw Object.assign(new Error('Batch does not belong to this root conversation'), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
          }
          const rootConv = conversation || snap.sourceConversation || '';
          const identity = rootConv ? await resolveSessionLiveAgent(projectId, rootConv).catch(() => null) : null;
          return svc.retryWork(batchId, workId, { parent: identity?.liveAgent ?? undefined });
        },
        reconcileBatch: async (projectId, batchId, conversation) => {
          const svc = await batchService();
          const snap = svc.readSnapshot?.(batchId) ?? svc.read(batchId);
          if (!snap || snap.projectId !== projectId) throw Object.assign(new Error('Batch does not belong to this project'), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
          if (conversation && snap.sourceConversation && snap.sourceConversation !== conversation) {
            throw Object.assign(new Error('Batch does not belong to this root conversation'), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
          }
          const rootConv = conversation || snap.sourceConversation || '';
          const identity = rootConv ? await resolveSessionLiveAgent(projectId, rootConv).catch(() => null) : null;
          const liveAgent = identity?.liveAgent
            ?? (snap.rootSessionId ? await resolveTeamAgent(snap.rootSessionId).catch(() => null) : null);
          return svc.reconcileBatch(batchId, { liveAgent });
        },
      },
      // A degraded optional surface (the thinking menu) says why here instead of
      // raising a 503 the person has to read.
      log: (event, fields) => { void log.info(event, fields); },
    })(channel, payload);
  };
  // Stage 1 trust model: the editor origin is the official OpenFilm window for
  // this local DSH user (the same trust upstream's desktop app gives its own
  // window). A project ID is still checked against Studio's live project list,
  // so a stale or invented ID is refused. Cross-project reading inside that
  // trusted window matches upstream, not a new privilege; a signed per-frame
  // scope can replace this later without changing the page.
  const authorizeOfficialProject = async (_req, projectId) => {
    try { await verifyChatTarget(projectId); return true; } catch { return false; }
  };
  const dshFilmDir = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'no996-openfilm');
  const nativeSessions = createDshSessionStore({ file: join(dshFilmDir, 'session-ownership-v3.json') });
  const notifyChat = (projectId, reason) => {
    try { eventHub.publish(projectId, { key: 'dsh-native', kind: 'conversation_archived', reason }, { replay: false }); }
    catch { /* The session is already committed. */ }
  };
  let detachDeletedSession = async () => {};
  const gateway = createSessionGateway({ controller: ctx.sessionController, bindings: nativeSessions, archive,
    verify: verifyChatTarget, create: (id, draft) => nativeAgentService.createSession(id, draft), changed: notifyChat,
    discardSession: createSessionTrash({ dshHome: process.env.DSH_HOME || join(homedir(), '.dsh') }),
    detachSession: (projectId, sessionId) => detachDeletedSession(projectId, sessionId) });
  const sessionPermissions = createSessionPermissions({ ctx, gateway, verify: verifyChatTarget });
  // Pin and display name of a project in the editing area; cosmetic and local to
  // this list (never the project's real name or the DSH Session title).
  const editingPrefs = createEditingPrefs({ file: join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'no996-openfilm', 'editing-prefs.json') });
  if (process.env.NO996_EDITING_WORKER === '1' && !editingWorkerBridge) {
    editingAssets = createEditingAssetIndex({ storageDir: join(dshFilmDir, 'editing-assets') });
    editingWorkspaces = createEditingWorkspaceCatalog({
      getRegistry: () => ctx.get?.('workspaceRegistry') ?? ctx.workspaceRegistry,
      gateway,
      archive,
      prefs: editingPrefs,
      listStudioProjects: async () => {
        const proxy = await lastProxy;
        if (!proxy || typeof proxy.listProjects !== 'function') throw Object.assign(new Error('Studio project registry is not ready'), { code: 'EDITING_WORKSPACE_UNAVAILABLE' });
        return proxy.listProjects();
      },
      listNativeSessions: async () => {
        const listed = await ctx.sessionController.list({}, AbortSignal.timeout(5000));
        return Array.isArray(listed?.items) ? listed.items : [];
      },
      log: (event, fields) => void log.warn?.(event, fields),
    });
    detachDeletedSession = (projectId, sessionId) => editingWorkspaces.detachSession(projectId, sessionId);
  }
  // The only irreversible folder action: guarded move to `<projects root>/../.no996-trash`
  // (or an explicit permanent delete). Kept injectable for tests.
  const projectTrash = createProjectTrash();
  // Deleting must not depend on Studio still listing the project: a folder Studio
  // never indexed is exactly the one people ask to remove, and it used to answer
  // 404 while the row sat on screen. The ACP binding is Host-owned and carries the
  // path, so it is the fallback identity. The move itself stays guarded by
  // project-trash (realpath, marker files, home/root, already-trashed).
  async function resolveDeleteTarget(projectId) {
    try {
      const identity = await verifyOfficialProject(projectId);
      return { ...identity, source: 'studio' };
    } catch { /* fall back to the binding */ }
    const record = nativeSessions.get(projectId);
    if (record && typeof record.cwd === 'string' && record.cwd) {
      try {
        const path = await realpath(record.cwd);
        return { projectId, path, source: 'binding' };
      } catch { /* the folder is already gone; the records still need clearing */ }
    }
    throw Object.assign(new Error('Studio does not know this project and no binding has its path'), { code: 'UNKNOWN_PROJECT' });
  }

  const deleteEditingProject = createEditingProjectDelete({
    verifyProject: resolveDeleteTarget,
    acpSessions: nativeSessions,
    editingPrefs,
    officialStore,
    archive,
    trash: projectTrash,
    reset: projectId => nativeAgentService?.reset?.(projectId),
    log,
  });
  /** Read a small JSON request body; returns {} on anything malformed. */
  const archiveState = async (projectId, conversation) => {
    if (conversation) return gateway.resolve(projectId, conversation);
    await verifyChatTarget(projectId);
    return { sessionId: null, archived: false, available: archive.available };
  };
  const beforeProjectDelete = async projectId => {
    try { await nativeAgentService?.reset?.(projectId); } catch { /* the delete still has to run */ }
    for (const row of nativeSessions.all().filter(row => row.projectId === projectId)) {
      if (!archive.isArchived(row.sessionId)) await archive.archive(row.sessionId, { stopActivity: true });
    }
  };
  const chatTrace = createChatTrace();
  if (chatTrace.enabled) void log.info('chat-trace', { enabled: true, dir: tmpdir() + '\\no996-editor\\trace' });
  const isProjectAgent = agent => Boolean(agent && !disposed && nativeAgentService?.isProjectAgent?.(agent));
  const isWritableProjectAgent = agent => {
    if (!isProjectAgent(agent)) return false;
    const pid = projectOfAgent(agent)?.projectId;
    if (pid && batchServiceInstance && typeof batchServiceInstance.isWorkWriteAllowed === 'function' && !batchServiceInstance.isWorkWriteAllowed(pid, agent.id)) {
      return false;
    }
    return true;
  };
  isProjectAgentRef = isProjectAgent;
  // One project-scoped event fan-out feeds the official chat's stream.
  const eventHub = createOfficialEventHub();
  archive.subscribe(() => {
    for (const id of new Set(nativeSessions.all().map(row => row.projectId))) notifyChat(id, 'workspace');
  });
  const runtimePreview = createRuntimePreview({ root: join(pluginHome, 'runtime-preview'), verifyProject: verifyOfficialProject,
    canWrite: async id => {
      if ((await archiveState(id)).archived) throw Object.assign(new Error('RUNTIME_ARCHIVED'), { code: 'RUNTIME_ARCHIVED' });
    },
    onCommit: (id, revision) => eventHub.publish(id, { type: 'runtime_revision', revision }, { replay: false }),
  });
  // Every envelope that goes to the panel is also kept, per project and turn, as
  // the trace tab's reading: the tab renders one line per event, so what the turn
  // called (tool name, arguments, result) is finally visible instead of only the
  // chat's three-word action rows. Bounded: a long turn keeps its last events.
  const { recordTurnEvent, turnLogOf } = createTurnLog();
  // Approval questions travel the same stream as transcript updates. `publish`
  // reports whether a live transport accepted the write, which is exactly the
  // coordinator's delivery contract (acceptance, not proof of rendering).
  const deliverToPanel = (projectId, event) => {
    const delivered = eventHub.publish(projectId, event);
    bridgeTrace.emit(projectId, event, delivered);
    recordTurnEvent(projectId, event);
    chatTrace.record(projectId, event);
    return delivered;
  };
  const approvals = createOfficialApprovals({ deliver: (projectId, event) => eventHub.publish(projectId, event, { replay: false }) });
  // The panel's conversation is an ACP child. The agent owns the Session, so the
  // panel and the sidebar share one conversation and the shell's own ACP surface
  // (thinking, tools, resume, model menu) is exactly what the page draws.
  const prepareProjectInstructions = async (projectId, projectPath) => {
    const result = ensureProjectInstructions({ root: projectPath });
    if (result.created) void log.info('project-instructions', { projectId });
    else {
      const upgraded = upgradeProjectInstructions({ root: projectPath });
      if (upgraded.upgraded) void log.info('project-instructions-upgraded', { projectId });
    }
  };

  const filmTrace = createFilmTrace({ diagLog, log });
  const isFilmPresetAgent = agent => {
    try { return isFilmAgent(agent, ctx.get?.('agentPresets') ?? ctx.agentPresets); } catch { return false; }
  };
  const projectOfAgent = agent => {
    const native = nativeAgentService?.projectOfAgent?.(agent);
    return native ? { projectId: native.projectId, path: native.path, conversation: native.conversation ?? '', available: true } : undefined;
  };
  const modeService = createModeService({
    ctx,
    resolveBinding: ({ sessionId, projectId, conversation }) => {
      if (sessionId) {
        const agent = ctx.agents?.get?.(sessionId);
        const binding = agent ? projectOfAgent(agent) : undefined;
        if (binding?.projectId) {
          const child = nativeSessions.childOf(binding.projectId, binding.conversation);
          if (child?.parentSessionId) {
            return {
              kind: 'work',
              projectId: binding.projectId,
              conversation: binding.conversation,
              sessionId,
              parentSessionId: child.parentSessionId,
            };
          }
          return { kind: 'bound', projectId: binding.projectId, conversation: binding.conversation, sessionId };
        }
      }
      if (projectId && conversation) {
        const child = nativeSessions.childOf(projectId, conversation);
        if (child?.parentSessionId) {
          const rec = nativeSessions.getSession(projectId, conversation);
          return {
            kind: 'work',
            projectId,
            conversation,
            sessionId: rec?.sessionId || conversation,
            parentSessionId: child.parentSessionId,
          };
        }
      }
      return null;
    },
    onTrace: (event, fields) => filmTrace.emit(event, fields),
  });
  const filmModeOf = agent => {
    const sid = agent?.session?.id;
    return typeof sid === 'string' ? modeService.getSync({ sessionId: sid }) : undefined;
  };
  nativeAgentService = createDshNativeAgentService({
    ctx,
    verifier: verifyChatTarget,
    restoreVerifier: async projectId => {
      if (!upstream) await runtime.ensureStarted();
      return verifyChatTarget(projectId);
    },
    canRestoreAgent: agent => archive.state(agent?.id) === 'live',
    store: nativeSessions,
    beforeSend: ({ projectId, conversation }) => gateway.resolve(projectId, conversation, true),
    emit: async (projectId, event) => deliverToPanel(projectId, event),
    prepareProject: prepareProjectInstructions,
    approvals,
    creationReferences: creationLibrary.forProject,
    projectContext: editingAssets
      ? ({ projectId, projectPath }) => editingAssets.contextFor(projectId, projectPath)
      : undefined,
    templateReference: async (path, projectId) => (await runtimePreview.read(projectId).catch(() => null))
      ? '当前项目是内置实时舞台。编辑标题、速度或字幕时，先用 no996_runtime_edit 的 read 获取修订，再用相应操作提交。不要编辑空白 film.html，不要调用普通剪辑导出。只有工具确认保存才说已保存；不要声称浏览器已呈现。'
      : projectTemplateContext(path, async () => (await listTemplates(templatesRoot)).map(item => item.id)),
    defaultSelection: async () => {
      try {
        const status = await workbenchAuth.status().catch(() => null);
        if (status?.loggedIn && !status?.guest && !status?.dev) {
          const providers = ctx.llm?.listProviders?.() ?? [];
          if (providers.some(p => p?.id === 'no996')) {
            return { provider: 'no996', model: 'auto' };
          }
        }
      } catch { /* ignore and fall back */ }
      try {
        const current = ctx.agentDefaultModel?.currentSelection?.();
        if (current && (current.provider || current.model)) return current;
      } catch { /* ignore */ }
      return undefined;
    },
    log: (event, fields) => void log.info(event, fields),
    diag: diagLog,
    modeService,
    onNewRoot: async (projectId, draft, sessionId) => {
      sessionPermissions.applyDraft(projectId, draft, sessionId);
      if (!draft || partProjects.has(projectId)) return;
      await teamPort.initializeRoot({ projectId, draft, sessionId,
        resolveAgent: resolveTeamAgent,
      }).catch(() => log.warn('team-init-unavailable'));
    },
    filmModeOf,
    setFilmMode: (sessionId, patch) => {
      const isAgentPhaseOnly = patch?.choice === undefined && patch?.mode === undefined &&
        patch?.autoExport === undefined && typeof patch?.effective === 'string';
      return isAgentPhaseOnly
        ? modeService.setAgentPhase({ sessionId }, { phase: patch.effective, reason: patch.reason || '' })
        : modeService.applyUserPatch({ sessionId }, patch, { source: 'slash-command', verifyPreset: false });
    },
  });
  const agentService = officialShell ? nativeAgentService : null;  const disposeSearchRouter = searchRouter.mount();
  void capabilitySettings.get().then(searchRouter.syncAllLiveAgents).catch(() => {});
  /**
   * Which tools ride along in a turn. The schema of every registered tool is sent on every
   * request, so a chat/planning turn should not carry the production-only ones (batch, export
   * checks, vision, rhythm…). The core set is what any request may need; everything else opens
   * once the conversation is producing. Unknown mode means producing: never hide work by accident.
   */
  /**
   * Which tools ride along in a turn. The schema of every registered tool is sent on every
   * request, so a chat/planning turn should not carry the production-only ones (batch, export
   * checks, vision, rhythm…). The core set is what any request may need; everything else opens
   * once the conversation is producing. Unknown mode means producing: never hide work by accident.
   */
  const toolRegistrar = createFilmToolRegistrar({
    ctx,
    ensureAgentBinding: (agent, signal) => nativeAgentService.ensureAgentBinding(agent, signal),
    isProjectAgent,
    projectOfAgent,
    isChildWorkAgent: (agent) => {
      const binding = projectOfAgent(agent);
      return Boolean(binding?.projectId && (partProjects.has(binding.projectId) || nativeSessions.childOf(binding.projectId, binding.conversation)));
    },
    canWriteWork: async (agent, binding) => {
      const svc = await batchService();
      const current = projectOfAgent(agent);
      const target = svc.findByChild(agent.session.id);
      return current?.projectId === binding.projectId && current.conversation === binding.conversation
        && target?.projectId === binding.projectId && target.conversationId === binding.conversation
        && svc.isWorkWriteAllowed(binding.projectId, agent.session.id);
    },
    getModeSync: (agent, binding) => {
      if (binding?.projectId) {
        return modeService.getSync({ projectId: binding.projectId, conversation: binding.conversation, sessionId: agent?.session?.id });
      }
      const sid = agent?.session?.id;
      return typeof sid === 'string' ? modeService.getSync({ sessionId: sid }) : undefined;
    },
    capabilities,
    runtimePreview,
    onTrace: (event, fields) => filmTrace.emit(event, fields),
  });
  const registerProjectTool = (tool) => toolRegistrar.registerTool(tool, { useCapability: true, scopePredicate: isProjectAgent });
  const guideTool = createGuideTool((agent) => isProjectAgent(agent) || isFilmPresetAgent(agent));
  const unregisterGuide = toolRegistrar.registerTool(guideTool, { useCapability: false });
  // One Studio client for every project tool: it resolves the live upstream, adds
  // the key the page must never see, and turns a failure into readable text.
  const studioHttp = () => {
    if (!httpClient) {
      httpClient = createStudioHttp({
        studio: async () => {
          // A closed panel is not a reason to refuse: starting Studio here is what
          // the panel would have done, and it is the same process.
          try { await runtime.ensureStarted(); } catch { /* fall through: the tool reports it */ }
          return upstream ? { origin: upstream.origin, key: upstream.key, version: OPENFILM_VERSION } : undefined;
        },
      });
    }
    return httpClient;
  };
  const filmTools = [
    createFrameTool({ isProjectAgent, projectOf: projectOfAgent, http: studioHttp, attachments: () => ctx.get('attachments'), llm: () => ctx.llm }),
    ...createVisionTools({
      isProjectAgent,
      projectOf: projectOfAgent,
      attachments: () => ctx.get('attachments'),
      authStore: visionAuthStore,
      requireConfirmation: true,
      visionPack,
      conversationOf: agent => projectOfAgent(agent)?.conversation || '',
    }),
    createFilmTool({ isProjectAgent: isWritableProjectAgent, projectOf: projectOfAgent, http: studioHttp, studioRunning: () => runtime.status()?.running === true }),
    createFontsTool({ isProjectAgent, projectOf: projectOfAgent, http: studioHttp }),
    createKitTool({ isProjectAgent, projectOf: projectOfAgent }),
    createAudioTool({ isProjectAgent, projectOf: projectOfAgent }),
    createRhythmTool({ isProjectAgent, projectOf: projectOfAgent }),
    createSfxTool({ isProjectAgent, projectOf: projectOfAgent }),
    createLibraryTool({
      isProjectAgent,
      projectOf: projectOfAgent,
      http: studioHttp,
      templates: async () => (await Promise.all([
        templateCatalog(templatesRoot), templateCatalog(externalTemplateRoot(), { source: 'external' }),
      ])).flat(),
      templateDetail: id => id.startsWith('external:')
        ? templateDetails(externalTemplateRoot(), id.slice('external:'.length), { source: 'external' })
        : templateDetails(templatesRoot, id),
    }),
    // Plan before cutting: the storyboard is the contract the timeline follows, and
    // "from-script" turns a transcript into shots on sentence boundaries.
    createStoryboardTool({ isProjectAgent, projectOf: projectOfAgent }),
    createTemplateTool({ isProjectAgent, store: localTemplates }),
    createBrandTool({ isProjectAgent, projectOf: projectOfAgent, verifyProject: verifyOfficialProject }),
    createGetTool({ isProjectAgent, projectOf: projectOfAgent, http: studioHttp, prepareVoice: voiceSettings.prepare }),

    createClipTool({ isProjectAgent: isWritableProjectAgent, projectOf: projectOfAgent, http: studioHttp }),
    // Batch producing: plan first, start when asked. The service is lazy because it
    // needs the Studio client and the DSH session service assembled below.
    createBatchTool({
      isProjectAgent: agent => isProjectAgent(agent) && !partProjects.has(projectOfAgent(agent)?.projectId),
      projectOf: projectOfAgent, service: batchService,
      getWorkMode: (projectId, conversation) => nativeAgentService?.getWorkMode?.(projectId, conversation),
      getTeamState: async ({ project, agent }) => teamPort.getState({
        projectId: project?.projectId,
        conversation: project?.conversation,
        liveAgent: agent,
        rootSessionId: project?.sessionId ?? agent?.session?.id ?? agent?.id,
        isChild: false,
      }),
      enableTeam: async ({ project, agent }) => teamPort.setEnabled({
        liveAgent: agent,
        isChild: false,
        enabled: true,
        draftKey: project?.conversation ? `${project.projectId}:${project.conversation}` : '',
      }),
      confirmStart: async ({ project, works, exec, executionMode, deliveryPolicy, planDigest }) => {
        const turn = nativeAgentService?.activeToolTurn(exec.agent);
        if (!turn || turn.projectId !== project.projectId || turn.conversation !== project.conversation || exec.signal?.aborted) return false;
        const modeLabel = executionMode === 'team' ? '原生团队' : '独立派发';
        const policyLabel = deliveryPolicy === 'reviewFirst' ? '先审阅' : '自动交付';
        const accepted = await approvals.request({ projectId: turn.projectId, key: turn.key, agentId: turn.agentId,
          toolName: 'no996_batch', callId: exec.callId, signal: exec.signal,
          displayTitle: `开始批量制片 · ${works.length} 条 · ${modeLabel} · ${policyLabel}${planDigest ? ` (${planDigest.slice(0, 8)})` : ''}` });
        return accepted === 'allowed-once' && !exec.signal?.aborted && nativeAgentService?.activeToolTurn(exec.agent)?.token === turn.token;
      },
    }),
    createAssetsTool({ isProjectAgent: isWritableProjectAgent, projectOf: projectOfAgent, http: studioHttp }),
    (() => {
      const deliveryTracker = createExportDeliveryTracker({
        readFilmRev: async projectId => {
          const film = await getBatchStudioPort().readFilm(projectId);
          return typeof film?.rev === 'string' ? film.rev : null;
        },
        getBatchService: () => batchService(),
      });
      return createExportTool({
        isProjectAgent: isWritableProjectAgent,
        projectOf: projectOfAgent,
        http: studioHttp,
        onExportStarted: info => deliveryTracker.onExportStarted(info),
        onExportStatus: info => deliveryTracker.onExportStatus(info),
        getWorkMode: (projectId, conversation) => nativeAgentService?.getWorkMode?.(projectId, conversation),
        activeTurn: agent => nativeAgentService?.activeToolTurn(agent),
        hasFullAccess: sessionPermissions.hasFullAccess,
        verifyAutomatic: project => {
          try { const report = checkEditableDeliverable(project.path); return report.ok && report.clips.length > 0; }
          catch { return false; }
        },
        confirm: ({ turn: { projectId, key, agentId }, ask, callId, signal }) => approvals.request({
          projectId, key, agentId, toolName: 'no996_export', callId, signal,
          displayTitle: exportConfirmationTitle(ask),
      }),
    });
    })(),
    createCliTool({ isProjectAgent, projectOf: projectOfAgent }),
  ];
  const unregisterFilmTools = filmTools.map(registerProjectTool);
  /**
   * `no996_mode` is the one tool that must also work outside a panel-bound
   * conversation: in a film-preset conversation started from DSH's composer it
   * is how auto mode moves its own phase. Same contract, two state homes.
   */
  const isFilmSessionAgent = isFilmPresetAgent;
  const isModeSession = agent => isProjectAgent(agent) || isFilmSessionAgent(agent);
  const modeTool = createModeTool({
    isProjectAgent,
    projectOf: projectOfAgent,
    getMode: (projectId, conversation) => nativeAgentService?.getWorkMode?.(projectId, conversation),
    setMode: (projectId, conversation, next) => nativeAgentService?.setWorkMode?.(projectId, conversation, next),
    isFilmSession: isFilmSessionAgent,
    getSessionMode: agent => modeService.getSync({ sessionId: agent?.session?.id }),
    setSessionMode: (agent, patch) => modeService.setAgentPhase({ sessionId: agent?.session?.id }, {
      phase: patch?.effective,
      reason: patch?.reason || '',
    }),
  });
  unregisterFilmTools.push(toolRegistrar.registerTool(modeTool, { useCapability: true, scopePredicate: isModeSession }));
  const runtimeEditTool = createRuntimePreviewTool({ preview: runtimePreview, projectOf: agent => isProjectAgent(agent) ? projectOfAgent(agent) : undefined });
  unregisterFilmTools.push(toolRegistrar.registerTool(runtimeEditTool, { useCapability: false }));
  // Hydration is intentionally lazy: nothing claims a persisted Session on
  // startup. Opening a project in the video panel resolves or creates its
  // conversation, so a missing hint can never block the UI.
  const askAgent = createDshAskAgent({ llm: ctx.llm, agentDefaultModel: ctx.agentDefaultModel });
  const createSpoken = createSpokenCreation({ ask: askAgent, projectParent: projectParentDir,
    remember: async (project, ratio) => {
      const done = await finishTemplateCreation({ projectId: project.id, path: project.path }, {
        activate: () => writeActiveTemplates(project.path, ['vibe-explainer']),
        remember: () => finishOnboardingProject('vibe-explainer', { projectId: project.id, path: project.path }, { ratio }),
      });
      return done.warnings;
    },
  });

  // Local transcription. The engine that hears runs on this CPU; the model that
  // polishes product names is the session's. Registered here rather than with the
  // other tools because that polish pass needs askAgent, which is built above the
  // Studio runtime and below the tool list.
  const transcribeTool = createTranscribeTool({
    isProjectAgent,
    projectOf: projectOfAgent,
    service: transcribeService,
    resolveChoice: ({ purpose }) => asrChoice.resolve({ purpose }),
    refine: ({ segments, signal }) => refineTranscript({ ask: askAgent, segments, signal }),
  });
  const unregisterTranscribe = registerProjectTool(transcribeTool);
  // The install path the panel can use without a chat turn: a fresh machine needs
  // 228 MB of weights, and the person should be able to start that from the UI.
  // The film tools, for the ACP child. No cookie admission: the caller is the
  // child process and proves itself with the per-Session bearer token above.
  const router = createRouter({ webServer: ctx.webServer, log });
  const registerRoute = router.register;
  const trackRoute = router.track;
  const rollbackRoutes = router.rollback;
  trackRoute(registerCapabilityRoute({ ctx, register: registerRoute, settings: capabilitySettings, policy: capabilities, onChange: searchRouter.syncAllLiveAgents }));
  trackRoute(registerAgentExtensionsRoute({ ctx, register: registerRoute }));
  trackRoute(registerCreationLibraryRoute({ ctx, register: registerRoute, library: creationLibrary, verifyProject: verifyOfficialProject }));
  const { loadProjectWorkTree, setProjectDirector } = createProjectWorkTreeLoader({
    verifyProject: verifyOfficialProject,
    getSessionGateway: officialStore,
    getBatchService: batchService,
    editingPrefs,
  });
  const batchRoutes = createBatchRoutes({
    ctx,
    register: registerRoute,
    track: trackRoute,
    getService: batchService,
    getStudio: getBatchStudioPort,
    getWorkTree: loadProjectWorkTree,
    setDirector: setProjectDirector,
  });

  // Performance numbers the panel records as it mounts, rebuilds and exports.
  // Read-only by design: the page asks for a snapshot, nothing can tune it.
  const perfMetrics = createPerfMetrics();
  trackRoute(createPerfRoutes({ ctx, register: registerRoute, track: trackRoute, metrics: perfMetrics }));
  trackRoute(createFilmModeRoutes({
    ctx, register: registerRoute, track: trackRoute,
    modeService,
    toolSummaryFor: (state, sessionId) => {
      const agent = ctx.agents?.get?.(sessionId);
      const sc = agent && projectOfAgent(agent) ? 'bound' : 'native';
      return summarizeCatalogForMode(state, sc);
    },
    scopeOf: sessionId => {
      const agent = ctx.agents?.get?.(sessionId);
      return agent && projectOfAgent(agent) ? 'bound' : 'native';
    },
    onChange: (_sessionId, state) => void log.info('film-mode', { mode: state.choice || state.mode, phase: phaseOfWorkMode(state), revision: state.revision }),
  }));
  trackRoute(createBrandRoutes({ ctx, register: registerRoute, track: trackRoute }));

  // Runtime close already drains the attached proxies before closing Studio.
  const restartBackend = createBackendRestart({ close: () => runtime.close(), start: () => runtime.ensureStarted(), log });
  trackRoute(registerRoute({
    kind: 'exact',
    path: '/api/no996-openfilm/restart-backend',
    async handler(req, res) {
      res.setHeader('cache-control', 'no-store');
      res.setHeader('content-type', 'application/json; charset=utf-8');
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end('{}'); return; }
      const admission = ctx.connection.admit({ headers: req.headers });
      if ('rejection' in admission) { res.writeHead(admission.rejection).end('{}'); return; }
      if (!isBrowserPeer(ctx, req.headers, admission.peer)) { res.writeHead(403).end('{}'); return; }
      const result = await restartBackend();
      if (!res.destroyed) res.writeHead(result.ok ? 200 : result.code === 'RESTART_IN_PROGRESS' ? 409 : 503).end(JSON.stringify(result));
    },
  }));

  /* P0：壳产物也从 Host 源提供，这样壳页面里的 /api/no996-openfilm/* 天然同源。
     目录在每次请求时解析：换壳（vendor/official-shell 被替换）后立刻生效，
     不需要重启路由，也不需要任何跨源转发。 */
  for (const dispose of mountShellRoutes({
    register: registerRoute,
    uiDirNow: () => {
      try { return fileURLToPath(new URL('../../vendor/official-shell/ui', import.meta.url)); } catch { return ''; }
    },
  })) trackRoute(dispose);

  // System capability (installed tools, downloads, ASR weights): one snapshot
  // shared by the Host RPC and the panel routes, defined in its own module.
  const system = createSystemRoutes({ ctx, register: registerRoute, transcribeService, toolInstaller, detectHostComponents, chromiumSetup, applyMediaPaths });
  const [unregisterTranscribeRoute, unregisterSystemCheck, unregisterSystemInstall] = system.disposers;
  trackRoute(registerRoute({
    kind: 'exact',
    path: '/api/no996-openfilm/models',
    async handler(req, res) {
      res.setHeader('cache-control', 'no-store');
      res.setHeader('content-type', 'application/json; charset=utf-8');
      const admission = ctx.connection.admit({ headers: req.headers });
      if ('rejection' in admission || !isBrowserPeer(ctx, req.headers, admission.peer)) {
        res.writeHead(403).end('{}');
        return;
      }
      if (req.method === 'GET') {
        try {
          res.writeHead(200).end(JSON.stringify(await modelCatalog.snapshot()));
        } catch (error) {
          res.writeHead(500).end(JSON.stringify({ error: String(error?.message || error).slice(0, 200) }));
        }
        return;
      }
      if (req.method !== 'POST') {
        res.writeHead(405, { allow: 'GET, POST' }).end('{}');
        return;
      }
      try {
        const body = await readJsonBody(req, 16 * 1024);
        const action = typeof body?.action === 'string' ? body.action : 'status';
        const targetId = typeof body?.id === 'string' ? body.id : VISION_PACK_ID;
        if (action === 'install') {
          if (targetId === VISION_PACK_ID) {
            void visionPack.startInstall({ force: body?.force === true }).then(() => modelCatalog.bumpRevision()).catch(() => {});
          } else if (targetId === 'sensevoice-small') {
            void transcribeService.setup().then(async () => {
              await asrChoice.enableLocalAfterInstall();
              modelCatalog.bumpRevision();
            }).catch(() => {});
          }
          res.writeHead(200).end(JSON.stringify(await modelCatalog.snapshot()));
          return;
        }
        if (action === 'cancel') {
          if (targetId === VISION_PACK_ID) await visionPack.cancelInstall();
          else if (targetId === 'sensevoice-small') await transcribeService.cancelInstall?.();
          modelCatalog.bumpRevision();
          res.writeHead(200).end(JSON.stringify(await modelCatalog.snapshot()));
          return;
        }
        if (action === 'remove') {
          const result = await modelCatalog.removeModelById(targetId, { cleanResidualsOnly: body?.cleanResidualsOnly === true });
          res.writeHead(200).end(JSON.stringify(result));
          return;
        }
        if (action === 'migrate') {
          const result = await visionPack.preMigrateLegacy();
          modelCatalog.bumpRevision();
          res.writeHead(200).end(JSON.stringify({ ok: true, ...result, catalog: await modelCatalog.snapshot() }));
          return;
        }
        if (action === 'import-local') {
          const result = await visionPack.importFromLocalTarball(typeof body?.path === 'string' ? body.path : '');
          modelCatalog.bumpRevision();
          res.writeHead(200).end(JSON.stringify({ ok: true, vision: result, catalog: await modelCatalog.snapshot() }));
          return;
        }
        res.writeHead(200).end(JSON.stringify(await modelCatalog.snapshot()));
      } catch (error) {
        const status = error?.code === 'MODEL_IN_USE' ? 409 : 400;
        res.writeHead(status).end(JSON.stringify({
          ok: false,
          code: String(error?.code || 'MODELS_ACTION_FAILED'),
          message: String(error?.message || error).slice(0, 200),
        }));
      }
    },
  }));
  const devHmrRequested = !releaseBuild && process.env.NO996_OPENFILM_DEV_HMR === '1';
  const resolveShellForRuntime = async () => {
    if (devHmrRequested) {
      // In Vite HMR mode, UI comes from the Vite Dev Server, not Studio's
      // static sendEditor; return the fallback ui directory if present so
      // startStudio starts /api/* cleanly even without an updated snapshot.
      const fallback = fileURLToPath(new URL('../../vendor/official-shell/ui', import.meta.url));
      return fallback;
    }
    return resolveOfficialShell();
  };
  // Experimental editing runtime: replace only the embedded Studio process and
  // its state. Tool registrations, routes, project verification and the browser
  // proxy stay in place and speak through the worker tunnel. A's own Studio is
  // never spawned here; an absent worker surfaces as retryable unavailable.
  const activateUpstream = activeUpstream => {
    upstream = activeUpstream;
    if (browserPortal && !disposed) {
      void browserPortal.setUpstream(activeUpstream).catch(() => {});
    }
  };
  const deactivateUpstream = async () => {
    upstream = undefined;
    partProjects.clear();
    if (browserPortal) {
      await browserPortal.setUpstream(null).catch(() => {});
    }
    const pending = [...proxies.values()];
    proxies.clear();
    lastProxy = undefined;
    const settled = await Promise.allSettled(pending);
    await Promise.all(settled.filter(item => item.status === 'fulfilled').map(item => item.value.close()));
  };
  const runtime = editingWorkerUpstream
    ? createEditingWorkerRuntime({
      upstream: editingWorkerUpstream,
      isDisposed: () => disposed,
      onReady: async () => activateUpstream(editingWorkerUpstream),
      onClose: deactivateUpstream,
    })
    : createStudioRuntime({ askAgent, ...(officialShell ? { resolveEditorDir: resolveShellForRuntime } : {}), attach: async studio => {
      activateUpstream(studio);
      return deactivateUpstream;
    } });
  ensureStudioForPortal = () => runtime.ensureStarted();
  const attachOfficialEvents = ({ projectId, res, req }) => {
    if (disposed) { res.destroy(); return; }
    if (editingWorkerBridge) {
      void Promise.resolve(editingWorkerBridge.events({ projectId, res, req })).catch(() => {
        if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
        if (!res.writableEnded) res.end('Editing worker event stream unavailable');
      });
      return;
    }
    // A reconnecting page names the last sequence it applied; the hub replays only
    // what came after it, so the turn resumes instead of restarting or losing its middle.
    let afterSeq;
    try {
      const value = new URL(req?.url ?? '', 'http://proxy.invalid').searchParams.get('afterSeq');
      if (value !== null && /^\d{1,12}$/.test(value)) afterSeq = Number(value);
    } catch { /* no cursor: a fresh stream */ }
    attachOfficialEventStream({ hub: eventHub, projectId, response: res, ...(afterSeq === undefined ? {} : { afterSeq }) });
  };
  const devAnyFlag = !releaseBuild && devEnvRequested;
  let devExtension = null;
  let devReady = Promise.resolve(null);
  function proxyFor(browserOrigin, desktop = false) {
    const existing = proxies.get(browserOrigin);
    if (existing) return existing;
    const browser = new URL(browserOrigin);
    // The proxy validates its own Host and Origin before this callback. DSH's
    // cookie is bound to the browser's actual authority, not the bind address.
    const authenticateBrowser = req => {
      if (disposed) return false;
      const headers = { ...req.headers, host: browser.host, origin: browserOrigin };
      const admission = ctx.connection.admit({ headers });
      return !('rejection' in admission) && isBrowserPeer(ctx, headers, admission.peer);
    };
    const pending = Promise.resolve(devReady).then((ext) => createProxy({
      upstream,
      webOrigin: browserOrigin,
      authenticateBrowser,
      desktop,
      officialShell,
      log,
      diagLog,
      devHooks: ext?.devHooks ?? null,
      beforeProjectDelete,
      voiceSettings,
      visionPack,
      modelCatalog,
      /* 壳页面就跑在这个源上：插件自己的 /api/no996-openfilm/* 由这里直接应答，
         否则它们会落进内核静态/API，变成 404（制片面板因此不渲染）。 */
      pluginApi: () => (batchRoutes?.handler ? { [batchRoutes.path]: batchRoutes.handler } : {}),
      rewriteLibraryVoices: async () => {
        try {
          const choice = await voiceSettings.prepare();
          if (choice.selected !== 'no996') return null;
          return await voiceBridge.libraryVoicesPayload();
        } catch {
          return { version: 1, providers: [{ id: 'no996', name: '不加班', models: [{ id: 'workbench-tts', name: '不加班配音' }] }], voices: [] };
        }
      },
      ...(officialShell ? { officialRpc, authorizeOfficialProject, projectTitles: editingWorkerBridge ? undefined : editingPrefs, attachOfficialEvents, readProjectFile: projectFiles.read, openProjectFile: projectFiles.open, revealExport: projectFiles.revealExport } : {}),
    })).then(async next => {
      if (!next || typeof next.bootstrap !== 'function' || typeof next.close !== 'function' || typeof next.editorOrigin !== 'string' || disposed) {
        await next?.close?.();
        throw new Error('Studio proxy is unavailable');
      }
      if (editingWorkerUpstream) {
        editingWorkerUpstream.setPublicOrigins({ editorOrigin: next.editorOrigin, filmOrigin: next.filmOrigin, webOrigin: browserOrigin });
      }
      if (proxies.get(browserOrigin) === pending) lastProxy = pending;
      return next;
    });
    proxies.set(browserOrigin, pending);
    pending.catch(() => { if (proxies.get(browserOrigin) === pending) proxies.delete(browserOrigin); });
    return pending;
  }
  let unregisterTemplateBridge;
  let unregisterAuthBridge;
  let unregisterArchiveBridge;
  let unregisterAttachment;
  let unregisterClientLog;
  let diagLogs;
  try {
  unregisterTemplateBridge = trackRoute(registerTemplateBridge(ctx, {
    webOrigin,
    list: () => listTemplates(templatesRoot),
    create: async (templateId, { origin, desktop }) => {
      await runtime.ensureStarted();
      const proxy = await proxyFor(origin, desktop);
      return officialRpc('template:create', { templateId }, { proxy });
    },
    isDisposed: () => disposed,
  }));
  unregisterAuthBridge = trackRoute(registerAuthBridge(ctx, {
    webOrigin,
    auth: workbenchAuth,
    isDisposed: () => disposed,
    onAuthChanged: () => {
      void refreshVoiceChoice();
      onAuthChanged?.();
      void nativeAgentService?.refreshDefaultModels?.().catch(() => {});
    },
  }));
  unregisterArchiveBridge = trackRoute(registerArchiveBridge(ctx, {
    webOrigin,
    state: archiveState,
    archive: async () => { throw new Error('Exact session required'); },
    unarchive: async () => { throw new Error('Exact session required'); },
    isDisposed: () => disposed,
  }));
  // Who the film agent is told to be, and which instruction files it reads. The
  // chain is computed here (not in the route) so the routes stay about evidence.
  // Shared by /diagnose (per-turn evidence) and /environment (what the film
  // agent can load: preset, skill gate, tools, chain).
  const describeInstructions = path => {
    const chain = instructionChain({
      cwd: path,
      dshHome: process.env.DSH_HOME || join(homedir(), '.dsh'),
      agentsHome: join(homedir(), '.agents'),
    });
    // The resident budget: identity + instruction files. Everything else (guides,
    // skills, library, templates) is read on demand, so this number is the one that
    // must not grow with the number of styles or templates (agent-plan §7).
    const persona = Buffer.byteLength(PERSONA, 'utf8');
    const files = chain.files.reduce((sum, entry) => sum + entry.bytes, 0);
    const total = persona + files;
    return {
      persona,
      ...chain,
      budget: { persona, files, total, limit: 6144, ok: total <= 6144 },
    };
  };
  const projectPathOf = async projectId => {
    try { return (await verifyOfficialProject(projectId))?.path ?? null; } catch { return null; }
  };
  // Diagnose (evidence for "the panel shows nothing") lives in its own module.
  const diagnose = createDiagnoseRoute({
    ctx,
    register: registerRoute,
    track: trackRoute,
    log,
    officialShell,
    archive,
    bridgeTrace,
    runtime,
    permissions: () => sessionPermissions,
    agentService,
    getLastProxy: () => lastProxy,
    instructions: describeInstructions,
    projectPathOf,
    cliGuard: studioCliGuard,
    mic: micDelegation,
  });
  const [unregisterDiagnose] = diagnose.disposers;
  // Environment (evidence for "what can the film agent load"): preset activation,
  // the ACP child's skill gate, the film tool catalog, and the same instruction
  // chain for the named project. Read-only; rendered on the bundle detail page.
  const environment = createEnvironmentRoute({
    ctx,
    register: registerRoute,
    track: trackRoute,
    skillsDir: fileURLToPath(new URL('../../skills', import.meta.url)),
    filmTools: () => [guideTool, ...filmTools, transcribeTool, modeTool, runtimeEditTool, draftTool, searchRouter.searchTool]
      .filter(Boolean).map(tool => ({ name: tool.name, description: tool.description })),
    instructions: describeInstructions,
    projectPathOf,
    activeTemplatesOf: async path => readActiveTemplates(path),
    authStatus: () => workbenchAuth.status(),
    wallet: async () => balanceFromPrefs(await preferences.get()),
  });
  const [unregisterEnvironment] = environment.disposers;

  // Attachment bytes (validated digest → object store) live in their own module.
  const assets = createAssetRoutes({ ctx, register: registerRoute, track: trackRoute });
  const [unregisterAttachment] = assets.disposers;
  // Page-side events worth keeping when a person reports "it broke": the
  // Panel diagnostics routes (client-log) live in their own module.
  const diagnostics = createDiagnosticsRoutes({ ctx, log, clientEvents: CLIENT_EVENTS, register: registerRoute, track: trackRoute });
  const [unregisterClientLog] = diagnostics.disposers;
  // Bootstrap (auth → Studio up → proxy writes the editor origin) lives in its
  // own module; `origin`, `upstream` and the proxy are live values, so they are
  // passed as getters.
  const bootstrap = createBootstrapRoute({
    ctx,
    register: registerRoute,
    track: trackRoute,
    log,
    origin,
    isDisposed: () => disposed,
    getUpstream: () => upstream,
    ensureStudioStarted: () => runtime.ensureStarted(),
    proxyFor,
  });
  const [unregisterBootstrap] = bootstrap.disposers;
  // The sidebar's "剪辑区" dropdown: every Studio project (a folder), with its
  // editing conversations and the DSH Session the panel happens to be bound to.
  // Read-only and cheap: the project list comes from Studio, the binding from
  // the ACP session store. No Session is created and no model is called.
  // Projects without conversations stay listed: a folder that vanished after
  // its last conversation was deleted could never be deleted from here.
  // Editing routes (sessions/prefs/archive/delete) live in their own module;
  // they are tracked through `track`, so rollbackRoutes() disposes them with the rest.
  createEditingRoutes({
    ctx,
    register: registerRoute,
    track: trackRoute,
    acpSessions: nativeSessions,
    resolveBatchChild: async (sessionId, { open }) => {
      const child = nativeSessions.all().find(row => row.sessionId === sessionId && nativeSessions.childOf(row.projectId, row.conversation));
      if (!child) return null;
      const batch = await batchService();
      const target = batch.findByChild(sessionId);
      if (!target || target.projectId !== child.projectId || target.conversationId !== child.conversation) return null;
      const archived = archive.isArchived(sessionId) === true;
      if (open && !archived) await batch.open(target.batchId, target.workId);
      return { projectId: target.projectId, conversationId: target.conversationId, archived, editor: 'cut' };
    },
    archive,
    recoverBindings: createBindingRecovery({
      file: join(dshFilmDir, 'native-sessions.json'), bindings: nativeSessions, gateway, archive, changed: notifyChat,
      projects: async () => (await lastProxy).listProjects(),
    }),
    archiveBatch: createEditingArchiveBatch({
      file: join(dshFilmDir, 'editing-archive-v3.json'), bindings: nativeSessions, archive,
      verify: async (projectId, row) => {
        const target = await gateway.resolve(projectId, row.conversation);
        return target.child ? null : verifyOfficialProject(projectId);
      },
      isBusy: async row => {
        if (nativeAgentService?.turnState(row.projectId, { conversation: row.conversation }).active) return true;
        const state = await ctx.sessionController.state({ sessionId: row.sessionId }, AbortSignal.timeout(6000));
        return Boolean(state.running || state.queue?.length || state.pendingInput?.length);
      },
    }),
    editingPrefs,
    verifyOfficialProject,
    listTemplates,
    templatesRoot,
    getLastProxy: () => lastProxy,
    officialStore,
    deleteEditingProject,
    resolveDeleteTarget,
    log,
    isolatedEditing: Boolean(editingWorkerBridge),
    workerRpc: editingWorkerBridge ? (channel, payload) => editingWorkerBridge.rpc(channel, payload) : null,
  });
  diagLogs = createDiagLogsController({
    ctx,
    register: registerRoute,
    track: trackRoute,
    diagLog,
    pluginLog: log,
    preferences,
    runtime,
    agentService,
    pluginVersion: HOST_VERSION,
    openfilmVersion: studioPackageRoot ? (() => { try { return JSON.parse(readFileSync(join(studioPackageRoot, 'package.json'), 'utf8')).version; } catch { return 'unknown'; } })() : 'unknown',
    officialShell,
  });

  if (devAnyFlag) {
    devReady = import('../dev/index.mjs')
      .then((mod) => {
        if (disposed) return null;
        devExtension = mod.createDevExtensions({
          ctx,
          registerRoute,
          trackRoute,
          officialShell,
          isDisposed: () => disposed,
          getUpstream: () => upstream,
          ensureStudioStarted: () => runtime.ensureStarted(),
          proxyFor,
          getBridge: () => debugBridge,
          setBridge: (next) => { debugBridge = next; },
          getPortalUrl: () => browserPortal?.url ?? '',
          listTemplates,
          templatesRoot,
          say: log,
        });
        return devExtension;
      })
      .catch((error) => {
        // Production `.tgz` omits `src/dev/`; missing dev module is expected and safe.
        if (error?.code !== 'ERR_MODULE_NOT_FOUND') {
          log.warn('dev-extension-load-failed', { message: String(error?.message || error).slice(0, 160) });
        }
        return null;
      });
    portalProxyOptions = async () => {
      const ext = await devReady;
      return {
        officialShell,
        log,
        diagLog,
        devHooks: ext?.portalHooks ?? ext?.devHooks ?? { relaxedEmbed: true },
        beforeProjectDelete,
        voiceSettings,
        visionPack,
        modelCatalog,
        rewriteLibraryVoices: async () => {
          try {
            const choice = await voiceSettings.prepare();
            if (choice.selected !== 'no996') return null;
            return await voiceBridge.libraryVoicesPayload();
          } catch {
            return { version: 1, providers: [{ id: 'no996', name: '不加班', models: [{ id: 'workbench-tts', name: '不加班配音' }] }], voices: [] };
          }
        },
        ...(officialShell ? { officialRpc, authorizeOfficialProject, projectTitles: editingWorkerBridge ? undefined : editingPrefs, attachOfficialEvents, readProjectFile: projectFiles.read, openProjectFile: projectFiles.open, revealExport: projectFiles.revealExport } : {}),
        /* P0′：壳页面就在代理源上，插件自己那一组 /api/no996-openfilm/* 也在这里应答，
           同源、无转发；没有 handler 的路径原样落到内核。 */
        pluginApi: () => (batchRoutes?.handler ? { [batchRoutes.path]: batchRoutes.handler } : {}),
      };
    };
  }

  } catch (error) {
    rollbackRoutes();
    throw error;
  }
  // Elevated means Windows will refuse every file drop into this window (UIPI);
  // recording it here turns a mystery "禁止" into one line of evidence.
  log.info('host-start', {
    version: HOST_VERSION, officialShell, editorPort: Number(process.env.NO996_OPENFILM_EDITOR_PORT || 47822),
    elevated: isElevated(),
    // Evidence that a shell-run CLI inheriting this env cannot pop a browser page.
    cliBrowser: process.env.OPENFILM_NO_BROWSER === '1' ? 'suppressed' : 'allowed',
  });
  // Answer the kernel CLI as the Studio it is looking for, so a shell-run
  // `openfilm open` neither starts a second Studio nor takes the project over.
  // `NO996_STUDIO_CLI_GUARD=off` opts out; a real Studio on the port is left alone.
  void studioCliGuard.start();
  // Warm the editor port at assembly. Otherwise the proxy only exists after the
  // first bootstrap, so opening http://<host>:47822 directly (or pasting the
  // address from the docs) reads as a dead port even though the plugin is fine.
  // A failed first attempt is retried: a plugin reload can arrive while the
  // previous Studio child is still releasing its ports, and that failure is
  // instant and transient. Failures stay non-fatal: the panel bootstraps lazily.
  void (async () => {
    const delays = [1000, 3000, 8000];
    for (let attempt = 1; attempt <= delays.length + 1; attempt += 1) {
      const started = Date.now();
      try {
        await runtime.ensureStarted();
        if (!disposed && upstream) await proxyFor(webOrigin);
        log.info('studio-warm', { ms: Date.now() - started, attempt });
        return;
      } catch (error) {
        // A code, never the message: upstream messages may carry keys or paths.
        const code = String(error?.code || 'OTHER');
        log.warn('studio-warm-failed', { code, attempt, message: String(error?.message || error) });
        if (disposed || attempt > delays.length) return;
        await new Promise(resolve => {
          const timer = setTimeout(resolve, delays[attempt - 1]);
          // Never keep the Host process alive just to retry a warm-up.
          if (typeof timer.unref === 'function') timer.unref();
        });
      }
    }
  })();
  return async () => {
    const closingAt = Date.now();
    disposed = true;
    componentUpdates.dispose();
    chromiumSetup.dispose();
    try { disposeVoiceBridge(); } catch { /* already cleared */ }
    try { disposeSearchRouter(); } catch { /* already cleared */ }
    // Stop the ACP children before the routes go away: a child that outlives the
    // Host keeps holding the project's Session open.
    try { await nativeAgentService?.close?.(); } catch { /* already closed */ }
    try { await modeService?.close?.(); } catch { /* already closed */ }
    try { devExtension?.dispose?.(); } catch { /* already closed */ }
    rollbackRoutes();
    try { unregisterTranscribe(); } catch { /* already gone */ }
    try { unregisterTranscribeRoute(); } catch { /* already gone */ }
    try { unregisterSystemCheck(); } catch { /* already gone */ }
    try { unregisterSystemInstall(); } catch { /* already gone */ }
    try { unregisterGuide(); } catch { /* already gone */ }
    for (const unregisterTool of unregisterFilmTools) {
      try { unregisterTool(); } catch { /* already removed */ }
    }
    // Stop answering approval questions before the stream that carries them goes
    // away, so nothing is left waiting on a listener that can never reply.
    try { approvals.close(); } catch { /* already closed */ }
    try { archive.close(); } catch { /* already closed */ }
    browserPortal = null;
    const closingDebug = debugBridge;
    debugBridge = undefined;
    closingDebug?.then(bridge => bridge.close()).catch(() => {});
    try { eventHub.close(); } catch { /* already closed */ }
    try { bridgeTrace.close(); } catch { /* already closed */ }
    try { diagLog.close(); } catch { /* already closed */ }
    sessionPermissions.close();
    try { await (await brandMemory?.catch(() => undefined))?.close(); } catch { /* already closed */ }
    try { await (await batchServicePromise?.catch?.(() => undefined))?.close?.(); } catch { /* already closed */ }
    await studioCliGuard.stop(); await runtime.close();
    log.info('host-stop', { uptimeMs: closingAt - openedAt, events: log.count });
    await Promise.all([log.flush().catch(() => {}), diagLog.flush().catch(() => {})]);
  };
}
