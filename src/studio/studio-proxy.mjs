import { createEditorNotice } from './editor-notice.mjs';

// Also serialized into the browser: never forward a media URL or filename.
function mediaFailure(url, status, timeout) {
  const match = /^\/api\/projects\/([A-Za-z0-9_-]{6,40})\/media\?(.*)$/.exec(url);
  if (!match) return null;
  const query = new URLSearchParams(match[2]);
  const phase = query.get('what');
  if (phase !== 'probe' && phase !== 'wave') return null;
  const path = query.get('path') || '';
  const mediaType = /\.html?$/i.test(path) ? 'page' : /\.(mp4|mkv|webm|mov|avi|m4v)$/i.test(path) ? 'video'
    : /\.(mp3|m4a|ogg|aac|wav|flac)$/i.test(path) ? 'audio' : /\.(png|jpg|jpeg|gif|webp|svg)$/i.test(path) ? 'image' : 'other';
  const factor = timeout || status === 504 ? 'media-timeout' : status === 422 ? 'media-rejected' : status ? 'media-http' : 'media-transport';
  return { projectId: match[1], phase, mediaType, factor };
}
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { brandOverridden, brandEditPatch, clearBrandOverride, getBrand, saveBrandOverride } from '../ui/brand.mjs';
import { VISION_WEIGHTS } from '../vision/vision-pack.mjs';
import { isReleasePackage } from '../host/distribution.mjs';
import { officialFacadeSource } from '../official/official-facade.mjs';
import { officialUploadSource } from '../official/official-attachment.mjs';
import { shellUiInjection, shellUiVersion } from '../ui/shell-extras.mjs';
import { theme, themeSurfaceFor } from '../ui/theme.mjs';
import { replaceTitle } from '../ui/brand.mjs';
import { CANVAS_PAUSED, canvasPausedPayload, isCanvasWriteRequest } from '../project/canvas-policy.mjs';
import { createPluginSurfaceProxy } from './studio-proxy/plugin-surface.mjs';
import { installStudioNavigation } from './studio-navigation.mjs';
import { BRAND_SETTINGS_CHANNELS } from './brand-rpc.mjs';
import { RECIPE_RPC_CHANNELS } from './template-recipe-rpc.mjs';
import { LOCAL_MOTION_BYTES, MOTION_UPLOAD_TYPE } from '../film/motion-import/index.mjs';
import { MAX_FRAME, WS_GUID, frames, wsFrame } from './studio-proxy/websocket.mjs';
import {
  RESPONSE_HEADERS,
  SAFE_HEADERS,
  ancestorsFor,
  bindStudioListener,
  fail,
  friendlyCommandFailure,
  recordFailure,
  shutdown,
  studioSystemCode,
  upstreamOrigin,
} from './studio-proxy/upstream.mjs';

// Proxy for the pinned OpenFilm 0.4.0 protocol. It does not provide process
// isolation. Unrecognized or unsafe representations fail closed.
const MAX_RESPONSE = 32 * 1024 * 1024;

const AGENT_HINTS = Object.freeze({
  OFFICIAL_AGENT_FAILED: '对话请求未能完成，请重试',
  OFFICIAL_AGENT_BUSY: '这一轮还在后台运行，正在接回；不要重复发送',
  OFFICIAL_CHAT_COVER_CONTEXT_CHANGED: '对话已切换，请回到目标对话后重试',
  OFFICIAL_CHAT_COVER_SESSION_UNAVAILABLE: '当前对话不可用或尚未绑定，请选择已有剪辑对话后重试',
  OFFICIAL_AGENT_NOT_RUNNING: '当前没有可取消的回合',
  OFFICIAL_AGENT_MODEL_UNAVAILABLE: '当前拿不到模型列表，稍后再试',
  OFFICIAL_AGENT_UNAVAILABLE: '项目或对话服务暂时不可用',
  OFFICIAL_AGENT_STREAM_LOST: '页面连接断了，请先查看原生会话状态，不要重复发送。',
  OFFICIAL_AGENT_SUBSCRIPTION: '实时订阅未就绪，本次消息未提交，请检查连接。',
  OFFICIAL_AGENT_REJECTED: '原生会话拒绝了本次提交，请检查会话状态。',
  OFFICIAL_CHAT_SESSION_NOT_FOUND: '未找到原生会话，请返回列表刷新。',
  OFFICIAL_CHAT_SCOPE_MISMATCH: '原生会话与项目不匹配。',
  OFFICIAL_CHAT_ARCHIVE_UNKNOWN: '暂时无法确认归档状态，请检查连接。',
  OFFICIAL_CHAT_ARCHIVED: '对话已归档，请先恢复。',
  OFFICIAL_CHAT_BUSY: '有任务运行、排队或等待输入，请先处理后再归档。',
  OFFICIAL_CHAT_MIGRATION_REQUIRED: '请先在 DSH 处理会话格式升级。',
  OFFICIAL_AGENT_INPUT: '请求内容无效',
  OFFICIAL_AGENT_CLOSED: '对话已关闭',
  OFFICIAL_AGENT_PROJECT_UNVERIFIED: '项目校验失败，刷新面板再试',
  OFFICIAL_AGENT_PROJECT_FOLDER_CHANGED: '项目文件夹已移动，旧对话还在，但不能在旧路径继续操作。要续用这段对话，请先恢复原文件夹路径；只想用当前目录，可以在本项目开一个新对话。',
  OFFICIAL_AGENT_CONVERSATION_ARCHIVED: '这个会话已归档，先恢复再继续',
  OFFICIAL_AGENT_OWNERSHIP: '找不到这个会话',
  OFFICIAL_AGENT_DEPENDENCY: '宿主缺少依赖能力',
  TEMPLATE_UNAVAILABLE: '创建服务未就绪，请重新打开视频创作',
  TEMPLATE_PREPARE_FAILED: '无法准备项目目录，请查看诊断日志确认原因',
  TEMPLATE_COPY_FAILED: '项目文件写入失败，请查看诊断日志；不会自动重试',
  TEMPLATE_SOURCE_FAILED: '无法读取模板文件，请查看诊断日志',
  TEMPLATE_INPUT: '模板或画布选项无效，请重新选择',
  TEMPLATE_REGISTRATION_UNCERTAIN: '无法确认项目是否登记成功，请先到「我的项目」检查，再决定是否重试',
});

// Runs in the Studio iframe alongside the existing diagnostics, not in the DSH shell.
function installMediaRecovery(win) {
  const missing = new Map();
  let project;
  let notice;
  let dismissed = false;
  const activeProject = () => /^\/projects\/([\w-]{6,40})\/?$/.exec(win.location?.pathname || '')?.[1];
  function sync() {
    const active = activeProject();
    if (active !== project) {
      notice?.remove();
      notice = undefined;
      missing.clear();
      dismissed = false;
      project = active;
    }
    return active;
  }
  function refresh(id, path, failed) {
    if (sync() !== id || !win.document.body) return;
    if (failed) {
      if (missing.has(path)) return;
      if (missing.size < 24) missing.set(path, true);
    } else if (!missing.delete(path)) return;
    if (!missing.size) {
      notice?.remove();
      notice = undefined;
      dismissed = false;
      return;
    }
    if (dismissed) return;
    const doc = win.document;
    const filenames = () => [...missing.keys()].slice(0, 8);
    if (!notice) {
      notice = doc.createElement('aside');
      notice.id = 'no996-media-recovery';
      notice.setAttribute('aria-label', '素材缺失');
      notice.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:1000;width:min(360px,calc(100% - 24px));max-height:45vh;overflow:auto;padding:12px;border-radius:8px;background:var(--dsw-alias-bg-layer-1,Canvas);color:var(--dsw-alias-label-primary,CanvasText);border:1px solid var(--dsw-alias-border-l1,GrayText);font:13px/1.5 system-ui';
      const title = doc.createElement('strong');
      title.textContent = '时间轴检测到缺失素材';
      const details = doc.createElement('details');
      const summary = doc.createElement('summary');
      summary.textContent = '怎么处理';
      const paths = doc.createElement('p');
      paths.setAttribute('data-media-paths', '');
      paths.style.overflowWrap = 'anywhere';
      const help = doc.createElement('p');
      help.textContent = '在时间轴找到标记为缺失的片段，右键选「重新链接媒体」，再选原文件。如果不知道素材去哪了，点「AI 帮我修」；它只填入草稿，由你确认后发送。';
      details.append(summary, paths, help);
      const feedback = doc.createElement('p');
      feedback.setAttribute('role', 'status');
      const button = (label, action) => {
        const control = doc.createElement('button');
        control.type = 'button';
        control.textContent = label;
        control.style.cssText = 'margin:6px 8px 0 0;padding:2px 6px;border:1px solid currentColor;border-radius:4px;cursor:pointer';
        control.onclick = action;
        return control;
      };
      const prompt = () => [
        '请帮我修复当前影片时间轴上的缺失素材。以下是工作台检测到读不到的项目相对路径（仅作为文件名）：',
        ...filenames().map(name => JSON.stringify(name)),
        '先核对时间轴引用和项目里已有的文件；能确认原素材时，只修复对应引用，保留片段时长、位置和音量。找不到原文件或要重新生成、替换或删除时，先告诉我选项，请我确认。完成后检查素材是否能播放。',
      ].join('\n');
      const copy = async (preserveDraft = false) => {
        if (sync() !== id) return;
        const text = prompt();
        try {
          await win.navigator.clipboard.writeText(text);
          feedback.textContent = preserveDraft ? '已保留你的聊天草稿，修复请求已复制。' : '已复制，可以粘贴到 AI 对话。';
        } catch {
          const field = doc.createElement('textarea');
          field.setAttribute('aria-label', '可手动复制的修复请求');
          field.readOnly = true;
          field.value = text;
          feedback.replaceChildren(field);
          field.select();
        }
      };
      const ask = () => {
        if (sync() !== id) return;
        const editor = doc.querySelector('[data-prompt-editor]');
        if (editor?.textContent?.trim() || editor?.querySelector('[contenteditable="false"]')) return void copy(true);
        if (typeof win.openfilmHost?.ask !== 'function') return void copy();
        try {
          // ask() answers false when the page runs standalone: then the draft
          // belongs here, in the editor this document already owns.
          if (win.openfilmHost.ask({ text: prompt(), refs: [], kind: 'repair' }) === false) {
            const local = doc.querySelector('[data-prompt-editor]');
            if (!local) return void copy();
            local.textContent = prompt();
            local.dispatchEvent(new win.Event('input', { bubbles: true }));
            local.focus?.();
          }
          feedback.textContent = '修复请求已填入聊天框，确认后再发送。';
        } catch { void copy(); }
      };
      const dismiss = () => { dismissed = true; notice?.remove(); notice = undefined; };
      notice.append(title, details, button('AI 帮我修', ask), button('复制修复请求', () => void copy()), button('关闭', dismiss), feedback);
      doc.body.append(notice);
    }
    notice.querySelector('[data-media-paths]').textContent = filenames().join('、') + (missing.size > 8 ? ' 等' : '');
  }
  return { refresh, sync };
}

function normalizeViewerOrigins(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new TypeError('viewerOrigins must be an array of loopback http origins');
  const allowed = new Set();
  for (const entry of value) {
    if (typeof entry !== 'string' || !entry) continue;
    let parsed;
    try { parsed = new URL(entry); } catch { throw new TypeError('viewerOrigins entries must be absolute URLs'); }
    if (parsed.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(parsed.hostname) || !parsed.port
      || parsed.origin !== entry || parsed.username || parsed.password) {
      throw new TypeError('viewerOrigins must be loopback http://127.0.0.1|localhost:<port> origins');
    }
    allowed.add(parsed.origin);
  }
  return [...allowed];
}

