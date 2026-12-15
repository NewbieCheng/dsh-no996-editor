/**
 * Host-side dispatch of one film child per work item, over the DSH `subagents`
 * service — the seam every profile built on `@deepseek-ai/dsh-base` already
 * mounts (`subagent`, `subagent-spawn-in-process` as `spawn`, `subagent-fork-in-process` as `fork`).
 *
 * Why this module exists instead of a model-facing tool: our editing preset is a
 * whitelist and deliberately does NOT include `subagent`, so the model cannot
 * spawn anything on its own. The batch Host decides how many children a request
 * creates, with which preset and which working directory, and records the
 * resulting ids. Nothing here is a sandbox or a delivery proof.
 *
 * Contract (DSH 0.2.2-rc.5, read from `@deepseek-ai/dsh-subagent`):
 *   startActivation({ provider, label, name?, childId?, signal, delivery,
 *                     cwd?, agentPreset?, prompt, parent, agentOptions?,
 *                     outputSchema?, maxDepth? })
 *     → { childId, name, messageId?, result, dispose }
 *   sendMessage(sender: Agent, targetId: SessionId, content: ContentBlock[],
 *               { signal }) → MessageId
 * A local (`spawn`) child accepts later messages and supports cold recovery;
 * `delivery: 'parent'` asks for the model-facing completion notice. Only the
 * spawn provider declares `capabilities.agentPreset` and
 * `inheritsParentContext: false`, which is exactly the pair a per-child preset
 * needs — `fork` inherits the parent conversation and is therefore refused for
 * an independent preset by `dsh-tool-subagent`, and we apply the same rule here.
 */

/** The preset a film child runs under; same one the editing conversation uses. */
export const FILM_CHILD_PRESET = 'openfilm-video-editing';

/** Provider name registered by `@deepseek-ai/dsh-subagent-spawn-in-process`. */
export const FILM_CHILD_PROVIDER = 'spawn';

export const DISPATCH_CODES = Object.freeze({
  UNAVAILABLE: 'SUBAGENTS_UNAVAILABLE',
  PROVIDER_MISSING: 'SUBAGENT_PROVIDER_MISSING',
  PRESET_UNSUPPORTED: 'SUBAGENT_PRESET_UNSUPPORTED',
  PARENT_REQUIRED: 'SUBAGENT_PARENT_REQUIRED',
  PROMPT_REQUIRED: 'SUBAGENT_PROMPT_REQUIRED',
  CHILD_REQUIRED: 'SUBAGENT_CHILD_REQUIRED',
  START_FAILED: 'SUBAGENT_START_FAILED',
  MESSAGE_FAILED: 'SUBAGENT_MESSAGE_FAILED',
});

const fail = (code, message) => Object.assign(new Error(message), { code });

const textOf = value => (typeof value === 'string' ? value.trim() : '');

function stopOf(signal) {
  return Boolean(signal && signal.aborted === true);
}

/**
 * Whether this Host can dispatch a film child at all. Read-only: it never
 * registers, mounts or resumes anything, and a false answer is a normal
 * capability report rather than an error.
 *
 * @param {{ getProvider?: Function, startActivation?: Function } | undefined} subagents
 * @param {string} [provider]
 * @returns {{ ok: true, provider: string, capabilities: object } | { ok: false, code: string, reason: string }}
 */
export function describeDispatchSupport(subagents, provider = FILM_CHILD_PROVIDER) {
  if (!subagents || typeof subagents.getProvider !== 'function' || typeof subagents.startActivation !== 'function') {
    return { ok: false, code: DISPATCH_CODES.UNAVAILABLE, reason: 'the DSH subagents service is not mounted in this profile' };
  }
  let instance;
  try {
    instance = subagents.getProvider(provider);
  } catch {
    instance = undefined;
  }
  if (!instance) {
    return { ok: false, code: DISPATCH_CODES.PROVIDER_MISSING, reason: `subagent provider "${provider}" is not registered` };
  }
  const capabilities = instance.capabilities ?? {};
  // The same rule dsh-tool-subagent enforces: an independent preset needs a
  // provider that can select one AND that does not inherit the parent context.
  if (capabilities.agentPreset !== true || instance.inheritsParentContext === true) {
    return {
      ok: false,
      code: DISPATCH_CODES.PRESET_UNSUPPORTED,
      reason: `subagent provider "${provider}" cannot select an independent agent preset`,
    };
  }
  return { ok: true, provider, capabilities };
}

