#!/usr/bin/env node
/**
 * Local tarball packer that mirrors `npm pack` layout without calling npm.
 *
 * Layout: package/<files…> plus bundledDependencies under package/node_modules/,
 * with each bundled package's own dependency tree beside them (npm bundles the
 * whole tree; copying only the named directory left openfilm without
 * `playwright-core`, so Studio could not start after a local install).
 */
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const version = pkg.version
const devMode = process.argv.includes('--dev')
const splitPreview = process.argv.includes('--without-offline-assets')
// The release split: the offline catalog ships as its own package and the
// editor downloads it, so the publishable editor carries no bundled library.
const slim = process.argv.includes('--slim')
const shellIndex = process.argv.indexOf('--dev-shell')
if (shellIndex !== -1 && (!devMode || slim || !process.argv[shellIndex + 1] || process.argv[shellIndex + 1].startsWith('--'))) {
  throw new Error('--dev-shell <snapshot> requires --dev and cannot be used with --slim')
}
const devShell = shellIndex === -1 ? null : realpathSync(resolve(process.argv[shellIndex + 1]))
if (splitPreview && !devMode) throw new Error('--without-offline-assets is only for local --dev builds')
const outIndex = process.argv.indexOf('--out-dir')
if (outIndex !== -1 && !process.argv[outIndex + 1]) throw new Error('--out-dir needs a path')
const outDir = outIndex === -1 ? join(ROOT, devMode ? '.dev' : 'dist') : resolve(process.argv[outIndex + 1])
const distDir = resolve(ROOT, 'dist')
if (devMode && (outDir === distDir || outDir.startsWith(`${distDir}\\`) || outDir.startsWith(`${distDir}/`))) {
  throw new Error('pack --dev refuses to write inside dist/ (use .dev/ so dev packages are never published)')
}
const safeName = String(pkg.name || 'package').replace(/^@/, '').replace(/\//g, '-')
const outFile = join(outDir, devMode ? `dev-preview-${safeName}-${version}${splitPreview ? '-no-assets' : ''}.tgz` : `${safeName}-${version}.tgz`)

const rawFiles = pkg.files || []
const includes = new Set(['package.json', ...rawFiles.filter(entry => !String(entry).startsWith('!'))])
const DEV_KEPT = new Set([
  'src/dev',
  'src/ui/style-lab.mjs',
  'assets/style-lab.js',
  'src/studio/studio-debug.mjs',
  'src/studio/studio-debug-redirect.mjs',
  'src/studio/studio-controller/routes/debug-url.mjs',
])
const excludes = rawFiles
  .filter(entry => String(entry).startsWith('!'))
  .map(entry => String(entry).slice(1).replace(/\/\*\*$/, '').replace(/^\/+/, ''))
  .filter(rel => !(devMode && DEV_KEPT.has(rel)))
if (splitPreview || slim) excludes.push('vendor/openfilm-offline-library')
const bundled = pkg.bundledDependencies || pkg.bundleDependencies || []

const stagingRoot = mkdtempSync(join(tmpdir(), 'no996-editor-pack-'))
const pkgDir = join(stagingRoot, 'package')
const modulesDir = join(pkgDir, 'node_modules')
mkdirSync(pkgDir, { recursive: true })

function copyEntry(rel) {
  const src = join(ROOT, rel)
  if (!existsSync(src)) throw new Error(`pack: missing ${rel}`)
  cpSync(src, join(pkgDir, rel), { recursive: true, force: true,
    ...(devShell && rel === 'vendor' ? { filter: path => path !== join(ROOT, 'vendor', 'official-shell') } : {}),
  })
}

for (const rel of includes) copyEntry(rel)
if (devShell) cpSync(devShell, join(pkgDir, 'vendor', 'official-shell'), { recursive: true, force: false, errorOnExist: true })
for (const rel of excludes) {
  const target = join(pkgDir, rel)
  if (existsSync(target)) rmSync(target, { recursive: true, force: true })
}
// Stamp distribution mode inside the packed manifest only (never modifies git-tracked files).
const stagedPkgPath = join(pkgDir, 'package.json')
const stagedPkg = JSON.parse(readFileSync(stagedPkgPath, 'utf8'))
stagedPkg.dsh = { ...(stagedPkg.dsh || {}) }
if (devMode) delete stagedPkg.dsh.releaseBuild
else stagedPkg.dsh.releaseBuild = true
writeFileSync(stagedPkgPath, `${JSON.stringify(stagedPkg, null, 2)}\n`, 'utf8')

/** The directory a package really lives in (pnpm exposes symlinks at the root). */
const real = path => {
  try { return realpathSync(path) } catch { return null }
}

/**
 * A dependency's installed directory, as seen from the package that needs it:
 * its own node_modules first (pnpm's shared store layout puts siblings there),
 * then whatever Node itself resolves.
 */
function locate(fromDir, name) {
  const local = real(join(fromDir, 'node_modules', name))
  if (local) return local
  const near = real(join(dirname(fromDir), name))
  if (near) return near
  try {
    const require = createRequire(join(fromDir, 'noop.js'))
    return real(dirname(require.resolve(`${name}/package.json`)))
  } catch { return null }
}

const bundledNames = new Set()

/**
 * Give a copied package its own dependency tree, nested the way npm bundles it.
 * pnpm keeps a bundled dependency's own node_modules and prunes top-level ones
 * that the lockfile does not name, so a shared tree would vanish on install.
 */
function fillDeps(packageDir, sourceDir, seen = new Set()) {
  const meta = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'))
  const wanted = { ...(meta.dependencies || {}), ...(meta.optionalDependencies || {}) }
  for (const name of Object.keys(wanted)) {
    const key = `${packageDir}|${name}`
    if (seen.has(key)) continue
    seen.add(key)
    let source
    try { source = locate(sourceDir, name) } catch { source = null }
    if (!source) {
      if (meta.optionalDependencies && meta.optionalDependencies[name]) continue
      throw new Error(`pack: cannot find ${name} (needed by ${meta.name || packageDir})`)
    }
    const target = join(packageDir, 'node_modules', ...name.split('/'))
    if (!existsSync(target)) {
      mkdirSync(dirname(target), { recursive: true })
      cpSync(source, target, { recursive: true, force: true, dereference: true })
    }
    bundledNames.add(name)
    fillDeps(target, source, seen)
  }
}

if (bundled.length) {
  mkdirSync(modulesDir, { recursive: true })
  for (const name of bundled) {
    const src = real(join(ROOT, 'node_modules', name))
    if (!src) throw new Error(`pack: bundledDependency missing node_modules/${name}`)
    const target = join(modulesDir, ...name.split('/'))
    mkdirSync(dirname(target), { recursive: true })
    cpSync(src, target, { recursive: true, force: true, dereference: true })
    bundledNames.add(name)
    fillDeps(target, src)
  }
}

// Bundled modules ship their sources, tests and source maps with them. None of
// that runs: keep what Node needs, drop the rest, and say how much it saved.
// Only the staged copy is touched — repo node_modules is never modified.
const PRUNE_DIRS = new Set(['test', 'tests', '__tests__', 'docs', 'doc', 'examples', 'example', 'coverage', 'benchmarks', 'benchmark', '.github', '.circleci'])
const pruned = { files: 0, bytes: 0 }
function pruneStaged(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (PRUNE_DIRS.has(entry.name)) {
        let bytes = 0
        try { bytes = dirSize(path) } catch { bytes = 0 }
        rmSync(path, { recursive: true, force: true })
        pruned.files += 1
        pruned.bytes += bytes
        continue
      }
      pruneStaged(path)
      continue
    }
    if (entry.isFile() && entry.name.endsWith('.map')) {
      try { pruned.bytes += statSync(path).size } catch { /* size is a report only */ }
      rmSync(path, { force: true })
      pruned.files += 1
    }
  }
}
function dirSize(dir) {
  let total = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) total += dirSize(path)
    else total += statSync(path).size
  }
  return total
}
if (existsSync(modulesDir)) pruneStaged(modulesDir)

