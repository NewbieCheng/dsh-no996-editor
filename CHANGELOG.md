# 更新记录

> 新版本只记录用户可见变化、兼容性和必要迁移；故障细节见 [排障手册](docs/playbooks/incident.md)。历史条目保留原貌。

## 0.28.0 — 制片模式按钮、按模式加载与设置页合并

- 输入框工具行（「工作区内修改」右边）新增**制片模式**：自动 / 导演设计 / 批量制片 / 制片执行 / 快速对话，只在该剪辑预设的会话出现，换别的预设不占位置。模式按会话记住，刷新还在；同一菜单里可开「完成后自动导出」。
- 原生会话里的模式不止是按钮：**每次模型请求都会带上一行「会话模式」**（模式 / 当前阶段 / 自动导出），预设提示词里那套工作流规则现在真的读得到。自动模式下模型用 `no996_mode` 推进阶段（问答 → 设计 → 执行）。
- **按模式发工具**：快速对话 8 个、导演设计 14 个、批量制片 14 个（要写剧本，按规划集）、制片执行全部 23 个；模式读不到时仍然全发，绝不让模型在要干活时发现工具不见了。修掉一个静默 bug：原先按 `.phase` 读取一个从不存在的字段，导致按模式裁剪实际上一直发全部工具。
- 设置页合并：「后台保留」和「剪辑台驻留策略」本来是同一个开关的两套写法（两处存储、两个执行点），现在只有性能页一个控件，选择同时驱动页面卸载与重建判定；旧值在第一次打开设置页时自动对齐。
- 设置页去重：账号信息只在页签上方那条常驻横条里出现一次（游客提示并入副标题）；「运行状态」不再重复放「管理技能 / 管理模型组件 / 诊断信息」三个跳转按钮——顶上就有页签。
- 兼容：无用户工程迁移；不新增网络权限；没有该预设的会话完全看不到新控件。


## 0.26.5 — 模板市场卡片与列表双视图

- 模板市场新增「卡片 / 列表」切换：卡片看封面，列表一次比较多条（缩略图、分类、画幅、时长、下载）。选择记在本机，下次打开还是同一种。
- 市场卡片开始显示封面图；没有封面的条目退回纯文字卡片，不再是一块空白。
- 封面地址只接受 https 绝对地址，市场索引里的相对路径不会进入界面。

## 0.26.4 — 模板市场下载登录与限次

- 市场里下载模板包需要先登录工作台账号；列表、详情和封面仍然公开浏览。未登录时市场会明确提示去登录，不再报成「市场不可用」。
- 同一账号的模板下载按小时和按天限次，防止一次把整座模板库搬走；被限流时提示等待时间。其他下载（素材、导出）不受影响。
- 免费模板也带账号令牌下载，与付费模板走同一条鉴权路径。

## 0.26.3 — 模板市场分页与 0.26 系列改动

- 模板市场索引改为按页读取：服务端返回 `total` / `has_more`，插件按页取完整个目录，不再只看到前 100 条。

## 0.26.3 — 项目入口、服务和后台设置（本地候选）

- 新建／打开项目改为紧凑双栏；选择后打开原项目、确认创建副本或导入本地模板，移除两处体验演示入口。
- 剪辑区底部把创作账号、设置、诊断合为一行；工作区恢复原 DSH 账号行。诊断支持按级别筛选、搜索及展开详情。齿轮可打开工作台设置、剪辑工具设置或重新加载剪辑台。默认切出时保留剪辑页面并暂停状态轮询；也可确认关闭后台保留，返回时重新连接。
- 设置账号卡使用视频创作台 SVG，游客／未登录为灰、正式登录为橙。配音服务只留一个账号入口；模型列表不再显示 OpenFilm 官方连接和模型，保留可独立连接的第三方服务。
- 剪辑提示移至顶部居中并自动关闭；详细状态、上游原因和关联编号只在诊断里查看。后台媒体探测和实时连接重试只记日志。
- 模板市场索引改为按页读取：服务端返回 	otal / has_more，插件按页取完整个目录，不再只看到前 100 条。
- 不迁移项目、模板或会话，不改变盘外目录的浏览权限。

## 0.26.1 — 项目打开与宿主诊断（本地候选）

- 诊断日志从 DSH 左下角独立打开，不依赖剪辑页面或项目就绪；可刷新和复制脱敏快照。
- 项目读取超时后可在原项目重试，不重新登记项目。浏览器超时与代理等待可用同一编号关联。
- 模板市场索引改为按页读取：服务端返回 	otal / has_more，插件按页取完整个目录，不再只看到前 100 条。
- 不迁移项目、模板或会话，不改变盘外目录的浏览权限。

## 0.26.0 — 实时舞台演示

- 「新建项目」可创建内置实时舞台演示。用原生剪辑对话改标题、调整播放速度和设置一条字幕；舞台直接绘制，支持拖动、播放、保存和撤销。普通项目不迁移。
- 演示不执行第三方模板代码，不支持运行时声音及导出。

## 0.25.6 — 视频创作台、创作扩展与模板解析

- 移除「返回 DSH／显示模式」的独占顶条；在设置中切换显示模式。嵌入态前进／后退和会话标题左移，工作区目录不再被替换为产品图标。
- 「视频创作台」设置新增能力开关、本地 Markdown 技能和创作提示词。技能按轮选用，提示词可设项目默认。不会执行导入脚本或安装线上技能。
- 手动模式由用户控制；助手导出使用一轮一次的确认，自动导出仍默认关闭。手动导出和既有项目不受影响。
- 拆分 `.motion` 解析适配器，模板只提供可分页查询的结构参考，不再包含旧的项目提示词写入逻辑；不迁移已有影片、模板或会话。

## 0.25.5 — 嵌入剪辑区侧栏与主题统一

- 嵌入模式使用 DSH 左侧的一套项目与对话导航。剪辑区顶部只留一处搜索，「项目库」「资源库」收在菜单内，「新建项目」保留独立图标。
- 剪辑区左下角固定显示「我的工作台」、积分、剪辑设置和诊断日志；切回工作区或恢复 Studio 原导航时，DSH 原账号入口恢复。
- 嵌入模式跟随 DSH 的亮暗主题，不覆盖沉浸模式已保存的外观偏好。无需迁移项目或对话。
- 本地复测版：剪辑区展开搜索时收起旁边两个操作，关闭搜索后恢复。侧栏菜单贴边时自动翻转和限宽，上下文用量卡不会被聊天栏边缘裁切。「整理剪辑历史」移入剪辑区菜单，工作区切换菜单只保留两种视图。
- 编辑器标签旁增加文件夹加号「新建项目」，沿用模板／空白项目对话框，不与「新建编辑器标签」或「新建对话」混用。

## 0.25.4 — 大型 `.motion` 模板与批量导入

- 「我的模板」可多选 `.motion`，确认一次后依次导入并保留原内容；个别失败不会阻断其余文件。
- 使用模板时默认不展开槽位，可直接用默认内容建片。高级设置按场景筛选、分页滚动，宽屏双列、窄屏单列，每个槽位可单独替换。
- 配方上限提高至 2048 个槽位、64 个场景和 512 项素材；单个 `.motion` 上传仍限 24 MiB。「从已有项目制作模板」的选择上限不变，无需迁移。

## 0.25.3 — `.motion` 导入与 Auto 上下文窗口

- 我的模板支持导入原生 No996 和可公开复用的 MotionGit `.motion`；导入时显示进度、可编辑程度与失败原因。受保护的个人包在未接入发布方授权导出前不会转换。
- No996 Auto 使用后端公布的保守窗口。目录刷新后旧会话也能更新；没有已确认的窗口时不再显示 128K。
- 保留模板市场积分解锁、限时免费与原有项目/会话，不做数据迁移。

## 0.25.2 — 模板市场按积分解锁、限时免费

- 视频模板（.motion 素材包）可由运营设置解锁积分；同一账号只扣一次，重复下载免费。
- 支持「限时免费截止」：到期前所有人免费，到期后按标价扣积分；默认全部免费。
- 插件在安装付费模板前先用当前账号解锁，积分不足会明确提示；免费模板无需登录。

## 0.25.1 — Auto 思考档位、识图与续聊修复

- No996 Auto 显示后端公布的低、高、最高，后端默认优先高；视觉通道不支持推理时仍可看图。
- 修复多工具会话续聊时的协议错误；图片附件读取失败会提示重新添加，不再当成纯文字发送。
- 读取网关公布的上下文窗口；不为未公布窗口的 Auto 假报 500K 或 1M。

## 0.25.0 — 官方视频模板市场直连、发布版关闭游客模式、账号有效期与新手引导

- **编辑器显示模式**：Windows 桌面下剪辑区默认整窗显示，原生标题栏保持原样；顶栏一行提供「← 返回 DSH」与「沉浸模式／嵌入模式」下拉，也可在「设置 → 通用 → 显示模式」切换，选择被记住，切换不重载剪辑台。
- **项目侧栏直接列出会话**：展开项目即读取该项目的历史会话并可直接打开，不再要求先打开项目；确实没有历史时只显示「暂无对话」，项目右侧的「＋」仍可新建。
- **新建项目与模板入口收拢**：固定居中窗口，首屏为两张空白画布大卡加四款内置模板；「模板市场」直连官方源并保留自定义地址，「我的模板」用卡片展示；移除重复的「离线示例」页签，素材仍在「资源库／扩展包」。
- **新手引导改为指向真实按钮**：5 步聚光灯加鼠标指针，完成或跳过后不再自动弹出，可从设置重播；项目卡片无成片画面时显示占位缩略图而不是空白。
- **官方视频模板市场直连**：在「本地模板与分享 → 模板市场」新增「连接官方模板市场」一键接入 `market-index.json` 与「前往官网浏览模板」外链；`template:market-install` 原生支持 `.motion` 与 `.no996-template.zip` 双格式（均校验 SHA-256）。
- **发布版彻底关闭游客模式**：正式包（`dsh.releaseBuild === true`）登录门隐藏「游客进入」且 Host 侧拒绝 `enterGuest`（`403 GUEST_DISABLED`）；本地开发可通过 `NO996_OPENFILM_ALLOW_GUEST=1` 显式开启。
- **账号有效期到期处理**：支持后端 `AUTH_ACCOUNT_EXPIRED`（403）自动清理本地会话并透传到期提示文案。
- **分步新手引导（支持设置重看）**：新增 3 步非阻塞引导卡（选模板/导入 → 对话剪辑与预览 → 保存与导出），首次进入自动展示并持久化 `onboardingCompleted`，支持在「设置 → 常规 → 新手引导」随时重新查看。
- **品牌文案清理**：清理本地模型缓存与诊断日志提示中的用户可见 `OpenFilm` 残留字样（保留内核版本归属与许可）。
- **拆包发布**：主程序以精简包发布（不再内置离线素材目录），离线素材目录改为独立包 `@newbiecheng/no996-assets-offline`，在「扩展包」下载安装。
- 兼容性：基于 OpenFilm 0.5.2 内核，升级不迁移或重写既有影片、会话、模板与预设。

## 0.23.0 — 视频创作默认 High、自有影片做模板与 .motion 导入

> 版本号未改，尚未提交或发布。这是给发版人看的草稿，条目按用户可见变化写。

- **视频创作默认 High**：新对话只在目标模型确实公布 high 时才默认用它；显式选择的低/中/「跟随服务」保留；旧记录不迁移。普通 DSH 工作区与全局默认不变。
- **模板带可替换槽**：配方升到 v2，可声明文字/图片/视频/音频槽；v1 老配方原样可用。创建时逐项填写，文本留空保留占位，媒体从本机选取后按内容哈希落盘。
- **自己的影片变模板**：已保存项目按真实结构提炼；成片按切点与时长用内置组件重建，并明确标注哪些还原不了（上限 5 分钟 / 500 MiB / 12 段）。
- **导入 .motion**：安全解包后只取参数与素材，代码绝不执行；导入时如实显示保真度（L1–L4）与代码许可，列表里保留徽章。
- **开屏常用语**：空对话给出三句可点的话，随项目状态切换；点击只填入输入框，不自动发送、不产生费用。
- **模板市场工具链**：一条命令从真实 ZIP 生成市场索引（SHA-256、id 唯一、仅 http(s)），内容与托管仍由发版人决定。
- **可选封面绘制**：只在明确同意下调用；提示词只含标题、说明与画幅，页面源码不外发；当前未接真实绘图服务。
- 兼容性：升级不迁移或重写既有影片、会话、模板与预设；新增能力都有独立开关或默认安全路径。

## 0.22.0 — 原对话续聊、双比例创作与可复用模板

- **续聊回到原处**：工作区按原生会话 ID 打开精确对话；刷新、断线和迟到回执不会串到其他影片，也不会自动重发需求。
- **四套示例独立横竖屏**：Vibe、纸纹讲堂、手绘笔记、动效风格都提供竖屏默认和横屏布局。标题、字幕、图解与形状保持可编辑，不用旋转竖屏冒充横屏。
- **Vibe 口播制作**：可从文稿拆分语义镜头，选择默认音乐、上传音乐或关闭配乐；上传音乐本地测拍，字幕按口播时间码进出，实测拍点只驱动镜内重音。
- **品牌记忆与 Logo**：品牌统一放在「我的工作台 → 全局资产 → 品牌」，账号与余额仍在同一菜单的账号区，游客也能先配本机品牌。左侧填名称、上传或拖入 PNG／JPG／WebP（本机按原比例压缩），选择「Logo＋名称」或「单 Logo」；右侧按横竖屏、深浅底和角位即时预览。首次在项目页出现一次可跳过的提示，聊天框不再有入口。影片保存自己的品牌快照与位置，换全局设置不改旧片；「Logo＋名称」生成的是 Logo 与名称两个独立可编辑元素的本地镜头。
- **项目创建与设置修复**：修复桌面品牌设置存储名称不被接受、空白项目创建把内部错误误报为权限问题，以及从本地配方创建时缺少当前工作台连接的问题。
- **本地模板与分享**：项目标题菜单「另存为本地模板」只提取选中镜头、占位和直接资源，不复制整个项目。分享 ZIP 默认移除私人品牌和配乐；导入只接受数据配方，市场索引可配置、刷新并校验安装。
- **可复用创作包**：场景组件与确定性动效运行时拆为两个源码包，模板继续生成自包含的静态影片页。
- **媒体缺失提示**：批量探测不到素材时只保留项目级诊断，不再刷全局异常横幅；缺失的素材仍由编辑器按实际状态处理。
- 兼容性：升级不迁移或重写既有影片、会话和模板；首次进入 0.22.0 会显示一次更新介绍。

## 0.21.21 — 浅色/深色跟随、官方图标、去掉开发中字样

- **切换器下拉框跟随主题**：工作区/剪辑区切换的菜单、确认弹窗、提示条、视图选项弹层此前把深色写死（`--bg-elevated` 不在宿主 token 表里，回退成 `#232325`），切到浅色主题仍是黑面板。现在背景与边框优先取宿主 `--dsw-alias-bg-overlay` / `--dsw-alias-border-l1`，旧深色值只作兜底，深浅两套主题都正常。新增回归测试锁死，禁止再写这两个不存在的变量名。
- **设置左栏图标换成官方图标**：原来只用白环裸字形，靠猜主题决定颜色（猜错就几乎隐形，16px 下细线条也发虚）。现在直接用官方 App 图标（深蓝圆角底＋白字形＋橙箭头），自带不透明底色，切换浅色深色完全一致，无需任何主题嗅探。
- **清掉「（开发中）」**：中英文插件描述都不再标开发中阶段。
- 兼容性：升级无迁移步骤；只改界面呈现，不动账号、会话、影片与模型配置。

## 0.21.20 — 剪辑环境搬进 DSH 设置（唯一界面，详情页同源复用）

- **设置里多了一行「不加班工作台」**：账号状态、本地视觉组件、预设与隔离技能/影片工具，成为 DSH 设置里独立一页，左栏有行、点开即用。实现逐行对照真机上已正常露出的 `dsh-agy-link` / `dsh-codex-subscription`：只注册一个 `settings.section` 追加槽（无 icon 槽、无 `ctx.styles`、factory 仅 require react、inject 保持 `['slots','locale']`），行图标走 bundle `icon` 字段，不碰任何官方页。
- **插件详情页不再是两套皮**：详情页（`plugins.bundle.config`，按包名 key 隔离）复用同一个新设置组件，旧的纯文本诊断墙（`env-section.mjs`）已删除；全插件只有一个设置界面。
- **展开项默认收起**：技能清单、影片工具清单均为折叠面板，默认合上，点开再看；样式只用官方主题 token，亮色/暗色都成立；登录走二级弹窗（账号/密码/人机验证），弹窗就地 fixed 渲染。
- 兼容性：升级无迁移步骤；不改账号、会话、影片与模型配置。

## 0.21.12 — 听写采集挪进 DSH 主框架、绑定对话回归工作区列表

- **听写真正能用了**：DSH 桌面端只把麦克风授给主窗口主框架，嵌入式工作台作为子框架被策略直接拒绝（`micDenied` 且无任何弹窗可开），这就是此前怎么配置 Windows 设置都无效的根因。现在点工作台的麦克风按钮由外层 DSH 页面代录音频（桌面端自动放行；浏览器打开时由浏览器弹授权框），录完经既有校验桥把 16 kHz WAV 交回工作台，转写仍走工作台自己的 ASR（与 DSH 的听写模型/开关互不相干，未在 DSH 侧安装也不受影响）。主框架代录不可用时回退到原来的帧内采集，行为不劣化；120 秒上限到点自动收尾，录音从不落盘、不进日志。
- **绑定对话回到工作区列表**：剪辑区绑定的对话不再从 DSH 工作区会话列表隐藏——工作区行与剪辑区行是同一条 DSH 会话的两扇门，两边天然一致，不用再复制对话到主聊天里找历史（复制会分叉历史，此前的 `(1)` 副本不再需要，删除与否由你决定）。
- 兼容性：升级无迁移步骤；不改会话与影片数据，不改变两个语音转文字模型的任何配置。

## 0.21.11 — 麦克风权限提示关闭按钮归位

- **提示条关闭按钮归位到右侧**：麦克风权限等听写提示条在长文案（如中文提示）下，`×` 曾经换行掉到左下角，与上方「OpenFilm closed…」提示的右侧关闭不一致。现在文案区自动伸缩换行、关闭按钮固定在右侧，长短文案都在右端关闭。
- 兼容性：升级无迁移步骤；只改界面排版，不影响会话、影片与权限设置。

## 0.21.0 — 强刷接回原回合、删除对话即时同步、听写五类提示、导演情绪线与不再另开 Studio

- **刷新/断流后接回原回合**：回合仍在后台跑时，刷新页面会按对话与回合身份把这一轮放回并继续显示，不再显示“已中断”、也不会把同一条需求重发；重发遇到占用的冲突改为可读提示，不再弹全局红色错误条。
- **删除对话即时同步**：在工作区左栏删除对话，右侧剪辑区立刻移除该对话，其他对话不受影响；迟到保存不会再把它写回来，也不会一删误清全部。删除失败会给原因码，不会假装成功。
- **听写失败按类提示**：麦克风起不来时提示区分“页面策略禁止 / 被拒绝 / 没有设备 / 无法启动 / 环境不支持”，日志只记类别，不记音频与文字。
- **改名失败不再静默**：改名写盘失败会保留你的输入并说明原因；成功但磁盘不可写时会提示“重开工作台后可能恢复原名”。
- **影片预览问题逐条列出**：`film.html` 有解析问题时按条显示、先修第一条，不再挤成一句像连接错误的提示；损坏时仍保持换行可读。
- **Studio 编排可留底**：外部改写 `film.html` 导致 Studio 里的编辑被撤销时，横幅新增「先存一份」，可把当前编排下载成 JSON，刷新或切换项目前不会只剩“恢复/丢弃”两个选择。
- **导演预设先想观众**：系统提示与导演技能新增情绪线（给谁看、开场、钩子、转折、兑现、结尾），分镜支持可选的 `emotionArc` / `audienceBeat` / `hook`；钩子必须在后面兑现，动效只在改变含义、感受或节奏时保留。旧分镜照常读取。
- **不再自动打开官方页面、不再另起一个 Studio**：命令行式调用内核 CLI（`openfilm open` / `look` / `render`）不再弹浏览器，也不会在同一项目上拉起第二个 Studio；工具层只保留只读动词，取画面仍用 `no996_frame`。
- 兼容性：升级无迁移步骤；旧分镜与旧历史只读兼容，不自动重写。

