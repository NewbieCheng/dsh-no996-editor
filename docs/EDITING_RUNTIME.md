<!-- doc
id: editing-runtime
reader: 验收用户与插件维护者
fact-source: package.json、index.js、src/editing-runtime、tests/editing-runtime-*.test.mjs
checked: 0.32.2
rot-if: Worker 进程池、Studio 上游、认证或版本变化
-->
# 原视频创作台的独立剪辑运行时（0.32.2 本地实验）

## 做了什么

保留原插件的视频创作台页面、项目、工具栏和交互，不新增「独立剪辑区 B」面板或侧栏入口。变化在原 Studio 的 HTTP 上游和会话 RPC 后端：本地实验构建默认启动独立官方 DSH Worker，从第一次打开原编辑页开始，页面、静态资源、项目、官方 RPC、SSE、WebSocket 都由 Worker 提供。A 仍只监听原来的对外端口并完成浏览器认证、注入与响应重写。

## 进程、数据和共享边界

- Worker 由官方 `dsh web` 启动，使用独立 `DSH_HOME`、`OPENFILM_HOME` 和用户目录。**项目不搬家。** 首次打开时，读取原 OpenFilm 的项目登记（含外部项目、分组、隐藏状态）、共享位置偏好及旧插件的项目标题和置顶，合并早期实验进程的项目登记。仅写入新配置区，不导入聊天、会话绑定、密钥或登录资料。升级完成后不重放旧清单。
- 新建项目按当前项目库设置落盘，而非跟随最近打开的外部项目。未指定项目库时沿用 OpenFilm 原默认位置；只有未接入桌面库的测试进程使用临时项目目录。
- 进程池由 `index.js` 创建。默认最多 2 个 Worker、空闲 60 秒回收；启动的 Worker 按 key 复用，当前原创作台这个 Host 会话绑定同一个 key。HTTP、RPC、SSE、WebSocket 和认证阶段持有活动租约，进行中的请求不会因空闲计时被回收。回收先移除桥和隧道缓存，再终止整个进程树。
- 默认数据根是 `~/no996-openfilm/editing-runtime`。桌面剪辑区按桌面 DSH 目录、OpenFilm 目录和剪辑区 key 生成稳定的 `profiles/<摘要>`，包含 `dsh-home`、`openfilm-home`、`home`。回收只换进程与认证，不换数据目录。可用 `NO996_EDITING_RUNTIME_ROOT`、`NO996_EDITING_RUNTIME_MAX_WORKERS`、`NO996_EDITING_RUNTIME_IDLE_MS` 调整。
- A 的 Studio 上游在实验模式替换为轻量隧道，不启动 A 自己那份重型 Studio；原插件工具注册、诊断和预览状态接口仍保留。浏览器不获得 Worker token、Cookie 或私有 origin。Worker 不可用返回错误，不回退 A 的会话服务。
- Worker 启动时清理继承的凭据和 `DSH_*`、`NO996_*`、`OPENFILM_*` 环境。A Host 创建仅回环的受控模型代理，每个 Worker 使用独立随机令牌和私有 profile 配置；代理只调用 A 的既有模型目录与 `ctx.llm`，不把 A 的密钥、Cookie 或登录资料复制给 Worker。支持流式文本/推理/工具调用与取消，Worker 模型不存在直接报错，不回退 A 的会话服务。
- 模型目录由 A 受认证目录接口唯一提供，Worker 内的 `editing-federated` 适配器禁用 Worker 自带默认 DeepSeek 列表，只发布 A 当前真实模型；每个模型对应稳定的不透明 key，选中后精确映射到 A 的同一 provider/model。A 插件新增、移除或替换模型会更新目录，未知或已移除的 key 被拒且不调用模型。
- 能力清单明确只联邦纯模型能力（models/messagesStream）；A 桌面插件附带的工具、斜杠命令、hooks 和 UI 没有联邦到 Worker，也不会伪造为可用。

## 分区原则与共享矩阵

核心原则：**只隔离进程与会话，其余默认共享**。隔离的目的是让剪辑会话不进入桌面工作区未分组，而不是再造一套软件。桌面端 DSH 插件开发技能（`dsh-plugin-backend` / `dsh-ui-extension`）的「独立进程分区」章节是通用规则出处，本节只记本插件的落地差异。

