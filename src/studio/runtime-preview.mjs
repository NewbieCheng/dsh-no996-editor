import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

export const LIVE_CHANNELS = ['runtime:demo-create', 'runtime:read', 'runtime:edit'];
const sourceDuration = 12;
const idPattern = /^[A-Za-z0-9_-]{6,40}$/;
const title = z.string().trim().min(1).max(24).refine(value => [...value].length <= 6 && !/[\p{Cc}\p{Cf}]/u.test(value));
const speed = z.number().min(0.5).max(2);
const revision = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1);
const caption = z.object({ text: z.string().trim().min(1).max(60).refine(value => !/[\p{Cc}\p{Cf}]/u.test(value)), start: z.number().min(0), end: z.number().max(24) }).strict().refine(c => c.start < c.end);
const fields = z.object({ title, speed, caption: caption.nullable() }).strict();
const persisted = fields.extend({ kind: z.literal('no996-live-demo/1'), revision, previous: fields.nullable() }).strict();
const editInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('set_title'), revision, title }).strict(),
  z.object({ action: z.literal('set_playback_rate'), revision, speed }).strict(),
  z.object({ action: z.literal('set_caption'), revision, caption: caption.nullable() }).strict(),
  z.object({ action: z.literal('undo'), revision }).strict(),
]);
const fail = code => Object.assign(new Error(code), { code });
const initial = () => ({ kind: 'no996-live-demo/1', revision: 0, title: '文字实验室', speed: 1, caption: null, previous: null });
const snapshot = ({ previous, ...value }) => ({ ...value, duration: sourceDuration / value.speed, canUndo: previous !== null });

export function createRuntimePreview({ root, verifyProject, canWrite, onCommit }) {
  const pending = new Map();
  const fileFor = id => {
    if (typeof id !== 'string' || !idPattern.test(id)) throw fail('RUNTIME_PROJECT');
    return join(root, id + '.json');
  };
  async function load(id) {
    const file = fileFor(id);
    try { return persisted.parse(JSON.parse(await readFile(file, 'utf8'))); }
    catch (error) { if (error?.code === 'ENOENT') return null; throw fail('RUNTIME_STATE'); }
  }
  async function read(id) {
    await verifyProject(id);
    const state = await load(id);
    return state ? snapshot(state) : null;
  }
  async function initialize(id) {
    const file = fileFor(id);
    await verifyProject(id);
    await mkdir(root, { recursive: true });
    await writeFile(file, JSON.stringify(initial()), { flag: 'wx', mode: 0o600 });
    return snapshot(initial());
  }
  function edit(id, raw, assertBound = () => {}) {
    const file = fileFor(id);
    const parsed = editInput.safeParse(raw);
    if (!parsed.success) throw fail('RUNTIME_EDIT_INVALID');
    const operation = parsed.data;
    const task = (pending.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
      await verifyProject(id);
      await canWrite(id);
      assertBound();
      const state = await load(id);
      if (!state) throw fail('RUNTIME_NOT_DEMO');
      if (state.revision !== operation.revision) throw fail('RUNTIME_CONFLICT');
      const prior = { title: state.title, speed: state.speed, caption: state.caption };
      let next = { ...prior };
      if (operation.action === 'set_title') next.title = operation.title;
      if (operation.action === 'set_playback_rate') next.speed = operation.speed;
      if (operation.action === 'set_caption') {
        if (operation.caption && operation.caption.end > sourceDuration / state.speed) throw fail('RUNTIME_CAPTION_RANGE');
        next.caption = operation.caption;
      }
      if (operation.action === 'undo') {
        if (!state.previous) throw fail('RUNTIME_NOTHING_TO_UNDO');
        next = state.previous;
      }
      const value = persisted.parse({ ...next, kind: state.kind, revision: state.revision + 1, previous: operation.action === 'undo' ? null : prior });
      const temporary = file + '.' + randomUUID() + '.tmp';
      try {
        await writeFile(temporary, JSON.stringify(value), { flag: 'wx', mode: 0o600 });
        assertBound();
        await rename(temporary, file);
      } finally { await rm(temporary, { force: true }).catch(() => {}); }
      try { onCommit?.(id, value.revision); } catch { /* a reconnect reads the durable snapshot */ }
      return snapshot(value);
    });
    pending.set(id, task);
    return task.finally(() => { if (pending.get(id) === task) pending.delete(id); });
  }
  return { read, edit, initialize };
}

export function createRuntimePreviewTool({ preview, projectOf }) {
  return {
    name: 'no996_runtime_edit',
    description: '仅用于运行时演示项目。先用 read 获取修订与时间长度，再用 set_title（最多 6 字）、set_playback_rate（0.5–2）、set_caption（输出时间秒，或 null 移除）或 undo。保存成功不代表浏览器已经呈现。',
    parameters: { type: 'object', additionalProperties: false, required: ['action'], properties: {
      action: { type: 'string', enum: ['read', 'set_title', 'set_playback_rate', 'set_caption', 'undo'] },
      revision: { type: 'integer', minimum: 0 }, title: { type: 'string' }, speed: { type: 'number' },
      caption: { anyOf: [{ type: 'null' }, { type: 'object', additionalProperties: false, required: ['text', 'start', 'end'], properties: {
        text: { type: 'string' }, start: { type: 'number' }, end: { type: 'number' },
      } }] },
    } },
    output: { schema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } }, render: (_args, result) => [{ type: 'text', text: result.text }] },
    isConcurrencySafe: args => args.action === 'read',
    async execute(args, exec) {
      const bound = projectOf(exec?.agent);
      if (!bound?.projectId || typeof bound.conversation !== 'string') throw fail('RUNTIME_PROJECT');
      const assertBound = () => {
        exec.signal?.throwIfAborted();
        const live = projectOf(exec.agent);
        if (bound.projectId !== live?.projectId || bound.conversation !== live.conversation || bound.path !== live.path) throw fail('RUNTIME_PROJECT');
      };
      assertBound();
      const state = args?.action === 'read' ? await preview.read(bound.projectId) : await preview.edit(bound.projectId, args, assertBound);
      if (!state) throw fail('RUNTIME_NOT_DEMO');
      return { text: JSON.stringify({ ...state, saved: args?.action !== 'read' }) };
    },
  };
}
