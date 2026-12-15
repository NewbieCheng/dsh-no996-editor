/**
 * Unified registration of film tools with order-independent scope preparation,
 * step-policy `when` predicates, and pre-execution `authorizeAction` guards.
 */
import { catalogEntryOf } from '../tools/film-tool-catalog.mjs';
import { authorizeAction, decide } from '../native/step-policy.mjs';
import { isFilmAgent, phaseOfState } from '../native/mode-policy.mjs';

/**
 * Create a registration helper bound to the Host controller's dependencies.
 *
 * Every registered tool calls `prepareFilmScope(agent, signal)` inside `when`,
 * eliminating any dependency on `no996_guide` being registered first.
 */
export function createFilmToolRegistrar({
  ctx,
  ensureAgentBinding,
  isProjectAgent,
  projectOfAgent,
  isChildWorkAgent,
  canWriteWork,
  getModeSync,
  capabilities,
  runtimePreview,
  onTrace,
}) {
  const presets = () => ctx.get?.('agentPresets') ?? ctx.agentPresets;

  async function buildSnapshot(agent, signal) {
    if (!agent || signal?.aborted) {
      return { isFilmPreset: false, scope: 'unknown', phase: undefined };
    }
    const filmPreset = isFilmAgent(agent, presets());
    if (!filmPreset) {
      return { isFilmPreset: false, scope: 'unknown', phase: undefined };
    }

    // Order-independent coalesced binding restoration.
    if (typeof ensureAgentBinding === 'function') {
      try { await ensureAgentBinding(agent, signal); } catch { /* stay conservative */ }
    }
    if (signal?.aborted) {
      return { isFilmPreset: true, scope: 'unknown', phase: undefined };
    }

    const bound = typeof isProjectAgent === 'function' && isProjectAgent(agent) === true;
    const binding = bound ? projectOfAgent?.(agent) : undefined;
    const isChild = bound && typeof isChildWorkAgent === 'function' && isChildWorkAgent(agent) === true;
    const scope = bound && binding?.projectId ? (isChild ? 'work' : 'bound') : 'native';

    let modeState;
    try {
      modeState = typeof getModeSync === 'function' ? getModeSync(agent, binding) : undefined;
    } catch {
      modeState = undefined;
    }
    const phase = modeState ? phaseOfState(modeState) : 'chat';

    let stageActive = false;
    if (bound && binding?.projectId && runtimePreview && typeof runtimePreview.read === 'function') {
      try {
        stageActive = Boolean(await runtimePreview.read(binding.projectId));
      } catch {
        stageActive = false;
      }
    }

    return {
      isFilmPreset: true,
      scope,
      phase,
      stageActive,
      isChildWork: isChild,
      binding,
    };
  }

  function wrapWithActionGuard(tool, entry) {
    if (!entry || typeof tool?.execute !== 'function') return tool;
    const originalExecute = tool.execute.bind(tool);
    return {
      ...tool,
      async execute(args, exec) {
        const startedAt = Date.now();
        const snapshot = await buildSnapshot(exec?.agent, exec?.signal);
        const decision = authorizeAction(entry, args, snapshot);
        if (decision.allow && snapshot.isChildWork && decision.effects.some(effect => ['write', 'export', 'dispatch', 'network'].includes(effect))) {
          if (await canWriteWork?.(exec.agent, snapshot.binding) !== true) {
            throw Object.assign(new Error('作品身份或任务归属尚未核实，未执行写入。'), { code: 'BATCH_WRITE_UNVERIFIED' });
          }
        }
        if (!decision.allow) {
          onTrace?.('TOOL_RESULT', {
            tool: entry.name,
            outcome: 'denied',
            reasonCode: decision.reasonCode,
            retryable: false,
            durationMs: Date.now() - startedAt,
          });
          throw Object.assign(
            new Error(`当前模式（${snapshot.phase || 'chat'}）或会话范围不允许执行 ${entry.name}（${decision.reasonCode}）。`),
            { code: decision.reasonCode, retryable: false, nextAction: decision.nextAction || 'WAIT_USER' },
          );
        }
        try {
          const result = await originalExecute(args, exec);
          onTrace?.('TOOL_RESULT', {
            tool: entry.name,
            outcome: 'ok',
            retryable: false,
            durationMs: Date.now() - startedAt,
          });
          return result;
        } catch (error) {
          onTrace?.('TOOL_RESULT', {
            tool: entry.name,
            outcome: 'error',
            reasonCode: String(error?.code || 'TOOL_ERROR').slice(0, 48),
            retryable: Boolean(error?.retryable),
            durationMs: Date.now() - startedAt,
          });
          throw error;
        }
      },
    };
  }

  function registerTool(tool, { useCapability = true, scopePredicate } = {}) {
    const entry = catalogEntryOf(tool.name);
    const wrapped = wrapWithActionGuard(tool, entry);
    const finalTool = useCapability && capabilities
      ? capabilities.wrap(wrapped, scopePredicate || isProjectAgent)
      : wrapped;

    return ctx.tools.register(finalTool, {
      when: async ({ agent, signal }) => {
        const snapshot = await buildSnapshot(agent, signal);
        if (!entry) return snapshot.isFilmPreset && snapshot.scope !== 'unknown';
        const decision = decide(entry, snapshot);
        if (!decision.allow) return false;
        if (useCapability && capabilities) {
          const vis = await capabilities.visible(tool.name).catch(() => false);
          if (!vis) return false;
        }
        return true;
      },
    });
  }

  return Object.freeze({
    buildSnapshot,
    registerTool,
  });
}