为什么不能只靠同进程预设隔离：会话存储、工作区分组、全局指令链（`$DSH_HOME/AGENTS.md`、`~/.agents/AGENTS.md`）、技能根与工具注册都是 Host 级共享，预设作用域切不断。独立进程后，Worker 的技能、环境、指令文件全部由其自身组合层决定，可按区自由配置，且不随桌面全局修改被动变化。

| 能力 | 落地方式 |
|---|---|
| 会话、索引、归属绑定 | 隔离。桌面侧栏在隔离模式只列文件夹，不投影桌面历史会话；工作区改名/归档/恢复接口对桌面旧绑定返回 409 |
| 全局指令 | 默认不共享。Worker 只读自身 `DSH_HOME/AGENTS.md` 与区内 `.agents`；桌面全局指令不再注入剪辑预设 |
| Skills | 区内自有子集（组合层声明）；桌面技能根不整目录复制。借用单个技能时逐个显式桥接 |
| 模型目录、凭据、思考强度 | 经模型代理共享。思考强度必须发布为 `{id, name}` 对象数组，裸字符串会被 Worker 内核在菜单/续聊阶段拒绝 |
| 项目库、素材、位置偏好 | 共享原路径，不搬家；首次升级仅导入登记与偏好 |
| 工具、MCP、hooks、UI | 不自动联邦，逐项验证后桥接 |

## 独立进程的代价（验收前须知）

- 冷启动约 5 秒、双进程内存；靠按需启动与空闲回收缓解，活动请求不回收。
- 插件更新需同步 Worker profile 的安装版本；出问题先查 Worker 实际加载的包。
- 目录契约形状错误可能在第二轮续聊才暴露（思考强度先例）；回归必须覆盖真实 Worker 的模型菜单选择、两轮提示与进程重启续聊。
- 内核回放硬性读取助手消息来源（`message.source.replayState`）；禁止手工写入无来源的 assistant 消息。模型目录返回思考强度后，菜单与续聊已在副本会话上验证恢复，真实模型待真机验收。

## 原生工作区归属与 Studio 适配

- **剪辑区的归属只有一份**：Worker B 的 `DSH_HOME` 里，每个 OpenFilm 剪辑项目对应一个 DSH 原生 Workspace（`workspaceRegistry`），规范路径按 realpath 对齐（Windows 8.3 短路径也会归一），标题、顺序、会话归属由 DSH 原生实体保存。插件不另建项目导航表。
- **新建项目 / 新建对话**：Worker 内仍由 OpenFilm Studio 创建工程目录与内容；侧栏快照请求时由适配层把 Studio 项目登记对账进原生工作区（幂等、重名同路径复用同一个工作区）。原生会话创建后 `cwd` 即项目目录；适配层把 B 自己的原生会话 `attachSession` 到对应原生工作区，因此新建对话后计数、层级与归属都来自 B 的原生数据。Studio 页面内发起的创建也会在下一次快照对账时进入同一归属。
- **A 的侧栏只是投影**：隔离模式下 A 的 `GET /api/no996-openfilm/editing-sessions` 不再读取 A 的 Studio 项目、绑定或会话存储，只经固定通道 `editing:workspaces` 向 B 取快照，返回的 `workspaceId` 是 B 原生工作区 id。B 或桥不可用时返回 503 `EDITING_WORKSPACE_UNAVAILABLE`，侧栏显示「剪辑工作区暂不可用」，绝不回退到 A 的旧列表或历史会话。
- **侧栏动作转发到 B**：会话置顶/重命名/归档/恢复、分叉与删除在 A 路由层转成 `chat:mutate` 交给 B 的原生网关；收藏/未读经 `editing:session-prefs` 交给 B 写入偏好；项目重命名/置顶经 `editing:project-prefs` 更新 B 的原生工作区标题与偏好；归档所有对话经 `editing:archive-all` 调用 B 原生工作区；删除项目经 `editing:delete-project` 在 B 内执行并注销对应原生工作区登记。不在 A 伪造成功；跨工作区移动对话这一轮未实现。
- **整理只补归属**：首次对账仅登记已有项目目录、挂载 B 已有原生会话到同目录工作区；不移动、不删除、不改写任何项目文件或会话日志。旧显示标题只作为首次创建原生工作区时的初始标题。Studio 的「从导航列表移除」（`offSidebar`）在 B 内注销对应原生 Workspace 登记（保留目录与日志）；重新显示时再用同一路径登记。桌面 A 的项目、绑定与会话始终不进入剪辑区。
- **Studio 项目库是适配层**：`studio.json`、`/api/projects`、影片页、素材/导出接口保持 OpenFilm 原有职责，为 Studio 自身的影片库、工具与页面服务；侧栏的导航/归属以原生工作区为准，每次快照把 Studio 的可见项目与原生工作区对账，不再各自维护一套导航。
- 侧栏在点击「新建项目」或「在此项目中新建对话」后短时多次刷新投影（1.2s / 3s / 6s），其余仍由焦点、可见性与空闲轮询刷新；不引入第二份缓存或乐观计数。

