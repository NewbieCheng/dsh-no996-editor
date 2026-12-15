/**
 * Preset-scoped DSH Skill Provider for external & local film skills (PR 4).
 *
 * Registered synchronously inside the `openfilm-video-editing` preset `apply()`,
 * never globally. Only surfaces model-invocable summaries for verified scopes;
 * never guesses a session from `cwd` alone.
 */
import { createHash } from 'node:crypto';

function safeKebabName(source, title, id) {
  const slug = String(title || id || 'skill')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'skill';
  const hash = createHash('sha256').update(String(id || title)).digest('hex').slice(0, 6);
  const prefix = source === 'local' ? 'no996-local' : 'no996-ext';
  return `${prefix}-${slug}-${hash}`;
}

export function registerFilmSkillProvider(ctx, { catalog, resolveVerifiedScope, onTrace } = {}) {
  if (typeof ctx?.skills?.registerProvider !== 'function') {
    return Object.freeze({
      ok: false,
      reason: 'PROVIDER_API_UNAVAILABLE',
      invalidate: () => {},
      dispose: () => {},
    });
  }
  if (!catalog || typeof catalog.loadScope !== 'function') {
    return Object.freeze({
      ok: false,
      reason: 'CATALOG_UNAVAILABLE',
      invalidate: () => {},
      dispose: () => {},
    });
  }

  let controlRef = null;
  let disposed = false;

  const disposeProvider = ctx.skills.registerProvider((control) => {
    controlRef = control;
    return {
      name: 'no996-film-external',
      async list({ cwd, signal } = {}) {
        if (disposed || signal?.aborted) return { candidates: [], complete: true };
        const scope = typeof resolveVerifiedScope === 'function'
          ? await resolveVerifiedScope(cwd, signal).catch(() => null)
          : null;
        if (!scope) {
          // Never guess project ownership from cwd alone; omit project-private skills.
          return { candidates: [], complete: true };
        }
        const { entries, complete, cacheHit } = await catalog.loadScope(scope, signal);
        const candidates = entries
          .filter((item) => item.source !== 'builtin' && item.availability === 'available' && item.invocation?.modelInvocable === true)
          .map((item) => ({
            provider: 'no996-film-external',
            source: item.source,
            name: safeKebabName(item.source, item.title, item.id),
            description: item.description,
            invocation: item.invocation,
            rank: item.source === 'openfilm-project' ? 20 : 10,
            locator: { id: item.id, revision: item.revision, projectId: scope.projectId || '' },
          }));
        onTrace?.('SKILL_RESOLVED', {
          source: 'provider',
          invocation: 'auto-list',
          resultCode: complete ? 'OK' : 'PARTIAL',
          count: candidates.length,
          cacheHit,
        });
        return { candidates, complete };
      },
      async get(candidate, { cwd, signal } = {}) {
        if (disposed || signal?.aborted || !candidate?.locator?.id) return undefined;
        const scope = typeof resolveVerifiedScope === 'function'
          ? await resolveVerifiedScope(cwd, signal).catch(() => null)
          : null;
        if (!scope) return undefined;
        try {
          const { pages } = await catalog.resolve(
            [{ id: candidate.locator.id, revision: candidate.locator.revision }],
            scope,
            signal,
          );
          const page = pages[0];
          if (!page) return undefined;
          return {
            name: candidate.name,
            description: candidate.description,
            content: page.body,
            source: page.source,
          };
        } catch {
          return undefined;
        }
      },
    };
  });

  return Object.freeze({
    ok: true,
    invalidate: () => {
      if (disposed) return;
      try { controlRef?.invalidate?.(); } catch { /* ignore */ }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      controlRef = null;
      try { disposeProvider?.(); } catch { /* ignore */ }
    },
  });
}
