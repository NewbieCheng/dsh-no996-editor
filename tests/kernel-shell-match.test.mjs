// The pinned kernel and the bundled desktop shell must move together.
// `resolveOfficialShell()` refuses a shell whose manifest version differs from
// the installed openfilm version, and the refusal is not obvious from the panel:
// bootstrap answers 503, no project conversation can be opened, and the nine
// project tools disappear from the session. Upgrading the kernel alone broke
// exactly that once — this test is the tripwire.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { resolveOfficialShell } from '../src/official/official-shell.mjs';

test('the production loader accepts every bundled shell asset', async () => {
  assert.equal(await resolveOfficialShell(), fileURLToPath(new URL('../vendor/official-shell/ui', import.meta.url)));
});

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));

test('the pinned openfilm kernel matches the bundled desktop shell', () => {
  const pkg = read('package.json');
  const pinned = /^(?:https:\/\/registry\.npmjs\.org\/openfilm\/-\/openfilm-(\d+\.\d+\.\d+)\.tgz|file:vendor\/kernel\/openfilm-(\d+\.\d+\.\d+)(?:-no996\.\d+)?\.tgz|npm:@newbiecheng\/openfilm-kernel@(\d+\.\d+\.\d+)(?:-no996\.\d+)?|(\d+\.\d+\.\d+))$/
    .exec(String(pkg.dependencies.openfilm));
  assert.ok(pinned, 'dependencies.openfilm must be a pinned npmjs tarball URL or exact semver');
  const pinnedVersion = pinned[1] || pinned[2] || pinned[3] || pinned[4];
  const manifest = read('vendor/official-shell/manifest.json');
  assert.equal(manifest.version, pinnedVersion,
    'vendor/official-shell was built from a different OpenFilm than package.json pins: '
    + `kernel ${pinnedVersion} vs shell ${manifest.version}. Rebuild the shell (scripts/build-official-shell.mjs) `
    + 'or keep the kernel pin where the shell is.');
});

