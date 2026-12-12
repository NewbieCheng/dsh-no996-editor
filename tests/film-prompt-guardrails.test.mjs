// The film agent's system prompt is the only always-on instruction. These lines are
// the two behaviours that regressed in the field: films that only flash (no emotion
// arc, no paid-off hook) and an agent shelling out to the packaged CLI, which started
// a second Studio and opened a browser page the person never asked for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../src/native/openfilm-prompt.mjs';

const promptText = () => {
  // 预设拆成两个 section；这里只核对基础规则，手艺段单独测试。
  let text = '';
  apply({
    tools: { get: () => ({}) },
    systemPrompt: { section: (section) => { if (typeof section.text === 'string' && !section.name.includes(':')) text = section.text; } },
  });
  return text;
};

test('craft rules fail safe when step-admission timing is unknown', () => {
  let craft;
  apply({ tools: { get: () => undefined }, systemPrompt: { section: section => { if (section.name.endsWith(':craft')) craft = section.text; } } });
  assert.match(craft({ scope: {} }), /Motion standard:/);
  assert.match(craft({}), /Motion standard:/, 'an unknown scope keeps craft rules');
});

test('the prompt asks for an audience first, then effects', () => {
  const text = promptText();
  // 动效标准与受众原则位于 craft section；顺序在合并后的完整提示词里核对。
  let craft = '';
  apply({
    tools: { get: () => ({}) },
    systemPrompt: { section: (section) => { if (section.name.endsWith(':craft')) { const value = typeof section.text === 'function' ? section.text({ scope: {} }) : section.text; if (typeof value === 'string') craft = value; } } },
  });
  const full = `${text}
${craft}`;
  assert.match(full, /Audience first:/, 'the audience/emotion rule is stated');
  assert.match(full, /emotionArc \(opening hook, turn, payoff\)/i, 'a promised hook has to be paid off');
  const audience = full.indexOf('Audience first:');
  const motion = full.indexOf('Motion standard:');
  assert.ok(audience >= 0 && motion >= 0 && audience < motion, 'the audience comes before the effect vocabulary');
});

test('the prompt keeps the agent off the packaged CLI and out of film.html under a live Studio', () => {
  const text = promptText();
  assert.match(text, /never run the packaged openfilm cli/i);
  assert.match(text, /openfilm film look/, 'the verb is named, not implied');
  assert.match(text, /no996_\*/, 'the supported no996_* tools are named');
  assert.match(text, /do not rewrite `film\.html`/i);
});
