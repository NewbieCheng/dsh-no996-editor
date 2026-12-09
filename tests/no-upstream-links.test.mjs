import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 第 3 项的验收口径是"不暴露仓库地址"。这不是靠隐藏 UI，而是构建产物里就不该有上游的地址：
// 设置页脚的两个外链（GitHub / openfilm.dev）已随渲染块一起删除，作者与社区入口在 no996 模式本就隐藏。
const root = fileURLToPath(new URL('..', import.meta.url));
const assets = `${root}vendor/official-shell/ui/assets`;
const js = readdirSync(assets).filter((name) => name.endsWith('.js'));

const containing = (needle) => js.filter((name) => readFileSync(`${assets}/${name}`, 'utf8').includes(needle));

test('the shipped shell does not link the upstream repository', () => {
  assert.deepEqual(containing('github.com/openfilm'), [], 'no upstream repo URL reaches the build');
  assert.deepEqual(containing('openfilm.dev'), [], 'nor the upstream site');
  assert.deepEqual(containing('discussions'), [], 'nor the community board');
});

test('the settings footer carries no upstream links any more', () => {
  const modal = readFileSync(`${root}.dev/upgrade-055/packages/openfilm/studio/ui/src/components/settings/SettingsModal.tsx`, 'utf8');
  assert.doesNotMatch(modal, /settings\.links\.github/, 'the GitHub row is gone, not merely hidden');
  assert.doesNotMatch(modal, /openfilm\.dev/, 'the site row is gone');
});
