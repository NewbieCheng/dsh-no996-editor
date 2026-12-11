<!-- doc
id: state
reader: 维护者和桌面验收人员
fact-source: package.json、CHANGELOG.md、最近一次构建与真机验收
checked: 0.28.0
rot-if: 源码版本、实装或发布证据变化
-->
# 0.28 交付状态（最新，**0.28.0** 本地候选）

- **发布候选 V4（12-11）**：编辑器依赖改指内核 `0.5.5-no996.3`（在原 `0.5.5-no996.2` 装机副本上只升版本号，UI 与已发布版逐文件一致，仅多一条 SenseVoice 本地模型目录）。工作区重新构建及全量检查 exit 0：1269 通过、4 跳过、0 失败。已打包待发布：编辑器 24.77 MiB（SHA-256 `25B5DB5E5AE0280C753952DCE57382BFA7877D875367248257EBD24196941F49`）、内核 35.48 MiB（SHA-256 `1281008650817355D98575CA08EAD4CE46C664B4C507894D7F1F882F88C51320`）。离线素材 0.1.0 与视觉模型 0.2.0 的本地内容与已发布包逐文件相同，没有新内容可发。**尚未发布**；推送脚本在 `.dev/publish-ready/publish.ps1`，需 `-Confirm publish` 且使用 Windows `NPM_TOKEN`（`~/.npmrc` 里那条已被 registry 拒绝）。
- **剪辑后台重启修复（12-11）**：后台请求及 iframe 启动无响应提示统一为 45 秒；重启时显示遮罩，阻止重复请求，确认成功才重载剪辑页，失败保留当前页并显示原因。Host 分阶段记录；超时不强杀进行中的关闭。全量检查 1269 通过、4 跳过、0 失败。已备份并替换本机 desktop 包，回退目录 `~/.dsh/profile-backups/desktop-no996-agent-20261211-222316-a59fe04f`；尚未重启或在原桌面验收。

### 制片 Agent V2：当前验收和未决问题

| 工单 | 已验结果 | 尚缺证据 / 执行者 |
|---|---|---|
| P0a · 剪辑/导出路由 | 固定版 0.5.5 临时项目已编辑、读回新 revision，并读取导出状态；导出确认闸门通过自动测试 | **桌面验收**：用临时项目做一次小改并回读、手动确认一次实际导出；路由探针没有渲染视频 |
| P0b · 权限切换 | 原生会话恢复、实时预设判定、权限通知不隐藏项目工具已通过组件测试；历史日志不足以归因于权限切换 | **桌面验收**：从面板和原生打开同一临时会话，在同一制片模式下切换受支持权限并重试项目读操作；若工具消失，只记录顺序、会话是否相同及工具是否在场 |
| P1 · 工具隔离与来源 | 固定版注册表探针覆盖作用域、同名替换、Agent 替换及派发前撤销 | **宿主阻塞**：没有注册者身份；不同插件可注册同一个定义对象，身份不可用作来源证明。PTC 尚未证明兼容，原型未挂载，无开关可供桌面验收 |
| P2 · 设置与诊断 | 只读第三方卡片、总览跳转和焦点通过 React 模拟；显示不可配置，并分别标明「不能验证工具注册来源」与「隐藏技能目录不能限制显式调用」；不将静态目录称为实测 | **桌面验收**：查看总览跳转、卡片和插件详情入口。逐项授权、保存撤销、两入口生效及已配置工具诊断仍依赖 P1，当前包不提供 |
| P3 · Auto 与上下文 | 明确问答、分镜、单片制作首步选档；不新增分类模型调用，手动模式和导出闸门不变。同一问答和同一工具集对照，固定版组装提示少超过 1000 字符 | **新增自动验证**：缺素材、声音/视觉/模板、实时舞台在相同初始阶段下，与禁用新意图提示的基线逐项对比，实际组装的首步 schema 和系统提示保持一致；工作区已补明确素材列表、模板搜索、配乐降低、口播转写、人像抠像的冷启动选档：固定版注册表测试验证首步可用工具与基线手动纠偏后的请求一致。固定版请求装配配脚本模型的同回合对照也通过：5 个专用任务从 3 次装配降为 2 次，省掉真实模式工具的纠偏步骤；工具结果与其余请求完全匹配。问答均 1 次且 schema 相同。面板独立验证每次提交仅调用一次 Session Controller，并不等于模型只请求一次。含糊请求仍走原路径；压力、耗时及真实桌面交互未量。**桌面验收**：看明确问答、分镜和单片制作能否直接进入对应任务。尚未测出真实 token、延迟或总负载收益 |
| S · 外部技能隔离 | 固定版探针证明限制 `skill` 可隐藏目录，但显式 `/技能名` 仍走独立加载并注入正文；按计划保持不可配置 | **宿主阻塞**：需要同一会话策略同时约束目录和所有加载入口，不能通过隐藏菜单代替。无需测试不存在的开关 |

**当前问题：DSH 0.2.2-rc.5 无法提供 No996 所需的第三方准入保证。** 继续使用当前宿主时，维持原始全局可见性并明确提示；要开放真正的工具选择和技能隔离，需要可验证的工具注册来源及可覆盖目录/加载的会话级策略。此阻塞不妨碍 No996 自有工具与提示词减量；两者不要合并为同一个性能结论。

**V3 方向**：只保留原 `openfilm-video-editing`，工作区显示名已缩短为「视频剪辑」。实机 Inspect 显示全局官方 `tool-skill` 为 inactive；固定版 Web App 将该加载器移到预设。测试候选用真实 Cordis scope 和 Agent waterfall 验证：内置目录、模型加载与原生显式调用可通过私有目录实现，不串到普通会话；但只要外层另挂全局加载监听，真实 waterfall 仍会注入外部技能。面板的 DSH 内置与 OpenFilm 显式选择分别解析，同名不会混用，OpenFilm 项目技能仍需用户选择并在发送时复核项目和启用状态。候选未合入正式预设。见[剩余计划 V3](topics/production-agent-efficiency-plan.md)。