function requireSupport(subagents, provider) {
  const support = describeDispatchSupport(subagents, provider);
  if (support.ok) return support;
  throw fail(support.code, support.reason);
}

/**
 * Start one film child: a fresh local agent, its own session, the film preset,
 * and the work item's own directory. The caller keeps `childId` and persists it
 * — that id, not the model's answer, is what later edits and messages address.
 *
 * @param {object} options
 * @param {object} options.subagents  live `ctx.get('subagents')`
 * @param {object} options.parent     live Agent the child is created under
 * @param {string} options.prompt     the first instruction
 * @param {string} [options.cwd]      the work item's own root
 * @param {string} [options.label]    user-facing card label
 * @param {string} [options.name]     stable tree name
 * @param {AbortSignal} [options.signal]
 * @param {string} [options.agentPreset]
 * @param {string} [options.provider]
 */
export async function startFilmChild({
  subagents, parent, prompt, cwd, label, name, signal, agentPreset = FILM_CHILD_PRESET, provider = FILM_CHILD_PROVIDER,
} = {}) {
  const support = requireSupport(subagents, provider);
  if (!parent || typeof parent !== 'object') throw fail(DISPATCH_CODES.PARENT_REQUIRED, 'a live parent agent is required');
  const text = textOf(prompt);
  if (!text) throw fail(DISPATCH_CODES.PROMPT_REQUIRED, 'the first instruction cannot be empty');
  if (stopOf(signal)) throw fail(DISPATCH_CODES.START_FAILED, 'the dispatch was cancelled before it started');

  let activation;
  try {
    activation = await subagents.startActivation({
      provider: support.provider,
      label: label || name || 'film',
      ...(name ? { name } : {}),
      ...(typeof cwd === 'string' && cwd ? { cwd } : {}),
      agentPreset,
      prompt: [{ type: 'text', text }],
      parent,
      signal: signal ?? new AbortController().signal,
      delivery: 'parent',
    });
  } catch (failure) {
    const message = textOf(failure?.message) || 'the child could not be started';
    throw Object.assign(fail(DISPATCH_CODES.START_FAILED, message), { cause: failure });
  }
  const childId = textOf(activation?.childId);
  // A local child is promised a message id; without the session id nothing can
  // be addressed later, so this is reported instead of guessed from `name`.
  if (!childId) throw fail(DISPATCH_CODES.START_FAILED, 'the provider returned no child session id');
  return {
    childId,
    name: textOf(activation?.name),
    messageId: textOf(activation?.messageId),
    ...(typeof activation?.result?.then === 'function' ? { result: activation.result } : {}),
    dispose: typeof activation?.dispose === 'function' ? activation.dispose : null,
  };
}

/**
 * Send a later instruction to an existing child. `sender` is the agent the
 * message is attributed to — the model-facing path must keep the real sender so
 * the child's history shows who spoke; a user's own message goes through the
 * service `prompt` path instead, never through here.
 *
 * @param {object} options
 * @param {object} options.subagents
 * @param {object} options.sender
 * @param {string} options.childId
 * @param {string} options.text
 * @param {AbortSignal} [options.signal]
 */
export async function continueFilmChild({ subagents, sender, childId, text, signal } = {}) {
  if (!subagents || typeof subagents.sendMessage !== 'function') {
    throw fail(DISPATCH_CODES.UNAVAILABLE, 'the DSH subagents service is not mounted in this profile');
  }
  if (!sender || typeof sender !== 'object') throw fail(DISPATCH_CODES.PARENT_REQUIRED, 'a live sending agent is required');
  const target = textOf(childId);
  if (!target) throw fail(DISPATCH_CODES.CHILD_REQUIRED, 'the work item has no child session yet');
  const body = textOf(text);
  if (!body) throw fail(DISPATCH_CODES.PROMPT_REQUIRED, 'the instruction cannot be empty');
  if (stopOf(signal)) throw fail(DISPATCH_CODES.MESSAGE_FAILED, 'the message was cancelled before it was sent');
  try {
    const messageId = await subagents.sendMessage(sender, target, [{ type: 'text', text: body }], {
      signal: signal ?? new AbortController().signal,
    });
    return { childId: target, messageId: textOf(messageId) };
  } catch (failure) {
    const message = textOf(failure?.message) || 'the child did not accept the message';
    throw Object.assign(fail(DISPATCH_CODES.MESSAGE_FAILED, message), { cause: failure });
  }
}
