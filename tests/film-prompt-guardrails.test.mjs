// The film agent's system prompt is the only always-on instruction. These lines are
// the two behaviours that regressed in the field: films that only flash (no emotion
// arc, no paid-off hook) and an agent shelling out to the packaged CLI, which started
// a second Studio and opened a browser page the person never asked for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../src/native/openfilm-prompt.mjs';

const promptText = () => {
  // 预设拆成两个 section：常驻规则 + 制作态手艺。这里只要常驻那一份，
  // 手艺段是按工具可见性动态返回的函数，不属于"每一轮都发"的承诺。
  let text = '';
  apply({
    tools: { get: () => ({}) },
    systemPrompt: { section: (section) => { if (typeof section.text === 'string' && !section.name.includes(':')) text = section.text; } },
  });
  return text;
};

test('the craft section only ships when the production tools are actually visible', () => {
  // 手工段（动效标准、可编辑交付、批量协议）只在「这一轮看得到 no996_batch」时发。
  // 这条以前形同虚设：工具按模式裁剪是坏的（永远全发），所以这里永远是"看得到"。
  const craftSection = tools => {
    let craft = '';
    apply({
      tools,
      systemPrompt: { section: (section) => { if (section.name.endsWith(':craft')) craft = section.text; } },
    });
    return craft;
  };
  const withTools = craftSection({ get: () => ({}) });
  assert.equal(typeof withTools, 'function', 'craft 段是动态函数，不是常量');
  assert.match(withTools({ scope: {} }), /MANDATORY MOTION STANDARD/);
  assert.equal(withTools({ scope: {} }).length > 2000, true, '制作态这一段是实打实的几千字符');

  const withoutTools = craftSection({ get: () => undefined });
  assert.equal(withoutTools({ scope: {} }), '', '看不到制作工具时整段不发，省下的就是这几十行');
});

test('the prompt asks for an audience first, then effects', () => {
  const text = promptText();
  assert.match(text, /AUDIENCE FIRST/, 'the emotion/hook rule is on every turn');
  assert.match(text, /must be paid off by a later shot/i, 'a promised hook has to be paid off');
  // 动效标准已下沉到制作态的 craft section：顺序改在"两段合并后的完整提示词"里核对。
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
