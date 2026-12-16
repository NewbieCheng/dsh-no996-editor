/**
 * Authenticated loopback client from an A Host controller to a worker's own
 * Studio proxy. The browser still talks only to A; this module never exposes a
 * worker token, cookie or origin to it.
 *
 * `acquireWorker` is the launcher's contract:
 *   async () => ({ url: 'http://127.0.0.1:<port>/?token=<one-time>' })
 * It must return a live, already-installed official DSH web worker. This module
 * deliberately has no fallback to A's Studio or Agent service.
 */
const MAX_COOKIE_BYTES = 32 * 1024;
const MAX_RPC_BYTES = 9 * 1024 * 1024;

function setCookies(response) {
  if (typeof response.headers.getSetCookie === 'function') return response.headers.getSetCookie();
  const single = response.headers.get('set-cookie');
  return single ? [single] : [];
}

function mergeCookies(jar, response) {
  for (const line of setCookies(response)) {
    const pair = String(line).split(';', 1)[0].trim();
    const at = pair.indexOf('=');
    if (at <= 0) continue;
    jar.set(pair.slice(0, at), pair.slice(at + 1));
    if ([...jar.keys()].join('').length > MAX_COOKIE_BYTES) throw Object.assign(new Error('Worker cookie jar too large'), { code: 'EDITING_WORKER_AUTH_FAILED' });
  }
}

async function readBoundedJson(response, limit = MAX_RPC_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Worker response too large'), { code: 'EDITING_WORKER_RESPONSE_TOO_LARGE' });
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  try { return JSON.parse(text); } catch { throw Object.assign(new Error('Worker returned invalid JSON'), { code: 'EDITING_WORKER_BAD_RESPONSE' }); }
}

function validateWorker(value) {
  let parsed;
  try { parsed = new URL(value?.url); } catch { throw Object.assign(new Error('Invalid editing worker descriptor'), { code: 'EDITING_WORKER_UNAVAILABLE' }); }
  if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1' || !parsed.port || parsed.username || parsed.password) {
    throw Object.assign(new Error('Editing worker must be loopback HTTP'), { code: 'EDITING_WORKER_UNAVAILABLE' });
  }
  return parsed;
}