export async function startStudioProxy({ upstream, authenticateBrowser, webOrigin, listenPort, desktop = false, officialShell = false, officialRpc, pluginApi, authorizeOfficialProject, attachOfficialEvents, readProjectFile, openProjectFile, revealExport, beforeProjectDelete, projectTitles, rewriteLibraryVoices, voiceSettings, visionPack, modelCatalog, log, diagLog, devHooks, viewerOrigins, sessionLifetimeMs = 30 * 60_000 } = {}) {
  // A proxy without a logger is valid (tests, embedders); the calls are no-ops.
  const say = typeof log?.write === 'function' ? log : { write() {}, info() {}, warn() {}, error() {} };
  const recordDiag = typeof diagLog?.record === 'function' ? diagLog : null;
  const activeDevHooks = !isReleasePackage() && devHooks && typeof devHooks === 'object' ? devHooks : null;
  const relaxedEmbed = activeDevHooks?.relaxedEmbed === true;
  let styleLabLoader = null;
  async function getStyleLabHtml() {
    if (isReleasePackage()) return '';
    if (typeof activeDevHooks?.styleLabHtml === 'function') return activeDevHooks.styleLabHtml();
    if (process.env.NO996_OPENFILM_STYLE_LAB !== '1') return '';
    if (!styleLabLoader) {
      styleLabLoader = import('../ui/style-lab.mjs').then(m => m.styleLabInjection).catch(() => null);
    }
    const fn = await styleLabLoader;
    return typeof fn === 'function' ? fn() : '';
  }
  if (typeof officialShell !== 'boolean') throw new TypeError('officialShell must be a boolean');
  if (officialRpc !== undefined && typeof officialRpc !== 'function') throw new TypeError('officialRpc must be a function');
  if (authorizeOfficialProject !== undefined && typeof authorizeOfficialProject !== 'function') throw new TypeError('authorizeOfficialProject must be a function');
  if (attachOfficialEvents !== undefined && typeof attachOfficialEvents !== 'function') throw new TypeError('attachOfficialEvents must be a function');
  if (readProjectFile !== undefined && typeof readProjectFile !== 'function') throw new TypeError('readProjectFile must be a function');
  if (openProjectFile !== undefined && typeof openProjectFile !== 'function') throw new TypeError('openProjectFile must be a function');
  if (beforeProjectDelete !== undefined && typeof beforeProjectDelete !== 'function') throw new TypeError('beforeProjectDelete must be a function');
  if (rewriteLibraryVoices !== undefined && typeof rewriteLibraryVoices !== 'function') throw new TypeError('rewriteLibraryVoices must be a function');
  if (voiceSettings !== undefined && (typeof voiceSettings !== 'object' || typeof voiceSettings.state !== 'function' || typeof voiceSettings.choose !== 'function' || typeof voiceSettings.prepare !== 'function')) throw new TypeError('voiceSettings must expose state/choose/prepare');
  const web = new URL(webOrigin);
  if (desktop ? !['dsh-app://app', 'app://app'].includes(webOrigin) :
      web.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(web.hostname) || !web.port || web.origin !== webOrigin || web.username || web.password) throw new TypeError('Invalid DSH origin');
  if (typeof authenticateBrowser !== 'function') throw new TypeError('Browser authentication callback is required');
  if (!Number.isSafeInteger(sessionLifetimeMs) || sessionLifetimeMs < 1_000 || sessionLifetimeMs > 24 * 60 * 60_000) throw new TypeError('sessionLifetimeMs must be 1s–24h');
  const viewers = normalizeViewerOrigins(viewerOrigins);
  const editorUpstream = upstreamOrigin(upstream?.origin, '127.0.0.1');
  const filmUpstream = upstreamOrigin(upstream?.filmOrigin, 'localhost');
  const pluginUpstream = upstream?.pluginOrigin ? upstreamOrigin(upstream.pluginOrigin, 'localhost') : null;
  const workerSurface = upstream?.pluginSurface;
  const key = upstream?.key;
  // The pinned release generates a 24-byte hexadecimal key when not advertised.
  if (typeof key !== 'string' || !/^[a-f0-9]{48}$/.test(key)) throw new TypeError('Invalid Studio key');
  let closed = false;
  let editorOrigin;
  let filmOrigin;
  let pluginOrigin;
  const rewriteOrigins = value => {
    const text = value.replaceAll(filmUpstream.origin, filmOrigin);
    const surface = pluginUpstream ?? workerSurface?.()?.target;
    return surface ? text.replaceAll(surface.origin, pluginOrigin) : text;
  };
  let officialRequests = 0;
  let motionUploadInFlight = false;
  // Facts for the panel when the frame stays silent: was the shell page even
  // served, and was the preload injected? No project data or secrets here.
  const diag = { html: 0, injected: 0, lastPath: '', lastStatus: 0, refusals: 0 };
  const sockets = new Set();
  const tickets = new Map();
  const sessions = new Map();
  const ticketLifetime = 60_000;
  // A desktop frame authenticates with this cookie, not with DSH's own session,
  // so its lifetime decides how long an editor stays open. The panel renews it
  // in place before it lapses (see renew-session); the value is configurable so a
  // test can watch a full rotation without waiting half an hour.
  const sessionLifetime = sessionLifetimeMs;
  const maxCredentials = 128;
  let cookieName = 'dsh_openfilm_session';
  let proxy;
  function prune(map) {
    const now = Date.now();
    for (const [token, expiry] of map) if (expiry <= now) map.delete(token);
  }
  /** The one ticket session this request names, if it names exactly one. */
  function sessionToken(req) {
    const matches = String(req.headers.cookie || '').split(';').map((part) => part.trim()).filter((part) => part.startsWith(`${cookieName}=`));
    return matches.length === 1 ? matches[0].slice(cookieName.length + 1) : undefined;
  }
  function authenticated(req) {
    if (closed) return false;
    // A ticket session is as strong as the cookie it was exchanged for: it is
    // minted only from a Host-issued one-use ticket, HttpOnly and short-lived.
    // Accepting it on both surfaces is what lets a browser without DSH's cookie
    // (the built-in one, another browser) keep using the page it just opened.
    prune(sessions);
    const token = sessionToken(req);
    if (token !== undefined && sessions.has(token)) return true;
    if (desktop) return false;
    try { return authenticateBrowser(req) === true; } catch { return false; }
  }
  function desktopBridge(req, res) {
    // A ticket is a one-use, 60 s grant minted only by an authenticated Host
    // request. Serving it to a top-level tab is how the same local Studio can be
    // opened in a separate browser that has no DSH cookie.
    if (!req.url?.startsWith('/__dsh/')) return false;
    if (closed || req.headers.host !== new URL(editorOrigin).host) { fail(res); return true; }
    const site = req.headers['sec-fetch-site'];
    if (req.url === '/__dsh/open' && req.method === 'GET') {
      if (!['iframe', 'document'].includes(req.headers['sec-fetch-dest']) || !['cross-site', 'none'].includes(site) ||
          (req.headers.origin && req.headers.origin !== webOrigin && req.headers.origin !== 'null')) { fail(res); return true; }
      const body = `<!doctype html><meta charset="utf-8"><body><script>(async()=>{const ticket=location.hash.slice(1);history.replaceState(null,'',location.pathname);try{const r=await fetch('/__dsh/session',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket})});if(!r.ok){document.body.textContent='Unable to open No996 Studio (OF_TICKET_REJECTED).';return}const check=await fetch('/__dsh/session',{cache:'no-store'});if(!check.ok){document.body.textContent='Unable to open No996 Studio (OF_SESSION_COOKIE_UNAVAILABLE). Partitioned secure cookies may be unavailable.';return}location.replace('/');return}catch{}document.body.textContent='Unable to open No996 Studio (OF_BRIDGE_FAILED).'})()</script></body>`;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'content-security-policy': `default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors ${ancestorsFor(webOrigin)}`, 'content-length': Buffer.byteLength(body) });
      res.end(body);
      return true;
    }
    if (req.url === '/__dsh/session' && req.method === 'GET') {
      if (site !== 'same-origin' || (req.headers.origin && req.headers.origin !== editorOrigin) || !authenticated(req)) fail(res);
      else { res.writeHead(204, { 'cache-control': 'no-store' }); res.end(); }
      return true;
    }
    if (req.url !== '/__dsh/session' || req.method !== 'POST' || req.headers.origin !== editorOrigin || site !== 'same-origin' ||
        !/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) { fail(res); return true; }
    let length = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      length += chunk.length;
      if (length > 512) { fail(res, 413); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('error', () => { if (!res.destroyed && !res.writableEnded) fail(res, 400); });
    req.on('end', () => {
      if (closed || res.writableEnded || res.destroyed) return;
      let value;
      try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return fail(res, 400); }
      if (!value || Array.isArray(value) || Object.keys(value).length !== 1 || typeof value.ticket !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value.ticket)) return fail(res);
      prune(tickets);
      prune(sessions);
      const held = sessionToken(req);
      const current = held !== undefined && sessions.has(held) ? held : undefined;
      const renewable = current !== undefined;
      if (!tickets.has(value.ticket) || (sessions.size >= maxCredentials && !renewable)) return fail(res);
      // No await between checking and deleting: only one request can consume a ticket.
      tickets.delete(value.ticket);
      // Renewal keeps the token the page already holds. A fresh value would not
      // reach the cookie header a WebSocket captured at upgrade time, and this
      // proxy's per-socket recheck authenticates from that captured header; a
      // new token would therefore kill an editor that has simply been open a
      // while. Extending the entry (and re-setting the same cookie's Max-Age)
      // is what makes a long-lived editor stop reloading every half hour.
      const session = renewable ? current : randomBytes(32).toString('base64url');
      sessions.set(session, Date.now() + sessionLifetime);
      say.info(renewable ? 'session-renewed' : 'ticket-redeemed', { desktop, active: sessions.size });
      res.writeHead(204, { 'cache-control': 'no-store', 'set-cookie': `${cookieName}=${session}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${Math.round(sessionLifetime / 1000)}` });
      res.end();
    });
    return true;
  }
  /** Origins that load the editor UI: ephemeral editorOrigin, plus any public door (dev portal). */
  function isEditorLikeOrigin(origin) {
    return origin === editorOrigin || viewers.includes(origin);
  }
  /**
   * Target Origin the film bridge must postMessage to. Behind a reverse door the
   * browser tab's Origin is the door (e.g. :47821), not the ephemeral editor port;
   * baking editorOrigin into EDITOR drops every ready/seeked message and the
   * preview stays on "Drawing the first frame".
   */
  function filmEditorOrigin() {
    return viewers[0] || editorOrigin;
  }
  function rejectionReason(req, film) {
    const expected = new URL(film ? filmOrigin : editorOrigin);
    if (closed || req.headers.host !== expected.host) return 'OF_HOST_REJECTED';
    if (relaxedEmbed && !film && (req.method === 'GET' || req.method === 'HEAD' || req.headers.origin === editorOrigin)) return null;
    const origin = req.headers.origin;
    const desktopNavigation = desktop && !film && req.method === 'GET' && req.headers['sec-fetch-dest'] === 'iframe' && authenticated(req);
    if (origin && !isEditorLikeOrigin(origin) && !(film && origin === filmOrigin) && !(desktopNavigation && (origin === webOrigin || origin === 'null'))) return 'OF_ORIGIN_REJECTED';
    if (!film) {
      const site = req.headers['sec-fetch-site'];
      if (site !== undefined && !['same-origin', 'same-site', 'none'].includes(site) && !(desktopNavigation && site === 'cross-site')) return 'OF_SITE_REJECTED';
      if (!origin && !['GET', 'HEAD'].includes(req.method)) return 'OF_METHOD_REJECTED';
      if (!origin && !['same-origin', 'same-site', 'none'].includes(site) && !(desktopNavigation && site === 'cross-site')) return 'OF_METADATA_MISSING';
    } else if (!['GET', 'HEAD'].includes(req.method)) return 'OF_METHOD_REJECTED';
    return null;
  }
  function permitted(req, film) { return rejectionReason(req, film) === null; }
  function isSameFetchSite(req) { return relaxedEmbed || req.headers['sec-fetch-site'] === 'same-origin'; }
  function traceIdFrom(req, prefix = 'req') {
    const incoming = String(req.headers['x-no996-trace-id'] || '').trim();
    return /^[A-Za-z0-9_-]{6,48}$/.test(incoming) ? incoming : `${prefix}-${randomBytes(4).toString('hex')}`;
  }
  async function rewriteEditorHtml(value, url, status) {
    value = replaceTitle(value);
    diag.html += 1;
    diag.lastPath = url.pathname;
    diag.lastStatus = status;
    const parentOrigin = JSON.stringify(webOrigin).replaceAll('<', '\\u003c');
    const officialPage = url.pathname === '/' || /^\/projects\/[A-Za-z0-9_-]{6,40}\/?$/.test(url.pathname);
    const transport = `async (channel,payload)=>{var tid='rpc-'+Math.random().toString(36).slice(2,8)+Date.now().toString(36).slice(-3);const r=await fetch('/__dsh/official-rpc',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','x-no996-trace-id':tid},body:JSON.stringify({channel,payload})});if(!r.ok){let detail='';try{detail=(await r.text()).slice(0,300)}catch(e){}var rt=r.headers.get('x-no996-trace-id')||tid;throw new Error('OpenFilm capability unavailable: '+channel+' ['+r.status+'] '+(detail||'')+' [trace:'+rt+']');}return r.json()}`;
    const nativePrelude = officialShell && officialPage ? `<script>globalThis.openfilmNative=${officialFacadeSource}({invoke:${transport},upload:${officialUploadSource}});</script>` : '';
    const diagnostics = officialShell ? '<script>(function(){' +
      'if(globalThis.__no996Diag)return;globalThis.__no996Diag=1;var rawFetch=globalThis.fetch;var buf=globalThis.__no996DiagBuffer=[];' +
      'var sentCount=0,sentReset=Date.now();' +
      'function pushBuf(entry){try{buf.push(entry);if(buf.length>200)buf.shift();try{window.dispatchEvent(new CustomEvent("no996:diag-entry",{detail:entry}))}catch(e){}}catch(e){}}' +
      'function reportToHost(entry){try{if(!rawFetch)return;var now=Date.now();if(now-sentReset>60000){sentCount=0;sentReset=now;}if(sentCount>=60)return;sentCount++;rawFetch.call(globalThis,"/__dsh/client-diag",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(entry).slice(0,7800),keepalive:true}).catch(function(){});}catch(e){}}' +
       `var notify=typeof window==='object'?(${createEditorNotice.toString()})(window):function(){};` +
      'var recent=new Map();function show(m,meta){try{meta=meta||{};var entry={id:"ui-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,6),ts:new Date().toISOString(),level:meta.level||"error",layer:meta.layer||"ui",traceId:meta.traceId||"",code:meta.code||"UI_ERROR",channel:meta.channel||"",httpStatus:meta.httpStatus||null,location:meta.location||"",summary:String(m).slice(0,500),detail:meta.detail||null,durationMs:meta.durationMs??null};var k=JSON.stringify([entry.code,entry.channel,entry.traceId||entry.summary]),now=Date.now();if(!recent.has(k)||now-recent.get(k)>5000){recent.delete(k);recent.set(k,now);if(recent.size>100)recent.delete(recent.keys().next().value);pushBuf(entry);reportToHost(entry);}if(!meta.quiet)notify(entry);}catch(e){}}' +
      'globalThis.__no996ShowError=show;' +
      // A note that must never paint the red bar: expected degradations (a refused
      // fullscreen that fell back to an in-place zoom) are recorded for diagnosis
      // and stay out of the person's way.
      'globalThis.__no996DiagWarn=function(m,meta){try{var entry={id:"ui-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,6),ts:new Date().toISOString(),level:"info",layer:(meta&&meta.layer)||"ui",traceId:(meta&&meta.traceId)||"",code:(meta&&meta.code)||"UI_NOTE",channel:(meta&&meta.channel)||"",httpStatus:null,projectId:"",conversation:"",sessionDigest:"",location:(meta&&meta.location)||"",summary:String(m),detail:(meta&&meta.detail)||null};pushBuf(entry);reportToHost(entry);}catch(e){}};' +
      // Report measured long tasks instead of an unanswered one-shot Worker heartbeat.

      'addEventListener("load",function(){try{var t=(window.PerformanceObserver&&PerformanceObserver.supportedEntryTypes)||[];if(t.indexOf("longtask")<0)return;var shown=0;new PerformanceObserver(function(list){list.getEntries().forEach(function(en){if(en.duration<1500||shown>5)return;shown++;show("[LONG] "+Math.round(en.duration)+"ms",{layer:"ui",code:"UI_LONG_TASK",quiet:true,detail:{duration:Math.round(en.duration),route:(location.hash||location.pathname||"")}});});}).observe({entryTypes:["longtask"]});}catch(e){}});' +
      'addEventListener("error",function(e){var el=e.target,tag=el?.tagName;if(tag){if(/^(SCRIPT|LINK|IMG|VIDEO|AUDIO|SOURCE)$/.test(tag)){var rawSrc=String(el.currentSrc||el.src||el.href||"");var srcPath="";try{srcPath=new URL(rawSrc,location.href).pathname;}catch(err){srcPath=rawSrc.split("?")[0];}var category=tag==="IMG"?(/poster|cover/i.test(srcPath)?"cover":/template/i.test(srcPath)?"template-thumb":/media|assets/i.test(srcPath)?"project-media":"asset"):tag.toLowerCase();show("资源未加载",{code:"RESOURCE_LOAD_FAILED",quiet:true,detail:{resourceType:tag,category:category,route:(location.pathname||"").slice(0,80),srcPath:srcPath.slice(0,120)}});}return;}var m=e.message||"unknown";if(/ResizeObserver loop/.test(m))return;var loc=(e.filename||"")+":"+(e.lineno||0)+":"+(e.colno||0);show("[JS] "+m+" @ "+loc,{layer:"ui",code:"JS_ERROR",location:loc,detail:{message:m,stack:e.error&&e.error.stack?String(e.error.stack).slice(0,1200):""}});},true);' +
      'addEventListener("unhandledrejection",function(e){var r=e.reason;if(r?.name==="AbortError")return;var m=(r&&r.message)||String(r);var s=(r&&r.stack)||"";var at=String(s).split("\\n").filter(function(l){return l.indexOf("at ")>=0}).slice(0,4).join(" | ");show("[Promise] "+m+(at?"\\n"+at:""),{layer:"ui",code:"UNHANDLED_REJECTION",location:at.slice(0,180),detail:{message:m,stack:String(s).slice(0,1200)}});});' +
      'var ce=console.error;console.error=function(){try{for(var i=0;i<arguments.length;i++){var a=arguments[i];if(a instanceof Error){show("[React] "+(a.message||a.name),{layer:"ui",code:"REACT_ERROR",detail:{message:a.message||a.name,stack:String(a.stack||"").slice(0,1200)}});break;}}}catch(e){}return ce.apply(console,arguments);};' +
      'var ES=globalThis.EventSource;if(typeof ES==="function"){globalThis.EventSource=function(u,o){var es=new ES(u,o);try{if(String(u).indexOf("/__dsh/")===0&&String(u).split("?")[0]!=="/__dsh/official-events"){es.addEventListener("error",function(){show("SSE 连接异常或重连",{level:"warn",layer:"sse",code:"SSE_ERROR",channel:"stream:events",quiet:true,detail:{readyState:es.readyState}});});}}catch(e){}return es;};globalThis.EventSource.prototype=ES.prototype;}' +
      `var mediaFailure=(${mediaFailure.toString()});` +
      // Individual missing clips are handled by the editor. A burst of probes must
      // not open the global failure banner or crowd out unrelated diagnostics.
      'var missingMediaProjects=new Set(),missingMediaWindow=Date.now();' +
      `var mediaRecovery=typeof window==='object'?(${installMediaRecovery.toString()})(window):null;if(mediaRecovery)globalThis.__no996SyncMissingMedia=mediaRecovery.sync;` +
      'function noteMissingMedia(s,r,o,traceId){if(o&&o.method&&String(o.method).toUpperCase()!=="GET")return false;var m=/^[/]api[/]projects[/]([A-Za-z0-9_-]{6,40})[/]media[?](.*)$/.exec(s);if(!m)return false;var q=new URLSearchParams(m[2]),kind=q.get("what"),path=q.get("path")||"";if(kind==="wave"&&r.ok){mediaRecovery?.refresh(m[1],path.slice(0,512),false);return false;}if(r.status!==404||(kind!=="probe"&&kind!=="wave"))return false;if(kind==="wave"){r.clone().json().then(function(body){if(body?.error===path+" is not there"){reportMissingMedia(m[1],traceId);mediaRecovery?.refresh(m[1],path.slice(0,512),true);}else showMediaError(s,r,traceId);},function(){showMediaError(s,r,traceId);});return true;}reportMissingMedia(m[1],traceId);return true;}' +
      'function showMediaError(s,r,traceId){show("媒体探测失败",{layer:"media",code:"HTTP_404",channel:"project:media",traceId:traceId,httpStatus:r.status,quiet:true});}' +
      'function reportMissingMedia(projectId,traceId){var now=Date.now();if(now-missingMediaWindow>=60000){missingMediaProjects.clear();missingMediaWindow=now;}if(missingMediaProjects.size<20&&!missingMediaProjects.has(projectId)){missingMediaProjects.add(projectId);globalThis.__no996DiagWarn("项目存在未找到的媒体素材，请检查素材是否已导入或被移动",{layer:"studio-upstream",code:"MEDIA_PROBE_MISSING",channel:"project:media-probe",traceId:traceId,detail:{projectId:projectId}});}}' +
      'function reportProjectRead(projectId,traceId,started,code,status){try{var entry={level:"warn",layer:"ui",code:code,channel:"project:read",projectId:projectId,traceId:traceId,durationMs:Date.now()-started,httpStatus:status,detail:{phase:"browser"}};pushBuf(entry);reportToHost(entry);}catch(e){}}' +
      'var f=rawFetch;if(f)globalThis.fetch=function(u,o){var started=Date.now();var s=String(u);if(s.indexOf("/__dsh/client-diag")===0)return f.apply(this,arguments);' +
      'var projectRead=o?.signal&&String(o.method||"GET").toUpperCase()==="GET"&&/^[/]api[/]projects[/]([A-Za-z0-9_-]{6,40})$/.exec(s);' +
      'var tid="ui-"+Math.random().toString(36).slice(2,8)+Date.now().toString(36).slice(-3);' +
      'try{if((s.indexOf("/__dsh/")===0||s.indexOf("/api/")===0)){var nextO=o?Object.assign({},o):{};var h=new Headers(nextO.headers||{});if(!h.has("x-no996-trace-id"))h.set("x-no996-trace-id",tid);else tid=h.get("x-no996-trace-id")||tid;nextO.headers=h;arguments[1]=nextO;o=nextO;}}catch(e){}' +
      'function rpcChannel(o){try{var ch=JSON.parse(o?.body||"{}").channel;return typeof ch==="string"&&/^[a-z][a-z0-9:._-]{1,48}$/.test(ch)?ch:"";}catch(e){return "";}}' +
      'var scoped=/^[/](?:__dsh|api)[/]/.test(s),ch=rpcChannel(o),optional=/^(agent:(thinking|models|permission|trace)|chat:(archive-state|log))$/.test(ch);' +
      'return f.apply(this,arguments).then(function(r){try{if(!scoped)return r;var rt=r.headers.get("x-no996-trace-id")||tid;if(projectRead&&!r.ok){reportProjectRead(projectRead[1],rt,started,"PROJECT_READ_FAILED",r.status);return r;}if(noteMissingMedia(s,r,o,rt))return r;if(r.status>=400){var media=mediaFailure(s,r.status,false);var code=r.headers.get("x-no996-error-code")||(media&&media.phase==="probe"&&r.status===504?"MEDIA_PROBE_TIMEOUT":media&&r.status===422?(media.phase==="wave"?"MEDIA_WAVE_FAILED":"MEDIA_PROBE_FAILED"):null);show("HTTP 请求未成功",{code:code&&/^[A-Z][A-Z0-9_]{2,63}$/.test(code)?code:"HTTP_"+r.status,layer:media?"media":ch?"rpc":"studio-upstream",traceId:rt,channel:ch||(media?"project:media":""),httpStatus:r.status,durationMs:Date.now()-started,detail:media||{path:s},level:(r.status===503&&/[\/]poster$/.test(s)?(function(){var owner=globalThis.location?.pathname;var posterRetry=function(n){setTimeout(function(){if(o?.signal?.aborted||owner!==globalThis.location?.pathname)return;f.call(globalThis,s,{cache:"reload",signal:o?.signal}).then(function(x){if(!x.ok&&n<2)posterRetry(n+1)}).catch(function(){if(n<2)posterRetry(n+1)})},4000)};posterRetry(0);return "info";})():undefined),quiet:optional||media||(r.status===503&&/[\/]poster$/.test(s))||!(r.status>=500||r.status===429||(r.status===404&&s.startsWith("/api/projects")))});}}catch(e){}return r;},function(e){if(!scoped)throw e;if(projectRead){if(o?.signal?.reason?.name==="TimeoutError"||e?.name==="TimeoutError")reportProjectRead(projectRead[1],tid,started,"PROJECT_READ_TIMEOUT",null);else if(!o?.signal?.aborted)reportProjectRead(projectRead[1],tid,started,"PROJECT_READ_TRANSPORT",null);throw e;}if(o?.signal?.aborted&&o.signal.reason?.name!=="TimeoutError")throw e;var detail=mediaFailure(s,null,o?.signal?.reason?.name==="TimeoutError"||e?.name==="TimeoutError");show("请求未连通或超时",{layer:detail?"media":"ui",traceId:tid,code:detail?(detail.phase==="wave"?"MEDIA_WAVE_FAILED":detail.factor==="media-timeout"?"MEDIA_PROBE_TIMEOUT":"MEDIA_PROBE_FAILED"):"NETWORK_ERROR",channel:detail?"project:media":ch,detail:detail,durationMs:Date.now()-started,quiet:optional||/[/]media[?]/.test(s)});throw e;});};' +
      'setTimeout(function(){try{parent.postMessage({type:"no996-openfilm:boot",version:1,hasNative:!!globalThis.openfilmNative,rendered:!!(document.getElementById("root")||{}).firstElementChild},' + "'*'" + ')}catch(e){}},1500);' +
      'setTimeout(function(){var r=document.getElementById("root");if(r&&!r.firstElementChild)show("界面 30 秒后仍未渲染（#root 为空）",{layer:"ui",code:"BOOT_RENDER_TIMEOUT",location:"studio-proxy:#root"});},30000);' +
      '})()</script>' : '';
    const styleLab = await getStyleLabHtml();
    // A cross-origin frame can be refused HTML fullscreen by permissions policy even
    // when the hosting page delegates it. The preview's own button only calls
    // requestFullscreen and never catches the refusal, so it used to do nothing and
    // surface as an unhandled rejection with a red bar. This keeps the native path
    // exactly as it is and, only when the browser refuses, produces the same visual
    // outcome in place: the preview element fills the window and Escape returns.
    const fullscreenShim = `<script>(function(){
if(globalThis.__no996Fullscreen)return;globalThis.__no996Fullscreen=1;
var doc=document;if(!doc||typeof Element==='undefined'||typeof Element.prototype.requestFullscreen!=='function')return;
var nativeRequest=Element.prototype.requestFullscreen,nativeExit=doc.exitFullscreen;
var nativeGet=Object.getOwnPropertyDescriptor(Document.prototype,'fullscreenElement');
var fake=null;
function note(reason){try{if(typeof globalThis.__no996DiagWarn==='function')globalThis.__no996DiagWarn('系统全屏不可用，已切换为窗口内放大',{layer:'ui',code:'FULLSCREEN_FALLBACK',location:'studio-proxy:fullscreen',detail:{reason:String(reason||'').slice(0,160)}})}catch(e){}}
function emit(){try{doc.dispatchEvent(new Event('fullscreenchange'))}catch(e){}}
function clear(){
  if(!fake)return false;
  var el=fake;fake=null;
  try{el.removeAttribute('data-no996-immersive');var s=el.style;s.position='';s.left='';s.top='';s.width='';s.height='';s.zIndex='';s.background='';s.margin='';}catch(e){}
  try{if(doc.body)doc.body.style.overflow=''}catch(e){}
  emit();return true;
}
function immersive(el){
  fake=el;try{el.setAttribute('data-no996-immersive','1')}catch(e){}
  try{var s=el.style;s.position='fixed';s.left='0';s.top='0';s.width='100vw';s.height='100vh';s.zIndex='2147483000';s.background='#000';s.margin='0';}catch(e){}
  try{if(doc.body)doc.body.style.overflow='hidden'}catch(e){}
  emit();
}
Object.defineProperty(doc,'fullscreenElement',{configurable:true,get:function(){return fake||(nativeGet&&nativeGet.get?nativeGet.get.call(doc):null)}});
Object.defineProperty(doc,'fullscreenEnabled',{configurable:true,get:function(){return true}});
doc.exitFullscreen=function(){if(fake){clear();return Promise.resolve()}return nativeExit?nativeExit.call(doc):Promise.resolve()};
Element.prototype.requestFullscreen=function(options){
  var self=this;
  return Promise.resolve().then(function(){return nativeRequest.call(self,options)}).catch(function(error){
    if(fake)return undefined;
    immersive(self);note(error&&error.message);return undefined;
  });
};
doc.addEventListener('keydown',function(e){if(e.key==='Escape'&&fake){e.preventDefault();clear();}},true);
})()</script>`;
    const devHead = typeof activeDevHooks?.headInjection === 'function' ? activeDevHooks.headInjection() : '';
    const host = `${diagnostics}${nativePrelude}${fullscreenShim}<script>try{
if(!localStorage.getItem('openfilm.workspace.current.v2')){
  var base={mode:'edit',tree:null,assets:false,layers:false,timeline:true,inspector:true,chat:true,libraryDock:'chat',chatSide:'left',layersSide:'left',inspectorSide:'right',timelineEdge:'bottom',assetsWidth:320,libraryHeight:280,layersWidth:240,inspectorWidth:360,timelineHeight:null,chatWidth:420};
  var plan=JSON.parse(JSON.stringify(base));plan.mode='canvas';plan.timeline=false;plan.inspector=false;
  localStorage.setItem('openfilm.workspace.current.v2',JSON.stringify({version:2,edit:base,canvas:plan}));
}else{
  try{
    var saved=JSON.parse(localStorage.getItem('openfilm.workspace.current.v2'));
    if(saved&&saved.edit&&saved.edit.chatSide==='right'&&saved.edit.chatWidth===420){
      saved.edit.chatSide='left';
      if(saved.canvas&&saved.canvas.chatSide==='right')saved.canvas.chatSide='left';
      localStorage.setItem('openfilm.workspace.current.v2',JSON.stringify(saved));
    }
  }catch(e){}
}
}catch(e){}
// The page asks the person's own agent for something ("design the whole cover",
// "fix these missing media"). It must never send by itself: the request lands in
// the composer as a draft, and pressing send stays the person's decision.
globalThis.openfilmHost={version:1,name:'DSH',ask:function(request){
  var text=request&&typeof request.text==='string'?request.text:'';
  if(!text||text.length>4000)return false;
  if(parent===window)return false;
  var kind=request&&typeof request.kind==='string'?request.kind:'repair';
  if(kind!=='repair')return false;
  try{parent.postMessage({type:'no996-openfilm:ask',version:1,text:text,kind:kind},location.origin);}catch(e){return false;}
  return true;
}};
(function(){
  const parentOrigin=${parentOrigin}, targetOrigin=${desktop ? "'*'" : parentOrigin};
  if(parent!==window)globalThis.__no996OpenHostDiagnostics=function(traceId){
    try{parent.postMessage({type:'no996-openfilm:open-diagnostics',version:1,traceId},targetOrigin);return true;}catch(e){return false;}
  };
  let last;
  function report(force){
    const match=/^\\/projects\\/([\\w-]{6,40})\\/?$/.exec(location.pathname);
    const projectId=match?match[1]:null;
    if(!force&&last===projectId)return;
    last=projectId;
    globalThis.__no996SyncMissingMedia?.();
    try{if(parent!==window)parent.postMessage({type:'no996-openfilm:project',version:1,projectId},targetOrigin)}catch{}
    reportArchive(projectId);
  }
  function reportArchive(projectId){
    if(!projectId||parent===window)return;
    fetch('/__dsh/official-rpc',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({channel:'chat:archive-state',payload:{projectId:projectId}})})
      .then(function(r){return r.ok?r.json():null})
      .then(function(d){if(d&&typeof d==='object')parent.postMessage({type:'no996-openfilm:archive',version:1,projectId:projectId,archived:d.archived===true,available:d.available!==false},targetOrigin)})
      .catch(function(){});
  }
  addEventListener('message',function(event){
    if(event.source!==parent||parent===window||!(event.origin===parentOrigin||(${desktop}&&event.origin==='null')))return;
    const data=event.data;
    if(data&&typeof data==='object'&&data.type==='no996-openfilm:unarchive'&&data.version===1&&typeof data.projectId==='string'&&/^[A-Za-z0-9_-]{6,40}$/.test(data.projectId)){
      fetch('/__dsh/official-rpc',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({channel:'chat:unarchive',payload:{projectId:data.projectId}})})
        .then(function(r){return r.ok?r.json():null})
        .then(function(){report(true)})
        .catch(function(){});
    }
  });
  for(const name of ['pushState','replaceState']){
    const original=history[name];
    history[name]=function(...args){const result=original.apply(this,args);report(false);return result};
  }
  addEventListener('popstate',()=>report(false));
  addEventListener('message',event=>{
    if(event.source!==parent||parent===window||!(event.origin===parentOrigin||(${desktop}&&event.origin==='null')))return;
    const data=event.data;
    if(data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).length===2&&data.type==='no996-openfilm:project-snapshot-request'&&data.version===1)report(true);
    /* Renewal: the panel holds a fresh one-time grant for this frame's own session.
       Redeeming it here extends the cookie in place, so an editor that has stayed
       open past the credential's lifetime never has to be reloaded. */
    if(data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).length===3&&data.type==='no996-openfilm:renew-session'&&data.version===1&&typeof data.ticket==='string'&&/^[A-Za-z0-9_-]{43}$/.test(data.ticket)){
      const answer=ok=>{try{parent.postMessage({type:'no996-openfilm:renewed',version:1,ok:ok},'*')}catch(e){}};
      fetch('/__dsh/session',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({ticket:data.ticket})})
        .then(function(r){answer(r.ok)})
        .catch(function(){answer(false)});
    }
    if(data&&typeof data==='object'&&data.type==='no996-openfilm:layout'&&data.version===1){
      const h=globalThis.openfilmHost;
      if(h&&h.panel){
        if(data.side==='left'||data.side==='right'){try{h.panel.setPlacement({side:data.side,libraryDock:'left'})}catch(e){}}
        if(typeof data.width==='number'&&isFinite(data.width)){try{h.panel.setWidth(Math.max(240,Math.min(800,data.width)),true)}catch(e){}}
      }
    }
  });
  (${installStudioNavigation.toString()})({win:window,parentOrigin,targetOrigin,desktop:${desktop},reportProject:report});
  report(true);
})();
</script>${officialShell && officialPage ? shellUiInjection() : ''}${theme.injection(themeSurfaceFor(url.pathname, officialShell))}${styleLab}${devHead}`;
    value = value.replace(/<head(?:\s[^>]*)?>/i, match => match + host);
    if (value.includes('__no996Diag')) diag.injected += 1;
    else diag.refusals += 1;
    return value;
  }
  const projectRoot = /^[/]api[/]projects[/]([A-Za-z0-9_-]{6,40})$/;
  function titled(project) {
    const title = typeof project?.id === 'string' ? projectTitles?.get(project.id)?.title : undefined;
    return title ? { ...project, name: title } : project;
  }
  function projectTitleResponse(req, res, id) {
    const traceId = traceIdFrom(req, 'http');
    const reply = (status, value) => {
      if (!res.destroyed && !res.writableEnded) res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
        'x-content-type-options': 'nosniff', 'x-no996-trace-id': traceId,
      }).end(JSON.stringify(value));
    };
    if (req.headers.origin !== editorOrigin || !isSameFetchSite(req) ||
        !/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) return fail(res);
    void (async () => {
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 4096) { reply(413, { code: 'title-invalid', error: '项目名称太长' }); return; }
          chunks.push(chunk);
        }
        let value;
        try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
        catch { return reply(400, { code: 'title-invalid', error: '请输入有效的项目名称' }); }
        const title = typeof value?.name === 'string' ? value.name.trim() : '';
        if (!title || title.length > 120 || /[\x00-\x1f\x7f]/.test(title)) return reply(400, { code: 'title-invalid', error: '项目名称须为 1 至 120 个字符，且不能含控制字符' });
        if (await authorizeOfficialProject?.(req, id) !== true) return fail(res);
        const loaded = await studioCall('GET', '/api/projects');
        const project = loaded.status === 200 && Array.isArray(loaded.value?.projects)
          ? loaded.value.projects.find(item => item?.id === id && !item.missing) : undefined;
        if (!project || typeof project.path !== 'string') return fail(res, 404);
        if (closed || res.destroyed || res.writableEnded) return;
        // Keep this response within the same credential/origin rules as the forwarder.
        const result = rewriteOrigins(JSON.stringify({ project: { ...project, name: title } }));
        if ([key, encodeURIComponent(key), Buffer.from(key).toString('base64'), editorUpstream.origin, filmUpstream.origin, ...(pluginUpstream ? [pluginUpstream.origin] : [])].some(value => result.includes(value))) return fail(res, 502);
        const saved = projectTitles.setProjectTitle(id, title);
        if (!saved?.ok) {
          recordDiag?.warn({ layer: 'studio-upstream', traceId, projectId: id, code: 'PROJECT_TITLE_WRITE_FAILED', summary: '项目名称未保存，项目文件夹和会话未更改' });
          return reply(503, { code: 'title-write-failed', error: '没能保存项目名称，原名称、文件和对话都保留了。请稍后重试。' });
        }
        reply(200, JSON.parse(result));
      } catch {
        reply(503, { code: 'title-unavailable', error: '暂时无法保存项目名称，项目文件和对话未更改。请稍后重试。' });
      }
    })();
  }
  function forward(req, res, film) {
    const refuse = (code) => {
      if (!film && req.method === 'GET' && ['iframe', 'document'].includes(req.headers['sec-fetch-dest'])) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(`无法打开不加班剪辑台 (${code})。请刷新 DSH 后重试。\nUnable to open No996 Studio (${code}). Refresh DSH and retry.`);
      }
      return fail(res);
    };
    // Only navigations, so the log answers "what did the browser actually ask
    // for, and did it still carry the session" without recording every asset.
    const dest = req.headers['sec-fetch-dest'];
    if (!film && req.method === 'GET' && (dest === 'document' || dest === 'iframe')) {
      say.info('nav', { route: req.url.split('?')[0].slice(0, 60), dest, authed: Boolean(req.headers.cookie && req.headers.cookie.includes(cookieName)) });
    }
    const rejection = rejectionReason(req, film);
    if (rejection) return refuse(rejection);
    if (!film && !authenticated(req)) return refuse('OF_SESSION_REQUIRED');
    let url;
    try {
      if (!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) return fail(res);
      url = new URL(req.url, 'http://proxy.invalid');
      let path = decodeURIComponent(url.pathname);
      if (path.includes('\\') || path.split('/').some((part) => part === '.' || part === '..')) return fail(res);
      // No aliases or trailing slashes for key-bearing open endpoints.
      path = path.replace(/\/+$/, '') || '/';
      if (film && !/^\/p\/[A-Za-z0-9_-]+(?:\/|$)/.test(path)) return fail(res);
      if (!film && (path === '/open' || path === '/api/open' || path.startsWith('/open/') || path.startsWith('/api/open/'))) return fail(res);
      if (url.searchParams.has('key') || (desktop && (url.searchParams.has('ticket') || path === '/__dsh' || path.startsWith('/__dsh/')))) return fail(res);
      const rename = !film && projectTitles && req.method === 'PATCH' ? projectRoot.exec(path) : null;
      if (rename) return projectTitleResponse(req, res, rename[1]);
      if (CANVAS_PAUSED && isCanvasWriteRequest(req.method, path)) {
        res.writeHead(403, { ...RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(canvasPausedPayload()));
        return;
      }
    } catch { return fail(res, 400); }
    const target = film ? filmUpstream : editorUpstream;
    const headers = { host: target.host, 'x-studio-key': key, 'accept-encoding': 'identity' };
    for (const [name, value] of Object.entries(req.headers)) if (SAFE_HEADERS.has(name) && value !== undefined) headers[name] = value;
    if (req.headers.origin) headers.origin = film && req.headers.origin === filmOrigin ? filmUpstream.origin : editorUpstream.origin;
    // Record only the initial metadata/read routes, never the URL query, response
    // body, project path, request credentials or assets. A browser close alone
    // cannot tell us whether a deadline or a project switch ended the request.
    const projectRead = !film && req.method === 'GET' ? projectRoot.exec(url.pathname) : null;
    const readTrace = projectRead ? traceIdFrom(req, 'project') : '';
    const readStarted = performance.now();
    let readStatus = null;
    let upstreamHeadersMs = null;
    let recordedRead = false;
    const settleRead = (outcome) => {
      if (!projectRead || recordedRead) return;
      recordedRead = true;
      const durationMs = Math.round(performance.now() - readStarted);
      if (outcome === 'complete' && durationMs < 1500 && res.statusCode < 400) return;
      const cancelled = outcome === 'cancelled';
      recordDiag?.record({
        level: cancelled || (outcome === 'complete' && res.statusCode < 400) ? 'warn' : 'error',
        layer: 'studio-upstream', traceId: readTrace, projectId: projectRead[1], channel: 'project:read',
        code: cancelled ? 'PROJECT_READ_CANCELLED' : outcome === 'transport' ? 'PROJECT_READ_TRANSPORT' : res.statusCode >= 400 ? 'PROJECT_READ_FAILED' : 'PROJECT_READ_SLOW',
        httpStatus: outcome === 'complete' ? res.statusCode : readStatus, durationMs,
        detail: { phase: outcome === 'complete' ? 'complete' : upstreamHeadersMs === null ? 'before-headers' : 'response-body', upstreamHeadersMs },
      });
    };
    const remote = request({ hostname: '127.0.0.1', port: target.port, method: req.method, path: req.url, headers }, (up) => {
      if (projectRead) { readStatus = up.statusCode; upstreamHeadersMs = Math.round(performance.now() - readStarted); }
      up.on('error', (error) => {
        if (!res.destroyed) settleRead('transport');
        say.error('upstream-error', { path: (() => { try { return new URL(req.url, 'http://x').pathname; } catch { return '?'; } })(), message: String(error?.code || error?.message || error) });
        if (!res.destroyed && !res.writableEnded) fail(res, 502);
      });
      const status = up.statusCode || 502;
      if ((status >= 300 && status < 400 && status !== 304) ||
          (status !== 304 && up.headers['content-encoding'] && up.headers['content-encoding'] !== 'identity')) {
        up.resume(); return fail(res, 502);
      }
      const out = {};
      for (const [name, value] of Object.entries(up.headers)) {
        if (RESPONSE_HEADERS.has(name) && typeof value === 'string') out[name] = value;
      }
      const forbidden = [key, encodeURIComponent(key), Buffer.from(key).toString('base64'), editorUpstream.origin, filmUpstream.origin, ...(pluginUpstream ? [pluginUpstream.origin] : [])];
      const headerText = JSON.stringify(out);
      if (forbidden.some((value) => headerText.includes(value))) { up.resume(); return fail(res, 502); }
      if (film) {
        // Echo a viewer/editor Origin so the public door can CORS-fetch film assets;
        // navigations without Origin keep the editor surface default.
        const reqOrigin = req.headers.origin;
        out['access-control-allow-origin'] = reqOrigin && isEditorLikeOrigin(reqOrigin) ? reqOrigin : filmEditorOrigin();
        out['x-content-type-options'] = 'nosniff';
      }
      if (projectRead) out['x-no996-trace-id'] = readTrace;
      out['cache-control'] = 'no-store';
      out['referrer-policy'] = 'no-referrer';
      const type = String(up.headers['content-type'] ?? '').toLowerCase();
      out['x-content-type-options'] = 'nosniff';
      if (!film && (type.startsWith('image/svg+xml') || (url.pathname.startsWith('/api/') && (type.startsWith('text/html') || type.startsWith('application/xhtml+xml'))))) {
        // User-provided SVG/HTML must not acquire the editor's API origin.
        out['content-security-policy'] = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
      } else if (!film && !relaxedEmbed && (type.startsWith('text/html') || type.startsWith('application/xhtml+xml'))) {
        out['content-security-policy'] = `frame-ancestors ${ancestorsFor(desktop ? webOrigin : web.origin)}`;
      }
      const text = /^(text\/|application\/(json|javascript|xml|x-javascript))/.test(type);
      const stream = !text && (status === 206 || /^(audio\/|video\/|image\/|application\/(?:octet-stream|zip|x-zip-compressed)(?:\s*;|$))/.test(type));
      const noBody = req.method === 'HEAD' || status === 304 || status === 204 || status === 205;
      const needles = forbidden.map((value) => Buffer.from(value));
      const containsForbidden = (body) => needles.some((needle) => body.includes(needle));
      res.once('close', () => { if (!res.writableEnded) up.destroy(); });
      (async () => {
        try {
          if (noBody) {
            // HEAD describes the selected representation; rewritten text has no known length.
            if (req.method === 'HEAD' && status !== 304 && !text && /^\d+$/.test(String(up.headers['content-length'] ?? ''))) {
              out['content-length'] = up.headers['content-length'];
            }
            up.resume();
            res.writeHead(status, out);
            res.end();
            return;
          }
          if (text && status === 206) { up.resume(); return fail(res, 502); }
          if (stream) {
            if (/^\d+$/.test(String(up.headers['content-length'] ?? ''))) out['content-length'] = up.headers['content-length'];
            const tailLength = Math.max(...needles.map((needle) => needle.length)) - 1;
            let tail = Buffer.alloc(0);
            let started = false;
            const write = async (data) => {
              if (!data.length) return;
              if (res.destroyed) throw new Error('Client disconnected');
              if (!started) { res.writeHead(status, out); started = true; }
              if (!res.write(data)) await new Promise((resolve, reject) => {
                const done = () => { res.off('close', closed); resolve(); };
                const closed = () => { res.off('drain', done); reject(new Error('Client disconnected')); };
                res.once('drain', done);
                res.once('close', closed);
              });
            };
            for await (const chunk of up) {
              const data = Buffer.concat([tail, chunk]);
              if (containsForbidden(data)) { up.destroy(); return fail(res, 502); }
              const safeLength = Math.max(0, data.length - tailLength);
              await write(data.subarray(0, safeLength));
              tail = data.subarray(safeLength);
            }
            await write(tail);
            if (!started) res.writeHead(status, out);
            res.end();
            return;
          }
          const chunks = [];
          let length = 0;
          for await (const chunk of up) {
            length += chunk.length;
            if (length > MAX_RESPONSE) { up.destroy(); return fail(res, 502); }
            chunks.push(chunk);
          }
          if (res.destroyed || res.writableEnded) return;
          let finalStatus = status;
          let body = Buffer.concat(chunks);
          if (text) {
            let value = body.toString('utf8');
            if (!Buffer.from(value).equals(body)) return fail(res, 502);
            value = rewriteOrigins(value);
            if (!film && projectTitles && status === 200 && type.includes('application/json')) {
              const path = decodeURIComponent(url.pathname).replace(/\/+$/, '');
              if ((path === '/api/projects' && req.method === 'GET') ||
                  (req.method === 'GET' && projectRoot.test(path)) ||
                  (req.method === 'POST' && /^[/]api[/]projects[/][A-Za-z0-9_-]{6,40}[/](opened|locate|folder)$/.test(path))) {
                try {
                  const data = JSON.parse(value);
                  if (Array.isArray(data?.projects)) value = JSON.stringify({ ...data, projects: data.projects.map(titled) });
                  else if (data?.project) value = JSON.stringify({ ...data, project: titled(data.project) });
                } catch { /* leave upstream validation to the original caller */ }
              }
            }
            // XXX surface: replace the curated vendor voice library with 不加班
            // clones + platform voices (see docs/XXX-no996-surface-and-voice.md).
            if (!film && rewriteLibraryVoices && req.method === 'GET' && url.pathname.replace(/\/+$/, '') === '/api/library/voices' && type.includes('application/json') && status === 200) {
              try {
                const payload = await rewriteLibraryVoices();
                if (payload && typeof payload === 'object' && Array.isArray(payload.voices)) {
                  value = JSON.stringify(payload);
                  finalStatus = 200;
                  out['content-type'] = 'application/json; charset=utf-8';
                }
              } catch {
                /* keep upstream body on bridge failure */
              }
            }
            if (status >= 500 && !film) {
              const reqTraceId = traceIdFrom(req, 'http');
              out['x-no996-trace-id'] = reqTraceId;
              recordFailure(req.method, url.pathname, status, value);
              say.warn('upstream-5xx', { method: req.method, path: url.pathname, status });
              recordDiag?.error({
                layer: 'studio-upstream',
                traceId: reqTraceId,
                code: `STUDIO_HTTP_${status}`,
                channel: `${req.method} ${url.pathname}`,
                httpStatus: status,
                location: 'src/studio/studio-proxy.mjs:forward',
                summary: `Studio 上游返回 HTTP ${status} (${url.pathname})`,
                detail: { method: req.method, path: url.pathname, responsePreview: value.slice(0, 600) },
              });
              const friendly = friendlyCommandFailure(value, url.pathname);
              if (friendly) {
                value = friendly.body;
                finalStatus = friendly.status;
                out['content-type'] = 'application/json; charset=utf-8';
              }
            }
            if (film && type.startsWith('text/html')) {
              value = value.replaceAll(`const EDITOR = ${JSON.stringify(editorUpstream.origin)};`, `const EDITOR = ${JSON.stringify(filmEditorOrigin())};`);
            } else if (!film && type.startsWith('text/html') && !url.pathname.startsWith('/api/')) {
              value = await rewriteEditorHtml(value, url, status);
            }
            body = Buffer.from(value);
            delete out.etag;
            delete out['last-modified'];
          }
          if (containsForbidden(body)) return fail(res, 502);
          out['content-length'] = String(body.length);
          res.writeHead(finalStatus, out);
          res.end(body);
        } catch {
          up.destroy();
          if (!res.destroyed && !res.writableEnded) fail(res, 502);
        }
      })();
    });
    remote.on('error', () => {
      if (res.destroyed || res.writableEnded) return;
      settleRead('transport');
      fail(res, 502);
    });
    req.on('error', () => remote.destroy());
    if (projectRead) res.once('finish', () => settleRead('complete'));
    res.on('close', () => { if (!res.writableEnded) { settleRead('cancelled'); remote.destroy(); } });
    req.pipe(remote);
  }
  // Lets the page notice that the injected overlay changed on disk, so a saved
  // shell-ui.js reaches a long-lived desktop window without reopening the panel.
  function shellVersion(req, res) {
    if (!officialShell || req.url !== '/__dsh/shell-version') return false;
    if (req.method !== 'GET' || !permitted(req, false) || !authenticated(req)) { fail(res); return true; }
    const body = JSON.stringify({ version: shellUiVersion() });
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-length': Buffer.byteLength(body) });
    res.end(body);
    return true;
  }
  // Pictures and products named in the transcript.
  //
  // The chat is a page on the editor origin, so a project-relative path there is
  // resolved by the browser against /projects/... (Studio does not serve it) and a
  // product link is offered to the system browser, where the same origin refuses it
  // without the panel session (OF_SESSION_REQUIRED). Both are Host capabilities, not
  // page ones: an image is read from a verified project, and a file is handed to the
  // operating system. Neither route accepts a path it did not validate.
  function projectFile(req, res) {
    if (typeof readProjectFile !== 'function') return false;
    let url;
    try { url = new URL(req.url, 'http://proxy.invalid'); } catch { return false; }
    if (url.pathname !== '/__dsh/project-file') return false;
    const projectId = url.searchParams.get('projectId');
    const relative = url.searchParams.get('path');
    if (typeof authorizeOfficialProject !== 'function' || !['GET', 'HEAD'].includes(req.method) ||
        !permitted(req, false) || !authenticated(req) ||
        (req.headers.origin !== undefined && req.headers.origin !== editorOrigin) ||
        (req.headers['sec-fetch-site'] !== undefined && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) ||
        url.searchParams.size !== 2 || typeof projectId !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(projectId) ||
        typeof relative !== 'string' || !relative || relative.length > 400) {
      fail(res); return true;
    }
    void (async () => {
      try {
        if (await authorizeOfficialProject(req, projectId) !== true) { fail(res); return; }
        const image = await readProjectFile({ projectId, path: relative });
        if (closed || res.destroyed || res.writableEnded) return;
        res.writeHead(200, {
          'content-type': image.type,
          'content-length': image.bytes.byteLength,
          'cache-control': 'private, max-age=60',
          'x-content-type-options': 'nosniff',
          // Even a picture is untrusted input: no scripts, no external loads.
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
          'referrer-policy': 'no-referrer',
        });
        res.end(req.method === 'HEAD' ? undefined : image.bytes);
      } catch {
        fail(res, 404);
      }
    })();
    return true;
  }
  function openFile(req, res) {
    const exportFolder = req.url === '/__dsh/export-folder';
    if (!exportFolder && req.url !== '/__dsh/open-file') return false;
    if (typeof (exportFolder ? revealExport : openProjectFile) !== 'function') return false;
    if (typeof authorizeOfficialProject !== 'function' || req.method !== 'POST' ||
        !permitted(req, false) || !authenticated(req) ||
        req.headers.origin !== editorOrigin || !isSameFetchSite(req) ||
        !/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) {
      fail(res); return true;
    }
    void (async () => {
      try {
        const chunks = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          // One project id and one path: anything larger is not this request.
          if (length > 4096) { fail(res, 413); req.destroy(); return; }
          chunks.push(chunk);
        }
        let value;
        try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return fail(res, 400); }
        const keys = value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value) : [];
        if (exportFolder) {
          if (keys.length !== 2 || typeof value.projectId !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(value.projectId) ||
              typeof value.exportId !== 'string' || !/^[a-f0-9]{12}$/.test(value.exportId)) return fail(res, 400);
          if (await authorizeOfficialProject(req, value.projectId) !== true) return fail(res);
          const { missing } = await revealExport({ projectId: value.projectId, exportId: value.exportId });
          return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ missing }));
        }
        if (!keys.includes('projectId') || !keys.includes('path') || keys.some(key => !['projectId', 'path', 'reveal'].includes(key)) ||
            typeof value.projectId !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(value.projectId) ||
            typeof value.path !== 'string' || !value.path || value.path.length > 400 ||
            (value.reveal !== undefined && typeof value.reveal !== 'boolean')) {
          return fail(res, 400);
        }
        if (await authorizeOfficialProject(req, value.projectId) !== true) { fail(res); return; }
        await openProjectFile({ projectId: value.projectId, path: value.path, reveal: value.reveal === true });
        if (!res.destroyed && !res.writableEnded) res.writeHead(204, { 'cache-control': 'no-store' }).end();
      } catch {
        if (!res.destroyed && !res.writableEnded) fail(res, 503);
      }
    })();
    return true;
  }
  let clientDiagWindowStart = Date.now();
  let clientDiagCount = 0;
  function clientDiag(req, res) {
    if (!officialShell || req.url !== '/__dsh/client-diag') return false;
    if (req.method !== 'POST' || !permitted(req, false) || !authenticated(req) ||
        req.headers.origin !== editorOrigin || !isSameFetchSite(req) ||
        !/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) {
      fail(res); return true;
    }
    const now = Date.now();
    if (now - clientDiagWindowStart > 60_000) {
      clientDiagWindowStart = now;
      clientDiagCount = 0;
    }
    if (clientDiagCount >= 60) { fail(res, 429); return true; }
    clientDiagCount += 1;
    void (async () => {
      try {
        const chunks = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          if (length > 8 * 1024) { fail(res, 413); req.destroy(); return; }
          chunks.push(chunk);
        }
        const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!value || typeof value !== 'object' || Array.isArray(value)) return fail(res, 400);
        recordDiag?.record({
          level: value.level === 'warn' || value.level === 'info' ? value.level : 'error',
          layer: typeof value.layer === 'string' ? value.layer : 'ui',
          traceId: typeof value.traceId === 'string' ? value.traceId : '',
          code: typeof value.code === 'string' ? value.code : 'UI_ERROR',
          channel: typeof value.channel === 'string' ? value.channel : '',
          httpStatus: Number.isInteger(value.httpStatus) ? value.httpStatus : null,
          durationMs: typeof value.durationMs === 'number' ? value.durationMs : null,
          projectId: typeof value.projectId === 'string' ? value.projectId : '',
          location: typeof value.location === 'string' ? value.location : '',
          summary: typeof value.summary === 'string' ? value.summary : '',
          detail: value.detail && typeof value.detail === 'object' ? value.detail : null,
        });
        if (!res.destroyed && !res.writableEnded) res.writeHead(204, { 'cache-control': 'no-store' }).end();
      } catch {
        if (!res.destroyed && !res.writableEnded) fail(res, 400);
      }
    })();
    return true;
  }
  // Fixed-channel official Chat RPC rides the existing authenticated editor
  // origin. No renderer-supplied path or upstream secret is accepted here.
  function officialBridge(req, res) {
    if (!officialShell || req.url !== '/__dsh/official-rpc') return false;
    const contentType = String(req.headers['content-type'] || '');
    // Each binary media type maps to one fixed action behind the same editor checks.
    const runtimeBody = contentType.toLowerCase() === 'application/vnd.no996.motion-runtime';
    const motionBody = runtimeBody || contentType.toLowerCase() === MOTION_UPLOAD_TYPE;
    const uploadChannel = runtimeBody ? 'runtime:character-create' : 'template:local-import-motion';
    const uploadLimit = runtimeBody ? 4 * 1024 * 1024 : LOCAL_MOTION_BYTES;
    // A browser session alone is not project authority. Until the Host can bind
    // this request to a trusted project scope, reject all project Chat RPCs.
    if (typeof officialRpc !== 'function' || typeof authorizeOfficialProject !== 'function' || req.method !== 'POST' || !permitted(req, false) || !authenticated(req) ||
        req.headers.origin !== editorOrigin || !isSameFetchSite(req) ||
        (!motionBody && !/^application\/json(?:\s*;|$)/i.test(contentType))) {
      fail(res); return true;
    }
    // Bound aggregate buffered request data before reading a body; limiting
    // each request alone still allows many concurrent 9 MiB allocations.
    // Named rather than silent: a burst that trips this must be recognizable in
    // the log, not look like a general Studio failure. Archiving a session starts
    // several reads at once, which is what surfaced this cap.
    if (officialRequests >= 6) { say.warn('official-rpc-busy', { inFlight: officialRequests }); fail(res, 503); return true; }
    if (motionBody && motionUploadInFlight) {
      res.writeHead(409, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
      res.end('MOTION_IMPORT_BUSY');
      return true;
    }
    if (motionBody && Number(req.headers['content-length']) > uploadLimit) { fail(res, 413); return true; }
    officialRequests += 1;
    if (motionBody) motionUploadInFlight = true;
    // Which channel a failure belongs to: set from the fixed binary route or parsed JSON.
    let pendingChannel = motionBody ? uploadChannel : '';
    let pendingPayload = null;
    const traceId = traceIdFrom(req, 'rpc');
    const startedAt = Date.now();
    void (async () => {
      try {
        const chunks = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          if (length > (motionBody ? uploadLimit : 9 * 1024 * 1024)) { fail(res, 413); req.destroy(); return; }
          chunks.push(chunk);
        }
        const bytes = Buffer.concat(chunks, length);
        const value = motionBody ? { channel: uploadChannel, payload: { bytes } } : JSON.parse(bytes.toString('utf8'));
        if (!value || typeof value !== 'object' || Array.isArray(value) ||
            Object.keys(value).length !== 2 || typeof value.channel !== 'string' || !Object.hasOwn(value, 'payload')) return fail(res, 400);
        // These fixed channels do not access project data; they still require
        // the editor's authenticated origin, cookie and same-site checks above.
        // `client:log` is here too: it is a page-side diagnostic line about this
        // page itself, it carries no project id, and gating it on a project made
        // the page's own logging fail with an empty 403 body.
        pendingChannel = value.channel;
        pendingPayload = value.payload;
        // Auth is Host-held session state for this editor window — no project scope.
        if (value.channel === 'runtime:character-create' && !runtimeBody) return fail(res, 400);
        const needsProject = value.channel !== 'runtime:character-create' && value.channel !== 'template:list' && value.channel !== 'template:create'
          && value.channel !== 'template:assets-list' && value.channel !== 'template:assets-create'
          && value.channel !== 'template:create-spoken' && value.channel !== 'project:create-blank' && value.channel !== 'runtime:demo-create'
          && value.channel !== 'client:version'
          && value.channel !== 'prefs:get' && value.channel !== 'prefs:set'
          && !BRAND_SETTINGS_CHANNELS.includes(value.channel)
          && !(RECIPE_RPC_CHANNELS.includes(value.channel) && !['template:recipe-preview', 'template:recipe-slots', 'template:recipe-save'].includes(value.channel))
          && value.channel !== 'environment:check' && value.channel !== 'environment:fallback-prompt'
          && value.channel !== 'client:log'
          // Worker-owned editing navigation. These fixed channels need no
          // existing project: the worker validates the project id inside its
          // own native-Workspace catalog (and the list channel carries none).
          && value.channel !== 'editing:workspaces' && value.channel !== 'editing:project-prefs' && value.channel !== 'editing:delete-project'
          && value.channel !== 'diag:list' && value.channel !== 'diag:export' && value.channel !== 'diag:clear' && value.channel !== 'diag:prefs'
          // Evidence about a drag this page is handling: no project, no data.
          && value.channel !== 'probe:drag'
          && value.channel !== 'auth:status' && value.channel !== 'auth:logout' && value.channel !== 'auth:action'
          && value.channel !== 'account:balance' && value.channel !== 'account:overview'
          && value.channel !== 'account:traces' && value.channel !== 'account:pricing'
          && value.channel !== 'auth:remember-get' && value.channel !== 'auth:remember-set' && value.channel !== 'auth:remember-clear'
          // First-run wizard: no project exists yet, and the ASR routes are
          // install/status only. Gating them on a project made the wizard's
          // checks fail with an empty 403.
          && value.channel !== 'system:check' && value.channel !== 'system:install'
          && !['components:check', 'components:status', 'components:assets-install', 'components:assets-cancel'].includes(value.channel)
          && value.channel !== 'asr:status' && value.channel !== 'asr:install' && value.channel !== 'asr:cancel'
          && value.channel !== 'asr:choice-get' && value.channel !== 'asr:choice-set'
          && value.channel !== 'dictation:transcribe'
          && value.channel !== 'search:status' && value.channel !== 'search:choice-set'
          && value.channel !== 'models:list' && value.channel !== 'models:preview'
          && value.channel !== 'models:install' && value.channel !== 'models:cancel'
          && value.channel !== 'models:remove' && value.channel !== 'models:import-local'
          && value.channel !== 'models:pre-migrate';
        if (needsProject && await authorizeOfficialProject(req, value.payload?.projectId) !== true) return fail(res);
        const result = await officialRpc(value.channel, value.payload, { traceId, proxy });
        if (closed || res.destroyed || res.writableEnded) return;
        const body = Buffer.from(JSON.stringify(result));
        if (body.length > 9 * 1024 * 1024) return fail(res, 502);
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-no996-trace-id': traceId, 'content-length': body.length });
        res.end(body);
      } catch (error) {
        // Never forward arbitrary exception text: providers and filesystem errors
        // may contain credentials or private paths. The turn reason is emitted
        // only when it is one of the explicitly recognized fixed values.
        const code = typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{2,40}$/.test(error.code) ? error.code : 'OFFICIAL_RPC_FAILED';
        // A fixed sentence per known failure, so the bubble says what to do
        // instead of only "503". Constants only: the message never carries the
        // exception text, a path or a provider's words.
        const hint = AGENT_HINTS[code];
        const match = code === 'OFFICIAL_AGENT_TURN_FAILED' && typeof error?.message === 'string'
          ? /^Turn ended without completion \((aborted|blocked|error|max-tokens|interrupted|forked|unknown)\)$/.exec(error.message) : null;
        // Which channel failed, so a 503 in the page names the culprit instead of
        // pointing at the endpoint. Only a channel-shaped name is ever logged.
        const channel = /^[a-z][a-z0-9:._-]{1,48}$/.test(String(pendingChannel)) ? String(pendingChannel) : 'unknown';
        const recipeValidation = ['template:recipe-save', 'template:recipe-slots'].includes(channel) && ['RECIPE_TOO_MANY_SLOTS', 'RECIPE_PREVIEW_STALE', 'RECIPE_KIND'].includes(code);
        const coverConflict = channel === 'cover:authorize-draft' && ['OFFICIAL_CHAT_COVER_CONTEXT_CHANGED', 'OFFICIAL_CHAT_COVER_SESSION_UNAVAILABLE'].includes(code);
        const motionInput = (channel === 'runtime:character-create' || channel === 'template:local-import-motion' || channel === 'template:market-install') && code.startsWith('MOTION_');
        const status = code === 'OFFICIAL_AGENT_BUSY' || code === 'OFFICIAL_AGENT_PROJECT_FOLDER_CHANGED' || coverConflict ? 409
          : channel === 'agent:mode-set' && code === 'OFFICIAL_AGENT_INPUT' ? 400
          : channel === 'agent:mode-set' && code === 'OFFICIAL_CHAT_ARCHIVED' ? 409
          : motionInput && code === 'MOTION_PACKAGE_TOO_LARGE' ? 413 : motionInput || recipeValidation ? 422 : 503;
        say.warn('official-rpc-failed', { channel, code });
        recordDiag?.error({
          layer: error?.diag?.layer || 'rpc',
          traceId,
          code,
          channel,
          httpStatus: status,
          durationMs: Date.now() - startedAt,
          projectId: typeof pendingPayload?.projectId === 'string' ? pendingPayload.projectId : '',
          conversation: typeof pendingPayload?.conversation === 'string' ? pendingPayload.conversation : '',
          location: typeof error?.diag?.location === 'string' ? error.diag.location : `src/studio/studio-proxy.mjs:officialBridge(${channel})`,
          summary: `${hint || code} (${channel})`,
          detail: {
            ...(error?.diag && typeof error.diag === 'object' ? error.diag : {}),
            reason: String(error?.diag?.reason || error?.message || code).slice(0, 400),
            payloadKeys: pendingPayload && typeof pendingPayload === 'object' ? Object.keys(pendingPayload).slice(0, 16) : [],
          },
        });
        if (!res.destroyed && !res.writableEnded) {
          // A busy conversation is a state conflict, not a server fault: a 409 keeps
          // the global red bar away and lets the page ask which turn is running.
          res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-no996-trace-id': traceId, 'x-no996-error-code': code });
          res.end(match ? `${code}: ${match[1]} (${channel})` : hint ? `${code}: ${hint} (${channel})` : `${code} (${channel})`);
        }
      } finally {
        if (motionBody) motionUploadInFlight = false;
        officialRequests -= 1;
      }
    })();
    return true;
  }
  // Binary files chosen by the user go through the existing Studio import
  // endpoint, not an unrestricted Host filesystem write. A trusted project
  // scope is required independently of the renderer-provided project ID. This
  // gate does not yet restrict Studio's general /api/projects routes: the
  // official shell must remain disabled until that boundary is also addressed.
  function officialUpload(req, res) {
    let url;
    try { url = new URL(req.url, 'http://proxy.invalid'); } catch { return false; }
    if (!officialShell || url.pathname !== '/__dsh/official-upload') return false;
    const values = [...url.searchParams.keys()];
    const projectId = url.searchParams.get('projectId');
    const name = url.searchParams.get('name');
    const size = Number(req.headers['content-length']);
    if (typeof authorizeOfficialProject !== 'function' || req.method !== 'PUT' || !permitted(req, false) || !authenticated(req) ||
        req.headers.origin !== editorOrigin || !isSameFetchSite(req) ||
        String(req.headers['content-type'] || '').toLowerCase() !== 'application/octet-stream' ||
        values.length !== 2 || new Set(values).size !== 2 || !values.includes('projectId') || !values.includes('name') ||
        typeof projectId !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(projectId) ||
        typeof name !== 'string' || !name || name.length > 200 || name.startsWith('.') || /[\\/\\\\<>:\"|?*\\x00-\\x1f\\x7f]/.test(name) || /[. ]$/.test(name) ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\\.|$)/i.test(name) ||
        !Number.isSafeInteger(size) || size < 1) { fail(res); return true; }
    if (size > 256 * 1024 * 1024) { fail(res, 413); return true; }
    if (officialRequests >= 4) { fail(res, 503); return true; }
    officialRequests += 1;
    let remote;
    let released = false;
    const release = () => { if (!released) { released = true; officialRequests -= 1; } };
    res.once('close', () => { if (remote && !res.writableEnded) remote.destroy(); release(); });
    void (async () => {
      try {
        if (await authorizeOfficialProject(req, projectId) !== true || closed || res.destroyed) return fail(res);
        const target = `/api/projects/${encodeURIComponent(projectId)}/files?path=${encodeURIComponent(`assets/upload/${name}`)}`;
        remote = request({ hostname: editorUpstream.hostname, port: editorUpstream.port, method: 'PUT', path: target,
          headers: { host: editorUpstream.host, 'x-studio-key': key, 'content-type': 'application/octet-stream', 'content-length': size, 'accept-encoding': 'identity', origin: editorUpstream.origin } }, up => {
          void (async () => {
            try {
              if (up.statusCode !== 200) { up.resume(); return fail(res, 502); }
              let length = 0;
              const chunks = [];
              for await (const chunk of up) { length += chunk.length; if (length > 65536) { up.destroy(); return fail(res, 502); } chunks.push(chunk); }
              const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
              const path = result?.path;
              if (typeof path !== 'string' || !path.startsWith('assets/upload/') || path.includes('\\\\') || path.split('/').some(part => !part || part === '.' || part === '..') || path.includes(key)) return fail(res, 502);
              // Studio commits the file before probing. A failed probe is not a
              // rollback: it may even have reused a pre-existing user file.
              if (result.unreadable) { res.writeHead(422, { 'cache-control': 'no-store' }); res.end(); return; }
              const body = Buffer.from(JSON.stringify({ path }));
              if (!res.destroyed && !res.writableEnded) { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-length': body.length }); res.end(body); }
            } catch { if (!res.destroyed && !res.writableEnded) fail(res, 502); }
          })();
        });
        remote.on('error', () => { if (!res.destroyed && !res.writableEnded) fail(res, 502); });
        let received = 0;
        req.on('data', chunk => { received += chunk.length; if (received > size) { remote.destroy(); req.destroy(); } });
        req.on('aborted', () => remote.destroy());
        req.on('error', () => remote.destroy());
        req.pipe(remote);
      } catch { if (!res.destroyed && !res.writableEnded) fail(res, 503); }
    })();
    return true;
  }
  // Server-sent events for one authorized project. The DSH page cannot reach the
  // editor origin's cookie, so this rides the same authenticated proxy origin
  // as the RPC instead of exposing the Studio port.
  function officialEvents(req, res) {
    let url;
    try { url = new URL(req.url, 'http://proxy.invalid'); } catch { return false; }
    if (!officialShell || url.pathname !== '/__dsh/official-events') return false;
    const projectId = url.searchParams.get('projectId');
    // One optional resume cursor: the last sequence the page applied. Anything else
    // in the query is still refused, so this cannot become a general-purpose route.
    const afterSeq = url.searchParams.get('afterSeq');
    const resume = afterSeq === null || /^\d{1,12}$/.test(afterSeq);
    if (typeof attachOfficialEvents !== 'function' || req.method !== 'GET' || !permitted(req, false) || !authenticated(req) ||
        (req.headers.origin !== undefined && req.headers.origin !== editorOrigin) || !isSameFetchSite(req) ||
        url.searchParams.size > 2 || !resume || typeof projectId !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(projectId)) {
      fail(res); return true;
    }
    void (async () => {
      try {
        if (await authorizeOfficialProject(req, projectId) !== true || closed || res.destroyed) { fail(res); return; }
        await attachOfficialEvents({ projectId, res, req });
      } catch { if (!res.destroyed && !res.headersSent) fail(res, 503); else if (!res.destroyed) res.end(); }
    })();
    return true;
  }
  function voiceProviders(req, res) {
    if (!voiceSettings) return false;
    let url;
    try { url = new URL(req.url, 'http://proxy.invalid'); } catch { return false; }
    const isState = url.pathname === '/api/providers' && req.method === 'GET';
    const isChoice = url.pathname === '/api/providers/no996-voice-choice' && req.method === 'PUT';
    if (!isState && !isChoice) return false;
    if (!permitted(req, false) || !authenticated(req)) { fail(res); return true; }
    if (isState && ![...url.searchParams.keys()].every(key => key === 'no996VoiceRefresh')) { fail(res, 400); return true; }
    void (async () => {
      try {
        if (closed || res.destroyed || res.writableEnded) return;
        const callStudio = (method, path, body) => studioCall(method, path, body);
        if (isState) {
          const force = url.searchParams.get('no996VoiceRefresh') === '1';
          const reply = await voiceSettings.state(callStudio, { force });
          if (closed || res.destroyed || res.writableEnded) return;
          const body = Buffer.from(JSON.stringify(reply.value ?? { error: 'unavailable' }));
          res.writeHead(reply.status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': body.length });
          res.end(body);
          return;
        }
        const chunks = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          if (length > 32 * 1024) { fail(res, 413); req.destroy(); return; }
          chunks.push(chunk);
        }
        let input;
        try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail(res, 400); return; }
        const reply = await voiceSettings.choose(input, callStudio);
        if (closed || res.destroyed || res.writableEnded) return;
        const body = Buffer.from(JSON.stringify(reply.value ?? { error: 'unavailable' }));
        res.writeHead(reply.status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': body.length });
        res.end(body);
      } catch {
        if (!res.destroyed && !res.headersSent) fail(res, 503);
        else if (!res.destroyed) res.end();
      }
    })();
    return true;
  }
  function reconciledStorage(req, res) {
    if (!modelCatalog || req.method !== 'GET') return false;
    let url;
    try { url = new URL(req.url, 'http://proxy.invalid'); } catch { return false; }
    if (url.pathname.replace(/\/+$/, '') !== '/api/storage') return false;
    if (!permitted(req, false) || !authenticated(req)) { fail(res); return true; }
    void (async () => {
      try {
        const reply = await studioCall('GET', '/api/storage');
        if (closed || res.destroyed || res.writableEnded) return;
        if (reply.status !== 200 || !reply.value || typeof reply.value !== 'object') {
          const body = Buffer.from(JSON.stringify(reply.value ?? { error: 'unavailable' }));
          res.writeHead(reply.status || 502, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': body.length });
          res.end(body);
          return;
        }
        const reconciled = await modelCatalog.reconcileStorage(reply.value);
        if (closed || res.destroyed || res.writableEnded) return;
        const body = Buffer.from(JSON.stringify(reconciled));
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-length': body.length });
        res.end(body);
      } catch {
        if (!res.destroyed && !res.writableEnded) fail(res, 502);
      }
    })();
    return true;
  }
  const VISION_SPLIT_NAMES = new Set(VISION_WEIGHTS.map(w => w.id));
  function filmVision(req, res) {
    if (!visionPack) return false;
    let url;
    try { url = new URL(req.url, 'http://proxy.invalid'); } catch { return false; }
    const path = decodeURIComponent(url.pathname).replace(/\/+$/, '');
    const m = /^\/p\/[A-Za-z0-9_-]+\/__film\/vision\/([^/?#]+)$/.exec(path);
    if (!m) return false;
    const asset = m[1];
    if (asset !== 'models.json' && !VISION_SPLIT_NAMES.has(asset)) return false;
    const rejection = rejectionReason(req, true);
    if (rejection) { fail(res); return true; }
    const reqOrigin = req.headers.origin;
    const cors = {
      'access-control-allow-origin': reqOrigin && isEditorLikeOrigin(reqOrigin) ? reqOrigin : filmEditorOrigin(),
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    };
    void (async () => {
      let lease = null;
      try {
        if (asset === 'models.json') {
          const packStatus = await visionPack.status();
          const byId = Object.fromEntries((packStatus.capabilities || []).map(w => [w.id, w]));
          const map = {};
          for (const w of VISION_WEIGHTS) {
            const st = byId[w.id];
            map[w.id] = {
              bytes: w.bytes,
              sha256: w.sha256,
              ready: Boolean(st?.weightsPresent),
              state: st?.weightsPresent ? 'ready' : (packStatus.installing ? 'downloading' : 'missing'),
            };
          }
          const body = Buffer.from(JSON.stringify(map));
          if (closed || res.destroyed || res.writableEnded) return;
          res.writeHead(200, { ...cors, 'content-type': 'application/json; charset=utf-8', 'content-length': body.length });
          res.end(req.method === 'HEAD' ? undefined : body);
          return;
        }
        let resolved;
        try {
          resolved = await visionPack.resolveAsset(asset);
        } catch (error) {
          const body = Buffer.from(JSON.stringify({
            error: String(error?.message || 'VISION_MODEL_NOT_INSTALLED'),
            code: error?.code || 'VISION_MODEL_NOT_INSTALLED',
            model: asset,
          }));
          if (!res.destroyed && !res.writableEnded) {
            res.writeHead(503, { ...cors, 'content-type': 'application/json; charset=utf-8', 'content-length': body.length });
            res.end(req.method === 'HEAD' ? undefined : body);
          }
          return;
        }
        lease = visionPack.acquireLease?.(asset) || null;
        const info = await stat(resolved.path);
        const releaseLease = () => {
          if (typeof lease === 'function') {
            try { lease(); } catch { /* ignore */ }
            lease = null;
          }
        };
        if (closed || res.destroyed || res.writableEnded) { releaseLease(); return; }
        res.writeHead(200, { ...cors, 'content-type': 'application/octet-stream', 'content-length': info.size });
        if (req.method === 'HEAD') { res.end(); releaseLease(); return; }
        const stream = createReadStream(resolved.path);
        const done = () => {
          visionPack.markLoaded?.(asset);
          releaseLease();
        };
        res.once('close', () => { stream.destroy(); releaseLease(); });
        stream.on('error', () => { releaseLease(); if (!res.destroyed && !res.writableEnded) fail(res, 502); });
        stream.on('end', done);
        stream.pipe(res);
      } catch {
        if (typeof lease === 'function') {
          try { lease(); } catch { /* ignore */ }
          lease = null;
        }
        if (!res.destroyed && !res.writableEnded) fail(res, 503);
      }
    })();
    return true;
  }

/** no996: the brand endpoint the shell's settings page calls; served here, not forwarded upstream. */
function brandPayload() {
  const { brand, ...rest } = getBrand();
  return { ...rest, brand, overridden: brandOverridden() };
}

function readBrandBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { reject(new Error('BRAND_TOO_LARGE')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new Error('BRAND_JSON')); }
    });
    req.on('error', reject);
  });
}

