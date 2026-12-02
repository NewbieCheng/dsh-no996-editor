<!-- doc
id: state
reader: 想知道"现在到哪了"的人或智能体
fact-source: package.json、docs/decisions、最近一次真机验收
checked: 0.22.0
rot-if: 每次发版、或某项从"待验"变成"验过"
-->

# 现在到哪了

> 只有这一篇写进度。别的文档不写"已实现某版本"，只写怎么用、为什么这么定。以下描述以当前工作区源码为准，不等于已发布包或用户桌面已更新；真机结果以具体验收证据为准。

- 当前版本 **0.23.0**（开发完成，未发布）（`package.json`，包名 `@newbiecheng/dsh-no996-editor`，小写 scope——DSH 版本检测只认小写包名；配套视觉权重包 `@newbiecheng/no996-models-vision@0.2.0`），内置上游 **OpenFilm 0.4.0**（commit `715c3a6`）。安装/更新/发版见 [`playbooks/publish.md`](playbooks/publish.md)。源码仍推 GitHub。
- **GUI 更新检测（2026-11-19 实证）**：GitLab/GitHub Packages 不保存 `dsh` 元数据，DSH 的 `pnpm view name@version` 读不到 `dsh.bundle`，GUI 会显示「没有声明组合包，无法安装」。发布通道已切到 npmjs.org（保留完整 packument），诊断闸门 `node scripts/verify-registry-dsh.mjs`。

## 能用

