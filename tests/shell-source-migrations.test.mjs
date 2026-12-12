// Two pieces of UI that used to be runtime injections now live in the upstream
// shell source (apps/desktop/shell/{RecoveryGate,EnvironmentNotice}.tsx) and ship in
// the vendored build. Our repo cannot render React in a test, so this asserts the
// two halves that *are* checkable: the injection no longer carries them, and the
// shipped bundle still does. Behavior itself is verified by the manual acceptance
// run (playbooks/manual-acceptance.md).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const injection = readFileSync(join(root, 'assets', 'shell-ui.js'), 'utf8');
const assets = join(root, 'vendor', 'official-shell', 'ui', 'assets');
const bundle = readdirSync(assets)
  .filter(name => name.endsWith('.js'))
  .map(name => readFileSync(join(assets, name), 'utf8'))
  .join('\n');

test('the recovery overlay is source, not injection', () => {
  assert.doesNotMatch(injection, /no996-stopped/);
  // Silent auto-restart: postMessage stays, the blocking card copy is gone.
  assert.doesNotMatch(bundle, /重新启动工作台/);
  assert.match(bundle, /no996-openfilm:restart/);
});

test('the environment notice is source, not injection', () => {
  assert.doesNotMatch(injection, /no996-environment/);
  assert.doesNotMatch(injection, /__no996CheckTools=/);
  assert.match(bundle, /本机依赖检查|视频工具环境检查/);
  assert.match(bundle, /environment:check/);
  assert.match(bundle, /environment:fallback-prompt/);
  assert.match(bundle, /复制兜底提示词|尚未配置或安装/);
});

test('the project creation dialog owns the template library and import choices', () => {
  assert.match(bundle, /template:local-list/);
  assert.match(bundle, /空白与内置模板/);
  assert.match(bundle, /打开已有项目/);
  assert.doesNotMatch(bundle, /data-no996-template-react/);
  assert.doesNotMatch(injection, /data-no996-template-react|no996-template-modal/);
  const series = JSON.parse(readFileSync(join(root, 'patches', 'series.json'), 'utf8'));
  const readPatch = suffix => {
    const entry = series.patches.find(item => item.source.endsWith(suffix));
    assert.ok(entry, suffix);
    return readFileSync(join(root, 'patches', entry.file), 'utf8');
  };
  const library = readPatch('/ProjectsLibrary.tsx');
  assert.match(library, /^\+.*<TemplateStartDialog/m);
  assert.doesNotMatch(library, /^\+.*<No996TemplateLibrary/m);
  assert.match(readPatch('/TemplateStartDialog.tsx'), /^\+.*<No996TemplateLibrary.*onCreate=\{finish\}/m);
  assert.doesNotMatch(readPatch('/shell/top-bar.tsx'), /^\+.*<TemplateStartDialog/m);
});

