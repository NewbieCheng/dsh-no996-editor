import test from 'node:test';
import assert from 'node:assert/strict';
import { hasCurrentSimpleQuestion, setSimpleQuestionHint } from '../src/native/film-prompt-context.mjs';

test('question hints are scoped, fail safe and dispose by exact registration', () => {
  const oldAgent = { id: 'same-session' };
  const newAgent = { id: 'same-session' };
  let firstStep = true;
  const disposeOld = setSimpleQuestionHint(oldAgent, () => firstStep);
  assert.equal(hasCurrentSimpleQuestion(oldAgent), true);
  assert.equal(hasCurrentSimpleQuestion(newAgent), false, 'session ids do not share hints');
  firstStep = false;
  assert.equal(hasCurrentSimpleQuestion(oldAgent), false, 'the boundary can invalidate the hint');
  const disposeNew = setSimpleQuestionHint(newAgent, () => true);
  disposeOld();
  assert.equal(hasCurrentSimpleQuestion(newAgent), true, 'old Agent disposal cannot clear a replacement');
  const stale = setSimpleQuestionHint(newAgent, () => false);
  const latest = setSimpleQuestionHint(newAgent, () => true);
  stale();
  disposeNew();
  assert.equal(hasCurrentSimpleQuestion(newAgent), true, 'an older registration cannot clear the current one');
  latest();
  assert.equal(hasCurrentSimpleQuestion(newAgent), false);
  const broken = setSimpleQuestionHint(oldAgent, () => { throw new Error('missing boundary'); });
  assert.equal(hasCurrentSimpleQuestion(oldAgent), false, 'failed inspection retains the full prompt');
  broken();
});
