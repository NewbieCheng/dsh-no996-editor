/**
 * 每轮请求都会带上所有已注册工具的 schema，所以「这次会话用不到哪些工具」必须按模式算，
 * 而不是永远把 23 个都发出去。这里只做纯判断，便于单独测试：
 *
 * - 核心集：任何请求都可能用到（看片、改时间轴、画帧、导出、素材库、字体、模式、手册）。
 * - 规划集：答疑和方案阶段可能用到（分镜、读取、素材、模板、音频、品牌）。
 * - 其余（批量、视觉、节奏、音效、转写、简化 CLI 等）：只在制作阶段出现。
 *
 * 模式未知时按「制作中」处理：宁可多发几个工具，也不能让模型在我要它干活时发现工具不见了。
 */
export const CORE_TOOL_NAMES = Object.freeze([
  'no996_guide', 'no996_mode', 'no996_film', 'no996_clip', 'no996_frame', 'no996_export', 'no996_library', 'no996_fonts',
]);

export const PLANNING_TOOL_NAMES = Object.freeze([
  'no996_storyboard', 'no996_get', 'no996_assets', 'no996_template', 'no996_audio', 'no996_brand',
]);

const core = new Set(CORE_TOOL_NAMES);
const planning = new Set(PLANNING_TOOL_NAMES);

/** phase: 'chat' | 'design' | 'produce' | undefined；缺省视为 produce。 */
export function toolVisibleInMode(name, phase) {
  if (core.has(name)) return true;
  if (!phase || phase === 'produce') return true;
  // 只问问题（chat）不该看到分镜/模板这些规划工具；要规划时模式会先切到 design。
  return phase === 'design' && planning.has(name);
}

/** 便于给「工具目录」页面显示：某个模式下实际会发多少工具。 */
export function visibleToolNames(names, phase) {
  return names.filter((name) => toolVisibleInMode(name, phase));
}

/**
 * 按「用户选的模式」判可见性，而不是只看阶段。
 *
 * 批量制片是例外：它跑在 chat 阶段（先谈剧本、不动手），但谈剧本要用分镜、
 * 读取、素材、模板这些规划工具，所以它按规划集发，而不是只剩核心集。
 * auto 用自己实时的 effective 阶段；读到未知状态时 caller 传 `undefined`，
 * 由 `toolVisibleInMode` 的保守规则发全量。
 */
export function toolVisibleForWorkMode(name, state) {
  const mode = typeof state?.mode === 'string' ? state.mode : '';
  if (!mode) return toolVisibleInMode(name, undefined);
  if (mode === 'batch') return name === 'no996_batch' || core.has(name) || planning.has(name);
  if (mode === 'auto') return toolVisibleInMode(name, state?.effective || 'chat');
  return toolVisibleInMode(name, mode === 'design' ? 'design' : mode === 'produce' ? 'produce' : 'chat');
}
