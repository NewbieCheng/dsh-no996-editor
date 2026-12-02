import assert from 'node:assert/strict';
import test from 'node:test';
import { createTemplateTool } from '../src/tools/template-tool.mjs';

const recipe = {
  id: 'local-1', title: 'T', description: 'D', canvas: { w: 1080, h: 1920, ratio: '9:16' },
  scenes: [{ id: 'shot-01', title: '开场', duration: 2, html: '<main><h1 data-element-id="headline">SECRET</h1></main>', labels: {}, assets: {} }],
  assets: [{ path: 'assets/x.png', sha256: 'a'.repeat(64), bytes: 4, kind: 'image' }],
  slots: [{ id: 'headline', kind: 'text', label: '标题', elementId: 'headline', required: true }],
};
const tool = (overrides = {}) => createTemplateTool({
  isProjectAgent: () => true,
  store: { list: async () => [{ id: 'local-1', title: 'T', canvas: recipe.canvas, scenes: 1, assets: 1, slots: 1, hasBgm: false }], get: async () => recipe },
  ...overrides,
});

test('the agent learns which slots a template wants, and never its source', async () => {
  const list = await tool().execute({ op: 'list' });
  assert.deepEqual(list.templates, [{ id: 'local-1', title: 'T', canvas: { w: 1080, h: 1920, ratio: '9:16' }, scenes: 1, slots: 1, hasBgm: false, source: 'local' }]);
  const one = await tool().execute({ op: 'get', id: 'local-1' });
  assert.deepEqual(one.template.slots, [{ id: 'headline', kind: 'text', label: '标题', required: true }]);
  assert.equal(JSON.stringify(one).includes('SECRET'), false, 'page source is not for the model');
  assert.equal(JSON.stringify(one).includes('assets/x.png'), false, 'paths are not for the model either');
});

test('the agent can search the library instead of paging it', async () => {
  const many = createTemplateTool({ isProjectAgent: () => true, store: { list: async () => [
    { id: 'a', title: '商品讲解', description: '三十秒讲清卖点', canvas: recipe.canvas, scenes: 1, slots: 1 },
    { id: 'b', title: '口播模板', description: '适合口播', canvas: recipe.canvas, scenes: 1, slots: 0 },
  ], get: async () => recipe } });
  assert.deepEqual((await many.execute({ op: 'list', q: '口播' })).templates.map(item => item.id), ['b']);
  assert.deepEqual((await many.execute({ op: 'list', q: '卖点' })).templates.map(item => item.id), ['a']);
  assert.equal((await many.execute({ op: 'list' })).templates.length, 2, 'no query returns the library');
});

test('the tool refuses what it is not meant to read', async () => {
  assert.deepEqual(await createTemplateTool({ isProjectAgent: () => false, store: tool().store }).execute({ op: 'list' }), { error: 'TEMPLATE_TOOL_PROJECT_ONLY' });
  assert.deepEqual(await tool().execute({ op: 'get', id: '../etc/passwd' }), { error: 'TEMPLATE_INPUT' });
  assert.deepEqual(await tool({ store: { list: async () => [], get: async () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); } } }).execute({ op: 'get', id: 'local-2' }), { error: 'TEMPLATE_NOT_FOUND' });
});