**复核结果**：前一份 desktop 候选已核对安装哈希，固定版临时项目与两个 React 探针通过。V3 工作区重新构建及全量检查 exit 0（1274 通过、4 条可选测试跳过：真实角色剧场样本 2 条、OpenFilm 源码示例 1 条、真实 FFmpeg 1 条），真实固定内核临时项目路由复测通过。已打仅供维护者本机验收的 0.28.0 V3 主包，大小 60,664,755 字节，SHA-256 `5F80C47B552F8D378A2EF9709054C8942A1B67C8F1EAE4709AC0427BAD0373E8`。V3 未替换到 desktop、未重启、未发布，也未操作用户项目。


- **制片 Agent 本机试装（12-11）**：用户当轮授权后，已替换 desktop profile 中的 No996 0.28.0 包目录；旧包和 profile 配置快照位于 `~/.dsh/profile-backups/desktop-no996-agent-20261211-210933-62f60e41`。已核对关键文件哈希、profile 配置未改、现有 OpenFilm 仍解析为 `0.5.5-no996.2`；没有重启、发布或验收桌面 GUI。下方记录的未安装状态指试装前的源码验证。
- **制片 Agent 升级进行中（12-11）**：上游 film 路由前缀改由版本契约选择，0.5.2 / 0.5.5 的 edit 与 exports 走插件前缀；路由不匹配有专用错误且不重试写入。路由和版本契约针对性测试 18 项通过；用独立临时 HOME 和项目启动固定版 0.5.5，走 Host HTTP 客户端插入片段并回读到新 revision、读取导出状态均成功（不发起渲染）。权限切换回归尚未查明：新增 mock 测试表明同 session ID 的 Agent 实例重建不会自行清除项目绑定；另一个 mock 测试复现：服务重建后从 DSH 原生入口打开已有会话时，存储映射不会自动装入，打开对应剪辑项目会话后才恢复；历史会话压缩日志采用支持拼接帧的解码器复核：`turn/end` 后、权限命令前出现 `session/end-seed`，记录头为 `isSeeded:false`；不能仅凭时间顺序归因于权限命令。固定版源码显示 `/permission` 在现有 Agent 上更新 sandbox/approval 并注入 `user-approval` 消息；真实工具注册表配 mock Agent 验证该通知本身不会重置制片阶段或隐藏项目工具，尚非完整桌面权限切换验收。针对已复现的原生会话恢复缺口，新增 Agent 创建及工具准入时的按需绑定恢复：要求唯一已存映射、剪辑预设、当前活跃 Agent、归档状态 live、Studio 核验项目以及会话/存储/项目目录 realpath 一致，竞争失效则拒绝。mock 测试覆盖延迟就绪、错误目录、归档、歧义和中途解绑。另修正预设判定：固定版 Session 不提供原先假定的 `session.projections`，现在优先使用官方 `agentPresets.presetForSession`；切出剪辑预设或读取出错时即使旧 header 和项目绑定仍在，也不再授予项目工具或模式写入。真实 DSH 会话与权限切换验收仍待做。设置总览不再将不完整目录数称为已注册数，目录增加实际注册的模式、草稿、舞台编辑与条件搜索定义；制片模式菜单也移除了未经实测的「本轮发送」数量，兼容接口保留目录估算但标为 `measured:false`。第三方设置已补独立、默认关闭的 Host 存储及并发修订测试；设置页新增只读状态卡和仅限浏览器 peer 的状态路由，明确显示「暂不可配置」并说明宿主全局工具仍可能进入，绝不伪称已隔离。总览「管理第三方」可切换到该卡并聚焦；React + jsdom 验证了焦点和只读提示，原桌面 GUI 尚未验证。环境接口保留旧字段兼容，但明确说明内置目录不是模型收到的目录、不宣称其他全局技能被排除，并修正提示模块路径。存储尚未接入配置写入口或实际工具策略；新增尚未挂载的作用域工具掩码原型，mock 验证了未知全局工具、作用域冒名、定义变化和两个会话隔离，固定版公开源码的真实工具注册表集成测试验证了定义身份、作用域隔离及失效快照，新增每次模型请求前校验原型，真实注册表测试证明可检测后加 scoped 工具与同名替换；空 allow 阻断全局但不阻断 scoped；同 session ID 的 Agent 替换不会串作用域；真实注册表还验证了切换到更窄名单后，已准入但尚未派发的调用被 guard 和当前快照拒绝。进一步实验证实不同插件可先后注册同一个定义对象，故对象相等不证明注册者未变；原型 guard 还会拒绝 PTC 的 `run_code` 传输。它仍未挂载到实际回合，来源归属、PTC 和完整设置重配仍未完成，第三方隔离尚未实施。技能单独探针使用固定版真实 SkillRegistry 和 tool-skill：限制 `skill` 可隐藏目录，但用户显式 `/skill-name` 仍通过 `skills.get` 注入正文，因此技能选择保持不可用，UI 明示全局技能仍可能出现。固定版源码参与的 `npm run build` 和 `npm run check` 均 exit 0：1272 项通过、4 项跳过；尚不代表装机或桌面 GUI 已验。Auto 在剪辑台发消息时已支持极窄范围的明确单片制作/分镜请求首步预设阶段（手动模式优先，少量固定术语问答回到 chat，其他疑问、否定、批量和复杂文本不推断；不授予导出权限），模拟测试确认不增加模型请求；固定 DSH 0.2.2-rc.5 公布源码确认顺序是 inbox claim → tools.resolve → prompt.assemble → pre-step，因此已撤下过晚的 pre-step 推断；原生入口在 claim 捕获唯一用户意图、首个工具准入时核验绑定并应用阶段。真实固定版工具注册表与 mock Agent 的组合测试覆盖问答、分镜、直接制作、口播、导出、批量、否定和手动覆盖的首步工具集合；没有调用真实模型，尚未执行完整桌面请求对比。不再用不带步骤准入集的 `tools.get` 推断任务：仅当前 Agent、同一回合首步、Auto、唯一固定术语问答能省略 craft 段；未知、跨会话、后续步骤和其他任务保留。同一 scope/同一 resolved tool set 对照在固定版 SystemPrompt 组装中少于基线超过 1000 字符；尚未代表真实模型耗时。没有安装、重启或发布。
- **剪辑区与批量回归（12-11）**：修复两套侧栏、第五档模式校验及同源路由竞争；批量开工由用户单次确认；子作品以自己的草稿和会话打开剪辑工作台，不整页刷新。保留沉浸侧栏搜索。验证分源码、构建与桌面实机三层；此轮不覆盖用户 profile。历史排查见 [回归交接](topics/sidebar-batch-regression-handoff.md)。
- **本轮（制片模式）**：输入框工具行加「制片模式」按钮（`conversation.input.left`，追加槽，仅 `openfilm-video-editing` 会话渲染）；会话级模式存 `~/.dsh/no996-openfilm/film-modes.json`，经 `/api/no996-openfilm/film-mode` 读写；原生会话每步带「会话模式」行（`systemPrompt.context` 的 `no996-work-mode` 加了非项目会话分支）。`/film-mode` 命令注册在 **agent 作用域**（斜杠菜单只在剪辑预设的会话出现）；`no996_mode` 现在对「面板绑定会话」和「剪辑预设原生会话」都可用，两条路共用一个读写适配器。
- **修掉一个静默 bug**：`toolPhase` 读 `state.phase`（该字段从来不存在）→ 始终视为 produce，按模式裁剪从未生效。现在用 `phaseOfWorkMode()`（auto 用实时 effective；手动模式自持阶段），批量制片发送规划集与确认后才能开工的批量工具（15 个）。
- **设置页合并**：外观页「后台保留」删除，性能页「剪辑台驻留」成为唯一控件，同时驱动 `studio-prefs.json` 与页面卸载层（`backgroundForResident` 是唯一翻译表，首次打开自动对齐旧值）；通用页删掉重复的账号卡（账号只留顶部横条），运行状态不再放三个跳转按钮。
- **界面级验证（jsdom，不装机）**：`.dev/react-probe/render-film-mode.mjs` 用真 React 19 + 真 DOM 渲染真实模块，断言：控件出现、五档文案、选「批量」后 POST `{action:'set',mode:'batch'}` 且标签跟随、自动导出开关走同一路由、`visible:false` 时整块不渲染；设置页账号横条只有一条、无「创作账号」卡、无「后台保留」、无三个伪按钮、运行状态显示「按制片模式发送」。顺带修掉一个健壮性问题：没有 `hidePopover` 的环境里点选项会抛错，改为可选调用后重新构建并重打包。
- **包与安装（本轮新增证据）**：版本抬到 **0.28.0**（`package.json` / `package-lock` / `CHANGELOG` / 本文档头 / 19 份 `docs/` 的 `checked`）。本地测试包 `.dev/dev-preview-newbiecheng-dsh-no996-editor-0.28.0.tgz`（60,413,324 bytes）。在**临时 profile**（`filmmode-verify`，验完即删）里 `dsh plugin add` 成功，`--dump-config` 组合出 `no996-editor` 与 `preset-openfilm-video-editing` 两行；从已安装副本 `import` Host 入口与三个新模块全部成功（`inject` 列表、`FILM_PRESET`、五档模式都正确）。CLI 运行时没有 `connection` / `webServer` / `sessionController`（桌面/网页运行时才提供），所以「pending (waiting for services)」是该运行时的正常表现，**界面级验收仍需装进桌面 profile**。
- **docs 新鲜度**：19 份停在 0.25.x 的文档先做引用核对（文中点名的 `src/`、`scripts/`、`tests/`、`npm run` 全部可解析），再把 `checked` 刷到 0.28.0；`ARCHITECTURE.md` §2.3 补了「三个入口，一份状态」的现行契约。
- **证据**：`npm run build` 与 `npm run lint`（0 error，521 文件）；相关单测 **75 项**（film-mode / 路由 / work-mode / tool-exposure / settings-section / native service / tool-schema）+ 控制器装配与路由 **48 项**全绿；`docs:check` / `status:check` 绿。`npm run check:quick` **347 过 / 5 失败**，失败项都在 `patches/`、`vendor/official-shell`、模型选择（既有在途改动，非本轮文件）。包已按当前源码重打（60,421,727 bytes）。
- **发布前清障（本轮）**：`check:quick` 剩余红灯已定位，写成 [发布前清障](topics/0.28-prerelease-cleanup.md)：①补丁序列与当前 `patch.diff` 不同步（`patches/` 两代命名并存、series 只认 99）；②成品壳不是当前补丁构建的（缺 `no996-openfilm:restart`）；③About 测试停在改名前的键与文案；④`check:quick` 按改动文件挑测试，灯数浮动是选择漂移而非随机失败。本轮未改动 `patches/` 与壳，不删除任何文件。
- **发布形态（本轮核过）**：`--dev` 测试包 60,421,727 bytes；`--slim` 正式形态在 `.dev/slim-check/` 构建成功，**25,716,658 bytes（24.5 MiB）**，包内确认含 `client.js`、`cordis.patch.yml`、`src/native/film-mode.mjs`、`src/host/film-mode-store.mjs`、`src/studio/studio-controller/routes/film-mode.mjs`、`src/ui/film-mode-control.mjs`，不含 `.dev`，`package.json` 版本 0.28.0。
- **集成级验证（本轮）**：`tests/work-mode.test.mjs` 新增一条真服务的用例——非项目会话注册了 `no996-work-mode` 上下文，文本随会话模式变化；`/film-mode` 注册在同一 agent 上下文，先报状态再切模式，切完提示词行同步变化；未知模式给可读回复而不是抛错。
- **真浏览器验证（本轮）**：`.dev/react-probe/browser-film-mode.mjs` 用 Playwright + 本机 Edge 渲染真实控件，覆盖 jsdom 测不到的部分——Popover 开合、菜单整体落在视口内、Esc 关闭、点外面关闭、窄容器下只留图标（CSS 容器查询生效）、以及三种写回请求。**这是不装机能做到的最强界面证据**；DSH 槽位装载本身仍需装机验。
- **装机步骤已写进验收手册**：`acceptance-0.28.md §0.1` 补了「备份 → 装本地 tgz → 完全退出重启 → 核对版本 → 回滚换目录」，并注明本地 tgz 只用于维护者自测、不是用户通道。
- **正式形态核验（本轮）**：`.dev/slim-check/newbiecheng-dsh-no996-editor-0.28.0.tgz`（25,716,658 bytes）清点通过——无 `.dev`、无 `openfilm-offline-library`，含 `index.js` / `client.js` / `cordis.patch.yml` / `skills` / `locale` / `assets` / `brand` / 两个 `packages/no996-*` / 固定版壳 `vendor/official-shell/ui`（783 文件）/ `docs`，`package.json` 版本 0.28.0。把它装进**临时 profile**（`slim-verify`，验完已删）后 `--dump-config` 组合出 `no996-editor` 与 `preset-openfilm-video-editing`。**装的过程中 pnpm 报 `ERR_PNPM_IGNORED_BUILDS`（ffmpeg-static/protobufjs）并以 exit 1 结束，但包已落盘且能组合**——该现象与提示已写进验收手册 §0.1，避免把它当成装失败。
- **提示词真的按模式发了（本轮锁住）**：常驻段 5,332 字符每轮都发；制作态手艺段 2,280 字符只在「这一轮看得到 no996_batch」时发，看不到时返回空串（实测 chat 模式 0 字符）。这条以前等于没生效——工具按模式裁剪是坏的，永远全发。新测试在 `tests/film-prompt-guardrails.test.mjs`。
- **发布闸门现状**：`node scripts/run-release-check.mjs` 要求工作树干净，当前所有改动未提交（按仓库规矩不擅自提交），所以只能跑纯规则部分——版本/锁文件/CHANGELOG/状态页四条规则**全过**。发版前需要先提交，这一步交给维护者。
- **构建产物核对（本轮）**：`client.js`（320,268 bytes）里确认内联了控件本体——`conversation.input.left` 注册、`.no996-fm-trigger` / `.no996-fm-menu` / `popover="auto"`、`aria-label`（以 `\u` 转义存放）、`installFilmModeStyle`。也就是说按钮不是「源码里有、包里没有」。同时把验收手册里两处过期说法改掉：§6.2 原文还写着「23 个工具仍常驻、本次没做裁剪」（§6.3/6.4 早已实施），§8 判分表的主包版本仍是 0.27.0。
- **预设闸门加固（本轮）**：原来三处都直接读 `agent.session.header.agentPreset`。DSH 的会话头里有这个字段（`SessionHeader.agentPreset`，已在本机 app.asar 的类型声明里核实），但它是**创建时**写死的，而 DSH 另有 `agent-preset/selected` 事件——客户端自己读的是 `session.projections.faceOf('agentPreset')`。现在统一成 `presetOfAgent()`：**优先读投影，读不到回落到会话头**，三处入口（路由可见性、模式工具可见性、原生会话模式行注册）共用同一个谓词。新增测试锁住“投影优先 / 头回落 / 都没有就不是剪辑预设”。改完重新构建并重打两个包。
- **全量测试与并发改动（本轮）**：`node --test tests/*.test.mjs` 跑出 **1185 项、1180 通过、0 失败**（5 项 skipped）。同时观察到工作树里 `vendor/official-shell/{manifest.json,patch.diff,source/...}` 与 `patches/series.json` 正在被改动、`patches:check` 现在报 **current (101 files)**（之前是 99 且 stale）——说明另一侧正在重放 0.5.5 壳与补丁。上一轮[清障清单](topics/0.28-prerelease-cleanup.md)里的第 1、2 条由那一侧修掉了；我这边的四个功能面（48 项测试）与两套界面检查仍然全绿。
- **打包口径的提醒**：`--slim` / `--dev` 包内嵌 `vendor/official-shell/ui`，所以只要另一侧还在改壳，我这边打的包就会过时。最终那个「给别人测」的包必须在两边都停下后重打一次。
- **一句会撒谎的文案（本轮修掉）**：按钮底部原来固定显示「本轮发送 N / 共 23 个剪辑工具」。这在**面板会话**是真的（23 个工具按模式裁剪），但在 **DSH 自己开的原生会话**里，除 `no996_mode` 之外的剪辑工具都还没注册（要绑影片项目），报 14/23 是在报它没有的东西。现在路由多回一个 `scope: 'panel' | 'native'`，原生会话改显示「剪辑工具随剪辑区项目启用」。路由读预设也统一到 `presetOfAgent()`。测试：路由 6 项（含新的 scope 断言）+ jsdom 断言原生会话不出现预算行。
- **全量闸门（本轮）**：`npm run check` 走完 lint/status/login/shell:typecheck/全量测试/smoke/docs/brand/packages/templates/patches。中途发现 `gen-docs --check` 报 `docs/reference/{api-routes,modules}.md` 过期（另一侧新增了路由/模块），已 `npm run docs:gen` 重生成。**注意**：`npm run check | tail` 会把真实退出码换成 tail 的 0，别用管道判断这一关。
- **批量面板与 @ 作品（本轮）**：`/api/no996-openfilm/*` 现在由**壳所在的同一个源**直接应答——`studio-proxy` 的 `servePluginApi` 命中该前缀就调用插件 handler，鉴权沿用编辑器会话（permitted + authenticated + same-fetch-site），不新开端口、不加 CORS、不搬壳。壳里 `BatchProgressPill` 的取数因此恢复（此前 404 导致整块不渲染），`@` 菜单新增「这次的作品」分组，数据复用 `batch list`，引用只带 `workId` 与标题、路径由 Host 解析。模式弹层改毛玻璃（`#of-chat-layer .of-menu` 半透明底 + `blur(20px) saturate(140%)` + 亮边），层级此前已由 `#of-chat-layer` 上提解决。计划与取舍写在[批量作品与会话同步实施计划](topics/batch-works-and-sync-plan.md)。
- **两个待决（本轮记录）**：①画布卡死定位在内核自带的 canvas 插件（`CanvasView.tsx`，与 Studio 同一 React 树），不属本仓，按红线不为上游缺陷加兼容层，入口保持隐藏；②内核 `0.5.5-no996.3` 的 tarball 已构建（37,196,259 B，dist 含 0.28 更新日志与画布隐藏），**尚未上 npm**，因此主包依赖仍是 `no996.2`，两包正式一致要等维护者上传 `.3` 后重打包。
- **画布复现的限制（本轮核过）**：`openfilm open <folder>` 会复用**已在跑的 Studio（127.0.0.1:4747）**并把页面切到那个项目，`NO996_OPENFILM_EDITOR_PORT` 在这条 CLI 路径上不改变它——也就是说在本机做隔离复现会切走用户正在用的面板，属于红线里"不打扰用户项目"的范围，**不做**。canvas 插件的源码只在已安装的内核包里（构建工作区没有 plugins 源码树），所以定位只能靠：页面内 longtask 探针（已上线）+ 用户打开一次画布的数据点，或按计划 §6.6 的二分逐块关 effect。
- **画布入口已恢复（本轮）**：`NewWorkbenchPage` 里的 `UNSTABLE_WORKBENCHES` 隐藏逻辑删除，画布重新出现在新标签页；内核 UI 重建后重打成 `openfilm-0.5.5-no996.3.tgz`（37,196,172 B），已替换本机 profile 的 dist（备份 `openfilm-dist-before-k3b-*`）。取数用的 longtask 探针在位：打开画布后若卡死，先关窗口再说一句，我读 `diagnostics-*.jsonl` 里的 `UI_LONG_TASK`（时长+路由）定位到具体 effect；一条都没有就按计划 §6.6 二分。**注意**：该改动在固定版内核源码树（`openfilm-shell-build`）与内核 tarball 里，尚未进插件仓，也未推送。
- **画布复现有了可行路径（本轮）**：独立 Studio 可以起在不冲突的端口（`OPENFILM_STUDIO_PORT=47999 node node_modules/openfilm/studio/server/main.mjs`，根路径返回 200），但**页面需要票证**——票证在同一次运行的 `~/.openfilm/run.json` 里（本次为 `http://127.0.0.1:47999` + `key` 字段），带 `?key=` 打开即可认证。这条路径的代价是：该实例与维护者共用 `~/.openfilm` 素材库，要建临时项目才能挂画布，验完必须删；下一步要么按这个做（并在结束后回收项目），要么继续等一次真机点开的 `UI_LONG_TASK`。
- **画布在隔离实例里是"活"的（本轮关键证据）**：用 `?key=` 票证打开独立 Studio（47999），Playwright 直接落在最近项目页——页面**可响应**（三次探活 2-3ms），顶栏已出现「画布」「画布 1」「让智能体按这个画布重新排版」等控件。也就是说：**不存在"一打开画布必定死循环"的代码路径**；用户那边的卡死要么与具体画板内容（节点/连线规模）有关，要么与"壳里以 iframe 嵌入"这一层有关。下一步据此改查：①用同一票证打开 `/<项目>?workbench=canvas` 并测量；②在面板里打开同一项目对比；③若只有面板卡，问题在宿主 iframe 而非 canvas 插件。
- **卡死定位推进到"谁触发的"（本轮）**：00:16 的日志给出了决定性的时序——`UI_FROZEN` 先出现在 `/projects/Z45Jgs2basCu`（16:16:34 起，连续三次 6 秒无响应），**之后**才出现四条 `OFFICIAL_CHAT_UNAVAILABLE (agent:mode-set)` + `HTTP /__dsh/official-rpc`。也就是说"切批量制片失败"是**下游症状**：项目页主线程先冻住，官方聊天 RPC 才拿不到壳。同时那段时间**没有** `CANVAS_RENDER_STORM`，说明渲染次数没到 40 次——排除"画布渲染循环"，更像单次超长任务或另一个面板。现在看门狗会带上**最后动作**（`lastAction`：`click:画布` / `click:剪辑` / `page-load` 等），下一次冻住就能直接说出触发它的那一下。
- **顶栏收敛（本轮，③）**：`packages/openfilm/studio/ui/src/shell/top-bar.tsx` 里把「复制」「展开」两项移进一个 `⋯` 溢出菜单（原生 `details`，复用 `TOP_BTN`，无新依赖），导出/设置/分屏/历史留在外面。内核 UI 重建后装进 profile（备份 `openfilm-dist-before-more-1210-0034`），产物里可见 `data-workbench-more`（`top-bar-rsVPC_WR.js`）。闸门 `npm run check` **EXIT=0**（1214 通过 / 0 失败）。**注意**：该改动在内核源码树与 dist 里，插件仓不跟踪内核构建产物，所以插件仓这次没有文件改动可提交。
- **三处 UI 回归（本轮）**：①剪辑区底部条不出现，真因是挂载条件里带了"嵌入呈现"——放到焦点呈现时整条不挂；改为只看「是不是剪辑区」。③成绩模式项目行出现两个图标上下叠：`.n996-folder/.n996-chevron` 的显隐规则原来只作用于剪辑列表作用域，成绩模式的侧栏匹配不到，于是文件夹图标与悬停箭头一起显示；把规则从该作用域解绑。④官方模板市场补「真实分类 + 搜索」：分类来自市场数据自身的 `category`（不预置），加关键词搜索（标题/描述/分类），无匹配时给明确空态。
- **「正在加载设置…」查清了来源（本轮）**：该字符串在 DSH 主程序 `app.asar` 里是 `onboardingLoading`（首次引导等待读取设置），**不是本插件、也不是 dsh-9router 注入**。我们能做且已做的是消除"黑屏残留"成因：侧栏重建/卸载时把遗留的对话框遮罩与提示一并移除（此前若对话框开着而侧栏被重建，`position:fixed;inset:0` 的遮罩会一直盖住整个窗口）。
- **全量闸门转绿（本轮）**：`npm run check`（带真实退出码）**EXIT=0** —— lint strict / status / login / shell:typecheck / **1188 项测试、1183 通过、0 失败（5 skipped）** / smoke:apply / docs / brand / packages / templates / **patches current (102 files)** 全过。之前两次红都发生在另一侧写文件的瞬间（`patch.diff` 101→102 的竞态），现在两边都停了，结果稳定。
- **最终两个包（本轮重打）**：
  - `.dev/dev-preview-newbiecheng-dsh-no996-editor-0.28.0.tgz` — 60,501,589 bytes — `sha256 1549fd55…44f6f`
  - `.dev/slim-check/newbiecheng-dsh-no996-editor-0.28.0.tgz` — 25,795,397 bytes — `sha256 b1c17d73…26bb73`
  两个包都确认含本轮文案改动（`剪辑工具随剪辑区项目启用` 以 `\u` 转义形式在 `client.js` 里）。
