<!-- doc
id: state
reader: 维护者和桌面验收人员
fact-source: package.json、CHANGELOG.md、最近一次构建与真机验收
checked: 0.27.0
rot-if: 源码版本、实装或发布证据变化
-->

# 当前状态

- **源码**：**0.26.5** 本地候选，固定 OpenFilm 0.5.2。剪辑区账号、齿轮与诊断同行，工作区恢复原 DSH 账号入口；诊断使用筛选和可展开的中文事件列表；后台策略可选、默认保留并减少轮询；隐藏 OpenFilm 官方模型连接，配音使用单一账号入口。独立宿主诊断、项目读取重试与请求相关耗时见[本轮升级计划](topics/studio-opening-runtime-stability-plan.md)。隔离 Chromium 模拟 iframe 失效和项目读取超时，验证左下角日志独立打开、同一编号关联浏览器与代理、重试不重复发送打开通知；通知补充候选移除底部技术红条，改顶部中文通知；隔离 Chromium 验过市场 503 提示、重复合并、自动消失及详情关联号。候选壳 108 个补丁重放检查通过，保留已有模板及封面改动。项目入口采用双栏和选择后确认，移除两个试验入口；设置账号卡复用视频创作台 SVG，游客灰、正式登录橙。已备份并将 0.26.2 本地候选包替换到 DSH 0.2.2-rc.5 的 desktop profile，安装文件哈希匹配，隔离启动探针通过；待用户完整重启并验收，未推送、未发布。0.26.0 保留内置实时舞台演示；功能边界看[架构](ARCHITECTURE.md)，版本沿革看[变更日志](../CHANGELOG.md)。
- **0.26.0 实时动效时间线候选（本地、未换装）**：内置 12 秒动效在普通剪辑时间线可拖动、裁切；隔离 Chromium 用独立测试音轨验证了播放、暂停、跳转和重开。经核验的字符剧场样本需显式同意本机运行，支持开头 3 秒；原头像缺失，用 TEST 占位，原样本无音频。已自动验证错误包拒绝、标题即时重绘和重开持久化，以及配独立测试音轨导出 2 秒 H.264 MP4。候选快照独立构建并校验、104 个补丁在干净固定版本重放检查通过；真实样本及渲染资源不随包分发。待原 DSH 桌面人工验收，不发布。
- **0.26.0 本机候选（上一份：独立舞台）**：已从本地 tarball 装入 `desktop`，旧开发链接移出原安装位置并保留作回滚；安装前已备份 profile。核对磁盘版本、Host/壳关键文件哈希及实际安装目录组装测试。未重启桌面，未人工验收，未发布。
- **正式包**：本轮查询 npm 官方源的 `latest` 为 0.25.3；0.25.4、0.25.5 均未发布。离线素材包和视觉包本轮未改版。安装时以 npm 官方源为准，见[发布手册](playbooks/publish.md)。
- **本机记录**：0.25.2 市场积分解锁后端曾部署并换装本机；免费模板不要求登录，有标价时以后端实时判断为准，同一账号不重复扣分。真实付费扣分尚待有授权的运营验收。
- **Auto 上下文**：后端 `b18c607` 在测试和正式运行同一二进制；生产 Auto 已配置的可用主备线路下限为 1,000,000 tokens。客户端显示后端目录值，未知时不显示 128K。
- **本批 Motion 导入**：公开 MotionGit 与原生 No996 走共享入口；正式环境未接入发布方授权导出，受保护的个人下载包不会转换。结构导入与路径修复的本地包已在 Windows 用「字符剧场」确认出画。新一轮视频时钟、镜头音频、独立背景音乐和字幕轨已通过源码测试与合成样本验证，尚未本机换装、未发布；原桌面选字、拖拽、播放及导出仍待验收。