## 模型名、归档视图与会话/项目管理

- **模型只显示本名**：Worker 联邦模型和官方模型目录的展示 `name` 只取模型自身的最后一级名称，供应商/上级分组只用于内部路由 key；同名模型仍按 key 区分，不改实际调用路由。
- **归档默认隐藏**：隔离侧栏使用新的视图持久化键 `no996.openfilm.editingViewV2`；旧版本保存的 `archived:true` 不再生效。归档后的对话不再出现在默认列表；主动开启「显示已归档」时按原生显示为灰色行，不带「已归档 ·」文字前缀，可从行菜单恢复。
- **项目菜单**：重命名、在文件夹中显示、打开目录、复制目录、归档所有对话、从导航列表移除（保留目录）和删除项目。打开目录/在文件夹中显示使用 Worker 项目目录的系统文件管理器入口。归档所有对话在一次原生调用里完成，任一对话正在运行或等待输入时整批拒绝、不归档部分。
- **对话菜单**：收藏/取消收藏、置顶/取消置顶、重命名、标为未读/已读、分叉会话、复制会话 ID、归档/恢复、删除对话。收藏与未读是 Worker 私有偏好，重启保留；打开未读对话会清除未读标记。分叉沿用 DSH 原生 `fork`，成功后把新会话登记归属本项目的原生工作区；没有已完成回复时拒绝并提示不可分叉。
- **单按钮删除**：项目删除弹窗只有一个红色「删除」确认按钮；后端仍保留 `permanent` 兼容参数，但界面固定执行可恢复的回收站移动，并移除项目的工作区登记/绑定。删除某个对话先停用忙碌状态检查，再把 `DSH_HOME/sessions/<项目>/<sessionId>/` 与该会话的 `storages/session_projcache/sessions/<sessionId>.json` 精确移动到 `DSH_HOME/no996-openfilm/session-trash/<时间>-<sessionId>-<随机>/`，并解除原生工作区成员关系；项目文件、其他对话与设置不动，重启后已删除对话不会回来。当前 Worker 进程记录已删除会话墓碑，避免本地原生缓存把已移走的成员重新挂上。
- **503 根治**：归档/删除后 Studio 可能继续查询该会话的协作状态。Worker 的 `collaboration.getState/getBoard` 对 `OFFICIAL_CHAT_UNAVAILABLE` 返回合法的禁用状态（而非抛错），不产生 `OFFICIAL_CHAT_UNAVAILABLE`/`EDITING_WORKER_RPC_FAILED` 诊断日志；团队写操作仍走原有拒绝路径。真实 Worker 集成测试验证归档与全部归档后协作查询为禁用对象且 Worker 日志无该错误。

## 素材索引与上下文优化

- 每个项目在 Worker 私有的 `DSH_HOME/no996-openfilm/editing-assets/` 有一份轻量 JSON 索引；不放进用户项目目录，不复制媒体，不读取素材正文。
- 扫描只读目录项与 `stat`：相对路径、类型（video/audio/image/model/font/text/data/code/other）、字节数、修改时间；忽略 `.openfilm`（OpenFilm 内部缓存/历史/渲染产物）、`node_modules`、版本控制与构建产物、隐藏/临时文件，限制深度 8、文件数 1500，不跟随符号链接。默认 10 秒内复用同一项目索引，到期后重新扫描；索引不可写时只影响缓存持久化，不影响对话。
- 上下文只注入当前会话所属项目，每轮发送前刷新，进入原生会话已有的动态运行上下文通道（与模板、技能参考同级，不是用户正文、不写进历史、不跨项目）；最多约 1800 字符，只列相对路径与聚合大小，按视频/音频/图片/模型等设上限，代码/数据/其他文件只报数量，提示模型需要时再用文件工具按路径读取。绝对不把绝对路径、缓存文件或整棵目录树塞进提示词。
- 素材索引是「已有素材清单」而非语义检索或全文理解；需要画面/音频内容仍由现有对应工具按需读取。

