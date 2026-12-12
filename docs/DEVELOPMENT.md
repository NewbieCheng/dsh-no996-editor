<!-- doc
id: development
reader: 插件开发者
fact-source: package.json、cordis.patch.yml、src/studio、src/native、scripts
checked: 0.30.1
rot-if: 构建入口、会话协议、权限或发布方式变化
-->
# 开发与排障

从[仓库规则](../AGENTS.md)选改动入口。首次安装依赖用 `npm ci`，之后按改动运行测试，例如 `node --test tests/native-session-v2.test.mjs`。生成的[模块](reference/modules.md)、[路由](reference/api-routes.md)、[环境变量](reference/env-vars.md)和[模板组件](reference/kit.md)索引只用于查询，不手改。

## 请求路径

1. [插件入口](../index.js)注册工具和 Host 控制器。[DSH 面板](../src/studio/studio-entry.js)通过 `POST /api/no996-openfilm/bootstrap` 打开本机 Studio。嵌入模式由 DSH 导航，沉浸模式由 Studio 导航；切页不另建会话。
2. [聊天桥](../src/official/official-facade.mjs)将请求交给 [Host](../src/studio/studio-controller.mjs)。[会话网关](../src/native/session/gateway.mjs)按项目、真实目录和精确绑定验证归属。Studio 管项目，DSH 管历史、模型和运行状态，工作区服务管归档与置顶。插件不复制聊天，不注册普通工作区。
3. [原生驱动](../src/native/dsh-native-agent-service.mjs)仅在首次发送时用 `cwd` 和剪辑预设创建会话。事件经 SSE 回传，按会话和请求关联。受理、思考结束、工具返回都不是回合完成；以原生 `turn/end` 等权威终态为准。恢复见[存储说明](reference/storage.md#找回剪辑对话)。

## 预设与工具

- [预设](../cordis.patch.yml)以 `.git`、`.film`、`film.html` 识别指令根，`includeDefaultRoots: false`，不继承全局技能。已有项目指令不覆盖。模板和素材是数据，不是系统指令。制作前了解素材，必要时转写和分镜；问答、小改不强制走生产流程。
- 手动模式优先，Auto 通过 `no996_mode` 更新实际阶段。切换只影响后续提示装配，不改历史。模型和档位以实际应用结果为准。预设技能、OpenFilm 已启用技能和创作库分别识别，发送时 Host 复核项目、来源、版本和启用状态。
- [工具可见性](../src/studio/tool-exposure.mjs)不代替派发授权。[导出策略](../src/tools/export-policy.mjs)检查阶段、交付条件和自动导出设置或本轮明确确认；不得重复排队。

## 安全模型

只监听回环。Host 校验调用来源、字段与体积；代理校验 Host、Origin、cookie 和 WebSocket 消息。项目操作须对照 Studio 实时列表，破坏性操作另核实真实路径、影片标记和用户确认。影片 HTML/JS 不在 DSH 源中执行。模板包限制路径和大小、校验摘要，不执行外来脚本。日志和截图去除凭据与用户路径。见[安全说明](../SECURITY.md)。

## 调试与验收

| 现象 | 先查什么 |
|---|---|
| 修改未生效 | 核对实际 profile、加载路径和包版本。客户端重建后重载刷新；Host 有模块缓存时先保存工作，再按提示完整重启。开发链接不能证明正式包可用。 |
| 白屏或模块加载失败 | 查页面 Origin、bootstrap 状态码、iframe 启动事件与控制台首个错误。核对固定版源码、壳清单、模块代理和 CORS，不能只测端口。 |
| 对话丢失、断线 | 查本次运行的 `native-session`、`native-prompt-start`、`native-prompt-failed` 和请求 ID。目录失效时停止续聊，不猜最近会话，不手改索引。 |
| 本地转写失败 | 检查 FFmpeg、音轨、原生引擎和模型缓存。首次下载与离线不可用要区分，按 `no996_transcribe` 状态排查。 |

产品只提供不加班入口。内核不另开浏览器；在固定源码移除上游推广，不删本地媒体能力、署名或许可证。品牌改 `brand/brand.json` 后跑 `npm run brand:check`。公告先改[本版记录](../CHANGELOG.md)，同步固定版 `lib/whats-new.ts` 的插件版本、日期和条目，再[重建壳](playbooks/upstream-bump.md)并核对最终 JS。

桌面验收使用临时项目：打开两条对话、切换导航、刷新和断线，检查历史隔离；取消恢复预览后再确认并重复扫描，检查无重复且归档不变。结果记入[状态页](STATE.md)。安装与回滚见[发布手册](playbooks/publish.md)。
