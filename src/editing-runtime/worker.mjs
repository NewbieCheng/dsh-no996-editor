import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importProjects } from './project-import.mjs';

/**
 * Dedicated official DSH Web worker for OpenFilm's editing conversations.
 *
 * This module is a lifecycle/runtime slice only. It launches an official DSH
 * process with its own DSH_HOME and OpenFilm state, and loads the current
 * plugin source into that disposable profile. It never uses the desktop A
 * process's context, credentials, sockets, or profile.
 */

const DEFAULT_PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const URL_RE = /https?:\/\/(?:127\.0\.0\.1|localhost):\d+\/\?token=[A-Za-z0-9_-]+/;
const SENSITIVE_ENV = /(^DSH_|^NO996_|^OPENFILM_|KEY|TOKEN|SECRET|PASS|CREDENTIAL|COOKIE|AUTH|SESSION)/i;
const WINDOWS_BATCH = process.platform === 'win32';

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

function sanitizedEnv(source, additions) {
  const env = {};
  for (const [key, value] of Object.entries(source || {})) {
    if (value === undefined || SENSITIVE_ENV.test(key)) continue;
    env[key] = value;
  }
  Object.assign(env, additions);
  return env;
}

function redact(text, secrets = []) {
  let output = String(text || '').replace(/token=[A-Za-z0-9_-]+/g, 'token=[redacted]');
  for (const secret of secrets) if (typeof secret === 'string' && secret.length >= 16) output = output.split(secret).join('[redacted-secret]');
  return output;
}

function runProcess(command, args, { cwd, env, timeoutMs = 120000, input } = {}) {
  return new Promise((resolveRun, rejectRun) => {
    const isBatch = WINDOWS_BATCH && /\.(cmd|bat)$/i.test(command);
    const child = isBatch
      ? spawn(env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', command, ...args], { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      : spawn(command, args, { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (value, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) rejectRun(error); else resolveRun(value);
    };
    child.stdout.on('data', chunk => { stdout = (stdout + chunk).slice(-65536); });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-65536); });
    child.once('error', error => finish(null, error));
    child.once('exit', (code, signal) => finish({ code, signal, stdout, stderr }));
    const timer = setTimeout(() => {
      if (child.pid) void killTree(child.pid);
      finish(null, Object.assign(new Error('worker setup command timed out'), { code: 'EDITING_RUNTIME_SETUP_TIMEOUT' }));
    }, timeoutMs);
    if (input !== undefined && child.stdin) { child.stdin.end(input); }
  });
}

async function resolveCommand(command, env) {
  if (isAbsolute(command) || /[\\/]/.test(command)) return command;
  if (!WINDOWS_BATCH) return command;
  try {
    const result = await runProcess('where.exe', [command], { env, timeoutMs: 10000 });
    const found = result.stdout.split(/\r?\n/).map(s => s.trim()).find(Boolean);
    return found || command;
  } catch { return command; }
}

async function killTree(pid) {
  if (!pid) return;
  if (WINDOWS_BATCH) {
    try {
      await runProcess('taskkill.exe', ['/pid', String(pid), '/T', '/F'], { env: process.env, timeoutMs: 10000 });
      return;
    } catch { /* fall through to regular kill */ }
  }
  try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
}

async function probe(url, { timeoutMs = 3000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { redirect: 'manual', signal: controller.signal });
    const body = await response.text().catch(() => '');
    return { reachable: true, status: response.status, headers: Object.fromEntries(response.headers), body: body.slice(0, 8192) };
  } catch (error) {
    return { reachable: false, error: String(error?.message || error).slice(0, 200) };
  } finally { clearTimeout(timer); }
}

/**
 * @param {object} [options]
 * @param {string} [options.root] dedicated state root; defaults to env or ~/no996-openfilm/editing-runtime
 * @param {string} [options.dshCommand] installed official dsh executable
 * @param {string} [options.pluginPath] current plugin source root linked into the worker's own profile
 * @param {NodeJS.ProcessEnv} [options.env] base environment (secrets are never forwarded)
 * @param {object} [options.librarySource] Explicit desktop project metadata; absent in disposable tests.
 * @param {object} [options.modelBroker] Host-owned editing model gateway; the
 *   worker receives only its loopback URL and a per-worker random token.
 * @param {number} [options.startTimeoutMs]
 * @param {number} [options.stopTimeoutMs]
 */
