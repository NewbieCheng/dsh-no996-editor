/**
 * `no996_mode`: lets the AI explicitly report or transition the conversation's
 * active work phase (`chat` | `design` | `produce`) according to task complexity
 * or user approval, keeping the composer's mode pill in real-time sync.
 *
 * Two homes, one contract. A panel conversation keeps its mode in the studio's
 * `(projectId, conversation)` state; a conversation started from DSH's own
 * composer keeps it per session. The tool asks the adapter it was given, so the
 * model never has to know which kind of conversation it is in.
 */
import { EFFECTIVE_PHASES, WORK_MODE_META, normalizeWorkModeState } from '../native/work-mode.mjs';

const FALLBACK = Object.freeze({ mode: 'auto', effective: 'chat', autoExport: false, reason: '' });

export function createModeTool({
  isProjectAgent, projectOf, getMode, setMode,
  isFilmSession, getSessionMode, setSessionMode,
} = {}) {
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
      const agent = exec?.agent;
      const panel = typeof isProjectAgent === 'function' && isProjectAgent(agent) === true;
      const film = typeof isFilmSession === 'function' && isFilmSession(agent) === true;
      if (!panel && !film) {
        throw new Error('This tool is available only to a film conversation.');
      }
      const project = panel ? projectOf?.(agent) : undefined;
      if (panel && !project?.projectId) {
        throw new Error('This conversation is not bound to an OpenFilm project.');
      }
      const projectId = project?.projectId;
      const conversation = project?.conversation ?? '';

      const current = panel
        ? (typeof getMode === 'function' ? await getMode(projectId, conversation) : undefined)
        : (typeof getSessionMode === 'function' ? getSessionMode(agent) : undefined);
      const state = normalizeWorkModeState(current ?? FALLBACK);

      if (args?.mode !== undefined || args?.choice !== undefined || args?.autoExport !== undefined) {
        throw new Error('请由用户在输入框旁切换工作模式或自动导出设置。');
      }
      if (!args?.phase) {
        const exportLabel = state.autoExport ? '开启（完成后自动导出）' : '关闭（仅交付预览，由用户手动导出）';
        return {
          text: `当前工作模式：${WORK_MODE_META[state.mode]?.label ?? state.mode}（阶段：${state.effective}，自动导出：${exportLabel}）${state.reason ? ` — ${state.reason}` : ''}`,
        };
      }

      if (state.mode !== 'auto') throw new Error('当前是手动工作模式，请由用户切换。');
      if (!EFFECTIVE_PHASES.includes(args.phase)) throw new Error('未知的工作阶段。');
      const nextPhase = args.phase;
      const reason = typeof args?.reason === 'string' ? args.reason.trim().slice(0, 120) : '';

      const updated = panel
        ? (typeof setMode === 'function' ? await setMode(projectId, conversation, { effective: nextPhase, reason }) : undefined)
        : (typeof setSessionMode === 'function' ? await setSessionMode(agent, { effective: nextPhase, reason }) : undefined);
      if (!updated) throw new Error('剪辑会话模式暂不可用。');

      return {
        text: `已切换工作阶段：${WORK_MODE_META[updated.mode]?.label ?? updated.mode} · ${updated.effective}（自动导出：${updated.autoExport ? '开' : '关'}）${updated.reason ? `（${updated.reason}）` : ''}。`,
      };
    },
  };
}
