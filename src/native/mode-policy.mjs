/**
 * Unified pure mode policy for No996 Editor (Protocol 2).
 *
 * Separates user choice (`auto` | `chat` | `design` | `produce`),
 * model effective phase (`chat` | `design` | `produce`),
 * task workflow (`single` | `batch`), and `autoExport` authorization.
 * Batch is a task workflow, never a mode choice.
 */
import { createHash } from 'node:crypto';

export const FILM_PRESET = 'openfilm-video-editing';
export const MODE_PROTOCOL_VERSION = 2;

export const MODE_CHOICES = Object.freeze(['auto', 'chat', 'design', 'produce']);
export const EFFECTIVE_PHASES = Object.freeze(['chat', 'design', 'produce']);
export const MODE_ORDER = Object.freeze(['auto', 'chat', 'design', 'produce']);

const PHASE_OF_CHOICE = Object.freeze({
  auto: 'chat',
  chat: 'chat',
  design: 'design',
  produce: 'produce',
});

export const MODE_CHOICE_META = Object.freeze({
  auto: Object.freeze({
    id: 'auto',
    label: '自动',
    shortLabel: '自动',
    description: '根据本次需求选择讨论、方案或剪辑。',
  }),
  chat: Object.freeze({
    id: 'chat',
    label: '仅讨论',
    shortLabel: '仅讨论',
    description: '查看影片、回答问题、提供建议，不修改影片。',
  }),
  design: Object.freeze({
    id: 'design',
    label: '出方案',
    shortLabel: '出方案',
    description: '分析素材、规划分镜，确认后再剪辑。',
  }),
  produce: Object.freeze({
    id: 'produce',
    label: '动手剪辑',
    shortLabel: '动手剪辑',
    description: '根据要求修改影片，完成后提供预览。',
  }),
});

export function presetOfAgent(agent, presets) {
  if (typeof presets?.presetForSession === 'function') {
    try {
      const id = presets.presetForSession(agent?.session);
      return typeof id === 'string' && id ? id : undefined;
    } catch { return undefined; }
  }
  const live = agent?.session?.projections?.faceOf?.('agentPreset')?.getSnapshot?.();
  if (typeof live === 'string' && live) return live;
  const header = agent?.session?.header?.agentPreset;
  return typeof header === 'string' ? header : undefined;
}

export function isFilmAgent(agent, presets) {
  return presetOfAgent(agent, presets) === FILM_PRESET;
}

export function isValidChoice(value) {
  return typeof value === 'string' && MODE_CHOICES.includes(value);
}

export function isValidPhase(value) {
  return typeof value === 'string' && EFFECTIVE_PHASES.includes(value);
}

export function computeRevision({ choice, effective, autoExport, updatedAt, seq = 0 }) {
  const digest = createHash('sha1')
    .update(`${choice}|${effective}|${autoExport ? 1 : 0}|${updatedAt}|${seq}`)
    .digest('hex')
    .slice(0, 8);
  return `v2:${seq}:${digest}`;
}

export function initialState() {
  const base = {
    choice: 'auto',
    effective: 'chat',
    autoExport: false,
    reasonCode: 'DEFAULT',
    reason: '',
    updatedAt: 0,
    seq: 0,
  };
  return Object.freeze({
    ...base,
    revision: computeRevision(base),
  });
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return initialState();
  const rawChoice = raw.choice ?? raw.mode;
  const choice = isValidChoice(rawChoice) ? rawChoice : 'auto';
  const defaultPhase = PHASE_OF_CHOICE[choice] ?? 'chat';
  const effective = choice === 'auto'
    ? (isValidPhase(raw.effective) ? raw.effective : defaultPhase)
    : defaultPhase;
  const autoExport = raw.autoExport === true;
  const reason = typeof raw.reason === 'string' ? raw.reason.trim().slice(0, 160) : '';
  const reasonCode = typeof raw.reasonCode === 'string' && raw.reasonCode.trim()
    ? raw.reasonCode.trim().slice(0, 48)
    : (choice === 'auto' ? 'AUTO_DEFAULT' : 'MANUAL_CHOICE');
  const updatedAt = Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) >= 0 ? Number(raw.updatedAt) : 0;
  const seq = Number.isInteger(raw.seq) && raw.seq >= 0 ? raw.seq : 0;
  const revision = typeof raw.revision === 'string' && raw.revision.startsWith('v2:')
    ? raw.revision
    : computeRevision({ choice, effective, autoExport, updatedAt, seq });
  return Object.freeze({
    choice,
    effective,
    autoExport,
    reasonCode,
    reason,
    updatedAt,
    seq,
    revision,
  });
}

export function phaseOfState(raw) {
  const state = normalizeState(raw);
  return state.choice === 'auto' ? state.effective : (PHASE_OF_CHOICE[state.choice] ?? 'chat');
}

/**
 * Pure state transition.
 *
 * Supported events:
 * - `{ type: 'user_patch', choice?, autoExport? }`
 * - `{ type: 'agent_phase', phase, reason?, reasonCode? }`
 * - `{ type: 'auto_hint', phase, reason?, reasonCode? }`
 * - `{ type: 'reset_auto_phase' }`
 */
