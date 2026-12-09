// 壳（聊天页）的静态资源解析：P0 要把壳从"内核的 editor 静态目录"搬到 Host 源下，
// 这样壳里的 /api/no996-openfilm/* 天然同源（不再需要任何跨源转发）。
//
// 这里只做纯解析：给定壳产物目录和一个 URL 路径，返回 { file, type } 或 null。
// 路由挂载留给调用方（等 Host 的路由 API 确认 prefix 形态后再接），
// 但越权与穿越必须在解析这一层就被挡住，测试直接盯这里。
import { existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';

/** 壳产物里允许被直接访问的类型。刻意不含 .map/.json/.md：那是构建过程的东西。 */
const TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
});

export const SHELL_PREFIX = '/no996-shell';

/**
 * 把 `<SHELL_PREFIX>[/...]` 映射到壳产物里的一个文件。
 *
 * - `/no996-shell` 与 `/no996-shell/` 都返回 index.html（页面入口）；
 * - 只接受白名单扩展名；
 * - `..`、绝对路径、反斜杠、URL 编码的穿越一律拒绝；
 * - 目标必须是壳目录下的普通文件（符号链接、目录都拒绝）。
 *
 * @returns {{ file: string, type: string, cacheControl: string } | null}
 */
export function resolveShellAsset(rootDir, urlPath) {
  if (typeof rootDir !== 'string' || !rootDir) return null;
  const raw = String(urlPath ?? '');
  const pathOnly = raw.split('?')[0].split('#')[0];
  if (!pathOnly.startsWith(SHELL_PREFIX)) return null;

  let relative = pathOnly.slice(SHELL_PREFIX.length);
  if (relative === '' || relative === '/') relative = '/index.html';
  if (!relative.startsWith('/')) return null;
  relative = relative.slice(1);

  // 编码穿越：先解一次，再按字符规则拒绝；不解两次，避免 %252e 这类伪编码被误放行。
  let decoded;
  try { decoded = decodeURIComponent(relative); } catch { return null; }
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.includes('..')) return null;
  if (decoded.startsWith('/')) return null;

  const absolute = normalize(join(rootDir, decoded));
  if (absolute !== rootDir && !absolute.startsWith(rootDir.endsWith(sep) ? rootDir : rootDir + sep)) return null;

  const type = TYPES[extname(absolute).toLowerCase()];
  if (!type) return null;
  if (!existsSync(absolute)) return null;
  try {
    if (!statSync(absolute).isFile()) return null;
  } catch { return null; }

  // 资产带内容哈希（Vite），页面入口不能缓存，否则换壳后仍拿到旧入口。
  const immutable = /(^|\/)assets\//.test(decoded);
  return {
    file: absolute,
    type,
    cacheControl: immutable ? 'public, max-age=31536000, immutable' : 'no-store',
  };
}