test('the bundled shell manifest names the commit it was built from', () => {
  const manifest = read('vendor/official-shell/manifest.json');
  assert.match(String(manifest.commit), /^[0-9a-f]{40}$/);
});
// The vendored shell is no longer a byte-for-byte upstream build: one file is
// patched so the composer menu can draw the permission row. The snapshot has to
// say so — a fork nobody can see is indistinguishable from a stale snapshot.
test('the shell snapshot declares its one upstream patch, or none at all', () => {
  const manifest = JSON.parse(readFileSync(new URL('../vendor/official-shell/manifest.json', import.meta.url), 'utf8'));
  const patchFile = new URL('../vendor/official-shell/patch.diff', import.meta.url);
  if (!manifest.patch) {
    assert.equal(existsSync(patchFile), false, 'a patch.diff without manifest.patch is an unrecorded fork');
    return;
  }
  assert.ok(Array.isArray(manifest.patch.files) && manifest.patch.files.length > 0, 'the patch must name the files it changes');
  // Both edits and WorkModePill carry the native chat UI extensions.
  for (const required of ['apps/desktop/chat/src/components/ModelPopover.tsx', 'apps/desktop/chat/src/components/WorkModePill.tsx', 'apps/desktop/chat/src/lib/agent-menu-rows.ts']) {
    assert.ok(manifest.patch.files.includes(required), 'the patch must include ' + required);
  }
  assert.equal(existsSync(patchFile), true, 'manifest.patch must ship as patch.diff');
  const diff = readFileSync(patchFile, 'utf8');
  assert.match(diff, /^diff --git /m);
  for (const file of manifest.patch.files) assert.ok(diff.includes('b/' + file), 'patch.diff must carry ' + file);
  assert.match(diff, /category === 'permission'/, 'the recorded diff must include the permission row');
  assert.match(diff, /data-agent-option-level/, 'and the one-level menu');
  assert.match(diff, /data-agent-search/, 'and its search box');
  assert.match(diff, /data-agent-choice-group/, 'and the model menu grouped by provider');
  assert.match(diff, /data-session-delete/, 'and a conversation that can be deleted');
  // The panel shows what the agent thought: the bridge passes the reasoning text through, the
  // transcript keeps a thought row, and the row renders. All four links must stay in the patch.
  for (const file of [
    'apps/desktop/chat/src/lib/agent-transcript.ts',
    'apps/desktop/chat/src/lib/local-agent-run.ts',
    'apps/desktop/chat/src/components/AgentActivityRow.tsx',
    'packages/shared/src/contract.ts',
  ]) {
    assert.ok(manifest.patch.files.includes(file), 'the patch must include ' + file);
  }
  assert.match(diff, /data-thought/, 'the thought block must be rendered');
  assert.match(diff, /agent_thought_chunk/, 'and fed from the agent thought chunks');

  // The panel says what actually ran: the real tool name travels beside the closed act, and the
  // row prints it. A picture the agent made is drawn in the transcript, not left as a file name.
  for (const file of [
    'apps/desktop/chat/src/components/Markdown.tsx',
    'packages/shared/src/markdown-blocks.ts',
  ]) {
    assert.ok(manifest.patch.files.includes(file), 'the patch must include ' + file);
  }
  assert.match(diff, /data-tool-name/, 'the act row must print the tool name');
  assert.match(diff, /toolName/, 'and the bridge must be able to pass it in');
  // Host MCP is named no996-openfilm; without this, tool rows are dropped as "foreign MCP".
  assert.match(diff, /no996-openfilm/, 'ourToolName must recognize the Host MCP server name');
  // Host no996_* (and legacy openfilm_*) tools aren't in upstream's act catalog; mapping them to lasting acts
  // (not ephemeral working) is what makes "转写/分镜" show as tool rows instead of "正在处理".
  assert.match(diff, /hostOpenfilmActivity/, 'Host MCP tools must map to lasting act rows');
  assert.match(diff, /case 'transcribe':/, 'transcribe must be in the Host act map');
  assert.match(diff, /case 'fonts':/, 'fonts must be in the Host act map');
  assert.match(diff, /no996\|openfilm/, 'ourToolName and hostOpenfilmActivity must accept both no996_* and legacy openfilm_*');
  assert.match(diff, /ContextUsage/, 'composer footer must include the context usage control');
  assert.match(diff, /composer\.contextUsed/, 'context usage must have i18n');
  assert.match(diff, /kind: 'image'/, 'an empty-label markdown link is a picture');
  assert.match(diff, /InlinePicture/, 'and the transcript draws it');

  // The former film-type gate is retained for patch history but not mounted.
  // New and example projects share Studio's native Projects/Examples window.
  assert.doesNotMatch(diff, /^\+.*<OnboardingGate\b/m, 'the old first-run gate must stay unmounted');
  assert.match(diff, /localTemplates/, 'template kinds resolve through the local template registry');
  assert.match(diff, /No996TemplateLibrary/, 'product templates mount the native template library');
  assert.match(diff, /onCreate/, 'template creation goes through the native project flow');

  // The product deliberately turns off only the upstream Community starter.
  assert.ok(manifest.patch.files.includes('apps/desktop/chat/src/components/ProjectStarters.tsx'));
  assert.match(diff, /^-.*id: 'community'/m);
  assert.doesNotMatch(diff, /^\+.*id: 'community'/m);
  // Pane bar no longer repeats editor.title — empty-state h2 keeps the name.
  assert.doesNotMatch(diff, /data-editor-title/, 'pane bar must not duplicate the empty-state title');
  // 0.4.0 draws its own starter chips in place of our drop box, so `editor.dropHint`
  // ships unused; the locale still names the editor for the composer copy.
  assert.match(diff, /AI 剪辑员工/, 'zh-CN must name the editor');
});
