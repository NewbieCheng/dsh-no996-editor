import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * 从不加班从不自动下载视觉权重：模型包没装时，内核必须报「未安装本地模型」，
 * 而不是悄悄去网上拉。0.28 起内核是独立包（npm alias 安装），打包脚本再也没机会
 * 改写它的 `vision-assets.mjs`，所以这一步挪到运行时做一次。
 *
 * 只改两处行为、都限定在已核对的 0.5.5 源码形状上：
 *   1. 权重目录走 NO996_VISION_MODELS_DIR（本地模型包）；
 *   2. NO996_NO_AUTO_VISION_DOWNLOAD=1 时直接抛 VISION_MODEL_NOT_INSTALLED。
 * 幂等：已经带标记的文件不再改写。失败只记录，不阻断插件启动。
 */
const VERSION = '0.5.5';
const MARKER = 'NO996_NO_AUTO_VISION_DOWNLOAD';

const require = createRequire(import.meta.url);

function kernelRoot() {
  try {
    return dirname(require.resolve('openfilm/package.json'));
  } catch {
    return null;
  }
}

export function applyKernelVisionPatch({ log = () => {} } = {}) {
  try {
    const root = kernelRoot();
    if (!root) return { patched: false, reason: 'kernel-missing' };
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    if (manifest.version !== VERSION) return { patched: false, reason: `version-${manifest.version}` };

    const file = join(root, 'src', 'vision-assets.mjs');
    if (!existsSync(file)) return { patched: false, reason: 'assets-missing' };
    let source = readFileSync(file, 'utf8');
    if (source.includes(MARKER)) return { patched: false, reason: 'already' };

    const before = createHash('sha256').update(source).digest('hex');
    const backup = join(root, 'src', 'vision-assets.mjs.no996-orig');
    if (!existsSync(backup)) copyFileSync(file, backup);

    source = source.replaceAll('join(bundled, name)', 'join(activeVisionDir(), name)');
    source = source.replace('const local = join(bundled, name);', 'const local = join(activeVisionDir(), name);');
    const anchor = '  if (!loading.has(file))';
    if (!source.includes(anchor)) return { patched: false, reason: 'anchor-mismatch' };
    source = source.replace(
      anchor,
      `  if (process.env.${MARKER} === '1') { const err = new Error('Vision model not installed locally: ' + name); err.code = 'VISION_MODEL_NOT_INSTALLED'; throw err; }\n${anchor}`,
    );

    writeFileSync(file, source, 'utf8');
    const after = createHash('sha256').update(source).digest('hex');
    log(`kernel vision patch applied (${before.slice(0, 8)} → ${after.slice(0, 8)})`);
    return { patched: true };
  } catch (error) {
    log(`kernel vision patch skipped: ${error instanceof Error ? error.message : String(error)}`);
    return { patched: false, reason: 'error' };
  }
}
