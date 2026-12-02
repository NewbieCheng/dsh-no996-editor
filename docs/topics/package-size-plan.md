<!-- doc
id: package-size-plan
reader: 维护发布包的人、后续实现瘦身的开发者
fact-source: `npm pack --dry-run --json` 实测（0.22.0）、package.json 的 dependencies/bundledDependencies/files
checked: 0.22.0
rot-if: 依赖变化、打包方式变化或 npm 打包策略变化
-->

# 包体瘦身计划（125.5 MB → 目标 20 MB 上下）

> 先说结论：**问题不在我们的源码**（src 1.5 MB、docs 2 MB），而在随包带上的 `node_modules` 与 `vendor`。
> 目标不是"尽量小"，而是**让每个 MB 都能说清为什么必须在安装包里**。

## 0.1 实测更正（0.22.0）

- `npm pack --dry-run` 的 125.5 MB **不是真实发布包**：真正发的是 `node scripts/pack-tgz.mjs` 产出的 tarball，实测 **113.7 MB**，bundling 了 22 个模块（openfilm、onnxruntime-web、@mediapipe/tasks-vision、playwright-core、zod 及其传递依赖）。
- **bundling 是刻意契约**，不是疏漏：本地 `file:` 安装时 pnpm 会按 package.json 剪枝，若 openfilm 不随包，Studio 会起不来（`tests/native-dependency-declarations.test.mjs` 锁住了这条）。
- 因此瘦身的正路是**在 bundling 内部裁剪**（去掉源码、测试、source map、文档、未使用的 wasm 变体），而不是取消 bundling。

## 0.1 实测更正（0.22.0）

- 真正发布的是 `node scripts/pack-tgz.mjs` 产出的 tarball：**113.7 MB**，bundling 了 22 个模块（openfilm、onnxruntime-web、@mediapipe/tasks-vision、playwright-core、zod 及传递依赖）。`npm pack --dry-run` 的 125.5 MB 只用来对比，不是发布物。
- **bundling 是刻意契约**：本地 `file:` 安装时 pnpm 会按 package.json 剪枝，openfilm 不随包就等于 Studio 起不来；`tests/native-dependency-declarations.test.mjs` 锁住了这条。实测去掉 bundling 会直接让两个测试失败，已回滚。
- 所以正路是**在 bundling 内部裁剪**：去掉 bundled 模块里的源码、测试、source map、文档与未使用的 wasm 变体，保留运行时最小集合。P1 的落点是 `scripts/pack-tgz.mjs`。

## 1. 实测构成（0.22.0，`npm pack --dry-run`）

| 项 | 体积 | 说明 |
|---|---|---|
| 整包 tarball | **125.5 MB** | 5072 个条目 |
| `node_modules` | 268.3 MB（解包） | 打包时被带进来，是体积主因 |
| ├ `onnxruntime-web` | **143.6 MB** | 单个体积最大，主要用在本地视觉/语音 |
| ├ `openfilm` | **72.6 MB** | 固定的 Studio 运行时 |
| ├ `@mediapipe/tasks-vision` | 29.8 MB | 本地视觉任务 |
| ├ `playwright-core` | 12.1 MB | 自动化/截图检查用 |
| └ `zod` | 3.4 MB | 运行时校验 |
| `vendor/` | 42.2 MB | 壳快照（必需）+ 模板（可拆） |

## 2. 拆分方案（按收益排序，逐条可独立验收）

### P1 · 裁掉 onnxruntime-web 的多余构建（预计省 100 MB+）

`onnxruntime-web` 同时带 WASM、WebGPU、Node 等多套产物，而我们只用其中一套。

- 做法：安装后把**实际加载的那几个文件**复制进 `vendor/onnx/`，运行时从那里加载；从 `dependencies` 移除，改为构建期依赖（`devDependencies` + 预置脚本）。
- 验收：本地视觉/语音功能全部可用；`node_modules/onnxruntime-web` 不在包里；tarball 减少 ≥100 MB。
- 风险：升级 onnxruntime 时要重跑预置脚本；需要在 CI 里校验文件哈希。

### P2 · openfilm 只带运行时，不带源码（预计省 50 MB+）

现在带的是整个包（含测试、源码、source map）。

- 做法：发布前用一个脚本从 `node_modules/openfilm/dist` 打包出 `vendor/openfilm-runtime.zip`（或只复制必要文件），安装后首次启动解压到缓存目录；`dependencies` 里保留版本号用于对账，但不再随包。
- 验收：Studio 能启动、路由正常；包里不含 `openfilm` 的源码与测试；升级只改版本常量。
- 风险：首次启动多一步解压；需要校验哈希，避免半包。

### P3 · 把"可选能力"变成真的可选（预计省 40 MB）

- `@mediapipe/tasks-vision`（30 MB）、`playwright-core`（12 MB）只在特定功能用到：
  - 视觉：改为首次使用时按需下载并本地缓存（给出明确进度与失败提示）。
  - `playwright-core`：仅在开发/自动化检查使用，放到 `devDependencies`。
- 验收：没安装可选能力的用户，其他功能零影响；安装失败有可读错误，不静默降级。

### P4 · vendor 里的模板与壳（预计省 10–30 MB）

- 壳快照**必须随包**（离线可用是承诺），不动。
- `vendor/templates` 里体积大的素材（如 10.4 MB 的内嵌字体）可拆成"内容包"，首次使用时下载或随可选包提供。
- 验收：四个示例模板在不下载内容包时仍可播放（用轻量占位），下载后画面完整。

### P5 · 发布流程加固

- `prepack` 校验：`node_modules` 里若出现未列入白名单的目录，直接失败。
- CI 记录 tarball 体积，超过阈值（例如 25 MB）时报警而不是悄悄变大。

## 3. 为什么不是"再拆一个 npm 包"就完事

你之前把模型拆出去过一次，方向是对的，但**拆包只解决"安装时下载小"**：如果新包仍然 bundling，用户装两个包总下载量没变，只是更难解释。

所以判断标准是三条：

1. 用户**必须**有的（插件主体、壳快照、必要的本地运行时）→ 必须随包，但只带实际用到的产物。
2. 用户**可能需要**的（视觉、语音、自动排版）→ 可选包或首次使用时下载。
3. 只有**开发/发布**需要的（playwright、测试工具）→ 绝不进安装包。

## 4. 执行顺序与验收

| 阶段 | 目标体积 | 必须观察 |
|---|---|---|
| 现在 | 125.5 MB | 基线 |
| P1 后 | ≤ 25 MB | 本地视觉功能可用 |
| P2 后 | ≤ 20 MB | Studio 启动正常 |
| P3 后 | ≤ 12 MB | 可选能力缺失不影响主体 |
| P4 后 | ≤ 10 MB | 示例模板可用 |

每阶段都要：`npm pack` 对比体积、跑 `npm run check`、在一台干净机器上安装并冒烟。

## 5. 不做的事

- 不为了变小而删功能；可选能力要"可选"，不是"消失"。
- 不把壳快照改成联网加载（离线可用是承诺）。
- 不用 CDN 替代本地运行时（企业内网装不上）。
