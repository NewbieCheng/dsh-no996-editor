import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const MAX_ENTRIES = 48;
const MAX_BODY = 16_000;
const MAX_INDEX_BYTES = 4 * 1024 * 1024;
const ID = /^[a-f0-9-]{36}$/;
const PROJECT_ID = /^[A-Za-z0-9_-]{6,40}$/;
const invalid = message => Object.assign(new Error(message), { code: 'CREATION_LIBRARY_INPUT' });
const missing = () => invalid('此条目不存在或已删除。请刷新后重试。');

function normalize(input, id) {
  const kind = input?.kind;
  if (kind !== 'skill' && kind !== 'prompt') throw invalid('请选择技能或创作提示词。');
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const body = typeof input.body === 'string' ? input.body.replace(/^\uFEFF/, '').trim() : '';
  const projectId = input.projectId ?? '';
  if (!title || title.length > 80 || /[\u0000-\u001f\u007f]/.test(title)) throw invalid('标题须为 1–80 个字符且不能换行。');
  if (!body || body.length > MAX_BODY || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(body)) throw invalid(`内容须为 1–${MAX_BODY} 个字符的文本。`);
  if (typeof projectId !== 'string' || (projectId && !PROJECT_ID.test(projectId))) throw invalid('请选择有效项目。');
  if (input.projectDefault === true && (kind !== 'prompt' || !projectId)) throw invalid('只有明确绑定到一个项目的提示词可以设为项目默认。');
  return { id, kind, title, body, projectId, enabled: input.enabled === true, projectDefault: input.projectDefault === true,
    // Only local text can be created today. A future source adapter must be deliberate.
    source: kind === 'skill' ? 'local-document' : 'user-text' };
}

export function createCreationLibrary(file) {
  let cache;
  let mutations = Promise.resolve();
  async function read() {
    if (cache) return cache;
    let parsed;
    try {
      if ((await stat(file)).size > MAX_INDEX_BYTES) throw new Error('Creation library index exceeds its limit');
      parsed = JSON.parse(await readFile(file, 'utf8'));
    } catch (error) { if (error?.code !== 'ENOENT') throw error; }
    if (parsed === undefined) return cache ??= [];
    if (parsed?.version !== 1 || !Array.isArray(parsed.entries) || parsed.entries.length > MAX_ENTRIES) throw new Error('Unsupported creation library index');
    const seen = new Set();
    const rows = parsed.entries.map(row => {
      if (!ID.test(row?.id ?? '') || seen.has(row.id)) throw new Error('Invalid creation library index');
      seen.add(row.id);
      return normalize(row, row.id);
    });
    return cache ??= rows;
  }
  function change(update) {
    const queued = mutations.then(async () => {
      const next = update(await read());
      const data = `${JSON.stringify({ version: 1, entries: next }, null, 2)}\n`;
      if (Buffer.byteLength(data) > MAX_INDEX_BYTES) throw invalid('本地创作库空间不足。');
      await mkdir(dirname(file), { recursive: true });
      const temp = `${file}.${randomUUID()}.tmp`;
      try {
        await writeFile(temp, data, { flag: 'wx', mode: 0o600 });
        await rename(temp, file);
      } finally { await rm(temp, { force: true }).catch(() => {}); }
      cache = next;
      return next.map(row => ({ ...row }));
    });
    mutations = queued.catch(() => {});
    return queued;
  }
  return {
    async list() { return (await read()).map(row => ({ ...row })); },
    save(input) {
      const creating = input?.id === undefined;
      const id = creating ? randomUUID() : input.id;
      if (typeof id !== 'string' || !ID.test(id)) throw missing();
      const next = normalize(input, id);
      return change(rows => {
        const previous = rows.find(row => row.id === id);
        if (!creating && (!previous || previous.kind !== next.kind)) throw missing();
        if (creating && rows.length >= MAX_ENTRIES) throw invalid('最多保存 48 条，请先整理本地创作库。');
        // One explicit project default avoids silent priority by insertion order.
        if (next.projectDefault && next.enabled && rows.some(row => row.id !== id && row.projectId === next.projectId && row.projectDefault && row.enabled)) {
          throw invalid('该项目已有启用的默认提示词，请先取消原默认项。');
        }
        return [...rows.filter(row => row.id !== id), next];
      });
    },
    remove(id) {
      if (typeof id !== 'string' || !ID.test(id)) throw missing();
      return change(rows => {
        if (!rows.some(row => row.id === id)) throw missing();
        return rows.filter(row => row.id !== id);
      });
    },
    async forProject(projectId) {
      if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) return [];
      return (await read()).filter(row => row.enabled && (!row.projectId || row.projectId === projectId)).map(row => ({
        id: `local-${createHash('sha256').update(JSON.stringify(row)).digest('hex').slice(0, 32)}`,
        name: `${row.kind === 'prompt' ? '提示词' : '技能'} · ${row.title}`,
        description: row.kind === 'prompt' ? '个人创作提示，仅作本轮参考' : '本地导入的纯文本技能',
        ...(row.projectDefault ? { projectDefault: true } : {}),
        load: () => row.body,
      }));
    },
  };
}
