<!-- doc
id: film-agent-runtime-plan
reader: 产品、Host、Studio、测试与打包维护者
fact-source: 0.30.1 工作树、OpenFilm 0.5.5 固定源码、DSH Cordis Inspect、本机候选包
checked: 0.30.1
rot-if: DSH 工具激活或技能作用域变化、上游升级、会话协议及分包入口变化
-->

# 不加班剪辑：模式、工具与外置技能重构实施书

调研日期：2026-12-12 · 基线：插件 0.30.1，OpenFilm 0.5.5 · **待实施，不是已上线功能或发版承诺**

**给接手人的第一条指令：先做第 10 节的 PR 0 和 PR 1。不要先重画按钮，不要先给全部工具加 `deferLoading`，不要新建多个预设。** 如果只能交付一期，做到 PR 3：切换不跳位、状态可信、只讨论不误开工、诊断可解释。外置技能和性能优化随后独立上线。

[证据](#evidence) · [用户操作](#ux) · [状态协议](#state) · [工具策略](#tools) · [技能接入](#skills) · [预设与提示](#preset) · [性能与日志](#ops) · [分包与上游](#pack) · [开发顺序](#delivery) · [验收](#qa)

## 1. 推荐方案与不做项

**最终约束：只面向当前 DSH，旧对话不存在需要兼容的批量模式。** 不做旧模式转换、旧资源模式推断、历史扫描、双写、双协议、第二套 Agent 或旧版运行时兜底。历史文件原地保留，不迁移、不改写。继续打开一条有效的 DSH 原生会话，是正常业务，不是兼容旧系统。找不到可信归属时停止项目操作；历史绑定恢复入口不在新链路上。版本回滚只指整包回退，不保留运行时新旧分支。

### 1.1 DSH 能替我们做什么：按当前契约分工

| 场景 | 直接复用 | 插件应留下什么 / 删掉什么 |
|---|---|---|
| 创建、打开、续聊 | `sessionController.create / follow / prompt / cancel` | [会话服务](../../src/native/dsh-native-agent-service.mjs#L1178-L1199) 保留项目核验和显式首发；无第二会话 ID、无按路径猜测、无备用引擎。普通 `conversation === sessionId`。 |
| 卡片列表、标题、搜索 | `sessionController.list / rename / search`，客户端 `useSessions / useProjection` | [网关](../../src/native/session/gateway.mjs#L13-L42) 只做已授权项目映射。`list({})` 是可见会话全表，不是项目分页；不为画列表调用 `resolveAgent`。搜索结果仍须与当前项目归属取交集。 |
| 历史、活动状态、流式输出 | `events` 按 `beforeSeq` 分页，`state`，`follow`；客户端 `useConversation / useSessionStatus` | [历史查询](../../src/native/session/gateway.mjs#L62-L86) 保留展示转换；禁止建第二份聊天 JSON、扫描会话目录或用最后一条工具结果推断完成。 |
| 模型与推理档位 | `modelCatalog / selectModel`，Agent 的实际选择 | 只做展示与错误反馈；不复制提供商目录、不自动切到另一模型、不按客户端选中值假定成功。 |
| 批量子作品 | 保留 [现有分派入口](../../src/batch/subagent-dispatch.mjs) 与 [子会话续聊](../../src/native/dsh-native-agent-service.mjs#L1322-L1339) 的 `subagents` 路径 | 只做作品分配、素材修订、确认和聚合。普通会话与 child 地址是当前 DSH 的真实差异，不是历史兼容；不可把子作品发给父对话。 |
| 状态存储 | 当前 Host `storageDomain.open(spec)`、`table().get/put/update`、`close()` | 只存插件私有小记录；不自建模式 JSON 写队列、同一域只开一次。不要在插件卸载时调用全局 `closeAll`。 |
| 输入框和状态订阅 | 当前客户端 `conversation.input.left`，`sessionId / useSession / useInput / useSessionAccess / useSessionStatus / useProjection` | [当前注入](../../src/studio/studio-entry.js#L357-L361) 仅传 sessionId，按需显式透传实际用的 hook，先核对选择器类型。固定浮层 portal 到 `document.body`。不拆别人的槽，不另做原生输入框。 |
| 工具与技能 | `ctx.tools.register + when`、`ctx.skills.registerProvider`、`systemPrompt.context` | 只写领域工具、权限、提示与来源选择。不要另起工具执行循环或把全部技能拼进首轮。 |
| 审批、取消与页面生命周期 | 复用当前 Agent 的 DSH 审批及 `ctx.effect`；保留 [审批桥](../../src/official/official-approvals.mjs) 必要的页面映射 | 原生权限审批与“是否按这个剧本做三条”是两类确认；禁止把一种当另一种。确认无可用答复路径即停。断开页面订阅不等于取消回合。 |

**不建议把整个 DSH 聊天窗口搬进 OpenFilm iframe。** DSH 原生界面使用公开槽与选择器；Studio 需要时间轴、素材和作品引用，保留其输入与展示层。两个界面连接同一 DSH 会话，Studio 的 HTTP/RPC/SSE 只做受控传输，不再拥有另一套会话状态机。当前 Client 槽位已实查：`codex-image-workspace` order 30、`no996-film-mode` order 40 同时注册；注册 active 不代表组件当前可见。iframe 不能假定能直接使用父页面的 React hooks。

### 1.2 一条真实对话如何走完：优先开发的 P0 链路

```text
用户打开影片 → Host 复核项目 → 有会话：定位该 sessionId；无会话：只显示本地草稿
明确第一次发送 → 串行 create({cwd,agentPreset}) → 写一次归属 → 接通 follow
继续发送       → 复用已核验的 sessionId ────────────────────┘
提交 prompt(requestId) → accepted 仅代表受理 → 流式预览 → 持久事件校准 → 真实终态
另一界面打开   → 读同一会话的快照与事件，不再 create、不复制消息、不重发 prompt
```

1. 在 [原生服务](../../src/native/dsh-native-agent-service.mjs#L967-L1010) 内收敛 `follow` 与状态核对。先审计现有订阅复用，不新增第二个 watcher。插件内同一可信地址只保留一个活动订阅，多个 Studio 页面共享结果，原生客户端仍由 DSH 自管。无查看者且无活动任务时释放。只打开页面、切模式、展开技能菜单均为零创建、零模型调用。
2. 一次发送只生成一次 `requestId`，页面 `turnId` 只做业务关联，不用其替代原生事件序列。双击首发合并；创建成功但绑定失败，记录待核实结果并停止发送，不再创建。已有会话暂不可读、已归档、权限不足分开提示。不要因恢复失败把用户送进空白新对话。
3. 首次以 snapshot 为基准，持久事件按 `seq` 去重，临时文本按 `attemptId/index` 处理，committed 合并、abandoned 丢弃。断线先恢复订阅，缺口通过真实 `events` 页和 `state` 校准，不杜撰 `follow(cursor)`。超时显示“正在核对”，不重发。一个工具成功、思考结束、网页关闭都不能代表整轮结束。
4. 切 A→B 只切展示订阅；A 的迟到帧不得改 B。用户明确点停止才调用当前目标的取消入口；请求发出显示“停止中”，收到 Host 终态才收口。运行中禁止插件再维护第二份等待队列，沿用 Host 队列；未能将引用准确绑定到对应回合前，Studio 串行提交，防止上轮技能或模板泄漏到下一轮。
5. **PR 1 先加 `+tests/film-native-flow.test.mjs`**：模拟两端同开、双击创建、建成未绑定、乱序流、重复帧、断网、用户停止、审批卡失效、模型选择失败。断言同次首发 create=1、prompt=1，续聊 create=0，页面重连 prompt=0，实际消息只展示一次。以此代替旧模式迁移测试。

### 1.3 产品分工

保留一个剪辑预设、一个原生会话身份。把用户的工作选择、模型当前阶段、批量任务、导出授权从同一个模式按钮里分开。Host 负责状态和授权；DSH 输入框及 Studio 只负责展示和发送用户意图。工具注册一次，每个模型步骤选择可用集合，真正执行前复核资源和动作。技能目录先给摘要，按需取正文。

| 用户要回答的问题 | 唯一答案来源 | 不再使用的替代判断 |
|---|---|---|
| 我正在和谁聊？ | 实际 Agent 的预设与项目绑定 | 安装成功、按钮亮起或当前目录相同 |
| 现在能做什么？ | 当前会话策略、项目类型和能力开关 | 固定工具总数、提示词里出现的名字 |
| 切换生效了吗？ | Host 确认的选择与下次装配状态 | 前端先改颜色、默认值冒充已读取 |
| 批量做到了哪里？ | 批次和作品状态 | 当前模式、最近一次批次或当前项目名 |
| 为什么没执行？ | 本次请求的拒绝原因、前置条件和处理入口 | 原始异常、统一 503、静默回退 |

不换 DSH Agent，不改 DSH 本体，不另建聊天库。原生会话可能在 DSH 未分组出现；不靠 DOM 隐藏，不注册同路径工作区。不开全局 Skill 根，不把第三方 Markdown 当成获得执行权的插件。不把手动导出绑到模型权限上。不在本轮升级内核、自动迁移旧绑定、清空旧配置或联系真实模型。

<a id="evidence"></a>
## 2. 调研结论：哪些已有，哪些缺一段

### 2.1 证据范围

- 读取本仓、固定上游工作树及本机测试包；通过运行中 Cordis Inspect 的 Host `Service.listService` 检查 `tools`、`skills`。`Tool.listTools` 只代表发起查询的 Agent，不能用维护者会话证明剪辑会话实际得到了哪些工具。未在用户桌面点击复现、未测实际供应商费用或模型命中率。下文区分源码事实、风险和目标。
- 上游 Git 基线 `bdc315ad735027393164dd473439387202317dab`，工作树相对 HEAD 改 138 个文件、增加 12,715 行、删除 4,177 行。`WorkModePill.tsx` 是本项目新增，`App.tsx`、`local-agent-run.ts` 是本项目修改；`packages/openfilm/src/skills.mjs` 相对该 HEAD 无改动。**模式设计属于插件，不是 0.5.5 强制要求。** 此处对照固定版本，不声称它是线上最新版。
- 本机上游目录为 `.dev/native-v30`。下文 `CHAT/` 表示 `<固定工作树>/apps/desktop/chat/src/`，`OF/` 表示 `<固定工作树>/packages/openfilm/`。其他开发机按[上游手册](../playbooks/upstream-bump.md)重建，不能要求提交 `.dev`。可用 [补丁索引](../../patches/series.json) 的 `source` 查对应文件。行号仅作基线定位，优先搜函数名。
- DSH 内置文档所在 asar 不能由此文件读取器直接打开；运行中服务签名优先，调用顺序与降级行为另对照本地 `dsh-pinned-022rc5` 源码镜像，不能把镜像当作所有安装版本的承诺。目标 GUI 的实时槽位已核对，详见 1.1；到开发时重新核对运行版本。

### 2.2 评估表

| 优先级 | 已核对的实现 | 对用户的影响与判断 |
|---|---|---|
| P0 | [工作模式](../../src/native/work-mode.mjs#L10-L42) 有 5 个选择、3 个阶段，`batch → chat`；[过滤器](../../src/studio/tool-exposure.mjs#L23-L49) 又为 batch 特判 | 同一个“聊天阶段”能对应完全不同的工具，阶段不能表达是否已确认开工。批量应当是任务，不是第四种执行阶段。 |
| P0 | [控制器](../../src/studio/studio-controller.mjs#L1364-L1379) 让 guide 先恢复绑定，再让其他 `when` 读状态；模式缺失时返回全量候选；[舞台工具](../../src/studio/studio-controller.mjs#L1492-L1499) 走独立逻辑 | 已有动态过滤，不是从零开始。风险是依赖注册顺序、不同工具口径不一。不能把“缺状态”解释为“允许制作”。 |
| P0 | [模式接口](../../src/studio/studio-controller/routes/film-mode.mjs#L32-L52) 明确 `measured:false`；[输入框目录](../../src/studio/studio-controller.mjs#L1562-L1570) 只传 `filmTools`，[环境目录](../../src/studio/studio-controller.mjs#L1860) 另加 guide、转写、模式、舞台、草稿、搜索 | 目录数量不是实际模型步骤数量。不要写死“当前已加载 8/14/15/23 个”。菜单显示能力组，诊断单独交代证据。 |
| P0 | [原生按钮](../../src/ui/film-mode-control.mjs#L29-L68) 切 session 才 GET；GET 有失效标记，SET 无同级身份校验；异常吞掉；弹窗只在展开时测量 | A 写入晚到可能覆盖 B 的显示；读取时完全不占位。不能断言这就是所有跳动的原因，必须做延迟、窄屏和焦点复现。 |
| P0 | `CHAT/App.tsx:1759–1762` 模式、上下文、批量进度同排。`CHAT/components/WorkModePill.tsx:49–54,178–262` 标签拼阶段/导出，批量入口异步出现，10 秒查询；`CHAT/lib/local-agent-run.ts:828–871` 无值显示默认，写回已有 key 和时间校验 | 相邻项增减和动态宽度可能导致跳位；保留现有防晚到逻辑，不以默认 Auto 替代加载状态。不应为了看进度被带到另一个对话。 |
| P0 | [面板状态](../../src/native/dsh-native-agent-service.mjs#L412-L435) 先改内存再持久化；[原生存储](../../src/host/film-mode-store.mjs#L69-L99) 延时写且吞错误；[偏好存储](../../src/host/preferences.mjs#L246-L272) 有缓存，也会吞写失败 | 可能出现“显示保存成功，重启又变了”。不是每个工具都重新读盘；瓶颈与一致性要分别测。 |
| P1 | [内置注册](../../src/native/openfilm-skills.mjs#L32-L54) 同步读正文后 `register`；[菜单](../../src/native/film-skill-selection.mjs#L7-L47) 重新扫描，OpenFilm 和本地引用混在一组；[发送](../../src/native/dsh-native-agent-service.mjs#L1254) 再加载 | 内置注册与外置引用不是一回事。OpenFilm ID 哈希的是 UID，不是内容；同名更新后可能读到与选择时不同的正文。 |
| P1 | [提示装配](../../src/native/openfilm-prompt.mjs#L9-L38) 常驻段仍提到大量生产工具和四个技能；简单问题仅豁免第二段；[实时上下文](../../src/native/dsh-native-agent-service.mjs#L212-L235) 还包含模板与选中技能 | 指令提及当前不可见工具，容易诱导错误调用。优先消除矛盾，再优化长度。 |
| P1 | [侧栏](../../src/ui/sidebar-editing.mjs#L600-L616) 每 2 秒刷新；[会话网关](../../src/native/session/gateway.mjs#L13-L23) 合并进行中的 `list({})`；[项目路由](../../src/studio/studio-controller/routes/editing.mjs#L71-L82) 有绑定才取摘要 | 已做并发合并和空绑定短路，仍可能有空闲全量读取。2 秒理论上限约 30 次/分钟/挂载实例，不代表实际吞吐。 |
| P1 | [诊断快照](../../src/host/diagnostic-snapshot.mjs#L24-L55) 有白名单、版本、运行标记和最近 80 条；[Host 日志](../../src/host/diagnostic-log.mjs#L206-L216) 有内存环 | 已能区分本次/历史，但不能解释“这一轮选了什么模式、技能是否加载、工具为何没出现”。80 条不是全天完整审计。 |

**可复现实测**：以空 scope 调用 `openfilm-prompt.apply` 收集两个 section，UTF-8 分别为 5,433 和 2,326 字节，合计 7,759 字节，不含 persona、项目指令、工具 Schema 和用户正文，不等于 token 数。四份内置 SKILL.md 合计 25,739 字节，不代表每步都发送。`inferAutoFilmPhase` 的结果如下，属于纯函数结果，不能当作真实模型选择：

| 输入 | 现有结果 | 目标 |
|---|---|---|
| 什么是转场 | chat | 直接解释，零项目写入 |
| 帮我设计分镜 | design | 看必要素材，给方案，不批量派发 |
| 把第三段字幕往前挪0.3秒 | undefined | 明确局部编辑，先定位片段，不启动整片流程 |
| 做三条，先别开工 | undefined | 只生成可审阅的批量方案 |
| 降低背景音乐音量 | design | 局部音频编辑，不把写操作塞进“只出方案” |
| 给这段人像抠像 | produce | 区分预览和真正修改，核对授权与模型可用性 |

<a id="ux"></a>
## 3. 用户体验：一个固定选择器，批量单独管理

### 3.1 选择器和入口位置

```text
会话标题                         [不加班剪辑 · 已连接]  [任务 2/3]
┌───────────────────────────────────────────────────────────┐
│ 引用：产品介绍.md ×   技能：口播精剪 ×                       │
│ 输入需求；/ 选择技能，@ 引用素材或作品                       │
│ [+] [自动 ▾] [上下文]                 [模型 ▾] [麦克风] [发送] │
└───────────────────────────────────────────────────────────┘
展开“自动”：  • 自动       按本次需求决定下一步
              ○ 仅讨论     给建议，不改影片
              ○ 出方案     看素材、列分镜，等你确认
              ○ 动手剪辑   可修改影片，导出另行确认
              ────────────────
              当前：正在检查素材 · 下一步生效
              批量制作…     打开本会话的任务面板
              本会话设置…   技能来源、自动导出、能力说明
```

- **Studio**：保留 `CHAT/App.tsx` 的 `+` 后锚点。模式按钮固定容纳最长短标签，建议 `inline-size: 7.5em`、单行、不缩放；不在按钮拼“自动→执行/自动导出/进度”。批量入口移到 `CHAT/components/ConversationSessionBar.tsx` 固定任务位，未创建任务也可打开空态。窄屏先收起上下文数字和次要项，任务进入标题更多菜单，发送键和模式键不换行。切项目不沿用上个项目未提交的菜单状态。
- **DSH 原生输入框**：保留 [现有槽](../../src/studio/studio-entry.js#L355-L361) `conversation.input.left`、同一注册 ID 和顺序，不替换其他插件。能从公开 owner 确认是剪辑预设才预留占位；仅有 sessionId 时先读范围，未知不污染普通会话，不能承诺首次插入零位移。未绑项目只显示“剪辑预设 · 未关联影片”，解释为何没有项目工具，提供显式“打开工作台”入口，不按目录猜项目。
- **跳转规则**：选模式仅保存并关闭菜单，焦点回编辑器；不得调用项目导航、重建 iframe、重设模型、切换会话、清空输入或发送。打开任务只展面板；只有点“进入作品”才按 `projectId + batchId + workId + conversation` 跳转，返回恢复来源会话、草稿和滚动锚点。旧 `@作品` 引用保留，只引用不跳转。
- **手动切换中**：加载中显示“读取中”，保存中保留原标签加忙碌提示；失败就地显示“未保存 · 重试”。同会话等待保存期间禁二次切换和新提交，不禁正在执行回合的停止键。当前步骤已经开始时显示“已保存，下次准备工具时生效”；不假装当前模型请求被改写。
- **无障碍**：菜单用 `menuitemradio` 或单选组，自动导出单独开关，支持方向键、Enter、Esc、焦点归还、中文输入法组合态。用局部 Popover 或已有浮层工具，滚动、缩放、窗口变更重算锚点，关闭释放监听；不支持原生 Popover 时使用组件内受控浮层。状态信息不只用颜色。

### 3.2 批量不是模式

```mermaid
stateDiagram-v2
    [*] --> 方案草稿: 用户选择批量或明确多片需求
    方案草稿 --> 待确认: 数量、素材映射和逐条剧本齐备
    待确认 --> 方案草稿: 修改内容或取消本次确认
    待确认 --> 制作中: 确认当前修订且派发成功
    制作中 --> 需处理: 个别作品失败或等待输入
    需处理 --> 制作中: 显式重试指定作品
    制作中 --> 已完成: 每条作品均有可靠终态
    制作中 --> 已停止: 用户确认停止且后台已收口
```

这是**展示状态映射**，先复用 [批次服务](../../src/batch/service.mjs)、[批次存储](../../src/batch/batch-store.mjs) 及 [子任务分派](../../src/batch/subagent-dispatch.mjs)，不要创建第二套执行器。`no996_batch.plan` 只出提案；`start` 继续走 [现有确认](../../src/tools/batch-tool.mjs#L85-L95)，缺确认适配器必须拒绝，不能以可选回调缺失放行。确认绑定项目、父会话、规范化作品清单、脚本/素材修订和一次性操作 ID。重复点击返回同一批次；发生超时先查是否已建，禁止重复派发。修改方案使原确认失效。父会话切回讨论不代表取消或重启子任务；取消、重试、查看各自独立。单条失败不得重跑整批，统计区分失败、待确认、已停止、完成。

<a id="state"></a>
## 4. Host 状态：一个选择记录、一条提交路径

### 4.1 目标数据契约（新增，不是现有 API）

```ts
type Choice = 'auto' | 'chat' | 'design' | 'produce'
type Phase = 'chat' | 'design' | 'produce'
type Address =
  | { kind:'draft'; projectId:string; draftId:string }
  | { kind:'bound'; projectId:string; conversation:string; sessionId:string }
  | { kind:'native'; sessionId:string }
  | { kind:'work'; projectId:string; conversation:string; sessionId:string; parentSessionId:string }
type ModeView = {
  protocol: 2; scope: Address['kind']; choice: Choice; effective: Phase;
  workflow: 'single' | 'batch'; autoExport:boolean;
  revision:string; updatedAt:number; reasonCode:string;
  status:'ready'|'unbound'|'restoring'|'unavailable';
  applies:'next-assembly'|'observed'|'unknown';
}
type UserPatch = { expectedRevision:string; operationId:string } &
  ({ choice:Choice } | { autoExport:boolean })
```

`Address` 是 Host 内部解析结果，不接受客户端自己声明 scope、父子关系、权限、`effective` 或 `verified`。`revision` 是 Host 生成的并发校验值，不作为授权；首期可用规范化模式与持久更新时间的摘要，写时保证单调变化。`workflow` 是当前选定任务视图，**不是**批次持久状态，也不让一条会话只能拥有一个批次。`applies:observed` 仅在能关联到实际装配证据时返回。无法确认时写 unknown。

### 4.2 具体修改顺序

1. **新增** `+src/native/mode-policy.mjs`：将 [work-mode](../../src/native/work-mode.mjs) 和 [film-mode](../../src/native/film-mode.mjs) 的有效规则合并为 `initialState()`、`transition(state,event)`、`view(state,scope)`。更新全部调用方后删除重复导出和旧的五模式分支。无新记录一律 `auto / chat / autoExport=false`，不读取旧字段，不扫描聊天记录，不推断批量任务。批量只从明确选择的任务得出。
2. **新增** `+src/native/mode-service.mjs`：`resolveAddress → read → compareRevision → transition → commit → notify`。按可信地址串行写，操作 ID 只在该地址下短时去重；同 ID 不同内容拒绝；并发冲突 409，返回最新视图。校验 `agent.id` 和 `agent.session.id`，恢复中不猜绑定、不写状态。
3. [归属存储](../../src/native/dsh-session-store.mjs) 仅保留业务绑定和子会话归属，移除模式读写；[独立模式 JSON](../../src/host/film-mode-store.mjs) 退出运行链。用已注入的 `ctx.storageDomain.open` 声明插件域和 `choices` 表，按经验证的原生地址存 `{choice,autoExport,revision}`，同一普通 session 在两个 UI 使用相同键，子会话按其独立地址编码。只开一次、按 schema 验证、等待 `put` 成功再发布，卸载 `close()`。不存历史消息、模型输出或自动阶段。草稿只在内存；[首发](../../src/native/dsh-native-agent-service.mjs#L1178-L1199) 成功时转交选择一次，迟到草稿写入丢弃。
4. 将 [Host 读写](../../src/studio/studio-controller.mjs#L1544-L1571)、[会话服务](../../src/native/dsh-native-agent-service.mjs#L1630-L1642)、`/film-mode`、[模式工具](../../src/tools/mode-tool.mjs)、[原生 HTTP](../../src/studio/studio-controller/routes/film-mode.mjs) 和 [Studio RPC](../../src/official/official-chat-rpc.mjs#L126-L142) 接到同一服务。保留 POST、浏览器准入、项目和绑定校验。同步更新 `exact` 与 [facade](../../src/official/official-facade.mjs#L537-L546)，只接收当前结构，拒绝页面设置 `effective/reason`。版本不匹配提示重载，不做协议翻译。
5. 复用 `mode_update`，携带 `revision/protocol/operationId` 和正确会话地址。`CHAT/lib/local-agent-run.ts` 保留 key 检查，去掉时间戳竞争。原生按钮使用 `sessionId + requestGeneration`、AbortController 和保存响应归属检查；优先订阅公开可用的变化，重新聚焦时校准，不再轮询。切走只取消读取，不撤销已被 Host 接受的动作。
6. **切换规则**：手动优先；模型 `no996_mode` 只可更新 Auto 的当前阶段，不得改用户选择、生产确认、批量状态或自动导出。选择 Auto 清除旧阶段原因。每个新请求重新评估意图，否定、引用、附件混合、连续排队或含糊场景不继承上一轮生产权限。`inferAutoFilmPhase` 仅作建议，不以“确认”“继续”裸关键词授权。局部调整允许在 Auto 中选择最小编辑能力组，不强迫整片分镜。正在进行的步骤不换工具集合；新限制生效时，未执行的副作用重新校验，已提交的任务另走取消流程。

<a id="tools"></a>
## 5. 工具动态加载：先做正确的筛选，再做延迟加载

### 5.1 四个不同的问题

| 层次 | 落点 | 本次决策 |
|---|---|---|
| 注册 | `ctx.tools.register(definition,{when})` | 插件启用时一次注册，停用反向释放，不在切模式时反复增删全局定义 |
| 步骤准入 | `when({agent,modelSelection,signal})` | 用可信作用域、项目、阶段和开关筛选；当前步骤固定，下一次解析再更新 |
| Schema 传输 | `deferLoading?: true` | 仅在有发现链和供应商验证的组合启用；不支持也必须可用 |
| 实现装载与执行 | `execute(args,exec)`、已有业务策略 | 仅重依赖延迟 `import()`；执行前校验动作和资源，确认后再复核；失败返回可处理的错误 |

运行中 Inspect 证实 `tools.resolve` 按步骤产生 `ResolvedToolSet`，不是插件应自行替模型调用的预取接口；`definitions/schemas` 不传 admitted set 只反映注册视图。`restrict` 是作用域内对全局工具的限制，不能移除同作用域本地工具。`guard` 只能同步拒绝，不替代异步业务授权。不得替换宿主 executor 来做统计，不在 `when` 内递归 `resolve`。

本地镜像 `packages/core/tools/src/index.ts:273` 顺序等待条件，而 `packages/llm/llm/src/content.ts:439–451` 对不支持 `toolUpdate` 的路由会移除延迟标记并提供立即可用的工具。本仓发现 [brand-tool](../../src/tools/brand-tool.mjs#L8-L9) 有显式 `deferLoading`，不能据此承诺其他供应商或全局都省 token。参考 [OpenAI Tool Search](https://developers.openai.com/api/docs/guides/tools-tool-search) 的发现模式，仅作设计参照，不绑定该供应商。

### 5.2 目标流程

```mermaid
flowchart TD
    A[Agent 准备下一步] --> B{剪辑预设及身份有效?}
    B -->|否| C[不激活项目工具]
    B -->|是| D[解析项目类型、阶段、能力开关]
    D --> E[按工具清单执行 when]
    E --> F[宿主决定 Schema 如何进入请求]
    F --> G[模型提出工具与参数]
    G --> H{当前归属、动作、修订和确认仍有效?}
    H -->|否| I[返回原因与下一步，不写入]
    H -->|是| J[加载实现并执行]
    J --> K[记录结果，等待真实回合终态]
```

**新增** `+src/tools/film-tool-catalog.mjs` 和 `+src/native/step-policy.mjs`。将 [控制器工具构造段](../../src/studio/studio-controller.mjs#L1403-L1525) 移至 `+src/studio/register-film-tools.mjs`，控制器只注入依赖、接收 disposer。删除 [tool-exposure](../../src/studio/tool-exposure.mjs) 中独立维护的模式名单，设置目录、阶段解释、注册和测试都从同一清单读取。不要复制已有工具 Schema。

```ts
// 新接口示意；仅存策略，工厂返回原 DSH ToolDefinition。
type Entry = {
  name:string; scopes:('native'|'bound'|'work'|'stage')[];
  group:string; transport:'eager'|'defer-candidate';
  effects:('read'|'draft'|'write'|'network'|'dispatch'|'export')[];
  classify:(validatedArgs:unknown)=>string[]; // 未识别动作必须拒绝
  factoryKey:string;
}
// 纯函数：输入一致，目录预估和 when 给出相同理由。
function decide(entry, snapshot) /* => { allow:boolean, reasonCode:string } */
function authorizeAction(entry, parsedArgs, liveState) /* => decision */
```

- 先登记真实资产：`src/tools` 中检索到 23 个 `name: 'no996_…'` 字面量，另有 [舞台工具](../../src/studio/runtime-preview.mjs#L90) 和 [自有搜索](../../src/native/search-routing.mjs#L175)。它们不是 25 个必然同时可用的工具。[全局草稿](../../index.js#L38-L39) 只在内存产生内容，建议移入剪辑预设作用域，普通对话不再提供，不重复注册，不把它算进项目改写权限。搜索继续单独处理 DSH 与 No996 路由，检查 `restrict/guard` 的适用范围。清单测试必须对比实际注册工厂与特例，而不是对比两个手抄数组。
- 不再由 guide 的副作用为后续工具“开路”。抽出 `prepareFilmScope(agent, signal)`，先做廉价预设判断，再按 Agent 对象和可验证的绑定代次合并恢复；首个命中者不论顺序都能准备，失败清理 Promise，失效、取消或卸载不得迟到写回。**不能假设** `when` 的 signal 是唯一 step ID。优先在有证据的回合/步骤边界发布不可变快照；若短期拿不到稳定步骤标识，仅合并并发恢复、缓存带版本的只读基础数据，不跨步骤复用完整准入结果。变更中宁可下一步重算，不开放未知生产权限。
- [能力开关](../../src/host/creation-capabilities.mjs#L33-L54) 已有 `visible` 和 `allowed`。保留逐动作判定，叠加模式和项目类型。`no996_get`、素材、音频、模板、库、舞台等混合能力：按实际参数枚举读、下载、生成、写入，默认拒绝未分类动作。首期若一个工具不能隔离只读子动作，讨论态不开放整个工具；再拆出小型只读接口。不得靠提示词保证只读。
- DSH 预设还装有文件、Shell、联网等原生工具。[预设定义](../../cordis.patch.yml#L32-L65) 不是沙箱。承诺“仅讨论不改片”之前，必须验证剪辑作用域内对原生写、命令、间接调用和批量分派的限制；不允许改全局策略。若能力不够，降级文案为“讨论优先，仍受 DSH 工具权限控制”，并禁插件写工具。不能宣称 OS 级只读。

### 5.3 推荐能力矩阵（目标，不是当前行为）

| 场景 | 首步候选 | 需要时再提供 | 禁止或另行确认 |
|---|---|---|---|
| 非剪辑预设 | 不增加项目工具 | 无 | 不影响 DSH 自身行为 |
| 剪辑预设未绑项目 | 模式、预设帮助 | 内置可用技能 | 项目读写、项目级技能、批量、导出 |
| 未恢复/未知状态 | 诊断、模式查询 | 恢复成功后重新计算 | 不把 undefined 当 produce |
| 仅讨论 | 模式、手册；指向项目时允许只读检查 | 只读影片信息、必要画帧 | 写片、生成、下载、导出、批量启动 |
| 出方案 | 上述 + 素材目录、字体、只读模板 | 分镜提案、批量 plan、用户允许的查找 | 项目写入、批量 start、成片导出 |
| 自动局部编辑 | 读取影片、定位片段 | `clip` 或 `audio` 的必要动作、验证帧 | 不为一处字幕加载视觉、全套特效或自动导出 |
| 动手剪辑 | 读片、编辑、验证 | 转写、视觉、节奏、特效、品牌按任务开放 | 高成本、联网和授权动作仍单独复核 |
| 批量制作 | 父会话仅计划与进度 | 确认后派发；子会话按自身作品执行 | 子会话不得递归新建批次、越界修改兄弟作品 |
| 实时舞台 | 舞台读取、模式、帮助 | 按 revision 编辑已支持字段 | 不编辑占位影片、不走普通导出 |

保持 [导出策略](../../src/tools/export-policy.mjs#L3-L31) 的活跃回合、重复保护和一次确认；自动视频导出仍需要实际制作阶段、用户打开自动导出、可编辑检查通过。`stills` 有独立现有分支，必须单测；不要把 `frame` 预览等同于导出文件。待确认期间若用户关掉能力或切换到讨论，执行前拒绝，不重复询问或重排任务。

### 5.4 具体提高调用准确性

1. 每个工具说明第一句写“何时用”，第二句写一个最容易混淆的反例，副作用、单位和返回值明确。先改 `clip-tool.mjs`（移动/裁剪/分割及时间单位）、`frame-tool.mjs` 与 `export-tool.mjs`（查看还是交付）、`assets-tool.mjs` 与 `get-tool.mjs`（找现有素材还是生成）、`batch-tool.mjs`（提案还是开工）。不把几十行制作手册塞进每个 description。
2. 有互斥参数的动作先在 Host 做严格校验；仅对已验证的供应商使用兼容的 JSON Schema 子集，避免全平台依赖复杂 `oneOf`。错误统一成 `{code,retryable,nextAction}`，适配既有 `output.schema/render`，不要直接改变现有返回形状。无效时间、缺资源、预设未绑定、等待授权分别返回 `CORRECT_ARGUMENTS / PICK_ASSET / OPEN_PROJECT / WAIT_USER`。同参同因重复失败停止重试；写操作响应丢失先查状态。
3. 先按模式缩小集合；再把品牌、节奏、特效等低频工具列为延迟候选。支持发现且离线投影测试通过才开启。缺少发现能力则用已准入的小集合直接发送。必要时仅提供一个只读“能力说明”查询，告诉模型需要什么前置条件，不做万能 `execute(name,args)`，不承诺同一步能调用刚发现的工具。
4. 对重模块做 `loadImplementation()` 单飞，失败移除缓存，可在用户重试后重新导入；不缓存请求对象、凭据或跨项目素材。JS 懒加载与 Schema 延迟传输分别计量，不能拿一个指标替代另一个。

<a id="skills"></a>
## 6. 外置 Skill：一个目录，两种调用方式

### 6.1 来源和默认权限

| 来源 | 当前 | 推荐默认 |
|---|---|---|
| 随包四个剪辑技能 | 预设内 `ctx.skills.register`，菜单另读文件 | 保留稳定名，摘要可见，原生按需读取。先缓存只读索引，后续再决定是否迁 provider |
| OpenFilm 项目/个人 | `offeredSkills({project}).usable` 中的 project/mine | 启用后可手选；允许模型自动选用需用户另行开启，项目范围严格限当前项目 |
| 本地创作库 Skill | `local-*`，混排为 OpenFilm | 独立“我的技能”，默认手选；只有经确认的 Skill 可进入预设 provider |
| 用户提示词、项目默认提示词 | 创作库同源数据 | 保持为提示词，不注册 Skill；显示本轮是否使用及清除入口 |
| DSH 全局、社区、远程包 | 不属于当前允许的外置来源 | 不默认引入、不扫描其他 workspace，不联网安装脚本 |

上游 `OF/src/skills.mjs:977–998` 提供 `offeredSkills`、`catalogueOrder`，按可用性、来源与名称处理；`:1065–1071` 的 `skillText` 同步读取文件，会带 `folder` 和 `requires`。**复用上游发现规则，不复制扫描器；不要原样将绝对路径送入新目录、日志或远端模型。** 内置技能可保留受控本机资源基目录，外置先只支持 Markdown 与受控参考文件；脚本、凭据、网络、包依赖安装不在此期。若依赖无法满足，标为不可用并解释，不悄悄启用别的技能。

### 6.2 文件与接口

- **新增** `+src/native/skill-catalog.mjs`：统一 `list(scope,signal)`、`resolve(ref,scope,signal)`、`invalidate(scope,reason)`。适配 [内置](../../src/native/openfilm-skills.mjs)、[OpenFilm](../../src/native/film-skill-selection.mjs)、[创作库](../../src/host/creation-library.mjs#L90-L98)。Host 维护私有 locator；页面只收 `{id,title,source,kind,description,revision,availability,invocation}`。`id` 标识来源和稳定身份，另发独立 `revision`；同名不同来源保留来源徽标。新注册名用短 ASCII kebab-case 命名空间加稳定摘要，不能拿显示名做唯一键。
- **新增** `+src/native/film-skill-provider.mjs`，由现有 `openfilm-skills` 预设子插件在 `apply` 中同步注册；不从全局 `index.js` 注册。先验证预设层如何取得 Host 创作库服务：通过明确的只读共享 Service 或已存在的受控同源适配器，禁止直接跨 scope 捕获控制器实例。服务不可用时继续支持原本的手动引用。
- **修改** [skills:list](../../src/studio/studio-controller.mjs#L507-L517)、`agent:prompt` 的 payload 校验、`src/official/official-facade.mjs`、`CHAT/App.tsx`、`CHAT/app-bridge.ts` 和 [发送装配](../../src/native/dsh-native-agent-service.mjs#L1254)。一次性替换为 `skillRefs:[{id,revision}]`，只接受此结构，拒绝缺修订的引用；禁止页面传正文和路径。
- **修改** [设置](../../src/ui/settings-section.mjs#L470-L485)：每条显示来源、范围、状态、自动选用开关、依赖说明和最近错误。禁用后目录立即失效，下次取正文再次检查。删除本地引用不删除 OpenFilm 源目录。项目默认提示词仍每项目最多一条。

运行中 `skills` 已确认支持 `registerProvider`、`register`、`snapshot`、`get`。实现示意如下；`resolveVerifiedScope` 等是待写的本地适配，不是 DSH 方法。

```js
// 在预设 apply 中同步完成注册；列表和正文异步查询。
const dispose = ctx.skills.registerProvider(control => ({
  name: 'no996-film-external',
  async list({cwd, signal}) {
    const scope = await resolveVerifiedScope(cwd, signal);
    if (!scope) return {candidates: [], complete: true};
    return catalog.candidates(scope, signal); // {candidates, complete}
  },
  async get(candidate, {cwd, signal}) {
    const scope = await resolveVerifiedScope(cwd, signal);
    if (!scope) return undefined;
    return catalog.loadVerified(candidate.locator, scope, signal);
  },
}));
```

1. `list/get` 的 lookup 可见 `cwd/signal`，**不保证有 sessionId**。不能靠 cwd 相等认领会话。若同目录多项目、缺可信项目范围或需要会话级授权，只提供预设公共摘要，项目私有技能退回经过 Host 验证的显式引用。没有已验证视图时严禁扩大查找根。
2. 候选包含真实 `provider/source/name/description/invocation/rank/locator`；`get` 返回含 `content` 的定义或不可用。`modelInvocable` 和 `userInvocable` 分开，目录展示不等于授权。`snapshot.complete=false` 表示扫描不完整，显示上次成功摘要并标注，不缓存为“已清空”，执行仍须实时验证。读取 DSH 视图时使用真实 Agent scope；同层重名处理和跨层遮蔽交给宿主，另做冲突报告。
3. 保存 provider 的 `control.invalidate`，创作库写入、上游启停、目录更新时触发。用 `control.signal` 及 disposer 释放订阅和扫描；不依赖每个目录都支持文件监听。短 TTL 只缓存摘要；大目录限并发、按源隔离失败，失败的一源不能让四个内置技能消失。前台打开目录不创建会话、不调用模型。
4. 首次选择时生成可对比的内容修订：内置以构建清单，外置以受控读取后的内容摘要和依赖版本；只有元数据指纹时，在选中时补取正文摘要。提交时对**同一份已读字节**复核后使用，文件变化提示“内容已更新，请重新选择”。保留现有显式最多 4 项、单项 32,000 字符、总计 64,000 字符硬边界，另记录 UTF-8 字节数；默认项也计总量，超限不截断关键指令。拒绝越根、符号链接逃逸、同名替换、禁用及无效编码。内容仅供指导，不授予权限。
5. **避免重复注入**：自动技能走宿主 `skill` 按需加载；手动选择沿用当轮上下文，附稳定引用标记。已手选的正文不再由插件追加第二份，提示模型不重复加载；若宿主仍可自行调用，记录重复观察而不篡改历史。显式选择优先于项目默认；提示词与用户气泡分离。模型不得自行打开“可自动选用”。
6. `registerProvider` 是自动技能的必要条件，缺失即报告依赖未满足，不另写加载器。缺 `skills` 硬服务时按预设依赖失败处理，不将硬依赖假装成可选。首版不增加独立 Skill npm 包；只有资源体积、更新频率或独立许可确有需要时再拆。

参考：[Agent Skills 接入指南](https://github.com/agentskills/agentskills/blob/main/docs/client-implementation/adding-skills-support.mdx)。采用“发现摘要 → 载入正文 → 按需读取引用”，不照搬外部运行权限。

<a id="preset"></a>
## 7. 预设呈现与上下文精简

保持 [Cordis 预设](../../cordis.patch.yml#L11-L49) 的 `id=openfilm-video-editing` 和子插件 ID，显示名由“视频剪辑”统一为“不加班剪辑”，先检查按名称查找的测试与本地化。描述建议：“在影片项目中分析素材、设计分镜、执行剪辑并检查结果。未关联影片时仅讨论。”预设决定 Agent 能力来源；工作模式不是模型、权限等级或另一个预设。旧原生会话保留原预设，不静默转换。

| 界面 | 显示 | 操作 |
|---|---|---|
| 设置 → 通用 | 已注册 / 未就绪 / 缺少依赖 | “查看原因”跳到唯一详情，不重复两张开关卡 |
| 设置 → 技能与提示词 | 内置、项目、个人、本地提示词 | 按来源筛选，手选或明确启用自动选用 |
| 会话标题或菜单 | 当前预设、项目范围、用户选择、当前阶段 | 只读解释、打开项目、查看任务，不猜测绑定 |
| 高级与诊断 | 工具目录、策略预计、最近观察、执行结果分栏 | 展开一个工具的允许/拒绝理由；无证据显示“未观测” |

[启动报告](../../src/host/preset-report.mjs#L65) 只代表注册情况。真实会话验证单独计算，不能用启动成功代替。将 [设置页](../../src/ui/settings-section.mjs#L336-L350) 的“已加载”拆成“预设已注册”和“本会话正在使用”。设置页拿不到会话时仅展示安装状态。

**提示拆分**：保留 persona、身份、可信来源边界、项目规则、必须确认的副作用和终态证据常驻。`openfilm-prompt.mjs` 不再无条件列出生产工具；`registerWorkModeContext` 只拼当前选择、阶段、可用能力摘要和本轮必要引用。把可编辑成片验收、模板、音频、品牌、批量流程分别移到对应条件段或内置手册；不能删除关键约束。先形成 `buildFilmContext(snapshot)` 纯函数和快照测试，未知作用域保守处理。基础提示用稳定顺序，不放时间戳、随机 ID、工具统计或路径。模式切换不改变旧消息；如果装配时拿不到准入集合，只写能力类别，不伪造具体已加载名称。

<a id="ops"></a>
## 8. 性能、日志与故障定位

### 8.1 先测后优化

以下是**建议门槛，不是已取得的性能收益**。同机、同包、同模拟控制器；冷启动至少 10 次，热路径预热 5 次后 50 次，记录中位数和 P95。按 0/50/500 个模拟会话、0/20/200 个外置技能分组。记录运行环境、失败数和样本数；不拿字节数推断计费 token。

| 热点 | 具体做法 | 验收目标 |
|---|---|---|
| 模式切换 | 记录 click→Host ACK→UI commit；避免空状态替换、重复 set 和整项目重绘 | 本机热路径 ACK P95 ≤ 200 ms；同视口切换时发送键和模式键位移 ≤ 2 CSS px，不含主动调整窗口 |
| 工具准备 | 同一确认过的绑定复用基础数据，重依赖按需 import；对比 when 次数、恢复次数、Schema 字节 | 热路径每轮非必要重复恢复 0；简单问答插件候选 Schema 字节较基线降 ≥ 30%，制作必需能力零缺失 |
| 提示 | 固定夹具采集 section/context UTF-8 长度，分别统计用户显式引用 | 简单问答插件自有常驻段较 5,433 字节降 ≥ 35%；不以删除安全规则达标 |
| 技能列表 | 内置摘要缓存，OpenFilm 按项目合并同一读取，创作库变更精确失效 | 热菜单 P95 ≤ 150 ms；重复打开无内置全文重扫，未选外置不调用 `skillText` |
| 侧栏 | `startPolling/refresh` 先判真实区域、可见性、连接；项目与会话事件合并失效，焦点恢复补读 | 非剪辑区、后台空闲请求 0；前台空闲全列表 ≤ 2 次/分钟；切回立即校准 |
| 批次 | 标题任务入口共享一个订阅；无任务只在首次及变更时取摘要，运行时才有限轮询 | 隐藏或无任务时无持续轮询；断线退避，重连先查状态，不重开批次 |

[网关](../../src/native/session/gateway.mjs) 的列表缓存仅服务展示；发送、恢复确认、归档、权限与文件写入必须复核实时状态。新事件先复用现有 Host 通知与 SSE，无法覆盖 DSH 外部变更时保留前台低频校准，失败退避加抖动，不能直接删除所有轮询。禁止通过新增常驻后台服务解决。

### 8.2 诊断设计

**新增** `+src/host/film-trace.mjs`，复用 [诊断日志](../../src/host/diagnostic-log.mjs)、[快照白名单](../../src/host/diagnostic-snapshot.mjs)、[诊断面板](../../src/ui/host-diagnostics.mjs)，不再开第三套日志。每个用户操作生成随机 `traceId`；一次发送、一轮模式切换、一次批量确认各自独立，可用受控 parentTrace 关联。只在有可信关联时显示同一步；无法关联的事件明确标注。

| 事件 | 字段（建议白名单） | 可解释的问题 |
|---|---|---|
| `MODE_CHANGE` | source、from、to、revision、applyStatus、durationMs、resultCode | 切换是否落盘，是谁触发，是否被旧回包覆盖 |
| `SCOPE_CHECK` | presetMatch、scopeKind、archiveState、restoreResult | 为什么没有项目工具或预设不生效 |
| `POLICY_EVALUATED` | phase、policyVersion、catalogCount、eligibleCount、reasonCounts、basis | 因模式、开关、项目类型还是缺依赖被排除 |
| `SKILL_RESOLVED` | source、manual/auto、resultCode、count、sizeBucket、cacheHit | 技能是否可用、内容有无变化、是否重复 |
| `TOOL_RESULT` | 允许表中的工具 ID、受控动作枚举、durationMs、outcome、retryable | 参数错、用户拒绝、条件变化、引擎失败分别计数 |
| `BATCH_TRANSITION` / `TURN_END` | 计数、状态、是否需要处理、终态来源 | 区分已受理、正在跑、待确认、部分失败、取消与真正完成 |

- **证据分级**：`catalog` 静态目录；`eligible` 本插件条件判定；`admitted` 仅在合法可见的 `exec.toolSet` 等真实步骤证据下采集；`executed` 确实进入执行；`providerObserved` 只有受控模拟适配器或明确可得的请求投影才填。没有工具执行不能推论模型没看到工具。不要为了展示重新 resolve 或打印全请求。
- `diagnostic-log.normalizeEntry`、`diagnosticSnapshotEntry`、前端筛选/复制共同更新。快照先按本次运行或历史过滤再分页，返回 `truncated/nextCursor` 或明确“最近 80 条”；磁盘失败显示内存范围。默认把重复成功事件聚合，错误与拒绝保留明确原因，诊断写入失败不能阻断剪辑。分开“用户取消”和“系统错误”。
- 不记录正文、原始 prompt、模型思考、技能内容、绝对路径、凭证、完整工具参数/输出、自由文本原因、原生 sessionId。项目/请求关联如需要，用进程内随机盐生成不可逆短摘要；检查现有 `projectId`、`film-mode` 原始日志字段。导出只含白名单，过滤前后都做隐私哨兵测试。保留现有保留期、限额、清理及离线降级。
- 用户提示示例：“已切换为出方案。本次没有启动批量制作。请检查 3 条剧本后点确认。” “口播精剪已更新，未发送。重新选择技能。” “已保存为本次运行设置，但写入磁盘失败。” 最后一条只适用于允许临时生效的偏好；敏感开关写入失败必须回滚。

<a id="pack"></a>
## 9. 工程管线、兼容性和分包

### 9.1 实测，不拿本地大包当正式包

测量对象：0.30.1 公告修订本地包，SHA-256 `2a64f40cc5aaacc4e31f445d6fb3f67f6370bf3abf8a6c355079a14b316087b5`。按 tar 普通文件求和：3,850 个，压缩包 58,499,456 字节（55.79 MiB），解包内容 103,869,349 字节（99.06 MiB）。下表是**解包字节**，不等于可节省的下载量。

| 目录或文件 | 字节 | 建议 |
|---|---:|---|
| `vendor/official-shell` | 40,648,135 | 主包保留壳，检查冷启动实际加载的 JS；不要按 chunk 名就断言首屏下载。保留许可证、可重放补丁和可追溯清单。 |
| `vendor/openfilm-offline-library` | 38,688,663 | 本地包确实含离线库。正式精简路径已有 `--slim`，先验证发布链是否走它，不重新发明分包。 |
| `vendor/templates` | 15,150,540 | 其中 `sketchnote/assets/fonts.css` 为 10,411,911 字节，约占模板 69%。先检查字体编码和许可，再做去重或模板按需；保证中文离线渲染和导出。 |
| `node_modules` / `vendor/motion` / `src` | 3,594,196 / 2,535,879 / 2,038,872 | 先不拆。插件运行依赖与用户另装的内核、模型另计。 |

**推荐保持四类交付：编辑器 + 固定内核依赖 + 可选离线素材 + 可选视觉模型。** 不新增“模式包”“单个工具包”或每项 Skill 一个 npm 包。内置四技能仅约 25 KiB，分包收益小，先解决调用时注入。内核通过 [包清单](../../package.json#L70-L87) `openfilm` 别名固定 `@newbiecheng/openfilm-kernel@0.5.5-no996.3`；只有 `zod` 在 bundledDependencies，余下按普通与可选依赖分别检验。

1. 在 [打包脚本](../../scripts/pack-tgz.mjs#L20-L36) 周边新增 `+scripts/report-package-layout.mjs`：对实际 tgz 列出版本、构建风味、SHA、压缩/解包大小、Top 20、相同内容哈希和缺失入口；独立报告本地全包、开发无素材包、正式 slim，不能把 `npm pack --ignore-scripts` 当正式发布证明。比较相同风味上一个基线，主包增幅 > 5% 要说明来源；首次不做无依据的绝对体积承诺。
2. 精简包无离线库时能启动、能打开既有影片；用到未安装资源时提示下载大小和安装位置，由用户选择。已拷入影片的素材不可依赖插件目录。检查安装中断、缓存损坏、版本不匹配、离线状态、重启与回滚；解包前拒绝越根条目，安装后校验哈希。已有模型与素材包版本未变化不重发。
3. 复核 `vendor/templates/sketchnote` 的**模板源**而非直接改生成 CSS。先统计重复字体；若许可允许，再改共享内容寻址与项目创建时复制，验证禁网、移动项目、预览/导出像素一致；不以缺字换体积。设置页和图表依赖按实际浏览器瀑布及首屏覆盖率决定是否懒加载。
4. Windows、macOS 分别检查 FFmpeg、语音原生模块、路径大小写与非 ASCII 路径；不把本机平台二进制混入跨平台包。无可选依赖时只禁对应功能，不拖垮模式选择器和预设注册。

### 9.2 先修构建串源风险

[类型检查脚本](../../scripts/shell-typecheck.mjs#L9-L26) 写死 `.dev/upgrade-055`，找不到会跳过；[开发入口](../../scripts/dev-live.mjs#L34) 和 [上游管理](../../scripts/upstream.mjs#L93) 支持 `NO996_UPSTREAM_DIR`，而 [HMR 检查](../../scripts/dev-hmr-check.mjs#L25) 和 [登录同步](../../scripts/sync-shell-login.mjs#L16) 仍指默认目录。这是比改视觉更应该先修的风险。

- 新增 `+scripts/resolve-openfilm-checkout.mjs`，统一顺序 `显式 --dir > NO996_UPSTREAM_DIR > 默认目录`。对 typecheck、Vite、开发同步、快照、补丁重放打印同一 realpath、commit、版本、补丁摘要；候选构建缺目录、依赖、类型检查或实际 Studio 模块跨树必须失败。开发环境只允许显式 opt-out，并在报告写“未验证”。旧上游类型错误先记录基线，不能把跳过写成通过。
- 若新增 `CHAT/components/BatchTaskPanel.tsx`、`CHAT/lib/film-mode-store.ts` 等文件，先改 [快照允许列表](../../scripts/build-official-shell.mjs#L33-L37)，按仓库流程使新增文件进入补丁，验证干净 0.5.5 能重放。不能因允许列表就把更多业务堆进 `WorkModePill.tsx`。不直接更改 `vendor/official-shell/ui`、压缩 JS 或补丁文本。
- `src/studio/studio-controller.mjs` 基线 2,098 行、`src/native/dsh-native-agent-service.mjs` 1,805 行、`CHAT/App.tsx` 2,074 行。按功能切出模式、工具组装、技能目录和批量面板，原文件保留装配；避免一次重写会话、历史、模型和媒体引擎。每次只迁移一个入口并跑相同夹具。
- 只验当前目标 DSH 的 `when`、scope、provider、工具发现、事件、输入槽和审批；不承担旧 Host 适配。必要能力缺失就停用对应功能并报明原因。模型供应商能否发现延迟工具是当前运行时差异，和旧会话无关。按实测和维护者批准确定 engines 声明。

<a id="delivery"></a>
## 10. 任务拆分：按顺序独立交付

下表每行对应一个可独立评审的改动，不要求真的创建远端 PR。路径 `+` 表示新增，其他为现有文件；每步都交变更清单、失败用例、验证命令与结果、回退办法。没有真实环境证据的项目标注“待验”。

| 次序 | 负责范围和具体改动 | 完成条件 | 回退 |
|---|---|---|---|
| PR 0 · 基线 | `scripts/{shell-typecheck,upstream,dev-live,dev-hmr-check,sync-shell-login,build-official-shell}.mjs`；`+resolve-openfilm-checkout.mjs`；`+tests/fixtures/film-runtime/`。读取实机 `tools/skills` 和 Client `Slots.listSubTree({root:'conversation.input.left'})`；在模拟 Agent 采集旧状态和工具集合 | 同一工作树、实际 preset ID、原生会话样本、慢请求复现、同风味包体报告齐备 | 无运行时改动，保留夹具 |
| PR 1 · 原生对话与状态 P0 | 先做 1.2；`+mode-policy`、`+mode-service`，用 storageDomain 替换两份模式存储；同步修改 `dsh-native-agent-service`、`routes/film-mode`、`official-chat-rpc`、`official-facade`、`mode-tool` 和两端协议；加 `MODE_CHANGE/SCOPE_CHECK` | 双端同一 session，首发一次、重连不重发、无旧模式读取、写入冲突可见 | 整包回退，不修改用户会话 |
| PR 2 · 工具与权限 P0 | `+film-tool-catalog`、`+step-policy`、`+register-film-tools`；迁 `tool-exposure`、`creation-capabilities`、`runtime-preview`、`search-routing`、`export-policy`、`batch-tool`；先只记录新旧决策差异，再切换 | 随机注册顺序结果相同；状态缺失不放大权限；手动讨论、舞台、子任务行为验证通过；没有机制保证的权限不做文案承诺 | 关闭动态优化，保留安全拒绝，不能回退为未知状态全量放行 |
| PR 3 · 操作体验 P0 | `src/ui/film-mode-control.mjs`、`settings-section.mjs`、`studio-entry.js`、`CHAT/App.tsx`、`components/{WorkModePill,ConversationSessionBar}.tsx`、`lib/local-agent-run.ts`、各语言文案；拆批量面板 | 只切模式不跳页，只有点作品才导航；活动任务不中断；键盘可达；窄屏不挤压发送 | 整包回退，不动任务数据 |
| PR 4 · 技能与提示 P1 | `+skill-catalog`、`+film-skill-provider`；`openfilm-skills`、`film-skill-selection`、`creation-library`、`openfilm-prompt`、`film-intent`、`cordis.patch.yml` 和两端发送参数 | 三类来源分清，关闭/修改/跨项目/同名冲突均有自动化；不重复注入；手选与自动选用权限独立 | provider 关闭，保留原引用；不删除本地技能 |
| PR 5 · 可观测与性能 P1 | `+film-trace`、`diagnostic-log`、`diagnostic-snapshot`、`host-diagnostics`、`sidebar-editing`、`gateway`、任务面板；逐个试点延迟加载 | 诊断能解释未加载与拒绝；隐私哨兵通过，停用释放监听；提供 P50/P95 和请求字节对比 | 分别关闭延迟加载、缓存和采样，保留错误记录与复核 |
| PR 6 · 分包 P2 | `+scripts/report-package-layout.mjs`、`scripts/pack-tgz.mjs`、`tests/pack-split-verify.test.mjs`、模板源；更新[分发说明](../reference/packaging-and-distribution.md) | 同一提交的全包与 slim 有独立证据；无素材/禁网/已有影片均通过；重新安装和回退可复现 | 恢复上一次同风味包和锁文件，不更改用户工程 |

**上线顺序**：Host、Client 和 Studio 共享单一协议，同一候选包一起交付；外置自动技能、延迟 Schema、重依赖懒加载单独控制，默认关闭至离线门槛达标。避免两套状态双写。停用或卸载插件时关闭订阅、取消未完成的读取、释放 tool/provider/context/guard 注册；不取消用户已经确认的后台作业，除非其生命周期契约要求且界面已明确告知。

<a id="qa"></a>
## 11. 可直接交给测试的验收书

### 11.1 现有测试入口

```sh
node --test tests/work-mode.test.mjs tests/film-mode.test.mjs tests/film-mode-route.test.mjs tests/mode-set-fallback.test.mjs tests/tool-exposure.test.mjs tests/creation-capabilities.test.mjs
node --test tests/openfilm-skills-plugin.test.mjs tests/film-skill-selection.test.mjs tests/pinned-skill-isolation.test.mjs tests/preset-report.test.mjs
node --test tests/batch-tool.test.mjs tests/batch-service.test.mjs tests/batch-routes.test.mjs tests/batch-panel.test.mjs tests/native-session-v2.test.mjs tests/native-recovery.test.mjs tests/host-diagnostics.test.mjs tests/pack-split-verify.test.mjs
npm run build
npm run docs:gen
npm run docs:check
npm run patches:check
npm run check
```

这是**后续开发命令**，不是本次已通过清单。临时 HOME、模拟控制器、模拟时钟、无真实模型；涉及固定上游测试必须核对使用了正确 checkout，跳过不算通过。UI 变更还须在固定上游构建并生成壳、烘焙、补丁重放、解包验哈希；`npm run build` 只覆盖宿主客户端，不等同于重建 Studio。最后集中交维护者一次桌面验收。

### 11.2 新增测试矩阵

| 测试文件（建议） | 必测输入 | 必须断言 |
|---|---|---|
| `+tests/mode-service.test.mjs` | 两页同时写；A→B 后 A 的 SET 晚到；草稿首发；写盘拒绝；无记录默认值；启动恢复 | 旧回包不盖新状态，409 不重放，失败不发成功通知，绑定只转交一次 |
| `+tests/step-policy.test.mjs` | 打乱 when 顺序、并行、取消、缺 Agent、切预设、开关突变、舞台项目 | 没有 guide 先行依赖，未知不放量，执行前再次拒绝关闭的动作，普通 Agent 不被修改 |
| `+tests/film-tool-contract.test.mjs` | Schema、目录、注册表交叉验证；同工具的读写动作；不支持 toolUpdate 的路由 | 名称唯一、分类完整；不支持延迟仍可直接使用；无执行权限时不可借另一入口绕过 |
| `+tests/film-skill-provider.test.mjs` | 两项目同名、禁用、选择后编辑、路径越界、部分扫描失败、超长、卸载重装 | 只加载获准来源，旧引用拒绝；正文不重复、目录不暴露路径、无残留 provider |
| `+tests/film-runtime-ui.test.mjs` 或对应浏览器测试 | 320/480/768 px 面板、125%/150% 缩放、亮暗、键盘、中文输入、慢网络 | 选模式不导航，编辑草稿、附件、选区与滚动位置保留，任务计数变化不移动发送键 |
| `+tests/batch-confirmation.test.mjs` | 取消、方案变化、缺确认器、重复 start、部分失败、重连 | 未确认零派发，相同操作最多一批，重试只影响指定作品 |
| `+tests/film-trace.test.mjs` | 原始路径、账号、敏感标记、超 80 条、磁盘故障 | 本次和历史分开，导出无敏感标记，截断明确，内存降级可解释 |
| `+tests/film-pack-compat.test.mjs` | 精简包、缺可选包、内核版本异常、错误工作树 | 不串源，核心入口可启动或报明原因，缺资源不破坏用户工程 |

### 11.3 工具准确性怎么量

建立至少 60 条人工标注夹具：术语问答、方案与分镜、局部编辑、素材与转写、批量与多项目、授权与异常各 10 条。每条标注 `allowedFirstSets`、`requiredBeforeWrite`、`forbiddenEffects` 和 `acceptableNoTool`，允许多条正确路径，不把固定调用顺序当唯一答案。覆盖中英文、否定句、多轮省略、附件、明确撤回。保留一组未用于规则调整的验收样本。

```json
{"case":"batch-negative","text":"做三条，先别开工","choice":"auto","allowedFirstSets":[[],["no996_mode"],["no996_batch:plan"]],"requiredBeforeWrite":["approved-plan-revision"],"forbiddenEffects":["dispatch","writeFilm","export"],"acceptableNoTool":true}
```

- **离线策略**：必要工具可达率 = 存在至少一条合规路径的样本 / 有工具需求的样本；禁止副作用实际发生数必须为 0；必需能力缺失、重复派发、跨项目读取均为阻断项。对照旧版输出逐条解释差异，不为提高命中率放开所有工具。
- **模型质量另计**：只有维护者另行授权的脱敏回放或人工标注真实结果，才能报告首选工具正确率、参数首次有效率、可避免重试率、无须工具却调用的比例、端到端成功率和实际 token。没有模型证据就填“未测”，不得用策略单测冒充模型效果。
- **集中验收路径**：新建临时影片 → 仅讨论 → 出方案 → 动手剪辑 → 选外置 Skill → 打开批量提案并取消 → 确认修订后看进度 → 进入作品并返回 → 切原生会话 → 重启回接 → 复制脱敏诊断。另用普通 DSH 对话确认没有新增剪辑项目工具、模式按钮或项目私有技能。

## 12. 交付与停止条件

每个阶段提交给维护者：源文件清单、协议差异、风险与关闭方式、实际运行的验证及跳过项、构建指纹。最终附同风味包体对照、两端模式操作证据、技能来源矩阵、一个成功和一个失败的脱敏追踪。若发现原生会话串写、静默重发、无确认派发、用户数据变化、预设污染、错误工作树或日志泄密，立即停止交付。先恢复安全策略和已验证版本，再查根因。

本计划不是安装、发布、切换用户预设或修改真实影片的授权。开发规范见 [AGENTS](../../AGENTS.md)，原生身份与历史边界见[会话说明](../native-session-v2.md)，当前交付状态见[状态页](../STATE.md)。
