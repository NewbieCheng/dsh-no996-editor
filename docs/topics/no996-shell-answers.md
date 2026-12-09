<!-- doc
id: topic-no996-shell-answers
reader: 维护者本人；接手壳与内核拆包工作的开发
fact-source: package.json 与锁文件、vendor/official-shell/manifest.json、patches/series.json、src/studio 与 packages/openfilm/studio/ui 源码、~/.dsh/no996-openfilm/logs 诊断日志
checked: 0.28.0
rot-if: 拆包方式变化、内核版本号规则变化、更新日志入口移动

-->
# 不加班剪辑台：核心问答与机制速查

> 这份文件回答维护者反复问到的几件事。它只讲**现在的**约定，不记录历史争论。
> 相关细则：[上游 fork 修改手册](../playbooks/upstream-fork-handbook.md)、[发布手册](../playbooks/publish.md)、[状态页](../STATE.md)。

## 一、两个包，各管什么

| 包 | 里面装什么 | 改动后要发谁 |
|---|---|---|
| `@newbiecheng/dsh-no996-editor`（主包，约 25.9 MB slim） | DSH 插件本体 + **聊天壳**（`vendor/official-shell`）+ 工具与 Host 逻辑 | 只改壳/Host/工具 → 只发主包 |
| `@newbiecheng/openfilm-kernel`（内核包，约 37 MB tarball） | 官方 OpenFilm 0.5.5 内核 + 我们的剪辑台 UI（`studio/ui/dist`） | 改剪辑台 UI（画布、模板市场、更新日志、剪辑台设置）→ **必须发内核**，并把主包依赖版本号跟上 |

一句话：**壳在主包里，剪辑台在内核里。**

- 60 MB 的 `--dev` 包只用于本地测试，含离线素材库（34.6 MB），**永远不要发 npm**。
- `--slim` 才是发版包；`vendor/openfilm-offline-library` 被独立出去。
- 发版依赖必须写成 `npm:@newbiecheng/openfilm-kernel@<版本>`；`file:vendor/kernel/*.tgz` 只用于本机迭代（`dsh plugin add` 装 tarball 时 pnpm 解析不了嵌套 `file:` 依赖，实测会失败）。

## 二、内核版本号规则（重要）

- 上游版本号保持不变，我们加后缀：`0.5.5-no996.2`（unpublish 过的号会被 npm 永久钉死，不能复用）。
- 代码里区分两个版本：
  - `OPENFILM_VERSION`：**上游基版本**（`0.5.5`），用于 `studioContract()` 与壳 manifest 比对；
  - `OPENFILM_KERNEL_VERSION`：实际安装的完整版本（`0.5.5-no996.2`），用于健康检查与安装校验。
- pin 解析同时支持：`npm:@newbiecheng/openfilm-kernel@X.Y.Z(-no996.N)`、`file:vendor/kernel/openfilm-X.Y.Z(-no996.N).tgz`、纯 `X.Y.Z`。

## 三、更新日志（whats-new）在哪

- 文案：`packages/openfilm/studio/ui/src/lib/whats-new.ts` 的 `NO996_NOTES`（只写中文，其它语言沿用）。
- 入口：剪辑台左侧栏底部的**版本号按钮**（`ProjectsSidebar`）→ 弹出更新公告；也可从「设置 → 关于」再次打开。
- 发版时把 `NO996_ANNOUNCEMENT_VERSION` 改成新版本号，并把这一版用户能感知的变化写进 `NO996_NOTES`（最多 24 条）。
- 测试约定：更新日志**属于我们要发的 UI**（`tests/shell-source-migrations.test.mjs`），但上游那套“更新公告/仓库引流”卡片不许出现。

## 四、工作模式（含批量制片）为什么有时点不动

模式状态是**按「项目 + 对话」存的**，走 `setAgentWorkMode(projectId, conversation, agent, mode)`：

1. 会话必须绑定到 OpenFilm 项目（`projectId` 非空）。从普通对话（未绑定项目）发起时，画布/批量这些“项目内动作”没有落点。
2. 顶部出现「重试定位剪辑会话」就是绑定丢失的信号——此时切换模式**不会报错，但也不会生效**，这是当前的体验缺陷（待修：未绑定时应禁用并提示原因，而不是静默无效）。
3. 批量制片本身由对话里的 `no996_batch` 工具驱动；`BatchProgressPill` 只在存在批次时出现，位置在工作模式胶囊右侧。

