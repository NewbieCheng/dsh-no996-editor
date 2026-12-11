<!-- doc
id: architecture
reader: 开发者、智能体
fact-source: index.js、cordis.patch.yml、src/native/dsh-native-agent-service.mjs、src/film/template-reference.mjs、src/tools/export-policy.mjs
checked: 0.28.0
rot-if: 进程模型、对话边界、预设/模板注入方式变化
-->

# 架构：OpenFilm × DSH 原生直连

> 只写“系统长什么样、边界在哪”。进度在 `docs/STATE.md`；历史 ACP 边车方案保留在 `feat/acp-chat` 分支。

## 1. 总体架构：Host 进程内直连 `ctx.sessionController`

```text
┌─────────────── OpenFilm 面板（官方壳，iframe） ───────────────┐
│  左侧：Studio 时间轴 / 画布 / 预览                            │
│  右侧：聊天 UI ← SSE /__dsh/official-events & RPC             │
└───────────────────────────────▲──────────────────────────────┘
                                │ Host 进程内直接适配（零子进程）
┌───────────────────────────────┴──────────────────────────────┐
│ no996-editor（DSH Cordis 插件，运行在 DSH Host 进程内）       │
│  ├─ dsh-native-agent-service：直连 ctx.sessionController      │
│  │    · create({ workspaceId, agentPreset: 'openfilm-video-editing' })
│  │    · prompt / follow(assistantStream: true) / cancel       │
│  │    · selectModel / modelCatalog / projections              │
│  ├─ preset-openfilm-video-editing（cordis.patch.yml）：       │
│  │    · persona（剪辑与动效搭档）+ openfilm-prompt + openfilm-skills │
│  │    · agent-instructions（projectRootMarkers: .film/film.html）
│  │    · skill-filesystem（includeDefaultRoots: false）         │
│  └─ openfilm_* 工具：进程内直调（isProjectAgent 按 sessionId 鉴权）
└──────────────────────────────────────────────────────────────┘
```

## 2. 关键设计机制

### 2.1 会话与工作区边界
- **一条对话 = 一条原生 DSH 会话**：映射保存在 `$DSH_HOME/no996-openfilm/native-sessions.json`（`projectId + conversation -> sessionId`）。
- **剪辑区与工作区共用一条会话**：新建会话只复用已有且目录匹配的 `workspaceId`，不为影片注册新工作区。绑定对话**不再从工作区列表隐藏**：工作区行与剪辑区行是同一条 DSH 会话的两扇门，两边天然一致，无需复制会话来找历史（早期版本曾隐藏这些行，导致用户复制会话反而分叉历史，0.21.12 起移除）。切换区域不改变归档状态。
- **项目改名不移目录**：工作台以项目 ID 保存显示标题，顶部、项目库和剪辑区读取同一名称；原生会话的 `cwd`、影片文件和项目 ID 不变。旧版已移动目录时，保留历史但拒绝在失效目录续聊。
- **不抛误导性 503**：429 限流、冷却期等模型/回合业务错误仅通过 SSE `done: { ok: false, error }` 在聊天框内提示，不再触发底部全局 HTTP 503 红条。

### 2.2 预设联动、指令链与模板发现
1. **预设与 Skill 隔离**（[cordis.patch.yml](../cordis.patch.yml)）：
   - `preset-openfilm-video-editing` 内置 `@deepseek-ai/dsh-persona`（剪辑与动效搭档人设）、`@newbiecheng/dsh-no996-editor/openfilm-prompt`、`@newbiecheng/dsh-no996-editor/openfilm-skills`（注册包内 [`skills/`](../skills/) 下的技能，包括导演、剪辑、动效、Vibe Craft），并设 `skill-filesystem.includeDefaultRoots: false`，不继承 DSH 全局技能根。
   - `agent-instructions` 配置 `projectRootMarkers: ['.git', '.film', 'film.html']`，保证影片文件夹自身就是指令根，仓库/单仓上层的 `AGENTS.md` 不进入影片对话。
