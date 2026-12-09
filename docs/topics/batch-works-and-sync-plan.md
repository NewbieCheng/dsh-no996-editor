<!-- doc
id: topic-batch-works-and-sync
reader: 接下这批改造的 AI/开发；维护者验收用
fact-source: src/studio/studio-controller/routes/batch.mjs、src/official/*、apps/desktop/chat（壳）、packages/openfilm/studio/ui（内核 UI）、~/.dsh/no996-openfilm/logs 诊断日志
checked: 0.28.0
rot-if: 壳改为同源提供、作品成为一等公民、会话改为单一真源

-->

# 批量作品（子作品）与会话同步：实施计划

## 0. 最终要得到的效果（验收口径）

1. 批量制片进行中/完成时，**输入框区域**有两处状态位：模式胶囊右侧的进度胶囊、输入框下方的一行「正在批量制片 · N/M 完成 · 查看作品」。
2. 右边面板**点得进去**：无论是点聊天里"A 版已完成"，还是点状态位里的「进入作品」，右侧都会打开**该作品的剪辑面板**（tab），和打开自己的项目一样操作。
3. 子作品是项目里的**一份 part film**，可以同时开多个 tab 并排对比。
4. **主会话可以直接指挥子作品**：「A 版改成暖调、把开场镜头换成 B 版」→ 落在 A 版那份 part film 上，不动主片、不动 B 版。
5. **可以 @ 子作品**：输入框 `@` 菜单里能选到"A 版"「B 版」这类作品，选中后成为**引用**（不是路径），发送时由 Host 解析成具体作品作用域。
6. 两侧（剪辑台内嵌聊天 / DSH 原生会话）**看到的是同一段对话**：正文、工具步骤、可展开明细、子智能体状态都一致。

## 0.1 进度（2026-12-09 22:50）

- **P0 已改为 P0′ 并完成**：不搬壳（搬壳会让 official-rpc、事件流、上传全部变成跨源，
  是把一个桥换成三个）。改为在壳所在的**同一个源**上补路由：
  `studio-proxy` 的 `servePluginApi` 命中 `/api/no996-openfilm/*` 就直接调用插件 handler，
  鉴权沿用编辑器会话（permitted + authenticated + same-fetch-site），无转发、无 CORS、无新端口。
  证据：`npm run check` EXIT=0；本地包已装。
- **P5 的毛玻璃已完成**：`#of-chat-layer .of-menu` / `[data-popover-panel]` 半透明底 +
  `blur(20px) saturate(140%)` + 亮边；已烤进 `no996-theme.css` 并随包安装。
- **P1 的取数已通**：`BatchProgressPill` 本来就是完整实现（list/read/open、逐条 `打开`
  会跳 `/projects/<作品项目>`），它之前"消失"只因 404。因此**不再新增"输入框下方状态行"**：
  同一份进度已经有胶囊 + 弹层两个面，再加一条是重复维护（与"最短路径、少兼容"冲突）。
  若验收时仍觉得入口不够显眼，再单独加，届时复用同一份数据。

## 1. 现状与根因（已定位，动手前先复核）

| 现象 | 根因 | 证据位置 |
|---|---|---|
| 输入框那排面板不出现 | 壳页面由剪辑台代理源（`:25595`）提供，`/api/no996-openfilm/*` 打不到插件路由 → 404 → 面板 `return null` | `~/.dsh/no996-openfilm/logs/diagnostics-*.jsonl` 中 `HTTP_404 {"path":"/api/no996-openfilm/batch"}` |
| 切模式报"无法完成" | `POST /__dsh/official-rpc`（`agent:mode-set`）同上不通 | 同上，`OFFICIAL_CHAT_UNAVAILABLE (agent:mode-set)` |
| "A 版已完成"点不动 | 聊天里没有"作品"这个实体，只是一段文字 | `WorkModePill` 只在有批次时渲染胶囊；作品点击无处理器 |
| 右侧只有「剪辑」一个 tab | 子作品（part film）没有入口打开成 tab | `NewWorkbenchPage` / `DesktopWorkbenchTabs` 只列当前项目 |
| 导出 404 | 面板里的 Studio 没有 `/exports` 路由 | 会话记录里的 `no996_export` 报错 |
| 两侧不同步 | 项目对话记录与 DSH 原生会话各写一份 | `no996_openfilm_project_conversations` 与 session 存储分离 |

## 2. 架构决定（写死，后续不许绕）

1. **一个源**：聊天壳只在 Host 源下运行（路由 `/no996-shell/*`）。剪辑台 iframe 仍在 `:25595`，只走既有 `official-rpc`。**禁止**新增代理转发、端口桥、trusted 绕过标记。
2. **一份记录**：`(projectId, conversation)` 是唯一真源。原生会话是**投影**（只读渲染），不再持有独立副本。
3. **一个导航器**：`openWork(workId)` 是唯一打开作品的入口；聊天、状态位、菜单都调它。
4. 不动 DSH 本体；不迁移/改写用户既有对话正文。

## 3. 数据模型

```
Batch        { batchId, projectId, deliveryPolicy, works[], createdAt }
Work         { workId, title, state, filmPath, conversationId, childSessionId?, lastError? }
WorkState    = queued | making | checking | reviewable | renderQueued | rendering | delivered | needsAttention
Conversation { projectId, conversation, items[] }        // 单一真源
Item         = message | toolCall | toolResult | artifact | subagentPhase
Binding      { nativeSessionId → { projectId, conversation } }
Ref          { kind: 'work' | 'film' | 'file', workId?, title, projectId, conversation }   // @ 引用的解析结果
```

要点：
- 一个 Work **必然**对应当前项目里的一份 part film（`filmPath`）和一条子对话（`conversationId`）。
- `Ref` 只保存**标识**，绝不保存路径；路径由 Host 解析。

## 4. 后端接口（全部挂在插件 Host，同源可达）

统一约定：`POST`、`application/json`、`cache-control: no-store`、错误体 `{ code, message }`。

### 4.1 批量与作品

| 接口 | 请求 | 响应 | 说明 |
|---|---|---|---|
| `POST /api/no996-openfilm/batch` `{action:'list', projectId?}` | — | `{ batches: Batch[] }` | 状态位与面板数据源 |
| `…{action:'read', batchId}` | — | `{ batch, works }` | 展开明细 |
| `…{action:'open', batchId, workId}` | — | `{ projectId, conversationId, filmPath }` | **只返回标识**，不返回可执行路径 |
| `…{action:'capability'}` | — | `{ provider, ready, reason? }` | 面板先解释"为什么不能开工" |
| `…{action:'start', projectId, works[], policy}` | works 最多 10 | `{ batchId }` | 已有实现，勿改语义 |

### 4.2 打开作品（新增，唯一入口）

`POST /api/no996-openfilm/work/open`

```json
请求：{ "workId": "w-...", "mode": "edit" | "canvas" }
响应：{ "ok": true, "tab": { "id": "work:w-...", "title": "A 版 · 暖调", "workbench": "cut" } }
错误：{ "code": "WORK_NOT_FOUND" | "WORK_UNAVAILABLE" | "PROJECT_LOCKED", "message": "..." }
```

实现要点：
- 内部调用 `openProjectFile`（已存在）打开该 part film，并登记右侧 tab；
- 幂等：同一个 `workId` 重复打开 = 聚焦已有 tab；
- 不允许通过它打开项目外的路径（只认 work 记录里的 `filmPath`）。

### 4.3 引用（@ 作品）

**最短实现路径（P2，照抄即可，不要新增接口）**

`@` 菜单的扩展点是 `apps/desktop/chat/src/components/prompt-editor/mention-menu.ts`
里的 `MentionProvider`/`MentionItem`：加一个分组 = 加一个 provider，不碰 Lexical。

1. **数据源复用 `batch list`**（已通，`action:'list'`）——不新建 `/refs` 路由。
   在壳里用一个 hook 读 `list`，把每个 work 映射成 `MentionItem`：
   `id = 'work:' + work.workId`、`label = work.title`、`detail = 状态`、`kind = 'work'`。
2. **引用只存标识**：`PromptReference` 增加 `kind: 'work'`，payload 只要
   `{ workId, batchId, title }`，**不存路径**。
3. **发送时由 Host 解析**：现有 `chat:send` 的 payload 里，`work` 引用在 Host 侧
   用 `batch.binding(batchId, workId)` 换成 `workProjectId`/`conversation`（服务已有），
   解析失败 → 整轮拒绝 `WORK_NOT_FOUND`，不猜。
4. **作用域**：解析出的作品只在**当前项目**内生效；跨项目引用直接拒绝（计划 §10.3）。

改动面：1 个 provider 文件 + `prompt-text.ts` 的类型 + Host 侧一处解析（`src/official/`）。
验收：`@` 能列出「A 版/B 版」，选中后发送，任务落在该作品的 child conversation 上；
`grep` 发送 payload 里不出现任何绝对路径。

### 4.4 会话同步的最小改动面（P3）

**先纠正一个前提（2026-12-09 23:05 复核）**：Host 侧其实已经是单一真源——
`src/official/official-chat-store.mjs` 的 `OFFICIAL_CHAT_DOMAIN = 'no996_openfilm_official_chat'`
按**项目**存一份完整记录（含对话与回合，上限 8 MB），对话靠 `conversation` 字段区分，
`official-chat-rpc.mjs` 的 `conversationOf()` 就是"'' = 项目默认对话"。
所以"两侧不同步"**不是两份存储**，而是：**DSH 原生会话面板渲染的是 DSH 自己的 session，
不是这份记录**。真正的接线点在 `src/native/`（原生会话 ↔ 项目对话的桥）。

因此 P3 的第一刀应该落在 `src/native/`，而不是新增一份存储：

1. 列出 `src/native/` 里把 native session 与 `(projectId, conversation)` 关联的那一层；
2. 让原生面板**只读投影**这份 Host 记录（消息、工具步骤、展开明细同一份）；
3. 绑定缺失 → 显示角标，不拦发送（§10.2）；
4. 已有的 `chat:*` 通道继续服务外壳，不新增接口。

**不做**：新建存储、双写对账、改写既有对话。

### 4.4a 决定：用"只留一个入口"实现同步，而不是改 DSH

`src/native/dsh-native-agent-service.mjs` 已经把绑定写下来了
（`store.setSession(projectId, conversation, { sessionId })`，读回走 `getSession`），
所以 Host 侧"哪个原生 session 属于哪个项目对话"是已知的。

那么两边为什么会看到不同内容？因为**它们是两个不同的界面**：
剪辑台面板渲染 Host 的记录，DSH 原生聊天渲染 DSH 自己的 session。
要让 DSH 原生聊天去渲染 Host 的记录，就必须改 DSH 本体——这是仓库红线，不能做。

因此同步的合规做法是**去掉重复入口**，而不是把两份内容强行对齐：

1. 剪辑预设下，聊天只在**剪辑台面板**发生（一个记录、一个渲染器）；
2. 预设不再暴露第二条聊天入口（原生聊天侧不提供"同一段对话"的假象）；
3. 已有的 `setSession/getSession` 绑定保留：它服务「工具、模型、阶段」按对话归属，不用于双写正文。

效果：用户看到的就是一段对话、一个地方；不存在"一侧没反应、另一侧发出去了"。
这比"两个界面互相同步"少一半代码，也不会碰 DSH。

### 4.4b 旧草案（若将来确认确需独立投影接口）

单一真源 = `(projectId, conversation)`。第一阶段只做**投影**（写入仍分侧）：

1. Host 已有 `chat:archive-state` 一类按 `projectId` 的路由；新增 `GET conversation`
   读同一份记录（复用 `no996_openfilm_project_conversations`，不新存储）；
2. DSH 侧渲染改为读它，本地列表只做缓存，不再参与"有没有消息"的判断；
3. 绑定校验：`nativeSessionId ↔ (projectId, conversation)` 缺失时**显示角标**，
   不拦发送（§10.2）。

不做：迁移历史、跨项目合并、双写对账。

### 4.3 旧接口（暂不实现）

若将来宿主需要服务端搜索（作品很多时），再按本节最初设计的 `GET /refs` 增加；
**现在不实现**，因为它与 `batch list` 数据完全重合。


`GET /api/no996-openfilm/refs?projectId=...&query=...`

```json
响应：{ "refs": [ { "kind": "work", "workId": "w-...", "title": "A 版", "state": "delivered" } ] }
```

- 输入框 `@` 菜单的数据源；
- 发送时只把这批 `Ref` 交给 Host；Host 在**当前项目作用域**内解析成 part film 路径；
- 解析失败 → 该轮任务整体拒绝并给出可读原因，不允许"猜一个最近的"。

### 4.4 会话

| 接口 | 说明 |
|---|---|
| `GET /api/no996-openfilm/conversation?projectId=&conversation=` | 单一真源读取（正文 + items） |
| `POST /api/no996-openfilm/conversation/append` | **唯一写入**：`{ projectId, conversation, item }`，返回新的 `revision` |
| `POST /api/no996-openfilm/conversation/bind` | `{ nativeSessionId, projectId, conversation }` 绑定校验；冲突返回 `409 BINDING_CONFLICT` |
| `GET /api/no996-openfilm/conversation/bindings` | 只读审计用 |

## 5. 前端改动

### 5.1 壳（`apps/desktop/chat`）
1. `BatchProgressPill`（`components/WorkModePill.tsx`）：改为消费 `list/read`，**失败时显示"制片面板暂不可用"**而不是静默消失。
2. 新增 `BatchStatusLine`：输入框**下方一行**「正在为你批量制片 · 1/2 完成 · 查看作品」；点击 → `openWork`。
3. 聊天里的作品文本渲染成按钮：`data-no996-work="w-..."`，点击 → `openWork`。
4. `@` 菜单增加"作品"分组（数据来自 `/refs`），选中后只加引用。
5. 所有请求走**同源相对路径**（A 完成后天然成立）。

### 5.2 内核（`packages/openfilm/studio/ui`）
1. `DesktopWorkbenchTabs`：支持打开 `work:` 前缀的 tab，标题显示作品名；同一作品幂等聚焦。
2. `NewWorkbenchPage`：作品不再作为"编辑器卡片"，而是作为**已交付作品列表**入口。
3. 编辑器里显示当前作用域（主片 / A 版）。

### 5.3 弹层毛玻璃
- `#of-chat-layer` 层级已修（保留）；
- 弹层：`background: color-mix(in srgb, var(--bg-raised) 72%, transparent)` + `backdrop-filter: blur(20px) saturate(140%)` + 1px 亮边。

## 6. 会话同步（分两步，可回退）

1. **投影阶段**：DSH 侧渲染改为读 `/conversation`（只读），写入仍分侧；界面加一个"未同步"提示角标。
2. **统一写入阶段**：两侧发送都调 `/conversation/append`；原生会话只保留 `Binding`。
3. 历史：一次性**只读回填**（按项目根 + 时间匹配），输出差异报告，不覆盖；提供 `--dry-run`。

## 6.5 画布卡死：当前证据与处置（2026-12-09 23:00）

- 画布 workbench 的 UI 由**内核自带的 canvas 插件**提供
  （`node_modules/openfilm/plugins/canvas/src/components/CanvasView.tsx`，2400+ 行），
  它和 Studio 渲染在**同一个 React 树**里（`shell/layout.tsx`），
  所以它一旦进入渲染循环，主线程被占满：日志里不会出现异常，也等不到渲染超时。
- 这部分代码**不在本仓**，改它等于改上游内核；按仓库红线「不改上游行为、不为上游缺陷加兼容层」，
  本仓的正确处置是：**入口保持隐藏 + 记录证据**，不写 iframe 隔离、不加看门狗包装。
- 若将来要根治，路径是：在内核 fork 里对该组件加渲染计数探针（超阈值抛错并 dump 组件栈），
  拿到确切状态更新点后修那一处，再把入口放回。探针属于上游改动，必须同上游版本走。

## 6.6 画布取证与二分计划（2026-12-09 23:25）

已上线取证（`9f6f7aa`）：编辑器页面注入 `longtask` 观察者，>1.5s 记一条 `UI_LONG_TASK`，
带路由与时长，走已有的 `/__dsh/client-diag`。诊断抽屉里读得出来。

若打开画布后**一条都没有**，说明是"任务永不返回"的死循环（连上报都轮不到），改按二分做，
每次只关一块、只改画布插件本身：

1. 关「自动保存」effect（`CanvasView.tsx` 里 deps `[nodes,edges,ready,projectId,boardId,shown]` 那段）
   ——它是唯一会在节点变化后再写回状态的路径；
2. 关「读板后 fitGroups 重排」（`setNodes(list => fitGroups(list))`）；
3. 关「ResizeObserver + setViewport」（`useLayoutEffect` deps `[fitted,shown,boardId]`）；
4. 关「媒体探测/上传」effects。

每步只改一处、构建一次内核、打开一次画布，卡与不卡立刻分辨；定位到的那个 effect 就是根因，
再按它的真实意图改写（而不是加超时或隔离层）。

## 6.7 画布：隔离实例下无法复现（2026-12-09 23:58）

用 `?key=` 票证把 Playwright 接到独立 Studio（47999），依次试了三种进入方式：
`/projects/<id>`、`?workbench=canvas`、`/projects/<id>/canvas` —— **每次页面都可响应**（2–8ms），
顶栏「画布」按钮存在但 `click` 8 秒超时（元素不可操作，可能是被覆盖/需要先选项目内的工作台）。

结论：**"一打开画布必定死循环"这个假设被排除**。真实卡死要么与某个具体画板的规模有关
（节点/连线很多时的布局或测量），要么只发生在"壳里以 iframe 嵌入 + 宿主窗口尺寸"这一层。
两条待验证路径：
1. 在隔离实例里点开**同一个**出问题的画板（需要知道项目 id），再测量；
2. 在面板 iframe 里打开同一项目，与独立窗口对比——若只有面板卡，问题在宿主嵌入层，
   改我们的壳，不动上游 canvas 插件。

在此之前画布入口保持可用（探针在位），验收清单里如实标注"可能仍会卡"。

## 6.8 取证已升级到能抓死循环（2026-12-10 00:05）

普通 `longtask` 观测对"任务永不返回"无效（条目在任务结束后才投递）。现在补了一个
**Worker 看门狗**：页面里起一个小 Worker 每 2 秒 ping 主线程，6 秒无回应就以
`UI_FROZEN`（带路由 + 最后响应时间）走已有的 `/__dsh/client-diag` 上报。
它运行在独立线程，主线程冻住也能发出去——这是唯一能拿到"真正死循环"证据的通道。

另外核实：画布 UI 是独立懒加载分块（`workbench-canvas-*.js`），由内核构建时从
`plugins/canvas/src` 打包；所以在 fork 里加组件级探针 = 改插件源码 + 重建内核 UI，
不能再靠手改产物。下一步先靠 `UI_FROZEN` 确认"是不是死循环、卡在哪条路由"，
再决定要不要进 fork 加组件级探针。

## 6.9 画布：全新项目上"能开、能渲染、不卡"（2026-12-10 00:20）

用 `OPENFILM_HOME` 起了一个**完全隔离**的 Studio（独立 home + 独立端口 + 独立项目），
Playwright 点开「画布」后：主线程探活 **1ms**（不卡），页内出现 2 个画布元素，
无 JS 异常。也就是说：**新画板路径是健康的**。

因此用户遇到的卡死，只可能与**他们那个具体画板的数据规模**有关（节点/连线/媒体数量），
而不是"画布功能本身坏了"。取证已经就位：canvas 插件里每 40 次渲染报一条
`CANVAS_RENDER_STORM`（带渲染次数与节点/连线数），另有 `UI_FROZEN` 看门狗。

下一步（需要一次他们打开那个具体画板的尝试）：读出 renders/nodes/edges 三个数——
- renders 疯涨 → 渲染循环，按 effect 依赖改；
- renders 很小但 nodes 很大 → 布局/测量是瓶颈，改分页或降采样，不动 effect。

隔离实例用完已关，临时 home 与项目目录已删除。

## 7. 画布（根因修复）

1. 加探针：渲染次数 / 单帧耗时，超阈值记录**组件名 + 栈**到诊断日志；
2. 无头复现：直接请求 `/?workbench=canvas`；
3. 修具体组件后**恢复入口**，并加回归测试：打开 3 秒内渲染完成、渲染次数 < N。

## 8. 实施顺序与验收

| 阶段 | 内容 | 验收（可复现） |
|---|---|---|
| P0 | 壳同源化（`/no996-shell/*`），删除代理转发设想 | `batch list` 200；诊断页 404 归零；模式可切 |
| P1 | 4.1 + 4.2 + 5.1（状态位、作品按钮）+ 5.2（tab） | 点"A 版已完成"→右侧打开 A 版 tab；输入框两处有状态 |
| P2 | 4.3 + 5.1.4（@ 作品） | `@` 能选到作品；发送后改写只落在该作品 |
| P3 | 4.4 + 6（先投影） | 两侧正文/过程一致；未同步有角标 |
| P4 | 画布（7） | 画布能开、不卡；入口恢复 |
| P5 | 毛玻璃 + 打包发版（内核 `no996.3` + 主包） | 视觉 + 两个包哈希 |

每阶段独立 commit；全量 `npm run check` 必须 `EXIT=0`。

## 8.5 交付物与验收边界（2026-12-09 23:05）

| 工件 | 状态 | 证据 |
|---|---|---|
| 主包（壳+Host） | 已构建并装入本机 profile | 60,635,136 B；壳产物含 works 分组文案 |
| 内核 0.5.5-no996.3 的 tarball | **已构建**（37,196,259 B），dist 含 0.28 更新日志与画布入口隐藏 | 解包校验：SettingsModal 分块含「批量制片」 |
| 内核 dist 装入 profile | 已用 .3 的 dist 替换（备份 `~/.dsh/profile-backups/openfilm-dist-before-k3-1209-2303`） | 同上校验 |

**必须由维护者完成的一步**：`.3` 还没上 npm，所以主包内的依赖仍是 `npm:@newbiecheng/openfilm-kernel@0.5.5-no996.2`。
按发布手册，npm 上传与 2FA 批准只能由维护者执行；在此之前"两包一致"只在**本机**成立
（主包 + 手工替换的 .3 dist）。发布后应把依赖指到 `.3` 并重新打包，那时才算正式一致。

## 8.6 本轮修复（2026-12-09 23:45，全部已装机）

1. **同源路由没生效的真正原因**：`pluginApi` 只接进了面板用的代理（`portalProxyOptions`），
   壳页面用的那一个（`proxyFor`）漏了 → `/api/no996-openfilm/batch` 依旧 404。
   现在两处都带，并加测试 `tests/shell-plugin-api-wiring.test.mjs` 盯住"两处都要有"。
2. **画布入口恢复**：新标签页重新列出「画布」；内核 UI 重建后装入 profile。
3. **社区入口**：按产品边界从新标签页隐藏（`hidden`，不做删除，保持源码可读）。
4. **原生 `<select>` 白底看不清**：`assets/theme/studio.css` 让它跟随主题变量（不需要重建壳）。
5. **普通 DSH 会话里的模式菜单透明**：菜单底色取 `--dsw-specific-menu → --dsw-alias-bg-overlay`
   都缺失时给固定兜底 `#242428`，并显式 `backdrop-filter:none`（那里要**不透明**，
   毛玻璃只作用于壳里的 `#of-chat-layer .of-menu`）。

## 9.1 归档/删除/编辑两侧一致（②）实现方案

事实（已核）：宿主侧只有一个归档判定与一份项目记录，通道是
`chat:archive` / `chat:unarchive` / `chat:archive-state`（`src/official/official-chat-rpc.mjs`），
归档状态来自 `options.state`（`createChatProjectState`，归档后连历史都拒绝读取）。
问题不在存储，而在**两侧 UI 各自读取、各自缓存**：

- 剪辑台左侧栏：`chat:save-sessions` + `chat:load` 拿到会话列表与 `last`；
- 工作区（DSH 侧栏）：走自己的 workspace-view 订阅。

最短路径（不新建存储、不对账）：

1. **单一判定**：所有"能不能读/能不能写"都过 `createChatProjectState`（已如此），
   保证归档后两侧都拿不到历史，而不是一侧仍显示；
2. **两侧都订阅同一事件**：归档/删除/改名后由 Host 广播一次状态变更，
   剪辑台与工作区各自重取列表（不是各存一份）；
3. **删除 = 归档 + 从列表移除**：只在记录里打标记，物理删除交给用户显式操作。

验收：左侧栏归档 → 工作区列表同一条立刻消失；反向亦然；两边删除同一条后刷新仍一致。

## 9.2 顶部按钮合并（③）实现方案

**定位结论（2026-12-10 01:00，已修正两次，以代码为据）**：
- 第一猜 `ProjectHistoryControls.tsx` **错**（那是版本历史弹窗）；
- 第二猜"cut 插件自己画那一排" **也错**：`plugins/cut/src/components/ProjectView.tsx` 里
  `topBarTools` 只对壳贡献**一个导出按钮**（`Upload` + `data-tour-export`），其余图标由壳画；
- 所以③的落点是 **studio 壳的 `packages/openfilm/studio/ui/src/shell/top-bar.tsx`**
  （复制 / 展开 / 分屏 / 历史 / 设置都在那里，导出按钮由插件注入）。

做法：在 `top-bar.tsx` 把这些按钮收进一个 `⋯` 溢出菜单（保留导出与设置），
重建内核 UI 后装 dist；不改 cut 插件、不改 DSH。

做法：**保留「设置」与「导出」**，其余（复制、展开、分屏、历史）收进一个 `⋯` 溢出菜单；
菜单项顺序按使用频率，图标+文字，快捷键不变。样式沿用现有 `TOP_BTN`，
不引入新组件库、不改主题变量。

验收：顶栏只剩 2 个图标 + 1 个 `⋯`；`⋯` 里四项都可点且行为与原来一致；
窄窗口下不换行、不遮挡标签。

## 9.3 侧边栏底部账号条消失（①）排查记录（2026-12-10 01:50）

已核事实：
- 装好的客户端包 `client.js` 里**有** `no996-footer-button`（中文按 `\u` 转义存放，所以按中文 grep 找不到）；
- 打包的壳 `vendor/official-shell/ui/assets`（780 个文件）里**没有**这两个标记——说明这条是 **client 插件注入**的，不是壳内置；
- 所以"消失"不是资源丢了，而是**渲染条件没满足**：`EditingFooter` 里 `wide` 为真才显示文字与积分，
  `points === null` 时不显示数字；游客态/窄栏/面板宽度都可能让它看起来"整条没了"。

下一步（按顺序，不猜）：
1. 用 jsdom 探针直接渲染 `createEditingFooter`，断言在 `wide` 与 `rail` 两种形态下都输出
   `[data-no996-account-footer]` 与齿轮按钮（证明组件本身没坏）；
2. 再看面板传给它的 `wide` 从哪来（谁在缩窄时把整条藏了），把"藏整条"改成"缩成图标条"；
3. 顺手把②③（批量会话标识、底部角标错位）一起处理：角标应属于顶部那条，不该另起一行。

## 9.4 ④ 状态同步的接线结论（2026-12-10 02:00）

`settleWork` 已就位（`2596087`），但**没有可接的完成事件**：

- `startFilmChild()`（`src/batch/subagent-dispatch.mjs:109`）只返回派发结果，**不提供完成回调**；
- `subagents.startActivation` 的调用参数里没有 onDone；
- 服务里唯一的失败出口是创建时那一段的 `catch`（写 `needsAttention`）。

因此不发明新事件，改走**读时派生**（与"只有一份真相"一致）：

1. `service.read/list` 返回作品前，对有 `childId` 的作品查一次子会话的真实状态
   （Host 已知：该会话是否还在跑、是否产出了草稿/交付物）；
2. 仍在跑 → `making`；已停且有产出 → `checking`（或 `delivered`，按交付策略）；
   已停且无产出 → `needsAttention` 并带原因；
3. 派生结果与文档里存的状态不一致时，用 `settleWork` 落盘一次（幂等，不会来回跳）。

这样面板上的「制作中」会自动变成真实状态，且不需要新增事件通道、不需要改内核。

## 9. 红线

- 不改 DSH 本体；不迁移用户项目/会话内容（回填只读、可退）。
- 不新增跨源转发/端口桥；作品打开只走 `work/open`。
- 引用只存标识，路径由 Host 解析；解析失败即拒绝，不猜。
- 前端不得自行拼项目路径。

## 10. 已拍板的决定（2026-12-09）

1. **子作品 = 独立 tab**（可并排 A/B）。理由（从操作者第一感觉出发）：
   - 点"A 版"是"我要看它"，不是"我要丢掉现在这个"——替换 tab 会让人以为项目被切走了；
   - 批量的价值就是对比两版，并排是唯一能一眼比较的形态；
   - 它和"打开一个项目"是**同一种动作**，心智模型只有一套。
   约束：同一作品幂等（重复点=聚焦已有 tab）；tab 标题用作品名（`A 版 · 暖调`）；超过 3 个作品时，tab 栏折叠成一个「作品 ▾」切换器，避免 tab 无限膨胀。
2. 同步第一阶段：接受「未同步」角标，**不拦发送**。
3. 作品引用：**不允许跨项目**（解析只在当前项目作用域内）。