// A bundled package may carry its own copy of something that is already at the
// top of the tree. Same name and same version means one file set is enough:
// drop the nested copy and let Node resolve the shared one.
const removedDupes = []
function dedupeNested(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const path = join(dir, entry.name)
    if (entry.name === 'node_modules') { dedupeChildren(path); continue }
    dedupeNested(path)
  }
}
function dedupeChildren(modulesAt, scope = '') {
  for (const entry of readdirSync(modulesAt, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const name = scope ? `${scope}/${entry.name}` : entry.name
    const nested = join(modulesAt, entry.name)
    if (entry.name.startsWith('@') && !scope) { dedupeChildren(nested, entry.name); continue }
    const shared = join(modulesDir, ...name.split('/'))
    if (nested === shared || !existsSync(shared) || !existsSync(join(nested, 'package.json'))) continue
    try {
      const a = JSON.parse(readFileSync(join(nested, 'package.json'), 'utf8')).version
      const b = JSON.parse(readFileSync(join(shared, 'package.json'), 'utf8')).version
      if (a && a === b) { rmSync(nested, { recursive: true, force: true }); removedDupes.push(name) }
    } catch { /* a malformed copy is left for the install to report */ }
  }
}
if (existsSync(modulesDir)) dedupeNested(modulesDir)
if (removedDupes.length) console.log(`pack: removed ${removedDupes.length} duplicate nested copy(ies): ${removedDupes.join(', ')}`)

// onnxruntime-web ships four multi-threaded wasm builds; a browser session picks
// one. JSPI and asyncify are experimental paths we do not select, so their ~45 MB
// never needs to travel. Set NO996_PACK_KEEP_ONNX_ALL=1 to package everything.
// openfilm carries its own nested copy, so every onnxruntime-web/dist is found.
const ortDists = []
function findOrtDist(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const path = join(dir, entry.name)
    if (entry.name === 'onnxruntime-web' && existsSync(join(path, 'dist'))) { ortDists.push(join(path, 'dist')); continue }
    findOrtDist(path)
  }
}
if (existsSync(modulesDir) && process.env.NO996_PACK_KEEP_ONNX_ALL !== '1') findOrtDist(modulesDir)
const dropped = /^ort-wasm-simd-threaded[.](?:jspi|asyncify)[.](?:wasm|mjs)$/
for (const ortDist of ortDists) {
  for (const name of readdirSync(ortDist)) {
    if (!dropped.test(name)) continue
    const target = join(ortDist, name)
    try { pruned.bytes += statSync(target).size } catch { /* report only */ }
    rmSync(target, { force: true })
    pruned.files += 1
  }
}
if (pruned.files) console.log(`pack: pruned ${pruned.files} entr(y|ies), ${(pruned.bytes / 1024 / 1024).toFixed(1)} MB before compression`)