## 未来复用（如新增音频区）

复用同一进程池、模型代理与项目根：新 key 生成新摘要根、区组合层声明本区预设/提示词/指令根/技能子集、会话只存区内、侧栏只投影本区会话或只列文件夹。不得把新分区注册进桌面原生会话绑定，也不得复制桌面全局指令根。

## 开关与回退

本地构建未设置 `NO996_OPENFILM_EDITING_RUNTIME` 时默认启用；设为 `off` 可恢复原进程内路径。`NODE_ENV=test` 默认不启用，测试需显式指定。申请发布前应重新确认默认值。

## 已验证的证据

- `tests/editing-runtime-session-isolation.test.mjs`：本地一次性 Worker 配置只指向回环 mock 模型。真实原插件 API 创建项目与原生会话，第一轮回复、停止后的第二轮恢复回复和原生会话文件只出现在 Worker 的 `DSH_HOME`；临时根清理，A 的会话目录和项目归属无对应新增。未接触真实模型或用户凭据。
- `tests/editing-runtime-upstream.test.mjs`：真实 Worker 经 A 原代理返回页面与静态文件，`official-rpc` 创建项目出现在 Worker 自有登记和项目目录，SSE 和 WebSocket 可达，错误隧道密钥被拒。
- `tests/editing-runtime-pool.test.mjs`：验证按需启动、回收和认证刷新；无桌面库的测试 Worker 使用一次性根目录。
- `tests/editing-runtime-project-import.test.mjs`：用临时旧库验证原地打开、备份恢复、外部项目、分组、标题、去重、排除旧会话与重启后新项目仍可见。
- `tests/editing-runtime-worker.test.mjs`、`route-bridge.test.mjs`：启动、清理、认证与桥接单测。
- `tests/editing-runtime-model-broker.test.mjs`：受控代理鉴权、Anthropic/SSE 流式转换、工具/系统内容反译、未知模型拒绝、请求大小限制、断流取消；真实官方 Worker 经代理完成两轮流式对话，历史恢复与落盘均在 Worker，A 密钥不进入 Worker，停止后代理端口关闭。新增真实目录测试：A 有两个提供商共三个模型，其中第三个来自 Worker 未安装的模拟第三方插件；Worker 菜单只列这三项，选择非默认第三方模型后两轮请求精确命中及恢复续聊；动态替换后旧 key 被拒。
- `tests/editing-routes.test.mjs` 隔离用例更新：侧栏只返回 B 的 `editing:workspaces` 投影（带原生 `workspaceId` 与会话），不读桌面项目/绑定/偏好；归档、重命名、置顶、删除转发到 B 固定通道；B 不可用返回 503 而不是回退桌面列表；工作区目标恒为未绑定。
- `tests/editing-runtime-workspaces.test.mjs`：素材索引单测（忽略缓存与依赖、只出相对路径、有界且按 TTL 刷新、超上限截断）；工作区适配层单测（重复快照复用同一原生工作区、会话只挂载一次、改名/置顶、收藏/未读、原生工作区归档全部、隐藏即注销登记）；真实官方 Worker + 本地 mock 模型集成测试：新项目获得原生 `workspaceId`，新建两个对话后计数为 2，另建项目不串会话；模型菜单展示本名 `Chosen`；收藏/未读写入并重启后保留；原生分叉会话归属本项目和删除后移入回收站、其他对话保留；全部归档后协作查询为禁用状态且诊断日志无 `OFFICIAL_CHAT_UNAVAILABLE`；重启 Worker 后同一项目仍是同一原生工作区与会话计数；模型输入含当前项目的 `<project-assets>` 相对素材清单且不含 `.openfilm` 缓存与绝对路径。`tests/editing-native-actions.test.mjs` 另测模型目录只显示本名、会话私有回收只移动目标文件和投影缓存。未调用真实模型或接触用户真实项目/会话。
- 未做真实桌面点击验收、真实外部模型调用或发布；不同厂商对 Anthropic 工具/流式协议的兼容性仍需真机验证。旧自制 B 数据不兼容且已清除。用户原有普通 DSH 项目、会话和素材没有被迁移或删除。