export function createEditingRuntimeWorker(options = {}) {
  const baseEnv = options.env || process.env;
  const root = resolve(options.root || baseEnv.NO996_EDITING_RUNTIME_ROOT || join(homedir(), 'no996-openfilm', 'editing-runtime'));
  const dshHome = join(root, 'dsh-home');
  const openfilmHome = join(root, 'openfilm-home');
  const userHome = join(root, 'home');
  const pluginPath = resolve(options.pluginPath || DEFAULT_PLUGIN_ROOT);
  const startTimeoutMs = options.startTimeoutMs ?? 60000;
  const stopTimeoutMs = options.stopTimeoutMs ?? 10000;
  const log = options.log || (() => {});
  let child = null;
  let generation = 0;
  let starting = null;
  let studioPort = null;
  let guardPort = null;
  let webPort = null;
  let token = null;
  let webUrl = null;
  let stderr = '';
  let stdout = '';
  let state = 'idle';
  let lastError = null;
  let brokerAttachment = null;

  if (resolve(homedir()) === root) throw new Error('editing runtime root must not be the user home');

  function status() {
    return {
      state, ready: state === 'ready', root, dshHome, pluginPath,
      pid: child?.pid ?? null,
      ports: { web: webPort, studio: studioPort, guard: guardPort },
      hasToken: Boolean(token),
      ...(state === 'ready' ? { webOrigin: new URL(webUrl).origin, studioOrigin: `http://127.0.0.1:${studioPort}`, token } : {}),
      ...(lastError ? { error: lastError } : {}),
      diagnostics: redact(stderr, brokerAttachment ? [brokerAttachment.token] : []).slice(-2500),
    };
  }

  async function startInner() {
    const myGeneration = ++generation;
    state = 'installing'; lastError = null; stderr = ''; stdout = ''; token = null; webUrl = null; webPort = null;
    brokerAttachment = null;
    await mkdir(dshHome, { recursive: true });
    await mkdir(openfilmHome, { recursive: true });
    await mkdir(userHome, { recursive: true });
    const locations = options.librarySource ? await importProjects(root, options.librarySource) : null;
    studioPort = await freePort();
    guardPort = await freePort();
    if (options.modelBroker) {
      if (typeof options.modelBroker.start !== 'function') throw Object.assign(new Error('editing model broker must provide start'), { code: 'EDITING_RUNTIME_MODEL_BROKER_INVALID' });
      const attachment = await options.modelBroker.start();
      let parsed;
      try { parsed = new URL(attachment?.url || attachment?.origin || ''); } catch { parsed = null; }
      if (!parsed || parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1' || !parsed.port || parsed.username || parsed.password || parsed.search || parsed.hash) {
        throw Object.assign(new Error('editing model broker must be plain loopback HTTP'), { code: 'EDITING_RUNTIME_MODEL_BROKER_INVALID' });
      }
      if (typeof attachment?.token !== 'string' || attachment.token.length < 24 || /[\r\n]/.test(attachment.token)) {
        throw Object.assign(new Error('editing model broker did not issue a strong worker token'), { code: 'EDITING_RUNTIME_MODEL_BROKER_INVALID' });
      }
      brokerAttachment = { origin: parsed.origin, token: attachment.token };
      if (typeof options.modelBroker.catalog !== 'function') {
        throw Object.assign(new Error('editing model broker must provide its A-owned catalog'), { code: 'EDITING_RUNTIME_MODEL_BROKER_INVALID' });
      }
      const brokerCatalog = await options.modelBroker.catalog();
      if (!Array.isArray(brokerCatalog?.models) || !brokerCatalog.models.length || typeof brokerCatalog.default !== 'string' || !brokerCatalog.models.some(row => row?.key === brokerCatalog.default)) {
        throw Object.assign(new Error('editing model broker catalog is empty or invalid'), { code: 'EDITING_RUNTIME_MODEL_BROKER_INVALID' });
      }
      brokerAttachment.defaultModel = brokerCatalog.default;
      brokerAttachment.effort = brokerCatalog.reasoningEffort;
    }
    const env = sanitizedEnv(baseEnv, {
      DSH_HOME: dshHome,
      OPENFILM_HOME: openfilmHome,
      NO996_OPENFILM_EDITOR_PORT: String(studioPort),
      NO996_STUDIO_CLI_GUARD_PORT: String(guardPort),
      NO996_OPENFILM_DEBUG_PORT: '0',
      ELECTRON_RUN_AS_NODE: '',
      ...(brokerAttachment ? {
        NO996_EDITING_FEDERATED_MODELS: '1',
        NO996_EDITING_MODEL_BROKER_URL: brokerAttachment.origin,
        NO996_EDITING_MODEL_TOKEN: brokerAttachment.token,
      } : {}),
    });
    delete env.ELECTRON_RUN_AS_NODE;
    const command = await resolveCommand(options.dshCommand || baseEnv.NO996_EDITING_DSH_COMMAND || 'dsh.cmd', env);
    log('installing', { root });
    // --ignore-scripts: never run dependency lifecycle scripts in a disposable
    // editing worker; ffmpeg-static/protobufjs hooks are not needed for Web.
    const install = await runProcess(command, ['plugin', '--profile', 'web', 'add', '--ignore-scripts', pluginPath], { cwd: root, env });
    if (install.code !== 0) {
      const error = Object.assign(new Error('failed to install the current OpenFilm plugin into the editing worker profile'), {
        code: 'EDITING_RUNTIME_PLUGIN_INSTALL_FAILED', diagnostics: redact(install.stderr || install.stdout).slice(-1500),
      });
      throw error;
    }
    if (myGeneration !== generation) throw new Error('editing worker start was superseded');
    const profileManifest = JSON.parse(await readFile(join(dshHome, 'profiles', 'web', 'package.json'), 'utf8'));
    const bundles = profileManifest?.dsh?.profile?.bundles || [];
    if (!bundles.includes('@newbiecheng/dsh-no996-editor')) {
      throw Object.assign(new Error('editing worker profile did not enable the OpenFilm bundle'), { code: 'EDITING_RUNTIME_PLUGIN_NOT_ENABLED' });
    }
    if (brokerAttachment) {
      // Only this worker's disposable official profile is edited. Replace the
      // built-in provider whose static list would not match A with the plugin's
      // federated adapter, whose catalog and calls are both served by A.
      await writeFile(join(dshHome, 'profiles', 'web', 'cordis.patch.yml'),
        `- id: llm-deepseek\n  disabled: true\n- id: agent-default-model\n  config:\n    provider: editing-federated\n    model: ${JSON.stringify(brokerAttachment.defaultModel)}\n` +
        (brokerAttachment.effort ? `    reasoningEffort: ${JSON.stringify(brokerAttachment.effort)}\n` : ''));
    }
    state = 'starting';
    // Windows may resolve Videos through Explorer's registry independently
    // of USERPROFILE. Pin Studio's default library before it scans projects.
    for (const dir of ['AppData/Roaming', 'AppData/Local', 'Videos']) await mkdir(join(userHome, dir), { recursive: true });
    const runtimeEnv = {
      ...env,
      // A worker already is the isolated editing runtime. Never let the same
      // plugin loaded inside it start another worker (recursive process tree).
      NO996_OPENFILM_EDITING_RUNTIME: 'off',
      OPENFILM_LIBRARY: locations?.library || join(userHome, 'Videos', 'OpenFilm', 'Projects'),
      ...(locations?.exports ? { OPENFILM_EXPORTS: locations.exports } : {}),
      ...(locations?.saved ? { OPENFILM_SAVED: locations.saved } : {}),
      NO996_EDITING_WORKER: '1',
      HOME: userHome,
      USERPROFILE: userHome,
      APPDATA: join(userHome, 'AppData', 'Roaming'),
      LOCALAPPDATA: join(userHome, 'AppData', 'Local'),
    };
    const isBatch = WINDOWS_BATCH && /\.(cmd|bat)$/i.test(command);
    const args = ['web', '--host', '127.0.0.1', '--port', '0', '--no-open'];
    child = isBatch
      ? spawn(env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', command, ...args], { cwd: root, env: runtimeEnv, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      : spawn(command, args, { cwd: root, env: runtimeEnv, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const spawnedChild = child;
    spawnedChild.once('exit', (code, signal) => {
      if (child !== spawnedChild) return;
      child = null;
      if (state === 'stopping' || state === 'stopped') return;
      state = 'failed';
      lastError = { code: 'EDITING_RUNTIME_EXITED', message: `worker exited (${code ?? signal ?? 'unknown'})` };
      token = null;
      log('failed', lastError);
    });
    await new Promise((resolveReady, rejectReady) => {
      let settled = false;
      const settle = (error, value) => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        if (error) rejectReady(error); else resolveReady(value);
      };
      spawnedChild.stderr.on('data', chunk => { stderr = redact(stderr + chunk, brokerAttachment ? [brokerAttachment.token] : []).slice(-16384); });
      spawnedChild.stdout.on('data', chunk => {
        const text = chunk.toString();
        stdout = (stdout + text).slice(-16384);
        const match = stdout.match(URL_RE);
        if (!match) return;
        try {
          const parsed = new URL(match[0]);
          webPort = Number(parsed.port);
          token = parsed.searchParams.get('token');
          webUrl = match[0];
          settle(null, true);
        } catch (error) { settle(error); }
      });
      spawnedChild.once('error', error => settle(Object.assign(error, { code: 'EDITING_RUNTIME_SPAWN_FAILED' })));
      const timer = setTimeout(() => settle(Object.assign(new Error('editing worker did not become ready'), {
        code: 'EDITING_RUNTIME_READY_TIMEOUT', diagnostics: redact(stderr || stdout, brokerAttachment ? [brokerAttachment.token] : []).slice(-1500),
      })), startTimeoutMs);
    }).catch(async error => {
      if (child === spawnedChild && spawnedChild.pid) await killTree(spawnedChild.pid);
      if (child === spawnedChild) child = null;
      throw error;
    });
    // HTTP readiness, not just a printed URL: tokenized root plus the worker's
    // own Studio origin on the allocated port.
    let webProbe; let studioProbe;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      webProbe = await probe(webUrl);
      studioProbe = await probe(`http://127.0.0.1:${studioPort}/api/health`);
      if (webProbe.reachable && webProbe.status < 500 && studioProbe.reachable) break;
      await new Promise(r => setTimeout(r, 400));
    }
    if (!webProbe?.reachable || webProbe.status >= 500) {
      await killTree(spawnedChild.pid).catch(() => {});
      if (child === spawnedChild) child = null;
      throw Object.assign(new Error('editing worker web origin failed its HTTP readiness probe'), { code: 'EDITING_RUNTIME_HTTP_PROBE_FAILED' });
    }
    state = 'ready';
    log('ready', { root, pid: spawnedChild.pid, ports: { web: webPort, studio: studioPort } });
    return {
      ok: true, state, root, dshHome, openfilmHome, userHome, pluginPath, pid: spawnedChild.pid,
      webOrigin: `http://127.0.0.1:${webPort}`, token, webUrl,
      studioOrigin: `http://127.0.0.1:${studioPort}`, studioUrl: `http://127.0.0.1:${studioPort}/`,
      ports: { web: webPort, studio: studioPort, guard: guardPort },
      probes: {
        web: { reachable: webProbe.reachable, status: webProbe.status },
        studio: { reachable: studioProbe.reachable, status: studioProbe.status },
      },
    };
  }

  async function start() {
    if (state === 'ready' && child) return { ...status(), ok: true, ...(webUrl ? { webUrl } : {}), studioUrl: `http://127.0.0.1:${studioPort}/` };
    if (starting) return starting;
    starting = startInner().catch(async error => {
      const secrets = brokerAttachment ? [brokerAttachment.token] : [];
      try { await options.modelBroker?.close?.(); } catch { /* broker cleanup is best effort */ }
      brokerAttachment = null;
      state = 'failed';
      lastError = { code: error.code || 'EDITING_RUNTIME_START_FAILED', message: redact(error.message, secrets).slice(0, 600), ...(error.diagnostics ? { diagnostics: error.diagnostics } : {}) };
      throw error;
    }).finally(() => { starting = null; });
    return starting;
  }

  async function stop(reason = 'stop') {
    generation += 1;
    const wasReady = state === 'ready';
    const current = child;
    state = 'stopping';
    if (current) {
      child = null;
      const exited = once(current, 'exit').catch(() => {});
      await killTree(current.pid);
      await Promise.race([exited, new Promise(r => setTimeout(r, stopTimeoutMs))]);
    }
    if (starting) await Promise.race([starting.catch(() => {}), new Promise(r => setTimeout(r, stopTimeoutMs))]);
    if (child) { await killTree(child.pid); child = null; }
    token = null; webUrl = null; state = 'stopped'; lastError = null;
    try { await options.modelBroker?.close?.(); } catch { /* broker cleanup is best effort */ }
    brokerAttachment = null;
    log('stopped', { root, reason });
    return { stopped: Boolean(current), wasReady };
  }

  return Object.freeze({ start, stop, status, root, dshHome });
}