项目与对话（Host 原生会话，**一条对话一条 DSH 会话**）、模型与思考强度菜单、审批、取消、
逐字流式回答、思考行（默认收起，最高 280px）、工具行、内联图片、归档、模板安装/检索/**模板说明按需读取**、
抽帧、时间轴落盘编辑、导出、CLI 兜底（`doctor` / `version` / `skills` / `skill`）、本机口播转写、分镜（`.film/storyboard.json`）与字幕 SRT。
素材库：**全部免费素材（CC0）都能检索**——音乐/音效/贴纸走 Studio 路由，转场/特效/滤镜/文字由 Host 按库索引在进程内检索（0.4.0 收窄了 agent 动词，见 [`DEVELOPMENT.md`](DEVELOPMENT.md)）；取用走 `saved/take`，转场可自动放到切点。收费的只有生成类服务。

- **工作台切换**：剪辑、放映、画布模块经独立本地代理加载，隔离浏览器已验证切换和示例引用；桌面 GUI 待验。
- **本地视觉工具**：`openfilm_cutout` 返回透明单帧 PNG，`openfilm_face_analysis` 返回采样帧的人脸框与关键点；不识别人、不修改时间轴，绑定影片项目的 DSH 会话可用。

## 2026-12-02「从一个模板开始」暂不直连模板库（原因）

- 模板库组件在 Studio 侧（`packages/openfilm/studio/ui`），聊天壳里没有打开它的入口；`apps/desktop/chat` 全目录搜不到 `ProjectsLibrary`/`openLibrary` 之类的钩子。
- 要直连需要：聊天 → postMessage → Studio App 层监听 → 调它自己的启动器状态。这会新增一条跨 iframe 控制通道，风险和收益不成比例（现在这句引导语填进草稿后，Agent 靠 `no996_template` 就能查到模板并照做）。
- 结论：保持"填文字"不做假跳转；等真正需要时按上面的通道实现。

## 2026-12-02 包体：剔除 3D 书与去重结论（未发布）

- 按用户要求，两个 3D 立体翻页书模板（`vendor/templates/popup-book*`）不再进安装包：`files` 加排除项，实测 tarball 里 popup-book 条目为 0，体积 **95.1 → 87.6 MB**；仓库内模板保留，只是不随包发。
- 重复依赖实测：全包只有 `@protobufjs/aspromise`、`long` 两个名字出现两次，属于不同版本共存而非重复拷贝；`pack-tgz` 新增"同名同版本才删"的去重（作用域感知），实际未删任何东西——这是正确结果。
- 强制合并多版本会改变 onnxruntime 的解析，未做。

## 2026-12-02 模板库搜索（未发布）

- 本地模板列表加了搜索框（按标题与说明过滤），与 Agent 侧 `no996_template` 的 `q` 参数同一套语义；壳重建、快照重打包、补丁 79 个一致，`--recipe-only` 场景实跑通过、控制台 0 错误。

## 2026-12-02 剩余待办（明确到可执行）

工程侧只剩两件小事，都需要重建壳（各约 5 分钟，4 步）：① 「从一个模板开始」这句引导语改成真的打开模板库（目前只是填文字，Agent 靠 `no996_template` 也能做）；② 模板库列表加搜索框（目前 Agent 侧已支持 `q`，界面没有）。

其余三件**必须由用户决定**，不是工程阻塞：首发模板内容与授权、是否再删 14.2 MB 兜底 wasm（需真机验证）、版本号与发布动作。

## 2026-12-02 发布候选清单（未发布）

- 新增[发布候选清单](topics/release-candidate-checklist.md)：实测数字（931 项测试 / 928 通过、79 个补丁、95.1 MB tarball）、三处待用户决定、发版命令与发布后自检、回滚方式。版本号仍 0.22.0。

## 2026-12-02 包体测量（未发布）

- **发布包 113.7 MB**（`scripts/pack-tgz.mjs` 实测），bundling 22 个模块；`npm pack --dry-run` 报的 125.5 MB 不是发布物。
- **bundling 不能取消**：本地 `file:` 安装靠它保证 Studio 启动；试着去掉会让 `native-dependency-declarations` 与 `pack-split-verify` 两个测试失败（已实测并回滚）。
- **下一步 P1**：改 `scripts/pack-tgz.mjs`，打包时裁掉 bundled 模块内的源码、测试、source map、文档与未用 wasm 变体；验收 = 包体下降 + Studio 启动 + 全量测试通过。计划见[包体瘦身计划](topics/package-size-plan.md)。

## 0.22.0 分批开发（未发布）

- 第一批（2026-11-26）：Host 已增加工作区原生会话的只读反查，兼容确切的剪辑会话键与旧 `deepseek` 引用；映射缺失返回空，映射变化、模糊或找不到指定行时不切到最近会话。会话反查不重绑磁盘路径。Studio 在惰性加载上游前即设置禁弹浏览器策略，即使继承值为 `0` 也不能绕过工作台设置。原生会话标题栏已接入「在剪辑区续聊」：每次操作用原生 ID 重查，由客户端布局服务打开插件面板，不改变宿主的当前会话；无绑定、归档或已取消的导航不会跳转。客户端已构建，定向测试通过。剪辑壳现已对显式目标重新读取精确会话，等待时不展示别的对话或可发送输入框，迟到的历史不覆盖新选择。补丁重建、70 个补丁干净重放和隔离 Chromium 的 `npm run studio:window -- --navigation-only` 通过：临时影片历史失败后重试，观测到只接回指定 `exact-chat` 且没有 `agent:prompt`。完整版旧 smoke 仍在「参考示例」项等不到示例卡，未将其记为通过。导航现已保留目标直到影像项目和指定会话确认；过期回执不生效，iframe 强刷保留精确目标。隔离 Chromium 复验包括历史读取失败时强刷、重试回到 `exact-chat`、无 `agent:prompt`；`npm run check` 828 通过 / 2 跳过。原桌面仍待验。

- 第二批（2026-11-26）：内置模板已有明确的比例清单、独立布局产物入口和 Host 按比例创建能力。临时模板验证 1080×1920／1920×1080 都由固定版 OpenFilm 正确解析、只复制选中布局和共用素材；未生成或不受支持的布局不会回退到另一比例或创建目录。Vibe 已生成横竖两套（各八镜）：标题、字幕、标注、矢量图解和清单均为单独的 DOM/SVG 层，不再把文字画入 Canvas。样板开场双比例与后续代表镜已用无头 Chromium 抽帧，50 项模板与动效测试及 `templates:check` 通过。固定版原生示例页已接入「竖屏创建／横屏创建」，Vibe 与空白项目均可直接选比例，未重构的三套只保留「按示例创建」，不假报双比例。补丁重放通过；隔离 Chromium 用临时项目分别点击 Vibe 横屏、Vibe 竖屏和空白竖屏，核对单次请求、实际 `film.html` 尺寸与页内打开均正确。口播构建模块已补：文本模型只划分原始句子并描述镜头，不改口播字句；纯稿标记估时，有对齐时间码时保留边界；真实拍点只建议镜内视觉重音，禁用配乐时无建议。Mock 模型测试和快速检查（229 项）通过。口播分镜可以生成独立的可编辑 OpenFilm 草稿文件：双画幅使用 Vibe 图解布局，字幕按原时间码显隐、句内重点可着色，保留停顿，镜内重音只使用已选实测拍点。15 项定向测试、模板重建与横竖 Chrome 抽帧通过。BGM 生成已接到草稿底层：关闭不读取曲目或保存拍点；默认曲仅在文件哈希与实测拍点对应时使用；上传走本地解码后重新分析，并以独立原生音轨写入，音乐比影片短时不自动循环。用隔离临时项目和本地 FFmpeg 验证了合成 WAV 的约 120 BPM、音量、音轨裁剪与拍点，未下载默认曲或调用真实模型。Host 已接 `template:create-spoken`：经原生壳身份校验、调用 DSH 默认文本模型、生成并注册新工程。相同请求近期只注册一次；模型或音频失败不创建项目，注册回包丢失则不擅自重试。上传 RPC 接收 6 MiB 以内的音频字节，不接受路径、既有项目 ID 或指定模型路由。12 项定向测试（含本地 FFmpeg）和 238 项快速检查通过。Vibe 示例卡已加「用口播文案创建」原生表单：竖屏和默认配乐为默认选项，可横屏、上传或关闭配乐；明确提示默认模型处理文案、字幕为估时且不合成配音。隔离 Chromium 复验默认曲不可用后保留文案，随后上传合成 WAV 建横屏和关音乐建竖屏都能打开正确项目，无全局异常横幅；70 个补丁干净重放。尚未在原桌面验收，其他三套布局未改。

- 第三批：用户品牌的底层已加入按 DSH profile 持久化的设置模块和独立影片快照。默认关闭；PNG Logo 仅在影片明确选用时复制到项目内，换全局 Logo 或写作身份不会改旧项目；位置优先级为本片 > profile > 竖屏左上／横屏右下。画面只读名称、位置和素材引用，写作身份单独按需读取。临时项目与 mock 存储测试 3 项通过，快速检查 240 通过 / 1 条未指定 FFmpeg 路径跳过。Host 已接独立的品牌设置和影片品牌 RPC，影片写入验证精确项目 ID、由已保存画幅决定自动位置；位置单改不会重新读取全局 Logo，常用项目响应不含写作身份或 Logo 字节。4 项品牌测试及快速检查（241 通过、1 跳过）通过。已在固定版原生设置与聊天框加入「品牌与 Logo」，入口不随导演阶段隐藏；打开时才请求品牌。隔离 Chromium 验证默认不读品牌、显式上传 PNG、用于本片、单独改角位与本片停用；11 项定向测试及续聊 smoke 通过，71 个补丁干净重放。Host 已接 Logo 原生片段写入：开场短时显示，独立图片轨、保留手动裁剪与缩放；以原生 Studio 修订号写入，不重写整个影片、不自动重试冲突。7 项品牌测试及快速检查（244 通过、1 跳过）通过。品牌面板已加放入、更新和移除 Logo。隔离 Chromium + 固定版 Studio 实写验证独立图片片段、从右上改左下保留时长、移除不影响其他镜头；品牌记忆停用与图层操作是独立动作。71 个补丁干净重放。写作身份已接 `no996_brand` 延迟加载，仅供本片口播或屏幕文案使用. 工具调用再次核验绑定并只返回写作身份，不读取全局配置，也不返回 Logo 或品牌名称；该文本作为所选模型的上下文。27 项定向测试、快速检查 249 通过／2 跳过。已抽取 `no996-scene-kit` 与 `no996-motion-runtime` 两个源码包：页面/镜头墙、转义文本、定时字幕、安全区与帧运行时归场景包；44 个闭式动效归动效包，模板静态脚本由构建器生成。ESM／浏览器接口对齐、非法 Halton 底数拒绝、43 项包与模板测试及产物检查通过。纸纹讲堂已接入双比例：竖屏保留原视觉基线并补齐可编辑 ID，横屏将课件与人物并排、步骤改成三栏；两套均由固定版影片解析器通过，39 项定向测试与 Chrome 抽帧通过。手绘笔记已改为七幕可编辑纸面（竖屏单页、横屏摊页），动效风格已改为两幕可编辑矢量与包豪斯场景；原时间线保持不变。市场索引刷新只读 JSON，安装校验 SHA-256 和配方 ID，拒绝脚本、凭据 URL 与任意 HTML；本地库、分享 ZIP 和从配方创建已由隔离浏览器完整验证。版本已升至 0.22.0，加入按 Host 版本只显示一次的更新介绍。最终自动回归通过：`npm run check` 879 通过／3 跳过（FFmpeg 实跑需显式路径，另已单独通过），lint、插件装配、文档、品牌、两包产物、模板和 76 个补丁检查全绿；更新介绍、本地模板完整流程和精确续聊的隔离 Chromium smoke 均通过。候选包已核对发布条目与私有目录排除规则。未提交、推送、发布、安装或重启；原桌面仍待用户授权后验收。

- 桌面补验（2026-11-26）：旧候选已装入 DSH 0.2.2-rc.5，并重启进入原桌面。用户实测后，诊断发现品牌域名称被宿主拒绝、空白项目准备失败被误报为存储权限；源码已改用合法存储名和独占临时目录创建，并补上配方创建的当前代理。品牌入口仅留在工作台设置，首次可填品牌名、选内置 Logo／上传／跳过。隔离 Chromium 已验首次引导、默认图标与自有图标保存、Logo 时间轴操作和空白项目创建。修复版尚未安装到原桌面。
- 全局资产改版（2026-11-26，未装桌面）：品牌从「设置 → 通用」移到新的一级「全局资产」，右上角账号入口统一为「我的工作台」，菜单里同时给出账号与余额、全局资产、创作偏好，游客也能配置本机品牌。品牌页改为左编辑右预览：名称、拖拽或选择上传、展示方式（Logo＋名称／单 Logo）、默认位置；右侧按横竖屏与深浅底即时预览安全区与角位。上传 PNG／JPG／WebP（≤20 MB）在浏览器按原比例压缩成 ≤2 MB PNG；`Logo＋名称` 在项目里生成本地 `assets/brand/lockup-<sha256>.html`，Logo 与名称是各自可编辑元素。首次配置提示从设置页移到项目页并只出现一次；`no996_brand` 新增 `purpose: placement`，只返回素材引用与固定/自动规则。应用自写的成片镜头不会被当作可复用模板镜头提取。隔离 Chromium 已验完整链路（引导→跳过→资产页→上传压缩→预览切换→保存→用于本片→放入时间轴→本地页面内容）。

## 2026-11-28 日志排查（未发布）

- 11 月 27 日一个项目连续报 84 条媒体探测 404。素材引用未被改写；源码现在让原生编辑器继续收到逐项 404，但将全局异常横幅降为每项目每分钟一条诊断，避免淹没其他故障。此前品牌存储名与空白项目创建报错已有源码修复；SSE 警告尚无可复现的产品故障证据。原桌面待用户验收。

## 2026-12-02 缺素材与思考强度（未发布）

- 波形端点确认素材缺失时保留 404，不弹全局红条；项目内合并显示重新链接指引和「AI 帮我修」。隔离 Chromium 用空白临时项目验证两种 WAV 路径重复 404、原生聊天预填及零发送。现有草稿不覆盖，可复制修复请求。
- No996 推理强度改读网关公布的能力：固定模型显示共同支持的档位，Auto 无声明时走服务默认。中转仓库已修复失效的运营默认值导致的提前 400；显式不支持的档位不重发，向用户说明如何换档或换模型并附请求编号。网关、协议和 OpenAPI 定向测试及 Go vet 通过；插件构建和 `npm run check` 通过（894 项通过、3 项跳过）。未部署或安装到原桌面。

## 2026-12-02 项目改名与旧对话（未发布）

- Studio 改项目名只写项目 ID 对应的显示名，不移动目录、不重建会话；顶部、项目库和剪辑区使用同一显示名。Windows 隔离 Chromium 用临时项目实测首轮对话前和绑定已有对话后改名，路径与 ID 不变，刷新后正常接回指定对话。旧版已移动目录时保留历史并拒绝在旧路径发送。40 项定向测试通过；构建及完整检查通过（897 项通过、3 项跳过）。未加载原桌面或发布。

## 2026-12-02 视频创作模板（进行中，未发布）

- **R1 已完成**：视频创作新对话默认优先 High——仅当目标模型确实公布 high；显式选择 Low/Medium/「跟随服务」保留；旧记录无档位选择不擅自迁移；普通 DSH 工作区与全局默认不变。原生会话测试覆盖 High、无 High 模型、显式跟随、旧记录四种情况。
- **T1 已完成**：配方升到 v2，可选 `slots`（text/image/video/audio）；v1 配方原样可用。场景净化器新增受控的 `<video>/<audio>`（仅 assets 内哈希命名本地文件，无外部地址）；`applySlotValues` 校验必填槽、路径与资产元数据，编译产物自包含；编译页自动为视频静音循环播放，配方本身不存无值属性。
- **T2/T3 核心已完成**：`src/film/template-analysis.mjs` 从已保存项目的真实结构推出槽位（observed），从成片切点与时长用内置组件重建草稿（inferred），并如实列出无法还原项；成片上限 5 分钟 / 500 MiB / 12 段。RPC 新增 `template:recipe-slots` 预览槽位；`template:recipe-save` 保存的模板现在自带槽位；`template:local-create` 接受文本槽值生成新项目。
- **T3.5 媒体槽导入已完成（Host 侧）**：`template:local-create` 接受用户选择器传来的图片/视频/音频字节（≤8 MiB，按内容哈希命名），校验媒体类型、base64 完整性与槽位匹配后写入新项目，失败给 `RECIPE_SLOT_MEDIA_UNSUPPORTED`／`RECIPE_SLOT_TOO_LARGE`／`RECIPE_SLOT_INPUT`。修复了提取配方时资产缺字节数的旧缺陷。
- **未完成**：模板库/市场页签与创建向导 UI（需重放固定版壳补丁）、成片本机选取与抽帧/转写接入、市场首发内容、绘画适配。计划见 [模板功能实施计划](topics/video-to-template-plan.md)。
- 本轮定向测试：配方/槽位 13 项、分析 4 项、RPC 3 项、原生会话 12 项通过；未发布、未安装、未在原桌面验收。

## 2026-12-02 开屏常用语与 .motion 计划（进行中）

- **A-P1 Host 侧完成**：新增首屏引导选择器（空项目／有片段／仅分镜三组稳定 id，只认真布尔，不读聊天不调模型），经 `chat:starters` RPC 提供给壳，facade 白名单与拒绝路径均有测试；点击仍只填草稿不发送。
- **A-P1 壳侧完成**：新增 `StarterPrompts` 组件，空对话时在输入框上方渲染最多三个按钮；只认 Host 给的 id，未知 id 丢弃，取不到就不显示。点击仅填入草稿并聚焦，不发送。中文与英文各补九条文案，日/韩/西暂回退英文。A-P2 的「模板」入口先改为可执行的一句话（「用模板开工：先看看本机有哪些模板」），配合只读模板工具让 Agent 真能照做；直接打开模板库留给 T4。壳已重建并重新打包快照，补丁系列 78 个。
- **B-P1 完成（Host 侧）**：`src/film/motion-package.mjs` 安全解包 `.motion`：拒绝加密、符号链接、路径穿越、绝对路径、重复条目、超限体积；清单只认 1.x 规范，未知参数类型丢弃而不是猜；素材按内容哈希登记；保真度等级（L1/L2/L3/L4）由产物推导，代码只被识别、绝不执行。
- **B-P2 完成（Host 侧）**：`src/film/motion-recipe.mjs` 把读到的包变成可编译配方 v2——声明的参数变槽位、素材按内容哈希变图片/视频/音频槽；名字永不当路径用；只有参数与素材、没有结构时仍可生成（画幅缺省 16:9 并说明）。RPC `template:local-import-motion` 已接，恶意包与缺清单都有明确错误码。
- **B-P4 完成**：模板库新增「导入 .motion」（文件选择器，24 MB 上限，Host 侧 128 MB），导入后如实显示保真度、槽位数量、代码许可与未还原项；只读工具 `no996_template` 让 Agent 能查模板与槽位，导入入口 UI 已接。
- **B 系列其余未开始**：`.motion` 解包、清单校验、参数与素材映射、保真度分级、导入 UI；计划见[模板扩展计划](topics/template-extensions-plan.md)。

- **T4 向导已浏览器验收**：实跑 `--recipe-only` 通过——保存配方、导出/导入 ZIP、点「用此模板创建」弹出槽位表单、点「创建」经 `template:local-create` 打开新项目，控制台 0 错误。
- **T4 分类现状（更正）**：示例页原本就有「No996 模板 / 示例」两个 pane（`examplesPane`，`ProjectsLibrary.tsx:469`），官方模板与 OpenFilm 示例片已分开；本轮未再改，避免重复造一层页签。模板内部再按类型分组属于可选打磨，没有做。
- **T4 创建入口完成**：模板库标题右侧「＋ 创建我的模板」展开两条路径说明（从已有项目另存 / 导入 .motion），并可直接选 .motion 文件；不假装一键生成模板。
- **T4 部分完成（页签 + 向导）**：本地模板区拆成「我的模板（数量）」与「模板市场（可选）」两个页签，导入、向导、分享都在我的模板页；官方模板仍在示例页上方。模板库「用此模板创建」改为槽位向导——按模板声明的槽位逐项要值，文本留空则保留占位、图片/视频/音频从本机选取（字节随创建一起提交），必填缺失就地提示；不再是一键丢进占位内容。
- **B-P3 部分完成**：配方可选记录来源（kind/id/保真度/许可），导入的模板在库里保留 L1–L4 徽章与代码许可，列表与只读工具都能读到；1.0-rc.1 未公布场景结构，因此结构级还原仍不做，徽章如实显示为 L1/L2。
- 本轮重建壳后补丁系列仍 78 个，隔离浏览器冒烟无错误；定向测试 22 项通过。

- **T6 适配层完成（未接真实绘图服务）**：`src/film/template-cover.mjs` 只在显式同意下画封面；提示词只含标题、说明与画幅，页面源码与素材字节不外发；只接受 ≤2 MiB 的 png/jpeg/webp，按内容哈希命名；失败不重试、不落盘。真实后台需等网关提供图像模型路由，当前以 mock 测试。
- 本轮定向测试 3 项通过。

- **R2 发布候选（未发版）**：`npm pack --dry-run` 实测 0.22.0 → 131.6 MB tarball / 5070 条目 / 解包 329.9 MB，其中 `node_modules` 268.3 MB（来自 bundledDependencies：openfilm、zod），vendor 42.2 MB（含壳快照 231 个文件），tests/ 与 patches/ 未进包，无密钥类文件。体积是既有打包策略的结果，本轮未改动；要缩小需单独决策是否继续 bundling。
- 版本号保持 0.22.0，未提交、未打 tag、未发布。

- **T5 工具链完成（内容待定）**：`src/film/market-index.mjs` 从真实 ZIP 字节算哈希并生成/校验市场索引（version 1、≤100 项、id 唯一、只接受 http(s)）；`node scripts/market-build.mjs <folder> --base-url …` 一条命令产出索引，已在临时目录实跑验证。首发哪三套模板、授权与托管位置需要你决定，代码侧不再拦路。
- 本轮定向测试 2 项 + CLI 实跑通过。

- **T5 首发方案已写**：[模板市场首发方案](topics/template-market-first-release.md)（三套候选、授权写法、ZIP 与索引产出步骤、上线自检、需你确认的三处）；内容本身仍等你拍板。
- **发版草稿已写**：`CHANGELOG.md` 新增「未发布 — 视频创作默认 High 与模板提炼（候选）」一节，按用户可见变化列条目并写明兼容性；版本号未改。

- **模板手册补齐**：`docs/TEMPLATES.md` 增加「另一套：本地模板（配方）与 .motion 导入」，说清随包模板单元与用户配方的区别、内容哈希素材、创建时传值方式与保真度规则，避免两套模板系统被混为一谈。

- **封面「让 agent 设计整张」定为禁用（用户决定）**：上游 `CoverDesigner.tsx:548` 的可用性改看 `studioHost.askCover`，本仓库不提供该能力，因此入口保持灰显并显示「暂未接入」；「生成画面」照常可用（走网关生图）。不引入「聊天之外的后台任务」这一层，理由是成本高且未被真实需求验证。
- **注入层 `ask()` 只服务修复类请求**：`ask({kind})` 仅在 `kind==='repair'` 时把文本交给外壳写进聊天草稿，封面类请求直接返回 false，不会再横插进输入框；独立页面（无父窗口）回退到本页编辑器，`--media-recovery-only` 场景通过。
- **封面绘制 Host 侧已接（无界面入口）**：`template:cover-draw` 需 `consent:true`，走 `drawTemplateCover`，封面作为普通资源入库；生成器由控制器注入 `voiceBridge.generateImage`（网关 `/v1/images/generations`）。界面暂不暴露，避免与禁用决定冲突。
- **发布体积结论（用户确认）**：131 MB 可接受，不再为 bundling 做改动。
- 本轮定向测试 3 项通过。

## 立体翻页书模板（未发布）

- 「从示例开始」新增两个入口：**立体翻页书**是五个可重排片段的横竖双版，章节文本、插图、拉片和音轨分开；**立体翻页书 · 原作完整版**保持 38.2 秒连续横版、原始 3D 场景/定格效果、16 条纸带字幕与两条原始 WAV。原作场景内道具仍是一个 3D 合成，不能当作独立 UI 图层。仅代码验证，原桌面由用户验收。

## 待真机验（源码完成 ≠ 可以用）

- **2026-11-23 13:1x 浅色/深色跟随 + 官方图标 + 去开发中（0.21.21，源码完成，待重建 + 真机验）**：
  1. **切换器下拉框跟主题**：`sidebar-editing.mjs` 里菜单/弹窗/提示条/视图选项弹层把背景写死为 `var(--bg-elevated, #232325)`——宿主 token 表里没有这个名字，于是永远回退深色，浅色主题下仍是黑面板。改为 `var(--dsw-alias-bg-overlay, …)`，边框改 `var(--dsw-alias-border-l1, …)`；错误色 `${'#e07b5a'}` 改走 `--dsw-alias-state-error-primary`。回归测试 `sidebar-editing-rows.test.mjs` 新增用例锁死禁止再用那两个不存在的变量名。**已真机确认问题**（用户截图：浅色主题下「工作区/剪辑区/整理剪辑历史」浮层是黑底）。
  2. **设置左栏图标改官方 App 图标**：原来 `SettingsNavIcon` 用白环裸字形 + 猜 `data-theme` 上色，猜错即隐形、16px 下发虚。改为 esbuild `loader: {'.svg': 'text'}` 内联 `icon.svg`（深蓝圆角底＋白字形＋橙箭头），自带不透明底→深浅主题一致，无主题嗅探。**待真机验**：切换浅色/深色，设置左栏图标都清晰可辨。
  3. **删「（开发中）」**：`locale/zh.json`、`locale/en.json` 描述去掉开发中字样；`tests/settings-section.test.mjs` 新增用例禁止用户可见文案再出现开发中/In development/beta。
  - 上一版（0.21.20）的设置页唯一界面**已真机确认**：设置左栏「不加班工作台」行出现、新卡片页可打开、登录弹窗正常（用户截图）。

- **2026-11-23 10:1x 听写采集挪进 DSH 主框架 + 绑定对话回归工作区列表（0.21.12，源码/壳快照/client 完成，待重启真机验）**：
  1. **听写**：读 DSH 安装包确认桌面麦克风策略只授主窗口主框架（`isMainFrame` + `dsh-app://app` + audio），子框架无条件拒绝且永不弹窗——此前 `micDenied` 的根因，Windows 隐私设置页配置无效（桌面应用走总开关，不逐应用列条目）。修法：工作台点麦克风 → 外层 DSH 页面代录（[frame-capture.mjs](../src/studio/frame-capture.mjs)，16 kHz 单声道 WAV、120 s 上限自动收尾、录音不落盘不进日志）→ 经校验消息桥交回工作台帧 → 仍走工作台自己的 ASR（与 DSH 听写模型/开关互不相干）。主框架代录不可用时回退帧内自采；拒绝原因按原五类映射并照常上报 `dictation-mic-failed`。测试：`tests/frame-capture.test.mjs`（6 例：WAV 头/采样率/时长/RMS、拒绝原因、上限自动收尾、垃圾 id、麦克风释放）、`tests/panel-capture-bridge.test.mjs`（接线 + 外来来源拒绝）。**待验**：完整重启后在工作台点麦克风直接可用（桌面端自动放行，无需任何设置）。
  2. **会话**：剪辑区绑定的对话不再从工作区列表隐藏（移除 `hiddenSessionIds` 机制），工作区行与剪辑区行打开同一条 DSH 会话，不再诱导复制会话导致历史分叉。测试：既有 editing 路由用例回归；ARCHITECTURE §2.1 已更新。**待验**：影片项目的对话出现在工作区列表且点开即完整历史，左右操作互相同步。
- **2026-11-23 03:1x 听写提示关闭按钮归位（0.21.11，源码 + 壳快照完成，待重启真机验）**：中文麦克风提示等长文案下，提示条用 `flex flex-wrap ... justify-between`，文案占满一行后把动作组（`×`）挤到下一行左端，与上方 turn 错误卡片的右侧 `×` 不一致。改法：上游 `apps/desktop/chat/src/App.tsx` 的 `dictationNotice` 文案 span 改 `min-w-0 flex-1 break-words`、动作组 `shrink-0`，去掉 `flex-wrap`，`×` 固定在右侧。已重跑上游 `build:shell` → `build-official-shell` → 换快照（备份 `.dev/shell-backup-pre-02111-20261123-031800`）→ `patches:split`（70 个补丁）→ `shell:bake`。回归：`tests/shell-extras.test.mjs` 断言产物含新排版、旧排版消失。**待验**：完整重启后在桌面 GUI 用临时项目触发一次麦克风提示确认 `×` 在右。
- **2026-11-23 01:1x 插件启用失败（已修）**：`Cannot access 'studioCliGuard' before initialization` —— CLI 守卫的 `const` 放在 `createDiagnoseRoute(...)` 之后、却在之前作为值传入，装配期触发 TDZ；`apply()` 抛错使插件整块不激活，页面所有 RPC 变 503（`OFFICIAL_RPC_FAILED chat:load / agent:attach`）。修法：守卫在 `log` 之后、任何读取者之前创建（与 `router.mjs` 拆出的理由一致），`start()` 仍延后到 host-start 块。新增 `scripts/smoke-apply.mjs`（`npm run smoke:apply`，已并入 `npm run check`）：可调用 Proxy ctx 真正执行 `effect(fn)` 走完装配；**已用临时回退证明它能抓到该 TDZ**。

- **2026-11-22 强刷接回 / 删除同步 / 听写诊断 / 改名反馈（本工作区源码，未换壳快照、未重启）**：
  1. **强刷接回**：Host `attach` 在回合仍在运行时保留该回合的页面 key 并返回 `activeTurn`；新增只读 `agent:running` 供 `localAgents.running()` 使用，页面据此把正在跑的回合放回（不再重复发送）。忙冲突由 503 改为 409（不再触发底部红条）。测试：`tests/dsh-native-agent-service.test.mjs`（adoption 用例）、`tests/official-facade-events.test.mjs`。
  2. **删除同步**：`official-chat-store.deleteConversations` 在项目写队列内一次提交「删对话 + 清回合 + 更新 last/revision」，非法 ID 拒绝、冲突不回退为清空；路由只清目标对话的原生会话（`resetConversation`），成功后经事件 Hub 发 `conversation_deleted`，聊天页立即重读列表。测试：`editing-routes`、`official-chat-store-delete`、`shell-live-refresh`。
  3. **听写**：麦克风失败分五类（策略禁止/被拒/无设备/无法启动/环境不支持），提示按类给出，只上报错误类别。**宿主页面策略是否放行麦克风仍需在桌面 GUI 实测**。
  4. **改名**：偏好写盘失败不再被吞，接口回 `persisted:false`，侧栏保留输入并提示「重开后可能恢复原名」。
  5. **预览**：影片解析问题按行列出（先修第一条），缺标签不再挤成一句话；损坏提示保留换行。
  6. **导演预设**：系统提示新增 AUDIENCE FIRST，导演技能新增情绪线（`emotionArc`）与钩子兑现；分镜支持可选 `emotionArc` / `audienceBeat` / `hook`，旧分镜照读。
  - **壳与校验**：`vendor/official-shell` 已替换为最新构建（旧快照备份在 `.dev/shell-backup-20261123-000910`），`npm run shell:bake` 已重烤主题，`npm run check` 全绿（781 项）。**仍未真机验**：桌面需完整重启以加载新 Host 与新壳；重启后要复验强刷接回、删除同步、麦克风、改名与影片解析提示。
- **2026-11-23 官方 Studio 误开 / 编辑被撤销**：
  1. **不再打开浏览器**：Host 进程设 `OPENFILM_NO_BROWSER=1`（内核自带开关），`host-start` 日志多一个 `cliBrowser` 字段；Agent 用 shell 跑 CLI 也继承。
  2. **不再起第二个 Studio**：新增 [CLI 守卫](../src/studio/studio-cli-guard.mjs)，在 4747 上按内核认可的 health 形状（`product`/`version`/`home` 哈希/`filmOrigin`）回应 CLI，并把 `open` 变成「回工作台」的提示；`look`/`render` 在缺 `.film/opened` 时的自动 `open` 也走同一守卫。**实测**（临时项目 + 临时 home）：CLI 退出 0、不写 Studio home（只有它自己的 `key`）、不写 `.film/opened`、不起第二个 Studio、不弹浏览器。`NO996_STUDIO_CLI_GUARD=off` 可关；真人自己的 Studio 已在 4747 时守卫让位（日志 `occupied`）。日志：`studio-cli-guard` / `studio-cli-guard-hit` / `studio-cli-open-blocked`。
  3. **提示词与工具**：系统提示禁止用 shell 调 `openfilm look|render|open`；`no996_cli` 被拒时说明为什么；`no996_film` 在 Studio 运行时提醒直接改写 film.html 会让未保存编排失效。
  4. **编辑不再只能二选一**：编辑被外部改写撤销时，Studio 横幅新增「先存一份」下载 JSON，并写明这些编辑只存在页面里、刷新即丢。
  - **校验**：`npm run upstream:verify -- --dir .dev/verify-checkout` 在干净固定版 checkout（715c3a6）上重放 **70/70 补丁全部成功**；`npm run upstream:verify` 在已打补丁的工作树上原本会报 70 个冲突，现在改为明确提示改传 `--dir`；`npm run check` 全绿。facade 补了 `running()` 用例（只接本项目的合法条目、无项目/被拒返回空）；听写失败分类抽成 [mic-failure.mjs](../src/native/mic-failure.mjs) 并测“只记类别、不记文本/未知码”；系统提示补两条守门测试（AUDIENCE FIRST 在动效标准之前、禁止 shell 跑 CLI）；`no996_cli` 补“为什么拒绝”的测试。
  - **待真机**：重启后确认 CLI 不再弹页面、4747 被 CLI 守卫接住（`studio-cli-guard` 日志）、横幅出现「先存一份」。守卫状态已进 `POST /api/no996-openfilm/diagnose` 的 `cli` 字段（`held`/`occupied`/`disabled`），`occupied` 另记 `studio-cli-guard-occupied`。**残留已清理**：那次 bug 的 4132/32264 已停止，4747 空闲；实测守卫在 4747 上 `held`、health 的 `home` 哈希与本机一致、`/api/open` 返回改名提示（不接管项目）。`~/.openfilm/run.json` 仍留着指向已退出进程的旧记录，CLI 探测失败后会回落到 4747 守卫，不需要删它。


- **0.19.12 桌面项目创建修复**：代理启动失败不再污染其他入口；桌面回环地址与端口有针对性回退，创建与监听故障统一结构化记录。先在 Apple Silicon Mac（报告中的平台）及 Windows DSH 桌面用临时项目验证「复制开工」「空白开工」和诊断导出；不要以 Windows 自动化代替 macOS 真机。

- **2026-11-20 剪辑聊天（0.19.0，已发布源码与包，真机验收仍待做）。** 已核对本机 desktop profile 指向本工作区 `link:`，固定版 OpenFilm 壳已重建，补丁重放和测试通过。此证据不等于正在运行的桌面已加载新 Host，也不等于真实模型、搜索或安装技能已验收。
- **源码变更**：模式/当前模型独立于用户正文；支持手动切换、切回 Auto 归初始阶段和模型动态更新实际阶段。活动行收口，窄栏容纳失败状态及可展开的网页/命令详情；推理切换使用实际档位并保留默认。`/` 与「＋ → 技能」共用选择入口，分剪辑预设与 OpenFilm 已安装两组。实现与限制见[架构](ARCHITECTURE.md#23-聊天桥实时模式和显式技能)。
- **验收**：在 DSH `0.2.2-rc.5` 完整重启后用临时项目：① 窄栏触发搜索失败并展开原因、结束后重开历史，确认无覆盖/残留思考；② 切换不同档位的模型、手动→Auto→阶段变化，确认模式与模型不进入用户气泡；③ 验证两组同名技能互不覆盖、OpenFilm 停用后不可选/不可发、未引入全局 DSH 技能。
- **重连与恢复待复验**：桌面临时会话连续跨两次凭据续期，再断网重连；确认接回原回合、不重复发送、不残留思考，并检查预览全屏和命令详情。区分主动取消与健康探针真正超时，不把探针未计入失败写成通过。
- **2026-11-20 模板精简与壳补丁重排（0.19.11）。** `replica-film`（原"知识大赏"入口）整包移除、`_kit/replica` 复刻单元删除，模板说明改为按需读取（手动放入的外部模板可搜索不可执行，对照项目指令无新模板块）；上游壳补丁系列重排至 80 个并重建快照（登录门、引导、账号、示例画廊、项目库、导航、品牌等界面补丁更新）；登录/游客会话保持、偏好、Studio 插件面/影片视图桥接、素材库检索等 bug 修复；新增 `dev:up` / `dev:dsh` 本机联调脚本。源码已就绪，**待真机**：桌面重启后核对模板列表无复刻入口、登录/游客流程与示例/项目库页面表现。

- 已发布的 0.16.1 在项目页会调用嵌入桥未实现的 `takeLink()`，导致编辑器白屏；本工作区已补齐 0.4.0 的桌面深链兼容接口（嵌入模式不接收 OS 深链），并补回「从示例开始」的翻译。修复纳入 0.16.2；隔离浏览器已验证编辑器渲染与示例引用，DSH 桌面待验。

| 项 | 怎么算验过 |
|---|---|
| 0.4.0 升级整链 | 装 0.16.3 → 整应用重启 → 侧栏「视频创作」打开、旧对话续接原 DSH 会话、同项目两个对话互不串、审批与取消有效、项目改名后历史仍在；补丁重放与壳快照一致性已由 `npm run upstream:verify`、`patches:check`、`upstream:status` 覆盖，但这些不是真机证据 |
| 会话隔离 | 同项目开两个对话各说一句，互问"刚才说了什么"：都只知道自己那条 |
| 剪辑与动效身份与注入链 | 问"你是谁/这是哪个仓库"：答 No996 Studio 的剪辑与动效搭档，不出现版本号、MIT、四层界面 |
| 原生项目 / 示例入口 | 没有项目时看到「我的项目 / 示例」窗口（不是片型卡片）；No996 模板在示例页内；「复制开工」建项目并打开；在片中点「从示例开始 → 参考」，消息里带示例引用而不是新建项目 |
| 分镜到时间轴 | 丢一段口播视频：先转写 → 出分镜 → `op=plan` 说清还缺哪个片段 |
| 免费转场整链 | 在一个真实临时项目里：搜「渐变/故障」→ 取用 → 放到相邻切点 → 抽帧看到覆盖 → 导出 MP4；锁轨/版本冲突应被拒绝并说明 |
| 表面收敛与更新提示 | 设置→服务商只留 OpenFilm/No996/本地；语音抽屉默认精选；顶栏无社区入口；升级后不自动弹更新说明，About 仍可查 |
| 拖放附件可发送 | 从资源管理器拖一段 mp4 进对话：附件 pill 为 ready（无 `describePaths` 失败）、可发送；松手后「松手即可附上」遮罩消失 |
| 技能隔离 | 剪辑预设组与包内注册目录一致，不列 Office/imagegen 等全局技能；另行显示启用的 OpenFilm 技能。`/diagnose` 显示预设技能根与注入情况。 |
| 环境查看页 | 打开插件详情页「剪辑环境」，核对预设、技能和影片工具；填写项目 ID 能查询指令链与预算，不以历史固定数量验收。 |

## 下一步

- [工作台统一升级方案](topics/local-models-and-native-capabilities-plan.md)：可编辑成片、素材取用、口播转写、本地模型与存储、原生搜索。
- 工作台整合的既有验证：源码快照与 46 个上游补丁已重建并在干净的固定版本检出验证可应用；原快照备份在忽略目录。免费页面转场整链已跑通（`node scripts/transition-frame-check.mjs`）：官方库搜索「glitch」→ 取进临时项目 → 带版本守卫放到 3 秒切点（2.88–2.94 秒覆盖切点，2.80 秒仍是上一镜，3.20 秒已是下一镜）→ 真实导出 6.0 秒 MP4（h264_nvenc，52 KB）；素材未授权、锁轨、版本冲突、空回执和丢失回执都有拒绝路径与测试。示例引用的上游草稿编码到 Host prompt 已用固定版上游源码和 mock 桥测试；模板扩展目录的发现及复制、创建后附加记录失败的回执已测。
- 隔离壳窗口检查（`node scripts/workbench-window-check.mjs`）：无项目时直接进入原生「我的项目 / 示例」窗口，No996 模板在示例页内、没有独立片型门；「复制开工」真实建项目并在编辑器打开（时间轴 shot-01/6s、shot-02/7s）；在片中点「从示例开始」→「参考」后，发送的消息里出现 `<studio_references>` 和示例名，而不是新建项目；1120×760 窄窗无横向溢出。**仍未在当前 GUI 验收**：这些是在 `.dev` 隔离 Studio + mock Host 下用无头 Chrome 完成的。
- 两支基准片（`node scripts/benchmark-films.mjs`，证据在 `.dev/benchmarks/<时间戳>/`）：口播片 34.6 秒、1920×1080、带本机中文配音（Huihui，离线合成）；动效片 18 秒、1920×1080、带合成音垫；两条都由固定版 Studio 导出真实 MP4（h264_nvenc），ffprobe 复核时长/分辨率/音轨，口播非静音（-27.8 dB），动效片帧差由 11.77 降到 0.04（开场动效成立）。**这是无头/服务端证据**，不等于当前桌面 GUI 里手点一遍。
- 隐藏迁移：运行时表面隐藏脚本、CSS 规则、公告偏好写入和「更多技能 / 从示例开始」点击屏蔽都已删除；隐藏项改由 `NO996-UPSTREAM` 上游补丁承担。**待真机**：原 GUI 刷新后入口、语音抽屉、设置→服务商、顶栏菜单与更新提示的实际表现。
- 本机已装 **0.16.1**（registry 包，内置 OpenFilm 0.4.0；`installed-studio-probe.mjs` 在 profile 里按 Host 方式拉起 Studio 并拿到 `0.4.0` 健康响应）。pnpm 11 的安装脚本闸门：profile 的 `pnpm-workspace.yaml` 需要 `allowBuilds` 放行 `ffmpeg-static` / `protobufjs`，否则 `dsh plugin add` 退出码 1（包其实已装好），见 [发布手册](playbooks/publish.md) §5。**整应用重启后**设置→关于应显示 OpenFilm 0.4.0、兼容行同步 0.4.0。
- 本机调试安装（用户已授权，非发版）：已撤掉 `shell-ui` 扫 header SVG 的品牌注入；同版本 `file:` tgz 需 **先 remove 再 add** 才会解压新包（仅 add 会沿用旧内容）。备份见 `${profile}/package.json.bak-*`。回滚：`dsh plugin --profile desktop add @newbiecheng/no996-editor@0.15.34`。
- 本地安装踩坑并已修：首版包只拷了 `openfilm` 目录，pnpm 对 `file:` 安装会按 `package.json` 重装依赖并清掉未声明的嵌套 `node_modules`，`playwright-core` 随之丢失，Studio 起不来（日志 `studio-warm-failed STUDIO_START`，面板 503）。修法：`playwright-core@1.61.1` 声明为本包依赖、`scripts/pack-tgz.mjs` 把每个 bundled 包的依赖树嵌进自己的 `node_modules`、新增 `tests/native-dependency-declarations.test.mjs` 守住“OpenFilm 的运行时依赖必须在本包声明”。修后在 profile 里用 `scripts/installed-studio-probe.mjs` 按 Host 的方式加载 Studio 并拿到健康响应（端口 50730），证明 503 根因已除；仍需重启应用才能让运行中的进程换上修好的包。
- 尚未发版：改版本号、提交、推送、`npm publish`、tag/CI 都等用户当轮明确要求；见 [发布手册](playbooks/publish.md) 的授权边界。
- XXX 表面收敛 + 不加班配音：0.15.25 修了 `env` 空串导致 provider 被官方 silently drop。见 已归档。**待真机**：重载后 `openfilm get list` 应见不加班已连接；配音抽屉精选有复刻+平台；Speak / `openfilm_get` tts → `assets/audio/vo`。
- 本机依赖兜底提示词：FFmpeg / 转写下载失败可「复制兜底提示词」→ 贴 DSH 主会话开完全访问；Host 按 Win/macOS+arch 填 artifact 与路径。入口：EnvironmentNotice、空态 ASR、首次向导。**待真机**：故意断网装失败 → 复制词含正确平台文件名 → 主会话装好后「重新检查」通过。
- 下载停滞切换源：FFmpeg/ffprobe 与 SenseVoice 下载无总时长上限；连接约 20s 无响应、或已开始传却 **30s 无新字节** 则中止当前源并试下一个（`src/host/download-stall.mjs`）。**待真机**：故意卡死某一源，应在约 30s 后切源并继续/报齐失败。
- 游客模式：登录门「游客进入」→ Host 内存游客会话（无 token、不打账号服务）；账号条显示「游客模式」、积分 0；「退出游客」回登录门。重载插件后游客失效。**待真机**：断网/国外打不开账号服务时仍能进工作台调试。
- 空态转写模型提示：未装本地 ASR（`/api/local-models` 无 installed）时，「AI 剪辑员工」下显示短提示；「去安装」打开设置→服务并尽量打开本地服务；可复制兜底提示词。**待真机**：无 SenseVoice/Whisper 时见提示；点开能装；装完刷新后提示消失。
- 对话中断修复：Host + 壳已 bake；另修了 RecoveryGate 假死循环（探 `/api/health`、忽略 abort）；Host `openfilm_*` 不再落到 ephemeral `working`（「正在处理」），而是可见工具行。**待真机**：重载插件后新一轮应看到转写/分镜等工具行；ticket `active` 不再每 ~9s 涨；长轮 `-32603`。「这段对话已经很长了」按 **token 用量 ≥85%** 触发，不是盯着屏幕的时间——上一轮超长思考/工具结果顶到上下文上限后就会出现，开新对话即可。
- 工作台配色 / 强调色 / DSH 全局同步已拆除（设置项、`shell-ui` 注入、iframe postMessage、`dsh-global-theme`）。品牌皮肤 `assets/theme` 仍在。
- 清配色后 20s 无 boot：品牌 logo `MutationObserver` 死循环（非 Settings About）。观察器已修；Settings About A1 已重新接回（`SettingsModal` + i18n，撤 `tuneAbout`）。**待真机**：重载后能进工作台；设置侧栏「兼容 OpenFilm」、关于「基于 OpenFilm 开发」、语言说明「不加班剪辑…」。
- 作曲栏底部上下文用量与思考强度即时同步：原生壳（`ContextUsage.tsx` + bake）在 `used === 0` 时不再渲染进度圆弧（消除 12 点方向 2px 误导黑点），`0 < share < 1%` 显示 `<1%` 与最小可见弧段；Host `syncUsage` 在 `contextPressure` 为 0/缺失时回退 `contextBreakdown`；`attach` 时补齐缺失选项并把会话已存 `agentPrefs`（含思考强度）即时同步到 Host，空白会话 `selectThinking` 通过 `store.setSelection` 持久化且 `official-facade.mjs` 优先使用稳定 `meta.sessionId`。**待真机**：打开历史对话即见真实用量或干净空环；未发消息前切换思考强度后刷新/切走再切回，菜单与实际请求仍保持新档位。
- 分镜 → 时间轴自动落地：需要 OpenFilm 的片段创建接口；在那之前 `plan` 只报 `missing`。
- 模板按需读取：用桌面临时项目验证 9:16 空白画布、包内模板复制及打开、手动放入的外部模板可搜索而不可执行；对照项目指令确认没有新模板块。分镜可视化另行设计。
- 不加班工作台统一 API Key（`is_default` 不可删除可轮换）+ `no996/auto` 智能路由（支持图片理解）+ DSH Web Search/Fetch + Studio 生图/配音/搜网/预留视频桥接 + 右侧工作台首页抽屉（扣费明细/可调模型费率表/默认密钥卡片）。**待真机**：登录后首句对话自动选用 `no996/auto` 并签发默认 Key；发送图片可正常识图与扣费；右侧抽屉实时展示积分明细与模型费率。
- **连续生长动效 v2、内置 Vibe BGM、「完成后自动导出」二级开关与品牌化全量素材工具层**（当前工作区 `0.18.0`）：
  1. `WorkModePill` 弹层底部新增「完成后自动导出」开关（`autoExport` 默认关，按 `(projectId, conversation)` 持久化并广播 `mode_update`）；`no996_export` 对 `video/gif/audio/slides/nle` 强制要求 `autoExport === true` 或 `explicitUserRequest === true`（`stills/poster/subtitles` 放行）。
  2. 内置 Vibe 科普剧场曲目 `We Never · 若如初见`（26 KB 实测拍点 `vendor/media/bgm/vibe-we-never.rhythm.json` 随包分发；音频实体按需多源校验 SHA-256 缓存在 `$DSH_HOME/no996-openfilm/media/bgm/we-never.mp3`），`no996_audio` 支持 `bgm-list` / `bgm-install` / `extract` / `duck`（-12 dB 人声闪避）；`no996_assets` 新增 `inspectUrl` / `fromUrl` 网页图片安全抓取（SSRF 防护）。`replica-film`（原「知识大赏」入口）已整包移除，产品列表与提示词注入不再提供该选项。
  3. `_kit` 连续舞台引擎（`motion.js`、`vibe-canvas.js`、`page.mjs`、`templates-build.mjs`）支持 `continuousStage`、2.5D 相机视差、6 类生长转场、因果交互与对话/声纹/首尾帧组件；`vibe-explainer` 已重构为 8 镜单镜头连续生长 `stage.js`（零 `drawWipeBand`），无头 Chromium 6 切点帧抽检通过。
  4. **动效设计四大核心原则**与**剪辑师六阶段工具/素材库调用时机表**已锁定至提示词、`storyboard.mjs`、`openfilm-director/vibe-craft/motion/editing` 与 `docs/MOTION.md`。
  5. **工具前缀品牌化与全量花字/字体/滤镜/双源模板打通**：Host 21 个工具统一暴露 `no996_*`（UI 活动行同时兼容识别历史 `openfilm_*`）；新增 `no996_fonts` 扫描系统/项目/内置 OFL 字体；`no996_library` 补齐 `wordart`（41 款花字）/`textmotion`（31 款）/`motion`（64 款）/`layer`（5 款）/双源 `template`（不加班模板 + 官方 14 套）检索与 `inspect` 配方透视；`no996_clip` 支持通过 Studio `/edit` 直接 `insert` / `preset` / `remove` 花字、字体、LUT 滤镜与关键帧。
  **待真机**：DSH 桌面端重启后核验 `WorkModePill` 二级开关、`no996_*` 活动行、`no996_fonts` / `no996_library` / `no996_clip` 联动、以及 `no996_audio` 首用安装 `we-never.mp3`。

## 明确不做

预览/渲染沙箱、余额展示、技能卡、macOS/Linux 真机验收。不要把待做写成已完成。
