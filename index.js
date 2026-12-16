import { createDraftTool } from './src/tools/draft-tool.mjs';
import { isFilmAgent } from './src/native/mode-policy.mjs';
import { createStudioController } from './src/studio/studio-controller.mjs';
import { startStudioProxy } from './src/studio/studio-proxy.mjs';
import { createWorkbenchAuth } from './src/auth/workbench-auth.mjs';
import { registerNo996LlmProvider } from './src/native/no996-llm-provider.mjs';
import { registerNo996WebProvider } from './src/native/no996-web-provider.mjs';
import { applyKernelVisionPatch } from './src/studio/kernel-vision-patch.mjs';
import { createEditingRuntimeWorker } from './src/editing-runtime/worker.mjs';
import { createEditingRuntimePool } from './src/editing-runtime/pool.mjs';
import { desktopLibrary } from './src/editing-runtime/project-import.mjs';
import { createEditingModelBroker } from './src/editing-runtime/model-broker.mjs';
import { createEditingWorkerStudioBridge } from './src/editing-runtime/route-bridge.mjs';
import { createEditingWorkerUpstream } from './src/editing-runtime/upstream.mjs';
import { registerEditingFederatedModelProvider } from './src/editing-runtime/worker-model-provider.mjs';

export const inject = [
  'tools',
  'connection',
  'connection.authentication',
  'webServer',
  'llm',
  'agentDefaultModel',
  'storageDomain',
  'sessionController',
  'systemPrompt',
  'agents',
];

