import assert from 'node:assert/strict';
import test from 'node:test';
import { createAgentExtensionControls } from '../src/ui/agent-extension-controls.mjs';

function render(status, error = false) {
  let index = 0;
  const React = {
    Fragment: 'fragment',
    createElement: (type, props, ...children) => ({ type: typeof type === 'function' ? type.name : type, props, children }),
    useState: () => [index++ === 0 ? status : error, () => {}],
    useEffect: () => {},
  };
  const Controls = createAgentExtensionControls(React);
  return JSON.stringify(Controls({ Row: function Row() {}, Badge: function Badge() {} }));
}

test('unverified isolation is not displayed as a disabled global access switch', () => {
  const html = render({ tools: { supported: false }, skills: { supported: false }, hostMayExpose: true });
  assert.match(html, /暂不可配置/);
  assert.match(html, /仍可能进入剪辑对话/);
  assert.match(html, /全局技能仍可能显示或被显式调用/);
  assert.doesNotMatch(html, /role.*switch/);
});

test('the two blockers have different explanations without offering a switch', () => {
  const html = render({ tools: { supported: false, blocker: 'REGISTRANT_UNVERIFIED' },
    skills: { supported: false, blocker: 'EXPLICIT_LOAD_UNVERIFIED' }, hostMayExpose: true });
  assert.match(html, /无法验证每项工具由哪个插件注册/);
  assert.match(html, /隐藏技能目录不能限制显式调用/);
  assert.doesNotMatch(html, /role.*switch/);
});

test('unknown status is not treated as zero or as isolated', () => {
  assert.match(render(null, true), /状态不可用/);
  assert.match(render(null), /正在读取接入状态/);
});
