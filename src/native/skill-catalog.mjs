/**
 * Unified skill catalog for No996 Editor (PR 4).
 *
 * Separates three sources cleanly:
 * - `builtin`: bundled 4 film skills (cached index, no repeated full reads)
 * - `openfilm-project` / `openfilm-mine`: OpenFilm skills via `openfilm/skills`
 * - `local`: local creation library skills (`local-*`)
 *
 * Never exposes absolute filesystem paths in public catalog rows.
 * Computes content revision digests and enforces 4-item / 32k / 64k limits.
 */
import { createHash } from 'node:crypto';
import { bundledFilmSkills } from './openfilm-skills.mjs';

export const MAX_SELECTED_SKILLS = 4;
export const MAX_SINGLE_SKILL_CHARS = 32_000;
export const MAX_TOTAL_SKILL_CHARS = 64_000;

function sha12(text) {
  return createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex').slice(0, 12);
}

function makeError(code, message) {
  return Object.assign(new Error(message || code), { code });
}

export function createSkillCatalog({
  builtin = bundledFilmSkills,
  openfilm = () => import('openfilm/skills'),
  localProvider = async () => [],
  ttlMs = 15_000,
  onTrace,
} = {}) {
  let builtinCache = null;
  const scopeCache = new Map(); // scopeKey -> { at, entries, locators, complete }
  const inflight = new Map();

  function getBuiltinEntries() {
    if (!builtinCache) {
      builtinCache = builtin().map((skill) => {
        const body = `Skill folder: ${skill.resourceBase?.path ?? ''}\n${skill.content}`;
        const revision = `rev-${sha12(body)}`;
        return {
          meta: Object.freeze({
            id: `dsh-${skill.name}`,
            title: skill.name,
            name: skill.name,
            source: 'builtin',
            kind: 'skill',
            description: skill.description || skill.name,
            revision,
            availability: 'available',
            invocation: { userInvocable: true, modelInvocable: true },
          }),
          load: async () => body,
        };
      });
    }
    return builtinCache;
  }

  function scopeKeyOf(scope = {}) {
    return `${scope.projectId || 'none'}::${scope.projectPath || ''}`;
  }

  async function buildScopeEntries(scope = {}, signal) {
    const entries = [];
    const locators = new Map();
    let complete = true;

    // 1. Builtin (always isolated from external failures)
    for (const item of getBuiltinEntries()) {
      entries.push(item.meta);
      locators.set(item.meta.id, item);
    }

    // 2. OpenFilm project & mine skills
    if (scope.projectPath && !signal?.aborted) {
      try {
        const lib = await openfilm();
        const offered = lib?.offeredSkills?.({ project: scope.projectPath });
        const usable = Array.isArray(offered?.usable) ? offered.usable : [];
        for (const skill of usable) {
          if (skill.source !== 'mine' && skill.source !== 'project') continue;
          const id = `of-${createHash('sha256').update(String(skill.uid || skill.name)).digest('hex').slice(0, 24)}`;
          const source = skill.source === 'project' ? 'openfilm-project' : 'openfilm-mine';
          const metaFingerprint = `meta-${sha12(`${skill.uid}|${skill.name}|${skill.description || ''}|${skill.mtimeMs || ''}`)}`;
          const meta = Object.freeze({
            id,
            title: skill.name,
            name: skill.name,
            source,
            kind: 'skill',
            description: skill.description || skill.name,
            revision: metaFingerprint,
            availability: 'available',
            invocation: {
              userInvocable: true,
              modelInvocable: scope.allowAutoExternal === true,
            },
          });
          entries.push(meta);
          locators.set(id, {
            meta,
            load: async () => {
              const raw = await Promise.resolve(lib.skillText(skill));
              return typeof raw === 'string' ? raw : '';
            },
          });
        }
      } catch {
        complete = false;
      }
    }

    // 3. Local creation library skills (kept separate as `local`)
    if (!signal?.aborted) {
      try {
        const locals = await localProvider(scope.projectId);
        for (const item of Array.isArray(locals) ? locals : []) {
          if (!item?.id || typeof item.load !== 'function') continue;
          const revision = item.revision || `loc-${sha12(`${item.id}|${item.name}|${item.updatedAt || ''}`)}`;
          const meta = Object.freeze({
            id: item.id,
            title: item.name || item.id,
            name: item.name || item.id,
            source: 'local',
            kind: item.kind === 'prompt' ? 'prompt' : 'skill',
            description: item.description || item.name || '',
            revision,
            projectDefault: item.projectDefault === true,
            availability: item.disabled ? 'disabled' : 'available',
            invocation: {
              userInvocable: !item.disabled,
              modelInvocable: !item.disabled && item.allowAuto === true && item.kind !== 'prompt',
            },
          });
          entries.push(meta);
          locators.set(item.id, { meta, load: item.load });
        }
      } catch {
        complete = false;
      }
    }

    return { entries, locators, complete, at: Date.now() };
  }

  async function loadScope(scope = {}, signal) {
    const key = scopeKeyOf(scope);
    const cached = scopeCache.get(key);
    if (cached && cached.complete && Date.now() - cached.at < ttlMs) {
      return { ...cached, cacheHit: true };
    }
    let pending = inflight.get(key);
    if (!pending) {
      pending = buildScopeEntries(scope, signal).finally(() => {
        if (inflight.get(key) === pending) inflight.delete(key);
      });
      inflight.set(key, pending);
    }
    const built = await pending;
    // Never cache an incomplete scan as an empty/clean directory.
    if (built.complete) scopeCache.set(key, built);
    return { ...built, cacheHit: false };
  }

  async function list(scope = {}, signal) {
    const { entries, complete, cacheHit } = await loadScope(scope, signal);
    onTrace?.('SKILL_RESOLVED', {
      source: 'catalog',
      invocation: 'list',
      resultCode: complete ? 'OK' : 'PARTIAL',
      count: entries.length,
      cacheHit,
    });
    return { items: entries, complete };
  }

  async function resolve(refs = [], scope = {}, signal) {
    if (!Array.isArray(refs) || refs.length > MAX_SELECTED_SKILLS) {
      throw makeError('OFFICIAL_SKILL_UNAVAILABLE', 'Too many skills selected');
    }
    const { locators, cacheHit } = await loadScope(scope, signal);
    const normalizedRefs = refs.map((ref) => (typeof ref === 'string' ? { id: ref } : ref));
    const seen = new Set();
    const pages = [];
    let totalChars = 0;
    let totalBytes = 0;

    for (const ref of normalizedRefs) {
      if (!ref || typeof ref.id !== 'string' || !/^(dsh|of|local)-[a-zA-Z0-9_-]{1,100}$/.test(ref.id)) {
        throw makeError('OFFICIAL_SKILL_UNAVAILABLE', 'Invalid skill reference');
      }
      if (seen.has(ref.id)) continue;
      seen.add(ref.id);

      const entry = locators.get(ref.id);
      if (!entry || entry.meta.availability !== 'available') {
        throw makeError('OFFICIAL_SKILL_UNAVAILABLE', '技能已停用、不可用或发生变化，请重新选择');
      }
      if (typeof ref.revision === 'string' && ref.revision && ref.revision !== entry.meta.revision) {
        throw makeError('OFFICIAL_SKILL_CHANGED', `${entry.meta.title} 内容已更新，请重新选择`);
      }

      const body = await entry.load();
      if (typeof body !== 'string' || !body.trim() || body.length > MAX_SINGLE_SKILL_CHARS) {
        throw makeError('OFFICIAL_SKILL_UNAVAILABLE', '技能内容为空或超过长度上限');
      }
      totalChars += body.length;
      totalBytes += Buffer.byteLength(body, 'utf8');
      if (totalChars > MAX_TOTAL_SKILL_CHARS) {
        throw makeError('OFFICIAL_SKILL_UNAVAILABLE', '所选技能总长度超过上限，请减少选择项');
      }

      const label = entry.meta.projectDefault && !normalizedRefs.some((r) => r.id === ref.id)
        ? 'Project default creative prompt'
        : 'User-selected skill or prompt';
      pages.push({
        id: entry.meta.id,
        title: entry.meta.title,
        source: entry.meta.source,
        revision: `rev-${sha12(body)}`,
        body,
        rendered: `${label}: ${entry.meta.title} [${entry.meta.id}]\n${body}`,
      });
    }

    onTrace?.('SKILL_RESOLVED', {
      source: 'resolve',
      invocation: 'manual',
      resultCode: 'OK',
      count: pages.length,
      sizeBucket: totalBytes < 4096 ? 'small' : totalBytes < 32768 ? 'medium' : 'large',
      cacheHit,
    });

    return { pages, totalChars, totalBytes };
  }

  function invalidate(scope, _reason = 'manual') {
    if (!scope) {
      scopeCache.clear();
      builtinCache = null;
      return;
    }
    scopeCache.delete(scopeKeyOf(scope));
  }

  return Object.freeze({
    list,
    resolve,
    invalidate,
    loadScope,
  });
}
