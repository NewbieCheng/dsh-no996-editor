import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { dshHomeDir } from '../vision/vision-pack.mjs';

const require = createRequire(import.meta.url);
const supported = (platform, arch) => ['win32', 'darwin', 'linux'].includes(platform) && ['x64', 'arm64'].includes(arch);
const cli = () => join(dirname(require.resolve('playwright-core/package.json')), 'cli.js');
const cacheMark = cache => join(cache, '.ready-' + require('playwright-core/package.json').version);
const china = 'https://registry.npmmirror.com/-/binary/playwright';
export const managedChromiumDirectory = () => join(dshHomeDir(), 'no996-openfilm', 'browser-store');

export function configureChromiumCache() {
  const cache = managedChromiumDirectory();
  if (process.env.PLAYWRIGHT_BROWSERS_PATH == null && existsSync(cacheMark(cache))) process.env.PLAYWRIGHT_BROWSERS_PATH = cache;
}

export function createChromiumSetup({ launch, spawnImpl = spawn, env = process.env, cache = managedChromiumDirectory(), platform = process.platform, arch = process.arch } = {}) {
  let running;
  let child;
  let probe;
  let checkedAt = 0;
  let status = { phase: 'unchecked', source: '' };
  let disposed = false;
  const read = () => ({ ...status });
  async function check() {
    if (!supported(platform, arch)) return { phase: 'unsupported', source: '' };
    if (running || disposed || status.phase === 'restart-required') return read();
    if (probe) return probe;
    if (Date.now() - checkedAt < 60_000) return read();
    probe = (async () => {
      let browser;
      try {
        const chromium = launch ? null : (await import('playwright-core')).chromium;
        const start = launch ?? chromium.launch.bind(chromium);
        browser = await start({ headless: true, timeout: 5000 });
        status = { phase: 'ready', source: '' };
      } catch { status = { phase: 'missing', source: '' }; }
      finally { await browser?.close().catch(() => {}); checkedAt = Date.now(); }
      return read();
    })().finally(() => { probe = null; });
    return probe;
  }
  function installUsing(source) {
    const childEnv = { ...env, PLAYWRIGHT_BROWSERS_PATH: cache, CI: '1', ELECTRON_RUN_AS_NODE: '1' };
    delete childEnv.PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD;
    delete childEnv.PLAYWRIGHT_CHROMIUM_DOWNLOAD_HOST;
    if (source === 'npmmirror') childEnv.PLAYWRIGHT_DOWNLOAD_HOST = china;
    else delete childEnv.PLAYWRIGHT_DOWNLOAD_HOST;
    return new Promise(resolve => {
      try {
        child = spawnImpl(process.execPath, [cli(), 'install', '--only-shell', 'chromium'], { env: childEnv, windowsHide: true, stdio: 'ignore', timeout: 180_000 });
        child.once('error', () => resolve(false));
        child.once('close', code => resolve(code === 0));
      } catch { resolve(false); }
    }).finally(() => { child = null; });
  }
  function install() {
    if (disposed || running || status.phase === 'ready' || status.phase === 'restart-required' || !supported(platform, arch)) return read();
    running = (async () => {
      await probe;
      if (status.phase === 'ready' || disposed) return;
      for (const source of ['npmmirror', 'official']) {
        status = { phase: 'installing', source };
        if (await installUsing(source)) {
          // Playwright resolves its cache when imported; switch before the next Host start.
          try { await writeFile(cacheMark(cache), '', { flag: 'a' }); }
          catch { status = { phase: 'failed', source }; return; }
          status = { phase: 'restart-required', source };
          return;
        }
        if (disposed) return;
      }
      status = { phase: 'failed', source: '' };
    })().finally(() => { running = null; });
    status = { phase: 'installing', source: 'npmmirror' };
    return read();
  }
  return { check, install, dispose() { disposed = true; child?.kill(); } };
}