## 0.20.0 — 视觉模型拆分按需安装、统一模型与存储账本、工作台独立 ASR/搜索、本地听写与 P0 可编辑成片

- **视觉权重拆分（`@newbiecheng/no996-models-vision@0.2.0`）**：将 `portrait.onnx` / `face.task` / `person.tflite` 从主包剥离至独立数据组件包，由 Host 受控按需拉取至 `$DSH_HOME/no996-openfilm/model-store/vision/`（镜像优先回退 npmjs，SHA-256 校验、单飞锁与 Stall Watchdog、离线 `.tgz` 导入、旧缓存一键迁移、`MODEL_IN_USE` 保护），主包彻底禁止后台静默下载；`onnxruntime-web` 与 `@mediapipe/tasks-vision` 随核心提供。
- **统一模型与存储账本（`ModelCatalogService`）**：设置 →「扩展包」「存储 → 工作台自用」「存储 → 本地模型」与 DSH 插件环境卡共享同一 Host 账本；物理文件去重与 `places.app` 精确对账，杜绝双倍计算与虚高大小。
- **工作台独立语音转写与联网搜索**：`asrChoice`（支持 `本地 · SenseVoice` / 云端 / `off`，无权重缺失静默回退）与 `searchSource`（`dsh` / `no996` `no996_web_search` via `tools.restrict/guard`）严格隔离于 `openfilm-video-editing` 工作台偏好，不改 DSH 全局设置且不影响 `web_fetch`。
- **对话框本地语音听写**：Composer 右下角新增麦克风听写按钮（16 kHz WAV 仅送本机 `SenseVoice`；`appendDictation` 于 IME 组字后增量安全追加入 Lexical 树尾部并独立成撤销步）。
- **可编辑成片 P0 与抠像授权**：新增 `checkEditableDeliverable`、`no996_clip(op='layer')` 非破坏性层级覆盖、模板图标/右下角按钮统一对齐、消息 `StudioRef(kind='layer')` 回跳选区修复、`VisionAuthStore`（防模型伪造 `confirmed=true` 及源文件陈旧授权）。
- **兼容性**：升级无需手工迁移；旧 `~/.openfilm/cache/vision/1/` 缓存可直接只读复用或通过面板一键迁入。

## 0.19.12 — 桌面项目创建修复与跨平台诊断

- 桌面代理遇到次级回环地址不可用时改走主回环地址；首选端口占用时换临时端口。某一入口的启动失败不再阻断其他入口的模板复制和空白开工。
- Mac 和 Windows 共用诊断字段：记录监听组件、回环地址、系统错误码、回退动作和 Trace ID；项目创建日志区分目录准备、文件写入和上游登记。登记结果不确定时不自动重试。
- 无需迁移项目或会话。

## 0.19.11 — 模板精简、壳补丁重排与登录桥接修复

- **模板体系精简**：移除 `replica-film`（原"知识大赏"入口）整包及 `_kit/replica` 复刻单元；产品列表与提示词注入不再提供该选项。模板说明改为按需读取：手动放入的外部模板可搜索、不可执行。
- **上游壳补丁系列重排至 80 个并重建快照**：登录门、首次引导、工作台账号、示例画廊、项目库、导航、品牌标识等界面补丁更新；客户端同步重建。
- **Bug 修复**：登录/游客会话保持（记住登录）、偏好读写、Studio 插件面与影片视图桥接、素材库检索等。
- 新增 `dev:up` / `dev:dsh` 本机联调脚本（工作区开发用，不进发布包行为）。
- 兼容性：升级无迁移步骤；已建项目的模板与历史只读兼容，不自动重写。

## 0.19.0 — 剪辑聊天修复：模式、思考收口、搜索记录与模型档位

- **工作模式移出用户消息**：模式/阶段/自动导出开关不再拼进用户正文（用户气泡只剩原文），改为走剪辑预设的模型上下文；手动切换、切回 Auto 归初始阶段，旧历史中的前缀只读兼容、不重写。
- **思考与回合可靠收口**：回答结束、失败或取消后不再残留「正在思考」；迟到帧不重开已终结的行；无结果的工具标「未收到结果」/「已中断」，不再冒充成功。
- **网页搜索有据可查**：联网搜索在活动区明确显示「已联网搜索」（不再误标「已搜索文件」），可展开看查询、状态、结果摘要与来源链接，刷新/重开后仍在；`web_fetch` 单独标「读取网页」。
- **模型与思考档位统一回显**：切换模型不再因重放旧档位弹出假 503；手动选档位即时回显且切对话/刷新保持；档位冲突给业务提示、不再弹全局红条。
- **`/` 与「＋ → 技能」同一入口**：分「DSH · 剪辑预设」（导演/剪辑/动效/Vibe）和「OpenFilm · 已安装」两组；选中只加引用标签，发送时 Host 复核可用性；不引入全局 DSH 技能。
- 兼容性：升级无迁移步骤；旧历史只读兼容，不自动重发或重写。

## 0.18.0 — 对话稳定、连续生长动效 v2、内置 BGM 与品牌化全量素材工具

- **对话状态与自动重连**：本地凭据到期改为原 iframe 内静默续期，不再每 30 分钟整页重载丢聊天；聊天流短暂断开自动重连续传（按帧序号有界补发，不重发请求、不新建会话），恢复后与 Host 对账真实回合终态；「思考/回合/任务」分开收口，答完不再停留「正在思考」；预览全屏修复（被宿主拒绝时窗口内放大兜底，不再弹全局红条）；工具行可展开命令详情，输入框上方按数量显示执行状态；聊天历史保存失败带原因码。
- **连续生长动效 v2 与内置 Vibe BGM**：`_kit` 舞台引擎支持连续生长场景（2.5D 相机视差、6 类生长转场），`vibe-explainer` 模板重构为 8 镜单镜头连续生长；内置曲目《We Never · 若如初见》（拍点数据随包分发，音频首用时按 SHA-256 校验安装），`no996_audio` 支持 bgm-list / bgm-install / extract / duck 人声闪避；`WorkModePill` 新增「完成后自动导出」二级开关。
- **工具品牌化与全量素材库**：Host 工具统一 `no996_*` 前缀；新增 `no996_fonts`（系统/项目/内置 OFL 字体扫描）；`no996_library` 补齐花字 41 款、文字动效 31 款、动效 64 款、图层 5 款与双源模板检索及 inspect 配方透视；`no996_clip` 可直接插入/移除花字、字体、LUT 滤镜与关键帧；`no996_assets` 新增 inspectUrl / fromUrl 网页图片安全抓取。
- 兼容性：升级无迁移步骤；界面活动行仍兼容识别历史 `openfilm_*` 工具名。

## `@newbiecheng/dsh-no996-editor` 0.17.15 — 新 npm 包名

- 安装命令、DSH 组合包标识和界面安装指引统一改用新包名。旧包不会自动迁移到新包；请先停用旧包再安装新包，影片与会话不需要迁移。

## 0.17.15 - 同 0.17.13（0.17.13 卡在 registry 暂存态，换号重发）

- 内容与 0.17.13 相同：修复包内 `package.json` BOM。0.17.13 的 PUT 被 registry 记为已暂存但查不到、发不过去，按"同一 name@version 不可复用"处理换号重发。

## 0.17.14 - 修复安装包 package.json 的 UTF-8 BOM（可安装）

- 修复 0.17.12 包内 `package.json` 带 UTF-8 BOM 导致 DSH 拒绝安装的问题（发布脚本的 PowerShell `Set-Content -Encoding utf8` 会写 BOM，现改走 Node 重写 manifest；发版闸门新增 BOM 检查）。0.17.13 仅停留在 registry 暂存区未正式发布，由本版替代；功能与 0.17.12 相同。

## 0.17.12 - 纠正 npm 元数据（仓库链接、License）

- 修复 npm 页面显示错误的仓库地址与 License：`repository` 改为新仓库 `NewbieCheng/dsh-no996-editor`，`license` 为 `GPL-3.0-or-later`。功能与 0.17.11 相同。

## 0.17.11 - 不加班工作台品牌与 GPL v3

- 更名为「不加班工作台 · No996 Editor」，README 重写产品定位与能力；OpenFilm 仅在末尾致谢处保留一次提名。
- LICENSE 改为 GNU General Public License v3（或更高版本）。
- GitLab Package Registry 弃用，npmjs.org 为唯一包源；发布与更新流程见 docs/playbooks/publish.md。

## 0.17.1 - 品牌改名与 npmjs 发布通道

- 插件改名为 @newbiecheng/no996-editor（不加班剪辑 / No996 Editor），发布通道改为 npmjs.org，GUI 版本检测可正常识别更新。
- DSH 兼容下限放宽到 >=0.2.1。

## 0.17.0 —— Vibe 科普创作能力全面产品化与 4 档智能工作模式

- **首推模板与创意升级（`vibe-explainer`）**：新增并置顶首推 `vibe-explainer`（Vibe 科普剧场，1080×1920 竖屏 8 镜 42 秒全物理动效样片与双轨无重叠拟音轨），示例画廊卡片新增「首推」徽章；同步升级 `paper-texture`、`replica-film`、`sketchnote`、`motion-styles` 4 个既有模板的提示词引导与运行时工具链（`paper-texture` 内置 `vibe-overlay.js` 支持人脸避让高亮贴片），鼓励 AI 基于主题原创物理隐喻而非死板套壳。
- **跨项目可复用 AI 创作工具矩阵（纯 Node.js + FFmpeg，零 Python 依赖）**：
  - `openfilm_rhythm`：内置 Radix-2 FFT + 多频带 spectral flux + DP 节拍追踪 + RMS 能量高潮/Drop/静音谷识别，写入 `.film/rhythm.json` 缓存与静态 `assets/rhythm-data.js`。
  - `openfilm_sfx`：确定性 48kHz 立体声 12 类拟音合成器（`hit`/`thud`/`click`/`tick`/`pop`/`whoosh`/`down`/`up`/`bell`/`crack`/`typing`/`wood`），自动分轨零重叠或 `-1.2 dBFS` 混音母带输出。
  - `openfilm_kit`：将 `motion.js`（新增 `shake`/`slam`/`steps`/`pulse`/`wipeBand`/`carryPose`）、`vibe-canvas.js`（6 大物理隐喻组件 + 拍点呼吸）、`vibe-overlay.js`（口播/实拍避脸浮层）以及 14 套风格/124 张镜头卡灵感向任意项目开放一键检索与装配。
  - 随 `openfilm-vibe-craft` 技能提供「6 步创意编导法」与「100 分动效与转场自检标准」（≥80 分过闸）。
- **左侧对话 4 档工作模式联动切换（`WorkModePill` + `openfilm_mode`）**：
  - 在对话输入栏底部状态行（模型选择旁）新增可见工作模式药丸：`智能自动` / `快速对话` / `导演设计` / `制片执行`。
  - AI 可按任务复杂度与素材盘点情况自动切换执行阶段并实时推送 `mode_update` 同步到前端；选择「导演设计」时先全盘盘点素材、输出「导演视觉与动效设计卡」并保存 `.film/storyboard.json`，等待用户确认后再进入制作。
- **分镜契约拓展**：`.film/storyboard.json` 新增 `slam`/`kinetic-type`/`metaphor-*`/`wipe-band`/`carry-pose` 动作词汇与可选 `explain`、`carryFrom`、`sfx` 字段。
- **兼容性**：不迁移或修改用户既有项目与会话数据；所有新增能力均位于插件 Host 与共享 `_kit` 层，保持 OpenFilm 0.4.0 内核零改动。

## 0.16.3 —— 修复工作台切换，新增本地视觉工具

- 修复 DSH 内的剪辑、放映和画布模块跨源加载，切换保持当前影片和原生对话。
- 左侧项目对话可调用本地人物抠像预览和人脸位置分析：前者返回透明单帧 PNG，后者返回采样帧的人脸框及关键点。不做身份识别、不改源素材或时间轴。
- 顶栏、设置和资源中心统一为不加班账号；暂时隐藏社区，保留素材库、本地模板及示例引用。

## 0.16.2 —— 修复视频创作打开项目时白屏

- 补齐 OpenFilm 0.4.0 嵌入桌面桥的深链接口，避免打开项目时报 `takeLink is not a function`。
- 恢复对话栏「从示例开始」的本地化文案；免费素材检索和 DSH 原生对话保持原样。

## 0.16.1 —— 升级 OpenFilm 0.4.0（工作台平台化），保留 DSH 原生对话

> 0.16.0 只是本机构建、从未发布；这里是 OpenFilm 0.4.0 的首次发布版本。

- **内核与界面一起到 OpenFilm 0.4.0**（上游 tag `v0.4.0` / commit `715c3a6`）：`dependencies.openfilm`、`vendor/official-shell` 快照（manifest 版本+commit+逐文件 sha256）与 `official-shell.mjs` 的 `OFFICIAL_COMMIT` 三处 pin 同步；47 个上游源码补丁全部在干净 0.4.0 检出上重放通过（`npm run upstream:verify`）。
- **右侧对话仍是 DSH 原生会话**：不切到 OpenFilm 自带 Agent、不走 ACP。`(项目 ID, 对话 ID) → 原生 sessionId` 映射、`openfilm-video-editing` 预设、审批/取消/流式与工具行全部保留。
- **补丁按 0.4 新结构重写，不硬贴旧 hunk**：
  - 空对话起步页改由上游提供（0.4.0 已内置我们此前的「社区 + 素材库」卡片），本地补丁撤掉，避免两份漂移。
  - 画布/工作台入口的隐藏改到 0.4.0 的新顶栏（`shell/top-bar.tsx`）：编辑态不出现「去画布」入口，已在画布中仍可一键回编辑。
  - 账号条（含抽屉）迁入新顶栏；示例页里的 No996 模板仍走官方画廊的 `supplement` 扩展位。
  - 语音抽屉继续隐藏服务商分组（音色数据不动）；设置页脚换成「基于 OpenFilm 0.4.0」，关于页保留插件自述；社区/外链菜单项仍隐藏。
- **项目改名保留聊天**（工作区既有改动）：同一项目改名后继续沿用原对话与原 DSH 会话；复制出的项目不能继承原聊天，旧窗口也不能覆盖新记录。
- **免费素材检索保留，且不经过计费服务**：转场、特效、滤镜、文字、贴纸、音乐、音效全部是 OpenFilm 库内的 CC0 素材（`library/LICENSE.md`：可商用、可改、无需署名）。0.4.0 收窄了 agent 侧的 `openfilm get` 动词，所以 Host 自己按库索引在进程内检索这些免费项（`src/tools/library-search.mjs`），取用仍走 Studio 的 `saved/take`；`openfilm_library` 的转场 `cut` 自动放置链保持不变。收费的只有「生成」（生图/配音/生视频），素材本身不收钱。
- **`openfilm_cli` 跟上 0.4.0 的 CLI**：新增只读的 `version`（固定版本）、`skills` / `skill owner/name`（这部片可用的技能）；`look` / `render` 仍然拒绝（会启动 Studio 并可能弹浏览器），看画面用 `openfilm_frame`、导出用 `openfilm_export`。
- **兼容性**：用户已有的项目、`.film/`、`AGENTS.md` 与会话不做迁移或改写；升级只换插件与内置运行时。更新后需整应用重启 DSH，重启前先保存 Studio 未保存的编辑。

## 0.15.34 —— 错误与诊断日志中心、模板提示词注入及正式包安全隔离

- **页面内「错误与诊断日志中心」**：打通前端异常、RPC/SSE 与 Host Native Agent 全链路 `traceId` 追踪与精准定位，日志自动落盘至 `$DSH_HOME/no996-openfilm/logs/`（默认保留 14 天、上限 50 MiB 自动清理）；在红色错误条、右上角账号旁诊断图标及设置→开发者内一键打开，支持查看、筛选、复制排障报告、填入对话问 Agent 与导出 `.json`。
- **模板提示词与转场/交互打磨**：为官方预设模板补齐创作设定提示词注入（按项目同步生效）、接入素材转场与表面交互细节清理，并补齐 `playwright-core` 显式依赖以保障包内 Studio 稳定拉起。
- **正式发布包物理与运行时硬隔离**：正式包彻底剔除 `src/dev/` 等开发调试工具并加盖 `dsh.releaseBuild = true` 指纹，只保留 Electron 必需的本地登录与状态回环接口，不暴露任何开发者调试端口。

## 0.15.33 —— Host 短效 JWT 鉴权升级、`no996/auto` 即时可见与默认路由修复

- **纯 Host 短效 JWT 鉴权**：彻底移除桌面端静态 `sk-no996-` 默认 API Key 的签发、落盘与轮换/探活卡片，统一改由 Host 进程持短效 JWT（401 单飞刷新重试）安全中转所有对话（Auto 识图）、生图、语音合成/ASR、OCR 与联网请求。
- **修复 `no996/auto`（支持图片理解）可见性与默认选用**：正式账号登录/登出时主动调用 `handle.replace(['no996'])` 发布 `llm/adapters-updated` 通知 DSH 刷新模型列表，并自动将未手动锁定模型的会话切换至 `no996/auto`。
- **工作台首页面板同步升级**：移除旧版“平台统一凭证（默认 API Key）”卡片，升级为“安全会话与平台已开放能力”（接入 `ASR`、`OCR`、`TTS`、`Auto 识图`、生图与联网状态灯）；扣费流水支持显示 N 分钟聚合 `合并 ×call_count` 标记，费率表正确映射 `/api/v1/pricing/catalog`。

## 0.15.32 —— 修复 DSH `0.2.2-rc.3` 启用 `blockExoticSubdeps` 导致无法安装的问题

- **依赖规范**：将 `dependencies.openfilm` 由完整 tarball URL 改为标准版本 `"0.3.2"`（仍保留在 `bundledDependencies` 中离线随包分发），解决 DSH `0.2.2-rc.3` 下 `pnpm` 开启 `blockExoticSubdeps` 时报 `ERR_PNPM_EXOTIC_SUBDEP` 阻塞更新的问题。

## 0.15.31 —— 默认 API Key 全能力托管、`no996/auto` 智能识图路由与右侧用户计费首页

- **系统默认 API Key 与 Host 托管**：登录/注册及发送首条消息时由 Host 自动签发并持久化系统默认 `sk-no996-` 密钥（权限 `0600`、不泄露明文至渲染层），支持通过右侧面板一键探活与安全轮换。
- **DSH `no996/auto` 与联网扩展**：接入第一方 `no996` LLM Adapter（默认新对话选用 `no996/auto` 且可手动切其它模型，声明 `['text', 'image']` 模态支持附件图片理解）及 `no996-search` / `no996-fetch` 联网搜索与网页获取能力。
- **Studio 多模态桥接与 `openfilm_generate_image`**：扩展 `no996` added-provider 支持 `voice` / `tts` / `image` / `web-search` / 预留 `video`，且绝不覆盖用户手动绑定的第三方 TTS 或服务选择；新增 `openfilm_generate_image` 直接调用平台生图接口并入库 `assets/image/`。
- **右侧账号首页抽屉升级（~480px）**：提供「账号与密钥（含 5 项能力状态灯与安全轮换）」、「我的积分扣费表（AI 调用明细 + 积分流水账）」与「可调模型与费率表」。