/** Register OpenFilm draft tool, No996 LLM/Web adapters, and the Studio host controller. */
export function apply(ctx) {
  // The packaged CLI (open --help) honors this: it prints the address instead of
  // opening a browser. Set on the Host process, so an agent that shells out to the
  // CLI still inherits it — the tool whitelist alone was bypassed that way.
  if (process.env.OPENFILM_NO_BROWSER == null) process.env.OPENFILM_NO_BROWSER = '1';
  // The packaged CLI starts its own Studio on 4747 when it can't find one; the
  // patched kernel reads this and refuses instead, so a shell-run `openfilm open`
  // cannot create a second Studio on the same project folder.
  if (process.env.NO996_EMBEDDED_STUDIO == null) process.env.NO996_EMBEDDED_STUDIO = '1';
  // 视觉权重只认本地模型包：内核缺权重时报错，不许自己联网下载。
  if (process.env.NO996_NO_AUTO_VISION_DOWNLOAD == null) process.env.NO996_NO_AUTO_VISION_DOWNLOAD = '1';
  applyKernelVisionPatch({ log: (line) => ctx.logger?.debug?.(line) });

  const workbenchAuth = createWorkbenchAuth({ dev: process.env.NO996_OPENFILM_DEV === '1' });
  let resolveAttachmentsMod;
  const loadResolveImageAccess = async () => {
    if (!resolveAttachmentsMod) {
      resolveAttachmentsMod = import('@deepseek-ai/dsh-llm').catch(() => null);
    }
    return resolveAttachmentsMod;
  };
  let notifyControllerWalletDirty = () => {};
  const onWalletDirty = (reason) => {
    try { notifyControllerWalletDirty(reason); } catch { /* ignore */ }
  };

  const draftTool = createDraftTool();
  ctx.effect(
    () => ctx.tools.register(draftTool, {
      when: ({ agent }) => isFilmAgent(agent, ctx.get?.('agentPresets') ?? ctx.agentPresets),
    }),
    'openfilm: draft tool',
  );
  // Inside an isolated editing worker the only model directory is the Host
  // broker's authoritative catalog. The normal desktop A path is unchanged.
  const federated = process.env.NO996_EDITING_FEDERATED_MODELS === '1'
    && process.env.NO996_EDITING_MODEL_BROKER_URL && process.env.NO996_EDITING_MODEL_TOKEN
    ? registerEditingFederatedModelProvider(ctx, {
      origin: process.env.NO996_EDITING_MODEL_BROKER_URL,
      token: process.env.NO996_EDITING_MODEL_TOKEN,
    })
    : null;
  const llmReg = federated || registerNo996LlmProvider(ctx, {
    auth: workbenchAuth,
    resolveAttachments: () => ctx.get?.('attachments'),
    resolveImageAccess: (attachments, ref) => {
      const fsSvc = ctx.get?.('fs');
      if (!attachments || typeof attachments.readImage !== 'function') return undefined;
      void loadResolveImageAccess();
      return fsSvc?.processPathFromHostPath?.(ref?.hostPath);
    },
    onWalletDirty,
  });
  ctx.effect(() => llmReg.dispose, 'no996: llm adapter');
  const webReg = registerNo996WebProvider(ctx, { auth: workbenchAuth, onWalletDirty });
  ctx.effect(() => webReg.dispose, 'no996: web providers');

  ctx.effect(() => {
    // Strict opt-in for the original Studio's isolated editing backend. The
    // worker process starts on first session access, never publishes its own
    // listener to the browser, and a failure never falls back to A's sessions.
    // This locally built experiment is enabled by default so installing it is
    // enough to exercise the original Studio against the worker. An explicit
    // "off" or "disabled" still restores the unmodified in-process path.
    const editingRuntimeSetting = process.env.NO996_OPENFILM_EDITING_RUNTIME;
    const isolated = editingRuntimeSetting === 'experimental'
      || (editingRuntimeSetting === undefined && process.env.NODE_ENV !== 'test');
    const editingLog = (event, fields = {}) => ctx.logger?.debug?.({ event: `editing-runtime-${event}`, ...fields });
    let editingWorkerBridge = null;
    let editingWorkerUpstream = null;
    const pool = isolated ? createEditingRuntimePool({
      librarySource: desktopLibrary(),
      createWorker: ({ id, root, librarySource }) => {
        const provider = process.env.NO996_EDITING_RUNTIME_MODEL_PROVIDER;
        const model = process.env.NO996_EDITING_RUNTIME_MODEL;
        const selection = provider && model ? { provider, model } : {};
        // One gateway per worker instance: a fresh random token and ephemeral
        // loopback listener are created for each start and closed when the pool
        // retires that worker.
        const modelBroker = createEditingModelBroker({
          ctx,
          ...selection,
          log: (event, fields = {}) => editingLog(event, { worker: id, ...fields }),
        });
        return createEditingRuntimeWorker({ root, librarySource, log: editingLog, modelBroker });
      },
      onRetire: () => {
        editingWorkerBridge?.invalidate();
        editingWorkerUpstream?.invalidate();
      },
      log: editingLog,
    }) : null;
    // One current original-Studio browser session is sticky to one key; all
    // projects, RPC connections and event streams on this Host reuse that
    // worker. Other keys can use the remaining bounded pool slots.
    const editingWorkerKey = process.env.NO996_EDITING_RUNTIME_WORKER_KEY || 'studio';
    editingWorkerBridge = pool ? createEditingWorkerStudioBridge({
      acquireWorker: () => pool.acquire(editingWorkerKey),
      log: { warn: editingLog },
    }) : null;
    editingWorkerUpstream = editingWorkerBridge ? createEditingWorkerUpstream({ bridge: editingWorkerBridge }) : null;
    const controller = createStudioController(ctx, startStudioProxy, {
      officialShell: process.env.NO996_OPENFILM_DSH_CHAT !== '1',
      workbenchAuth,
      onAuthChanged: () => {
        void webReg.refreshReady().catch(() => {});
        llmReg.refresh?.();
      },
      searchProvider: webReg.searchProvider,
      draftTool,
      registerWalletDirtyListener: (fn) => { notifyControllerWalletDirty = fn; },
      editingWorkerBridge,
      editingWorkerUpstream,
    });
    return async () => {
      try { await controller(); } finally { if (pool) await pool.dispose('plugin-dispose').catch(() => {}); }
    };
  }, 'openfilm: Studio');
}
