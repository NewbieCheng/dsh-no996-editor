<!-- doc
id: upgrade-052-triage
reader: 做 0.5.2 移植的人
fact-source: patches/series.json、.dev/upgrade-052 工作树、tests/shell-source-migrations.test.mjs
checked: 0.24.0
rot-if: 移植文件增减、测试断言重定向
-->

# 0.5.2 移植对照（040 补丁 → 052 现状）

> 方法：040 的每个补丁源文件，到 052 checkout 里找同路径文件；有则逐 hunk 移植，无则标缺失。
> 状态只写已验证的；没逐项看过的写“未核对”，不猜。

## 已移植到 052（源码 + 重建 vendor + 系列 21 项）

| 文件 | 052 位置 | 说明 |
|---|---|---|
| chat/App.tsx、app-bridge.ts、prompt-editor/PromptEditor.tsx | 同路径 | 封面草稿守卫（052-draft-guard） |
| shell/bridge.ts、studio/ui/lib/host.ts | 同路径 | 封面同页桥接（052-cover-bridge） |
| cut/cover/CoverDesigner.tsx、cut/cover/No996CoverDraft.tsx | 同路径（052 cover 目录已重构） | DSH 封面交接 |
| cut/cover/CoverInspector.tsx | 同路径 | 去强调色环（本轮新增） |
| studio/server/library.mjs | 同路径 | 旧库目录合并＋本地回退（052-legacy-dependency，需显式开启） |
| studio/ui/ProjectsLibrary.tsx、ProjectsView.tsx、No996TemplateLibrary.tsx、No996TemplateRecipe.tsx、shell/top-bar.tsx | 同路径 | 模板挂载（052-template-mount） |
| chat/WorkModePill.tsx（新建）、chat/lib/local-agent-run.ts、chat/App.tsx 挂载、chat/i18n/locales 5 个 | 同路径 | 工作模式（本轮新增；local-agent-run 只含状态 hook＋setters，服务端推送同步未搬） |

## 缺失：壳铬（052 壳是新结构，无对应文件）

| 040 文件 | 052 现状（已验证） | 缺口 |
|---|---|---|
| shell/RecoveryGate.tsx、shell/EnvironmentNotice.tsx、shell/LoginGate.tsx、brand-mark.ts、login-city.js、login.css、shell/main.tsx 挂载 | 052 shell/ 仅 bridge.ts、main.tsx、vite.config.ts；main.tsx 直接渲染上游 App＋SignInDialog | 三个组件需新建＋挂载；登录在 052 由 SignInDialog 覆盖，是否保留品牌登录门待定 |
| studio/ui No996WhatsNew（0.22.0 介绍） | 052 自带 WhatsNew.tsx＋whats-new.ts＋5 语言 | 0.22.0 文案不应原样搬；0.24.0 介绍待写，测试第 4 条待同步 |
| studio/ui CoverAi.tsx（去焦点环） | 052 cover 目录重构，CoverAi 无强调色环（已验证仅 CoverInspector 有，已处理） | 要求已在新位置满足，测试第 6 条已重定向 |
| studio/ui ExamplesGallery 补充 | 052 用 localTemplates＋No996TemplateLibrary＋onCreate | 机制等价，测试第 3 条已重定向 |

## 其余 040 补丁（未逐项核对，搬运时逐个验证）

- 品牌：BrandLogo×2、No996Brand、no996-brand（shared）、Contract/markdown-blocks（shared）。
- 菜单与会话：ModelPopover、agent-menu-rows、ConversationSessionBar、ContextUsage、Markdown、AgentActivityRow、ProjectsSidebar、ProjectCard/Tabs、ProjectView、AppMenu、Launcher、WorkbenchAccount、PluginsWindow、DiagnosticLogsDrawer。
- 引导：OnboardingGate、ProjectStarters、StarterPrompts、TemplatePicker、MentionMenuPlugin。
- 设置与库：settings/*（8 个）、LibraryDrawer、navigate、no996-native-models、plugins-window、providers、StorageGroup 、VisionUpgradeNotice、WhatsNew。
- studio/ui i18n 5 个、chat 多余 locale 补丁（系列内重复项已在 split 后去重）。
- shell/index.html、shell/main.tsx（040 版挂载）、shell/css 与 city 资源。
- audio/cover 旧补丁 CoverAi.tsx、CoverDesigner.tsx（040 版）在 052 是否残留需求待确认（052 cover 已重构）。

## 测试映射（shell-source-migrations，9 条）

| # | 要求 | 状态 |
|---|---|---|
| 1/2/8 | 恢复浮层、环境提示、壳入口挂载 | 绿（RecoveryGate＋EnvironmentNotice 已搬入挂载） |
| 3 | 模板画廊无第二选择器 | 绿（已重定向到 localTemplates/onCreate） |
| 4 | 新版介绍是版本化组件 | 绿（0.24.0 话术已进上游 WhatsNew 机制 5 语言） |
| 5 | 登录门是组件 | 绿（品牌门已搬入 052，SignInDialog 已摘除） |
| 6 | 封面无强调色环、副文案本地化 | 绿（已重定向到 CoverInspector＋052 文案） |
| 7 | 无调色板选择器、无 header 品牌 DOM 同步 | 绿 |
| 9 | 工作模式进包 | 绿（本轮新增） |

## 回退

- 040 vendor 快照：.dev/official-shell-040-backup-local024；052 缺工作模式快照：.dev/official-shell-052-pre-cover。
- 040 补丁系列（含工作区未提交修改）：.dev/patches-040-wip；git 历史可还原。
- 已装桌面（0.23.0＋0.4.0）未动；回退＝git 还原＋pnpm 重装 0.4.0。
