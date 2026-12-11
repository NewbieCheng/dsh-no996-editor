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
  assert.match(craft({ scope: {} }), /MANDATORY MOTION STANDARD/);
  assert.match(craft({}), /MANDATORY MOTION STANDARD/, 'an unknown scope keeps craft rules');
});

test('the prompt asks for an audience first, then effects', () => {
  const text = promptText();
  assert.match(text, /AUDIENCE FIRST/, 'the emotion/hook rule is on every turn');
  assert.match(text, /must be paid off by a later shot/i, 'a promised hook has to be paid off');
  // 动效标准位于 craft section；顺序在合并后的完整提示词里核对。
  let craft = '';
  apply({
    tools: { get: () => ({}) },
    systemPrompt: { section: (section) => { if (section.name.endsWith(':craft')) { const value = typeof section.text === 'function' ? section.text({ scope: {} }) : section.text; if (typeof value === 'string') craft = value; } } },
  });
  const full = `${text}
${craft}`;
  const audience = full.indexOf('AUDIENCE FIRST');
  const motion = full.indexOf('MANDATORY MOTION STANDARD');
  assert.ok(audience >= 0 && motion >= 0 && audience < motion, 'the audience comes before the effect vocabulary');
});

test('the prompt keeps the agent off the packaged CLI and out of film.html under a live Studio', () => {
  const text = promptText();
  assert.match(text, /never run the packaged openfilm cli/i);
  assert.match(text, /openfilm film look/, 'the verb is named, not implied');
  assert.match(text, /no996_frame/, 'the supported way to see the film is named');
  assert.match(text, /do not rewrite film\.html/i);
  assert.match(text, /no996_clip \/ no996_draft/, 'the safe writers are named');
});