## 0.15.30 —— 同文件夹切换对话、上下文用量与思考强度对齐、主工作区隔离

- **剪辑区同文件夹切换对话**：点击左侧「剪辑区」任意子对话行时携带目标 `sessionId` 直达对应对话，修复同项目下切换对话无响应及跨项目未定位到所点对话的问题；单条对话删除同步按 `agentSessions.deepseek` 解绑归档。
- **上下文用量与思考强度**：打开或切换历史对话时即刻绑定页面 key 并读取 `ctx.llm.resolveModelInfo` 上下文窗口与 `projections` 用量，告别 0% 空态；`probe` 透传当前会话与预览模型，思考强度展示真实中文档位（告别「默认」），模型 Pill 与 Host 实时会话严格一致，且不再因探针创建 `""` 幽灵空会话。
- **主工作区防污染**：不再在创建影片会话时调用 `workspaceRegistry.create` 向主「工作区」写入多余 `Projects`/影片文件夹，且将 `workspaceRegistry` 从顶层硬依赖降为按需读取。
- **稳定性**：补齐 `pathToFileURL` 导入、`agent-attach-failed` 客户端事件白名单与卸载时 `storageDomain` 关闭。

## 0.15.29 —— 小写 scope，恢复「版本」Tab

- **根因**：DSH `PACKAGE_NAME` 只允许小写 scope（`@[a-z0-9]…`）。`@NewbieCheng/…` 过不了校验，Host 不标 `update: registry`，插件详情页就没有「版本」区（`dsh-ops` 能显示是因为包名全小写）。
- **修复**：包名、cordis 模块名、客户端 ModuleLoader id、npmrc scope 一律改为 `@newbiecheng/no996-editor`；用户需删掉旧 `@NewbieCheng/…` 依赖后按手册重装。

## 0.15.28 —— 客户端 ModuleLoader id 对齐 scope 包名

- **根因**：包名改成 scoped 后，客户端仍用 `id: 'no996-editor'` 注册，Host 能起、侧栏「视频创作」挂不上；对照 `@michengai/dsh-archive-manager` 的 id 必须等于 npm 包名。
- **修复**：`studio-entry.js` / `client-entry.js` 的 ModuleLoader id 改为与包名一致。

## 0.15.27 —— Registry 为唯一安装通道；cordis 模块名对齐 scope

- **手册**：安装/更新/发版收敛到 [`docs/playbooks/publish.md`](docs/playbooks/publish.md)（其后删除 `release.md` / 旧跳转稿，只留这一篇）。
- **加载**：`cordis.patch.yml` 的 Host / prompt / skills 模块名改为 `@newbiecheng/no996-editor…`（与 npm 包名一致，否则 registry 安装后挂不上）。
- **用户侧**：只从 GitLab Package Registry 安装；本机 desktop 亦切离 `link:`。

## 0.15.26 —— GitLab Package Registry（DSH 原生更新）

- **包名**：`@newbiecheng/no996-editor`（带 scope，供 GitLab npm registry）。
- **发布通道**：发到 GitLab Package Registry（npm 协议），不再依赖 GitHub Release / 本地 tgz 作为用户更新源；源码主仓仍只推 GitHub。
- **清单**：`publishConfig.registry`、`engines.dsh`、`repository.url`、`manifestVersion`。
- **用户更新**：配置 `@newbiecheng` scope → registry 后，`dsh plugin add @newbiecheng/no996-editor`；之后走 DSH「版本」Tab 检测与一键更新。

## 0.15.25 —— 不加班配音真正进 openfilm get list

- **根因**：`providers/no996/provider.mjs` 的 `env: ''` 被官方 `added.mjs` 当成缺字段整份丢弃，Agent 的 `openfilm get list` 认不出不加班，只能回落到本机 edge-tts。
- **修复**：`env: 'NO996_WORKBENCH'`（占位名，不读环境变量；连接仍走 Host 登录 `ready()`）；启动时校验字段并打 `no996-voice-ready` 日志。

## 0.15.24 —— 配音抽屉默认进精选；保留全部/本地服务

- **配音空列表误会**：收藏只显示星标音色；打开配音时引导到**精选**，并保留侧栏「全部 / 不加班」（不再误藏）。
- Settings → 服务继续保留 **OpenFilm / 不加班 / 本地服务**。
- 其余同 0.15.23（no996 Provider 兼容层 + 音色库代理改写）。

## 0.15.23 —— 不加班配音进 OpenFilm；表面收敛（藏第三方服务商）

- **不加班配音兼容层**：把工作台已有的音色列表 / 语音合成接到 OpenFilm 官方 Provider 合同上（`added provider` `no996`），**不新造配音服务**。复用 `GET /v1/audio/voices`、`GET /api/v1/models/default-tts`、`POST /api/v1/ai/audio/speech`；登录态走 Host `workbench-auth`。Agent 仍用 `openfilm_get`（`voice` / `tts`），音频落 `assets/audio/vo/`。
- **音色页**：代理改写 `/api/library/voices`，只展示该账号的复刻音色 + 平台音色。
- **表面收敛（可逆，未删上游）**：隐藏音色抽屉「服务商」分类与 ElevenLabs 等第三方；Settings → 服务里**保留 OpenFilm、不加班、本地服务**，其余第三方 chips /「还有 N 个」收起；顶栏画布切换暂时隐藏。说明见 `docs/XXX-no996-surface-and-voice.md`。
- **待真机**：登录后选音色 → Speak / 对话配音 → 文件进项目素材。

## 0.15.22 —— 模板提示词可注入；文档砍掉一半

- **模板提示词注入**（[TEMPLATES.md](docs/TEMPLATES.md) · AGENTS.md §2.2）：模板目录下的 `prompt.md`（≤2 KB）
  在 `openfilm_library(kind=template, take=<id>)` 时启用：写入项目 `.film/templates.json`，并渲染进项目
  `AGENTS.md` 的生成块（`<!-- no996-openfilm:templates:begin -->`）。可叠多个、可取消；当轮由工具结果带回
  文本，之后各轮由文件保证。新增模板只需 `manifest.json` + `prompt.md`，没有注册表。
- **文档精简**：删掉 `STATUS.md`、`ROADMAP.md`、`topics/ui-plan.md`、`topics/copy-and-branding.md`、
  `features/*`、`playbooks/manual-acceptance.md`；进度只写在新的 [`docs/STATE.md`](docs/STATE.md)（一屏）。
  `docs/index.md` 重写成"六篇必读 + 按任务找"；AGENTS.md 压到 9 KB 内。脚本与测试跟着改成读 `STATE.md`。

## 0.15.21 —— 剪辑导演：一条对话一条会话、身份与指令边界、分镜契约

按 `docs/topics/agent-plan.md` 落地 P0–P4。三条决定见
ADR-0011。

**P0 会话与注入（真 bug，不是观感）**

- **一条对话 = 一条 ACP 会话**。此前 Host 侧 `entryOf(projectId)` 一个项目只有一条会话，页面的对话 id
  与 `resume` 从未到达 Host——所以新建对话等于接着上一轮聊。现在 `conversation` 随 `agent:prompt/cancel/
  session/models/thinking/select-*` 一起走，子进程内按对话 `session/new` / `session/resume`；会话 id 按
  对话存在 `acp-sessions.json`（v2，v1 自动迁移）。一个子进程仍是一个项目（MCP 令牌是进程级的）。
- **身份**：`--patch` 覆盖 `system-prompt.personaPrefix` → "你是 No996 Studio 的剪辑导演…"（≤ 400 B）。
- **指令边界**：`agent-instructions.projectRootMarkers` 增加 `.film`、`film.html`。影片文件夹成为指令链的根，
  仓库/单仓上层的 `AGENTS.md` 不再进入影片对话；`/diagnose.instructions.outside` 把本该被排除的文件列出来。
- **默认影片库**移到 Studio 自己的位置（`~/Videos/OpenFilm/Projects`），不再默认落在仓库旁。
- `/diagnose` 新增 `instructions`（persona、逐文件字节、`budget` ≤ 6 KB）与 `turns.sessions`（该项目每条会话）。

**P1 分镜契约**

- `openfilm_storyboard`：`read` / `write`（校验重叠、倒序、重复 id、未知 motion、超长屏上字）/ `plan` /
  `from-script` / `subtitles`。分镜落 `.film/storyboard.json`。
- `plan` 把分镜翻译成 `openfilm_clip` 的 `trim`/`move`，并明确列出**还缺片段的镜头**（clip 工具加不了片段，
  这一点写进输出而不是假装能加）。
- 新技能 `skills/openfilm-director`：口播优先的三段流程（转写 → 分镜 → 时间轴），与 `openfilm-motion` 分工。

**P2 口播优先**

- `src/script-plan.mjs`（纯函数）：segments → 句子（保持时间码、不跨段）→ 镜头（切在句尾、2–8 秒）→
  字幕（按字宽折行、最多两行）→ SRT。同一份转写永远给同一条切法。

**P3 模板可发现**

- `openfilm_library kind=template` 走 Host 自己的模板目录：`id/title/description/tags` 可搜，`take=<id>`
  返回该模板的 `prompt.md`（≤ 2 KB）——按需读，不进系统提示。模板目录支持每模板 `prompt.md`。

**P4 上下文预算**

- `/diagnose.instructions.budget`：常驻 = persona + 指令文件，上限 6144 字节；指南/技能/库/模板按需读。

- **已有项目也会拿到新协议**：项目里的 `AGENTS.md` 从不被覆盖，所以老项目会一直停在旧协议上。现在按 sha256
  白名单判断"这份文件是不是我们写的且没被改过"——是才升级成当前文本，人改过的一律不动。

**测试**：新增 `tests/agent-overlays.test.mjs`（persona 预算、仓库手册不再注入、链的顺序）、
`tests/storyboard.test.mjs`（校验/往返/plan/口播切镜/字幕/SRT/模板目录）、`tests/acp-session-store.test.mjs`
（按对话存、v1 迁移、坏文件降级）；`acp-agent-service` 增加"两个对话两条会话""重启后各自 resume"。
全库 724 条，0 失败。

**未验**：面板实机（两个对话的实际隔离、persona 的实际回答、分镜到时间轴的实际执行）。

## 0.15.20 —— 修"每段话都说两遍"：帧顺序才是契约；思考默认收起、最高 280px

**现象**：回答和思考都出现叠字/整段重复（"那那今天先…"、"TheThe user said…"、"辛苦了辛苦了辛苦了"），
并且上一轮的思考会出现在下一轮开头（"user 想干什么"）。

**根因：`sync` / `seal` 插队。** 0.15.19 的 tap 把增量塞进 30 ms 的队列，却把快照（`sync`）和结算
（`seal`）**直接写 socket**。于是快照先到、它概括的那些 delta 后到：页面先把快照写进行，再把 delta
追加到快照后面——每一段都被写了两遍。用真机一轮的帧序列离线重放确认：

| 帧顺序 | 文本行 | 思考行 |
|---|---|---|
| 旧（快照插队） | 340 字符（提交值 95） | 470（提交值 181） |
| 新（单一队列） | 95，与提交完全一致 | 181，与提交完全一致 |

第二个问题同理：`start` 看到新一轮时，把**上一轮**的思考 seal 立刻写出，而页面按"当前轮"落行，
于是旧思考被写进新消息的开头。

- `src/acp-stream-tap.mjs`：所有帧走同一条有序队列（`sync` 也进队列），`seal` 在 `end` 时随队列发出；
  换轮不再 seal 上一轮的思考（思考改为每个 attempt 结束时 seal，仍在同一轮内）；每帧带 `turn`。
- `src/acp-client.mjs`：转发 `turn`。
- 页面（`patches/190-local-agent-run.patch`、`160-agent-transcript.patch`）：快照只允许"同文本、更长"
  才覆盖（`preferLonger`，落在 `packages/shared/src/contract.ts`），绝不拼接；`turn` 比当前小的帧直接丢弃。
- 思考行（`patches/020-AgentActivityRow.patch`）：**默认收起**（只显示「思考了 Ns」），展开后正文最高
  280px、内部滚动，不再把回答顶出屏幕。
- 测试：新增 `tests/acp-stream-tap.test.mjs`——快照必须只概括它之前的 delta、换轮不得 seal 旧思考、
  超大思考不再整段重发。

**同一版顺手修的**：状态行把"思考"也算成在干活，和思考行各画一次「正在思考」，屏幕上出现两行一样的字。
`StatusLine` 不再统计 `kind:'thought'`（思考自己有行、自己有时钟）。

**发现但未修（写进 `docs/topics/agent-plan.md` P0）**：

- ACP 会话按 `projectId` 唯一，页面的对话 id 与 `resume` 没被 Host 使用 → 同一项目里新建对话会接着旧对话聊（串会话）。
- ACP 子进程的身份提示词是 `You are a coding agent`，且影片库放在插件仓库内，`dsh-agent-instructions`
  按 `.git` 找到项目根，把**仓库开发者手册**注入给了剪辑对话（截图里"0.15.x / MIT / 四层界面"就是这么来的）。

**未完成**：面板实机验收（用户手动）。

## 0.15.19 —— 真流式重做：tap 跟着每个存活子进程，帧带 attempt，提交接管行

**根因不是"播放"，是增量根本没到页面。** 0.15.18 的 tap 思路成立，但 `spawnArgs` 把**模型覆盖层和
tap 覆盖层塞进了同一个数组**；`ensure()` 在模型覆盖层被拒时用 `openWith([])` 重试，把 tap 一起丢了。
于是活下来的子进程没有 tap，整轮只剩提交后的整段——看起来就是"隔一会儿蹦出一团"。
证据：`plugin.log` 里 `acp-stream-connected` 全程只出现一次（05:09:26.810），300 ms 后
`no adapter registered for provider "openai-codex"` → `acp-model-fallback` → 该子进程被替换；
05:09:29 活下来的子进程没有 connected，它那一轮 `agent-trace` 的 `seen` 与 `kinds` 合计都等于 26，
即**零个 `kind:'stream'`** 到过页面。用一次性 harness 直接拉起真子进程验证：tap 能加载、能连，
一轮 33–45 个 1–9 字符的 delta，`end` 后补 seal——机制是好的，接线是错的。

- `src/studio-controller.mjs`：`spawnArgs()` 返回 `{model?, tap?}` 两个覆盖层，不再是一个扁平数组。
- `src/acp-agent-service.mjs`：模型回退只丢模型覆盖层，tap 永远保留；`entry.turnStats` 每轮统计
  delta/seal/sync/提交段数，回合结束记 `acp-stream`，有文本提交却零 delta 时记 `acp-stream-silent`
  （`tap-absent` / `connected-no-frames`），`diagnose()` 多出 `stream {connected, deltas, textCommits, lastAt}`。
- `src/acp-stream-tap.mjs`：帧契约升级为 `hello` / `start` / `delta` / `sync` / `seal`，带
  `attempt`（DSH 的 attemptId）与 `index`；`sync` 约 250 ms 或每 32 个 delta 一次全文快照，
  把丢帧的修复窗口从"回合结束"缩到 250 ms；思考的 seal 收敛到换轮时发一次，不再每个 attempt 发整段。
- `src/acp-client.mjs`：转发 `hello` 事件与 `attempt`/`index`/`sync` 字段；`hello` 是"这个子进程真的带 tap"的正面证据。
- `patches/190-local-agent-run.patch`：页面按 attempt 认领行（`rowForAttempt`），提交到达时
  `claimAttempt` 把流式的行改名成交付的 id（行 id 不变，不跳动）；`delta` 追加、`sync`/`seal` 覆盖；
  store 通知按 `requestAnimationFrame` 合并，长回答不再一顿一顿。
- 顺手：`chat-store.ts` 的既有类型错误修掉，上游 `pnpm --filter @openfilm/desktop typecheck` 重新为绿。
- 测试：`fake-acp-agent.mjs` 现在会扮演 tap（hello/start/delta/sync/seal），新增
  "live frames keep their attempt identity"（传输）与"a turn reports the live frames it received"
  （服务，含 tap 缺失时的 `acp-stream-silent`）；"模型覆盖层被拒"用例改为断言 tap 仍在。
- 文档：`ADR-0010`、`ARCHITECTURE.md` §1/§3、`STATUS.md` §2.1/§4。

**未完成**：面板实机验收（用户手动）。判据见 `STATUS.md` §4：`acp-stream-hello` 出现、每轮
`acp-stream.deltas > 0`、字是连续长出来的。

## 0.15.18 —— 面板三处：真流式输出（不再事后回放）、思考只一行、产物图只一张

**① 真流式：把 token 从看得见它的那个进程里取出来。** ACP 只发**已提交**的消息
（`dsh-acp/src/updates.ts` 的 `assistantUpdates()` 跑在 `assistant/message` 上，整段一个 chunk），
DSH 也没有 partial/delta 事件可订阅，所以「等整段到手再逐字播放」是假的——上一版就是这么做的，
看起来像弹出，不像在写。真正的 token 在**子进程**里：`dsh-agent-loop` 对每个 provider chunk 都发
`agent/assistant-stream` 帧（`start` / `chunk`(`text-delta`、`reasoning-delta`) / `end`），
`dsh-headless` 与 `dsh-api-session-controller` 就是这么拿的。

于是新增一个只跑在子进程里的小插件 `src/acp-stream-tap.mjs`：订阅这些帧，把增量写回拉起它的
Host。它靠 `--patch` 覆盖层按**绝对文件 URL** 注入（`- insert: [{id, name}]`；`- id: … name: …` 这种
写法只覆盖已存在的条目，会被 `patch: entry … not found` 跳过），端口与一次性 token 通过环境变量
下发，子进程用 loopback TCP 回连（token 不对就直接断开，别的本机进程写不进来）。

- `src/acp-client.mjs`：spawn 前先开 `127.0.0.1:0` 监听，把端口/token 放进子进程 env，收到帧后
  `emit('stream', {kind, text, seal})`；子进程退出/关闭时一起收掉。
- `src/acp-agent-service.mjs`：帧按同一个 `key` 转成 `{kind:'stream'}` 事件走 SSE。
- 面板（`local-agent-run.ts`）：`dispatch` 认 `kind:'stream'`，`LocalAgentTurn.stream()` 把增量写到
  提交后要落的那一行——段落是 `text:<turn>:<part>`，思考是 `thought:<turn>`；`end` 帧再补一次
  `seal`（整段快照），提交到达时用 `mergeStreamText` 合并（长前缀胜、重复丢弃），所以丢一帧最多
  短暂缺字，不会重复也不会错乱。
- 上一版那个「按节奏回放」的 `useRevealedText()` 已删除：现在字是真的一个字一个字来的。

**② 思考被切成 35 行。** `LocalAgentTurn.apply()` 对每个非 `agent_thought_chunk` 的更新都调
`closeThought()`，于是**每一个工具调用都关掉当前那段思考**，下一个 `agent_thought_chunk` 又开
`thought:<turnNo>:<n+1>`。一轮五十次工具调用 = 五十个「已思考」。实测存档
（`手绘笔记-…`，rev 311）一轮里有 35 行 `thought:0:N`，编号还带缺口（被合并/丢弃过）。
改为**一轮一行**：`think()` 写 `thought:<turnNo>`，关掉后再来时清掉 `endedAt` 续写，
`closeThoughts()` 取**最后一次**关闭时间，于是标签报的是整轮的思考时长。

