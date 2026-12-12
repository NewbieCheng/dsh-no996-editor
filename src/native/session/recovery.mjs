import { readFile, realpath } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isAbsolute } from 'node:path';

// Only the old native registry is evidence of ownership. Neither a matching
// directory alone nor an ACP transcript can establish a native association.
export function createBindingRecovery({ file, projects, gateway, bindings, archive, changed }) {
  let pending;
  async function scan() {
    let data;
    try { data = JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return { candidates: [], groups: [], missingFile: true }; throw error; }
    if (data?.version !== 2 || !data.projects || typeof data.projects !== 'object' || Array.isArray(data.projects)) throw new Error('Invalid legacy index');
    const [library, summaries] = await Promise.all([projects(), gateway.summaries()]);
    const paths = new Map();
    const canonical = path => {
      if (typeof path !== 'string' || !isAbsolute(path)) return null;
      if (!paths.has(path)) paths.set(path, realpath(path).catch(() => null));
      return paths.get(path);
    };
    const old = new Map();
    for (const [projectId, record] of Object.entries(data.projects)) {
      for (const [key, id] of Object.entries(record?.sessions ?? {})) {
        if (!old.has(id)) old.set(id, new Map());
        const owners = old.get(id);
        owners.set(projectId, Boolean(owners.get(projectId) || record.children?.[key] || key.startsWith('work-')));
      }
    }
    const existing = bindings.all();
    const groups = new Map(), candidates = [];
    for (const [id, owners] of old) {
      const [projectId, child] = owners.entries().next().value;
      const matches = library.filter(item => item.id === projectId && !item.missing);
      const project = matches.length === 1 ? matches[0] : null;
      const group = groups.get(projectId) ?? { name: project?.name || projectId, ready: 0, archived: 0, conflict: 0, missing: 0, bound: 0, unavailable: 0 };
      groups.set(projectId, group);
      const item = summaries.get(id);
      const bound = existing.filter(row => row.sessionId === id);
      if (owners.size !== 1 || bound.some(row => row.projectId !== projectId)) { group.conflict++; continue; }
      if (bound.length) { group.bound++; continue; }
      if (child || item?.origin === 'subagent' || item?.formatStatus === 'migration-required' || typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) { group.unavailable++; continue; }
      const cwd = await canonical(project?.path);
      if (!cwd || !item) { group.missing++; continue; }
      const previous = data.projects[projectId].cwd;
      if (await canonical(item.cwd) !== cwd || (previous && await canonical(previous) !== cwd) || bindings.hasExactSession(projectId, id)) { group.conflict++; continue; }
      const status = archive.state(id);
      if (status !== 'live' && status !== 'archived') { group.unavailable++; continue; }
      if (status === 'archived') group.archived++;
      group.ready++;
      candidates.push({ projectId, sessionId: id, cwd, status });
    }
    return { candidates, groups: [...groups.values()] };
  }
  return async function recover(token) {
    const { candidates, groups, missingFile } = await scan();
    const signature = JSON.stringify(candidates);
    if (token === undefined) {
      pending = { token: randomUUID(), signature, expires: Date.now() + 300000 };
      return { token: pending.token, groups, missingFile, count: candidates.length };
    }
    if (!pending || token !== pending.token || Date.now() > pending.expires || signature !== pending.signature || !candidates.length) return { stale: true };
    pending = undefined;
    bindings.restoreVerified(candidates);
    for (const id of new Set(candidates.map(row => row.projectId))) changed(id, 'restored');
    return { restored: candidates.length };
  };
}
