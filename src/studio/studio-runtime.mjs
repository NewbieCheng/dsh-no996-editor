import { createRequire } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureStudioLibraryMirror } from './studio-library-mirror.mjs';
import { visionPackDir } from '../vision/vision-pack.mjs';
import { configureOfflineLibrary } from '../film/library-presets.mjs';
import { adaptStudioInstance, matchesStudioHealth, studioContract } from './studio-upstream-contract.mjs';
import { isStudioDependencyFailure } from './panel-failure.mjs';

const require = createRequire(import.meta.url);
const dependency = require('../../package.json').dependencies?.openfilm;
/**
 * The kernel's version comes from the package that is actually installed: an alias
 * (npm:@newbiecheng/openfilm-kernel@0.5.5), a local file: path and an exact npm
 * version all have to work, and the installed manifest is the one truth they share.
 * The declared dependency stays the fallback for a checkout where the package is absent.
 */
function installedOpenfilmVersion() {
  try { return String(require('openfilm/package.json').version ?? ''); } catch { return ''; }
}
// Our fork publishes the same upstream kernel with a build suffix
// (0.5.5-no996.1). The base version is what the upstream contracts and the shell
// manifest are keyed by; the full string is what the installed package reports.
const RELEASE = /^(\d+\.\d+\.\d+)(?:-[0-9A-Za-z.-]+)?$/;
const declared = typeof dependency === 'string'
  ? RELEASE.exec(dependency.trim().split('@').pop() ?? '')
  : null;
const version = installedOpenfilmVersion();
// Don't let a broken or incompatible installed manifest stop Host registration:
// bootstrap must still be able to report which part of the installation failed.
const parsed = declared ?? RELEASE.exec(version);
if (!parsed) throw new Error('OpenFilm dependency must be an exact official npm release version or URL');
/** Upstream base version: 0.5.5 for both openfilm@0.5.5 and @newbiecheng/openfilm-kernel@0.5.5-no996.1. */
export const OPENFILM_VERSION = parsed[1];
/** The version the installed package reports, build suffix included. */
export const OPENFILM_KERNEL_VERSION = RELEASE.test(version) ? version : parsed[0];
const failure = (code, message) => Object.assign(new Error(message), { code });

/**
 * A package file written this long after this process started means the files were replaced under it: an install or an
 * update ran while DSH was open. That is not a crash to report but a restart to ask for — the process keeps the modules
 * it already imported, and anything imported later comes from the new files, which is how a plugin ends up half loaded.
 */
const RESTART_SLACK_MS = 5_000;

/** The package files whose replacement leaves this process running code that is no longer on disk. */
export function studioPackageFiles() {
  const files = [fileURLToPath(new URL('../../package.json', import.meta.url))];
  try { files.push(require.resolve('openfilm/package.json')); } catch { /* not installed: nothing to compare */ }
  return files;
}

/**
 * Whether any of `files` appeared on this disk after this process started (and not in the future, where a clock change,
 * not an install, moved the timestamp). Paths never reach a message: only the answer does.
 *
 * A tarball keeps the mtime it was built with, so mtime says when the code was written, not when it was installed. The
 * inode's change time cannot be carried in an archive: for a file an install just unpacked, it is the install itself.
 */
export function installedAfterStart({ files = studioPackageFiles(), startedAt = Date.now() - process.uptime() * 1000, now = Date.now(), stat = statSync } = {}) {
  for (const file of files) {
    let written;
    try {
      const info = stat(file);
      written = info.ctimeMs > 0 ? info.ctimeMs : info.mtimeMs;
    } catch { continue; }
    if (written > startedAt + RESTART_SLACK_MS && written <= now + RESTART_SLACK_MS) return true;
  }
  return false;
}

/**
 * Load the published Studio export lazily. No network installation, workspace
 * lookup, or local .codex checkout is involved. The installed package must match
 * the exact official release URL declared in this plugin's package.json.
 */
