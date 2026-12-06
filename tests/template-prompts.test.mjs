import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { TEMPLATES_FILE, writeActiveTemplates } from '../src/film/template-prompts.mjs';
import { createLibraryTool } from '../src/tools/library-tool.mjs';

async function scratch(t) {
  const root = await mkdtemp(join(tmpdir(), 'no996-template-reference-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('project creation records valid deduplicated template IDs without altering existing instructions', async t => {
  const root = await scratch(t);
  const content = '# 原来的指令\n<!-- no996-openfilm:templates:begin -->\n历史参考资料\n<!-- no996-openfilm:templates:end -->\n';
  const instructions = join(root, 'AGENTS.md');
  await writeFile(instructions, content);
  assert.deepEqual(writeActiveTemplates(root, ['paper-texture', 'paper-texture', 'bad id!', 'sketchnote']), ['paper-texture', 'sketchnote']);
  assert.deepEqual(JSON.parse(await readFile(join(root, TEMPLATES_FILE), 'utf8')), { version: 1, active: ['paper-texture', 'sketchnote'] });
  assert.equal(await readFile(instructions, 'utf8'), content);
});

test('template query and legacy take are read-only references', async t => {
  const root = await scratch(t);
  const tool = createLibraryTool({
    isProjectAgent: () => true,
    projectOf: () => ({ projectId: 'film123', path: root }),
    http: () => { throw new Error('template references must not reach runtime'); },
    templates: async () => [{ id: 'sketchnote', title: '手绘笔记', prompt: '保留纸张质感。' }],
  });
  const exec = { agent: {} };
  const read = await tool.execute({ kind: 'template', readTemplate: 'sketchnote' }, exec);
  assert.match(read.text, /纸张质感/);
  const take = await tool.execute({ kind: 'template', take: 'sketchnote' }, exec);
  assert.match(take.text, /新建项目/);
  await assert.rejects(readFile(join(root, TEMPLATES_FILE)), { code: 'ENOENT' });
  await assert.rejects(tool.execute({ kind: 'template', readTemplate: 'sketchnote', take: 'sketchnote' }, exec), /不同操作/);
});
