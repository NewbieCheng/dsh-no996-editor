import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_STARTERS, STARTER_IDS, starterPromptsFor } from '../src/native/starter-prompts.mjs';

test('a new project offers three relevant openers', () => {
  assert.deepEqual(starterPromptsFor({}), ['start-brief', 'explore-kinds', 'from-template']);
  assert.deepEqual(starterPromptsFor({ hasAssets: true }), starterPromptsFor({}), 'assets alone do not change the advice');
});

test('an edited film offers the cutting set, a storyboard-only one offers its own', () => {
  assert.deepEqual(starterPromptsFor({ hasClips: true }), ['plan-cut', 'follow-plan', 'review-film']);
  assert.deepEqual(starterPromptsFor({ hasStoryboard: true }), ['follow-storyboard', 'pacing-fix', 'new-opening']);
  assert.deepEqual(starterPromptsFor({ hasStoryboard: true, hasClips: true }), ['plan-cut', 'follow-plan', 'review-film'],
    'once there are clips, the cutting advice wins');
});

test('ids are stable, bounded and never invented', () => {
  for (const state of [{}, { hasClips: true }, { hasStoryboard: true }]) {
    const ids = starterPromptsFor(state);
    assert.equal(ids.length, MAX_STARTERS);
    for (const id of ids) assert.ok(STARTER_IDS.includes(id));
  }
  assert.deepEqual(starterPromptsFor({ hasClips: 'yes' }), ['start-brief', 'explore-kinds', 'from-template'],
    'only literal true counts; a truthy string is not a state');
});