export async function loadPinnedStudio({
  resolveManifest = () => require.resolve('openfilm/package.json'),
  readVersion = file => require(file).version,
  expected = declared?.[0] ?? OPENFILM_KERNEL_VERSION,
  // Only a source checkout can test another build of the same upstream release.
  checkout = existsSync(new URL('../../.git', import.meta.url)) && existsSync(new URL('../../scripts/build-official-shell.mjs', import.meta.url)),
  renderer = file => createRequire(file)('playwright-core'),
  loadEntry = base => import(studioContract(base).entry),
  configure = configureOfflineLibrary,
} = {}) {
  let packageFile, actual;
  try { packageFile = resolveManifest(); }
  catch (error) {
    const code = error?.code === 'MODULE_NOT_FOUND' ? 'STUDIO_KERNEL_MISSING' : 'STUDIO_KERNEL_INVALID';
    throw failure(code, 'Cannot resolve OpenFilm manifest');
  }
  try { actual = readVersion(packageFile); }
  catch { throw failure('STUDIO_KERNEL_INVALID', 'Cannot read OpenFilm manifest'); }
  const base = typeof actual === 'string' && RELEASE.exec(actual)?.[1];
  if (!base) throw failure('STUDIO_KERNEL_INVALID', 'Invalid OpenFilm version');
  if (actual !== expected && !(checkout && base === RELEASE.exec(expected)?.[1])) {
    throw failure('STUDIO_KERNEL_MISMATCH', 'Installed OpenFilm does not match the editor');
  }
  try { configure(); }
  catch { throw failure('STUDIO_DEPENDENCY', 'Studio dependency is unavailable'); }
  // Resolve the kernel's own renderer before loading Studio, without launching a browser.
  try {
    if (typeof renderer(packageFile)?.chromium?.launch !== 'function') throw new Error();
  } catch { throw failure('STUDIO_RENDERER_UNAVAILABLE', 'Cannot load Studio renderer'); }
  try {
    const studio = await loadEntry(base);
    if (typeof studio.startStudio !== 'function') throw new Error();
    return studio.startStudio;
  } catch { throw failure('STUDIO_ENTRY_UNAVAILABLE', 'Cannot load Studio entry point'); }
}

async function studioHealthy(instance) {
  try {
    if (typeof instance.filmOrigin !== 'string' || !instance.filmOrigin) return false;
    const response = await fetch(`http://127.0.0.1:${instance.port}/api/health`, { signal: AbortSignal.timeout(2000), redirect: 'error' });
    if (!response.ok) return false;
    const health = await response.json();
    return matchesStudioHealth(instance, health, OPENFILM_VERSION, OPENFILM_KERNEL_VERSION);
  } catch { return false; }
}

/**
 * Host-only lifecycle, not a Client API or a UI gateway. loadStudio is an
 * injectable async function returning the upstream startStudio function.
 * Optional editorDir or resolveEditorDir supplies a trusted Host-only absolute
 * path to a matching built desktop shell, never a renderer-provided path.
 * Optional attach(instance) is a trusted Host-only hook: it can see secrets and
 * must never log or expose them. It may return an async or sync disposer. If it
 * throws, it must clean up any resources it created before throwing.
 * Creation does not start anything. ensureStarted() checks a cached instance and
 * replaces it after a failed health check; health() only checks and reports it.
 * Both return non-secret status; status() is the last observed state. close()
 * waits for an in-flight start. Both can be called again after a successful
 * close or a failed start.
 *
 * Upstream puts its key in Studio URLs and API responses; its server must not
 * be exposed to a Client until a separately designed security bridge handles
 * that behavior and the Host/workspace isolation boundary. Even with advertise
 * disabled, upstream itself may read/write its normal HOME and make network
 * requests. This wrapper never changes HOME or writes there itself.
 */
