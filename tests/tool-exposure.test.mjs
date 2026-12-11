import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { CORE_TOOL_NAMES, PLANNING_TOOL_NAMES, toolVisibleForWorkMode, toolVisibleInMode, visibleToolNames } from '../src/studio/tool-exposure.mjs';

// 每轮请求都带全部 schema，这是最容易被忽视的固定开销：一张只问问题的对话不该背着
// 批量制片、视觉分析、音效这些制作期工具。这里钉住"哪些模式发哪些工具"的契约。

test('every core tool rides in every mode', () => {
  for (const phase of ['chat', 'design', 'produce', undefined]) {
    for (const name of CORE_TOOL_NAMES) assert.equal(toolVisibleInMode(name, phase), true, `${name} must stay visible in ${phase}`);
  }
});

test('a chat turn does not carry production-only tools', () => {
  for (const name of ['no996_batch', 'no996_vision', 'no996_rhythm', 'no996_sfx', 'no996_transcribe', 'no996_cli']) {
    assert.equal(toolVisibleInMode(name, 'chat'), false, `${name} must not be sent while chatting`);
  }
});

test('batch mode exposes batch planning without unrelated production tools', () => {
  const batch = { mode: 'batch', effective: 'chat' };
  assert.equal(toolVisibleForWorkMode('no996_batch', batch), true);
  assert.equal(toolVisibleForWorkMode('no996_storyboard', batch), true);
  assert.equal(toolVisibleForWorkMode('no996_vision', batch), false);
});

test('planning keeps the tools a plan actually needs', () => {
  for (const name of PLANNING_TOOL_NAMES) assert.equal(toolVisibleInMode(name, 'design'), true, `${name} is needed to plan`);
  assert.equal(toolVisibleInMode('no996_batch', 'design'), false);
});

test('producing gets everything, and an unknown mode is treated as producing', () => {
  for (const name of ['no996_batch', 'no996_vision', 'no996_sfx']) {
    assert.equal(toolVisibleInMode(name, 'produce'), true);
    assert.equal(toolVisibleInMode(name, undefined), true, 'never hide a tool because the mode is unknown');
  }
});

test('a chat turn sends far fewer tools than a producing one', () => {
  const all = [...CORE_TOOL_NAMES, ...PLANNING_TOOL_NAMES, 'no996_batch', 'no996_vision', 'no996_rhythm', 'no996_sfx', 'no996_transcribe', 'no996_cli', 'no996_kit', 'no996_draft'];
  const chat = visibleToolNames(all, 'chat');
  const produce = visibleToolNames(all, 'produce');
  assert.equal(produce.length, all.length);
  assert.equal(chat.length, CORE_TOOL_NAMES.length, 'a chat turn sends exactly the core set');
  assert.ok(chat.length < produce.length * 0.8, `chat sends ${chat.length}/${produce.length}`);
});

test('the controller applies the decision through the tool registration predicate', () => {
  const source = readFileSync(new URL('../src/studio/studio-controller.mjs', import.meta.url), 'utf8');
  assert.match(source, /when: async \(\{ agent \}\) => isProjectAgent\(agent\)[\s\S]{0,120}toolVisibleForWorkMode\(tool\.name, toolStateOf\(agent\)\)/);
  assert.match(source, /const unregisterGuide = ctx\.tools\.register\(guideTool, \{ when: async \(\{ agent, signal \}\) => await nativeAgentService\.ensureAgentBinding\(agent, signal\)/);
  assert.ok(source.indexOf('const unregisterGuide') < source.indexOf('filmTools.map(registerProjectTool)'), 'the guide check is registered before project predicates');
  assert.match(source, /const toolStateOf[\s\S]{0,400}getWorkMode/, 'the state the predicate reads is the live one');
  assert.doesNotMatch(source, /getWorkMode\?\.\(binding\.projectId, binding\.conversation\)\?\.phase/,
    '`phase` was never a field: that expression silently sent every tool in every mode');
});

test('the exposure sets match the tools this package really registers', () => {
  const names = new Set();
  for (const file of readdirSync('src/tools').filter((entry) => entry.endsWith('-tool.mjs'))) {
    const source = readFileSync(`src/tools/${file}`, 'utf8');
    for (const match of source.matchAll(/name:\s*'(no996_[a-z_]+)'/g)) names.add(match[1]);
  }
  assert.equal(names.size, 23, 'this package registers 23 project tools');
  for (const name of [...CORE_TOOL_NAMES, ...PLANNING_TOOL_NAMES]) {
    assert.ok(names.has(name), `${name} is declared for a mode but no tool registers it`);
  }
  const all = [...names].sort();
  assert.equal(visibleToolNames(all, 'chat').length, 8);
  assert.equal(visibleToolNames(all, 'design').length, 14);
  assert.equal(visibleToolNames(all, 'produce').length, 23);
});
