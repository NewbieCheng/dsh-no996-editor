import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DISPATCH_CODES,
  FILM_CHILD_PRESET,
  continueFilmChild,
  describeDispatchSupport,
  startFilmChild,
} from '../src/batch/subagent-dispatch.mjs';

const parent = { sessionId: 'parent-session' };
const sender = { sessionId: 'lead-session' };

/** A stand-in for ctx.get('subagents') that records what the Host asked for. */
function service({ provider = 'spawn', capabilities = { agentPreset: true }, inheritsParentContext = false, activation } = {}) {
  const calls = [];
  return {
    calls,
    getProvider(name) {
      if (name !== provider) return undefined;
      return { name, capabilities, inheritsParentContext };
    },
    async startActivation(spec) {
      calls.push({ kind: 'start', spec });
      if (activation) return activation;
      return { childId: 'child-a', name: spec.name ?? 'agent-1', messageId: 'message-1', dispose() {} };
    },
    async sendMessage(who, target, content, options) {
      calls.push({ kind: 'message', who, target, content, options });
      return 'message-2';
    },
  };
}

test('a mounted spawn provider is the supported dispatch path', () => {
  const support = describeDispatchSupport(service());
  assert.equal(support.ok, true);
  assert.equal(support.provider, 'spawn');
  assert.equal(support.capabilities.agentPreset, true);
});

test('a missing service, provider, or independent-preset capability is reported, not thrown', () => {
  assert.deepEqual(describeDispatchSupport(undefined), {
    ok: false, code: DISPATCH_CODES.UNAVAILABLE, reason: 'the DSH subagents service is not mounted in this profile',
  });
  assert.equal(describeDispatchSupport(service({ provider: 'codex' })).code, DISPATCH_CODES.PROVIDER_MISSING);
  assert.equal(
    describeDispatchSupport(service({ capabilities: { agentPreset: false } })).code,
    DISPATCH_CODES.PRESET_UNSUPPORTED,
    'a provider that cannot select a preset must not be used for a film child',
  );
  assert.equal(
    describeDispatchSupport(service({ inheritsParentContext: true })).code,
    DISPATCH_CODES.PRESET_UNSUPPORTED,
    'an inheriting child shares the parent conversation, which the film preset forbids',
  );
});

test('starting a child passes the preset, the work directory, and the text once', async () => {
  const subagents = service();
  const started = await startFilmChild({
    subagents,
    parent,
    prompt: '  cut the first take  ',
    cwd: 'D:/films/batch-1/b',
    label: '影片 B',
    name: 'film-b',
  });
  assert.deepEqual(started, { childId: 'child-a', name: 'film-b', messageId: 'message-1', dispose: started.dispose });
  assert.equal(typeof started.dispose, 'function');
  const [call] = subagents.calls;
  assert.equal(call.spec.provider, 'spawn');
  assert.equal(call.spec.label, '影片 B');
  assert.equal(call.spec.name, 'film-b');
  assert.equal(call.spec.cwd, 'D:/films/batch-1/b');
  assert.equal(call.spec.agentPreset, FILM_CHILD_PRESET);
  assert.equal(call.spec.delivery, 'parent');
  assert.deepEqual(call.spec.prompt, [{ type: 'text', text: 'cut the first take' }]);
  assert.equal(call.spec.parent, parent);
});

test('no directory is invented when the work item has none', async () => {
  const subagents = service();
  await startFilmChild({ subagents, parent, prompt: 'make one film' });
  assert.equal('cwd' in subagents.calls[0].spec, false);
  assert.equal(subagents.calls[0].spec.label, 'film', 'the card label falls back to a plain word');
});

test('refusals keep their own codes and never start a child', async () => {
  const missing = service({ provider: 'codex' });
  await assert.rejects(startFilmChild({ subagents: missing, parent, prompt: 'go' }), error => {
    assert.equal(error.code, DISPATCH_CODES.PROVIDER_MISSING);
    return true;
  });
  assert.equal(missing.calls.length, 0);

  const subagents = service();
  await assert.rejects(startFilmChild({ subagents, parent, prompt: '   ' }), error => {
    assert.equal(error.code, DISPATCH_CODES.PROMPT_REQUIRED);
    return true;
  });
  await assert.rejects(startFilmChild({ subagents, prompt: 'go' }), error => {
    assert.equal(error.code, DISPATCH_CODES.PARENT_REQUIRED);
    return true;
  });
  const cancelled = AbortSignal.abort();
  await assert.rejects(startFilmChild({ subagents, parent, prompt: 'go', signal: cancelled }), error => {
    assert.equal(error.code, DISPATCH_CODES.START_FAILED);
    return true;
  });
  assert.equal(subagents.calls.length, 0, 'a refused dispatch must not reach the provider');
});

test('an activation without a session id is a failure, not a guessed child', async () => {
  const subagents = service({ activation: { name: 'agent-1', messageId: 'message-1' } });
  await assert.rejects(startFilmChild({ subagents, parent, prompt: 'go' }), error => {
    assert.equal(error.code, DISPATCH_CODES.START_FAILED);
    assert.match(error.message, /child session id/);
    return true;
  });
});

test('a later instruction keeps the real sender and the addressed child', async () => {
  const subagents = service();
  const sent = await continueFilmChild({ subagents, sender, childId: ' child-a ', text: '字幕上移 10px' });
  assert.deepEqual(sent, { childId: 'child-a', messageId: 'message-2' });
  const [call] = subagents.calls;
  assert.equal(call.who, sender, 'the model path must not attribute the message to the user');
  assert.equal(call.target, 'child-a');
  assert.deepEqual(call.content, [{ type: 'text', text: '字幕上移 10px' }]);
  assert.equal(call.options.signal instanceof AbortSignal, true);
});

test('a message to an unknown or empty child is refused before the service is called', async () => {
  const subagents = service();
  await assert.rejects(continueFilmChild({ subagents, sender, childId: '', text: 'go' }), error => {
    assert.equal(error.code, DISPATCH_CODES.CHILD_REQUIRED);
    return true;
  });
  await assert.rejects(continueFilmChild({ subagents, sender, childId: 'child-a', text: ' ' }), error => {
    assert.equal(error.code, DISPATCH_CODES.PROMPT_REQUIRED);
    return true;
  });
  assert.equal(subagents.calls.length, 0);
});

test('a provider failure surfaces as one code with its cause kept', async () => {
  const subagents = service();
  subagents.startActivation = async () => { throw new Error('provider exploded'); };
  await assert.rejects(startFilmChild({ subagents, parent, prompt: 'go' }), error => {
    assert.equal(error.code, DISPATCH_CODES.START_FAILED);
    assert.match(error.message, /provider exploded/);
    assert.equal(error.cause?.message, 'provider exploded');
    return true;
  });
});
