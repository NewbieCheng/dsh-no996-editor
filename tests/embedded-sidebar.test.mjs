import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 第 1 项：内嵌进 DSH 时，左边的项目树默认收起（桌面窗口里拖开的宽度不该带进嵌入页），
// 但底部的对话栏（输入框那一列）必须照常显示——收起的只应是项目树。
const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(`${root}${path}`, 'utf8');

test('the project tree starts put away when the shell is embedded in DSH', () => {
  const source = read('.dev/upgrade-055/packages/openfilm/studio/ui/src/lib/hover-open.ts');
  assert.match(source, /const embeddedHost = \(\) =>/, 'the shell can tell it is embedded');
  assert.match(source, /openfilmNative\?\.hostPrefs\?\.no996/, 'through the host preference the panel sets');
  assert.match(source, /if \(embeddedHost\(\)\) return false;/, 'and then it starts put away');
});

test('putting it away is not the same as hiding the conversation', () => {
  // the chat column keeps its own scroll container: only the tree is collapsed
  const source = read('.dev/upgrade-055/packages/openfilm/studio/ui/src/lib/hover-open.ts');
  assert.doesNotMatch(source, /display:\s*none/, 'no CSS hiding of the panel');
  assert.doesNotMatch(source, /visibility:\s*hidden/, 'no CSS hiding of the panel');
  const panel = read('src/studio/studio-entry.js');
  assert.match(panel, /data-sidebar-collapsed|hasAttribute\('data-sidebar-collapsed'\)|toggleSidebar/, 'the panel can still ask the host to collapse its own sidebar');
});
