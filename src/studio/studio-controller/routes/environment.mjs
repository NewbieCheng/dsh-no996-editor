import { isBrowserPeer } from '../browser-admission.mjs';
// Read-only inventory of the preset configuration and bundled film capabilities.
// This is not a model-step snapshot: Host-wide tools and skills may also be
// visible. Per-turn evidence must come from the actual request.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PERSONA, ROOT_MARKERS } from '../../../native/openfilm-persona.mjs';

const PROJECT_ID = /^[A-Za-z0-9_-]{6,40}$/;

/** `name:` + first `description:` line of a SKILL.md frontmatter block. */
function skillMeta(dir, file) {
  try {
    const text = readFileSync(join(dir, file, 'SKILL.md'), 'utf8');
    const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    const head = match ? match[1] : '';
    const name = (/^name:\s*(.+)$/m.exec(head)?.[1] ?? file).trim().replace(/^["']|["']$/g, '');
    const description = (/^description:\s*(.+)$/m.exec(head)?.[1] ?? '').trim().replace(/^["']|["']$/g, '');
    return { id: name, description: description.slice(0, 300) };
  } catch {
    return { id: file, description: '' };
  }
}

/**
 * @param {object} deps
 * @param {object} deps.ctx - Host context (connection admission + agentPresets roster)
 * @param {Function} deps.register - webServer route register
 * @param {Function} deps.track - disposer tracker
 * @param {string} deps.skillsDir - this package's bundled skills/ directory
 * @param {() => Array<{name?: string, description?: string}>} [deps.filmTools] - film tool catalog
 * @param {(path: string) => object} [deps.instructions] - per-project chain (same fn as diagnose)
 * @param {(projectId: string) => Promise<string|null>} [deps.projectPathOf] - project dir lookup
 * @param {(projectPath: string) => string[]} [deps.activeTemplatesOf] - active template ids
 */
export function createEnvironmentRoute({
  ctx,
  register,
  track,
  skillsDir,
  filmTools = () => [],
  instructions = null,
  projectPathOf = null,
  activeTemplatesOf = null,
  authStatus = null,
  wallet = null,
}) {
  const unregister = track(register({
    kind: 'exact', path: '/api/no996-openfilm/environment',
    async handler(req, res) {
      res.setHeader('cache-control', 'no-store');
      if (req.method !== 'GET') { res.writeHead(405, { allow: 'GET' }).end(); return; }
      const admission = ctx.connection.admit({ headers: req.headers });
      if ('rejection' in admission || !isBrowserPeer(ctx, req.headers, admission.peer)) { res.writeHead(403).end('{}'); return; }
      const projectId = (() => {
        try {
          const url = new URL(req.url, 'http://127.0.0.1');
          const value = url.searchParams.get('projectId');
          return typeof value === 'string' && PROJECT_ID.test(value) ? value : '';
        } catch { return ''; }
      })();
      // The sidebar preset: registered and healthy, or the row says why not.
      let preset = null;
      try {
        const registry = ctx.get?.('agentPresets');
        const roster = typeof registry?.list === 'function' ? await registry.list() : [];
        const found = roster.find(item => item?.id === 'openfilm-video-editing');
        preset = found
          ? { id: 'openfilm-video-editing', ok: !found.error && !found.failure, detail: String(found.error ?? found.failure ?? 'ok').slice(0, 200) }
          : { id: 'openfilm-video-editing', ok: false, detail: 'not registered' };
      } catch (error) { preset = { id: 'openfilm-video-editing', ok: false, detail: String(error?.message || error).slice(0, 200) }; }
      // Only enumerate this package's directory. The legacy `isolated` key is
      // retained for clients; it does not describe the Host's merged catalog.
      const skills = (() => {
        try {
          if (typeof skillsDir !== 'string' || !skillsDir || !existsSync(skillsDir)) return { root: 'skills/', isolated: [], error: 'skills-dir-missing' };
          const folders = readdirSync(skillsDir, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
          return { root: 'skills/', isolated: folders.map(folder => skillMeta(skillsDir, folder)), error: null };
        } catch (error) { return { root: 'skills/', isolated: [], error: String(error?.code ?? error?.message ?? error).slice(0, 80) }; }
      })();
      const tools = (() => {
        try {
          const list = typeof filmTools === 'function' ? filmTools() : [];
          return (Array.isArray(list) ? list : [])
            .filter(tool => tool && typeof tool.name === 'string')
            .map(tool => ({ name: tool.name, description: String(tool.description ?? '').slice(0, 200) }));
        } catch { return []; }
      })();
      // Per-project part: the instruction chain of that film folder, if named.
      const project = await (async () => {
        if (!projectId || !instructions || !projectPathOf) return null;
        try {
          const path = await projectPathOf(projectId);
          if (typeof path !== 'string' || !path) return { projectId, error: 'unknown-project' };
          const chain = instructions(path);
          let active = null;
          try { active = typeof activeTemplatesOf === 'function' ? await activeTemplatesOf(path) : null; } catch { active = null; }
          return { projectId, ...chain, activeTemplates: active };
        } catch (error) { return { projectId, error: String(error?.code ?? error?.message ?? error).slice(0, 120) }; }
      })();
      const web = (() => {
        try {
          const service = ctx.get?.('web');
          return { available: Boolean(service) };
        } catch { return { available: false }; }
      })();
      const workbenchAuth = await (async () => {
        if (typeof authStatus !== 'function') return null;
        try {
          const s = await authStatus();
          if (!s || typeof s !== 'object') return null;
          return {
            loggedIn: s.loggedIn === true,
            guest: s.guest === true,
            dev: s.dev === true,
            account: typeof s.account === 'string' ? s.account : '',
            displayName: typeof s.displayName === 'string' ? s.displayName : '',
          };
        } catch {
          return null;
        }
      })();
      // Cached wallet only: the settings page must not hit the network just to
      // render. A live refresh stays an explicit action in the studio.
      const walletView = await (async () => {
        if (typeof wallet !== 'function') return null;
        try { return await wallet(); } catch { return null; }
      })();
      const body = JSON.stringify({
        preset,
        web,
        ...(workbenchAuth ? { workbenchAuth } : {}),
        ...(walletView ? { wallet: walletView } : {}),
        // Preset configuration, not proof of the model's merged catalog.
        child: {
          persona: { bytes: Buffer.byteLength(PERSONA, 'utf8'), limit: 400, ok: Buffer.byteLength(PERSONA, 'utf8') <= 400 },
          instructions: { projectRootMarkers: ROOT_MARKERS, maxBytes: 65536 },
          skills: { includeDefaultRoots: false, customSkillDirs: ['<plugin>/skills'], extraSkillDirs: ['<project>/.agents/skills', '<project>/.dsh/skills'], globalProviders: 'not-measured' },
          prompt: { module: 'src/native/openfilm-prompt.mjs', mountedAs: 'openfilm-video-prompt' },
        },
        skills: { ...skills, scope: 'bundled-directory', modelCatalog: 'not-measured' },
        tools,
        project,
      });
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) }).end(body);
    },
  }));

  return { disposers: [unregister] };
}
