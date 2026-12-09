import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// 「品牌与 Logo」现在住在上游设置页里。这条测试守两件曾经真出过事的东西：
// 1) 图标必须真的 import 进来——只写 <Palette/> 不 import，esbuild 不报错，
//    浏览器里却是 ReferenceError，整个壳的 #root 直接空白（IFRAME_SILENT_TIMEOUT）。
// 2) 分区接线要完整：类型、导航、标签、渲染、组件文件缺一个都点不出来。
const root = new URL('../.dev/upgrade-055/packages/openfilm/studio/ui/src/components/settings/', import.meta.url);
const modal = readFileSync(new URL('SettingsModal.tsx', root), 'utf8');

test('every icon used in the settings rail is imported', () => {
  const importLine = modal.match(/import \{([^}]*)\} from 'lucide-react';/);
  assert.ok(importLine, 'the modal imports its icons from lucide-react');
  const imported = new Set(importLine[1].split(',').map((name) => name.trim()).filter(Boolean));
  const used = [...modal.matchAll(/<([A-Z][A-Za-z0-9]*) size=\{\d+\}/g)].map((match) => match[1]);
  const missing = [...new Set(used)].filter((name) => !imported.has(name));
  assert.deepEqual(missing, [], 'an icon rendered without an import blanks the whole shell at boot');
});

test('the brand section is wired into the upstream settings modal', () => {
  assert.match(modal, /import \{ BrandSection \} from '\.\/BrandSection'/, 'component import');
  assert.match(modal, /\| 'brand'/, 'section type');
  assert.match(modal, /'models', 'brand'/, 'navigation entry');
  assert.match(modal, /brand: \['settings\.sections\.brand'\]/, 'search phrases');
  assert.match(modal, /showing === 'brand' && <BrandSection \/>/, 'panel render');
});

test('the brand panel talks to the Host endpoint and never rewrites the packaged brand file', () => {
  const panel = readFileSync(new URL('BrandSection.tsx', root), 'utf8');
  assert.match(panel, /\/api\/no996-openfilm\/brand/, 'the Host owns the state');
  assert.match(panel, /action: 'snapshot'|void call\('snapshot'\)/, 'reads a snapshot first');
  assert.match(panel, /call\('save'/, 'saves through the endpoint');
  assert.match(panel, /call\('reset'/, 'restores defaults through the endpoint');
  assert.doesNotMatch(panel, /from ['"][^'"]*brand\.json['"]/, 'the panel must not import the packaged file');
});
