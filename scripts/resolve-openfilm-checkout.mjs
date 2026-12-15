#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

function readManifest(root = ROOT) {
  const manifestPath = join(root, 'vendor', 'official-shell', 'manifest.json');
  if (!existsSync(manifestPath)) return { commit: '', version: '', patchCount: 0 };
  try {
    const data = JSON.parse(readFileSync(manifestPath, 'utf8'));
    return {
      commit: String(data?.commit || ''),
      version: String(data?.version || ''),
      patchCount: Array.isArray(data?.patch?.files) ? data.patch.files.length : 0,
    };
  } catch {
    return { commit: '', version: '', patchCount: 0 };
  }
}

function readGitInfo(dir) {
  if (!dir || !existsSync(join(dir, '.git'))) {
    return { exists: existsSync(dir), isGit: false, commit: '', dirtyCount: 0, version: '' };
  }
  let commit = '';
  let dirtyCount = 0;
  let version = '';
  try {
    commit = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }).trim();
  } catch { /* ignore */ }
  try {
    const porcelain = execFileSync('git', ['-C', dir, 'status', '--porcelain', '--untracked-files=all'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
    }).trim();
    dirtyCount = porcelain ? porcelain.split(/\r?\n/).filter(Boolean).length : 0;
  } catch { /* ignore */ }
  try {
    const pkgPath = join(dir, 'apps', 'desktop', 'package.json');
    if (existsSync(pkgPath)) {
      version = String(JSON.parse(readFileSync(pkgPath, 'utf8'))?.version || '');
    }
  } catch { /* ignore */ }
  return { exists: true, isGit: true, commit, dirtyCount, version };
}

function argDir(argv = []) {
  const idx = argv.indexOf('--dir');
  if (idx >= 0 && argv[idx + 1] && !argv[idx + 1].startsWith('-')) return argv[idx + 1];
  return '';
}

/**
 * Resolve the pinned OpenFilm checkout deterministically.
 * Priority: explicit --dir / explicitDir > NO996_UPSTREAM_DIR > OPENFILM_SOURCE > default checkout matching pinned commit.
 */
export function resolveOpenFilmCheckout({
  root = ROOT,
  argv = process.argv.slice(2),
  explicitDir = '',
  env = process.env,
  requireExist = false,
  requirePinnedCommit = false,
} = {}) {
  const manifest = readManifest(root);
  const fromArg = explicitDir || argDir(argv);
  const fromEnv = env.NO996_UPSTREAM_DIR || env.OPENFILM_SOURCE || '';

  let chosen = '';
  let source = 'default';

  if (fromArg) {
    chosen = resolve(fromArg);
    source = 'arg';
  } else if (fromEnv) {
    chosen = resolve(fromEnv);
    source = env.NO996_UPSTREAM_DIR ? 'NO996_UPSTREAM_DIR' : 'OPENFILM_SOURCE';
  } else {
    const candidates = [
      join(root, '.dev', 'native-v30'),
      join(root, '.upstream', 'openfilm'),
    ];
    let matched = '';
    for (const candidate of candidates) {
      if (!existsSync(join(candidate, '.git'))) continue;
      const info = readGitInfo(candidate);
      if (manifest.commit && info.commit === manifest.commit) {
        matched = candidate;
        break;
      }
    }
    chosen = matched || candidates.find((c) => existsSync(c)) || candidates[1];
  }

  const real = existsSync(chosen) ? realpathSync(chosen) : chosen;
  const gitInfo = readGitInfo(real);
  const matchesCommit = Boolean(manifest.commit && gitInfo.commit && gitInfo.commit === manifest.commit);

  const result = {
    dir: chosen,
    realpath: real,
    source,
    exists: gitInfo.exists,
    isGit: gitInfo.isGit,
    commit: gitInfo.commit,
    version: gitInfo.version,
    dirtyCount: gitInfo.dirtyCount,
    pinnedCommit: manifest.commit,
    pinnedVersion: manifest.version,
    patchCount: manifest.patchCount,
    matchesCommit,
  };

  if (requireExist && !result.isGit) {
    throw new Error(`OpenFilm checkout not found at ${result.realpath} (source=${source})`);
  }
  if (requirePinnedCommit && manifest.commit && result.commit !== manifest.commit) {
    throw new Error(
      `OpenFilm checkout HEAD ${result.commit.slice(0, 7) || 'missing'} != pinned ${manifest.commit.slice(0, 7)} at ${result.realpath}`,
    );
  }
  return result;
}

export function formatCheckoutSummary(info) {
  const shortCommit = info.commit ? info.commit.slice(0, 7) : 'none';
  const shortPinned = info.pinnedCommit ? info.pinnedCommit.slice(0, 7) : 'none';
  return `checkout=${info.realpath} source=${info.source} version=${info.version || '?'} commit=${shortCommit} (pinned=${shortPinned}) dirty=${info.dirtyCount} patches=${info.patchCount}`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const info = resolveOpenFilmCheckout();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(info, null, 2));
  } else {
    console.log(formatCheckoutSummary(info));
  }
}