export function createStudioRuntime({ loadStudio = loadPinnedStudio, attach, askAgent, editorDir, resolveEditorDir, port = 0, checkHealth = studioHealthy, replacedSinceStart = installedAfterStart } = {}) {
  if (typeof loadStudio !== 'function') throw new TypeError('loadStudio must be a function');
  if (typeof checkHealth !== 'function') throw new TypeError('checkHealth must be a function');
  if (typeof replacedSinceStart !== 'function') throw new TypeError('replacedSinceStart must be a function');
  if (attach !== undefined && typeof attach !== 'function') throw new TypeError('attach must be a function');
  if (askAgent !== undefined && typeof askAgent !== 'function') throw new TypeError('askAgent must be a function');
  if (editorDir !== undefined && (typeof editorDir !== 'string' || !isAbsolute(editorDir))) throw new TypeError('editorDir must be an absolute path');
  if (resolveEditorDir !== undefined && (typeof resolveEditorDir !== 'function' || editorDir !== undefined)) throw new TypeError('resolveEditorDir must be a function and cannot be combined with editorDir');
  if (!Number.isInteger(port) || port < 0 || port > 65534) throw new RangeError('port must be between 0 and 65534');

  // Set before any upstream import and before exposing the workbench's tools.
  // This is an embedded application policy, not a user preference: a stale
  // inherited value must not enable the upstream browser launcher.
  process.env.OPENFILM_NO_BROWSER = '1';

  let instance = null;
  let disposer = null;
  let ready = false;
  let stale = false;
  let starting = null;
  let closing = null;
  const status = () => Object.freeze({ running: ready, port: ready ? instance.port : null });

  function ensureStarted() {
    if (closing) return closing.then(() => ensureStarted());
    if (starting) return starting;
    starting = Promise.resolve().then(async () => {
      if (ready) {
        await health();
        if (ready) return status();
      }
      if (stale) {
        stale = false;
        await cleanup();
      }
      if (instance || disposer) throw failure('STUDIO_CLOSE', 'OpenFilm Studio cleanup is required before restart');
      // The files on disk are not the ones this process imported: starting Studio here would load a mix of both, and
      // its plugins then fail one by one with errors that say nothing about the cause (a 500 per film endpoint).
      if (replacedSinceStart()) throw failure('RESTART_REQUIRED', 'The workbench was updated while DSH was running; restart DSH before Studio can start');
      let startPhase = 'dependency';
      try {
        // The embedded product does not opt into OpenFilm's community install telemetry.
        // Set before importing upstream, and preserve an explicit Host setting.
        if (process.env.OPENFILM_NO_STATS == null) process.env.OPENFILM_NO_STATS = '1';
        const startStudio = await loadStudio();
        if (typeof startStudio !== 'function') throw failure('STUDIO_ENTRY_UNAVAILABLE', 'Studio entry is unavailable');
        startPhase = 'shell';
        let resolvedEditorDir;
        try { resolvedEditorDir = resolveEditorDir ? await resolveEditorDir() : editorDir; }
        catch (error) {
          if (error?.code === 'OFFICIAL_SHELL_UNAVAILABLE') throw failure('OFFICIAL_SHELL_UNAVAILABLE', 'Studio interface is unavailable');
          throw error;
        }
        if (resolvedEditorDir !== undefined && (typeof resolvedEditorDir !== 'string' || !isAbsolute(resolvedEditorDir))) throw new TypeError('Resolved editorDir must be an absolute path');
        startPhase = 'start';
        // The Studio fetches local models from OPENFILM_LIBRARY_URL; point it at
        // the loopback mirror so SenseVoice comes from hf-mirror while Whisper
        // and BiRefNet still redirect to OpenFilm's own library.
        const mirror = await ensureStudioLibraryMirror().catch(() => null);
        if (mirror) process.env.OPENFILM_LIBRARY_URL = `${mirror.origin}/library`;
        // Embedded Studio must not hit npm for "is there a newer openfilm?" — Host pins the
        // version; a registry probe from Settings → About only adds latency on this machine.
        if (process.env.OPENFILM_NO_UPDATE_CHECK == null) process.env.OPENFILM_NO_UPDATE_CHECK = '1';
        // Never allow OpenFilm's bundled serveVision / visionModel() to silently fetch weights
        // from upstream URLs; always route vision reads to the Host-managed model store.
        if (process.env.NO996_NO_AUTO_VISION_DOWNLOAD == null) process.env.NO996_NO_AUTO_VISION_DOWNLOAD = '1';
        if (process.env.NO996_VISION_MODELS_DIR == null) process.env.NO996_VISION_MODELS_DIR = visionPackDir();
        // No machine-wide persistent key, run.json advertisement or browser launch.
        const result = await startStudio({ port, advertise: false, stays: true, openBrowser: () => {}, ...(askAgent ? { askAgent } : {}), ...(resolvedEditorDir ? { editorDir: resolvedEditorDir } : {}) });
        if (!result || typeof result.close !== 'function') throw new Error();
        instance = result;
        try {
          instance = adaptStudioInstance(result, OPENFILM_VERSION);
          const attached = attach ? await attach(instance) : undefined;
          if (attached != null && typeof attached !== 'function') throw new TypeError();
          disposer = attached ?? null;
        } catch {
          // If teardown itself fails, retain the handle for an explicit close retry.
          try { await instance.close(); instance = null; } catch { /* close() may retry */ }
          throw new Error();
        }
        ready = true;
        return status();
      } catch (error) {
        // Only re-create known wrapper failures; upstream errors may contain secrets.
        if (startPhase === 'dependency') {
          const code = error?.code;
          throw failure(isStudioDependencyFailure(code) ? code : 'STUDIO_DEPENDENCY', 'Studio dependency is unavailable');
        }
        if (startPhase === 'shell' && error?.code === 'OFFICIAL_SHELL_UNAVAILABLE') throw failure('OFFICIAL_SHELL_UNAVAILABLE', 'Studio interface is unavailable');
        throw failure('STUDIO_START', 'OpenFilm Studio could not start');
      }
    }).finally(() => { starting = null; });
    return starting;
  }

  async function health() {
    const checked = instance;
    if (!ready || !checked || closing) return status();
    let healthy = false;
    try { healthy = await checkHealth(checked); } catch { /* do not expose probe errors */ }
    if (!healthy && instance === checked && ready) {
      ready = false;
      stale = true;
    }
    return status();
  }

  async function cleanup() {
    let failed = false;
    if (disposer) {
      try { await disposer(); disposer = null; }
      catch { failed = true; }
    }
    if (instance) {
      try { await instance.close(); instance = null; }
      catch { failed = true; }
    }
    if (failed) throw failure('STUDIO_CLOSE', 'OpenFilm Studio could not close');
  }

  function close() {
    if (closing) return closing;
    closing = Promise.resolve().then(async () => {
      try {
        if (starting) await starting.catch(() => {});
        ready = false;
        stale = false;
        // Always attempt both cleanups, even if the proxy disposer fails.
        await cleanup();
      } finally {
        closing = null;
      }
    });
    return closing;
  }

  return Object.freeze({ ensureStarted, close, status, health });
}