- **现场事故：设置页 React #185（本轮修）**：报错 `Minified React error #185` = “Maximum update depth exceeded”。根因是我在合并设置页时给「剪辑台驻留」加了第二个 `useSyncExternalStore`，而 `getStudioBackground()` 每次调用都 `normalizeBackground(...)` 出一个**新对象**——React 用 `Object.is` 比对快照，永远不相等 → 每帧重渲染 → 死循环。存储为空时返回的是模块级 `transient`（稳定），所以只有**本机已经存过驻留策略**（`no996.studio.background` 有值）的人才会撞上，我的 jsdom 检查也因此漏掉了它。现在按存储原值缓存：同一个值永远返回同一个对象，值变了才换新对象；坏数据回落到 `transient` 同样稳定。新增回归测试（同一值两次同一引用、值变才换新、坏数据也稳定）。包已重打。
- **内核正式版 `0.5.5-no996.2` 已发布并装入主包（2026-12-09 20:2x）**：
  - npm：`@newbiecheng/openfilm-kernel@0.5.5-no996.2`（dist-tag `latest`）；旧号 `0.0.0-stage/0.5.5/0.5.5-no996.1` 因整体 unpublish 进入永久 tombstone，**不可复用**，故用新号。
  - 主包依赖 → `npm:@newbiecheng/openfilm-kernel@0.5.5-no996.2`；真实安装后闸门 **EXIT=0**（1199 项 / 1194 通过 / 0 失败）。
  - 包：dev `60,616,331`（sha256 `36ce4a4d…`）、slim `25,911,824`（sha256 `39055877…`）。
  - 本机已装：`dsh plugin --profile desktop add` 完成，profile 内 `node_modules/openfilm` = `0.5.5-no996.2`，`vendor/official-shell` = fork 构建（manifest 132 条补丁、commit bdc315a、含「不加班剪辑台」、上游域名 0 处）；装前备份在 `~/.dsh/profile-backups/desktop-no996-0280-before-fork-shell-1209-2020`。
  - **待做**：用户完全退出 DSH（含托盘）重启后做界面验收。
