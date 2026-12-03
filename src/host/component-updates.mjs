import { createHash } from 'node:crypto';
import { createStallWatch, linkSignals } from './download-stall.mjs';
import { installVerifiedOfflineAssets, OFFLINE_ASSET_NAME } from '../film/offline-asset-store.mjs';
import { VISION_PACK_PACKAGE, VISION_PACK_VERSION } from '../vision/vision-pack.mjs';

export const COMPONENT_CHECK_INTERVAL = 24 * 60 * 60_000;
const OFFICIAL = 'https://registry.npmjs.org';
const MIRROR = 'https://registry.npmmirror.com';
const names = Object.freeze({ editor: '@newbiecheng/dsh-no996-editor', assets: OFFLINE_ASSET_NAME, vision: VISION_PACK_PACKAGE });
const version = /^(?:0|[1-9]\d{0,8})[.](?:0|[1-9]\d{0,8})[.](?:0|[1-9]\d{0,8})$/;
const sri = /^sha512-[A-Za-z0-9+/]{86}==$/;
const maxArchive = 48 * 1024 * 1024;
const metadataUrl = (base, name, tag) => base + '/' + encodeURIComponent(name) + '/' + tag;
const newer = (a, b) => {
  if (!version.test(a) || !version.test(b)) return false;
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  return (left[0] - right[0] || left[1] - right[1] || left[2] - right[2]) > 0;
};

async function readBounded(response, cap, activity = () => {}) {
  if (!response.ok || !response.body) throw new Error('Registry unavailable');
  if (Number(response.headers.get('content-length')) > cap) { await response.body.cancel(); throw new Error('Registry reply too large'); }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > cap) throw new Error('Registry reply too large');
      chunks.push(Buffer.from(value));
      activity(size);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/** A single Host instance owns all three checks. Browser calls never supply a package, version, or URL. */
export function createComponentUpdates({ editorVersion, installedAssetVersion = () => null, fetchImpl = globalThis.fetch, now = Date.now, install = installVerifiedOfflineAssets } = {}) {
  let checkedAt = null;
  let pending;
  let running;
  let abort;
  let metadata = {};
  let state = { phase: 'idle', received: 0, source: '' };
  let statusError = false;

  async function lookup(name, base, tag = 'latest') {
    const response = await fetchImpl(metadataUrl(base, name, tag), { redirect: 'error', signal: AbortSignal.timeout(6000) });
    if (response.status === 404) return null;
    const data = JSON.parse((await readBounded(response, 128 * 1024)).toString('utf8'));
    if (data.name !== name || !version.test(data.version)) throw new Error('Not a stable package version');
    return data;
  }
  async function detect(name) {
    const mirror = await lookup(name, MIRROR).catch(() => null);
    if (mirror) return { ...mirror, source: 'npmmirror' };
    const official = await lookup(name, OFFICIAL);
    return official && { ...official, source: 'npmjs' };
  }
  function assetRelease(item = metadata.assets) {
    if (item?.no996Assets?.schema !== 1 || item.no996Assets.openfilm !== '0.5.2' || !sri.test(item.dist?.integrity)) return null;
    const suffix = '/' + names.assets + '/-/no996-assets-offline-' + item.version + '.tgz';
    if (item.dist.tarball !== OFFICIAL + suffix && item.dist.tarball !== MIRROR + suffix) return null;
    return { version: item.version, integrity: item.dist.integrity, suffix };
  }
  function snapshot() {
    const assets = assetRelease();
    const installed = installedAssetVersion();
    const rows = {
      editor: { current: editorVersion, latest: metadata.editor?.version ?? null, available: newer(metadata.editor?.version, editorVersion) },
      assets: { current: installed, latest: assets?.version ?? null, available: Boolean(assets && (!installed || newer(assets.version, installed))) },
      // Installer pins exact model bytes. An unpinned vision release may be mentioned but not installed by this Host.
      vision: { supported: VISION_PACK_VERSION, latest: metadata.vision?.version ?? null, requiresEditorUpdate: newer(metadata.vision?.version, VISION_PACK_VERSION) },
    };
    return { checkedAt, checkFailed: statusError, source: metadata.editor?.source ?? '', rows, assets: { ...state } };
  }
  async function check() {
    if (pending) return pending;
    if (checkedAt !== null && now() - checkedAt < COMPONENT_CHECK_INTERVAL) return snapshot();
    pending = (async () => {
      const result = await Promise.allSettled(Object.entries(names).map(async ([id, name]) => [id, await detect(name)]));
      for (const item of result) if (item.status === 'fulfilled') metadata[item.value[0]] = item.value[1];
      statusError = result.some(item => item.status === 'rejected');
      checkedAt = now();
      return snapshot();
    })().finally(() => { pending = null; });
    return pending;
  }
  async function download(release, signal) {
    for (const [source, base] of [['npmmirror', MIRROR], ['npmjs', OFFICIAL]]) {
      if (signal.aborted) break;
      const watch = createStallWatch();
      state = { phase: 'downloading', received: 0, source };
      try {
        const response = await fetchImpl(base + release.suffix, { redirect: 'error', signal: linkSignals(watch.signal, signal) });
        watch.connected();
        const bytes = await readBounded(response, maxArchive, received => { watch.activity(); state.received = received; });
        const integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64');
        if (integrity !== release.integrity) throw new Error('Integrity mismatch');
        state.phase = 'verifying';
        signal.throwIfAborted();
        await install(bytes, { expectedVersion: release.version, expectedSha256: createHash('sha256').update(bytes).digest('hex') });
        state.phase = 'restart-required';
        return;
      } catch {
        if (signal.aborted) break;
        // An authenticated archive that reached verification must not be installed twice.
        if (state.phase === 'verifying') break;
      } finally { watch.clear(); }
    }
    state.phase = signal.aborted ? 'cancelled' : 'failed';
  }
  function startAssetInstall() {
    if (running) return snapshot();
    const release = assetRelease();
    if (!release || !snapshot().rows.assets.available) return snapshot();
    abort = new AbortController();
    const signal = abort.signal;
    state = { phase: 'downloading', received: 0, source: 'npmjs' };
    // The mirror advertises availability; only verified official metadata can
    // authorize installing bytes. The user already chose to install this version.
    running = (async () => {
      const trusted = assetRelease(await lookup(names.assets, OFFICIAL, release.version));
      if (!trusted || trusted.version !== release.version || trusted.integrity !== release.integrity) throw Error('Registry integrity mismatch');
      await download(trusted, signal);
    })().catch(() => { state.phase = signal.aborted ? 'cancelled' : 'failed'; }).finally(() => { running = null; abort = null; });
    return snapshot();
  }
  return { check, snapshot, startAssetInstall, cancelAssetInstall() { if (state.phase === 'downloading') abort?.abort(); return snapshot(); }, dispose() { abort?.abort(); } };
}
