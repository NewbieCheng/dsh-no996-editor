import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_STARTERS, STARTER_IDS, createProjectStarters, starterPromptsFor } from '../src/native/starter-prompts.mjs';
import { createOfficialChatRpc } from '../src/official/official-chat-rpc.mjs';

test('starter RPC handles a verified project without film.html and refuses unknown IDs', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'no996-starters-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = { load() {}, saveSessions() {}, saveTurn() {} };
  const dispatch = createOfficialChatRpc(store, null, { starters: createProjectStarters(async id => {
    if (id !== 'project1') throw new Error('Project unavailable');
    return { path: dir };
  }) });
  assert.deepEqual(await dispatch('chat:starters', { projectId: 'project1' }), { ids: starterPromptsFor({}) });
  await mkdir(join(dir, '.film'));
  await writeFile(join(dir, '.film', 'storyboard.json'), '{}');
  assert.deepEqual(await dispatch('chat:starters', { projectId: 'project1' }), { ids: starterPromptsFor({ hasStoryboard: true }) });
  await assert.rejects(dispatch('chat:starters', { projectId: 'unknown1' }), { code: 'OFFICIAL_CHAT_UNAVAILABLE' });
});

test('a new project offers five relevant openers', () => {
  assert.deepEqual(starterPromptsFor({}), ['from-talking', 'hands-off', 'from-script', 'from-template', 'guide-me']);
  assert.deepEqual(starterPromptsFor({ hasAssets: true }), starterPromptsFor({}), 'assets alone do not change the advice');
});

test('an edited film offers the cutting set, a storyboard-only one offers its own', () => {
  assert.deepEqual(starterPromptsFor({ hasClips: true }), ['plan-cut', 'hands-off', 'review-film', 'pacing-fix', 'guide-me']);
  assert.deepEqual(starterPromptsFor({ hasStoryboard: true }), ['follow-storyboard', 'from-script', 'pacing-fix', 'new-opening', 'guide-me']);
  assert.deepEqual(starterPromptsFor({ hasStoryboard: true, hasClips: true }), ['plan-cut', 'hands-off', 'review-film', 'pacing-fix', 'guide-me'],
    'once there are clips, the cutting advice wins');
});

test('ids are stable, bounded and never invented', () => {
  for (const state of [{}, { hasClips: true }, { hasStoryboard: true }]) {
    const ids = starterPromptsFor(state);
    assert.equal(ids.length, MAX_STARTERS);
    for (const id of ids) assert.ok(STARTER_IDS.includes(id));
  }
  assert.deepEqual(starterPromptsFor({ hasClips: 'yes' }), ['from-talking', 'hands-off', 'from-script', 'from-template', 'guide-me'],
    'only literal true counts; a truthy string is not a state');
});
