#!/usr/bin/env node
// Package a previously built, pinned upstream desktop shell. This does not build it.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const COMMIT = 'bdc315ad735027393164dd473439387202317dab';
const VERSION = '0.5.5';
const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const usage = 'Usage: node scripts/build-official-shell.mjs <openfilm-checkout> [--output <new-directory>]';

function fail(message) { throw new Error(message); }
function git(checkout, ...args) {
  return execFileSync('git', ['-C', checkout, ...args], { maxBuffer: 64 * 1024 * 1024, windowsHide: true });
}
function regularDirectory(path) {
  const stat = lstatSync(path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) fail(`Expected a real directory: ${path}`);
}
function hash(content) { return createHash('sha256').update(content).digest('hex'); }

function main() {
  if (![3, 5].includes(process.argv.length) || process.argv[2].startsWith('-') || (process.argv.length === 5 && process.argv[3] !== '--output')) fail(usage);
  const destination = process.argv.length === 5 ? resolve(process.argv[4]) : join(packageRoot, 'vendor', 'official-shell');
  const checkout = realpathSync(resolve(process.argv[2]));
  const root = realpathSync(git(checkout, 'rev-parse', '--show-toplevel').toString('utf8').trim());
  if (root !== checkout) fail('The argument must be the checkout root, not a subdirectory.');
  const head = git(checkout, 'rev-parse', 'HEAD').toString('utf8').trim();
  if (head !== COMMIT) fail(`Expected upstream HEAD ${COMMIT}, got ${head}`);
  // A matching HEAD alone does not identify the working-tree inputs used for a build.
  // Only explicitly reviewed changes are accepted; patch.diff records those
  // inputs alongside the build so the fork remains reviewable and replayable.
  const PATCHED = [
    "apps/desktop/shell/vite.config.ts",
    "packages/openfilm/studio/ui/src/components/NewWorkbenchPage.tsx",
    "packages/openfilm/studio/ui/src/components/library/FilmReadmeEditor.tsx",
    "packages/openfilm/studio/ui/src/components/library/MyWorks.tsx",
    "packages/openfilm/studio/ui/src/components/library/CreatorStudio.tsx",
    "packages/openfilm/studio/ui/src/components/library/CommunityHome.tsx",
    "packages/openfilm/studio/ui/src/lib/work-links.ts",
    "packages/openfilm/studio/ui/src/lib/social-links.ts",
    "packages/openfilm/studio/ui/src/lib/product-links.ts",
    "packages/openfilm/studio/ui/src/lib/article-doc.ts",
    "packages/openfilm/studio/ui/src/lib/film-readme.test.ts",
    "packages/openfilm/studio/ui/src/lib/article-doc.test.ts",
    "plugins/cut/src/components/export/RangePicker.tsx",
    "plugins/cut/src/components/export/ExportTray.tsx",
    "plugins/film/src/lib/export-jobs.ts",
    "plugins/cut/src/components/export/ExportTimeInput.tsx",
    "packages/openfilm/studio/server/plugin-programs.test.mjs",
    "packages/openfilm/studio/server/plugin-programs.mjs",
    "packages/openfilm/studio/server/plugin-program-run.mjs",
    "apps/desktop/src/plugin-switches.test.mjs",
    "apps/desktop/src/pi-connectors.test.mjs",
    "apps/desktop/src/pi-connectors.mjs",
    "apps/desktop/src/pi-connectors-e2e.test.mjs",
    "apps/desktop/src/chat-kept.test.mjs",
    "apps/desktop/chat/src/lib/plugin-switches.ts",
    "apps/desktop/chat/src/lib/chat-kept.ts",
    "packages/openfilm/studio/ui/src/components/ProjectLayoutMenu.tsx",
    "apps/desktop/chat/src/lib/local-sessions.ts",
    "apps/desktop/chat/src/App.tsx",
    "apps/desktop/chat/src/app-bridge.ts",
    "apps/desktop/chat/src/components/ProjectStarters.tsx",
    "apps/desktop/chat/src/components/WorkModePill.tsx",
    "apps/desktop/chat/src/lib/chat-store.ts",
    "apps/desktop/chat/src/lib/desktop-bridge.ts",
    "apps/desktop/chat/src/lib/project-sessions.ts",
    "apps/desktop/chat/src/lib/work-navigation.mjs",
    "apps/desktop/shell/RecoveryGate.tsx",
    "apps/desktop/shell/EnvironmentNotice.tsx",
    "apps/desktop/shell/main.tsx",
    "apps/desktop/shell/LoginGate.tsx",
    "apps/desktop/shell/brand-mark.ts",
    "apps/desktop/shell/login-city.js",
    "apps/desktop/shell/login.css",
    "apps/desktop/chat/src/components/prompt-editor/PromptEditor.tsx",
    "apps/desktop/chat/src/lib/local-agent-run.ts",
    "apps/desktop/chat/src/state/local-agent-store.ts",
    "apps/desktop/chat/src/lib/agent-menu-rows.ts",
    "apps/desktop/chat/src/lib/agent-transcript.ts",
    "apps/desktop/chat/src/components/AgentActivityRow.tsx",
    "apps/desktop/chat/src/components/ProjectConversation.tsx",
    "apps/desktop/chat/src/lib/agent-activity-runs.ts",
    "apps/desktop/chat/src/components/AgentPermissionCard.tsx",
    "apps/desktop/chat/src/components/useStickToBottom.ts",
    "packages/shared/src/agent-activity.ts",
    "apps/desktop/chat/src/components/ConversationSessionBar.tsx",
    "apps/desktop/chat/src/components/ModelPopover.tsx",
    "apps/desktop/chat/src/components/ContextUsage.tsx",
    "apps/desktop/chat/src/components/Popover.tsx",
    "apps/desktop/chat/src/lib/dictation.ts",
    "apps/desktop/chat/src/components/DictationWaveform.tsx",
    "apps/desktop/chat/src/components/DictationNoticeToast.tsx",
    "apps/desktop/chat/src/lib/desktop-attachments.ts",
    "apps/desktop/chat/src/components/Markdown.tsx",
    "apps/desktop/chat/src/components/BrandLogo.tsx",
    "apps/desktop/chat/src/components/StarterPrompts.tsx",
    "apps/desktop/chat/src/components/OnboardingGate.tsx",
    "apps/desktop/chat/src/components/prompt-editor/MentionMenuPlugin.tsx",
    "packages/shared/src/contract.ts",
    "packages/shared/src/markdown-blocks.ts",
    "apps/desktop/chat/src/i18n/locales/en-US.ts",
    "apps/desktop/chat/src/i18n/locales/es.ts",
    "apps/desktop/chat/src/i18n/locales/ja.ts",
    "apps/desktop/chat/src/i18n/locales/ko.ts",
    "apps/desktop/chat/src/i18n/locales/zh-CN.ts",
    "apps/desktop/shell/bridge.ts",
    "apps/desktop/shell/No996Components.tsx",
    "apps/desktop/shell/index.html",
    "packages/openfilm/studio/ui/workbenches.ts",
    "packages/openfilm/studio/ui/src/components/BrandLogo.tsx",
    "packages/openfilm/studio/ui/src/App.tsx",
    "packages/openfilm/studio/ui/src/components/Toast.tsx",
    "packages/openfilm/studio/ui/src/components/No996ProjectIntake.tsx",
    "packages/openfilm/studio/ui/src/components/No996Brand.tsx",
    "packages/openfilm/studio/ui/src/components/VisionUpgradeNotice.tsx",
    "packages/openfilm/studio/ui/src/components/No996OnboardingTour.tsx",
    "packages/openfilm/studio/ui/src/components/settings/ExtensionsSection.tsx",
    "packages/openfilm/studio/ui/src/components/TemplateStartDialog.tsx",
    "packages/openfilm/studio/ui/src/components/settings/LocalModels.tsx",
    "packages/openfilm/studio/ui/src/components/settings/ProvidersSection.tsx",
    "packages/openfilm/studio/ui/src/components/settings/AgentsSection.tsx",
    "packages/openfilm/studio/ui/src/components/settings/StorageGroup.tsx",
    "packages/openfilm/studio/ui/src/components/settings/DiagnosticsGroup.tsx",
    "packages/openfilm/studio/ui/src/components/settings/use-settings.ts",
    "packages/openfilm/studio/ui/src/components/library/LibraryDrawer.tsx",
    "packages/openfilm/studio/ui/src/lib/navigate.ts",
    "packages/openfilm/studio/ui/src/lib/providers.ts",
    "packages/openfilm/studio/ui/src/lib/no996-native-models.ts",
    "packages/openfilm/studio/ui/src/globals.css",
    "packages/openfilm/studio/ui/src/components/DesktopDialog.tsx",
    "packages/openfilm/studio/ui/src/components/WorkbenchAccount.tsx",
    "packages/openfilm/studio/ui/src/components/DiagnosticLogsDrawer.tsx",
    "packages/openfilm/studio/ui/src/components/WorkPreviewPane.tsx",
    "packages/openfilm/studio/ui/src/components/DesktopWorkbenchTabs.tsx",
    "packages/openfilm/studio/ui/src/components/ModeSwitcher.tsx",
    "plugins/canvas/src/index.tsx",
    "packages/openfilm/studio/ui/src/lib/hover-open.ts",
    "packages/openfilm/studio/ui/src/shell/ProjectFrame.tsx",
    "packages/openfilm/studio/ui/src/shell/workbenches.tsx",
    "packages/openfilm/studio/ui/src/lib/workbench-start.ts",
    "packages/openfilm/studio/ui/src/shell/project-read.ts",
    "packages/openfilm/studio/ui/src/lib/media-probes.ts",
    "packages/openfilm/studio/ui/src/api.ts",
    "packages/openfilm/studio/ui/src/lib/other-projects.ts",
    "packages/openfilm/studio/ui/src/shell/layout.tsx",
    "packages/openfilm/studio/ui/src/shell/desktop-home.tsx",
    "packages/openfilm/studio/server/library.mjs",
    "packages/openfilm/studio/ui/src/components/ProjectsLibrary.tsx",
    "packages/openfilm/studio/ui/src/components/ProjectSources.tsx",
    "packages/openfilm/studio/ui/src/lib/project-sources.ts",
    "packages/openfilm/studio/ui/src/lib/whats-new.ts",
    "packages/openfilm/studio/ui/src/components/SearchPalette.tsx",
    "packages/openfilm/studio/ui/src/i18n/index.ts",
    "packages/openfilm/studio/ui/src/i18n/en.ts",
    "packages/openfilm/studio/ui/src/i18n/zh-CN.ts",
    "packages/openfilm/studio/ui/src/i18n/es.ts",
    "packages/openfilm/studio/ui/src/i18n/ja.ts",
    "packages/openfilm/studio/ui/src/i18n/ko.ts",
    "packages/openfilm/studio/ui/src/components/settings/ModelsSection.tsx",
    "packages/openfilm/studio/ui/src/components/settings/SettingsModal.tsx",
    "packages/openfilm/studio/ui/src/components/settings/theme.ts",
    "packages/openfilm/studio/ui/src/components/settings/PluginSettings.tsx",
    "packages/openfilm/studio/ui/src/components/settings/PluginSettings.tsx",
    "packages/shared/src/no996-brand.ts",
    "packages/openfilm/studio/ui/src/components/ProjectsView.tsx",
    "packages/openfilm/studio/ui/src/components/ProjectPoster.tsx",
    "packages/openfilm/studio/ui/src/components/ProjectTabs.module.css",
    "packages/openfilm/studio/ui/src/components/ProjectsSidebar.tsx",
    "packages/openfilm/studio/ui/src/components/DesktopNavigation.tsx",
    "packages/openfilm/studio/ui/src/components/DesktopNavigation.module.css",
    "packages/openfilm/studio/ui/src/components/LibraryPage.tsx",
    "packages/openfilm/studio/ui/src/components/library/PluginsPane.tsx",
    "packages/openfilm/studio/ui/src/components/ProjectStarts.tsx",
    "packages/openfilm/studio/ui/src/components/AppMenu.tsx",
    "packages/openfilm/studio/ui/src/lib/plugins-window.ts",
    "packages/openfilm/studio/ui/src/components/No996TemplateLibrary.tsx",
    "packages/openfilm/studio/ui/src/components/No996TemplateRecipe.tsx",
    "packages/openfilm/studio/ui/src/lib/host.ts",
    "packages/openfilm/studio/ui/src/shell/top-bar.tsx",
    "plugins/cut/src/components/ProjectView.tsx",
    "plugins/cut/src/components/cover/CoverDesigner.tsx",
    "plugins/cut/src/components/cover/CoverInspector.tsx",
    "plugins/cut/src/components/cover/No996CoverDraft.tsx",
  "packages/openfilm/library/covers/",
  "packages/openfilm/studio/ui/src/components/ProjectCard.tsx",
  "packages/openfilm/studio/ui/src/components/settings/BrandSection.tsx",
  "plugins/film/server/covers.mjs",
  "plugins/film/server/covers.test.mjs",
  "packages/openfilm/studio/ui/src/components/WhatsNew.tsx"
];
  // An entry ending in / allows a whole folder we own (a library of templates, say);
  // everything else must match a path exactly.
  const isPatched = (path) => PATCHED.some(entry => entry.endsWith('/') ? path.startsWith(entry) : entry === path);
  // Include staged + unstaged edits, and brand-new files on the PATCHED
  // allowlist (plain --untracked-files=no would omit OnboardingGate-style adds).
  const porcelain = git(checkout, 'status', '--porcelain', '--untracked-files=all').toString('utf8')
    .split('\n').map(line => line.replace(/\r$/, '')).filter(Boolean);
  const dirty = [];
  for (const line of porcelain) {
    const path = line.slice(3).trim().replace(/ -> /, ' ').split(/\s+/).pop();
    if (!path) continue;
    if (!isPatched(path)) fail(`Upstream has unexpected local changes: ${path}`);
    dirty.push(path);
  }
  // `git diff HEAD` covers staged new files; plain `git diff` would miss them.
  // Untracked allowlist files need intent-to-add first, or they appear in dirty
  // but contribute zero bytes to the recorded patch (manifest/files drift).
  for (const path of dirty) {
    const mark = porcelain.find(line => line.slice(3).trim().replace(/ -> /, ' ').split(/\s+/).pop() === path);
    if (mark && mark.startsWith('??')) git(checkout, 'add', '-N', '--', path);
  }
  const patch = dirty.length ? git(checkout, 'diff', 'HEAD', '--', ...dirty) : Buffer.alloc(0);
  if (dirty.length && !patch.length) fail('The upstream patch is empty; refusing to record it.');
  for (const path of dirty) {
    if (!patch.toString('utf8').includes(`b/${path}`)) fail(`Recorded patch is missing ${path} (stage new files or use git add -N)`);
  }
  const desktop = JSON.parse(readFileSync(join(checkout, 'apps/desktop/package.json'), 'utf8'));
  if (desktop.version !== VERSION || desktop.name !== '@openfilm/desktop') fail('Unexpected upstream desktop package or version.');

  // Keep the installed adapter lightweight: retain the upstream license,
  // notices and lockfile, but rebuild source from the pinned Git commit rather
  // than shipping a second editable copy of the upstream application.
  const paths = [
    'LICENSE', 'THIRD_PARTY_NOTICES.md', 'package.json', 'pnpm-lock.yaml',
    'pnpm-workspace.yaml', 'apps/desktop/package.json',
  ];
  const entries = git(checkout, 'ls-tree', '-rz', '--full-tree', COMMIT, '--', ...paths)
    .toString('utf8').split('\0').filter(Boolean);
  const files = [];
  for (const entry of entries) {
    const match = /^(\d+) blob ([0-9a-f]+)\t(.+)$/.exec(entry);
    if (!match || !['100644', '100755'].includes(match[1])) fail('Unexpected upstream tree entry; refusing links or special files.');
    const path = match[3];
    if (path.split('/').some(part => part === '..' || part === '.' || !part)) fail('Unsafe source path.');
    files.push({ path: `source/${path}`, content: git(checkout, 'cat-file', 'blob', match[2]) });
  }
  for (const required of ['source/LICENSE', 'source/THIRD_PARTY_NOTICES.md', 'source/pnpm-lock.yaml', 'source/apps/desktop/package.json']) {
    if (!files.some(file => file.path === required || (required.endsWith('/') && file.path.startsWith(required)))) fail(`Missing upstream source: ${required}`);
  }

  // The Vite output is not tracked by Git. Restrict the input to a normal dist
  // tree and expected browser assets, and record hashes without claiming provenance.
  const dist = join(checkout, 'apps/desktop/shell/dist');
  function collect(directory, prefix = '') {
    regularDirectory(directory);
    for (const name of readdirSync(directory).sort()) {
      const path = join(directory, name);
      const relative = prefix ? `${prefix}/${name}` : name;
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) fail(`Links are not accepted in dist: ${relative}`);
      if (stat.isDirectory()) collect(path, relative);
      else if (stat.isFile() && ['.html', '.js', '.css', '.woff', '.woff2', '.ttf', '.otf', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.wasm', '.webm', '.mp4', '.mp3', '.wav', '.ogg'].includes(extname(name).toLowerCase())) {
        files.push({ path: `ui/${relative}`, content: readFileSync(path) });
      } else fail(`Unexpected dist entry: ${relative}`);
    }
  }
  collect(dist);
  // Check the actual bundle too: stale dist can survive a checkout change.
  const plugin = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));
  const log = readFileSync(join(packageRoot, 'CHANGELOG.md'), 'utf8').split(/^## /m)[1] ?? '';
  const [heading, ...lines] = log.trim().split(/\r?\n/);
  const [version, date] = heading.split(' — ');
  const notes = lines.filter(line => line.startsWith('- ')).map(line => line.slice(2));
  const source = readFileSync(join(checkout, 'packages/openfilm/studio/ui/src/lib/whats-new.ts'), 'utf8');
  const js = files.filter(file => file.path.endsWith('.js')).map(file => file.content.toString('utf8'));
  if (version !== plugin.version || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !notes.length ||
      !source.includes(`NO996_ANNOUNCEMENT_VERSION = '${version}'`) || !source.includes(`date: '${date}'`) ||
      JSON.stringify([...source.matchAll(/text: '([^']+)'/g)].map(match => match[1])) !== JSON.stringify(notes) ||
      !js.some(chunk => [version, date, ...notes].every(value => chunk.includes(value)))) {
    fail('Plugin version, current CHANGELOG.md, Studio announcement and compiled assets must match.');
  }
  if (!files.some(file => file.path === 'ui/index.html')) fail('Missing built shell/dist/index.html.');
  if (!files.some(file => /^ui\/assets\/.*\.js$/.test(file.path))) fail('Missing built shell JavaScript assets.');
  const manifest = {
    generator: 'packages/no996-editor/scripts/build-official-shell.mjs',
    version: VERSION,
    commit: COMMIT,
    upstream: { project: 'OpenFilm', desktopVersion: VERSION, commit: COMMIT, license: 'MIT', licenseFile: 'source/LICENSE' },
    build: {
      input: 'apps/desktop/shell/dist',
      description: 'Prebuilt Vite shell, not built or authenticated by this script. Build separately using the pinned upstream checkout and its lockfile.',
      sourceTrees: ['apps/desktop/shell', 'apps/desktop/chat/src', 'packages/openfilm/studio/ui/src', 'packages/shared'],
      dependencies: desktop.devDependencies,
      runtimeDependencies: desktop.dependencies,
      dependencyLock: 'source/pnpm-lock.yaml',
      notice: 'Third-party dependencies, bundled fonts, trademarks and their licenses require independent review before distribution.',
    },
    patch: dirty.length ? { files: dirty, diff: 'patch.diff' } : null,
    files: Object.fromEntries(files.map(file => [file.path, hash(file.content)])),
  };
  // The fork is one file's diff; keeping it beside the build makes the snapshot
  // reviewable without the checkout (and re-appliable on the next upgrade).
  if (dirty.length) files.push({ path: 'patch.diff', content: patch });
  files.push({ path: 'manifest.json', content: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`) });

  // Never replace any existing directory, including a previous run. This avoids
  // deleting or overwriting unrelated files and leaves partial failures visible.
  regularDirectory(join(packageRoot, 'vendor'));
  mkdirSync(destination);
  for (const file of files) {
    const output = join(destination, ...file.path.split('/'));
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, file.content, { flag: 'wx' });
  }
  console.log(`Created ${destination} (${files.length} files). Review licenses and build provenance before distribution.`);
}
try { main(); } catch (error) { console.error(`build-official-shell: ${error.message}`); process.exitCode = 1; }