2. **模板是可选资源**（[目录](../src/film/template-catalog.mjs)）：搜索只读清单，按比例、用途和槽位缩小范围，最多返回 5 项。用户点名时才按 ID 读说明；外部包仅作为参考数据。内置模板建片记录 `.film/templates.json`；新配方建片记录 `.film/template-reference.json`，只有经过校验的画幅、场景和槽位计数作为数据提供给当前剪辑会话。模板正文不进入系统指令，不再给项目指令添加或刷新模板块。既有文件不迁移。

### 2.3 聊天桥、实时模式和显式技能

- **请求链**：OpenFilm 聊天组件 → [iframe facade](../src/official/official-facade.mjs) → [Studio Host RPC](../src/studio/studio-controller.mjs) → [原生 Agent 驱动](../src/native/dsh-native-agent-service.mjs) → DSH `sessionController`。浏览器路径/会话 ID 不是授权依据；Host 验证项目并根据 `(projectId, conversation)` 绑定会话。流式状态经 SSE 返回。
- **模式与模型**：发送前确保当前剪辑 Agent 已注册一个必需的 `systemPrompt.context`；每次装配/刷新读取本会话的模式、实际阶段和自动导出，不拼到用户正文。当前模型留在菜单和请求元数据，不重复注入。项目指令、运行环境、技能目录仍由 DSH 分别提供，剪辑界面不把它们渲染成用户消息，工作模式继续用一个控件。手动模式优先；切回 Auto 清理旧阶段，模型根据新请求调用 `no996_mode` 更新阶段，Host 发 `mode_update` 刷新界面。这不是输入框层面的自动分类器。与 DSH `/plan` 一样，已发出的模型请求不被倒改；`/plan` 在轮中把选择排到下一个接受的步骤，剪辑模式则即时保存选择并在下一次提示装配/刷新时读取，不调用 `/plan`、不改变沙箱权限。切模型时以会话确认的模型和档位为准，「默认」不提交自造档位。
- **三个入口，一份状态**：剪辑台面板里的聊天、DSH 原生会话里的输入框控件、模型自己调用的 `no996_mode` 共用同一套模式状态。剪辑台绑定的会话读写 `(projectId, conversation)` 那份；从 DSH 自己的输入框开的剪辑预设会话读写会话级的那份（[film-mode](../src/native/film-mode.mjs)、`~/.dsh/no996-openfilm/film-modes.json`、`/api/no996-openfilm/film-mode`）。`/film-mode` 是注册在 Agent 上下文上的命令，所以只有该预设的会话在斜杠菜单里看得到它。模式决定这一轮发哪些工具（[tool-exposure](../src/studio/tool-exposure.mjs)：快速对话 8、设计 14、批量 15（额外提供须经确认的批量工具）、执行 23；auto 用实时 `effective`，读不到状态才发全量）。
- **三种本机来源**：[技能目录](../src/native/film-skill-selection.mjs) 合并剪辑预设内置技能、OpenFilm 已启用的个人/项目技能，以及 DSH 设置中的[创作库](../src/host/creation-library.mjs)。导入 Markdown 不导入脚本和附件；启用后可在 `/` 菜单选用。提示词可独立保存；一个项目最多有一条明确启用的默认提示词。历史会话和 DSH 全局技能目录不受影响。
- **引用与执行分离**：`skills:list` 不开模型回合，只返回目录和 ID。发送时 Host 按项目、启用状态和引用版本复核内容，才进入本轮上下文；不修改历史用户正文，不授予工具权限。联网 Skill 来源、附带资源和凭据管理未启用。
- **Host 授权**：[创作能力分组](../src/host/creation-capabilities.mjs)用于工具可见性、分组设置和派发检查；混合用途工具读取参数做检查，DSH 网络工具在剪辑预设内单独限制。这些是产品入口策略，不是操作系统沙箱。[导出策略](../src/tools/export-policy.mjs)要求生产阶段、可编辑交付检查与用户启用自动导出，或使用活跃剪辑回合的单次 UI 确认；同一回合相同参数不重复排队。人工导出保持独立。

