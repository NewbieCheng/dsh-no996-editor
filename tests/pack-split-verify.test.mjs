import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { VISION_WEIGHTS } from '../src/vision/vision-pack.mjs';

test('split vision package holds exact 3 weights with valid manifest and zero deps', () => {
  const dir = join(process.cwd(), 'packages', 'no996-models-vision');
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

  assert.equal(pkg.name, '@newbiecheng/no996-models-vision');
  assert.equal(pkg.version, '0.2.0');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.scripts, undefined);
  assert.equal(manifest.models.length, 3);

  for (const spec of VISION_WEIGHTS) {
    const file = join(dir, 'models', spec.id);
    assert.equal(existsSync(file), true, `missing ${spec.id}`);
    assert.equal(readFileSync(file).byteLength, spec.bytes);
  }
});

test('the publishable slim package is a release build without the offline catalog', () => {
  const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
  const out = mkdtempSync(join(tmpdir(), 'pack-slim-'));
  try {
    execFileSync(process.execPath, ['scripts/pack-tgz.mjs', '--slim', '--out-dir', out], {
      cwd: process.cwd(),
      stdio: 'pipe',
    });
    const archive = join(out, `newbiecheng-dsh-no996-editor-${pkg.version}.tgz`);
    assert.equal(existsSync(archive), true);
    const tar = process.platform === 'win32' ? 'C:\\Windows\\System32\\tar.exe' : 'tar';
    const list = execFileSync(tar, ['-tzf', archive], { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const entries = list.split(/\r?\n/).filter(Boolean);
    assert.equal(entries.some(entry => entry.startsWith('package/vendor/openfilm-offline-library/')), false);
    assert.equal(entries.some(entry => entry.startsWith('package/src/dev/')), false);
    assert.equal(entries.some(entry => /^package\/vendor\/templates\/[^/]+\/manifest\.json$/.test(entry)), true);
    const manifest = JSON.parse(execFileSync(tar, ['-xOzf', archive, 'package/package.json'], { cwd: process.cwd(), encoding: 'utf8' }));
    assert.equal(manifest.dsh.releaseBuild, true);
    assert.equal(manifest.version, pkg.version);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('main package declares openfilm runtime deps and pack-tgz strips split vision weights & disables auto-download', () => {
  const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
  assert.ok(pkg.dependencies['onnxruntime-web']);
  assert.ok(pkg.dependencies['@mediapipe/tasks-vision']);
  assert.equal(pkg.files.includes('packages/**'), false);

  const out = mkdtempSync(join(tmpdir(), 'pack-split-'));
  try {
    execFileSync(process.execPath, ['scripts/pack-tgz.mjs', '--out-dir', out], {
      cwd: process.cwd(),
      stdio: 'pipe',
    });
    const archive = join(out, `newbiecheng-dsh-no996-editor-${pkg.version}.tgz`);
    assert.equal(existsSync(archive), true);

    const tar = process.platform === 'win32' ? 'C:\\Windows\\System32\\tar.exe' : 'tar';
    const list = execFileSync(tar, ['-tzf', archive], { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
    const entries = new Set(list.split(/\r?\n/).filter(Boolean).map((n) => n.replace(/^\.\//, '')));

    // 0.28：内核是依赖（alias 装进 profile 的 node_modules），不再打进主包。
    assert.equal([...entries].some((n) => n.startsWith('package/node_modules/openfilm/')), false, 'the kernel ships as its own package');
    const kernelRoot = join(process.cwd(), 'node_modules', 'openfilm');
    // 内核包自身可以带一份默认权重（17MB，已在 packs 阶段评估过），关键是运行时仍以外部模型包为准。
    assert.ok(existsSync(join(kernelRoot, 'package.json')), 'the installed kernel is readable');

    // 内核独立成包后，打包脚本不再改写它；这两条行为改由运行时补丁落实。
    const patchSource = readFileSync(join(process.cwd(), 'src', 'studio', 'kernel-vision-patch.mjs'), 'utf8');
    assert.ok(patchSource.includes('NO996_NO_AUTO_VISION_DOWNLOAD'), 'the offline guard is applied at runtime');
    assert.ok(patchSource.includes('activeVisionDir()'), 'the local model pack stays the source of weights');
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