- **0.25.4 本地验证**：三个真实整包均通过读取、配方归一化和入库：字符剧场 10 场景／226 槽、突破边界 9／297、卡通解说 15／584。隔离 Chromium 用字符剧场验证了取消不入库、混合批次错误隔离、默认建片、宽窄屏布局、滚动分页和末页槽位替换建片；未换装桌面插件。

## 0.25.6 本机试装

- [实施计划](topics/video-studio-upgrade-plan.md)对应的 0.25.6 本地包已安装至 `desktop`（DSH 0.2.2-rc.5），管理器返回需要重启；未确认新进程加载、未发布。包 SHA-256：`698F2CEFC42FE33E382258EC29D0F68B9976464362A5E5EAEBC71E1C41424ED6`。安装后验过 Host／Client 关键文件与 347 个壳文件；备份标识 `desktop-before-0256-20261206-145437466`。
- `npm run check`：1007 项通过、0 失败、3 跳过；101 个补丁在固定版干净源码重放成功。隔离 Chromium 使用已构建 Client 验证能力设置、提示词保存、原生目录图标、无独占顶条及故障时切回嵌入模式。三个历史真实配方的 226／297／584 槽均复验默认建片、结构摘要和末槽分页。
- 清理了旧品牌扫描、无调用的返回跟踪和模板 `AGENTS.md` 写入器，以及两份可重建 Node 编译缓存。旧回滚包、验收夹具、用户影片／模板／对话未动。仅支持本地纯 Markdown 技能，联网来源和服务凭据未开放。

### 0.25.6 本地修订：导航与启动

- 合入本轮设置和本地运行时模板等工作区改动。嵌入壳首帧默认不绘制第二套导航；DSH 侧栏不等会话接口就接管，短暂重挂不切回。沉浸、手动回退及父窗口来源校验保留。聊天恢复／离线时显示等待原因，不自动发送草稿。
- 修订包已换装（仍为 0.25.6），SHA-256 `87C1682A7F76A0B6ED3E65BD1429C907798DE0B476F6E89B6D54428AFEC7F11C`；备份 `desktop-before-0256-handoff-20261206-172526831`。全量 1039 项通过、3 跳过，101 补丁干净重放，347 个已安装壳文件校验，解包与实际安装目录均通过隔离启动测试。未发布；原桌面仍须重启验收。

### 0.25.6 本地候选：新建／打开项目

- 「打开已有项目」可直接选已登记项目；本地文件夹入口只打开已有影片，不在普通文件夹新建。GitHub 改为明确的「导入项目副本」；网络或无效状态会显示失败，不假装已跳转。GitHub 不等于模板市场，`.motion` 仍从「我的模板」导入。
- 查阅当日 Studio 诊断，没有定位到这次点击对应的记录。上游公开文档里列有 `openfilm-intro` / `one-prompt`，本机请求对应 GitHub 地址返回 404，不作为已可用模板推荐。隔离浏览器以临时数据验证已登记项目、文件夹和 GitHub 失败／重试成功流；未验收真实远程下载或原桌面。

## 待验收

1. 退出含托盘的旧进程并重启。确认「视频创作台」设置下可切嵌入／沉浸；嵌入时前进／后退靠左且无独占顶条，工作区图标仍为原生。复验搜索、右边缘浮层、新建入口和主题切换。用临时项目验 `/` 选本地技能，检查项目提示词和 Agent 导出确认/取消；人工导出不受 AI 开关影响。
2. 在原桌面用「字符剧场」（10 场景、226 槽）验证批量确认、取消不入库、默认建片和播放；展开高级设置检查双列／窄屏单列、分页滚动及后段槽位独立替换。混入损坏包和受保护包时检查失败提示及其余文件是否成功入库。
3. 有正式 MotionGit 导出接口及获准转换的个人下载样本后，再启用受保护导入；拒绝、超时与无副作用须一起验证。仅有解密脚本或 mock 不算实装通过。
4. 发布候选在真实桌面复核模型档位、识图、模板市场积分与冷启动；未验平台和未部署环境不记作通过。