- **内核包已发布 `0.5.5-no996.1`（2026-12-09 18:4x）**：
  - 用 `~/.npmrc` 里的 `@newbiecheng` token 发布成功（`npm publish` 走 `registry.npmjs.org`）；版本带 `-no996.1` 后缀、dist-tag `no996`，**未覆盖上游 0.5.5**。
  - **旧 `0.5.5` 无法用该 token 删除**：npm 拒绝「bypass 2FA 的 granular token」做 unpublish（403），要删必须交互式 `npm login` 后手动执行。
  - 主包依赖已改为 `npm:@newbiecheng/openfilm-kernel@0.5.5-no996.1`，锁文件指向该 tarball；真实安装并重跑闸门 **EXIT=0**（1199 项 / 1194 通过 / 0 失败）。
  - 版本语义：`OPENFILM_VERSION`（契约与壳 manifest 用）取**上游基版本 0.5.5**，新增 `OPENFILM_KERNEL_VERSION` 记录实际安装的完整版本（含 `-no996.N`），健康检查比对完整版本。
  - 包：dev `60,616,055`（`2098bafe`）、slim `25,911,531`（`d441f4c3`）。
- **UI 找回完成（0.5.5 上重建，全量闸门绿）**：
  - fork：`NewbieCheng/openfilm` 分支 `no996-ui-0.5.5`（提交 `533b471`，132 条补丁）＋上游镜像 `upstream/v0.5.2`；`no996-ui-baseline` / tag `v0.5.2-no996.1` 作历史对照。
  - 构建：干净 worktree `openfilm-shell-build` @ `bdc315a`，`build:ui` + `build:shell` 均通过；`build-official-shell.mjs` 打包 788 文件，替换 `vendor/official-shell` 后 `shell:bake` 补 `no996-theme.css`。
  - 设计落地：上游外链清零（`openfilm.dev` / `github.com/openfilm` / `discussions` 各 0 处）、`whats-new` 回退上游、壳标题与品牌位用「不加班剪辑台」、社区入口移除、GitHub 指向 `NewbieCheng/openfilm`。
  - 闸门：`npm run check` **EXIT=0**（1199 项、1194 通过、0 失败）；`patches:check` current（132）；壳测试 21 项全绿。
  - 包：dev `60,615,654`（sha256 `f6d1c065…`）、slim `25,911,004`（sha256 `3459e701…`）。
  - 验收口径变了：补丁不再显示为“新增”的行为（0.5.5 上游已具备），改为断言**随包壳产物**里确有该标记（`松手` / `no996-editing-request`）。
