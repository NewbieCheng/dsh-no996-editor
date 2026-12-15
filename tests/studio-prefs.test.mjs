import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

// 驻留策略是"切走剪辑台要不要保留"的唯一开关：默认值、范围钳制、冷却期都要钉住，
// 否则一次误配置会让面板每次切回都整页重载（看起来像 bug）。
const sandbox = mkdtempSync(join(tmpdir(), 'no996-prefs-'));
process.env.NO996_STUDIO_PREFS = join(sandbox, 'studio-prefs.json');

const { DEFAULT_STUDIO_PREFS, needsReload, normalizeStudioPrefs, readStudioPrefs, saveStudioPrefs } =
  await import('../src/studio/studio-prefs.mjs');

test('defaults are adaptive with sane thresholds', () => {
  const prefs = readStudioPrefs();
  assert.equal(prefs.resident, 'auto');
  assert.deepEqual(prefs.advanced, DEFAULT_STUDIO_PREFS.advanced);
});

test('an unknown mode falls back to auto instead of empty', () => {
  assert.equal(normalizeStudioPrefs({ resident: 'sometimes' }).resident, 'auto');
  assert.equal(normalizeStudioPrefs({ resident: 'off' }).resident, 'off');
});

test('thresholds are clamped to the documented ranges', () => {
  const prefs = normalizeStudioPrefs({ advanced: { jankMs: 1, memoryMb: 999999, cooldownSec: 0 } });
  assert.equal(prefs.advanced.jankMs, 8);
  assert.equal(prefs.advanced.memoryMb, 4096);
  assert.equal(prefs.advanced.cooldownSec, 10);
});

test('save then read round-trips through the user file', () => {
  const saved = saveStudioPrefs({ resident: 'on', advanced: { jankMs: 40, memoryMb: 1200, cooldownSec: 60 } });
  assert.equal(saved.resident, 'on');
  assert.deepEqual(readStudioPrefs(), saved);
});

test('auto only asks for a reload when a sample exceeds a threshold', () => {
  const prefs = normalizeStudioPrefs({ resident: 'auto', advanced: { jankMs: 24, memoryMb: 900, cooldownSec: 120 } });
  assert.equal(needsReload(prefs, { memoryMb: 800 }, 0), false);
  assert.equal(needsReload(prefs, { memoryMb: 950 }, 0), true);
  assert.equal(needsReload(prefs, { jankMs: 40 }, 0), true);
  assert.equal(needsReload(prefs, undefined, 0), false);
});

test('the cooldown window suppresses repeated reloads', () => {
  const prefs = normalizeStudioPrefs({ resident: 'auto', advanced: { jankMs: 24, memoryMb: 900, cooldownSec: 120 } });
  const now = 10_000_000;
  assert.equal(needsReload(prefs, { memoryMb: 2000 }, now - 60_000, now), false);
  assert.equal(needsReload(prefs, { memoryMb: 2000 }, now - 200_000, now), true);
});

test('manual modes never trigger the automatic reload', () => {
  for (const resident of ['on', 'off']) {
    const prefs = normalizeStudioPrefs({ resident });
    assert.equal(needsReload(prefs, { memoryMb: 4000, jankMs: 100 }, 0), false, resident);
  }
});

test.after(() => rmSync(sandbox, { recursive: true, force: true }));