// Strip the split vision weights (~16.99 MB unpacked) from the bundled `openfilm`
// inside this tarball only (never mutating repo node_modules) and patch its
// staged `vision-assets.mjs` so it reads from NO996_VISION_MODELS_DIR and
// never triggers unapproved network downloads when NO996_NO_AUTO_VISION_DOWNLOAD=1.
const bundledVisionModelsDir = join(modulesDir, 'openfilm', 'models', 'vision')
const splitVisionWeights = ['portrait.onnx', 'face.task', 'person.tflite']
if (existsSync(bundledVisionModelsDir)) {
  for (const weightName of splitVisionWeights) {
    const weightPath = join(bundledVisionModelsDir, weightName)
    if (existsSync(weightPath)) rmSync(weightPath, { force: true })
    if (existsSync(weightPath)) throw new Error(`pack: failed to strip ${weightName}`)
  }
}
const stagedVisionAssetsPath = join(modulesDir, 'openfilm', 'src', 'vision-assets.mjs')
if (existsSync(stagedVisionAssetsPath)) {
  let src = readFileSync(stagedVisionAssetsPath, 'utf8')
  const bundledAnchor = "const bundled = fileURLToPath(new URL('../models/vision/', import.meta.url));"
  if (!src.includes(bundledAnchor)) {
    throw new Error('pack: staged openfilm vision-assets.mjs bundled anchor mismatch')
  }
  src = src.replace(
    bundledAnchor,
    "const defaultBundled = fileURLToPath(new URL('../models/vision/', import.meta.url));\nconst activeVisionDir = () => (typeof process.env.NO996_VISION_MODELS_DIR === 'string' && process.env.NO996_VISION_MODELS_DIR) ? process.env.NO996_VISION_MODELS_DIR : defaultBundled;"
  )
  src = src.replaceAll('join(bundled, name)', 'join(activeVisionDir(), name)')
  src = src.replace('const local = join(bundled, name);', 'const local = join(activeVisionDir(), name);')
  const loadingAnchor = '  if (!loading.has(file))'
  if (!src.includes(loadingAnchor)) {
    throw new Error('pack: staged openfilm vision-assets.mjs loading anchor mismatch')
  }
  src = src.replace(
    loadingAnchor,
    "  if (process.env.NO996_NO_AUTO_VISION_DOWNLOAD === '1') { const err = new Error('Vision model not installed locally: ' + name); err.code = 'VISION_MODEL_NOT_INSTALLED'; throw err; }\n" + loadingAnchor
  )
  writeFileSync(stagedVisionAssetsPath, src, 'utf8')
}

// Validate the staged files with the production loader before replacing any tarball.
try {
  const shell = await import(pathToFileURL(join(pkgDir, 'src/official/official-shell.mjs')).href)
  await shell.resolveOfficialShell()
} catch (cause) {
  rmSync(stagingRoot, { recursive: true, force: true })
  throw new Error('pack: staged shell failed startup validation; regenerate the pinned snapshot before shell:bake', { cause })
}

mkdirSync(outDir, { recursive: true })
if (existsSync(outFile)) rmSync(outFile)

const tar = process.platform === 'win32' ? 'C:\\Windows\\System32\\tar.exe' : 'tar'
execFileSync(tar, ['-czf', outFile, '-C', stagingRoot, 'package'], { stdio: 'inherit' })
rmSync(stagingRoot, { recursive: true, force: true })

const bytes = readFileSync(outFile).byteLength
process.stdout.write(`packed ${outFile} (${bytes} bytes; modules: ${[...bundledNames].join(', ')})\n`)