- 未做（下一轮）：桌面 profile 装机与界面级真机验收；原生会话的其余 22 个剪辑工具仍要求会话绑定 OpenFilm 项目（`isProjectAgent`）——把「工作区 = 影片项目」自动绑定是独立改动。

- **本轮修复（用户反馈）**：①启动诊断 `IFRAME_SILENT_TIMEOUT` 根因是宿主壳 0.5 main bundle 在模块初始化调用 `openfilmNative.zoomFactor()`，我们的 facade 缺这个函数 → 已补 `zoomFactor/zoomed` 并加启动契约测试；②外部设置页「性能」空白是我们的 TDZ 错误（`live` 在声明前使用），已修；③内核 0.5.5 下离线素材库被 `=== 0.5.2` 精确版本关掉（wordart/滤镜消失），改为 `0.5.x`；④「品牌与 Logo」按要求移入 **OpenFilm 上游设置页**（新增 BrandSection，131 补丁），插件设置页不再有该页签。
- 检查：`npm run check` exit 0，**1151 项**；包 24.4 MiB；已装机（Done in 7.9s）。
- **0.28 收尾（本轮）**：「品牌与 Logo」页签已从插件设置页移除（路由与 6 条测试保留，位置待定）；性能页新增驻留策略——常驻/按需/自动 + 折叠的高级阈值，写 `~/.dsh/no996-openfilm/studio-prefs.json`，面板按策略决定是否重建（7 条测试）；预设拆两段：常驻规则 5,332 字符、制作手艺 2,280 字符按 `no996_batch` 可见性动态发送，手艺同步进 openfilm-editing 技能。
- 检查：`npm run check` exit 0，**1145 项**；装机 24.4 MiB（Done in 11.9s）。
- 工具按模式暴露已实施：chat 发 8 个、design 14 个、produce 23 个（`src/studio/tool-exposure.mjs` + 6 条契约测试）。
- 「品牌与 Logo」设置页签已上线（只读）：`/api/no996-openfilm/brand` + `src/ui/settings-section.mjs`；4 条路由测试锁住「只读/POST-only/只认本窗口」。
- 最终检查：`npm run check` exit 0，**1135 项**；验收手册 §3 已加第 11 条。