## 0.27.0 进行中（2026-12-08 19:20）

- **G0-A 证据（源码级）**：DSH 基础层已挂 `dsh-subagent-spawn-in-process`（`providerName: spawn`，`capabilities.agentPreset: true`、`inheritsParentContext: false`、`prepareContinuable()` 返回空种子）与 `dsh-tool-subagent`；剪辑预设不带派发工具，所以模型无自主派发权，Host 插件直接用 `ctx.get('subagents')` 派发即可。**不需要安装任何组件或改 profile。**
- **G0-B 核心实测通过**：`scripts/multi-work-probe.mjs` 在临时 `OPENFILM_HOME` 起真实 Studio，`POST /projects/:id/films/open {folder:'parts/work-a'}` 返回独立项目 id；各自读回自己的影片；标准编辑路由改 A 后 B 的 rev 不变；项目列表前后都只有主工程；主 `film.html` 字节不变；每个作品的 exports 路由 200。依据是上游 `listProjects()` 的 `outerProject()` 过滤——part 影片本来就不进列表。
- **未完成**：part 影片的真实渲染导出（本仓 `ffmpeg-static` 无二进制、页面渲染需浏览器，只能在真实桌面验）；G0-A 运行时（需插件加载后真派发）；媒体路径写法（part 的媒体相对外层工程）。
- **新代码**：`src/batch/` 下 `subagent-dispatch`（派发/续发）、`batch-document`（状态机与校验）、`batch-store`（storageDomain 持久化）、`film-target`（part 路径与 `../../` 重写）、`studio-port`（读影片 / 写 part / 开 part）、`service`（一条请求 → 多作品：建 part、开工程、派子会话、逐条落状态）；配套 44 个契约测试全绿。
- **已接进 Host**：`/api/no996-openfilm/batch`（仅本窗口 POST，admit + browserPeer 同其他面板路由），支持 `capability/start/read/binding/list`；服务惰性创建（`storageDomain` + `subagents` + Studio HTTP），释放时关闭；浏览器只能传 ids、指令、策略，不能传路径/预设/工作目录。配套 batch + UI 测试共 62 个全绿。
- **制片进度面板**：`src/ui/batch-panel.mjs`，由剪辑对话框内部渲染（不再是独立 overlay 座位）；无批次时不渲染；胶囊显示「制片 2/3」，有异常带叹号；弹层列出各作品状态与原因、逐条可「打开」。只读（只调 `list`），不在浏览器开批。
- **后台保留三档已完成**：`background-policy.mjs` 改为 `{mode: keep|auto|leave, minutes}`，旧 `keep`/`release` 值自动兼容（`release` 读作 `leave`）；设置页改为两段选择器 + 分钟档；面板保活加自动释放计时器（仅关页面，不停 Host、不影响导出）。
- **左下角菜单已改**：剪辑工具设置（滑杆）→ 视频创作台设置（场记板）→ 刷新剪辑台（圆箭头，页面动作）→ DSH 设置（齿轮），每项带图标与一句用途说明；诊断日志仍独立。
- **模型入口已接**：`no996_batch`（`src/tools/batch-tool.mjs`）作为项目工具注册，`action=plan` 只出方案、`action=start` 才建作品并派子会话；受项目绑定与 `capabilities.wrap` 约束，只传名字/要求/策略，不传路径；剪辑提示词已补「一次请求多条影片」的引导。
- **制片芯片改住在剪辑台表面上**：不再占 `shell.overlay` 的第二个座位，而是由剪辑对话框自己渲染（`insetTop` 在沉浸模式让出 Windows 标题栏 40px）。旧实现是 `position:fixed` + `z-index:38`，会被沉浸对话框（z 1000）盖住，沉浸模式下根本看不见——已修。嵌入模式贴 seat 右上；工作区模式不渲染。
- **可打开作品**：路由新增 `action=open`（未就绪返回 409 `BATCH_WORK_NOT_READY`），弹层每条带「打开」，由页面侧 `areaBus.navigate(partProjectId)` 进入该作品。
- **左对话基础已开**：`dsh-session-store` 新增子会话绑定（`setChildSession`／`childOf`，与普通会话互不干扰）；`dsh-native-agent-service` 新增 `bindChildSession`，`ensure()` 遇到子会话走子会话分支（不创建、不复用普通 Session），`follow` 改用 `{kind:'subagent', parentSessionId, childSessionId, mode:'continuable'}`，`send` 改走 `subagents.prompt`。存储层测试 5 个全绿、原生服务 18 个全绿。
- **子会话行为已验证**：`tests/native-child-session.test.mjs`（2 个）用 fake `subagents` 证明——发消息只走 `subagents.prompt`（childSessionId + queue），订阅用 subagent 地址，停止走 `subagents.interrupt` 且立即结算，全程不创建/不提示/不取消普通 Session；无 parent 的绑定被拒。存储层 5 个、原生服务 15 个全绿；全量测试仅 docs 产物过期，已重新生成。
- **子会话已绑定到作品**：批次为每条作品算稳定的 `conversation`（`work-<workId>`），派完子会话后调 `bindChild`，Host 侧接到 `dsh-native-agent-service.bindChildSession`；绑定失败只打 `chatUnbound: true`，**已开始的影片不丢**。`binding()`／`action=open` 都会带回 `conversation`。批次相关测试 46 个全绿。
- **左栏联通路径已查清（下一步照做）**：页面左栏由 `chat:navigation` 供给（`src/official/official-chat-rpc.mjs:76`，读 official chat store 的 `{sessions,last}`），选中对话靠页面侧 `conversations.open(projectId, conversation)`。所以不必改 OpenFilm 页面：绑定时往该 part 工程的聊天存储写一行 `{id: conversation, title: 作品名}` 并把 `last` 指向它，左栏就会列出并选中这条子对话。剩下一半是 `chat:load`／历史：子会话取历史要与 `follow` 一样用 subagent 地址（`sessionController.projections` 不能拿子 sessionId），否则列表有了但历史为空。
- **实现规格已写进计划**：`docs/topics/0.27.0-studio-upgrade-plan.md` §7——联动的三条必同时成立的条件（对话行、part 工程对 `inspect` 可见、历史用 subagent 地址取）及验收步骤；任何一条不成立时只开作品、不谎称左栏已切。
- **关键发现（阻塞点）**：`verifyOfficialProject` 要求 id 出现在 Studio `/api/projects`，而 part 工程被 `outerProject()` 排除在该列表外，所以对 part 工程调 `chat:navigation` 会直接 “Project unavailable”——**只写对话行没用，页面左栏根本不会为它加载**。两条出路已写进计划 §7.2.1：A（推荐，Host 对“自己造出的 part 工程”开白名单，不改 pin）与 B（左栏停在主工程，只切右侧影片）。
- **方案 A 已落窄口径实现**：新增 `src/official/work-conversation.mjs`（`workConversationId` / `ensureWorkConversation` / `createChatProjectState`）。`createStudioBatchPort` 加 `onPart` 回传（控制器记入 `partProjects`），**只给 chat 路由**换成带 part 白名单的 `state`，`verifyOfficialProject` 与编辑会话/删除/归档的全局语义未动；`bindChild` 成功后写对话行并把 `last` 指向它。新测试 5 个、相关合计 41 个全绿。
- **又一处隐形天花板已拧开**：除了 `inspect`，聊天存储自己的 `requireVerifiedProject` 也会拒 part 工程（`OFFICIAL_CHAT_UNVERIFIED`）。已只在 `openOfficialChatStore` 的验证器上开同一份 `partProjects` 白名单，其余全局语义未动。
- **发现（决定下一步）**：`chat:load` 返回的是聊天存储自己记的 turns（页面 `chat:save-turn` 写入），**不是从 DSH 投影来的**；子会话由 Host 创建、页面从未存过 turns，所以现在左栏能看到「影片 B」但进去是空的。补法已写进计划 §7.4：用 subagent 地址读子会话事件，映射成 `{turn:{sessionId},items}` 逐条 `saveTurn`，只补一次、失败不影响影片。
- **下一步**：实现 §7.4 的历史水化（左栏现在能看到「影片 B」但打开是空的）；然后重新打包安装。
- **第二批已开工（P0）**：`src/native/work-mode.mjs` 增第五种模式 `batch`（批量制片），相位映射 `batch → chat`（先谈方案/剧本，不先出片），其余四种模式行为不变；提示词写入固定顺序「问片数 → 给分配 → 每条一份剧本 → 确认后才开工」。测试 3 个全绿。
- **第二批计划最终版**：`docs/topics/0.27.0-script-panels-plan.md`（进度入口移到输入框、剧本先行、公告写死只中文并加三处入口、设置重写六栏、性能面板改自动采集）。
- **第二批剩余**：上游补丁部分（模式菜单第 5 项、输入框进度胶囊/面板、右侧文件面板、公告面板与入口）、`script.v1` 渲染器、设置重写；完成后需重新打包安装。
- **第二批已开工（P1 前半）**：新增 `src/film/script-doc.mjs`（`script.v1` 校验 + `toMarkdown`/`toHtml`/`renderScript`，纯数据渲染、逐字节可复现；媒体只能是项目内相对路径；HTML 全量转义），配 7 个测试全绿。剧本落盘路径 `scripts/<workId>.script.json|.md|.html` 已定。
- **公告数据已本地化**：新增 `（已删除的公告模块）`——静态条目表（只中文）、固定 HTML 渲染、0.27.0 首条列四项功能（批量模式/剧本面板/进度面板/设置重写），配 3 个测试全绿；下一步接 RPC 与页面面板。
- **上游检出已就位**：`npm run upstream:fetch` 拉好 `.upstream/openfilm` @ `8ab695b`，可开始改 `packages/openfilm/studio/ui/src`（模式菜单第 5 项、输入框进度面板、右侧文件面板、公告面板），改完 `git diff` → `patch.diff` → `patches:split`。
- **补丁重放方式（重要）**：108 个补丁是「每个源文件一份完整 diff」，**不能逐个 `git apply`**（会大面积失败）；正确做法是一次应用合并的 `vendor/official-shell/patch.diff`，改完 `git add -A && git diff --cached > patch.diff`，再 `npm run patches:split` + `patches:check`（已验证 108 个一致）。
- **模式菜单第 5 项已写入上游源**：`local-agent-run.ts` 的 `WorkMode` 加 `batch`、`WorkModePill.tsx` 增「批量制片」项（设计后、执行前）、zh-CN/en-US/ja/ko/es 五份文案齐；壳已重建并换入 `vendor/official-shell`（新 dist 里能 grep 到「批量制片」，补丁 108 个一致，`upstream:status` 无问题）。
- **壳的构建流程（已验证）**：①`.upstream/openfilm` 里 `pnpm install --frozen-lockfile`；②`pnpm --filter @openfilm/desktop build:shell`；③`node scripts/build-official-shell.mjs .upstream/openfilm --output .dev/<tmp>`（它会重算 manifest 与文件清单，不能输出到已存在的目录）；④把旧 `vendor/official-shell` 改名备份、把新目录换进去。缺一步界面就不会变。
- **进度入口已进页面（第 ② 项完成）**：上游 `WorkModePill.tsx` 内新增 `BatchProgressPill`（合并进既有文件，因为补丁不允许新增源文件），挂在输入框那排 `ContextUsage` 之后；无批次不渲染，有批次显示 `n/总数` + 细进度条，异常变色带 `!`，点开是逐条状态面板（每行「打开」→ `action=open` 后跳 `/projects/<partId>`）；每 10 秒刷新。旧的外壳右上角芯片已从 `studio-entry.js` 移除，避免两个入口打架。壳已重建并换入 vendor（dist 里能 grep 到「制片进度」）。
- **公告已本地写死（第 ⑤ 项主体）**：上游 `packages/openfilm/studio/ui/src/lib/whats-new.ts` 的 `RELEASE` 整段换成我们自己的四条中文（批量模式/剧本面板/进度面板/设置重写，版本号 0.27.0），五种语言共用同一份中文；`WhatsNew.tsx` 增加本地门：`localStorage['no996.whats-new.seen'] !== RELEASE.version` 就弹出，关闭时写入——只看本地，不再依赖内核版本比较，也没有任何远端公告接口。
- **补丁新增文件的正确流程（踩坑记录）**：给上游“既有文件”加改动要同时三处登记——`scripts/build-official-shell.mjs` 的 `PATCHED` 允许表、`vendor/official-shell/manifest.json` 的 `patch.files`、再 `patches:split`；漏一处就会被 `unexpected local changes` 拒绝。现为 **109 个补丁**，`patches:check` 与 `upstream:status` 均通过。
- **性能采集内核已就位（第 ⑦ 项数据层）**：新增 `src/host/perf-metrics.mjs`——四个环形缓冲（进入耗时／页面重建+原因计数／导出耗时／常驻成本），中位数与最差值、脏数据丢弃不抛错、异常只给「点一个红点」的布尔量（进入 > 中位数 2 倍、导出 > 2 倍、常驻回调 > 240/秒），永不弹窗；配 5 个测试全绿。
- **公告单一来源已收敛**：Host 侧的公告数据模块与配套测试已删除——公告内容只在页面补丁里（`whats-new.ts` + `WhatsNew.tsx`），避免两份数据各说各话。
- **下一步**：公告两处入口（左下角菜单、设置通用页一行）→ 右侧文件面板 → 设置六栏重写并接性能数据 → `npm run check` → 重打包 → remove/add 安装。
- **性能路由已注册（第 ⑦ 项接口）**： 与 batch 路由并列， 在控制器里创建；目前**还没有打点调用**，快照里是空序列——下一步在面板挂载/重建/导出处补 （客户端需加一个写入口或改由 Host 计时，二选一，需先定）。
- **设置页新增「性能」分栏**：`settings-section.mjs` 在「外观」后插入 `performance` 页，打开该页才取一次快照（不轮询、读不到就空着）；四行：进入耗时、页面重建（次数+原因）、导出耗时、常驻成本，`slow.*` 只落徽标不弹窗。13 个设置测试 + 3 个 perf 路由测试全绿。
- **本机已装新版 0.27.0（2026-12-08 22:0x，第二批中间态）**：`remove` + `add` 重装，已核对包含——五模式与五语言文案、输入框 `n/总数` 进度胶囊与面板、公告写死+首次弹出、性能采集内核与 `/api/no996-openfilm/perf` 路由、设置页「性能」分栏、批量/剧本/子会话后端；vendor 壳中可 grep 到「批量制片」，`no996-theme.css` 在位。**需整应用重启**。
- **仍未完成（重启后会看到缺口）**：设置六栏还差「品牌与 Logo」独立与账号置顶；公告两处手动入口；右侧文件面板；性能页暂无样本（未打点）。`settings-section.mjs` 在「外观」后插入 `performance` 页，打开该页才 `fetch /api/no996-openfilm/perf` 取一次快照（不轮询、读不到就空着不弹错）；四行：进入剪辑台（最近/中位数/最慢+样本）、页面重建（次数+原因分布）、导出耗时、常驻成本，`slow.*` 只落成徽标（偏慢/偏高），不弹窗。13 个设置测试 + 3 个 perf 路由测试全绿，客户端包已重建。
- **全量检查通过**：`npm run check` 退出码 0（lint 505 文件 0 问题、测试全绿、模板/品牌/包体/文档/补丁 109 个全部一致），日志在 `.dev/check-0270.log`。这是打包安装前必须全绿的那道闸，现在已成立。
- **公告替换后有两处旧断言跟着改**：`tests/shell-source-migrations.test.mjs` 原先断言的是旧公告文案（0.24.0/英文条目），已改为断言「批量制片模式：」等新条目——壳里仍必须打得到公告内容（9 个测试全绿）。
- **性能路由已注册**：`/api/no996-openfilm/perf`（只读 `snapshot`）与 batch 路由并列，控制器里已 `createPerfMetrics()`；但**尚无打点调用**，快照目前是空序列——下一步决定计时放客户端（需要写入口）还是 Host 计时，再补 `recordEnter/recordRebuild/recordExport`。
- **导出计时的归属已定**：导出在 OpenFilm 内核里跑，Host 只做代理，**无法可靠测到真实完成时刻**（代理层看到的是分片请求）。所以 `export` 样本应由页面在导出 Promise 收尾处上报，而不是 Host 猜；这需要再加一处上游补丁。**不要**在代理层用“最后一个分片”冒充完成时间。
- **重建计数的正确做法已定**：以 iframe 的 `load` 次数为准（`onPanelLoaded` 已有），**第一次不算重建**；每次重挂前由触发方写入原因（手动刷新→`manual-refresh`，切沉浸/嵌入→`mode-switch`，切项目→`project-switch`，崩溃恢复→`crash-recovery`，版本更新→`version-update`），加载完成时连同原因上报；拿不到原因就上报 `unknown` 而不是编一个。
- **本机已装 0.27.0（含 enter 计时）**：`remove` + `add` 重装完成，安装目录里 `src/studio/studio-entry.js` 与 `studio-panel.mjs` 均含 `onPanelLoaded` 钩子；**需整应用重启**。重启后「设置 → 性能 → 进入剪辑台」应出现真实毫秒数，其余三行仍为 0（rebuild/export/resident 未接）。
- **三类待接样本的锚点（下一步照做）**：`rebuild` —— iframe 重挂时上报，原因取 `mode-switch|project-switch|manual-refresh|crash-recovery|version-update`（`studio-panel` 的 iframe `key`/`src` 变化即重挂）；`export` —— Host 导出路由 Promise 完成后上报，耗时含排队；`resident` —— 仅在 `shown === true` 时每 30 秒一次，指标可先只用 `callbacksPerSecond`，内存无法可靠取得时**宁可不报，不要编造**。
- **「进入剪辑台」已开始采集（⑦ 第一个真实数字）**：`studio-panel.mjs` 的 iframe `onLoad` 里新增 `props.onPanelLoaded?.()`；`studio-entry.js` 在 `shown=true` 时记起点、加载完成时算差并发 `sample(enter)`。测量失败被静默吞掉，绝不影响面板。客户端包已重建（build=0），相关测试 20 个全绿。剩余三类样本（rebuild/export/resident）未接。
- **性能写入口已开（受控）**：`/api/no996-openfilm/perf` 现在接受 `action:'sample'`，只认 `kind` 为 `enter|rebuild|export|resident`，样本只带毫秒数、原因标签（≤40 字）与两个数字，`kind`/数值不合法一律 400 `PERF_SAMPLE` 且不落库；页面与会话数据不经过这里。perf 路由测试 4 个全绿。**下一步**：在 `studio-entry.js` 面板挂载/重建处调用（重建原因用 `mode-switch|project-switch|manual-refresh|crash-recovery|version-update`），Host 侧在 Studio 启动与导出完成处调用 `enter`/`export`。
- **续做用的精确定位（省得重新找）**：设置分栏在 `src/ui/settings-section.mjs` 的 `TABS` 数组 + 每栏 `panel('<id>', h(Card, …))`；性能栏已用 `fetch('/api/no996-openfilm/perf', {body:{action:'snapshot'}})`；公告事件名 `WHATS_NEW_EVENT`、页面入口 `WhatsNew.tsx`、数据 `whats-new.ts` 的 `RELEASE`（版本 `0.27.0`，写入 `localStorage['no996.whats-new.seen']`）；剧本 API `src/film/script-doc.mjs` 的 `toHtml/toMarkdown/renderScript/scriptPaths`；批量路由动作 `capability|start|read|binding|list|open`；模式枚举在 `src/native/work-mode.mjs` 与上游 `WorkModePill.tsx`（新组件必须合并进既有文件，补丁不接受新增源文件）。
- **接续清单（给下一轮，按顺序做，勿跳）**：  1. 性能数据接入：新建 `src/studio/studio-controller/routes/perf.mjs`（照 `routes/batch.mjs` 的 admit + browserPeer 写法，POST 只读动作 `snapshot`），控制器里与 batch 路由并列 `trackRoute`；`studio-entry.js` 在面板挂载/重建/导出处调用 `perf.recordEnter/recordRebuild/recordExport/recordResident`，重建原因按 `mode-switch|project-switch|manual-refresh|crash-recovery|version-update` 传。
  2. 设置六栏：改写 `src/ui/settings-section.mjs`（通用/性能/品牌与Logo/技能与提示词/模型与组件/高级与诊断 + 顶部账号），性能页只在打开时读 `perf snapshot`，红点按 `slow.*`；旧键 `no996.background` 等读取兼容。
  3. 公告两处入口：上游页面加一个 `WHATS_NEW_EVENT` 的触发入口（设置通用页一行），左下角菜单项通过 iframe postMessage 转成同一事件；两处都只开面板，不改内容。
  4. 右侧文件面板：仅 `scripts/*.script.json|.md`，HTML 用 `script-doc.toHtml` 的产物，引用到输入框只塞 id。
  5. 交付：`npm run check` → `npm run build` → `pack-tgz --slim` → `remove` + `add`（同版本必须）→ 记录备份路径并告知重启验收。