**③ 同一张产物图反复渲染。** `assets/shell-ui.js` 的 `drawPicture()` 画完图后把锚点的
`data-no996-picture` 从 `1` 改成 `shown`，而 `upgrade()` 只认 `1` —— 于是下一次扫描（整页
`MutationObserver` + 每 2.5s 轮询）判定"没画过"，再插一张；`load` 又改回 `shown`，无限叠加。
现在用 `WeakMap` 按**链接对象**记住那张按钮（并校验它指向的路径），`shown` 这个死状态删掉。
回归 harness（同一 DOM 打桩，跑三轮 tick + load）结果：旧代码 3 张，新代码 1 张。

验证：流式链路在**离线**子进程里跑通——真的 `dsh --profile acp` 子进程 + 真的覆盖层 + 真的
loopback 回连，`acp-stream-connected` 出现，两帧增量与 `seal` 都到了 Host（`frames` 断言）。
`npm test` 692 项全过（691 pass / 1 skip）、`patches:check` 为当前、`lint --strict` 0 问题、
`tsc -p chat` 无新增错误、`resolveOfficialShell()` 对新快照哈希校验通过。**真实 token 的节奏**
还得在面板里跑一个真回合看（见 `docs/STATUS.md` 第 4 节）：字应当边写边出，不再整段弹出。

## 0.15.17 —— 橙色投放提示不再显示原始键名

0.15.10 的整页投放把文案写成 `t('composer.dropActive')`，而这个键属于 `editor` 命名空间，
于是提示框里直接渲染出 `composer.dropActive`（在浏览器里拖文件就能看到）。改为
`t('editor.dropActive')`：中文「松手即可附上」，英文 "Release to attach"。

## 0.15.16 —— 找到真因：DSH 以管理员权限运行，UIPI 拦掉了所有文件拖放

实测这台机器：DSH 主窗口进程 `pid=9684` 的令牌是 **high(elevated)**（`elevationType=full`），
而 `explorer.exe` 是 **medium**。Windows 的 UIPI 默认**禁止较低完整性进程向较高完整性窗口投递
拖放通知**，所以窗口连一条拖拽事件都收不到——DSH 自带输入框、内置浏览器、我们面板全是"禁止"图标；
同一页面在 Chrome（medium）里拖放正常。

- `host-start` 新增 `elevated` 字段（`src/elevation.mjs`，用 `net session` 判定，跨语言可靠），
  以后再遇到"拖不进去"，一行日志就能定位。
- 修法不在插件里：**用普通权限启动 DSH**（不要"以管理员身份运行"）。之后 0.15.10–0.15.15 的整页
  投放、覆盖层、路径桥会立刻生效。

## 0.15.15 —— 探针不再按类型过滤；覆盖层改成"任何拖拽都接"

0.15.14 的真机日志：`layer=host` 与 `layer=shell` 的 `boot` 都在，**拖拽时两层都没有记录**。
但上一版的探针自己带了个过滤器——`types` 不含 `Files` 就静默丢弃。而外部拖拽在 hover 阶段
`types` 完全可能是空的，于是"什么都没记"也可能是过滤器造成的，证据还是不能定论。

- 探针取消类型过滤：`dragenter`/`dragover`/`drop` 一律按形状计数上报（每形状最多 3 条）。
- 兜底覆盖层同理：只要有 `dataTransfer` 就显示，不再等 `types` 说话；覆盖层只盖住面板本身，
  不再盖住侧栏。
- 粘贴入口（0.15.14）已在真机验证可用：资源管理器 Ctrl+C → 对话区 Ctrl+V 出胶囊。
- 空态投放区加一行说明：「拖不进？Ctrl+V 粘贴，或点这里选择文件」——在用户会去拖的地方，把
  真正可用的入口写出来。

## 0.15.14 —— 探针落到 DSH 页面自己身上，另开一条 Ctrl+V 的门

- 0.15.13 真机日志证明：官方壳 frame 只有 `boot`，拖拽时**没有任何 `dragenter`**——那个框架确实
  收不到文件拖放事件。
- 上一版的 host 探针发错了端点（编辑器代理的 `/__dsh/official-rpc`，DSH 页面没有这个路由），
  所以第一次拖拽只看到半个证据链。现在有 `POST /api/no996-openfilm/drag-probe`（准入、上限、字段
  与 `client-log` 同级），探针直接发它。
- 新增 **Ctrl+V 入口**：资源管理器里复制文件，在对话区粘贴，同样走 `attachFiles`。拖放一天没修好，
  这条路一天可用。

## 0.15.13 —— 父页面接住拖放：iframe 收不到也能放进对话

- 证据（DSH 自己的源码）：`dataTransfer.dropEffect = canAcceptDrop ? 'copy' : 'none'`——它自己的
  输入框显示"禁止"是**选择不接受**，不是窗口收不到事件。
- `src/drop-catcher.mjs`：面板可见时由 DSH 页面接管文件拖拽，盖「松手即可附上」，松手把 `File[]`
  交给官方壳，走同一个 `attachFiles`。不依赖跨源 iframe 的拖放事件。
- 对话页与「素材丢这里」虚线框不再在 `dragover` 阶段依赖 `dataTransfer.types`（部分 OS 拖拽 hover
  阶段为空），改为先接受、`drop` 时按实际文件数决定。
- 诊断上报失败不再冒泡成页面红框（旧 Host 对未知通道回 403）。

## 0.15.12 —— 诊断版：拖放事件到底卡在哪一层

- DSH 页面与官方壳各自在捕获阶段监听 `dragenter`/`dragover`/`drop`，把层名、事件、`types`、文件数、
  命中标签写进 `plugin.log` 的 `drag-probe`；页面加载各写一条 `boot`。
- 新 RPC 通道 `probe:drag`（不读项目数据）。判读规则写在发布说明里。

## 0.15.11 —— 面板 iframe 不能带 sandbox

- `src/studio-panel.mjs` 的 `<iframe>` 去掉 `sandbox` 属性：Chromium 拒绝把桌面文件拖进沙箱框架，
  连 `dragover` 都不派发。URL 校验与 `allow` 列表保留。
- 真机复测仍然"禁止"——这一版只是排除掉一个原因，没有修好。

## 0.15.10 —— 整页都能拖文件进对话

- A1 补丁：对话页整页接收 `dragover`/`drop`（整页橙色高亮「松手即可附上」），空态虚线框变成真投放区
  （也能点击选文件），路径由 DSH 页面代答（跨源 iframe 拿不到桌面桥），拿不到才回落成复制入库。

## 0.15.9 —— 侧栏头部只剩一个「工作区」

## 0.15.8 —— 工作区/剪辑区开关不再无故消失，也不会把人困在剪辑区

## 0.15.7 —— 右侧自刷新的测试改读已提交的补丁系列（CI 没有 `.upstream`）

## 0.15.6 —— 思考过程看得见；删除不再只认 Studio 的列表；事件可落盘

- **思考显示（A1 源码补丁）**：官方 `buildRuns` 把 `kind:'thought'` 直接丢掉，导致 `ThoughtRow`
  从未被渲染过。现在 thought 作为独立行进入列表：流式时展开、一轮结束折叠成「思考 N 秒」。
- **删除兜底**：两个删除入口原先只认 Studio `/api/projects`，Studio 列表没刷新就 404，界面只剩
  一句"删除失败"。现在退到 ACP 绑定的 `cwd`（`resolveDeleteTarget`），日志记 `delete-attempt`
  （source）与 `delete-failed`（code）。
- **报错说人话**：客户端不再吞服务端返回码，红条会写出具体原因并指向 `plugin.log`。
- **事件落盘**：`NO996_OPENFILM_TRACE=1` 时每轮把每个事件的形状写进
  `%TEMP%\no996-editor\trace\<projectId>.jsonl`（只记 kind/长度/标题，不记模型原文）。
- 「非流式」不是面板能修的：ACP 一轮只给 1 个 `agent_message_chunk`（日志可证），逐字流要等上游。

## 0.15.5 —— 把「这轮到底跑在哪个模型上」写进日志

- `agent-trace` 的 `kinds` 之前是嵌套对象，日志脱敏把它变成了 `"[object]"`——等于没记。现在是一行
  `agent_thought_chunk=7 agent_message_chunk=9 …`。
- 新增 `acp-session-model`：session 建立/复用时记下子进程实际在跑的模型与思考强度。
  这一条能直接回答"为什么没有思考"：**resume 的会话沿用旧模型**，不重新套默认值。
- 结论不变：`opencode-go/deepseek-v4.1-flash` 实测 0 个 `agent_thought_chunk`；要看到思考，
  面板模型选 **DeepSeek-V4.1-Flash（官方）**。渲染层不需要改 openfilm 源码。

## 0.15.4 —— 「一直在处理中」的子进程模型 + 思考过程看不见的实测结论

- **对话卡在「仍在处理」**：子进程 session 打开后，若 DSH 侧没交出当前模型，它留在自己退役的默认
  `deepseek-official/deepseek-v4-flash` 上，这个模型既不回话也不报错，turn 永远在跑。现在
  `defaultSelection` 在拿不到 Host 选择时**读 profile 的 `agent-default-model`**
  （`readProfileDefaultModel`），子进程一上来就是侧边栏那个模型 + 思考强度。
- **思考过程看不见**：实测结论——`opencode-go/deepseek-v4.1-flash` 这条线跑完一轮
  **0 个 `agent_thought_chunk`**；`deepseek-official/deepseek-flash` 正常返回（实测 82 字推理）。
  面板渲染没问题（官方 `ThoughtRow` 流式时展开、结束后折叠）。要看到思考，模型选
  **DeepSeek-V4.1-Flash（官方）**。
- **可观测**：面板每轮把收到的 `sessionUpdate` 种类回报 Host，现在写进 `plugin.log`
  （`agent-trace`），"有没有 thought chunk"不用再猜。
- 探针方法写进 [`docs/playbooks/incident.md`](docs/playbooks/incident.md)：直接拉一个
  `dsh --profile acp` 子进程，数 kinds，不花 GUI。

## 0.15.3 —— 0.15.2 的诊断是错的：真凶是 handler 里一个未声明的变量

- 0.15.2 把 `/api/no996-openfilm/mcp` 当成 DSH 保留路径改了名。**换名后 400 依旧**，说明问题不在路径。
- 真正的根因：路由拆模块时，`createChatRoutes` 的入参叫 `isDisposed`，handler 里却写 `if (disposed)`。每次请求都在 `res.setHeader('cache-control','no-store')` 之后抛 ReferenceError，Host 回 400 空 body（还带着我们刚设的头），ACP 子进程连不上 → `session/new` 失败 → 模型、对话、思考强度全没了。
- 修：`isDisposed()`。新增 `tests/chat-route.test.mjs` 直接调 handler，覆盖 405 / 503 / 200 / 500。
- 保留 `/mcp-host` 这个名字（避免和 DSH 的 MCP 约定撞名），但注释改成事实：改名不是修复。
- 保留 `mcp-self-check`：这次正是它把 400 摆到台面上，不用再靠猜。
- [`docs/playbooks/incident.md`](docs/playbooks/incident.md) 的条目按真实根因重写，并把"先误判成保留路径"写进教训。

## 0.15.2 —— 修 ACP 全挂：MCP 端点占了 DSH 的保留路径

- 症状：面板里 `OpenFilm capability unavailable: agent:prompt [503] ACP_REQUEST_FAILED`，模型菜单只剩「默认」，对话发不出去；日志每 2 秒一轮 `mcp-client(no996-openfilm): initial connection or tool synchronization failed`。
- 根因：MCP 端点注册在 `/api/no996-openfilm/mcp`。DSH 保留所有 `/api/<plugin>/mcp` 给清单里声明的 MCP 服务，Host 在路由之前就用 400 回掉，我们的 handler 一次都没跑到；ACP 子进程连不上端点 → `session/new` 失败 → 模型、对话、思考强度全没了。
- 修法：端点改到 `/api/no996-openfilm/mcp-host`，路由与交给子进程的 URL 同一处取值；`tests/mcp-endpoint-path.test.mjs` 钉住"不能用保留路径、两边必须一致"。
- 可观测：每次给子进程发凭据前，Host 自己先 POST 一次 `initialize`，把实际状态码写进 `plugin.log`（`mcp-self-check`）。下次这类故障日志里直接有状态码。
- 另修：`registerRoute` 在声明前被使用（TDZ），导致插件 activate 阶段报 `Cannot access 'registerRoute' before initialization`、状态「异常」；`tests/declaration-order.test.mjs` 补了顺序断言。
- 两次真机故障记进 [`docs/playbooks/incident.md`](docs/playbooks/incident.md)（现象/根因/改法/边界），并在「反复出现的坑」表里加一行「保留路径」。

## 0.15.1 —— 剪辑区视觉收口：SVG 图标、无对勾选中、入场动效

- 下拉、折叠、更多、置顶、菜单项全部换成 1.7px 线宽的内联 SVG（Lucide 几何，ISC），不再渲染 `▾`/`▸`/`⋯`/`✓`/`📌` 文本字形。
- 模式菜单和视图选项的选中态改成强调色圆点，不用对勾；菜单项统一 15px 图标 + 8px 间距。
- 文件夹 ⋯ 新增「刷新列表」，用刷新图标手动静默重读。
- 动效：菜单/弹层 130ms 顶部升起、弹窗 160ms 淡入+缩放、toast 180ms 上浮；行悬停与折叠箭头 120–160ms 过渡；`prefers-reduced-motion` 下全部关闭。
- 置顶、重命名、归档、删除后的刷新改为静默刷新：列表不再先闪一帧「正在读取剪辑会话…」。
- 测试：sidebar 契约新增图标/动效/静默刷新断言；全库 607 个，606 过，0 失败，1 跳过。

## 0.15.0 —— 剪辑区：搜索不遮切换、搜得到对话、删除项目同步磁盘

- 头部：切换按钮改为固定槽位（绝对定位 + header 用 `--n996-switch-w` 预留左内边距），搜索展开/收起不再挤掉或盖住「剪辑区 ▾ / 工作区 ▾」；两种模式通用。
- 搜索：抽出 `src/editing-filter.mjs`；匹配项目显示名/原名/路径/ID 和对话显示名（含空标题兜底「新对话」），命中即展开文件夹、不再受 5 条折叠限制，命中文字高亮；清空搜索恢复原折叠状态。
- 剪辑区改为显示全部 Studio 项目（0 对话也显示），避免「清空对话后文件夹消失、再也删不掉项目」；文件夹菜单新增「在视频创作里打开」。
- 文件夹 ⋯ 重排：视图选项 / 在视频创作里打开 / 置顶 / 重命名 / 清空对话（保留项目）/ 删除项目（红色）；对话行只保留「删除对话」；「清空对话」不再清掉项目的置顶/显示名。
- 删除项目：新增 `POST /api/no996-openfilm/editing-delete-project`；项目目录默认移入 `<Projects>/../.no996-trash/<名>-<时间>-<随机>`（同盘原子 rename），弹窗可勾选彻底删除；删前用 Studio realpath 校验，并要求含 `.openfilm/.film/film.html`，拒绝根/家目录/非项目目录；目录被占用返回 `PROJECT_BUSY`。
- 同步清理：先停 ACP，再移目录，再删 Studio 聊天记录（`store.remove`）、ACP 绑定、置顶/改名；DSH 会话只归档、不删会话文件。项目正在视频创作里打开时前端拦下并提示先切走。
- 测试：新增 `editing-filter`（5）、`project-trash`（5）、`editing-project-delete`（4）、`editing-sessions`（3），以及 prefs remove、chat store remove；全库 605 个，604 过，0 失败，1 跳过。

## 0.14.1 —— 剪辑区：文件夹行原生折叠样式、头部收口、视图选项进 ⋯

- 名称统一为「剪辑区」：触发器、下拉项、aria 同步，去掉 OpenFilm / 素材前缀。
- 文件夹行改成和 DSH 工作区同款：常态是文件夹图标（展开/折叠两种），悬停时同一格换成箭头，点整行折叠展开；不再固定占一个箭头格。
- 剪辑区头部只留搜索：视图选项、新建工作区按钮逐按钮隐藏（不再依赖 header 最后一个 DIV），切回工作区恢复；React 重渲染后重新应用。
- 排序 / 显示已归档 / 显示路径移进文件夹行的 ⋯ →「视图选项…」，头部没有按钮也能改。
- 修 `ensureStyle()` 从未调用：搜索展开时保留标题/按钮的样式一直没生效。
- 测试：新增 `tests/sidebar-editing-rows.test.mjs`；全库 583 个，582 过，0 失败，1 跳过。

## 0.14.0 —— 素材区改为「项目文件夹 → 对话」树

- 素材区列表改成工作区同款结构：项目文件夹行（文件夹图标 + 名称 + 会话数 + 折叠）+ 缩进的对话行（标题、相对时间、置顶、⋯ 菜单），超过 5 条显示「展开其余 N 个会话」。
- 对话来源是 Studio 聊天里这个项目的会话（标题/时间/归档状态），不再是一项目一行。
- 文件夹行和对话行都有「置顶/重命名/归档/删除」：文件夹删除 = 删除该项目全部会话（项目文件夹和 film 保留）；对话删除只删那一条。
- 素材区头部只保留搜索按钮：视图选项和新建文件夹按钮在素材区隐藏；搜索可以覆盖头部；「素材剪辑区」触发器改成高亮方块。
- 端点：`editing-sessions` 返回每个项目的 `sessions`；`editing-prefs` / `editing-archive` / `editing-delete` 接受 `sessionId`。
- 测试：580 个，579 过，0 失败，1 跳过。

## 0.13.7 —— 素材区读取卡死、停用还原与搜索挤压

- 读取卡死/失败：根因是侧栏刷新早于 Host 的 Studio 代理就绪，`editing-sessions` 接口里 `await lastProxy` 会无限等待（所以重启插件后代理就绪又"好了"）。现在最多等 2.5s，代理没就绪就退回用 Host 已绑定的会话列表；客户端 8s 超时，失败显示「重试」。
- 停用还原：注入改为 `ctx.effect` 注册，插件 dispose 时移除注入节点、恢复原标签和 header；另外接口 404（插件已停）时客户端自动把侧栏还原，不再留下死的「素材剪辑区」。
- 文件夹按钮：素材区不再隐藏它，保持和「工作区」一致可用（它是 DSH 的打开/新建工作区文件夹，不是新建 OpenFilm 项目）。
- 搜索挤压：触发器 `flex:none` + 搜索槽 `min-width:0`，搜索展开不再挤掉「素材剪辑区 ▾」。
- 测试：全库 579 个，578 过，0 失败，1 跳过。

## 0.13.6 —— 素材区：搜索、视图选项、行内置顶/重命名/归档/删除

- 搜索：DSH 的搜索框在素材区直接过滤列表（名称/路径/会话），点 × 清空；搜索展开时用 scoped CSS 保住「工作区 ▾」和视图按钮，不再遮住标题。
- 视图选项：编辑模式下接管原按钮，菜单为「排序：最近更新/名称、显示已归档、显示路径」，选择存 localStorage；新建文件夹按钮在素材区隐藏（它建的是会话文件夹）。
- 行内操作：每行 hover 出现「⋯」——置顶/取消置顶、重命名、归档/恢复、删除会话。置顶和显示名存 `~/.dsh/no996-openfilm/editing-prefs.json`，只影响素材区标签与顺序，不动项目名/DSH 会话标题。
- 删除会话：删绑定 + Studio 聊天记录，并把 DSH 会话归档；**项目文件夹和 film 保留**，不删任何项目文件。
- 点顶部「视频创作」页签自动切到素材区。
- 测试：新增 `editing-prefs` 4 个用例；全库 579 个，578 过，0 失败，1 跳过。

## 0.13.5 —— 归档会话不再吃 503，素材区不再空