- `npm run check` **全绿（1125 项通过，0 失败）**；`patches:check` current（130 个补丁）；补丁语法扫描 0 问题。
- 包体系：主包 **24.4 MiB**（原 66 MiB）；内核独立包 `@newbiecheng/openfilm-kernel@0.5.5` 已发布，官方源与国内镜像均可安装，9 套内置封面模板在内核内。
- 已装机：plugin 0.27.0 + 内核 alias 0.5.5；profile 备份在 `.backup-0275-final`。
- 本轮修好的真问题：Studio 版本契约表缺 0.5.5（缺了真机根本起不来）、编辑交接五件套、路由守卫 `projectOnRoute`、会话实时刷新、全页面拖拽、视觉权重离线保护。
- 待办：工具瘦身（22 个常驻 → 核心 8 + 按需），预设按模式注入的基线测量。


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
- **0.27.2 全量检查通过**：`npm run check` 退出码 0（lint 505 文件 0 问题、测试全绿、模板/品牌/包体/文档/补丁 109 个一致），日志在 `.dev/check-0270.log`。
- **0.27.5 进行中（内核 0.5.5）**：0.27.0 已提交推送（`b4593bb`）；三处 pin 已切 0.5.5（`bdc315ad73`）；`.dev/backup-0275` 为回滚集；新内核在 `.dev/upgrade-055`。补丁改用**逐文件三方合并**（base=v0.5.2、ours=我们的树、theirs=v0.5.5）：109 文件 = 53 干净合并 + 27 我们新增（原样复制）+ 29 冲突文件（70 个冲突块，28 保留我方/42 取上游）。合并脚本：`.dev/merge-replay.mjs`、`.dev/resolve-merge.mjs`、`.dev/syntax-scan.mjs`（用 checkout 自带 esbuild 一次性列出全部语法错）、`.dev/fix-merge*.mjs`。
- **待补（0.5.5 重放遗漏，测试已编码契约）**：编辑交接子系统。0.5.2 的 `requestedForProject / requested / completedRequest / requestError / requestAttempt` 五件套（抑制上次会话与输入框、失败态与重试、`editingRouteProject` 校验，共约 80 行）未随 0.5.5 迁移；当前只有简化的事件监听。`tests/shell-live-refresh.test.mjs` 的「explicit handoff suppresses…」用例即为契约。补它时必须整块移植，不要改测试迁就。
- **【阻塞】0.5.5 没有发布到 npm**：`npm view openfilm versions` 只到 **0.5.3**（发布于 2026-12-03，dist-tag latest=0.5.3）。0.5.4/0.5.5 只有 GitHub tag，没有 npm 包，所以 `npm install` 装不上 0.5.5，`tests/kernel-shell-match` 因「manifest 0.5.5 vs 本机安装 0.5.2」而失败（`npm run check` 因此 exit 1）。两条出路：**A** 改目标为 0.5.3（可安装，但没有 0.5.4 的 agent 提速与 0.5.5 的会话隔离）；**B** 自己构建并分发 0.5.5 内核（在 monorepo 里 `pnpm --filter openfilm build` + `pnpm pack`，把 tgz 放进我们包内 `vendor/kernel/`，package.json 用 `file:vendor/kernel/openfilm-0.5.5.tgz`）。B 能拿到真正的性能/修复收益，但要额外验证 pnpm 对 file: 依赖的处理与打包体积。
- **封面模板已修（内核侧）但有一个关键的交付问题**：从 `v0.4.0` 恢复了 9 套内置封面模板（`bold-left/labels/cinema/magazine/news/vlog/versus/knowledge/poster`，`library/covers/**`），并把 `plugins/film/server/covers.mjs` 的 `coverLooks()` 改成把内置 items 并入并按 id 去重；`plugins/film/server/covers.test.mjs` 断言同步为“内置模板必须在、且不重复”，6 个封面测试全绿（含“一帧 + 一个模板”渲染）。**问题**：`vendor/official-shell/source` 只有 `apps/`，内核 server（`plugins/film`）来自 npm 包 `openfilm`，所以这次 server 改动**不会随包发出**。两条交付路径待选：①装机后由插件在 Host 启动时对 `node_modules/openfilm/plugins/film/server/covers.mjs` 做**带版本守卫的幂等补丁**（要写测试与回滚）；②不动内核，改在**我们的 UI**里做兜底：`/api/no996-openfilm/cover-looks` 提供模板列表与文件，`CoverDesigner` 在服务端返回空时用我们的列表（需要 9 套模板随插件包分发，先量体积）。
- **封面模板为空的根因已查明（不是合并事故）**：0.5.x 的封面模板来自 **社区素材包**。`plugins/film/server/covers.mjs` 的 `coverLooks()` 只收 `libraryIndex().items` 里 `kind==='cover'` 并且 `libraryAdded()` 命中（即用户从社区「添加」过的包）的条目；而内置清单 `packages/openfilm/library/covers/covers.json` 只有 3 个分组名（frame/design/…）、**items 为 0**，`library/index.json` 也 0 个 cover 项。我们的固定版按边界禁用了社区入口，所以列表必然为空——0.4.x 有模板是因为当时模板随包内置，0.5.x 改成了社区供给。**修复方向**：自备一套内置封面模板（`library/covers/<id>/files/*.html` + `covers.json` 的 items），或改 `coverLooks()` 把随包内置目录直接并入 items（不联网、不破边界）。
- **P4/P5/P6 完成（0.5.5 已就位）**：CLI 改名全仓完成（`openfilm film look|film render|media get`，`src` 内旧名 0 处）；`scripts/build-official-shell.mjs` 的 `COMMIT`/`VERSION` 同步到 0.5.5；`build-official-shell` 生成 `.dev/os-055`（788 文件）→ 换入 `vendor/official-shell` → `shell:bake` 成功（`no996-theme.css` 在位）→ dist 可 grep「批量制片」；重生成 `patch.diff`（990,028 字节）、`patches:split` 写出 109 个补丁、`patches:check` 通过；`upstream:status` = **problems none**（0.5.5 @ bdc315a，109 files）。
- **下一步 P7/P8**：设置「品牌与 Logo」独立页签 + 账号置顶；封面模板为空定位与修复；然后 `npm run check` → `build` → `shell:bake` → `pack --slim` → remove/add 装 desktop profile。
- **P3 完成（内核 0.5.5 重建成功）**：`.dev/upgrade-055` 上 `pnpm --filter @openfilm/desktop build:shell` → **✓ built in 42.23s**；`apps/desktop/shell/dist/assets/main-*.js` 中可 grep 到「批量制片」「制片进度」，说明我们的产品功能随新内核一起进了包。补丁重放结论：109 文件 = 53 干净合并 + 27 我们新增（复制）+ 29 冲突（70 块；28 保留我方 / 42 取上游）；语法错从 104 修到 **0**（`.dev/syntax-scan.mjs`）。两个结构性让步：`App.tsx` 取上游后只重贴两个胶囊（`WorkModePill`/`BatchProgressPill`）；`ProjectFrame.tsx` 的七个冲突块全部取上游（其重构了布局块），我们的 `livePreview` 标志随之退场——都记入差异表。
- **下一步 P4/P5/P6**：全仓把 `openfilm film look|render|get` 改成 `openfilm film look|film render|media get`；`node scripts/build-official-shell.mjs .dev/upgrade-055 --output .dev/os-055` 换入 vendor 并 `npm run shell:bake`；再 `git add -A && git diff --cached > patch.diff`、`patches:split`、`patches:check`（`PATCHED` 表与 `manifest.patch.files` 需同步登记新改文件）。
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

