import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

const VERSION = 1;
const MAX_SELECTED = 32;
const ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;
const fail = (code, message) => Object.assign(new Error(message), { code });
const snapshot = value => Object.freeze({
  version: VERSION,
  revision: value.revision,
  enabled: value.enabled,
  selectedIds: Object.freeze([...value.selectedIds]),
});

function validateStored(value) {
  if (!value || value.version !== VERSION || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
      typeof value.enabled !== 'boolean' || !Array.isArray(value.selectedIds) || value.selectedIds.length > MAX_SELECTED ||
      value.selectedIds.some(id => typeof id !== 'string' || !ID.test(id)) ||
      new Set(value.selectedIds).size !== value.selectedIds.length ||
      (value.enabled !== (value.selectedIds.length > 0))) {
    throw fail('EXTENSIONS_STORE_INVALID', '第三方接入设置无法读取，原文件未更改。');
  }
  return snapshot(value);
}

/** Host-owned preferences, independent from creation-capabilities v1. */
export function createAgentExtensionSettings(file, { allowed = async () => false } = {}) {
  if (typeof file !== 'string' || !file || typeof allowed !== 'function') throw new TypeError('file and allowed are required');
  let value;
  let mutations = Promise.resolve();
  async function get() {
    if (value) return value;
    let data;
    try { data = JSON.parse(await readFile(file, 'utf8')); }
    catch (error) {
      if (error?.code === 'ENOENT') return value ??= snapshot({ revision: 0, enabled: false, selectedIds: [] });
      throw fail('EXTENSIONS_STORE_INVALID', '第三方接入设置无法读取，原文件未更改。');
    }
    return value ??= validateStored(data);
  }
  function set(input) {
    const operation = mutations.then(async () => {
      const current = await get();
      if (!input || typeof input !== 'object' || Array.isArray(input) ||
          Object.keys(input).some(key => !['expectedRevision', 'enabled', 'selectedIds'].includes(key)) ||
          !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 ||
          typeof input.enabled !== 'boolean' || !Array.isArray(input.selectedIds) || input.selectedIds.length > MAX_SELECTED ||
          input.selectedIds.some(id => typeof id !== 'string' || !ID.test(id)) ||
          new Set(input.selectedIds).size !== input.selectedIds.length ||
          (input.enabled && input.selectedIds.length === 0)) {
        throw fail('EXTENSIONS_INPUT', '第三方接入设置无效。');
      }
      if (input.expectedRevision !== current.revision) throw fail('EXTENSIONS_CONFLICT', '设置已变更，请重新读取。');
      if (current.revision === Number.MAX_SAFE_INTEGER) throw fail('EXTENSIONS_STORE_INVALID', '设置修订号超出范围。');
      const selectedIds = input.enabled ? [...input.selectedIds] : [];
      for (const id of selectedIds) {
        if (!await allowed(id)) throw fail('EXTENSIONS_UNAVAILABLE', '所选项目不可用或未经验证。');
      }
      const next = snapshot({ revision: current.revision + 1, enabled: input.enabled, selectedIds });
      await mkdir(dirname(file), { recursive: true });
      const temporary = `${file}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
        await rename(temporary, file);
      } catch (error) {
        await unlink(temporary).catch(() => {});
        throw error;
      }
      value = next;
      return next;
    });
    mutations = operation.catch(() => {});
    return operation;
  }
  return Object.freeze({ get, set });
}
