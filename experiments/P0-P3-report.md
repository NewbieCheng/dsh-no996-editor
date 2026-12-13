# No996 Native Studio · P0–P3 探针与能力保留报告

> 基线：DSH `0.3.0-rc.1` · OpenFilm 内核 `@newbiecheng/openfilm-kernel@0.5.5-no996.2` · 2026-12-13

## 1. P0 能力保留表（保留 / 适配 / 隔离）

| 能力域 | 原调用者 / 入口 | 依赖模块与文件 | 状态 | 新适配器 / 归属 |
|---|---|---|---|---|
| 身份与浏览器准入 | `studio-controller.mjs` | `src/studio/studio-controller/browser-admission.mjs` | **直接复用** | `src/host/access/access-guard.mjs` |
| 原生会话绑定与恢复 | `studio-controller` / `official-chat-rpc` | `src/native/session/gateway.mjs`, `dsh-session-store.mjs` | **需改造（去旧壳）** | `src/adapters/dsh/session/native-session-adapter.mjs` |
| 制片工作模式与权限交集 | `film-mode.mjs`, `agent-tool-mask.mjs` | `src/native/work-mode.mjs`, `mode-policy.mjs` | **需改造** | `src/domain/policy/work-policy.mjs` |
| 子 Agent 派发与团队 | `src/batch/service.mjs`, `subagent-dispatch.mjs` | `subagent-dispatch.mjs` (`describeDispatchSupport`) | **适配复用** | `src/adapters/dsh/team/team-adapter.mjs` |
| 离线转场/特效/滤镜/花字库 | `library-presets.mjs`, `creation-library.mjs` | `src/film/library-presets.mjs`, `openfilm/studio/server/library.mjs` | **直接复用（504 项实测）** | `src/engine/library/library-adapter.mjs` |
| 无头编码、探测与导出 | `studio-runtime.mjs`, `export-tool.mjs` | `openfilm/kernel/encoders`, `openfilm/kernel/media-tools`, `ffmpeg-static`, `ffprobe-static` | **隔离无头复用** | `src/engine/openfilm/media-adapter.mjs` |
| LLM & Web Providers | `index.js` | `no996-llm-provider.mjs`, `no996-web-provider.mjs` | **原样保留** | `index.js` |
| 旧 Studio 服务与 iframe 壳 | `studio-panel.mjs`, `studio-proxy.mjs`, `studio-runtime.mjs` | `vendor/official-shell` | **暂留兜底（主入口已切原生）** | C1 验收后退役 |

## 2. P1 原生 UI 探针实测结论 (`experiments/conversation/probe-native-surface.mjs`)
- **结论：采用路线 B（诚实原生导航 + 配对返回 + 只读会话投影）**
- `factory:conversation.content` 为 `session-maybe` 工厂，在 `0.3.0-rc.1` 无公开的任意插件面板宿主 provider；不通过 DOM 搬运或私有 Fiber 强行内嵌。
- 合法挂载点：`sidebar.panellist` + `main`（主工作台 `no996-openfilm`）、`conversation.input.left`（制片模式）、`conversation.session.panel.section`（当前绑定作品上下文 + 返回创作台）、`conversation.session.header.actions`（在剪辑区续聊）。
- 小手定位策略：插件自有组件标记 `data-no996-source` + 开发期 `src/dev/inspect/` 映射（由 `pack-tgz.mjs` 的 `!src/dev/**` 从发布包物理剔除）。

## 3. P2 团队与子会话探针实测结论 (`experiments/team/probe-team-contract.mjs`)
- `agentTeams.setEnabled` 仅对存活根会话有效，子会话调用被拒绝。
- 两名成员读取同一 `(leadSessionId, teamTaskId)` 任务板；并发 `updateTask` 仅携带正确 `expectedRevision` 的一方胜出，另一方收到 `CONFLICT`。
- `connection.admit` 中非交互 API peer (`interactions: 'none'`) 无法通过桌面/浏览器准入。
- 关闭 `agentTeams` 开关不会伪报已派发子任务停止；停止与关开关严格分离。

## 4. P3 无旧壳内核探针实测结论 (`experiments/media/probe-headless-kernel.mjs`)
- 无需启动 OpenFilm Studio HTTP 服务或 iframe：
  - `openfilm/kernel/encoders`、`openfilm/kernel/media-tools` 正常加载。
  - `loadBuiltInLibraryModule()` 成功加载离线素材库，共 **504** 项。
  - `ffmpeg-static` 与 `ffprobe-static` 均可用；无头生成 3 秒 640x360 H.264 + AAC MP4 成片（43,865 字节）并通过 `ffprobe` 校验（`video` + `audio` 双流）。
