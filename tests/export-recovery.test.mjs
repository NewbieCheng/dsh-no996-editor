import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { resolve, dirname } from 'node:path';
import { createProjectFiles } from '../src/project/project-files.mjs';
import { createEditorNotice } from '../src/studio/editor-notice.mjs';

test('reveal selects a finished export or opens its parent, never a different project', async () => {
  const output = resolve('out', '成片 1.mp4');
  const ref = { projectId: 'film123', exportId: '01a89318a8f3' };
  const job = { project: ref.projectId, status: 'done', id: ref.exportId, outputs: [output] };
  const calls = [];
  let absent;
  const files = createProjectFiles({ resolveProject: () => ({}), platform: 'darwin',
    listExports: async () => ({ exports: [job] }),
    stat: async path => { if (path === absent) throw Object.assign(new Error(), { code: 'ENOENT' }); return { isDirectory: () => path === dirname(output) }; },
    spawn(command, args) { calls.push([command, ...args]); const child = new EventEmitter(); child.unref = () => {}; queueMicrotask(() => child.emit('spawn')); return child; },
  });
  assert.deepEqual(await files.revealExport(ref), { missing: false });
  absent = output;
  assert.deepEqual(await files.revealExport(ref), { missing: true });
  absent = dirname(output);
  await assert.rejects(files.revealExport(ref), { code: 'ENOENT' });
  await assert.rejects(files.revealExport({ ...ref, projectId: 'film456' }), { code: 'PROJECT_FILE_MISSING' });
  job.status = 'waiting';
  await assert.rejects(files.revealExport(ref), { code: 'PROJECT_FILE_MISSING' });
  assert.deepEqual(calls, [['open', '-R', output], ['open', dirname(output)]]);
});

test('details notice is raised above menus, links to the trace and dismisses', () => {
  let card, opened;
  const document = { documentElement: { lang: 'zh-CN' }, body: { appendChild(node) { card = node; } },
    createElement: () => ({ style: {}, children: [], setAttribute() {}, appendChild(n) { this.children.push(n); },
      showPopover() { this.shown = true; }, remove() { card = undefined; } }) };
  createEditorNotice({ document, clearTimeout() {}, setTimeout() {}, __no996OpenHostDiagnostics(id) { opened = id; return true; } })({ traceId: 'ui-1234' });
  assert.equal(card.popover, 'manual');
  assert.equal(card.shown, true);
  assert.match(card.style.cssText, /no-drag/);
  card.children.find(n => n.textContent === '查看详情').onclick();
  assert.equal(opened, 'ui-1234');
  assert.equal(card, undefined);
});