- 现象：素材区空；点进对话发消息弹 `OFFICIAL_CHAT_ARCHIVED (chat:save-turn)`；桌面 `dsh-app://` 下面板不知道会话已归档。
- 原因：剪辑列表接口把归档会话过滤掉了（唯一的绑定正好归档 → 列表空）；面板取归档状态的相对 `/api` 在桌面 scheme 下不可达。
- 修复：列表保留归档会话并标「已归档」；Studio 注入脚本经 `/__dsh/official-rpc` 的 `chat:archive-state` 把状态报给面板（桌面同样可用）；归档时面板盖只读遮罩、挡住输入，只留「恢复会话」（走 `chat:unarchive`），不再产生 save-turn 503。
- 验证：真实 ACP 探针确认 `opencode-go/deepseek-v4.1-flash` 一轮成功并下发 `agent_thought_chunk`（思考与工具调用走原有 update 通道）；全库 575 个，574 过，0 失败，1 跳过。

## 0.13.4 —— 修侧栏下拉重复：一个触发器、一份列表

- 现象：侧栏标题变成 `素材剪辑区 ▾ 工作区 ▾` 两个下拉，底下原工作区列表还在、又叠了一份剪辑列表（`自定义-…` 重复两行）。
- 原因：React 重渲染替换了标题 `span`，每次挂载都新插一个触发器/列表，旧节点没清掉；隐藏列表时又假设“标题的下一个兄弟就是列表”，实际版本里不一定是。
- 修复：每次挂载先**清掉所有注入节点并恢复被隐藏的元素**，保证只有一个触发器、一份列表；编辑模式隐藏“标题之后的所有兄弟”（跳过我们自己的列表），选回工作区时原样恢复。
- 测试：侧栏契约、面板渲染测试全过；全库 575 个，574 过，0 失败，1 跳过。

## 0.13.3 —— 修归档会话的 503 弹窗

- 现象：刷新后视频面板弹 `[HTTP 503] /__dsh/official-rpc - OFFICIAL_CHAT_ARCHIVED (chat:save-sessions)`。
- 原因：面板打开时 Studio 聊天会同步一次会话列表；如果这条会话已归档，Host 按约定拒绝写入并返回 503，而桌面 `dsh-app://` 下面板拿不到归档状态（相对 `/api` 不可达），就变成一条红条。
- 修复：`chat:save-sessions` 对归档会话**不再报错、也不写盘**（返回 ok 和当前 revision）；真正的消息写入 `chat:save-turn` 仍然拒绝，历史继续隐藏。面板在 http 下照旧显示归档横幅。
- 剪辑会话列表也跳过已归档的会话，不会再点进去看到隐藏历史。
- 测试：`tests/official-chat-rpc.test.mjs` 断言 save-turn 拒绝、save-sessions 接受且不落盘；全库 575 个，574 过，0 失败，1 跳过。

## 0.13.2 —— 侧栏“工作区”变下拉：工作区 / OpenFilm 素材剪辑区

- 侧栏“工作区”标题换成“工作区 ▾”下拉，两项：`工作区`（DSH 原列表）/ `OpenFilm 素材剪辑区`（本项目绑定的剪辑会话）。只隐藏标题文字并在原位放按钮，搜索、筛选、新建、列表行、右键菜单全部不动；选“剪辑区”时只隐藏标题下面那块列表容器，选回来恢复。
- 锚点不写死类名：按“文本是工作区/会话 + 父节点含搜索框和两个以上按钮”找到标题，React 重渲染后由 MutationObserver 重新挂上。
- 新增只读接口 `GET /api/no996-openfilm/editing-sessions`：返回有 ACP 会话的项目（项目名 / 路径 / 会话 id），数据来自 Studio 项目列表 + `acp-sessions.json`，不建会话、不调模型。
- 点一条剪辑会话：打开视频创作面板并导航到该项目，面板恢复 Host 已绑定的 ACP 会话（`areaBus.navigate` 会排队，面板没挂载也不会丢请求）。
- 文档：新增 （侧栏/面板/模型/权限/会话存储的精确位置 + 从 source map 取 DSH 客户端源码的方法）；`docs/playbooks/ui-change.md` 注入登记表加这一处，并写明退出条件。
- 权限说明：面板里的编辑权限是项目级预设（默认完全访问），与模型无关；DSH 主聊天里“权限”行随第三方模型消失是 DSH 核心行为，插件不改 DSH 本体。
- 测试：`tests/sidebar-untouched.test.mjs` 改为“只许这一处窄注入”，并断言它不碰 `sidebar.workspaces` / 行级菜单。

## 0.13.1 —— 面板模型：同步桌面渠道，默认跟随当前选择

- 面板聊天跑在 `dsh --profile acp` 这个独立 profile 里，之前只有 DSH 自带的两条 DeepSeek 渠道：你配的 `opencode-go` 根本不在里面，所以选中的 V4.1 Flash 被拒绝，面板退回自己的 `deepseek-v4-flash`（思考强度也跟着掉），看起来就是"没有思考、一下子全出来"。
- 现在 Host 启动时把**桌面 profile** 的 `llm-pi-ai` 渠道（opencode-go 及其模型）幂等抄进 `acp` profile 的补丁里；只抄渠道名/地址/模型清单/密钥变量名，密钥仍只在 DSH 凭据里。网页 profile 不同步。
- 默认模型跟随你在 DSH 里**当前选中的**模型（这波是 `opencode-go/deepseek-v4.1-flash`）；不可用时兜底官方的 `deepseek-flash`（V4.1）。
- 旧的 `deepseek-v4-flash` 从面板菜单隐藏；`NO996_OPENFILM_KEEP_V4_FLASH=1` 可恢复。思考过程不用改代码，换成 V4.1 Flash 后自然出现。
- 权限默认仍是"完全访问"（`danger-full-access`），新项目直接可写。
- 真机探测：`dsh --profile acp` 的 `session/new` 已列出 `DeepSeek`、`DeepSeek Account`、`opencode-go` 三组；新增 `tests/acp-profile-models.test.mjs`、`tests/acp-catalog.test.mjs`。

## 0.13.0 —— 对话改走 ACP 边车（模型 / 思考 / 权限 / 续聊都跟着 DSH）

- 面板对话不再由 Host 手工模拟一轮 turn：每个项目起一个 `dsh --profile acp` 子进程，会话由 ACP 代理创建并持久化（`session/new` → `session/resume`），思考、工具卡片、权限询问、模型菜单都走 `session/update` / `session/set_config_option`。新增 `src/acp-agent-service.mjs`（外向接口与旧桥一致：send / cancel / modelCatalog / selectModel / thinkingOption / selectThinking / answerPermission / activeKey）与 `src/acp-session-store.mjs`（项目 → 会话 id，落 `$DSH_HOME/no996-openfilm/acp-sessions.json`）。
- 模型跟着 DSH 走：会话打开后用 Host 当前的默认选择 `set_config_option`，面板不再停在 acp profile 自己的默认模型上；模型菜单、思考档位都来自 ACP 的 configOptions。
- 权限不丢：面板的「完全访问 / 项目访问」在子进程启动时以 `DSH_PERMISSION_MODE` 传给 DSH 本身（sandbox + approval 都按它来）；改权限会丢弃该项目的子进程，下一轮按新预设重建。
- 图片：路由声明支持图片就发内联 image block；不支持时落成临时文件并在提示里给绝对路径（不再有 500 MB 上传依赖）。agent 拒绝图片时自动退回路径重试一次。
- 影片工具跟着走：Host 新增 `/api/no996-openfilm/mcp`（MCP streamable-http：initialize / tools/list / tools/call / ping），`session/new` 时以 `mcpServers` 交给子进程；令牌按会话签发（Bearer），子进程退出或切换权限时吊销。真机探测确认子进程连上端点并完成 `initialize`。没有这一步，ACP 会话只有 dsh-base 工具，面板里的 `openfilm_*` 全部消失。
- 编辑指令跟着项目走：ACP 会话拿不到 `openfilm-video-editing` 预设，改为在会话打开时写 `<项目>/AGENTS.md`（schema 见 `src/project-instructions.mjs`；8 KB 上限；已有文件绝不覆盖）。acp profile 自带 `@deepseek-ai/dsh-agent-instructions`，按 cwd 读取，所以面板里的助手与侧栏会话读到同一份规则。
- 失败可读：`OFFICIAL_AGENT_*` 失败在代理层带一句固定中文说明进气泡（如 `OFFICIAL_AGENT_FAILED: 对话子进程出错了，请重试；多次失败就重启 DSH (agent:prompt)`），异常文本、路径、provider 原话一律不出现在响应里。
- 旧路径删除（M5）：进程内回合服务、事件翻译层、Host 侧会话绑定、审批桥与思考存档全部移除，面板对话只有 ACP 一条；CLI 解析优先用桌面应用自带的 `resources/runtime/cli/bin/dsh.cmd`。
- 图片按当前模型决策：每项目起子进程时用 `--patch` 把当前 DSH 的 provider/model 覆盖进 acp profile（ACP 只在 `initialize` 时按该模型决定"能否收图"）；当前模型是看图模型时 `imageEnabled` 为真，图片以内联 image block 送入，否则退回"临时文件 + 绝对路径"。真机验过：纯红 PNG → 模型答 "Red"。overlay 只在 spawn 时计算，切换到看图模型要等下一轮子进程重建（改权限或重启 Host）才生效。
- 真机侧证据（手动）：一轮真实回合经真 `dsh --profile acp` 与真模型跑通，模型调用 `mcp__no996-openfilm__openfilm_guide` 并把工具结果带回，`end_turn`；续聊（跨进程 `session/resume`）与模型/思考切换也在真子进程上验过。
- 测试：`tests/acp-agent-service.test.mjs`（17 项，对着线级假代理，不碰真实模型）覆盖会话复用、模型/思考、图片两条路径、权限询问与拒绝、并发拒绝、cancel、预设随子进程生效、reset、MCP 传递；`tests/mcp-server.test.mjs`（9 项）覆盖 MCP 协议、令牌与错误形状。

## 0.13.0 —— 侧栏保持原生：撤销全部工作区定制

- **侧栏不做任何改动**：不占用 `sidebar.workspaces`、不加行按钮、不往会话菜单加项、不往视图菜单加筛选、不改样式、不隐藏行。置顶、归档、拖拽、运行中状态、右键菜单全部是 DSH 原版行为。
- 删除的代码（连同测试一起）：`src/project-filter.mjs`（视图菜单「工作区类型」注入与生成式筛选样式）、`src/area-store.mjs`、`src/area-client.mjs`、`src/area-view.mjs`、`src/area-route.mjs`（只读的 `/api/no996-openfilm/area`）、`project-conversation.bindings()`，以及 `studio-entry.js` 里对应的 store / 菜单 / 诊断上报接线。
- 保留且不涉及侧栏的能力：视频创作面板（`main` + 一个 `sidebar.panellist` 入口 + `shell.overlay` 常驻）、Host 反向代理与对话桥、`no996-openfilm:navigate` 父页面 → iframe 导航、只读诊断 `POST /api/no996-openfilm/diagnose`、`GET /__dsh/...` 诊断端点。
- 保留的基础设施修复：所有本地路由经 `registerRoute`（函数声明、重复注册降级为警告、注册失败回滚），避免管理开关重复 apply 或残留路径时插件整体激活失败；`client-log` 复用已有路由，不重复注册。
- 桌面端启动修复：面板在 `dsh-app://app` 下改为走 Host 的 `/api/no996-openfilm/bootstrap`（桌面壳会把该请求连同宿主 cookie 转发给 Host），本地调试 console（47821）只在兜底时使用。之前桌面端直接读 console，而 console 只有在调试窗口开过 Studio 之后才知道地址，所以稳定 503。
- 回归测试：`tests/sidebar-untouched.test.mjs` 断言源码里不再出现 `sidebar.workspaces`、`session.row.action`、`contextMenus`、`viewOptionsMenu`、`data-row-key`、`hiddenSessionIds`，且五个已删模块不再存在；`tests/route-registration-order.test.mjs` 断言路由守卫是函数声明且只有它直接调用注册表。
## 0.12.1 —— 本地服务 SenseVoice 改回原生渲染

- 撤掉 `assets/shell-ui.js` 里往「本地服务」弹窗追加卡片的 B2 注入，改为改上游源码数据：`studio/server/local-models.mjs` 的 `ABOUT` 加一条 `sensevoice-small`，`library/local-models.json` 加模型文件清单。UI 完全由这份数据驱动，所以 SenseVoice 现在作为「语音转写」组里的普通一行渲染（名称 / FunAudioLLM · 228 MB / 安装 / 原生进度条 / 已开启），没有额外卡片。
- 这两处都在安装后的 `openfilm` 包里，pnpm 重装会覆盖，所以 Host 每次启动幂等重放（`src/studio-library-patch.mjs`），重装后不会丢。
- 模型文件仍走国内源：Host 起一个回环 library 镜像（`src/studio-library-mirror.mjs`），把 Studio 的 `OPENFILM_LIBRARY_URL` 指过去——SenseVoice 的两个文件从 hf-mirror 流式转发（失败回退 huggingface.co），Whisper / BiRefNet 302 回 `openfilm.dev/library`，不做全量镜像。
- 模型仓合一：`asr-models` 现在直接读写 Studio 的 library 缓存 `~/.openfilm/library/models/sensevoice-small`（`OPENFILM_LIBRARY_CACHE` 可覆盖），并写 Studio 的 `.ok` 标记，所以原生面板和对话里的转写工具永远看到同一份文件、同一个“已安装”状态。
- 新增测试：补丁幂等（`tests/studio-library-patch.test.mjs`）、镜像转发与 302（`tests/studio-library-mirror.test.mjs`）、缓存路径（`tests/asr-models.test.mjs`）。
- 说明：上游源码用 `npm run upstream:fetch` 拉（pin `758b1a3`，checkout 在 `.upstream/openfilm`）；`fetch` 子命令对 pin 的 commit 用 `git fetch <sha>` 会失败，但对象已在 clone 里，直接 `git checkout <sha>` 即可。

## 0.12.0 —— 本地服务：镜像、进度、SenseVoice

- 已安装检测：`resolveAny` 依次看打包依赖 → 我们下载的 `tools/` → Homebrew / WinGet / scoop / chocolatey 目录；Host 启动时把 `/opt/homebrew/bin`、`/usr/local/bin`、WinGet Links 前置进本进程 PATH。Mac 从 Finder 启动不再"已装却没检测到"。
- 下载镜像：ffmpeg/ffprobe 先走 npmmirror、失败回退 GitHub/npm；SenseVoice 先走 hf-mirror、失败回退 huggingface.co；`NO996_OPENFILM_ASR_BASE_URL` 仍可整体覆盖。连接 20 秒超时即换源。
- 进度可见：`system:check` / `asr:status` 新增 `phase / source / speed / attempt / error`；首启向导显示"正在连接下载源 → 下载 12.3/75 MB · 1.2 MB/s（源：npmmirror）→ 校验中"，失败原因可读，"重试安装"不再卡在"正在开始…"。
- 本地服务面板：设置 → 服务 → 本地服务里追加一行 **SenseVoice · 本地转写**，安装/进度/就绪都走 `asr:*` 通道，与对话里的转写工具是同一个模型（B2 注入，已登记 UI-PLAYBOOK）。
- 说明：ModelScope 没有 sherpa-onnx 布局的 SenseVoice 仓库（实测 404），暂不列为源；hf-mirror 对 `resolve` 是 308 到 HF CDN，仍作为首选并在失败时回退。
- 新增 `tests/download-sources.test.mjs`；`tool-installer` 增加换源、`resolveAny`、下载后检测的测试。

## 0.11.3 —— 项目对话真正坐进项目工作区

- 根因：DSH 0.11 的 `workspace/create` 返回 `{ workspace: { workspaceId, sessionIds }, created }`，插件按旧的扁平 `id` 读，永远拿不到 id（日志里每次打开项目都是 `WORKSPACE_CREATE_NO_ID`），于是退回 `cwd` 建会话；而 DSH 把一个会话算进工作区只认 `workspace.sessionIds`（`SessionSummary` 上没有 `workspaceId`），所以每个项目的对话都落在「未分组」。
- 修复：按真实契约解包（旧扁平形状继续兼容）；新会话一律带 `workspaceId` 创建；创建后回读 `workspace.sessionIds` 当作归组证据，不再依赖并不存在的 `attachSession`。
- 存量：绑定的会话还在但工作区不认领时——空会话（`blank`）换一条归组的新会话，旧会话原样保留；有历史绝不自动换绑，只在日志报 `WORKSPACE_SESSION_UNGROUPED`。
- 诊断：`workspace-join` 带 `step`/`code`；换绑记 `project-conversation-rebound`（旧会话 → 新会话）；同一条件每个项目只报一次。
- 测试：`tests/project-conversation.test.mjs` 改成真实返回形状，覆盖旧扁平兼容、回读归组、未确认不重试、有历史不换绑、空会话归位、catalog 不可读不重复建。
- 边界：DSH 没有"把已有会话塞进工作区"的 API，非空的旧会话只能留在未分组；Host 代码要重启 DSH 才生效（管理器返回 `restart-required`），重启后的真机归组待复测。

## 0.11.2 —— Mac 上的删除文案

- 删除失败的提示按平台区分：只有 Windows 说"被 DSH 会话或文件监视占用"；macOS 说"检查访达完全磁盘访问，或关闭仍在使用它的程序"；其他平台给通用说法。
- 说明：macOS 移入废纸篓走 `/usr/bin/trash` 或 `~/.Trash` 的 `rename`，POSIX 允许对仍被打开/监视的目录做 rename，所以 Windows 那类"目录被监视就删不掉"在 Mac 上不成立；删除前停对话的归档仍然保留（项目要删了，对话不该继续跑）。
- 仅文案与注释，无行为变化。

## 0.11.1 —— 删除项目的报错与占用

- 删除项目不再把整段 `Command failed: powershell.exe …` 和 stderr 弹给用户：代理把这一类 5xx 改写成 409 + 一句人话（文件夹被谁占用、下一步怎么办），失败原文只留在诊断日志里。
- 删除前先归档该项目绑定的对话（`stopActivity`），释放它作为 DSH 工作区对项目目录的文件监视；归档失败不影响删除继续。
- 新增 `tests/proxy-error-sanitize.test.mjs`：原始命令失败被替换、普通 5xx 原样透传、归档先于转发。
- 边界：409 只保证错误可读、不被壳当 5xx 重试；目录被其他进程占用时仍需先关掉占用方，真实 GUI 删除未复测。

## 0.11.0 —— 自有品牌与样式产线

- 文档收敛：`AGENTS.md` 28.9 KB → 9.1 KB；删除 `HANDOVER.md`×2、`PROGRESS.md`、`HOT-RELOAD.md` 与 4 份已实现/被取代的 `计划-*`；新增 `docs/playbooks/ui-change.md`（改哪一层）、`docs/playbooks/upstream-bump.md`（补丁与升级）、`docs/BRAND.md`（品牌边界）。
- 样式产线：`assets/theme/{tokens,shell,studio}.css` + `src/theme.mjs`（surface 注册表、mtime 缓存、`NO996_OPENFILM_THEME=0` 关断）；代理与 47821 调试窗口按页面注入；发版前 `npm run shell:bake` 把同一份 CSS 烘焙进 `vendor/official-shell/ui` 并重算 manifest。
- 样式工作台：`assets/style-lab.js`（Shadow DOM，点选元素、显示选择器/计算样式、复制改动说明），仅 `NO996_OPENFILM_STYLE_LAB=1` 时注入。
- 上游补丁系列化：`patches/` 一个源文件一个补丁 + `series.json`；`scripts/upstream.mjs` 提供 `status / fetch / verify / shell:dev`；`npm run patches:check` 校验系列与 `patch.diff` 一致。
- 品牌层：`brand/brand.json` + `src/brand.mjs`（校验、`--n996-*` 变量、归属声明不可缺）+ `npm run brand:check`。
- 新增命令：`dev:styles`、`docs:check`、`brand:check`、`patches:split`、`patches:check`、`upstream:status|fetch|verify`、`shell:dev`、`shell:bake`。
- 新增测试：theme、brand、style-lab、theme-bake、theme-injection、upstream/patch-series、docs-check。

