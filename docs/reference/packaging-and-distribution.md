<!-- doc
id: reference-packaging-and-distribution
reader: 打包发布者、排查坏包或跨平台环境问题的开发者
fact-source: package.json, scripts/build-official-shell.mjs, scripts/release-check.mjs, src/host/download-sources.mjs, src/host/download-stall.mjs, src/tools/tool-installer.mjs, cordis.patch.yml
checked: 0.30.1
rot-if: 修改 bundledDependencies/optionalDependencies、打包脚本、下载源或跨平台工具配置
-->

# 打包、分发与跨平台环境保障

本文说明 OpenFilm 源码如何构建进插件包、发布包如何避免缺依赖变成"坏包"，以及 FFmpeg / SenseVoice 模型的多源切换与 Windows / macOS 适配边界。

组件更新与回滚边界见[包体与升级指南](../topics/package-size-plan.md)。

**安装 / 更新 / 发版步骤**不在这里——只认 [`playbooks/publish.md`](../playbooks/publish.md)。

## 1. OpenFilm 源码打包流水线

```mermaid
flowchart LR
    A[固定版上游] --> B[重放源码补丁]
    B --> C[编译桌面壳]
    C --> D[校验公告与快照]
    D --> E[烘焙主题并重算哈希]
    E --> F[打包和解包复核]
    G[构建 DSH 客户端] --> F
```

## 2. 分发依赖矩阵（防坏包机制）

以[包清单](../../package.json)和解包结果为准。内核单独解析，不等于 UI 快照。

| 类别 | 包含项 | 分发方式 | 说明 |
|---|---|---|---|
| 剪辑内核 | `openfilm` → `@newbiecheng/openfilm-kernel@0.5.5-no996.3` | npm 别名依赖 | 核对锁文件及实际安装版本 |
| 运行依赖 | `playwright-core`、`@mediapipe/tasks-vision`、`onnxruntime-web` | 普通依赖 | 不属于随包内置清单 |
| 契约校验 | `zod` | `bundledDependencies` | 解包后检查模块存在 |
| 可复用创作包 | `packages/no996-scene-kit`、`packages/no996-motion-runtime` | 主包 `files` 携带源码与浏览器产物 | 模板构建使用同一实现；当前未作为独立 npm 包发布 |
| 插件壳与预设资产 | `index.js`、`client.js`、`src/`、`vendor/official-shell/ui/`、`vendor/templates/`、`vendor/providers/no996/`、`skills/`、`assets/`、`locale/`、`cordis.patch.yml` | `package.json` `files` | `vendor/official-shell/ui/` 带 `manifest.json` sha256 校验 |
| 媒体与本地语音原生包 | `ffmpeg-static`、`ffprobe-static`、`sherpa-onnx-node` | `optionalDependencies` | 设为可选依赖，防止某平台缺少预编译二进制时阻塞整个插件安装 |

> **关键打包约束**：跨平台发布的 `.tgz` 不得把单平台 `node_modules/sherpa-onnx-node` 下的 Windows `.node` 原生二进制混进 tarball，否则 macOS 用户安装后本地转写原生引擎会因架构不匹配而不可用。原生包应由目标端按 `optionalDependencies` 匹配或走内置下载器补齐。

## 3. 外部工具与模型的多源自动切换与卡死保护

核心工作台与时间轴不依赖外部下载即可启动；仅当用户使用视频转码/探测或本地口播转写时，才按需触发下载（`src/host/download-sources.mjs`、`src/host/download-stall.mjs`、`src/tools/tool-installer.mjs`）：

| 资源 | 探测顺序 | 自动切换下载源 | 保护机制 |
|---|---|---|---|
| **FFmpeg / FFprobe** | 1. 目标平台安装的可选依赖 `ffmpeg-static` / `ffprobe-static`<br>2. 系统已装（Windows: WinGet / Scoop / Chocolatey；macOS: `/opt/homebrew/bin`、`/usr/local/bin`、`/usr/bin`）<br>3. `$DSH_HOME` 私有工具目录 | 国内镜像 `npmmirror` → 官方源 `github` / `npm` | `download-stall.mjs` 连接/空闲卡死看门狗，超时自动中断并切换备用源 |
| **SenseVoice 口播模型**（约 228 MB） | `$DSH_HOME` 本地模型目录 | 国内镜像 `hf-mirror` → 官方 `huggingface`（支持 `NO996_OPENFILM_ASR_BASE_URL` 覆盖） | 未下载时不阻塞其余所有剪辑与对话功能 |

## 4. Windows 与 macOS 适配边界

| 维度 | Windows | macOS |
|---|---|---|
| 系统工具探测 | WinGet / Scoop / Chocolatey / PATH | Homebrew（`/opt/homebrew/bin`）、`/usr/local/bin`、`/usr/bin` |
| 下载 URL 架构匹配 | `win32-x64` / `win32-arm64` | `darwin-x64` / `darwin-arm64` |
| 预设终端工具（`cordis.patch.yml`） | `tool-pwsh` | `tool-bash` |
| 真机 GUI 验收情况 | 已通过真机桌面端验证 | 仅完成代码路径与跨平台参数适配，**尚未在 macOS 真机上做完整 GUI 验收** |
