<!-- doc
id: topic-sidebar-batch-regression-handoff
reader: 接手修复的开发者与桌面验收人员
fact-source: 515ccea、历史 Git 快照、实机 Cordis Slots、desktop 已安装包、2026-12-11 本机诊断
checked: 0.28.0
rot-if: DSH 插槽契约、固定版 OpenFilm、制片模式或作品导航改变
-->

# 剪辑区侧栏与批量制片：回归根因及实施交接

2026-12-11，诊断与计划轮。无产品代码、安装、配置或用户数据改动。以下分为已复现、源码已确认、仍需实机核对三类。不要整包倒退：用 0.26.2/0.26.5 还原侧栏体验，保留 0.27 起的批量功能并在当前固定内核上修正。

## 1. 发布与现场证据

- 仓库基线 `515ccea`，DSH CLI `0.2.2-rc.5`。桌面 profile 的插件是 `0.28.0`，磁盘内核包声明 `0.5.5-no996.2`；本机 Host 启动日志也报这两个版本。磁盘 Client、聊天 RPC、代理、壳 manifest 与仓库抽查文件哈希一致。Core 包版本不等于安装目录中的 UI 资源哈希，也不等于浏览器正在使用的入口 chunk。
- 侧栏历史：`fb2a0d8a`（0.25.3 快照）没有此 footer 注册；`159ab752`（0.25.6 本地候选）已借用 `settings.launcher`；`363151c1`（0.26.2）和 `63f58bd6`（0.26.5）明确让创作账号、设置与诊断同行；`b4593bbd`（0.27.0）继续沿用。同一 `priority: -10` 从 0.25.6 就存在；旧门槛是 `mounted && editing && !useStudioSidebar && embedded`，离开释放，不替换整个设置面板。历史记录不等于这些版本每种呈现都实机通过。
- 12-11 本地时间（UTC+8）：10:41:16 Studio 首次预热 `STUDIO_START`，10:41:18 第二次成功；10:42:00 桌面 bootstrap **200**、票据兑换、iframe 启动；10:42:04 两次 `/api/no996-openfilm/batch` **404**；10:42:05–06 原生对话已恢复/attach；10:42:15 `agent:mode-set` 进入 Host 后 **19 ms** 失败，关联号 `rpc-gxlsbchby`。这是三个故障域，不是同一个 503。旧 12-09 多次 mode-set 也落到同一个拒绝分支。证据：[当日诊断](<C:/Users/Administrator/.dsh/no996-openfilm/logs/diagnostics-2026-12-11.jsonl#L1-L20>)、[原生 Host 日志](<C:/Users/Administrator/AppData/Local/Temp/no996-editor/plugin.log#L2165-L2187>)。
- **现有冻结告警存在确定的误报**：[探针](../../src/studio/studio-proxy.mjs#L383-L384)只 `postMessage(1)` 一次，之后从不发下一次心跳；页面定时器必然持续报超时。日志每次 `since` 相同，却能采到新点击和拖放。不能用这些 `UI_FROZEN` 推论某次点击、画布、游客态或批量动作堵塞主线程。真实卡顿仍可独立排查。黑屏「正在加载设置…」保留为 DSH 引导/插件遮罩两条独立路径，旧会话的文字归属不证明本次画面原因。

## 2. P0：批量模式先能切、再能开工

**已复现。** [模式菜单](../../patches/160-WorkModePill.patch#L56-L75)发送 `batch`；[壳桥](../../src/official/official-facade.mjs#L550-L560)传到 Host；[RPC](../../src/official/official-chat-rpc.mjs#L182-L199)却用历史四档白名单，`batch` 没进入 setter，落到 [通用失败](../../src/official/official-chat-rpc.mjs#L224-L241)。桌面安装副本同样如此；用同一 mock store/agent 直接调用，`produce` 到达 setter，`batch → OFFICIAL_CHAT_UNAVAILABLE`。不是等壳恢复或换模型能解决。[旧回归测试](../../tests/mode-set-fallback.test.mjs#L21-L49)标注「批量」却只提交 `produce`/`design`，并未验证同一存储、失败恢复或实际第五档。

1. RPC 校验用 [WORK_MODES / EFFECTIVE_PHASES](../../src/native/work-mode.mjs#L10-L18)，`batch` 是模式而不是 phase。无效输入与真不可用分开返回；注册、读写、SSE、下一次发送使用同一个会话状态。已知绑定时不得因失败静默写另一份原生状态（[现有 fallthrough](../../src/studio/studio-controller.mjs#L1559-L1576)）。归档不可通过写模式绕过限制。
2. [壳状态](../../patches/310-local-agent-run.patch#L323-L353)会往「最近同类 Agent」兜底，且请求失败后仍保留乐观结果；自动导出分支也一起核查。禁止跨会话兜底。显示保存中、Host 确认后才成功；拒绝回滚并显示原因，旧回包不能覆盖新选择。没绑定的空会话给清晰提示或只在精确当前地址支持保存，不自动创建/发送回合。原生无项目的剪辑预设可有模式偏好，但不可承诺已具备批量执行能力。
3. **切成功仍不能当作可执行。** [工具裁剪](../../src/studio/tool-exposure.mjs#L35-L48)使 `batch` 仅看到 14 个规划工具，不含 `no996_batch`；[模型入口](../../src/tools/batch-tool.mjs#L14-L24)是目前唯一批量工具。目标是「选模式 → 规划每条剧本 → 用户确认 → 才派发」。保留规划集，不向批量父会话无条件发全量执行工具；让计划入口可用、实际 `start` 受本批明确确认/作用域约束，结合现有权限实现，不把提示词或选择模式当授权。确保每条子会话拥有必要剪辑工具，不递归派批。默认交付方式及自动导出沿 Host 权限，不能假装已经自动交付。
4. 回归：五档写/读、`batch` 的实际 `effective`、无效档位、无目标、双会话并发、失败与过期回包、reload 和壳/原生双入口；模拟选批量后有计划工具、未确认 0 派发、明确确认后只发一次正确作品；不调用真实模型。

## 3. P0：批次 API 只应有一次应答；诊断如实

**源码确认一个缺陷，现场 404 的具体路径仍需验证。** [编辑器代理](../../src/studio/studio-proxy.mjs#L1395-L1453)启动异步 `servePluginApi` 后没有 `return`，同时继续跑通用 `forward`。匹配 `/batch` 时两个处理器可能争读 POST 流、竞争响应；于是即使 handler 已注册，仍可能收到上游 404。可见的另一来源是不同 surface 未配置该表；仅凭 404 不能断定壳来自哪里。两个 404 也符合 [输入框进度](../../patches/160-WorkModePill.patch#L223-L257) 和 [@ 作品](../../patches/010-App.patch#L641-L661) 各自开页请求，但没记录调用方，不能当成已证实。

- 按编辑器实际 origin 把固定路由识别为互斥分支；完成鉴权后只调用一次 handler，匹配失败才转发。各代理入口装配同一个最小路由表；不放宽认证、不开放 CORS、不另开服务。回归用慢 fake handler + 明确返回 404 的 fake upstream，断言命中路由时上游 **零** 调用、仅一次读写；未认证请求只返回拒绝，正常项目 API 仍可转发。核对 batch 注册 [重复追踪 disposer](../../src/studio/studio-controller.mjs#L1543-L1550)，统一一处生命周期管理，停用与重开不遗留旧路由。
- 把批量进度与 @ 作品合并为有界快照，Host 按当前父项目与来源对话过滤；缺数据、没有批次、权限/离线错误区别显示。不要在每个输入框无条件全量轮询，切会话/离开页面取消请求，防止慢请求重叠和晚回包覆盖；有批次可低频刷新或用既有事件触发。进度不是设置模式成功的依据。
- 先修冻结探针再量性能：可见期间周期往返带序号，处理后台/切换/重开并比较调度延迟；真实场景以 DevTools 性能 trace/long task 与动作相互印证。没有稳定重现前不关闭画布、不把游客入口当根因。启动阶段分别保留 `warm/bootstrap/frame-ready` 日志、错误码与关联号；诊断不要靠用户正文或路径。

## 4. P0：恢复剪辑区 footer；P1：修沉浸侧栏自己的 UI

**图一 footer 已复现渲染异常。** [`cb945da` 引入的刷新菜单项](../../src/ui/editing-footer.mjs#L48-L64)调用 `item('rotate', …)`，但 [图标表](../../src/ui/editing-footer.mjs#L3-L10)只有 `refresh`；组件即使 popover 未打开也创建菜单树，`icons[name].map` 马上抛错。最小 mock React 递归渲染实测 `TypeError` 指到 `StudioSettingsMenu:63`。`515ccea` [只捕获同步注册错误](../../src/studio/studio-entry.js#L399-L422)，抓不到 React 渲染阶段的异常；源码修改与重启都不会消除这个错误。

- 实时 `settings.launcher` 为 `single`，DSH `WC` 常驻 active，priority 0；当次 inspect 没看到 No996 occupant，但没有在用户桌面主动切区，不知道 inspect 回应窗口当时的选区，**这不证明 single 不支持带 priority 的替换**。先纠正图标名、渲染真实菜单；再在原窗口剪辑区/工作区分别 inspect `settings.launcher` 的 occupants、active、owner 可见性和 `areaBus.sidebar()`，区分未注册、未选中、渲染异常。现门槛仍依赖头部探针的 `mounted`，故而找不到头部时即使区域状态正确也不会注册。用确定的区域/侧栏 owner 管触发；仅当 DSH 侧栏负责绘制剪辑区时借 launcher，离开/卸载释放，绝不替换 `sidebar.settings` 整树，检查原生通知入口回归。对切换找不到锚点的情况保留原生入口，独立诊断仍可从已核实的公开加法槽/插件设置打开。
- **图二是另一套组件。** [原生壳的 `ProjectNavigator`](../../patches/1230-top-bar.patch#L526-L537) 在 iframe 内，它的项目行 [渲染文件夹加 `Triangle`](../../patches/580-DesktopNavigation.patch#L434-L437)，固定版 [CSS Module](<F:/Dev/Desktop-Projects/openfilm-shell-build/packages/openfilm/studio/ui/src/components/DesktopNavigation.module.css#L95-L107>) 未定义该 TSX 所用的 `disclosure`/`triangle`，补丁 manifest 也没有该 CSS 文件。老 0.26/0.27 快照没有这段双节点补丁。DSH 主文档 `.n996-chevron` 不可能影响它。优先在固定版源码做一个有稳定宽高、键盘可聚焦的图标槽：常态显示文件夹，悬停/键盘焦点显示展开箭头，任一时刻只出现一个，不要复制全局 CSS。保留可用的顶部下拉/搜索、快捷键、输入法及展开/折叠；不靠删入口解决布局。
- 图二底部属于 [WorkbenchAccountControls](../../patches/800-WorkbenchAccount.patch#L450-L492)，可解释截图的红点诊断与单独刷新。恢复为「创作账号｜设置齿轮｜诊断」；刷新/重启入设置菜单，诊断异常只在日志面板或按钮无障碍说明里呈现，不另放浮角标。若右下角还有独立角标，现场用元素定位确认节点后改其 owner，不要误删搜索按钮。不要在壳与 DSH 同时画两条 footer；图二壳底栏不由 `settings.launcher` 管。
- [头部匹配](../../src/ui/sidebar-editing.mjs#L76-L114)仍回退到第一个宽松匹配，且有整页 DOM 观察逻辑；上一轮测试甚至只要求保留宽松分支。公开槽不足时，留窄范围、唯一结构验证的兼容适配，锚点不确定绝不插到会话行；不再添加跨区域 CSS/布局覆盖。真实渲染测试覆盖嵌入/焦点/沉浸、原生区、切回与卸载、窄/宽屏、亮/暗、登录/游客，点击每个按钮，搜索/键盘和控制台无异常。

## 5. P1：子 Agent 的「编辑器」一次点击，出对应作品首帧

**缺失的是导航交接，不是重启按钮。** Host [作品打开](../../src/studio/studio-controller/routes/batch.mjs#L64-L73)返回 `projectId`、`conversation` 和子会话标识；[当前 UI](../../patches/160-WorkModePill.patch#L263-L275)只用 `projectId` 调 `window.location.assign`，丢掉了目标对话和明确的剪辑工作台请求，且整页重载；[通用工作区入口](../../src/ui/workspace-editing-action.mjs#L19-L25)已有精确对话交接可以复用。固定版 [ProjectFrame](<F:/Dev/Desktop-Projects/openfilm-shell-build/packages/openfilm/studio/ui/src/shell/ProjectFrame.tsx#L362-L379>) 现有 `show-workbench` 会解除编辑器隐藏状态；不能用“到了项目 URL”或“聊天已挂载”冒充剪辑首帧就绪。

1. 子 Agent 行右侧「编辑器」、进度作品行「进入作品」共用一个 `openWork(batchId, workId)` 行为：Host 从批次验证当前人/父项目/来源子会话归属，返回经过校验的作品 project + conversation；壳在现有工作台下切到该作品草稿、打开那条子对话并显式显示剪辑工作台。站内切换，不自动弹浏览器。Host/壳 [现有交接](../../src/studio/studio-navigation.mjs#L107-L132)的 `requestId`、地址匹配和取消逻辑可复用，另区分项目 ready、会话 ready、编辑器首帧 ready。只针对明确的打开动作，不因子 Agent 后台汇报自动抢焦点。
2. 批次绑定已持久化，但 [part 项目准入](../../src/studio/studio-controller.mjs#L397-L434)靠启动进程内的 Map；重启后只读绑定也不会重注册。按持久化绑定与 Studio 验证过的父/part 关系窄范围恢复**指定作品**，不是扩大全局项目白名单，也不能猜最近会话。子对话暂不可用时可以打开影片并提示，不能开出一条空白/错误的普通对话冒充。支持 A/B 快切、重复打开聚焦、旧请求取消、返回原会话；源码未验证原生子 Agent 默认行有可扩展的编辑器按钮槽，先 inspect，若没有，用明确的插件作品动作位，不改 DSH 本体。
3. 验收：临时模板派发 mock A/B，允许在制作中有草稿时打开，一击显示对应时间轴、首帧可见并定位正确子对话；不手点「剪辑」/不刷新/不重启。交换 A/B 顺序、测试热切与冷启动，绑定失败和作品未就绪分开显示；不改主模板，不把兄弟作品或历史串进来。检查子作品渲染资源未就绪时可见状态与有界重试，同一次请求只打开一次。

## 6. P2：把批量展示和实际状态对齐，不扩大本轮范围

- 主会话输入区保留「批量制片」工作模式与**一个**批次入口。未开工时提示先定剧本；确认后列作品：名称、状态、可用的「编辑器」、失败原因。按父对话显示本次批次；一项目有多批时可回看，不能只用 `scoped[0]` 假装只有一批。@ 作品是引用，Host 复核范围；不要把目录路径或主会话长文本当导航数据。子作品窗口标识自己属于哪批，可返回父批次；普通对话不出现别人的批次。多作品并排对比可后做，不是“一击出画”的前置条件。
- [状态接线](../../src/studio/studio-controller.mjs#L436-L445)把 `running(projectId)` 当布尔值，但 [实现返回数组](../../src/native/dsh-native-agent-service.mjs#L1672-L1692)，当前实线路径拿不到终态。也不能简单改成 `!array.length`：Host 派发的子会话不等于面板回合列表；用精确的 `(parent, child)` 观察官方服务终态，若没有可靠终态保持未知、允许复核。只有校验/导出确证才报交付；胶囊的 `n/m` 明确是已完成还是已交付，可另报待检查/异常。检查 [读时落盘](../../src/batch/service.mjs#L155-L185) 的 revision 冲突和异步错误；闲置、取消、失败、断线不混成成功。检查 [派发循环](../../src/batch/service.mjs#L48-L80) 的实际并发，当前常量没有等子会话结束再放下一条，不能宣传已限并发 2。
- 历史交接有矛盾：[旧方案](batch-works-and-sync-plan.md#L21-L51)同时说应用“一源不转发”与代理同源方案已完成、把模式 503 归成同源问题。实施后按事实修订现行契约，不抹掉历史；不把 `check` 通过、bundle 字符串、tarball 落盘写成真机已修，更不把未跟踪的本机 dist 替换当作 Git 交付。

## 7. 交付闸门

1. 按最小可独立验证的三批实施：**模式/路由**，**两套侧栏**，**作品交接/状态**。冻结探针可单独修，但不能挡确定的功能修补；无证据不要归咎 DSH 或账号插件。
2. 使用 [开发闸门](../DEVELOPMENT.md#L143-L175)：`npm run check:quick` + 针对性行为测试，完成后 `npm run check`；接口/目录变化跑 `npm run docs:gen`。壳/内核走 [固定版重放](../playbooks/upstream-bump.md)，确认正确 checkout、补丁序列、TSX 与 CSS 同源、manifest 和主包/内核分发物均可复现；不手改 dist，不直接覆盖 profile 的内核文件。每轮核验实际浏览器 URL/入口 chunk、Host build ID 与磁盘哈希，不只扫文本。
3. 只在用户授权后备份/安装/重启；原桌面窗口 `http://127.0.0.1:17805` 用临时项目进行截图和操作验收。判定通过：图一三项同行且工作区仍是原生；图二每行一枚图标、搜索保留、无多余浮角标；选批量持久化且隔离；A/B 一击分别出画；正常、403、失败和离线都能被看懂。验证会话不变、草稿不丢、没有新增外部窗口。若只做了 mock/构建/核包，明确报告其层级；不提交、推送、发版，除非当轮明确授权。
