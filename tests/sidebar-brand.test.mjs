import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('product icon stays in the Studio-owned splash and settings slot', () => {
  const entry = readFileSync(new URL('../src/studio/studio-entry.js', import.meta.url), 'utf8');
  assert.match(entry, /brandIcon: h\(SettingsNavIcon/);
  assert.match(entry, /settings\.section\.icon/);
  assert.doesNotMatch(entry, /installSidebarBrand|sidebar\.brand\.(mark|name)/);
});

test('theme tokens no longer carry workbench palette presets', () => {
  const tokens = readFileSync(new URL('../assets/theme/tokens.css', import.meta.url), 'utf8');
  assert.ok(tokens.includes('--n996-accent-ink'));
  assert.equal(tokens.includes('data-n996-theme'), false);
  assert.equal(tokens.includes('data-n996-accent'), false);
});
