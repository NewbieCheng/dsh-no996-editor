/**
 * Session-scoped 4-tier work mode state machine for OpenFilm conversations.
 *
 * Keeps ONE stable DSH agent preset (`openfilm-video-editing`) so tool/skill isolation
 * and conversation context are never torn down across mode transitions. The Host
 * owns mode state per `(projectId, conversation)`, renders a scoped model context,
 * and pushes live `mode_update` SSE frames when the user or `no996_mode` changes phase.
 */

export const WORK_MODES = Object.freeze(['auto', 'chat', 'design', 'batch', 'produce']);
export const EFFECTIVE_PHASES = Object.freeze(['chat', 'design', 'produce']);

/**
 * Which phase a mode runs in. `batch` deliberately maps to `chat`: it must talk
 * the plan and the scripts through with the person before anything is produced.
 * A mode is not a phase — the phase is what the turn is doing right now.
 */
const PHASE_OF_MODE = Object.freeze({ auto: 'chat', chat: 'chat', design: 'design', produce: 'produce', batch: 'chat' });

export const WORK_MODE_META = Object.freeze({
  auto: {
    label: '智能自动',
    shortLabel: '自动',
    description: '按需求复杂度与素材状态自动切换：简单问答直接回，复杂做片先设计分镜再执行。',
  },
  chat: {
    label: '快速对话',
    shortLabel: '对话',
    description: '轻量问答、改单句字幕或微调参数，不强制走完整分镜与重制流程。',
  },
  design: {
    label: '导演设计',
    shortLabel: '设计',
    description: '先全盘盘点素材并出「导演视觉与动效设计卡」与分镜，确认后再执行制作。',
  },
  batch: {
    label: '批量制片',
    shortLabel: '批量',
    description: '先问清这次做几条、每条差在哪，再为每条写一份剧本；确认剧本后才开工，成片逐条交付。',
  },
  produce: {
    label: '制片执行',
    shortLabel: '制片',
    description: '按分镜全速落地：G2 定调帧 → G3 原创动效与克制音效 → G5 100分自检 → G6 导出验证。',
  },
});

/**
 * Which phase a stored state is actually running in right now.
 *
 * `auto` keeps its own live `effective` phase (the next step follows it); a
 * manual mode owns its phase outright. This is the one function tool exposure
 * and the prompt line must both use — reading `state.phase` (a field that never
 * existed) was why per-mode tool trimming silently sent everything.
 */
export function phaseOfWorkMode(raw) {
  const state = normalizeWorkModeState(raw);
  return state.mode === 'auto' ? state.effective : (PHASE_OF_MODE[state.mode] ?? 'chat');
}

export function normalizeWorkModeState(raw) {
  const mode = WORK_MODES.includes(raw?.mode) ? raw.mode : 'auto';
  const defaultPhase = PHASE_OF_MODE[mode] ?? 'chat';
  const effective = EFFECTIVE_PHASES.includes(raw?.effective)
    ? (mode === 'auto' ? raw.effective : defaultPhase)
    : defaultPhase;
  const autoExport = raw?.autoExport === true;
  const reason = typeof raw?.reason === 'string' ? raw.reason.slice(0, 160) : '';
  const updatedAt = Number.isFinite(Number(raw?.updatedAt)) ? Number(raw.updatedAt) : 0;
  return { mode, effective, autoExport, reason, updatedAt };
}

/**
 * One live state line for the DSH prompt context. Workflow policy lives in the
 * preset section; this is not prepended to user text.
 */
export function promptPrefixForWorkMode(rawState) {
  const state = normalizeWorkModeState(rawState);
  return `会话模式：${WORK_MODE_META[state.mode].label}（${state.mode}）｜当前阶段 ${state.effective}｜自动导出：${state.autoExport ? '开启' : '关闭'}`;
}