/** true when it answered; false lets the normal forward run. */
async function serveBrand(req, res) {
  if ((req.url || '').split('?')[0] !== '/api/no996-openfilm/brand' || req.method !== 'POST') return false;
  res.setHeader('cache-control', 'no-store');
  let body;
  try { body = await readBrandBody(req); } catch (error) {
    res.writeHead(error.message === 'BRAND_TOO_LARGE' ? 413 : 400).end(JSON.stringify({ code: error.message }));
    return true;
  }
  const action = typeof body?.action === 'string' ? body.action : '';
  try {
    if (action === 'save') saveBrandOverride(body.edit ?? {});
    else if (action === 'reset') clearBrandOverride();
    else if (action !== 'snapshot') { res.writeHead(400).end(JSON.stringify({ code: 'BRAND_ACTION' })); return true; }
  } catch (error) {
    res.writeHead(400).end(JSON.stringify({ code: String(error?.code || 'BRAND_INVALID'), message: String(error?.message || error) }));
    return true;
  }
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(brandPayload()));
  return true;
}

  /**
   * P0′：壳页面就在这个源上，插件的 /api/no996-openfilm/* 也该在这里应答。
   * 只放行这一组固定前缀，且必须通过编辑器会话校验（与 official-rpc 同一道闸），
   * 不新增信任边界——代理本来就已经认证了这个浏览器。
   */
  function pluginApiHandler(req) {
    const path = (req.url || '').split('?')[0];
    if (!path.startsWith('/api/no996-openfilm/')) return undefined;
    const table = typeof pluginApi === 'function' ? pluginApi() : pluginApi;
    return table && Object.hasOwn(table, path) && typeof table[path] === 'function' ? table[path] : undefined;
  }

  async function servePluginApi(req, res, handler) {
    if (!permitted(req, false) || !authenticated(req) || !isSameFetchSite(req)) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('PLUGIN_ROUTE_DENIED');
      return true;
    }
    try {
      await handler(req, res);
    } catch (error) {
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
      if (!res.writableEnded) res.end(JSON.stringify({ code: 'PLUGIN_ROUTE_FAILED', message: String(error?.message ?? error).slice(0, 200) }));
    }
  }

  const editor = createServer((req, res) => {
    const pluginHandler = pluginApiHandler(req);
    if (pluginHandler) {
      void servePluginApi(req, res, pluginHandler);
      return;
    }
    if ((req.url || '').split('?')[0] === '/api/no996-openfilm/brand' && req.method === 'POST') {
      void serveBrand(req, res).catch(() => { if (!res.headersSent) res.writeHead(500).end(); });
      return;
    }
    // A project folder is often also a DSH workspace (the project's own
    // conversation). Its watcher keeps Windows from moving the folder to the
    // Recycle Bin, so stop that conversation before Studio tries. Only an
    // authenticated, permitted request may have that side effect. The forward
    // happens either way: a missing registry must not block a delete.
    const deleting = typeof beforeProjectDelete === 'function' && req.method === 'DELETE'
      ? /^\/api\/projects\/([A-Za-z0-9_-]{6,40})\/?$/.exec(req.url || '')
      : null;
    if (deleting && authenticated(req) && permitted(req, false)) {
      Promise.resolve().then(() => beforeProjectDelete(deleting[1])).catch(() => {}).then(() => {
        if (!res.writableEnded && !res.destroyed) forward(req, res, false);
      });
      return;
    }
    const devContext = {
      editorOrigin,
      filmOrigin,
      webOrigin,
      desktop,
      permitted: (r) => permitted(r, false),
      authenticated,
      rewriteHtml: (html, url, status) => rewriteEditorHtml(html, url, status),
      forbiddenNeedles: [key, encodeURIComponent(key), Buffer.from(key).toString('base64'), editorUpstream.origin, filmUpstream.origin],
      ancestors: relaxedEmbed ? '' : ancestorsFor(desktop ? webOrigin : web.origin),
      fail,
    };
    if (typeof activeDevHooks?.handleHttp === 'function') {
      const handled = activeDevHooks.handleHttp(req, res, devContext);
      if (handled) return;
    }
    if (!officialEvents(req, res) && !reconciledStorage(req, res) && !voiceProviders(req, res) && !officialUpload(req, res) && !clientDiag(req, res) && !shellVersion(req, res) && !projectFile(req, res) && !openFile(req, res) && !officialBridge(req, res) && !desktopBridge(req, res)) forward(req, res, false);
  });
  const plugin = (pluginUpstream || workerSurface) && createPluginSurfaceProxy(pluginUpstream || workerSurface, () => ({
    editor: editorOrigin, surface: closed ? null : pluginOrigin, upstreamEditor: editorUpstream.origin, viewers,
  }), (method, lane, status) => {
    say.warn('plugin-surface-http', { method, lane, status });
  });
  const film = createServer((req, res) => { if (!filmVision(req, res)) forward(req, res, true); });
  film.on('upgrade', (_req, socket) => socket.destroy());
  editor.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    let parsed;
    try { parsed = new URL(req.url, editorOrigin); } catch { return socket.destroy(); }
    if (typeof activeDevHooks?.handleUpgrade === 'function') {
      const upgraded = activeDevHooks.handleUpgrade(req, socket, head, {
        parsed,
        editorOrigin,
        desktop,
        permitted: (r) => permitted(r, false),
        authenticated,
      });
      if (upgraded) return;
    }
    const global = parsed.pathname === '/api/events';
    const project = /^\/api\/projects\/[^/]+\/events$/.test(parsed.pathname);
    if (!permitted(req, false) || req.headers.origin !== editorOrigin || (!global && !project) ||
        parsed.searchParams.has('key') || (desktop && parsed.searchParams.has('ticket')) || parsed.origin !== editorOrigin || req.headers['sec-websocket-version'] !== '13' ||
        typeof req.headers['sec-websocket-key'] !== 'string' || !/^[A-Za-z0-9+/]{22}==$/.test(req.headers['sec-websocket-key']) ||
        String(req.headers.upgrade).toLowerCase() !== 'websocket') return socket.destroy();
    if (!authenticated(req)) return socket.destroy();
    const nonce = randomBytes(16).toString('base64');
    const expectedAccept = createHash('sha1').update(nonce + WS_GUID).digest('base64');
    const remote = request({ hostname: editorUpstream.hostname, port: editorUpstream.port, path: req.url,
      headers: { host: editorUpstream.host, connection: 'Upgrade', upgrade: 'websocket',
        'sec-websocket-version': '13', 'sec-websocket-key': nonce, 'x-studio-key': key, origin: editorUpstream.origin } });
    sockets.add(socket);
    let peer;
    const recheck = setInterval(() => { if (!authenticated(req)) close(); }, 30_000);
    recheck.unref();
    const close = () => { clearInterval(recheck); sockets.delete(socket); socket.destroy(); peer?.destroy(); remote.destroy(); };
    socket.once('close', close);
    remote.on('error', close);
    remote.on('response', (response) => { response.resume(); close(); });
    remote.on('upgrade', (response, upstreamSocket, upstreamHead) => {
      peer = upstreamSocket;
      peer.on('error', close);
      peer.once('close', close);
      if (!authenticated(req) || response.headers['sec-websocket-accept'] !== expectedAccept || response.headers['sec-websocket-extensions']) return close();
      const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + WS_GUID).digest('base64');
      socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
      const clientFrames = frames(socket, true, (opcode, data) => {
        if (!authenticated(req)) return close();
        if (opcode !== 1 || !global) return close();
        try {
          const value = JSON.parse(data.toString('utf8'));
          if (!value || Object.keys(value).length !== 1 || typeof value.visible !== 'boolean') return close();
          peer.write(wsFrame(1, Buffer.from(JSON.stringify({ visible: value.visible })), true));
        } catch { close(); }
      }, close);
      const serverFrames = frames(peer, false, (opcode, data) => {
        if (!authenticated(req) || opcode !== 1) return close();
        try {
          const value = JSON.parse(data.toString('utf8'));
          if (!value || Array.isArray(value) || typeof value.type !== 'string') return close();
          let text = rewriteOrigins(JSON.stringify(value));
          if (text.includes(key) || text.includes(editorUpstream.origin) || text.includes(filmUpstream.origin)) return close();
          socket.write(wsFrame(1, Buffer.from(text), false));
        } catch { close(); }
      }, close);
      if (head.length) clientFrames(head);
      if (upstreamHead.length) serverFrames(upstreamHead);
    });
    remote.end();
  });
  const startupTrace = `bind-${randomBytes(4).toString('hex')}`;
  const reportBind = detail => {
    const recoverable = detail.recovery !== 'none';
    const code = recoverable ? 'STUDIO_PROXY_LISTEN_RETRY' : 'STUDIO_PROXY_LISTEN_FAILED';
    say.warn('studio-proxy-listen', { traceId: startupTrace, code, ...detail });
    recordDiag?.record({ level: recoverable ? 'warn' : 'error', layer: 'host', traceId: startupTrace, code,
      channel: 'studio:listen', summary: 'Studio proxy listener failed', detail });
  };
  const bind = (server, listener, host, port) => bindStudioListener(server, { listener, host, port, desktop, report: reportBind });
  try {
    // Browser mode must retain the DSH hostname for its host-only cookie.
    const preferredPort = Number.isInteger(listenPort) && listenPort >= 0 && listenPort < 65536
      ? listenPort
      : Number(process.env.NO996_OPENFILM_EDITOR_PORT || 47822);
    const boundEditor = await bind(editor, 'editor', desktop ? '127.0.0.2' : '127.0.0.1', preferredPort);
    const editorHost = desktop ? boundEditor.host : web.hostname;
    const filmHost = editorHost === 'localhost' ? '127.0.0.1' : 'localhost';
    // Host-only cookies ignore ports. Keep the desktop fallback session separate
    // from the browser proxy even when both use 127.0.0.1.
    if (desktop && editorHost === '127.0.0.1') cookieName += `_${boundEditor.port}`;
    editorOrigin = `http://${editorHost}:${boundEditor.port}`;
    filmOrigin = `http://${filmHost}:${(await bind(film, 'film', '127.0.0.1')).port}`;
    if (plugin) pluginOrigin = `http://${filmHost}:${(await bind(plugin, 'plugin', '127.0.0.1')).port}`;
  } catch (error) {
    await Promise.all([shutdown(editor), shutdown(film), ...(plugin ? [shutdown(plugin)] : [])]);
    throw Object.assign(error, { traceId: startupTrace });
  }
  // Two Studio calls the template installer needs. They stay inside this module
  // so the Studio key never leaves it.
  function studioCall(method, path, body) {
    return new Promise((resolve, reject) => {
      const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
      const signal = AbortSignal.timeout(15_000);
      const req = request({ hostname: editorUpstream.hostname, port: editorUpstream.port, method, path, signal,
        headers: { host: editorUpstream.host, 'x-studio-key': key, 'accept-encoding': 'identity', origin: editorUpstream.origin,
          ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}) } }, (reply) => {
        const chunks = [];
        let size = 0;
        reply.on('data', chunk => {
          size += chunk.length;
          if (size > 4 * 1024 * 1024) {
            reject(Object.assign(new Error('Studio project response too large'), { upstreamStatus: reply.statusCode }));
            reply.destroy();
          } else chunks.push(chunk);
        });
        reply.on('error', error => reject(Object.assign(new Error('Studio response interrupted'), {
          code: signal.aborted ? 'ETIMEDOUT' : studioSystemCode(error), upstreamStatus: reply.statusCode,
        })));
        reply.on('end', () => {
          let value;
          try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { value = undefined; }
          resolve({ status: reply.statusCode, value });
        });
      });
      req.on('error', error => reject(Object.assign(new Error('Studio request failed'), {
        code: signal.aborted ? 'ETIMEDOUT' : studioSystemCode(error),
      })));
      if (payload) req.write(payload);
      req.end();
    });
  }

  proxy = Object.freeze({
    editorOrigin,
    filmOrigin,
    diagnostics: () => ({ ...diag, mode: officialShell ? 'official' : 'dsh' }),
    async listProjects() {
      const reply = await studioCall('GET', '/api/projects');
      const items = Array.isArray(reply.value) ? reply.value : reply.value?.projects;
      if (reply.status !== 200 || !Array.isArray(items)) throw Object.assign(new Error('Studio project list unavailable'), { upstreamStatus: reply.status });
      return items.map(project => ({ id: String(project.id), path: String(project.path), ...(project.missing ? { missing: true } : {}), ...(projectTitles ? { name: titled(project).name } : {}), ...(project.offSidebar === true ? { offSidebar: true } : {}) }));
    },
    async createProject(projectPath) {
      if (typeof projectPath !== 'string' || !projectPath) throw new Error('A project path is required');
      // Opening a folder as a project (projects.mjs openProject): the folder is
      // made when missing, a film.html already there is never touched, and the
      // project joins the library list. The reply is unwrapped leniently so a
      // ({project} | project) shape both work.
      const reply = await studioCall('POST', '/api/projects', { path: projectPath });
      if (reply.status !== 200) throw Object.assign(new Error('Studio refused the project'), { upstreamStatus: reply.status });
      const project = reply.value?.project ?? reply.value;
      const id = project?.id ?? project?.projectId;
      if (typeof id !== 'string' || !id) throw new Error('Studio returned no project id');
      return { id, path: typeof project.path === 'string' ? project.path : projectPath };
    },
    issueTicket() {
      const ticket = this.mintTicket();
      if (!ticket) return null;
      return { url: `${editorOrigin}/__dsh/open#${ticket}`, expiresIn: Math.round(ticketLifetime / 1000) };
    },
    /**
     * A one-time grant for opening (or renewing) the frame's own session. Renewal
     * mints the same shape; the difference is only that the frame already holds a
     * session, so the redemption extends it instead of minting a second one.
     */
    mintTicket() {
      prune(tickets);
      if (closed || tickets.size >= maxCredentials) return null;
      const ticket = randomBytes(32).toString('base64url');
      tickets.set(ticket, Date.now() + ticketLifetime);
      say.info('ticket-minted', { desktop, pending: tickets.size });
      return ticket;
    },
    bootstrapData() {
      if (desktop) {
        const ticket = this.mintTicket();
        if (!ticket) return null;
        return {
          editorOrigin, ticket,
          sessionExpiresIn: Math.round(sessionLifetime / 1000),
          mode: officialShell ? 'official' : 'dsh', webOrigin,
        };
      }
      return { editorOrigin, ...(pluginOrigin ? { pluginOrigin } : {}), mode: officialShell ? 'official' : 'dsh', webOrigin };
    },
    /** Renewal for a frame that is already open; never opens a second session. */
    renewalData() {
      if (!desktop) return null;
      const ticket = this.mintTicket();
      if (!ticket) return null;
      return { ticket, sessionExpiresIn: Math.round(sessionLifetime / 1000) };
    },
    bootstrap(res) {
      if (closed) return fail(res);
      const data = this.bootstrapData();
      if (!data) return fail(res, 503);
      const body = JSON.stringify({ ...data, diagnostics: diag });
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-length': Buffer.byteLength(body) });
      res.end(body);
    },
    async close() {
      closed = true;
      tickets.clear();
      sessions.clear();
      for (const socket of sockets) socket.destroy();
      sockets.clear();
      await Promise.all([shutdown(editor), shutdown(film), ...(plugin ? [shutdown(plugin)] : [])]);
    },
  });
  return proxy;
}