## 0.10.0

**首次启动引导与开发者模式**

- 组件检测不再随页面加载自动探测：`assets/shell-ui.js` 只在 `__no996CheckTools()`、`no996-check-tools` 事件或首次启动向导里检查，正常进入工作台不再弹右下角提示。
- 首次启动向导（`prefs.onboardingCompleted !== true` 时出现）：第 1 步列 ffmpeg/ffprobe/转写模型，缺的组件直接给出状态并自动开始下载转写模型（走 `asr:install` 桥通道），第 2 步选片型（四个模板 + 自定义）。
- 自定义画布与时长落进 prefs（`customRatio` / `customSeconds`），非法值拒绝；`project:create-blank` 会保存并回传。
- 开发者模式：`NO996_OPENFILM_DEV=1` 时 `createWorkbenchAuth` 返回本地 `dev@local` 会话（不写 token、不连账号服务），账号条显示「开发模式」并隐藏退出按钮。
- 新增桥通道 `asr:status` / `asr:install`；注入层不再直连 `/api`。
- `ffprobe-static` 进可选依赖；组件探测优先用随包的 `ffmpeg-static` / `ffprobe-static`（按 basename 认版本），装齐的机器第一次启动就是就绪状态，不再依赖 PATH。
- 新增 `src/tool-installer.mjs`：随包缺二进制时下载 ffmpeg（GitHub release）或 ffmpeg-static/ffprobe-static 包内二进制，写进 `$DSH_HOME/no996-openfilm/tools`，带进度、错误与单飞重试。
- Host 新增 `POST /api/no996-openfilm/system/check` 与 `/system/install`，同一份装配也走 `system:check` / `system:install` 桥通道；向导据此显示下载百分比与「重试安装」。
- 修代理白名单：`system:check` / `system:install` / `asr:status` / `asr:install` 在还没有项目时不要求项目作用域（此前被 `authorizeOfficialProject` 判 403，真机上向导只能走回退路径）；补了回归测试。
- 向导自定义项新增语言（中文/English），与画布、时长一起存进 prefs；两页按钮统一右下角、主动作最右。（未发布）—— 本地口播转写

> 本版包含 0.9.1 尚未发布的那一批（登录迁进官方壳等），以本节为准。

### 改：片型选择面板 Film Bay 工位感

注入「模板」弹窗与官方 `OnboardingGate` 统一：台面加宽至约 1080、**一行等分片型轨**（不够才微横滑）、登录条同款点阵纸感 + Ember 顶线/内光、海军底 + 橙踢脚「用这个开工」；去掉蓝 CTA 与 4+1 残缺网格。

### 新：官方壳第一步引导（Batch O1）+ AI 剪辑员工栏头/空态（Batch O2）

本机首次进创作台先选片型（口播讲堂 / 知识大赏 / 手绘笔记 / 自定义空白），完成后不再挡路；会话栏可「重新选片型」。右侧对话定位为 **AI 剪辑员工**（栏头、空态、拖放提示）。实现进官方 chat 源码 + `vendor/official-shell`，不是 DOM 注入主路径。

- Host：`$DSH_HOME/no996-openfilm/preferences.json`；RPC `prefs:get` / `prefs:set`；`template:list` 带产品名与 prefs；`template:create` / `project:create-blank` 写偏好并返回 `onboarding` 文案载荷。
- 上游 O1：`OnboardingGate` 全壳遮罩。
- 上游 O2：栏头 `AI 剪辑员工`；空态职责文案 + 虚线拖放提示；拖入时 Ember 描边；占位符改「说主题/拖素材」。
- 补丁文件 **17 → 19**（新增 `OnboardingGate.tsx`，改 `ProjectStarters.tsx`）。
- 真机验收仍待。界面口径见 `docs/playbooks/ui-change.md`，批次状态见 `docs/ROADMAP.md`。

### 新：`openfilm_transcribe`，把口播视频变成带时间码的文稿

Host 侧新增一个工具：给一个本机视频/音频路径，返回逐段时间码 + 全文，**全程本机 CPU、不上传**。SenseVoice-small int8（sherpa-onnx Node 绑定）+ ffmpeg 抽 16 kHz 单声道 + RMS 能量切段；权重首次使用时下载 228 MB 到 `$DSH_HOME/no996-openfilm/models`，之后只读本地。

- 首次调用自动开始下载且**不阻塞这一轮**：`status` 看进度、`setup` 手动触发、面板/控制台可 `POST /api/no996-openfilm/asr`、命令行 `node scripts/asr-models.mjs fetch`；下载写 `.part` 再改名并校验大小与 sha256。
- 两个样本实测（Windows 11 / Node 24.20 / 纯 CPU）：5.632 s 音轨 **RTF 0.085**（含 1.55 s 一次性模型加载）；19.176 s、三处静音间隔 → **3 段，RTF 0.039**，段界与静音吻合；二次调用命中缓存 **2 ms** 返回。
- 默认由会话模型校对同音字与专名，**时间码不变**；返回长度不符或请求失败时保留原文并写明原因（`refine: false` 可关）。
- 无音轨 / 超 3 小时 / 全静音 / 空结果各有独立失败码，拒绝发生在抽 PCM 之前；视频不进 Node 堆，音频按段读取。

> 源码 + 单测（63 项新增）+ 真机引擎已验证；**macOS 与面板一键安装按钮未验证**。详见 `docs/TRANSCRIBE.md`。
### 新：动效生产协议 + 动作库 + 风格/镜头卡素材库

- `docs/MOTION.md`：七道闸门（接单→分镜→**定调帧**→量产→声音→帧检→交付）与完成契约；新增 skill `openfilm-motion`；预设系统提示明确「闸门之间不停机、导出并回读输出才算完成」。
- `vendor/templates/_kit/motion/motion.js`：闭式阻尼弹簧（zeta 0.61 ≈ 9% 过冲）、落体挤压、确定性随机（禁 `Math.random`）、相机/取逆、擦除、逐字、滚数、2× 画布与颗粒；构建时发到各模板 `assets/motion.js`，`Scene.motion` 暴露给镜头脚本。**旧 19 镜默认值不变**。
- 收录 `vendor/motion/styles`（14 种风格，MIT，含 brief/prompt/样片）与 `vendor/motion/shotcards`（124 张镜头卡，Apache-2.0，含 recipe）；索引 `docs/STYLES.md`、`docs/SHOT-CARDS.md`。样片的上游依赖（node_modules/three/film.js）在索引里逐条注明，**不声称自包含**。
- 测试：动作库数学/确定性 6 项；协议与素材库 9 项；官方 film 解析器覆盖 `motion-styles`。
- 登录首页改版：换成纸张打卡卡 + 底部「一天」时间轴，背景用 01 扁平矢量样片的城市与公交（`scripts/build-login-city.mjs` 生成 `assets/login-city.js`）。时间轴默认播放、可暂停/拖动；暂停时背景一起冻结；`prefers-reduced-motion` 下默认暂停。天色随 9:00→18:00 从亮到暖再到深蓝星空，走完一天切黑淡入下一天。
- 登录页的太阳改成会走的日/月：沿弧线从东（右）升到西（左）落，傍晚太阳淡出、月亮淡入；样片内置的固定太阳与光芒在挂载后移除。
- 登录页性能：背景 30fps + 半分辨率栅格化、天色合成到一层渐变（不再叠 5 层全屏 opacity）、页面隐藏时停画、时间轴指针改 `transform`、文字只在分钟/分段变化时写入、去掉播放钮的 `backdrop-filter`。无头 Chromium 验证：2.5 秒内 151 帧、p95 16.7ms、无 long task；自动播放 09:11→09:15、暂停后 09:15 不变、注册态字段与登录验证码弹层正常。
- 新增模板 `motion-styles`（1920×1080），两种镜头来源（Studio 级已验：临时 home 装模板 → `openProject` → `GET /api/projects/:id/media?what=frame` 出图，t=2 与 t=15.5 均正常）：
  - 直封上游样片：01 扁平矢量（内联 cues、去外部字体、`window.film` 契约、视口缩放）；
  - 按 brief 重写：02 包豪斯（`shot-02.scene.html`，用 `Motion` 的弹簧/错峰/擦除/滚数/相机）。
  - 无头 Chromium 抽帧 t=2/5.5/6 无报错，同 t 两次渲染字节一致；修掉父层非整数缩放导致的文字条带接缝（`will-change: transform`）。
  - 真实 GUI 已验：官方 shell 的片型选择器列出「动效风格样片」；Studio 编辑器打开该项目，时间轴为 shot-01 10s + shot-02 8s，画布 1920×1080。脚本 `frame:page` / `frame:studio` / `studio:ui`。

## 0.9.1（未发布）

### 修：启用失败 `duplicate exact route "/api/no996-openfilm/templates"`

**根因**：DSH `webServer.register` 每次只收一条路由；`client-log` 与 `bootstrap` 曾被塞进同一次调用（第二条被忽略），且装配中途抛错时已注册的 `/api/no996-openfilm/templates` 不会回滚，再次启用就撞车。

**修法**：两条路由分开注册；所有 exact 路由纳入 `trackRoute`，失败即 `rollbackRoutes`；dispose 同步先卸路由再关 Studio。

### 改：登录迁进官方壳，紧凑遮罩 + 白 logo

面板不再单独占一整页 React 登录。`assets/shell-login.js` 注入官方 iframe：左上角白 logo、缩小纸张与时间线，矮高度自动收起 timeline，避免遮挡 DSH 内容。账号条仍在顶栏；退出只重开壳内遮罩，不拆 Studio。

### 修：产物链接不再把系统浏览器带进 `OF_SESSION_REQUIRED`

**现象**：对话里的「成片 `手绘笔记-….mp4`」一点，系统浏览器打开 `127.0.0.1:47822/projects/…mp4`，同时报「无法打开 OpenFilm 工作台 (OF_SESSION_REQUIRED)」。项目素材、音乐、说明文档的链接同理。

**根因**：助手写的是项目相对路径（`<手绘笔记-….mp4>`、`<assets/notebook.js>`）。官方聊天把这类链接按页面地址解析到编辑器源，再由桌面外壳交给系统浏览器；而那个浏览器没有面板会话 cookie，代理当然拒绝。不是 OpenFilm 内核的 bug，是「把项目内路径当成网页地址」这条链路。

**修法**：`assets/shell-ui.js` 在页面捕获这类点击，改为向 Host 发一次打开请求；Host 用 Studio 的项目列表验明项目、把路径限制在项目目录内，再交给操作系统的默认应用（Shift/Alt 点击 = 在文件夹中定位）。新增 `POST /__dsh/open-file`（见 `src/studio-proxy.mjs`）与 `src/project-files.mjs`。

### 修：截图路径在对话里直接出图，可点开大图

**现象**：`![私域运营 · 逐帧接触表](<.film/cache/look/….png>)` 在官方聊天里只显示成一截蓝色链接，看不到图。

**根因（两条叠加）**：0.9.0 的内联图片补丁只把**空标签**的 `![](url)` 当作图片，带文字的还是链接；就算标签为空，相对路径也会被解析成 `/projects/….png`，Studio 并不提供这个地址。

**修法**：新增 `GET /__dsh/project-file?projectId=…&path=…`，只读已登记项目里的位图（限 24 MiB、禁 SVG），由页面把图片画在链接旁边；点击打开大图浮层，可「用默认应用打开 / 在文件夹中显示」。已渲染出来但地址失效的 `<img>` 也会被改写到同一路由。

> 源码与单测已验证；真实 GUI 验收（面板刷新后点产物、看截图）尚未完成，按 `docs/TEST-CHECKLIST.md` 复核。

## 0.9.0

### 新：工具调用显示真名

以前每一步都只有闭集文案（「已检查影片」），看不出到底调了什么。现在 `agent-act` 事件带 `tool`，行上多一个等宽小标：`已检查影片 · openfilm_film`、`搜索网页「获客运营」· web_search`。工具名来自桥接侧的 `tool_call.toolName`，上游只负责显示，不再猜。

### 新：对话里直接出现真图片

模型抽的帧、出的联系表，以前只留在附件里，面板上看不到。现在：

- Markdown 支持 `![](url)`（空标签就是一张图，此前被当成非法链接丢掉），渲染成最大高 420px、可点击放大的图片；
- `tool/result` 与 `assistant/message` 文本里出现 `sha256:<64hex>` 时，桥接自动补一行 `![](/api/no996-openfilm/attachment?id=<hex>)`；
- 新增 `GET /api/no996-openfilm/attachment?id=<64hex>`：只认 64 位十六进制、只读 `<DSH_HOME>/attachments/v1/objects/<前2位>/`、按魔数给 MIME、要求 DSH 浏览器同源身份。

### 改：空的「思考 0s」不再出现

没有文本的思考块直接不建行（此前会留一个只有计时器的空壳）。有思考文本时仍默认展开。

### 改：底部按钮只说「模型 · 思考强度」

`自动（按这一句话的内容）` 这类长括号说明被剥掉，只剩 `自动`，模型名不再被挤成 `D…`。

### 修：调工具不再弹出独立的剪辑浏览器窗口

**根因**：`openfilm_cli` 启动内核 CLI 时没设 `OPENFILM_NO_BROWSER=1`；而 CLI 的 `look` / `render` 在项目缺少 `.film/opened` 时会调 `open(project)` —— 那正是"启动 Studio 并在人的浏览器里打开"。于是每调一次工具就弹一个剪辑窗口，里面还带着上游桌面端的引流。

**修法（三层）**：

- 环境变量固定 `OPENFILM_NO_BROWSER=1`（内核自己的开关）；
- 绑定项目时由 Host 写 `.film/opened` 标记（与内核写的空文件一致），CLI 判定"已经展示过"，不再启动 Studio；
- `openfilm_cli` 只保留 `doctor`；`look` / `render` 按名字拒绝并指向 `openfilm_frame` / `openfilm_export`（它们走 HTTP，不启窗口）。

### 修：会话又跑进「未分组」

**根因**：`project-conversation.mjs` 里 `workspaceController` 取不到、`create` 抛错、`attachSession` 不存在或失败，四处 `catch` 全静默，失败即退回 `cwd` 分支 —— 那条分支必然未分组。

**修法**：

- 每一步都记 `workspace-join { step, ok, code }`，不再静默；
- 建完用 `sessionController.list()` **复验** `item.workspaceId`，不成立才 attach，再复验，**最多重试一次**（循环只会对着同一个答案空转）；
- 两次仍不成立 → 标记 `degraded`，项目照常打开（这是展示问题，不是工作阻塞）；
- 已存在的会话每次打开都会重新 seat，之前漏挂的会自己归位。

### 新：诊断能回答「为什么面板是空的」

`/api/no996-openfilm/diagnose` 现在按项目返回最近 4 轮：每种帧收到几个、产出几条更新、哪些帧在翻译层被丢弃，并给一句判词 —— `no-turn-recorded` / `no-frames-received`（DSH 没产出）/ `nothing-emitted`（我们丢了）/ `some-frames-dropped` / `emitted`；同时带 `grouping`（`seated` / `degraded`）。

### 测试与快照

- 新增 `tests/project-markers.test.mjs`（4 例）、`project-conversation` 增 3 例、`export-cli-tool` 增 2 例、`official-agent-service` 增 1 例；全库 **358 项 / 357 通过 / 1 跳过**。
- 上游补丁从 15 个文件增至 **17 个**（新增 `packages/shared/src/markdown-blocks.ts`、`apps/desktop/chat/src/components/Markdown.tsx`），`vendor/official-shell/patch.diff`、`manifest.patch.files` 与之一致。

### 文档

- 新增 `docs/HANDOVER.md`（接手第一站，0.11 起并入 `docs/DEVELOPMENT.md`）、`docs/ROADMAP.md`（一份路线图，不再按版本碎片化；0.9.1 定为账号与登录）；
- 重写 `docs/DEVELOPMENT.md`（25KB → 14KB，事实更新到 0.9.0）；
- 删除 10 份已实现的过期计划文档（`PLAN-0.4.0`、`PLAN-0.5.0`、`PLAN-0.7.0-AGENT`、`DESIGN-0.7.0`、`AGENT-CHAT-PLAN`、`PLAN-0.8.0 ×2`、`PLAN-0.9.0 ×2`、`DISCUSS-0.10.0`），决策历史仍在 `docs/decisions/README.md`。

### 升级提示

Host 侧改动需要**重启 DSH**；界面刷新用 Ctrl+Shift+R 即可。旧会话的归属会在下次打开项目时自愈。

## 0.8.2

### 修：预设装坏了 → 每句话都 `PROJECT_CONVERSATION_CREATE`，权限行也消失

**现象**：发一句话就红条 —— `[503] PROJECT_CONVERSATION_CREATE (agent:prompt)`；同时输入框上面的菜单只剩「模型 / 思考强度」，**权限那一行不见了**。

**根因**：0.8.0 我把 `@deepseek-ai/dsh-skill`（技能**注册表**）写进了预设的插件清单，而它本来就由宿主挂载；重复挂载让整个 `openfilm-video-editing` 预设**加载失败**。于是：

- `sessionController.create({ agentPreset: 'openfilm-video-editing' })` 被拒绝 → `createSession` 抛错 → 我们把它压成 `PROJECT_CONVERSATION_CREATE`，真实原因被吞掉；
- 预设不可用 ⇒ 权限状态也取不到 ⇒ `agent:permission` 失败 ⇒ 权限行按"猜不出就不画"的旧策略直接消失。

**修法**：

- `cordis.patch.yml`：移除重复的 `@deepseek-ai/dsh-skill`，并去掉 `skill-filesystem` 上显式写的 `includeDefaultRoots` / `watch`（默认值本来就是我们要的，写出来是第二种弄坏预设的方式）；
- `project-conversation.mjs`：`createSession` 不再吞原因 —— 错误上带 `cause` 与 `detail`（Host 的错误码或消息尾巴，无路径），并写日志 `project-conversation-create`。下次预设装坏，一眼能看到是哪一步；
- `official-facade.mjs`：权限行改成"**永远画出来**"。Host 报的 `current` 不在已知两项里时，把它作为第三个选项原样列出，而不是整行消失。
- 测试：新增两例（预设装坏时 `PROJECT_CONVERSATION_CREATE` 保留 `detail` / `cause` 且不写提示；未知 `current` 仍画出权限行）。

## 0.8.1

### 修：面板弹 `[HTTP 503] OFFICIAL_CHAT_UNAVAILABLE (agent:thinking)`

这是一个**可选菜单**把整块面板拖下水的 bug，由三件事叠出来：

1. 面板每次开合、每轮结束都会顺手问一句 `agent:thinking`（只为「思考强度」菜单选项）。
2. Host 侧 `official-chat-rpc.mjs` 里这个分支原来是 `if (… && typeof agent?.thinkingOption === 'function') return await agent.thinkingOption(…)`，**一旦 Host 那时答不上来（项目还没验证完、会话正在跑），异常就落到底部 `catch`，被统一压成 `OFFICIAL_CHAT_UNAVAILABLE`**。
3. 页面里的抓取包装对所有 5xx 都弹红色横幅，于是"一个没人打开的菜单"变成一条红条。

修法：

