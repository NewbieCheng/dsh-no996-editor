import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { NO996_SETTINGS_CSS, createNo996SettingsSection, injectSettingsCss } from '../src/ui/settings-section.mjs';
import { formatPoints } from '../src/ui/settings/credits.mjs';
import { createSelectControls } from '../src/ui/settings/select.mjs';

// The workbench's Settings page (`settings.section` list slot), verified against
// the working references on this host (dsh-agy-link, dsh-codex-subscription):
// - exactly one slot registration (`settings.section`), additive, never a replace;
// - NO `settings.section.icon` registration (row icon comes from bundle `icon`);
// - NEVER touch `ctx.styles` (the host throws on undeclared-service access and
//   optional chaining does NOT save it) — styles go in as a plain document
//   <style> tag with an id guard;
// - factory requires only react; entry inject stays exactly ['slots', 'locale'];
// - the plugin detail seat (plugins.bundle.config) renders the SAME new
//   component; the old EnvSection wall is deleted, only one surface remains;
// - disclosure sections default to collapsed.

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
// Comments may name forbidden APIs to explain the rule; strip them so the
// assertions pin the code, not the prose.
// Strip line comments FIRST: a `/*` inside a // comment (e.g. `/api/*`) is
// not a block comment, but a block-first regex would treat it as one and eat
// everything up to the next `*/` — including the code under test.
const codeOf = file => read(file)
  .split('\n')
  .filter(line => !line.trim().startsWith('//'))
  .join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, '');