- **用户新提两项（待做）**：① 0.27.0 要写进「更新公告」面板——内容来自 `packages/openfilm/studio/ui/src/lib/whats-new.ts`，只能走补丁重放（`npm run upstream:fetch` → 改源文件 → `patches:split`）；② 批量制片要像「完成后自动导出」那样可开关（推荐放输入框下方选项区，不塞进工作模式菜单）。
- **事实：本机从未创建过批次**（`~/.dsh/storages/no996_batch` 不存在），所以右侧从未出现过「制片」胶囊——不是按钮丢了，是没有内容可显示。
- **本地安装**：已装 **0.27.0**（含 batch/、work-conversation、batch-panel、后台三档、左下角菜单）；旧版 0.26.5 备份在 `~/.dsh/profiles/desktop/.backup-0270`，**需整应用重启**。同版本重装必须先 `remove` 再 `add`，否则 pnpm 复用旧缓存。

## 发布与交付状态（2026-12-08 01:40）

- **0.27.0**：本地开发版本（批量制片、制片芯片、后台三档、左下角菜单）；构建完成、**未发布 npm、未推送**，仅用于本机验收。已打包 `--slim` 并装入本机 `desktop` profile（0.26.5 → 0.27.0），旧版备分在 `~/.dsh/profiles/desktop/.backup-0270`；**需整应用重启**才能加载。
- **0.26.5**：市场卡片/列表双视图，换装新壳，108 补丁可干净重放，`npm run check` 通过；已推 GitHub（`63f58bd`），**未发 npm**。
- **0.26.4**：下载带账号令牌、401 提示登录，已 `npm publish`，仍在 npm 审核队列（registry `latest` 仍为 0.25.6）。
- **生产**：213 套模板全部免费、下载需登录并按账号限次（30/小时、200/天）；213 张封面重做；门户 `/video-templates` 改为瀑布流比例卡片。
- 验收命令、证据与回滚路径：[NO996-Motion-213-验收与回滚](../NO996-Motion-213-验收与回滚.md)。