## 0.28.0 · 0.5.5 内核上的界面定制逐项还原（2026-12-09）

- **背景**：0.5.5 内核重放 0.27 定制时，34 个文件被拒、若干文件被 0.5.2 副本覆盖；抢救阶段又把 6 个文件回退成上游版，导致界面定制大面积丢失（社区入口、文案、模板面板、语音、工作模式胶囊、恢复层等）。
- **做法**：以 `.dev/upgrade-055`（0.5.5 原版 + 逐项重放）为唯一源，`vendor/official-shell/patch.diff` 由 `git diff HEAD` 生成（103 个补丁），壳由 `.dev/rebuild-shell.sh` 重建；禁止手改 `vendor/official-shell/ui`。
- **已还原并带断言**：① 内嵌默认收起项目树（`embedded-sidebar`）；② 社区入口移除；③ 文案 937 处 `OpenFilm→不加班剪辑台`、版本/更新日志/仓库地址整块删除；④ 顶栏单一设置 + 「另存为本地模板」移入项目菜单；⑤ 语音输入全链路（按钮/波形/提示/`appendDictation`，主框架录音 + 回退）+ 三格输入区（工具行 / 编辑区 / 模型与素材行）；⑥ 新建项目模板面板（`TemplateStartDialog`）；⑦ 选模型/档位不发消息即生效（`setPref(scope)` → `applyLiveSessionOption`）；⑧ 品牌页永不为空 + 代理直答 `/api/no996-openfilm/brand`；⑨ 503 海报改 info 并延后重试 3 次、HTTP 诊断带 `detail.path`。
- **质量**：`shell:typecheck` 0 未定义标识符；`npm run check` 1190 通过 / 0 失败；`App.tsx` 改为从原版确定性重放（2088 行，`tsc` 0 错）。
- **本机安装**：`pack-tgz --slim` → **0.28.0** 已装入 `desktop` profile。注意两件事：`node_modules/@newbiecheng/dsh-no996-editor` 是真实目录，**同版本重装必须先删目录**（否则 pnpm 秒回 Done 但内容不变）；`dsh-subagent-codex@0.2.2-rc.3` 与 DSH 0.2.2-rc.5 不兼容，`plugin remove` 会被它拦住（未擅自给豁免）。**需整应用重启**。

### 0.28.0 · 启动自检（2026-12-09 晚）

- 新增 `npm run shell:boot`（`.dev/shell-boot-check.mjs`，开发用不进包）：用 playwright 真实浏览器加载**构建后的壳**，注入最小 `openfilmNative` 桩，断言 `#root` 真的挂载且没有 `ReferenceError / is not a function / Cannot read propert` 这类会白屏的崩溃。
- 当前结果：**壳挂载成功**（首屏为登录门：不加班 AI 剪辑 / 今日考勤 / 登录并继续剪辑），无致命错误。这条补上了「tsc 过了但运行时 undefined 白屏」的缺口——正是 0.5.5 重放期间 `Ee.zoomFactor` 那类问题的检测手段。
- 另加 `tests/app-structure.test.mjs`：断言 App.tsx 的组件与各处定制**各只出现一次**（防脚本重复插入导致 3496 行那种破坏）。