test('settings CSS is token-only and scoped to the settings container', () => {
  assert.doesNotMatch(NO996_SETTINGS_CSS, /#[0-9a-fA-F]{3,8}\b/);
  const withoutOverlay = NO996_SETTINGS_CSS.replace(/rgba\(0,0,0,\.(?:55|35)\)/g, '');
  assert.doesNotMatch(withoutOverlay, /\b(?:rgb|rgba|hsl|hsla)\(/);
  for (const line of NO996_SETTINGS_CSS.split('\n')) {
    const rule = line.trim();
    if (!rule || rule.startsWith('/*') || rule.startsWith('@')) continue;
    if (!rule.includes('{') && !rule.includes('}')) continue;
    if (rule.includes('{')) assert.match(rule, /\[data-no996-settings/, `unscoped rule: ${rule}`);
  }
  for (const token of ['--dsw-alias-bg-layer-1', '--dsw-alias-border-l1', '--dsw-alias-label-primary', '--dsw-alias-brand-primary']) {
    assert.ok(NO996_SETTINGS_CSS.includes(token), `missing token ${token}`);
  }
});

test('the settings section factory builds a component without a browser', () => {
  const React = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: initial => [initial, () => {}],
    useEffect: () => {},
    useRef: initial => ({ current: initial }),
    useSyncExternalStore: (_subscribe, read) => read(),
    useCallback: fn => fn,
  };
  const Component = createNo996SettingsSection(React);
  assert.equal(typeof Component, 'function');
  const tree = Component();
  assert.ok(tree && typeof tree === 'object');
  assert.match(JSON.stringify(tree), /沉浸模式/);
  assert.match(JSON.stringify(tree), /嵌入模式/);
  assert.match(JSON.stringify(tree), /通用/);
  assert.match(JSON.stringify(tree), /技能与提示词/);
  assert.equal(typeof injectSettingsCss, 'function');
});

test('settings show No996 branding instead of exposing legacy identifiers', () => {
  const data = {
    preset: { id: 'openfilm-video-editing', ok: true },
    skills: { isolated: [{ id: 'openfilm-director', name: 'openfilm-director', description: 'OpenFilm 导演说明' }] },
    tools: [{ name: 'openfilm_frame', description: 'OpenFilm 抽帧说明' }],
  };
  let suppliedData = false;
  const React = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState(initial) {
      if (!suppliedData && initial === null) { suppliedData = true; return [data, () => {}]; }
      return [initial, () => {}];
    },
    useEffect: () => {},
    useRef: initial => ({ current: initial }),
    useSyncExternalStore: (_subscribe, read) => read(),
    useCallback: fn => fn,
  };
  const view = JSON.stringify(createNo996SettingsSection(React)());
  assert.match(view, /不加班剪辑预设/);
  assert.match(view, /内置技能（1）/);
  assert.match(view, /不加班 · 剪辑导演/);
  assert.match(view, /工具目录（1）/);
  assert.match(view, /no996_frame/);
  assert.doesNotMatch(view, /openfilm/i);
  assert.equal(data.preset.id, 'openfilm-video-editing');
  assert.equal(data.tools[0].name, 'openfilm_frame');
});

test('styles go through the document, never through ctx.styles', () => {
  assert.doesNotMatch(codeOf('src/ui/settings-section.mjs'), /ctx\.styles/);
  assert.doesNotMatch(codeOf('src/ui/settings-section.mjs'), /createPortal|react-dom/);
  assert.match(codeOf('src/ui/settings-section.mjs'), /document\.createElement\(['"]style['"]\)/);
  assert.doesNotMatch(codeOf('src/studio/studio-entry.js'), /ctx\.styles/);
});

test('the settings page is an additive slot with the official brand icon', () => {
  const entry = codeOf('src/studio/studio-entry.js');
  assert.match(entry, /ctx\.slots\.inject\('settings\.section'/);
  // The row icon uses the official brand mark through `settings.section.icon`,
  // exactly like the working dsh-codex-subscription on this host. Still no
  // replace anywhere: no priority on either registration.
  assert.match(entry, /inject\('settings\.section\.icon'/);
  assert.match(entry, /NAV_ICON_SVG = appIconSvg/);
  assert.doesNotMatch(entry, /installSidebarBrand|sidebar\.brand\.(mark|name)/);
  assert.doesNotMatch(entry, /register\(\{[^}]*name: 'settings\.section[^}]*priority:/);
  assert.doesNotMatch(entry, /register\(\{[^}]*name: 'settings\.section\.icon[^}]*priority:/);
});

test('the client entry declares only what the working reference declares', () => {
  const entry = codeOf('src/studio/studio-entry.js');
  assert.match(entry, /return \{\s*\n?\s*inject: \['slots', 'locale'\]/);
  assert.doesNotMatch(entry, /require\(['"]react-dom['"]\)/);
  const pkg = JSON.parse(read('package.json'));
  assert.deepEqual(pkg.dsh?.client?.inject, [
    '@deepseek-ai/dsh-api-remotes',
    '@deepseek-ai/dsh-api-session-controller',
    '@deepseek-ai/dsh-client-locale',
    '@deepseek-ai/dsh-client-ui-layout',
    '@deepseek-ai/dsh-client-ui-renderer',
    '@deepseek-ai/dsh-client-ui-sidebar',
    '@deepseek-ai/dsh-client-ui-workspace',
    '@deepseek-ai/dsh-client-ui-session',
    '@deepseek-ai/dsh-client-ui-conversation',
    '@deepseek-ai/dsh-client-ui-chat',
    '@deepseek-ai/dsh-client-ui-model-selection',
  ]);
  assert.equal(pkg.icon, './icon.svg');
  assert.ok(read('icon.svg').includes('<svg'), 'bundle icon file must exist');
});

test('no leftover dev-stage copy in user-facing strings', () => {
  for (const file of ['locale/zh.json', 'locale/en.json']) {
    const text = read(file);
    assert.doesNotMatch(text, /开发中|in development|beta/i, `${file} must not carry dev-stage copy`);
  }
});

test('the old detail wall is gone; the detail seat reuses the new component', () => {
  assert.ok(!existsSync(new URL('../src/ui/env-section.mjs', import.meta.url)), 'old EnvSection module must be deleted');
  const entry = codeOf('src/studio/studio-entry.js');
  assert.doesNotMatch(entry, /EnvSection|env-section|LegacyEnvCard/);
  assert.match(entry, /plugins\.bundle\.config[\s\S]{0,400}SettingsSection/);
});

test('the settings page is split into tabs with a componentized kit', () => {
  const section = codeOf('src/ui/settings-section.mjs');
  for (const label of ['通用', '外观', '性能', '技能与提示词', '模型与组件', '高级与诊断']) {
    assert.match(section, new RegExp(label), `missing tab ${label}`);
  }
  assert.match(section, /h\(Tabs, \{/);
  assert.match(NO996_SETTINGS_CSS, /\[data-no996-settings="tabs"\]/);
  assert.match(NO996_SETTINGS_CSS, /\[data-no996-settings="switch"\]/);
  assert.match(NO996_SETTINGS_CSS, /\[data-no996-settings="segmented"\]/);
  assert.match(NO996_SETTINGS_CSS, /\[data-no996-settings="credit-chip"\]/);
});

test('third-party status is between creation capabilities and the local library', () => {
  const section = read('src/ui/settings-section.mjs');
  const capability = section.indexOf("title: '创作能力'");
  const thirdParty = section.indexOf("title: '第三方工具与技能'");
  const library = section.indexOf("title: '技能与创作提示词'");
  assert.ok(capability >= 0 && capability < thirdParty && thirdParty < library);
});

test('the creation library replaces the native project select with the combobox', () => {
  const library = codeOf('src/ui/creation-library-controls.mjs');
  assert.doesNotMatch(library, /h\('select'/);
  assert.match(library, /h\(Select, \{/);
  assert.match(library, /searchable: true/);
  const capabilities = codeOf('src/ui/capability-controls.mjs');
  assert.match(capabilities, /h\(Switch, \{/);
  assert.match(capabilities, /role: 'switch'|Switch/);
});

test('wallet formatting never turns unknown values into zero', () => {
  assert.equal(formatPoints(null), '—');
  assert.equal(formatPoints(undefined), '—');
  assert.equal(formatPoints('nope'), '—');
  assert.equal(formatPoints(0), '0');
  assert.equal(formatPoints(1234), '1,234');
});

test('the environment route carries the cached wallet', () => {
  const route = codeOf('src/studio/studio-controller/routes/environment.mjs');
  assert.match(route, /wallet = null/);
  assert.match(route, /walletView/);
  assert.match(codeOf('src/studio/studio-controller.mjs'), /wallet: async \(\) => balanceFromPrefs/);
});

test('the select control exposes a listbox trigger without a native select', () => {
  const React = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: initial => [initial, () => {}],
    useEffect: () => {},
    useCallback: fn => fn,
  };
  const Icon = () => null;
  const { Select } = createSelectControls(React, { Icon });
  const tree = Select({
    value: 'a', ariaLabel: '作用范围', searchable: true,
    options: [{ value: 'a', label: '个人' }, { value: 'b', label: '项目 B', group: '项目' }],
    onChange: () => {},
  });
  const view = JSON.stringify(tree);
  assert.match(view, /aria-haspopup":"listbox/);
  assert.match(view, /个人/);
  assert.doesNotMatch(view, /<select/);
});

test('品牌页签不回到设置页，驻留策略留在性能页（本轮需求的回归锁）', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../src/ui/settings-section.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /label: '品牌与 Logo'/, '品牌调整不再放在插件设置页');
  assert.match(source, /剪辑台驻留策略/, '性能页要有驻留策略卡片');
  assert.match(source, /data-perf-resident/, '三个驻留选项必须可点');
  assert.match(source, /高级设置（阈值与冷却）/, '高级参数放在默认折叠的 details 里');
  // <details> 不带 open 属性就是默认折叠；这里的断言防止有人顺手加上 open。
  assert.match(source, /h\(Disclosure, \{ title: '高级设置（阈值与冷却）'/, '高级参数放在默认折叠的 Disclosure 里');
});

test('设置页不再有两套驻留控件，也不再重复导航（本轮合并的回归锁）', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../src/ui/settings-section.mjs', import.meta.url), 'utf8');
  // 同一句"切走以后留不留"曾经问两遍：外观页的「后台保留」和性能页的「驻留策略」，
  // 连存储都是两份（localStorage 与 studio-prefs.json）。现在只留一个控件。
  assert.doesNotMatch(source, /label: '后台保留'/, '外观页不再有第二套驻留开关');
  assert.doesNotMatch(source, /label: '多久后释放'/, '定时释放收进驻留卡，不另起一行');
  assert.match(source, /backgroundForResident/, '合并后的控件要把选择翻译给页面卸载层');
  // 账号横条在页签上方常驻，通用页再画一张卡就是同一状态两遍。
  assert.doesNotMatch(source, /title: '创作账号'/, '通用页不再重复账号卡');
  // 三个按钮只是 setTab 的另一种写法，顶上已经有页签。
  assert.doesNotMatch(source, /'管理技能'/, '运行状态不再塞跳转按钮');
  assert.doesNotMatch(source, /'管理模型组件'/, '运行状态不再塞跳转按钮');
  assert.match(source, /剪辑能力按会话和制片模式提供/, '总览区分工具目录与请求的实际工具');
  assert.doesNotMatch(source, /个已注册工具/, '总览不把静态目录说成实际注册数');
});

test('every handler passed to a JSX prop is actually declared in the module', async () => {
  // 真机事故：性能页把 onClick 指到 savePrefs，而 savePrefs 只存在于生成它的脚本里，
  // 页面源码中没有 → 真 React 一渲染就 ReferenceError，整页被错误边界接住（用户看到空白）。
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../src/ui/settings-section.mjs', import.meta.url), 'utf8');
  const names = [...source.matchAll(/(?:onClick|onChange|onSubmit|onReload|onBlur|onFocus|onKeyDown): ([A-Za-z_$][\w$]*)\s*[,}]/g)].map((match) => match[1]);
  assert.ok(names.length > 0, 'the page does pass handlers by name');
  const declared = (name) => new RegExp('(?:const|let|var|function)\\s+(?:\\[|\\{)?[^=\\n]*\\b' + name + '\\b').test(source);
  const missing = [...new Set(names)].filter((name) => !declared(name));
  assert.deepEqual(missing, [], 'a handler prop that names an undeclared function blanks the whole settings page');
});