- `agent:thinking` 改为**可选面**：Host 答不上来就返回 `null`，把真实原因写进插件日志（`agent-thinking-unavailable`），菜单只剩已有行，操作不受影响。
- 底部 `catch` 不再把所有错误压平：`OFFICIAL_AGENT_*` / `OFFICIAL_CHAT_*` 这类我们自己的错误码原样透出（只透码，不带路径和栈），下次 503 就能直接看出原因。
- 页面里的抓取包装对**可选通道**（`agent:thinking`、`agent:models`、`agent:permission`、`agent:trace`、`chat:archive-state`、`chat:log`）不再弹横幅，只留给真正失败的操作。
- 测试：`tests/official-chat-rpc.test.mjs` 新增三例（降级为 null 且记日志、正常时照旧返回、自有错误码原样透出）。

## 0.8.0

### 面板里看得见思考（第四处上游改动）

- 上游转录层原来把思考丢掉：`agent-transcript.ts` 里 `case 'agent-thinking': return items;`（注释写着「只驱动下面的状态行」），`local-agent-run.ts` 里 `agent_thought_chunk` 直接被压成 `{ type: 'agent-thinking' }`，文本丢了。
- 现在整条链路都通了：`packages/shared/src/contract.ts` 给 `agent-thinking` 加可选 `turnNo` / `partId` / `text`；`local-agent-run.ts` 把推理文本带出来；`agent-transcript.ts` 合成 `kind:'thought'` 的行，并在下一个非思考事件到来时收尾（算出「思考了几秒」）；`AgentActivityRow.tsx` 的 `ThoughtRow` 默认展开、带 `data-thought`，流式中显示"正在思考…"。
- 工具调用保持"包装"形态：相邻动作仍折叠成一张摘要卡（`已检查影片 ×2 · 写文件`），点开才是逐条。
- 测试：`tests/kernel-shell-match.test.mjs` 断言补丁里四处链路齐全、`data-thought` 与 `agent_thought_chunk` 都在。

### 预设工具白名单（只装原生 + 我们的影片工具）

- `cordis.patch.yml` 明确成一份白名单：`dsh-tool-fs`（`read`/`read_image`/`write`/`edit`）、`dsh-tool-fs-search`（`glob`/`grep`）、`dsh-tool-pwsh`/`dsh-tool-bash`、`dsh-tool-jobs`、`dsh-tool-web`（`web_search`/`web_fetch` 保留）、`dsh-tool-todo`、`dsh-tool-skill` + `dsh-skill-filesystem`，其余原生插件不装，第三方工具**一律不提及**（别人装什么都与这个预设无关）。
- 工具面从 29+ 收敛到 23 个：原生 13 + 影片 10（`openfilm_film` / `frame` / `get` / `clip` / `assets` / `library` / `export` / `cli` / `guide` / `draft`）。
- `openfilm_cli` 仍只放行 `doctor` / `look` / `render` 三个动词；`pwsh`/`bash` 保留，用来跑内核 CLI 的其余场景。

### 随包发一个视频技能

- 新增 `skills/openfilm-editing/SKILL.md`：镜头与节奏、转场用法、字幕断句、声音响度、导出档位、风格清单、红线。命令与文件格式仍以 `openfilm_guide` 为准，技能只补「怎么剪好看」。
- 新增 `scripts/install-skills.mjs`：把 `skills/` 镜像到 `<DSH_HOME>/skills`（`--print` 预演、`--force` 覆盖、默认不碰你手改过的副本）。`dsh-skill-filesystem` 会 watch 这个根，所以**加完技能不用重启**。
- 以后要加「设计风格」类技能：往 `skills/` 放一个 `<名字>/SKILL.md`（frontmatter 要有 `name`、`description`），跑一次脚本即可。
- 测试：新增 `tests/install-skills.test.mjs`（三例：安装 + 不覆盖手改 + 缺 frontmatter 拒装）。

### 数字

- 全库测试 **344 项，343 通过 / 1 跳过 / 0 失败**；上游 `tsc -p chat` 通过；界面快照补丁现在 **15 个文件**（`patch.diff` / `manifest.patch.files` 一一对应）。

## 0.7.7

### 会话可以删除了（第三处上游改动）

- 对话列表的每一行现在多一个垃圾桶按钮（`data-session-delete`），归档的行同样有：**两次点击才真的删**，第一次按钮变红并提示"再点一次删除"，4 秒不点自动复位；会话正在跑的时候按钮禁用。
- 删除做的是真删除：`lib/chat-store.ts` 新增 `deleteChatSession()`，把会话从列表里去掉、同时把 `turns` 里属于它的每一轮一起丢掉，然后走原有的 `saveSessions` 写回；Host 侧 `official-chat-store.saveSessions` 本来就会剪掉"列表里已不存在的会话"的轮次，所以磁盘上也不会留下孤儿记录。
- 删的是当前正在看的那条时，自动建一条新的空对话接上；`last` 指向它的话一并清空。
- 顺带说明 DSH 侧的边界：`sessionController` 的服务清单里**没有 delete**（有 list/create/rename/fork/prompt/cancel/archive 那一套，删除会话只有 ACP 层的 `session/delete` 给 agent 用），所以"删掉 DSH 会话"这件事 DSH 本身不提供；我们删的是面板里这条对话及其全部轮次，DSH 那条按项目共享的会话不受影响。
- 测试：新增 `tests/official-chat-store-delete.test.mjs`（保存后列表里没有的会话，其轮次被剪掉并落盘）。

## 0.7.6

### 搜索框真的能搜了；返回按钮删掉

- **搜索框点不动的原因**：输入框上带了 `onMouseDown={keepFocus}`，而 `keepFocus` 的实现就是 `e.preventDefault()` —— 它本来是为了"点菜单别让输入框失焦"，套在输入框自己身上就变成"永远拿不到光标"。现在去掉，加了 `autoFocus`、`spellCheck=false`，并把按键的 `stopPropagation` 保留（避免聊天层的全局快捷键把字母吃掉）。
- **返回按钮删掉**：标题栏只留层名（`data-agent-option-level-label`）。回退改成 `Escape`：捕获阶段拦下并把 `stopImmediatePropagation()` 打在最前面，所以第一次 Esc 回到上一层，第二次才关整个菜单；选中某项仍然自动返回。
- 上游 `tsc -p chat` 通过；全库 340 项 339 通过 1 跳过。

## 0.7.5

### 菜单只认点击，模型列表能搜

- **鼠标划过不再进二级面板**：上一版把 `onMouseEnter` 一起搬了过来，于是指针扫过「思考强度」就直接切成选项层，扫过下一行又跟着换。现在只有 `onClick` 进层，悬停只做行高亮。
- **模型顶部有搜索框**：`data-agent-search`，按名字不区分大小写过滤，无匹配给一句提示；切到别的层时自动清空，不会把新列表藏起来。只要有超过 8 个选项或这一行是模型，就出现搜索框。
- 占位文案进了五个语言包（`composer.searchModel` / `composer.searchNoMatch`：中/英/西/日/韩），不是硬编码中文。
- 打包白名单相应扩到 7 个文件（2 个组件 + 5 个语言包），`patch.diff` 与 `manifest.patch.files` 一致；测试改为逐文件校验 diff 里真有 `b/<path>`。
- 上游 `tsc -p chat` 通过；全库 340 项 339 通过 1 跳过。

## 0.7.4

### 模型菜单改成"点进去一层"（第二处上游改动）

- 上游 `ModelPopover.tsx` 是**悬停/点击在右边弹出大面板**：算位置、把卡片左移让位、窗口窄时卡片缩到半宽（`sideStyle` / `cardShift` / `SIDE_MIN_W` / `SIDE_GAP` / 120ms 关闭计时器）。用你的话说就是"右边直接弹出一大块"。
- 现在改成一次只显示一层：点「思考强度」→ 标题栏变成 `← 思考强度`，下面是选项列表；选中即生效并**返回上一层**；点 `←` 直接返回。
- 选项列表有固定最大高度（`min(58vh, 380px)`）且**可滚动**，所以模型列表再长也不会撑破屏幕（就是你要的"有一定高度可以滚轮"）。
- 侧面板的整条链路（测量、卡片位移、端口渲染、`chatLayer`、`createPortal`）全部删除，卡片不再左右移动。
- 选模型的图标、`data-agent-choice` 标记、禁用态与勾选都保留；`data-agent-option-level` 标注当前层，便于排查。
- 打包白名单从一处扩到两处（`agent-menu-rows.ts` + `ModelPopover.tsx`），`patch.diff` 与 `manifest.patch.files` 同步更新，测试校验补丁内容含 `data-agent-option-level`。
- 上游 `tsc -p chat` 通过；全库 340 项 339 通过 1 跳过。

## 0.7.3

### 一个项目 = 一个工作区 = 一条对话

- **工作区归属**：项目打开时先 `workspaceController.create({ path })`（对已存在的目录幂等），会话用 `workspaceId` 建（`workspaceId` 与 `cwd` 互斥），并补一次 `attachSession`。之前只给会话 `cwd`、不注册工作区，DSH 侧边栏就把它们全放在「无工作区 / 未分组」下面。
- **重开不再新建会话**：`sessionExists()` 原来用 `path.resolve(item.cwd) !== projectPath` 比较，Windows 上同一目录大小写不同（`F:\Dev\X` vs `f:\dev\x`）就判成"不是这个项目的"，于是每次打开都造一条新的空会话——那些「新建会话」就是这么来的。现在按平台归一化后再比，并且工作区成员身份也算归属证明。
- **会话有名字**：新建后 `sessionController.rename({ sessionId, title })` 用项目文件夹名命名；已有标题（包括人自己改的）不动，重开时只补空标题。
- 以上三步都是尽力而为：没有 `workspaceController` 的 profile 仍然能打开项目，只是分组退化成 DSH 原来的样子。
- 测试：新增 `tests/project-conversation.test.mjs` 7 项（工作区注册/命名、重开复用、大小写、无控制器退化、工作区视图形态、外来会话不认领）。

## 0.7.2

### 权限搬进了模型菜单（唯一一处上游改动）

- 上游 `menuOptions()` 只渲染 `model` / `thought_level` / `speed` 三类，别的 `category` 一律丢弃；所以把权限做成 configOption 也画不出来。
- 现在改的是上游前端源码：`apps/desktop/chat/src/lib/agent-menu-rows.ts` 增加一行 `category === 'permission'` 的行（`pick(..., 2)`，没有真实选择就不画）。
- 打包脚本允许且只允许这一处改动（`PATCHED` 白名单），并把 diff 写进快照 `vendor/official-shell/patch.diff`，`manifest.json` 里新增 `patch.files`；其它任何 tracked 改动仍然拒绝打包。
- facade 的 `probe()` 与 `localAgents.start()` 现在都会请求 `agent:permission` 并发布 `permission` 选项；`setOption('permission', …)` 走宿主 `agent:permission-set`。
- 悬浮的权限胶囊整块删除（含 CSS/卡片），它原来盖在时间线上；`tests/shell-ui-asi.test.mjs` 随之改为"没有 body 时不报错、也不写 `<html>`"。
- 后果要知道：界面快照不再与上游逐字节相同，升级内核/界面时要重新应用这处补丁（`patch.diff` 就是补丁本体）。

## 0.7.1

发布包同时升级内核与界面快照：`openfilm 0.3.1 → 0.3.2`。

**UI 打通（三条）**：

- **思考强度真正生效**：菜单行由 `category` 决定，OpenFilm 只渲染 `model` / `thought_level` / `speed` 三种（`apps/desktop/chat/src/lib/agent-menu-rows.ts`）。我们原来发的 `category: 'thinking'` 根本不会被渲染，页面上那个「思考强度 · 默认」是上游内置的固定占位行。改成 `thought_level` 后，行里就是 DSH 声明的各档（外加「自动（按这一句话的内容）」）；`localAgents.start` 的 `configOptions` 也补上思考选项，首条消息前就能选。
- **权限胶囊不再压在画面上**：从底部居中（压着时间轴）挪到右下角，仍在聊天列一侧，随时可改回工作区。
- **屏蔽「已更新 / 有哪些新内容」弹窗**：上游用 Studio prefs 的 `seenVersion` 控制（`components/WhatsNew.tsx`），只要它落后于当前版本就弹。Host 启动后把该值写到 `9999.0.0` 并记 `whats-new-suppressed`，之后任何一次插件升级都不再弹；这是唯一一处会写 Studio 自身偏好设置的改动。
- **「轨迹」不再空着**：面板每轮回复下有一个「轨迹」入口，它读 `app.chat.log` —— 而我们一直把这个通道 `denied`，所以点开什么都没有。现在 Host 把发给面板的每个事件按 `project + turn` 记下来（每轮留最后 2000 条，每项目留最近 4 轮），`chat:log` 按 TurnLog 的契约返回，于是这一轮调了哪些工具、参数是什么、返回了什么，都能逐条看到。
- **归档会话时的 `[HTTP 503] /__dsh/official-rpc`**：桥的并发闸门是 4 个在途请求；归档会让面板同时发起 `chat:load`、`agent:permission`、`localAgents.start`（内部还有 `agent:models` + `agent:thinking`）、`client:log`，一下就撞上闸门。闸门放到 6，撞上时记 `official-rpc-busy`；RPC 失败现在也记 `official-rpc-failed {channel, code}`，并把通道名放进 503 body —— 页面那条红条从 `[HTTP 503] /__dsh/official-rpc` 变成 `[HTTP 503] /__dsh/official-rpc - OFFICIAL_RPC_FAILED (chat:load)`，能直接看出是哪个通道。




**内核升级完成：openfilm 0.3.1 → 0.3.2**。上游 2026-11-09 发布。第一次只升内核被挡回来：`resolveOfficialShell()` 要求内核与 `vendor/official-shell` 快照同版本（manifest 的 version/commit + 每个 `ui/` 文件的 sha256），不匹配就抛 `OFFICIAL_SHELL_UNAVAILABLE`，连锁是 Studio 起不来 → 面板 503 → 项目会话建不起来 → 九个项目工具从会话消失。第二次从上游 tag `v0.3.2`（commit `758b1a3`）浅克隆、`pnpm --filter @openfilm/desktop build:shell` 构建桌面壳、用 `scripts/build-official-shell.mjs` 重建快照，然后内核与快照一起到 0.3.2：`resolveOfficialShell()` 通过、Studio `/api/health` 报 0.3.2、`GET /` 返回新壳页面、注入脚本依赖的 `data-app-menu` / `role="menuitem"` / `of-chat` / `data-studio` / `#root` 全部仍在。接口面逐文件比对为增量兼容（websocket/http 零改动，CLI 与库搜索逐字节相同，`film-doc.mjs` 与 0.3.2 相同故无需更新）。留下两道防线：`tests/kernel-shell-match.test.mjs`（pin 与快照版本不等即失败）与 `studio-warm-failed`/`bootstrap-failed` 记录真实错误码（含 `OFFICIAL_SHELL_UNAVAILABLE`，面板 503 body 也带码）。重建流程写在 `docs/PLAN-0.7.0-AGENT.md` §14.3。

**修复（第二次加载即暴露）**：注入脚本在 `<head>` 里执行，此时 `document.body` 还是 `null`，`permissionGate` 的 `mount()` 直接 `body.appendChild` 抛 `Cannot read properties of null (reading 'appendChild')`，后续注入全部中断。改为「没有 body 就等 `DOMContentLoaded` 再挂载」，并给三处 `createTreeWalker(document.body…)` 加了 `||document.documentElement` 兜底；`tests/shell-ui-asi.test.mjs` 增加 head-only 场景（body=null 时不抛、收到 DOMContentLoaded 后正常挂载），并用「改回旧写法」的反向控制证明能复现原报错。

验证：324 项测试，323 通过、1 跳过（真实 GUI 验收清单见 `docs/TEST-CHECKLIST.md`，最后统一跑一次）。
## 0.7.0

**目标：让「一句话剪片」真的走得通——八步，每步对着一个用户能看见的问题。**

| 步 | 之前的样子 | 现在 |
|---|---|---|
| 1 观测 | 右边空了只能靠猜 | `/diagnose.bridge` 给出 emitted/accepted/refused/kinds + 页面 seen，三路可对 |
| 2 完全访问 | 每一步都被审批卡住 | 进项目一次性授权 `danger-full-access`，面板可随时改回 |
| 3 模型/思考强度 | 只能用默认 | 模型来自 DSH 实时注册表，思考强度是一等选项，空闲时自动降档；预设提示词带 CLI 绝对路径与调用规约 |
| 4 呈现 | 全部「正在处理」 | act 词典：读取/搜索/修改/执行/抓取/思考各有中文标签、文件名、命令；`todo_write` 变成计划清单 |
| 5 审批/打断 | 右边看不到审批、打断报错、插话直接失败 | 审批卡出现在右侧且两侧都能答（后到者失效）；`aborted` 一律显示"已停止"；别人插话只发提示 |
| 6 看得到 | 只能凭 film.html 猜 | `openfilm_frame`（Studio 自己画帧）/`openfilm_film`/`openfilm_library`/`openfilm_get` |
| 7 落盘 | 不敢让它改文件 | `openfilm_clip` 原子写：hash 基线、写前二次比对、锁定轨道拒绝、最小 diff；`openfilm_assets` 走 Studio 导入管线 |
| 8 出片 | 承诺了却不知道有没有文件 | `openfilm_export` 先读编码能力再排队，结果只认 `status` 里的 outputs；`openfilm_cli` 只开 doctor/look/render，argv 自建 |

新增模块：`studio-http`（唯一上游出口，错误信息给 key 打码）、`clip-tool`、`assets-tool`、`export-tool`、`cli-tool`、`film-tool`、`library-tool`、`get-tool`、`frame-tool`、`official-approvals`、`official-approval-bridge`、`official-permission`、`official-thinking`、`official-turn-policy`、`tool-call-act`、`bridge-trace`。

**修复（首次安装即暴露）**：`openfilm_frame` 的输出 schema 把 `required` 写成了属性级布尔（`attachmentId: { type: 'string', required: true }`），DSH 的加载期校验据此判"not supported on type string"，整个插件显示「异常」。已改为对象级数组，并新增 `tests/tool-schema.test.mjs`（11 条）对**全部 10 个工具**的 `parameters`/`output.schema` 做加载期等价校验，这类错误以后在单测阶段就挡住。

**修复（插件真正加载后暴露）**：`assets/shell-ui.js` 里新加的 `permissionGate` IIFE 前面漏了分号，前一条语句以 `})()` 结尾，被 ASI 连成 `})(…)` 调用链，页面抛 `(intermediate value)… is not a function`，整段注入脚本失效。已补 `;`，并新增 `tests/shell-ui-asi.test.mjs`：用假 DOM **真正执行**注入脚本、检查"括号开头接在调用链后"的静态形态、并用同一份 harness 复现原报错作为反向控制。页面脚本按 mtime 读盘，改完强刷即可，无需重启。

## 0.6.1

- Studio 失联时探测实际服务状态，清理旧代理后支持重新启动；面板在后续页面导航无响应时提供诊断和重试。
- 优化模板入口：模板卡片并排显示，选择面板展示模板说明，视频复刻入口暂时禁用但保留原有逻辑。
- 增加启动及健康状态诊断日志，继续避免记录密钥和票据。
- 分发包纳入 `assets/`，并打包 OpenFilm、Zod 及其运行依赖，无需用户单独安装 OpenFilm；Node.js 要求为 22.2 及以上。
- 发布包在 Windows 临时目录中完成 npm 离线安装及 Studio 启动探测；macOS/Linux 安装与 GUI 尚未实机验证。

验证：193 项测试，192 通过、1 跳过；断线恢复及最新布局尚待真实 GUI 验证。

## 0.6.0