### 2.4 流式、工具展示、上下文占用与自动压缩
- **流式与思考收口**：`follow({ assistantStream: true })` 实时下发 `text-delta` / `reasoning-delta`（`end` 帧带 `seal: true` 防重复拼接），并在 `assistant/message` 下发权威 `agent_message_chunk`，由前端 `claimAttempt` 接管并将「正在思考」收口为「思考了 Xs」。
- **全量工具行**：`mapToolCallForUi` 将 DSH 原生工具（`pwsh` / `bash` / `read` / `glob` / `grep` / `write` / `edit` / `web_search` / `web_fetch` / `skill`）与 `openfilm_*` / `openfilm_cli` 统一映射到持久化的 `ActRow`，并透传精简 `rawOutput`。
- **上下文占用与自动压缩**：
  - 从 `follow()` 初始 `snapshot.projections` 及每轮 `sessionController.projections({ sessionId })` 读取 `contextPressure`（`contextWindow`、`projectedTokens ?? pressureTokens`），实时推送 `usage_update` 驱动底部 `ContextUsage` 圆环与 85% 预警高亮；
  - 监听 DSH 宿主自动压缩事件 `compaction/start` → `compaction/end`，向面板展示压缩活动行并在压缩完成后刷新占用百分比。

### 实时舞台演示

- 只有「新建项目 → 实时舞台演示」建立运行时状态。项目仍通过 Studio 注册，空影片只是兼容锚点；[Host 运行时状态](../src/studio/runtime-preview.mjs)按验证后的项目 ID 读取和持久化，只有内置 SVG 舞台消费。原生剪辑会话的工具与手动编辑共用带修订检查的写入路径；提交后发项目范围的修订通知，界面重读快照。普通项目、配方及第三方 .motion 导入不执行外来代码。

### 2.5 DSH 工具、可复用创作包与 OpenFilm 媒体能力共存
- **工具分工**：DSH 原生工具负责联网检索（`web_search`/`web_fetch`，依赖宿主 `ctx.web` 提供商如 `web-search-deepseek`）、通用文件读写与命令行；`no996_*` 负责影片合成读取、分镜、抽帧、效果库、时间轴编辑与导出，`no996_cli` 只保留不会另开 Studio 的只读动词。
- **创作包**：`packages/no996-scene-kit` 提供 DOM/SVG 场景、字幕、安全区和影片页组装；`packages/no996-motion-runtime` 提供只依赖时间 `t` 的确定性动作。两者是源码依赖，不是独立运行时服务。
- **模板提炼**：`src/film/template-analysis.mjs` 把已保存项目或成片整理成草稿：项目路线保留真实结构与 observed 段落，成片路线用内置组件重建并标注 inferred 与不可还原项。配方 v2 的槽位只声明「可替换什么」，替换值在创建时填入，编译出的项目自包含。
- **本地配方**：项目标题菜单的「另存为本地模板」通过 `template:recipe-*` / `template:local-*` RPC 读取已保存影片，只提取选中页面和直接本地资源，保存为 `recipe.json` + 内容寻址素材。配方导入不执行 HTML/JS；市场索引只作为数据，安装校验 SHA-256。本机与市场的 `.motion` 共用[格式路由与配方转换](../src/film/motion-import/index.mjs)；原生包走兼容解析，MotionGit 公开内容包只读清单及素材，受保护包必须先走受信 Host 的授权导出，不能退回公开解析。
- **媒体供应商共用**：`no996` 配音及后续扩展的生图/生视频服务通过 `<sharedHome>/providers/no996/provider.mjs` 注册进 OpenFilm 媒体网关（`/api/get`），Agent 统一经由 `openfilm_get` 调用，与 DSH 对话模型零冲突。
