#!/usr/bin/env node
// 壳源码的类型检查闸门：只关心 TS2304（用了不存在的名字）。
// 0.5.5 升级期间真正炸掉运行时的都是这一类：esbuild 不查标识符，构建照样"成功"，
// 浏览器里却 ReferenceError → #root 空白 → IFRAME_SILENT_TIMEOUT。
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '.dev', 'upgrade-055');
if (!existsSync(root)) {
  console.log('shell typecheck: no .dev/upgrade-055 workspace, skipped');
  process.exit(0);
}
const tscCandidates = [
  join(root, 'node_modules', 'typescript', 'bin', 'tsc'),
  join(root, 'node_modules', '.pnpm'),
];
let tsc = tscCandidates[0];
if (!existsSync(tsc)) {
  const { readdirSync } = await import('node:fs');
  const pnpm = join(root, 'node_modules', '.pnpm');
  const entry = existsSync(pnpm) ? readdirSync(pnpm).find((name) => name.startsWith('typescript@')) : null;
  tsc = entry ? join(pnpm, entry, 'node_modules', 'typescript', 'bin', 'tsc') : null;
}
if (!tsc || !existsSync(tsc)) {
  console.error('shell typecheck: typescript not installed in .dev/upgrade-055');
  process.exit(1);
}

const projects = ['packages/openfilm/studio/ui/tsconfig.json', 'apps/desktop/chat/tsconfig.json'];
let undefinedNames = 0;
for (const project of projects) {
  const result = spawnSync(process.execPath, [tsc, '-p', join(root, project), '--noEmit'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const hits = output.split('\n').filter((line) => line.includes('error TS2304'));
  undefinedNames += hits.length;
  if (hits.length) console.error(`\n${project}: ${hits.length} undefined name(s)`);
  for (const hit of hits.slice(0, 15)) console.error('  ' + hit.replace(root + '\\', '').replace(root + '/', ''));
}
if (undefinedNames > 0) {
  console.error(`\nshell typecheck: ${undefinedNames} undefined identifier(s) — this blank-screens the shell at boot.`);
  process.exit(1);
}
console.log('shell typecheck: no undefined identifiers');
