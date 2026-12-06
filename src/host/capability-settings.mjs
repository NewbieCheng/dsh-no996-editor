import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { capabilityChoices, GROUPS } from './creation-capabilities.mjs';

/** Separate from wide Studio prefs: generic prefs clients cannot grant Agent permissions. */
export function createCapabilitySettings(file) {
  let value;
  let mutations = Promise.resolve();
  async function get() {
    if (value) return value;
    let raw;
    try { raw = JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { if (error?.code !== 'ENOENT') throw error; }
    if (raw && raw.version !== 1) throw new Error('Unsupported creation capability settings');
    return value ??= Object.freeze({ creationCapabilities: Object.freeze(capabilityChoices(raw?.groups)) });
  }
  function set(id, enabled) {
    if (!Object.hasOwn(GROUPS, id) || typeof enabled !== 'boolean') throw Object.assign(new Error('无效的创作能力设置。'), { code: 'CAPABILITY_INPUT' });
    const operation = mutations.then(async () => {
      const { creationCapabilities } = await get();
      const groups = { ...creationCapabilities, [id]: enabled };
      await mkdir(dirname(file), { recursive: true });
      const tmp = `${file}.${randomUUID()}.tmp`;
      await writeFile(tmp, `${JSON.stringify({ version: 1, groups }, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
      await rename(tmp, file);
      value = Object.freeze({ creationCapabilities: Object.freeze(groups) });
    });
    mutations = operation.catch(() => {});
    return operation;
  }
  return { get, set, current: () => value?.creationCapabilities };
}
