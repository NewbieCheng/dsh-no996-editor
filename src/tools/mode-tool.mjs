/**
 * `no996_mode`: lets the AI explicitly report or transition the conversation's
 * active work phase (`chat` | `design` | `produce`) according to task complexity
 * or user approval, keeping the left chat composer's WorkModePill in real-time sync.
 */
import { EFFECTIVE_PHASES, WORK_MODE_META } from '../native/work-mode.mjs';

export function createModeTool({ isProjectAgent, projectOf, getMode, setMode } = {}) {
  return {
    name: 'no996_mode',
    description: 'Inspect or switch this conversation\'s active work phase (`chat` for Q&A/small edits, `design` for director planning & storyboard design before building, `produce` for full execution & 100-pt quality verification). Only update the effective phase in `auto` mode. The user changes manually selected modes in the composer.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        phase: { type: 'string', enum: [...EFFECTIVE_PHASES], description: 'Target active phase for the current work.' },
        reason: { type: 'string', description: 'Short Chinese reason shown/logged for why the mode switched.' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['text'],
        properties: { text: { type: 'string' } },
      },
      render: (_args, value) => [{ type: 'text', text: value?.text ?? '' }],
    },
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (typeof isProjectAgent !== 'function' || isProjectAgent(exec?.agent) !== true) {
        throw new Error('This tool is available only to a conversation bound to an OpenFilm project.');
      }
      const project = projectOf?.(exec.agent);
      if (!project?.projectId) {
        throw new Error('This conversation is not bound to an OpenFilm project.');
      }
      const conversation = project.conversation ?? '';
      const current = typeof getMode === 'function'
        ? await getMode(project.projectId, conversation)
        : { mode: 'auto', effective: 'chat', reason: '' };

      if (args?.mode !== undefined) throw new Error('请由用户在输入框旁切换工作模式。');
      if (!args?.phase) {
        const exportLabel = current.autoExport ? '开启（完成后自动导出）' : '关闭（仅交付预览，由用户手动导出）';
        return {
          text: `当前工作模式：${WORK_MODE_META[current.mode]?.label ?? current.mode}（阶段：${current.effective}，自动导出：${exportLabel}）${current.reason ? ` — ${current.reason}` : ''}`,
        };
      }

      if (current.mode !== 'auto') throw new Error('当前是手动工作模式，请由用户切换。');
      if (!EFFECTIVE_PHASES.includes(args.phase)) throw new Error('未知的工作阶段。');
      if (typeof setMode !== 'function') throw new Error('剪辑会话模式暂不可用。');
      const nextPhase = args.phase;
      const reason = typeof args?.reason === 'string' ? args.reason.trim().slice(0, 120) : '';

      const updated = await setMode(project.projectId, conversation, { effective: nextPhase, reason });
      if (!updated) throw new Error('剪辑会话模式暂不可用。');

      return {
        text: `已切换工作阶段：${WORK_MODE_META[updated.mode]?.label ?? updated.mode} · ${updated.effective}（自动导出：${updated.autoExport ? '开' : '关'}）${updated.reason ? `（${updated.reason}）` : ''}。`,
      };
    },
  };
}