test('our own release notes ship, the upstream update prompt does not', () => {
  // 我们要自己的更新日志（0.27 起写在 lib/whats-new.ts），但不要官方那套更新公告/仓库引流。
  assert.doesNotMatch(injection, /no996-shell-update-card/);
  const series = JSON.parse(readFileSync(join(root, 'patches', 'series.json'), 'utf8'));
  const entry = series.patches.find(patch => patch.source.endsWith('studio/ui/src/lib/whats-new.ts'));
  assert.ok(entry, 'our release notes are part of the UI we ship');
  const notes = readFileSync(join(root, 'patches', entry.file), 'utf8');
  assert.match(notes, /^\+.*NO996_NOTES/m, 'the notes are ours, not upstream copy');
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const current = readFileSync(join(root, 'CHANGELOG.md'), 'utf8').split(/^## /m)[1];
  assert.ok(current.startsWith(`${version} — `));
  assert.ok(notes.includes(`NO996_ANNOUNCEMENT_VERSION = '${version}'`));
  for (const line of current.split(/\r?\n/).filter(line => line.startsWith('- '))) assert.ok(bundle.includes(line.slice(2)), line);
  assert.ok(bundle.includes('github.com/NewbieCheng/dsh-no996-editor/blob/main/CHANGELOG.md'));
  assert.match(bundle, /不加班剪辑台/, 'our product name is what the shell shows');
});

test('the login gate is a component, not a page script', () => {
  // The gate used to be a 643-line DOM injection that appended itself to
  // documentElement. It is LoginGate.tsx now (same copy, same stylesheet); only the
  // generated city backdrop is still a side-effect import.
  assert.doesNotMatch(injection, /no996-shell-login/);
  assert.doesNotMatch(injection, /__NOF_MOUNT_CITY__/);
  assert.match(bundle, /no996-shell-login/);
  assert.match(bundle, /__NOF_MOUNT_CITY__/);
  assert.match(bundle, /欢迎回来，准点下班。/);
  assert.match(bundle, /登录并继续剪辑/);
  assert.match(bundle, /记住本机账号和密码/);
});

test('cover inputs remove accent rings and unavailable Agent copy stays local', () => {
  const series = JSON.parse(readFileSync(join(root, 'patches', 'series.json'), 'utf8'));
  const entry = series.patches.find(item => item.source.endsWith('plugins/cut/src/components/cover/CoverInspector.tsx'));
  assert.ok(entry, 'cover focus change is carried by the replayable patch');
  const patch = readFileSync(join(root, 'patches', entry.file), 'utf8');
  assert.match(patch, /^-.*focus:ring-\[var\(--accent\)\]/m);
  assert.doesNotMatch(patch, /^\+.*focus:ring-\[var\(--accent\)\]/m);
  assert.match(bundle, /不会自动生成或应用封面/);
  assert.doesNotMatch(bundle, /这里连不上 app 的对话，请在 OpenFilm 桌面端里使用。/);
});

test('workbench palette picker is gone; header brand DOM sync is gone', () => {
  // Brand marks belong in OpenFilm source (ADR-0009 A1). The old header SVG
  // scanner mis-replaced search icons and fought React remounts — do not bring it back.
  assert.doesNotMatch(injection, /syncStudioBrand/);
  assert.doesNotMatch(injection, /data-no996-studio-brand/);
  assert.doesNotMatch(injection, /n996-sb-svg/);
  assert.doesNotMatch(injection, /healMisplacedBrandMarks/);
  assert.doesNotMatch(injection, /工作台配色/);
  assert.doesNotMatch(injection, /data-n996-settings-appearance/);
  assert.doesNotMatch(injection, /no996\.openfilm\.theme/);
  assert.doesNotMatch(injection, /no996\.openfilm\.accent/);
});

test('both components are mounted by the shell entry', () => {
  // The entry is upstream source; the patch series is what carries it. Find the
  // patch through series.json rather than guessing its number.
  const series = JSON.parse(readFileSync(join(root, 'patches', 'series.json'), 'utf8'));
  const entry = series.patches.find(patch => patch.source.endsWith('apps/desktop/shell/main.tsx'));
  assert.ok(entry, 'series records the shell entry');
  const patch = readFileSync(join(root, 'patches', entry.file), 'utf8');
  assert.match(patch, /RecoveryGate/);
  assert.match(patch, /EnvironmentNotice/);
  const starters = series.patches.find(entry => entry.source.endsWith('apps/desktop/chat/src/components/ProjectStarters.tsx'));
  assert.ok(starters, 'series records removal of the Community starter');
  const starterPatch = readFileSync(join(root, 'patches', starters.file), 'utf8');
  assert.match(starterPatch, /^-.*id: 'community'/m);
  assert.match(starterPatch, /^ .*app\.setAssetsOpen\(true\)/m);
  const models = series.patches.find(entry => entry.source.endsWith('packages/openfilm/studio/ui/src/components/settings/ModelsSection.tsx'));
  assert.ok(models, 'series records ModelsSection deep-link for Local services');
  assert.match(readFileSync(join(root, 'patches', models.file), 'utf8'), /openfilm\.settings\.card/);
  const notice = series.patches.find(entry => entry.source.endsWith('apps/desktop/shell/EnvironmentNotice.tsx'));
  assert.ok(notice, 'series records EnvironmentNotice');
  const noticePatch = readFileSync(join(root, 'patches', notice.file), 'utf8');
  assert.match(noticePatch, /environment:fallback-prompt/);
  assert.match(noticePatch, /no996-fallback-prompt/);
});

test('work mode selector and featured badge ship in the compiled shell bundle', () => {
  assert.match(bundle, /data-chat-work-mode/);
  assert.match(bundle, /data-chat-auto-export-toggle/);
  assert.match(bundle, /完成后自动导出/);
  assert.match(bundle, /work_mode/);
  assert.match(bundle, /仅讨论/);
  assert.match(bundle, /出方案/);
  assert.match(bundle, /动手剪辑/);
});