**三个模板拆成可复用的素材库（`vendor/templates/_kit/`）**

模板不再是三份手写页面，而是「数据 + 素材单元」构建出来的产物：

| 模板 | 现在的样子 |
|---|---|
| `paper-texture` | 两个镜头共用 8 个单元 + 一份 `assets/kit.css`，差异只剩 7 个 CSS 变量 |
| `replica-film` | 19 个镜头各是一份 `shots/<id>.json`（内容）+ `.content.html`（画面块）+ `.anim.js`（动效）；页面外壳、`COPY`、`DURATION`、`mount` 装配全部由构建器生成 |
| `sketchnote` | 七个页面由窗口数据生成；模型是「一场戏 + 七个时间窗」，窗口连续性有测试 |

新增：

- `_kit/catalog.json`：18 个单元的机器可读目录（槽位、变量、说明），人和模型读同一份；
- `_kit/render.mjs`：槽位填充（`{{x}}` 转义 / `{{{x}}}` 原样）、`{{#if}}` 可选块、`repeat` 重复块、单元样式合并；
- `scripts/templates-build.mjs`：`npm run templates:build` / `templates:check`；
- `docs/TEMPLATES.md`：怎么改文案、加单元、加镜头，以及三个模板各自的模型差异。

顺带修掉两个会静默出错的地方：

- **镜头墙是生成的**：`at` 与 `#t=` 由镜头时长累加得出，不会再与镜头自己的 `duration` 对不上（以前对不上时影片照播，只是内容错位）；
- **模板目录自包含**：安装模板是整目录复制进项目，页面里指向 `_kit/` 的 `../..` 链接在项目里会 404。共享样式改为构建时合并成 `<模板>/assets/kit.css`，并有测试扫描每个页面的 `href`/`src`。

验证（`tests/templates-kit.test.mjs`，58 项）：

- 纸纹讲堂逐镜头比对**标记**与**每个选择器最终生效的声明**（含变量代入）；
- 复刻影片逐镜头比对内容片段、`COPY`、`draw()`，并检查动画用的每个选择器都能在内容里找到；
- 手绘笔记逐镜头比对时间窗与脚本装配，另校验七个窗口首尾相接；
- 每个模板：页面只引用模板目录内部的资源、提交的页面与 `shots` 源一致。

**测试**：186 项 / 185 通过 / 1 跳过。

## 0.5.8

- 导航日志里的 `session` 字段撞上脱敏规则（键名含 session），改成 `authed`，否则日志永远只剩 `[redacted]`。

## 0.5.7

**桌面窗口里工作台白屏（CSP 拦掉了 iframe）**

- 现象：面板不再 404，但显示「官方界面 20 秒内没有回应」，右侧一块纯白。
- 原因：票据页和编辑器页的 `content-security-policy: frame-ancestors <DSH 的 http 源> 'self'` 不允许 `dsh-app://app` 当祖先，Chrome 直接把 iframe 拦掉——里面的脚本一行都没跑，所以既没有票据兑换也没有 boot 消息。
- 修复：`frame-ancestors` 改为「DSH 源 + 任意回环端口 + `dsh-app:` / `app:`」。远程站点仍然框不进来。
- 证据：日志出现 `nav /__dsh/open` → `ticket-redeemed` → `nav / authed:true`。

## 0.5.6

- 代理记录**文档级导航**（`nav`：路由、`sec-fetch-dest`、是否带会话）。白屏这类问题第一步就是看浏览器到底请求了什么。

## 0.5.5

**桌面窗口是 `dsh-app://app`，相对 `/api/...` 根本到不了 Host**

- 现象：面板一直 `HTTP 404`，重启插件无效。
- 原因：桌面端用自定义协议加载界面，`fetch('/api/no996-openfilm/bootstrap')` 被解析成 `dsh-app://app/api/...`，由协议处理器回答 404（它只认自己的 `/api/file`、`/api/plugin`）。服务端路由其实一直是好的（`curl` 打 61088 返回 401＝路由在）。
- 修复：自定义协议下不再走相对路径，改从回环控制台 `GET http://127.0.0.1:47821/api/studio-url` 取 `{origin, ticket}`（不需要凭据、只返回一次性票据，`Access-Control-Allow-Origin: *`）。
- 同时：预设诊断 / 健康轮询 / 归档查询在自定义协议页面下不再发出（它们同样会 404）。

## 0.5.4

- 启动失败的错误信息带上**页面来源**：`HTTP 404 @ dsh-app://app`。正是这一行定位了上面那个 bug——没有它只能靠猜。

## 0.5.3

- 面板遇到 `404/503` 时先**静默重试两次**（1.2 秒间隔）再报错。插件重载有几百毫秒路由空窗，原来这段时间的请求会把面板卡在错误页上。

## 0.5.2

**注入 UI 拆成独立文件，热更新只要刷新**

- `src/shell-extras.mjs` 只剩一个读取器，真正的脚本在 `assets/shell-ui.js`，**每次页面渲染读盘**（mtime 缓存）。
- 结果：改注入 UI → 保存 → 刷新页面，不需要 build、不需要重载插件（实测同一装配下注入内容 44430 → 44450 字节）。
- 新增 `npm run dev`：监听客户端源码自动 rebuild；监听 `src/*.mjs` 自动 **touch 整个 Host 模块图**（加载器只重新求值 mtime 变了的模块，未被 touch 的引入方会继续用旧 import）。
- 教程：`docs/DEVELOPMENT.md` §8（0.11 起合并原 `HOT-RELOAD.md`）。

## 0.5.1

- `ticket-redeemed` 的会话计数改名为 `active`——原来的 `sessions` 被脱敏规则吞成 `[redacted]`。

## 0.5.0

**统一运行日志：崩溃与异常都能事后查**

- 新增 `src/plugin-log.mjs`：JSON Lines、**脱敏**、**轮转**（512 KB，保留 1 个旧文件）、内存里保留最近 200 条。
- 落点：`%TEMP%\no996-editor\plugin.log`。上游 5xx 的原始响应体仍在 `%TEMP%\no996-editor-errors.jsonl`。
- 记录什么：`host-start`（版本/端口/模式）、`studio-warm`/`studio-warm-failed`（含耗时）、`host-stop`（存活时长）、`ticket-minted`/`ticket-redeemed`、`upstream-5xx`（方法/路径/状态）、`upstream-error`（连接失败原因）、以及页面侧事件 `page-recovery-shown`/`page-restart-click`。
- 不记录什么：密钥、票据、cookie、会话 ID、项目绝对路径与名称——这些字段一律替换成 `[redacted]` 或 10 位摘要+长度。
- `POST /api/no996-openfilm/diagnose` 现在带回 `log.file` 与最近 12 条（`log.tail`），面板静默时贴出来的那段 JSON 就自带历史。
- 页面侧事件只接受 4 个固定枚举，经 `official-rpc` 的 `client:log` 通道上报，不接收任意文本。

**测试**：125 项 / 124 通过 / 1 跳过。

## 0.4.12

**点「重新启动工作台」后白屏**

- 现象：卡片上的按钮 → `47821/editor` → 票据页 → `/`，最后停在**纯白页**。
- 原因：票据换出的会话 cookie 只在**桌面**代理上被认可；网页代理只认 DSH 的登录 cookie。票据页把浏览器带到网页代理的 `/`，于是被 403 拒绝，而拒绝响应的 body 是**空的**，所以是一张白纸。
- 修复：会话 cookie 在两个入口都认（它仍然只能由 Host 签发的一次性票据换出，HttpOnly、30 分钟）。同时，被拒绝的**文档级导航**现在返回一段可读文字，指向 `http://127.0.0.1:47821/editor`，不再有空白页。
- 实测：`/editor` 302 → 票据页 200 → 兑换 204 → `GET /` **200**（43 KB 工作台页面）。

**测试**：121 项 / 120 通过 / 1 跳过。

## 0.4.11

**内置浏览器里 `window.__dshEsSetShortcut is not a function`**

- 来源不是本插件：`dsh-element-source-plus` 会对它找到的每个 webview 执行 `window.__dshEsSetShortcut(...)`，而它自己的注入脚本此时还没进这个页面，于是每次都抛一个未捕获的 TypeError。
- 处理：注入脚本在页面最早的位置放一个**同名空实现**（`return false`）。该插件随后真正注入时会直接覆盖它，功能不受影响；只是不再往控制台吐错误。
- 没碰对方的代码，也没改官方 shell。

**测试**：121 项 / 120 通过 / 1 跳过。

## 0.4.10

**页面自己能重启：不再只有官方那句“退出并重新打开应用”**

- Studio 断开（插件重载、服务崩溃、会话过期）时，官方页面顶部只给一句“退出并重新打开 OpenFilm 应用即可恢复”——那是**桌面应用**的说法，用户只看到这个页面，根本无法照做。
- 现在注入脚本每 5 秒探一次 `/api/version`，**连续两次失败**才盖一层卡片：「工作台已停止运行 / 重新启动工作台」。按钮指向固定的回环控制台 `http://127.0.0.1:47821/editor`，它现场签发一次性票据并重新拉起服务，项目和素材不动。
- 只失败一次不打扰（网络抖动不算故障）；恢复后卡片自动消失。

**测试**：120 项 / 119 通过 / 1 跳过。

## 0.4.7

**编辑器端口开机即在，不再等第一次 bootstrap**

- 之前 `47822` 只在第一次 `bootstrap` 之后才监听；直接打开这个地址（或照文档粘贴）会得到 `ERR_CONNECTION_REFUSED`，看起来像插件坏了。现在插件装配时会预热一次 Studio 并建立代理，端口始终可用。
- `↗` 按钮申请到的一次性票据同时写入剪贴板：弹窗被拦截时可以手动粘贴到任意浏览器（不需要 DSH cookie）。
- 预热失败不影响使用，面板仍按原来的惰性路径启动。

**测试**：119 项 / 118 通过 / 1 跳过。

## 0.4.6

**模板下拉挂到对话栏表头；新增一次性 token 的独立窗口**

- 对话已开始时，下拉贴在**对话栏表头右侧**（由输入框推导列矩形），不再压住输入框或消息区；空对话仍放在「你想做什么?」下方。
- 下拉右侧新增 `↗`：向 Host 申请一次性票据（60 秒、单次使用），在新标签页打开官方 Studio 本体，供没有 DSH cookie 的浏览器或外部工具指认页面。
- 代理允许票据用于顶层导航（`sec-fetch-dest: document`），票据仍只由 Host 签发、只接受回环地址、兑换即作废。
- `editor:link` 走固定 `official-rpc` 通道；页面拿不到 Studio key，也拿不到任意 URL 的跳转能力。

**测试**：119 项 / 118 通过 / 1 跳过。

## 0.4.5

**模板下拉的位置改成按官方界面锚点计算**

- 旧实现把下拉放在 composer 矩形上减 42px，正好压住输入框占位文字——位置是错的。
- 新锚点优先级：空对话时放在「你想做什么?」标题下方（原来「视频复刻」卡片的位置）→ 有对话时放在「新对话」右侧 → 都找不到才停靠右上角。
- 支持现场切换，不需要改代码：`localStorage['no996.picker.anchor'] = 'heading' | 'header' | 'topright'`，刷新后生效。
- 新增控制台探针 `__no996Probe()`：返回标题/表头/输入框/列/下拉的真实矩形，用于指认位置。

**测试**：119 项 / 118 通过 / 1 跳过。

## 0.4.4

**工作台停了不再是一片死页面**

- 面板每 10 秒查一次 Host 的 Studio 状态（`POST /api/no996-openfilm/diagnose` 的 `studio.running`）。
- 连续两次「未运行」→ **自动重新 bootstrap 一次**（重建代理与 Studio，iframe 换新地址），通常用户看不到异常。
- 自动重连失败时，面板中间盖一张卡片：「工作台已停止运行 / 重新启动工作台」按钮——不再让人对着官方壳那句“退出并重新打开 OpenFilm 应用”发懵（那是桌面应用的说法，这里并不适用）。
- 关掉「视频创作」再打开、或浏览器刷新，同样会触发 bootstrap；三种路径都能恢复。

**测试**：119 项 / 118 通过 / 1 跳过。

## 0.4.3

**重载方式更正：插件可以热插拔，不必退出 DSH**

- 实测：`plugin_manager set_plugin enabled=false` → `enabled=true`（target `include:no996-editor`）会让加载器重新求值 Host 模块，新代码立即生效（进程 PID 不变）。此前文档里“必须重启 Host”的说法是错的。
- 新增 `%TEMP%\no996-editor-host.json`：每次插件装配写 `{version,pid,startedAt}`。重载后 `startedAt` 不是新时间，就说明看到的还是旧代码。
- 页面仍需 `Ctrl+Shift+R` 刷新：注入到官方页面的 UI 属于服务端返回的 HTML。

## 0.4.2

**界面：删掉模板首页，模板进官方界面**

- 删除面板的「开始视频创作」首页（模板网格 / 打开已有项目）：打开「视频创作」直接进官方 Studio，少一层跳转。
- 官方 Studio 页面右上（对话输入框上方）注入一个**模板下拉**：三个模板 + 「新建项目」；创建后直接跳到 `/projects/<id>`。注入代码在 `src/shell-extras.mjs`，只叠加 DOM 覆盖层，**不改上游构建产物**。
- 隐藏官方建议区里的「视频复刻」卡片（CSS/JS 隐藏，不删上游文件；找不到就什么都不做）。
- 归档轮询 5s → 15s，隐藏标签页时暂停。

**修「突然中断」的根因：把背压当断线**

- `official-event-stream` 不再因为 `response.write()` 返回 `false` 就关闭连接——那是 Node 的流控信号（数据仍在缓冲），只有在客户端真的断开或积压超过 4096 帧 / 8 MiB 时才关闭。
- 加 `retry: 3000` 让浏览器的 EventSource 按 3 秒重连；已有 25 秒 keep-alive。
- 单测覆盖：假流控推 100+ 帧不关闭、排空后按序到达；积压超上限才关闭。

**测试**：116 项 / 115 通过 / 1 跳过。

## 0.4.1

**修 503：注入的工作区指令不算并发输入**

- 真实帧显示：每轮 `turn/start` 之后，DSH 会把 prompt 组装产生的 `user/message` 也记进会话（`source.kind: "agent-instructions"`，即 AGENTS.md 块）。0.4.0 把任何非 `runtime-context` 的 `user/message` 都当并发输入 → 抛 CONFLICT → `OFFICIAL_AGENT_OUTCOME_UNKNOWN`。
- 现在只有 `source.kind === "user"` 且 `rpcId` 不匹配才算冲突；`agent-instructions` / `runtime-context` 等注入消息一律忽略，不影响归因。
- 诊断帧改成合法 JSON（字符串截断到 200 字并加省略号，不再从中间切断），且失败时追加 `{"bridgeError":{"code","message"}}` 一行，下次不必再猜。

**同版本附带**：预设自报在真机确认生效（`registered:true, ok:true`，`openfilm-video-editing` 已出现在预设清单里）。

`node --test tests/*.test.mjs` → 115 通过 / 1 跳过。

## 0.4.0

**修 503：归档会话不再以 `blocked` 伪造成协议冲突**

- 发送前读 DSH 自己的归档集合（`workspaceController.follow` / `archiveSession`），归档会话直接给出可操作提示，不再先发一轮、等 `turn/end blocked` 再把失败误报成 `OFFICIAL_AGENT_NOT_STARTED`。
- 准入归因同时接受真实事件 `agent/inbox/spliced`（`source.rpcId`）与 `user/message`；`turn/end` 的任何原因都按终态处理（`blocked` 单独分类），未归因的非 blocked 回合才判冲突。
- 归档的项目仍保留原会话绑定，不静默换绑；恢复后原样继续。

**思考与工具调用显示**

- 新增 `tool/call` → `tool_call`、`tool/result` → `tool_call_update`、`assistant/message` → 思考/正文的翻译：工具卡片（运行中 / 完成 / 失败）、参数与结果摘要、按 callId 去重、按 turn 归属（错 turn 直接丢弃）。
- 已经流式输出过的步骤不再重复输出持久化文本；单条内容截断 8 KiB、参数 4 KiB。

**归档与 DSH 侧边栏同一份真相**

- 归档即在 DSH 侧边栏归档：视频面板的对话历史隐藏、写入拒绝，恢复后历史原样返回；项目、会话、素材都不删除。
- 面板顶部出现归档横幅，提供「恢复会话」与「新建会话」（换绑新会话，旧的归档会话保留）。
- 新路由 `/api/no996-openfilm/archive`：浏览器 peer + 本机 Host/Origin + JSON + 1 KiB，只接受项目 ID，不接受 Session ID 或路径。

**预设自报**

- 启动报告改为有界重试：预设行比插件晚挂载时不再误报 "preset row not registered"；报告里带 `attempt`。

**测试**

`node --test tests/*.test.mjs` → 113 通过 / 1 跳过（新增 17 项：真实帧夹具、工具映射、归档订阅、chat RPC、迟到挂载）。

## 0.2.0

**视频剪辑模式（DSH Agent 预设）**

- 新增 `openfilm-video-editing` 预设：文件读写、搜索、终端、技能、任务与网络工具，外加一段只在该预设作用域生效的视频剪辑说明。
- 新建视频项目的会话会请求该预设；已有会话保持原样，不会被静默改写或迁移。
- 预设说明要求智能体先读 `film.html` 再改、用 `openfilm_draft` 预览移动/裁剪/分割后再保存、不动锁定轨道和原始素材、未验证不得声称已保存或已渲染。

**首页与模板**

- 视频创作面板首次打开是空白模板首页：三个模板（复刻影片 / 手绘笔记 / 纸纹讲堂），选中后在同一面板打开编辑器。
- 「打开已有项目」单独入口，不清空、不迁移已有项目。
- 模板创建失败或回执丢失时提示「项目可能已创建」，并暂停重复创建，避免建出两个项目。

**对话可靠性**

- 发送消息前等待事件流真正就绪，连接未就绪、超时或中断都会明确报错，而不是静默丢首段回复。
- 回复增量与结束事件走同一条有序通道；页面不再根据请求返回提前伪造「已完成」。
- 结束原因按 DSH 真实契约区分：完成、用户取消、模型失败、上下文阻塞、超限、中断。
- 模型失败只显示安全分类（认证失败 / 权限拒绝 / 限流 / 服务不可用 / 请求被拒），不把原始错误、凭据或私有路径带到页面。
- 请求可能已被受理但回执丢失时，项目被锁定并要求人工确认，不会自动重发造成重复执行。
- 「已明确结束」的失败不再永久锁死项目。
- 发送消息不再覆盖用户选定的模型。

**模板包**

- `paper-texture` 的两个静态页面补上 OpenFilm `window.film` 帧接口，三个模板均通过官方解析器校验。
- 模板复制改为独占创建、拒绝符号链接与超限内容、真实统计文件与体积；注册失败保留目录并报告不确定结果，不擅自删除可能已注册的项目。

**安全**

- 回环端口上的调试页不再提供匿名「创建项目」入口，只展示模板；创建一律走 DSH 已鉴权的面板通道。
- 新增接口要求 DSH 浏览器会话、固定本机 Host/Origin、JSON 与 1 KiB 请求体上限、模板白名单，且只返回项目 ID。

**测试**

`node --test tests/*.test.mjs` → 86 通过、1 跳过（跳过项需 `DSH_PINNED_SOURCE` 指向只读的 DSH 源码）。其中包含使用官方 `openfilm` 0.3.1 服务端 `openProject` 的真实项目注册验证（临时 `OPENFILM_HOME`，不触碰用户库）。

## 0.1.16 及更早

OpenFilm 官方 Studio + 官方对话列的接入、DSH 会话桥接、固定端口调试页、模板打包与基础安装流程。