export function createEditingWorkerStudioBridge({ acquireWorker, fetchImpl = globalThis.fetch, log } = {}) {
  if (typeof acquireWorker !== 'function') throw new TypeError('acquireWorker callback is required');
  if (typeof fetchImpl !== 'function') throw new TypeError('fetch implementation is required');
  let session = null;
  let generation = 0;
  const warn = (event, fields = {}) => { try { log?.warn?.(event, fields); } catch { /* logging is best effort */ } };

  function invalidate(which) {
    if (session?.generation === which) session = null;
  }
  function beginActivity(value) {
    try {
      const release = value?.activity?.begin?.();
      return typeof release === 'function' ? release : () => {};
    } catch { return () => {}; }
  }

  async function connect() {
    let descriptor;
    let releaseConnect = () => {};
    try { descriptor = await acquireWorker(); } catch { throw Object.assign(new Error('Editing worker unavailable'), { code: 'EDITING_WORKER_UNAVAILABLE' }); }
    try { releaseConnect = descriptor?.begin?.() ?? (() => {}); } catch { releaseConnect = () => {}; }
    try {
    const entry = validateWorker(descriptor);
    const hostOrigin = entry.origin;
    const jar = new Map();
    let target = entry;
    // The worker URL carries a one-time token. Exchange it for its own worker
    // cookie, following only same-worker redirects and never forwarding token
    // or cookie to A or to a different origin.
    for (let hop = 0; hop < 4; hop += 1) {
      // Official DSH 0.3 classifies the token exchange from browser hints and
      // issues an "unknown" peer for Node's default User-Agent. Such a cookie
      // authenticates /api but cannot pass Studio's browser-peer admission.
      // The bridge is the worker's browser client, so exchange the one-time
      // launch token with a standards-shaped browser User-Agent.
      const reply = await fetchImpl(target, {
        method: 'GET', redirect: 'manual',
        headers: {
          accept: 'text/html',
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
        },
        signal: AbortSignal.timeout(10_000),
      });
      mergeCookies(jar, reply);
      if (reply.status >= 300 && reply.status < 400) {
        let next;
        try { next = new URL(reply.headers.get('location') || '', target); } catch { next = null; }
        if (!next || next.origin !== hostOrigin) throw Object.assign(new Error('Editing worker redirected away'), { code: 'EDITING_WORKER_AUTH_FAILED' });
        target = next;
        continue;
      }
      if (!reply.ok) throw Object.assign(new Error('Editing worker rejected browser session'), { code: 'EDITING_WORKER_AUTH_FAILED', upstreamStatus: reply.status });
      // Do not buffer the HTML shell; the browser gets its assets from A's
      // authenticated Studio door, not from this control-plane client.
      await reply.body?.cancel?.().catch?.(() => {});
      break;
    }
    if (!jar.size) throw Object.assign(new Error('Editing worker issued no session'), { code: 'EDITING_WORKER_AUTH_FAILED' });
    const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const bootReply = await fetchImpl(`${hostOrigin}/api/no996-openfilm/bootstrap`, {
      method: 'POST', redirect: 'error',
      headers: { cookie, origin: hostOrigin, 'content-type': 'text/plain', 'sec-fetch-site': 'same-origin' },
      body: '', signal: AbortSignal.timeout(45_000),
    });
    if (!bootReply.ok) throw Object.assign(new Error('Editing worker Studio is unavailable'), { code: 'EDITING_WORKER_STUDIO_UNAVAILABLE', upstreamStatus: bootReply.status });
    const boot = await readBoundedJson(bootReply, 128 * 1024);
    let studioOrigin;
    try { studioOrigin = new URL(boot?.editorOrigin); } catch { throw Object.assign(new Error('Editing worker returned no Studio origin'), { code: 'EDITING_WORKER_BAD_RESPONSE' }); }
    if (studioOrigin.protocol !== 'http:' || studioOrigin.hostname !== '127.0.0.1' || !studioOrigin.port || (boot.mode !== 'official' && boot.mode !== 'dsh')) {
      throw Object.assign(new Error('Editing worker returned an invalid Studio origin'), { code: 'EDITING_WORKER_BAD_RESPONSE' });
    }
    const pluginOrigin = boot.pluginOrigin;
    if (pluginOrigin !== undefined && (typeof pluginOrigin !== 'string' || !/^http:\/\/localhost:[1-9]\d{0,4}$/.test(pluginOrigin) || Number(pluginOrigin.split(':')[2]) > 65535)) {
      throw Object.assign(new Error('Editing worker returned an invalid plugin origin'), { code: 'EDITING_WORKER_BAD_RESPONSE' });
    }
    return { generation: ++generation, cookie, studioOrigin: studioOrigin.origin, pluginOrigin, hostOrigin, webOrigin: hostOrigin, activity: descriptor };
    } finally { releaseConnect(); }
  }

  async function ensure() {
    if (!session) {
      const pending = connect().then(value => { session = value; return value; }, error => { session = null; throw error; });
      session = pending;
    }
    try { return await session; } catch (error) { session = null; throw error; }
  }

  function headersFor(value, extra = {}) {
    return { cookie: value.cookie, origin: value.studioOrigin, referer: `${value.studioOrigin}/`, 'sec-fetch-site': 'same-origin', 'accept-encoding': 'identity', ...extra };
  }

  return Object.freeze({
    get connected() { return Boolean(session && typeof session.then !== 'function' && session.studioOrigin); },

    /**
     * Host-internal view of the authenticated worker connection. Only the
     * loopback tunnel in upstream.mjs consumes this; browser responses never
     * receive the worker cookie or its private origins.
     */
    async connection() {
      const value = await ensure();
      return { generation: value.generation, cookie: value.cookie, studioOrigin: value.studioOrigin, pluginOrigin: value.pluginOrigin, webOrigin: value.webOrigin, beginActivity: () => beginActivity(value) };
    },

    /** Drop a cached worker login after an upstream auth rejection. */
    reconnect() {
      invalidate(session?.generation);
      return ensure();
    },

    /** Forget a worker the pool has retired without immediately reacquiring it. */
    invalidate() {
      session = null;
    },

    /** Same fixed-channel contract as the original Studio proxy's officialRpc. */
    async rpc(channel, payload, { signal } = {}) {
      if (typeof channel !== 'string' || !channel) throw Object.assign(new Error('Invalid editing worker channel'), { code: 'EDITING_WORKER_INPUT' });
      let value = await ensure();
      let releaseActivity = beginActivity(value);
      const call = target => fetchImpl(`${target.studioOrigin}/__dsh/official-rpc`, {
        method: 'POST', redirect: 'error',
        headers: headersFor(target, { 'content-type': 'application/json' }),
        body: JSON.stringify({ channel, payload }),
        signal: signal || AbortSignal.timeout(9 * 60_000),
      });
      try {
        let reply = await call(value);
        if (reply.status === 401 || reply.status === 403) {
          await reply.body?.cancel?.().catch?.(() => {});
          invalidate(value.generation);
          releaseActivity();
          value = await ensure();
          releaseActivity = beginActivity(value);
          reply = await call(value);
        }
        if (!reply.ok) {
          await reply.body?.cancel?.().catch?.(() => {});
          warn('editing-worker-rpc-failed', { channel, upstreamStatus: reply.status });
          throw Object.assign(new Error(`Editing worker refused ${channel}`), { code: 'EDITING_WORKER_RPC_FAILED', upstreamStatus: reply.status, channel });
        }
        return await readBoundedJson(reply);
      } finally { releaseActivity(); }
    },

    /**
     * Relay one original project's official event stream from the worker to the
     * browser response already authenticated by A Studio. Nothing is replayed
     * or synthesized; afterSeq is forwarded so worker replay semantics survive.
     */
    async events({ projectId, req, res }) {
      if (!/^[A-Za-z0-9_-]{6,40}$/.test(projectId || '')) throw Object.assign(new Error('Invalid project'), { code: 'EDITING_WORKER_INPUT' });
      const query = new URL(req?.url || '', 'http://proxy.invalid').searchParams;
      const afterSeq = query.get('afterSeq');
      if (afterSeq !== null && !/^\d{1,12}$/.test(afterSeq)) throw Object.assign(new Error('Invalid event cursor'), { code: 'EDITING_WORKER_INPUT' });
      let value = await ensure();
      let releaseActivity = beginActivity(value);
      const open = () => fetchImpl(`${value.studioOrigin}/__dsh/official-events?projectId=${encodeURIComponent(projectId)}${afterSeq === null ? '' : `&afterSeq=${afterSeq}`}`, {
        method: 'GET', redirect: 'error', headers: headersFor(value, { accept: 'text/event-stream', 'cache-control': 'no-cache' }), signal: req?.signal,
      });
      try {
        let reply = await open();
        if (reply.status === 401 || reply.status === 403) {
          await reply.body?.cancel?.().catch?.(() => {});
          invalidate(value.generation);
          releaseActivity();
          value = await ensure();
          releaseActivity = beginActivity(value);
          reply = await open();
        }
        if (!reply.ok || !reply.body) { await reply.body?.cancel?.().catch?.(() => {}); throw Object.assign(new Error('Editing worker event stream unavailable'), { code: 'EDITING_WORKER_EVENTS_UNAVAILABLE', upstreamStatus: reply.status }); }
        res.writeHead(200, { 'content-type': reply.headers.get('content-type') || 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no', 'referrer-policy': 'no-referrer' });
        try {
          for await (const chunk of reply.body) {
            if (res.destroyed || res.writableEnded) break;
            if (!res.write(chunk)) await new Promise(resolve => res.once('drain', resolve));
          }
        } finally { if (!res.writableEnded) res.end(); }
      } finally { releaseActivity(); }
    },
  });
}