export function transition(currentRaw, event = {}, now = Date.now()) {
  const current = normalizeState(currentRaw);
  const type = event?.type;
  const nextSeq = current.seq + 1;
  const updatedAt = Math.max(Number.isFinite(now) ? now : Date.now(), current.updatedAt + 1);

  if (type === 'user_patch') {
    const hasChoice = event.choice !== undefined;
    const hasAutoExport = typeof event.autoExport === 'boolean';
    if (!hasChoice && !hasAutoExport) return current;
    if (hasChoice && !isValidChoice(event.choice)) {
      throw Object.assign(new Error(`Invalid mode choice: ${String(event.choice)}`), { code: 'INVALID_MODE_CHOICE' });
    }
    const choice = hasChoice ? event.choice : current.choice;
    const switching = choice !== current.choice;
    const effective = choice === 'auto'
      ? (switching ? 'chat' : current.effective)
      : PHASE_OF_CHOICE[choice];
    const autoExport = hasAutoExport ? event.autoExport : current.autoExport;
    const reason = switching ? '' : current.reason;
    const reasonCode = switching
      ? (choice === 'auto' ? 'USER_SET_AUTO' : 'USER_SET_MANUAL')
      : (hasAutoExport ? 'USER_SET_AUTO_EXPORT' : current.reasonCode);
    const next = { choice, effective, autoExport, reason, reasonCode, updatedAt, seq: nextSeq };
    return Object.freeze({ ...next, revision: computeRevision(next) });
  }

  if (type === 'agent_phase' || type === 'auto_hint') {
    if (current.choice !== 'auto') {
      throw Object.assign(new Error('Manual mode overrides automatic phase transitions.'), { code: 'MANUAL_MODE_LOCKED' });
    }
    if (!isValidPhase(event.phase)) {
      throw Object.assign(new Error(`Invalid effective phase: ${String(event.phase)}`), { code: 'INVALID_MODE_PHASE' });
    }
    const reason = typeof event.reason === 'string' ? event.reason.trim().slice(0, 120) : '';
    const reasonCode = typeof event.reasonCode === 'string' && event.reasonCode.trim()
      ? event.reasonCode.trim().slice(0, 48)
      : (type === 'agent_phase' ? 'AGENT_PHASE_SET' : 'AUTO_INTENT_HINT');
    const next = {
      choice: 'auto',
      effective: event.phase,
      autoExport: current.autoExport,
      reason,
      reasonCode,
      updatedAt,
      seq: nextSeq,
    };
    return Object.freeze({ ...next, revision: computeRevision(next) });
  }

  if (type === 'reset_auto_phase') {
    if (current.choice !== 'auto' || current.effective === 'chat') return current;
    const next = {
      choice: 'auto',
      effective: 'chat',
      autoExport: current.autoExport,
      reason: '',
      reasonCode: 'AUTO_TURN_RESET',
      updatedAt,
      seq: nextSeq,
    };
    return Object.freeze({ ...next, revision: computeRevision(next) });
  }

  return current;
}

export function view(stateRaw, scope = 'native', extra = {}) {
  const state = normalizeState(stateRaw);
  const meta = MODE_CHOICE_META[state.choice] ?? MODE_CHOICE_META.auto;
  const effective = phaseOfState(state);
  const workflow = extra.workflow === 'batch' ? 'batch' : 'single';
  const status = ['ready', 'unbound', 'restoring', 'unavailable'].includes(extra.status)
    ? extra.status
    : (scope === 'native' ? 'unbound' : 'ready');
  const applies = ['next-assembly', 'observed', 'unknown'].includes(extra.applies)
    ? extra.applies
    : 'next-assembly';
  return Object.freeze({
    protocol: MODE_PROTOCOL_VERSION,
    scope,
    choice: state.choice,
    // Keep `mode` mirrored to `choice` during internal transition so callers reading either stay in sync.
    mode: state.choice,
    effective,
    phase: effective,
    workflow,
    autoExport: state.autoExport,
    revision: state.revision,
    updatedAt: state.updatedAt,
    reasonCode: state.reasonCode,
    reason: state.reason,
    status,
    applies,
    label: meta.label,
    shortLabel: meta.shortLabel,
    description: meta.description,
  });
}

export function modeOptions() {
  return MODE_ORDER.map((id) => {
    const meta = MODE_CHOICE_META[id];
    return Object.freeze({
      id: meta.id,
      label: meta.label,
      shortLabel: meta.shortLabel,
      description: meta.description,
    });
  });
}

export function promptLineForMode(stateRaw, scope = 'bound') {
  const state = normalizeState(stateRaw);
  const meta = MODE_CHOICE_META[state.choice] ?? MODE_CHOICE_META.auto;
  const effective = phaseOfState(state);
  const scopeLabel = scope === 'native' ? '未关联影片' : (scope === 'work' ? '子作品会话' : '已关联影片');
  return `会话模式：${meta.label}（${state.choice}）｜当前阶段：${effective}｜作用域：${scopeLabel}｜自动导出：${state.autoExport ? '开启' : '关闭'}`;
}