## 五、工具数量为什么是 21 / 23 / 更少

- 源码里工具名 23 个；`no996_draft` 目前**没有接线**（`createDraftTool` 无调用点），所以运行时注册 21 个左右。
- 每轮实际发送的工具按模式裁剪（`src/studio/tool-exposure.mjs`）：chat 只发核心 8 个，design 发核心 8 + 规划 6，produce（含批量制片）全发。
- 设置页那句「按制片模式发送」说的就是这件事。

## 六、出错时先看哪里

| 现象 | 先看 |
|---|---|
| 剪辑台/壳白屏、脚本异常 | `~/.dsh/no996-openfilm/logs/diagnostics-YYYY-MM-DD.jsonl`（每行一条，含 `message`/`stack`/`location`） |
| 壳行为异常 | 同上，`code` 为 `JS_ERROR` / `BOOT_RENDER_TIMEOUT` / `IFRAME_SILENT_TIMEOUT` |
| 装不上、起不来 | `~/.dsh/profiles/desktop/.plugin-manager/logs/operation-*/pnpm.log` |
| 引擎/内核报错 | `~/.dsh/no996-social-workbench/diagnostics.log`（这是另一个插件，别混淆） |

常见错误码与含义：

- `JS_ERROR`：页面脚本抛错（`ReferenceError: X is not defined` 通常是打包时留下的悬空标识符）。
- `BOOT_RENDER_TIMEOUT`：`#root` 没渲染出来（白屏）。
- `IFRAME_SILENT_TIMEOUT`：工作台 iframe 没发 boot 信号。
- `HTTP_404`：某个路由打到没有它的源（例如壳轮询 `/api/no996-openfilm/batch` 打到了剪辑台代理源）。
- `SETTINGS_RENDER_FAILED` + React #185：弹窗里 store 快照每次返回新对象导致的无限重渲染。

## 七、本地迭代流程（不发 npm）

```bash
# 壳改动
cd ../openfilm-shell-build && pnpm --filter @openfilm/desktop build:shell
cd dsh-openfilm && node scripts/build-official-shell.mjs ../openfilm-shell-build --output .dev/shell-x \
  && rm -rf vendor/official-shell && cp -r .dev/shell-x vendor/official-shell \
  && npm run shell:bake && npm run patches:split && npm run build \
  && node scripts/pack-tgz.mjs --dev
dsh plugin --profile desktop remove @newbiecheng/dsh-no996-editor
dsh plugin --profile desktop add "<主包 tgz>"
```

```bash
# 剪辑台 UI 改动
cd ../openfilm-shell-build && pnpm --filter openfilm build:ui
# 只在本机验证：把 packages/openfilm/studio/ui/dist 覆盖到
#   ~/.dsh/profiles/desktop/node_modules/openfilm/studio/ui/dist
# 要给别人用：重打内核 tarball → 发 npm → 主包依赖版本 +1
```

装前必做：备份 `~/.dsh/profiles/desktop/node_modules/@newbiecheng/dsh-no996-editor` 与 `cordis.patch.yml`。
装后必做：**完全退出 DSH（含托盘）再启动**——壳与 Host 模块只在进程启动时加载。

## 八、已知未收敛项

| 项 | 状态 |
|---|---|
| 画布（canvas workbench）打开时卡死 | 未修。无 JS 异常、无渲染超时日志，判断为渲染死循环，待加探针定位 |
| 模式弹层视觉（面板与底噪重叠、可读性差） | 未修。`--menu-bg` 本身不透明，怀疑是层叠上下文（祖先 `backdrop-filter`/`transform`）把菜单压在正文下面，待用 z-index/层级隔离验证 |
| 未绑定项目时切换模式静默无效 | 未修。应改为禁用 + 提示原因 |
| `no996_draft` 未注册 | 未接线 |
| `BatchProgressPill` 轮询地址 | 已修：首次读取失败即停止轮询，不再每 10 秒写 404 |
