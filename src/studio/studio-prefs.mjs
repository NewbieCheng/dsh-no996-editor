import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * 剪辑台的驻留策略（性能页可改）。
 *
 * - `on`   常驻：切走不销毁，切回立即显示（当前默认行为，省时间）。
 * - `off`  按需：切走即释放，切回整页重新加载（省内存，慢一点）。
 * - `auto` 自适：常驻着，但一旦观察到卡顿/内存超阈值，下一次切回时重建一次。
 *
 * 配置写在用户目录，升级插件不丢；阈值是"高级设置"，默认不展开。
 */
export const STUDIO_PREFS_PATH = process.env.NO996_STUDIO_PREFS
  || join(homedir(), '.dsh', 'no996-openfilm', 'studio-prefs.json');

export const DEFAULT_STUDIO_PREFS = Object.freeze({
  resident: 'auto',
  advanced: Object.freeze({ jankMs: 24, memoryMb: 900, cooldownSec: 120 }),
});

const MODES = new Set(['on', 'off', 'auto']);
const LIMITS = { jankMs: [8, 120], memoryMb: [200, 4096], cooldownSec: [10, 1800] };

function clampInt(value, [min, max], fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

export function normalizeStudioPrefs(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const advancedInput = input.advanced && typeof input.advanced === 'object' ? input.advanced : {};
  const resident = MODES.has(input.resident) ? input.resident : DEFAULT_STUDIO_PREFS.resident;
  const advanced = {};
  for (const [key, bounds] of Object.entries(LIMITS)) {
    advanced[key] = clampInt(advancedInput[key], bounds, DEFAULT_STUDIO_PREFS.advanced[key]);
  }
  return { resident, advanced };
}

export function readStudioPrefs() {
  try {
    if (!existsSync(STUDIO_PREFS_PATH)) return normalizeStudioPrefs({});
    return normalizeStudioPrefs(JSON.parse(readFileSync(STUDIO_PREFS_PATH, 'utf8')));
  } catch {
    // 文件坏了就用默认：性能页不能因为一个坏 JSON 打不开。
    return normalizeStudioPrefs({});
  }
}

export function saveStudioPrefs(raw) {
  const prefs = normalizeStudioPrefs(raw);
  mkdirSync(dirname(STUDIO_PREFS_PATH), { recursive: true });
  writeFileSync(STUDIO_PREFS_PATH, `${JSON.stringify(prefs, null, 2)}\n`, 'utf8');
  return prefs;
}

/**
 * 自适应模式下的判断：只有"常驻中、且最近一次采样超过阈值"才建议重建。
 * 冷却期内不重复触发，避免用户来回切页就被反复重载。
 */
export function needsReload(prefs, sample, lastReloadAt, now = Date.now()) {
  if (prefs.resident !== 'auto' || !sample) return false;
  const { jankMs, memoryMb, cooldownSec } = prefs.advanced;
  const overJank = Number.isFinite(sample.jankMs) && sample.jankMs > jankMs;
  const overMemory = Number.isFinite(sample.memoryMb) && sample.memoryMb > memoryMb;
  if (!overJank && !overMemory) return false;
  return now - lastReloadAt > cooldownSec * 1000;
}
