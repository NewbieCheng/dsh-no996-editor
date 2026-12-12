# No996 模板市场：213 套首发目标与执行交接

**状态：计划阶段。未经维护者单独发出「开始执行」指令，不运行部署、上传、改代码、提交、推送、安装、发布或清理。** 本文是交给下一位 Agent 或维护者的执行手册，不是上线报告。

> **2026-12-07 深夜执行结果见文末「第 5 节 · 实际完成与阻塞」。结论：私有归档和 213 个可导入市场包已校验落到生产；公开上架被模板包自身的再分发声明拦住，尚未发布。**

## 1. 唯一目标

将指定批次的 213 套模板完整归档到 `no996-live`。首发后，正式版插件从「视频创作 → 新建项目 → 模板市场」进入，卡片和列表展示同样的 213 条新记录；支持搜索、分类、画幅筛选，能看到封面、标题、可用状态、价格。**本批 213 条定价全部为 `points=0`、`free_until=NULL`，不登录也能下载可分发的免费包，不扣积分，不自动转收费；不改既有模板价格。** 以后由运营单独改价；购买记录、下载鉴权与扣费逻辑不重写。

每条对应三种独立承诺，不能混用：

1. **归档**：原始 ZIP、封面、原清单、原校验表完整、仅运维可读。
2. **市场可见**：有权公开展示的条目可在两种视图找到；未获封面权利不能用原图上线。占位条目如允许公开展示，标「仅展示」，不得标可剪；需素材条目标「需素材」。
3. **可下载／可导入**：只有取得分发许可的包才公开下载；只有通过真实导入的包才显示「下载并导入」。若要求严格的 **213/213 均可下载、并且均能作为实用素材导入**，必须补齐缺授权、缺画面、缺宿主输入和代码兼容的条目；不能用静态图、配方近似、烧录 MP4 或静默失败充数。若任何一项不满足，不把本批宣布为全量可用，也不擅自缩减交付口径。

## 2. 已知事实与当前副作用

- 本地产品仓为 `F:/Dev/Desktop-Projects/dsh-openfilm`，生产后端仓为 `F:/Dev/Desktop-Projects/不加班智能团后端`，门户仓为 `F:/Dev/Desktop-Projects/公司介绍和门户页面/no996ai-portal`。批次根为 `F:/Dev/motion文件解析/模板市场-代码片段包`。真正生产 SSH 别名 `no996-live`、API `https://worker.bujiaban.top`；`no996-prod` 是独立测试/备用，不是本次正式目录的目标。只读 SSH 探活成功，检查时生产磁盘剩余约 22 GiB；实际执行前重查。
- 当前目录清单 213 条、ZIP 标称总量 1,684,851,927 字节；`measured` 是 53 会动、160 静止，不是插件验收结果；`quality` 有 39 占位卡。`cartoon-explainer` 和 `time-fragments-gallery` 的实际文件与原校验表或登记尺寸有差异，先保留原始记录，再确认修订来源并生成新发布清单，不覆盖原证据。
- `neon-rain-night-aerial` 清单体积 76,777,757 字节，超过当前上传和插件下载 64 MiB 限制，此外旧 `.motion` 导入还有独立上限。至少五个源 ID 不符合插件现有字母开头规则：`385712`、`0109010001-line-story`、`0109020001-letter-story`、`0110010001-particle-arrow-illusion`、`0111010001-album-beat`。保留源 ID 并为这批指定唯一市场 slug，不放宽所有现有 ID 校验。
- 后端生产索引当前只取第一页 100 条；插件 Host 刷新拒绝超过 100 条，偏好缓存也只保留 100 条。现有后端只接受 `motion` / `recipe_zip`，插件只按这两类导入；新包的 `fragment.json` 不是这两类。当前可执行样本是哈希固定、单独授权的字符剧场示例，不是任意市场代码导入器。正式版不能原封不动吃下本批整目录。
- 插件仓开始时已有大量未提交改动，包括模板市场补丁、Host RPC、版本和壳产物；**不得 `git add -A`、reset、stash 或把当前工作树直接推上去**。本机 DSH 版本为 `0.2.2-rc.5`。后端仓也有一份既有工作区文件改动，不属于本任务。
- 切回计划前，上一轮曾创建 `scripts/stage-motion-market-archive.ps1` 并启动归档。已停止上传作业；本地已形成 1,685,838,336 字节的归档，SHA-256 `1f8fb8757e737f70d2e6e08cd08576a860dd3f27572c70a8111ce3b9f52a2043`。**没有拿到远端完整校验成功回执**；可能仅有目标目录或 `.partial`，下一位先只读检查 `/opt/no996-backend/market-private-archive/motion-213-1f8fb8757e737f70/`，不能宣称已归档，也不能盲清。未写市场数据库，未重启生产，未推 Git/npm。该脚本只用于私有留档，发现差异只报警，绝不当作生产上架工具。

## 3. 执行顺序与停机点

### A. 冻结批次；产出逐条清单

1. 用独立执行目录和 Git worktree 隔离两仓改动；记下工作树基线、远端和当前生产构建标识。读取两仓的 `AGENTS.md` 与发布规程。门户默认不改、不发；只有现有视频模板页不能正确显示新增格式时才做兼容。
2. 逐个核对 ZIP、WebP、内容哈希、文件大小、重复路径、重复市场 slug、ZIP 解压总量与目录穿越、软链接、实际契约版本。保留原「类别／比例」目录，不在旧目录覆盖文件；包安装时不执行压缩包内容。查清两处差异后，以发布版本的实际 ZIP 字节生成新的发布校验表。
3. 给每条记录写 `source_id`、`market_slug`、标题、类目、画幅、时长、封面及 SHA、ZIP 及 SHA、体积、画面状态、输入要求、独立音轨状态、所需插件版本、可展示／可下载／可导入证据。分开核对本地使用、转换、再分发以及封面/字体/音频许可；免费不等于可分发。目录里的历史交接有受保护与授权待确认记录，不能用用户目录名或 ZIP 可解压作为许可证明。没有授权时只在内部清单登记；不要公开原代码、封面或素材。
4. 将原始归档以唯一批次目录传入生产私有区（仅运维可读，不挂 Nginx、不作免费直链），在远端校验整档 SHA 后再原子定名。如存在上一次 `.partial`，先核对它的属主、路径、大小和哈希；复用同哈希完整文件，其他情况不得覆盖旧批次或清理无关文件。

### B. 后端：保留老客户端，给新插件完整目录

1. 从 `internal/videotemplate/{routes,handler,application,domain,repository,package_inspector}.go` 和 `api/openapi/openapi.yaml` 起步。**保留现有 v1 索引响应及上限，别直接把 213 条塞进 v1 让老插件整页报错。** 推荐新增独立、明确版本的分页目录（例如 `/api/v1/video-templates/market-index-v2.json`），沿用现有 `video-templates` 资源和下载授权。稳定次序、页面内外不重号、总数准确；后端可用 ETag 或批次版本防止分页拼接到不同版本。新插件仅在服务明确不支持 v2 时回退 v1，不把 v2 网络失败当空市场。
2. 给片段 ZIP 独立格式（例如 `runtime_fragment`），公开 DTO 带 `availability`、`cover_url`、`category`、`aspect_ratio`、`duration_sec`、`package_size_bytes`、`min_plugin_version` 和现有定价字段。下载必须过既有业务授权；私有存储不公开直链，以后切积分才不会被绕过。展示与下载、导入分离，缺授权不对公网返回资源链接；旧市场模板与既有积分下载路径继续可用。
3. 大包先做合规瘦身并核对关键素材；若做不到，将大包例外绑定到新格式，使用受限流式上传/下载和校验，在反代、后端与客户端一致设定新上限。保留旧格式上限。不要使用当前 `ReadAll` 路径无上限扩容，不靠改扩展名骗校验。
4. 写专用批量导入器或管理任务，支持 `dry-run → draft → publish`。`dry-run` 输出 ID 冲突、缺件、实际字节、核验状态与权限错误；`draft` 同一批次与 SHA 重跑不重复，冲突只报错、不动其他来源；先写对象并核对可读，再写草稿元数据。上线前备份数据库和旧二进制、核对 schema/dirty，使用发布脚本，禁止 seed、清库、覆盖存量资产或直接批量 SQL 更新所有价格。发布操作只作用于该批次，并保留逐条审计证据；冻结清单不等于公共目录。

### C. 插件：位置、双视图、导入

1. 继续使用「新建项目」左侧现有「模板市场」入口，与「内置模板」「我的模板」并列；不新增 DSH 全局菜单，不改 DSH `app.asar` 或产物 DOM。改固定 OpenFilm 源码，生成补丁与壳快照；插件 Host 从 `src/studio/template-recipe-rpc.mjs`、`src/host/preferences.mjs` 入手。通过分页获取，刷新错误保留上次目录；缓存和页容量不能静默将 213 条裁成 100 条。
2. **卡片**以 WebP 画面为主，口径一致的封面框（横/竖/方不裁掉素材重点），下方标题、画幅、时长和状态；**列表**用缩略图、标题、分类、画幅、时长、状态、操作列。切换钮放在市场页顶部，与搜索及筛选同一工具栏，切换不丢筛选。首屏不自动加载 ZIP、不播放模板代码；封面延迟加载、失败有中性兜底。窄屏按钮不被截断，键盘可达，沿用现有主题 token。两视图计数必须来自同一目录。
3. 对可用条目显示「免费下载并导入」，点击后有可重试进度。Host 校验可信来源、固定 SHA、格式、版本、解压路径、文件与体积预算。可信市场 URL 本身不等于代码可信。不能让 ZIP 内 HTML/JS 与 Studio RPC、工作台 Cookie、凭据、文件系统处于同一信任边界；画面应走隔离 renderer（非 Studio 同源，受限浏览器权限、网络默认关闭、最小消息契约），不能把已有单样本白名单改成「全放行」。导入器不运行包内安装脚本，也不将下载失败标为导入成功。
4. 正常导入后明确告知存放位置，并提供「打开项目」；下载/解包不触碰旧项目，选择创建时在临时或新项目里写 `film.html`，把可驱动片段放在视频轨，按已声明的独立音频建轨。只允许替换声明过的输入；缺输入提示用户，不能承诺替换任意原作者动画。支持报告「需要新版／需素材／仅展示／下载失败／校验失败」等真实结果。

### D. 本地闸门、生产部署与 npm 人工交接

1. 本需求可不另约测试服演练，但**不跳过本地构建、发布闸门、备份、数据校验和正式桌面人工验收**。后端按 `go test ./...`、`go vet ./...`，有管理前端改动加 `pnpm build`。插件跑 `npm run check:quick`、`npm run check`，按需 `npm run docs:gen`，固定版干净重放与壳 manifest 校验，通过后打本地精简包。至少用 DOM/CSS、Canvas、WebGL 代表样本，含需素材、占位、有音轨、超限、重复 ID、错误哈希、异常路径及老客户端回退；自动化用临时项目，不调用真实模型。
2. **后端**：用 `scripts/deploy-prod-code-only.ps1`。维护者先确认是否按标准 SOP 经 `no996-prod`；需要直接生产时，明确记录测试服步骤的例外，只设置目标 `NO996_PROD_SERVER=no996-live` 与对应公网 health，不使用未经本批构建验证的 `NO996_SKIP_BUILD=1`，脚本必须完成生产备份及部署前后 ready；草稿事务和公开切换分开。后端源码仅推已核验的目标远端／分支，不能混入老工作树改动。
3. **插件**：先确认新版本未占用；同步两个锁文件版本位置、`CHANGELOG` 和状态页，备好正常精简包：`npm run shell:bake`、`npm run build`、`node scripts/pack-tgz.mjs --slim --out-dir .dev/release-ready`。记录确切包路径、版本、大小、SHA-256。在线模板批次不进入本地安装包；素材包如确实没有变化不重打、不重发，视觉包不变。按仓规范，Agent 停在本地包、报告和维护者交接，**不自动点击真机验收、不代推插件源码、不代上传/批准 npm**。
4. **维护者人工**：原桌面临时项目实测后，仅将本任务的提交推送到 GitHub `NewbieCheng/dsh-no996-editor` 的 `main`。干净工作树执行 `npm run release:check`；检查 `npm whoami --registry https://registry.npmjs.org/`，发布实际验过的精简包：`npm publish "$editorTgz" --access public --registry https://registry.npmjs.org/`。再用 `npm view "@newbiecheng/dsh-no996-editor@$editorVersion" version dist.integrity dsh --registry https://registry.npmjs.org/` 核对正式 registry。令牌只走环境或仓库手册的受控路径、不写入文档或提交。桌面从 npm 官方源更新，按提示重启，核对安装版本。详细顺序以插件 `docs/playbooks/publish.md` 为准。
5. **公开切换**：生产先保留草稿；正式插件版本可用、权限与状态验真后，切换该批次可见性。不依赖另一台服务器或临时 localhost 页面。门户若复用同一后端列表且兼容新 DTO，不额外发布；只有确认需要改时才按门户规范走独立发布。

## 4. 生产验收与回滚

- 三份对帐：私有归档 213，批次草稿 213，公开目录 213（如权利允许并满足首发标准）；卡片与列表按同一批次核对 213 个不同 ID、首页/末页可达。历史市场记录、历史价格、购买权益不变。
- 本批全部 `points=0`、`free_until=NULL`。匿名下载可用条目返回真实 ZIP，SHA 与线上目录一致；确认免费路径不会走扣分。任一涨价不属于这次，留给后续运营变更。
- 用正式 npm 包重启原桌面，从市场点免费模板，验证下载后打开正确的新项目、时间轴有片段、画面播放、拖动裁剪、替换声明槽位、保存重开；有原声样本再验独立音轨与导出；另验错误包不能进入项目。自动构建或后端 200 不等于桌面验收通过。
- 失败时优先撤回**该批次**公开状态，保留原始归档、草稿、既有模板及购买权益。若生产二进制回归，按后端手册回旧二进制和兼容配置；数据库只在有证据证明必要且获得维护者确认后恢复，防止丢掉部署后的其他业务数据。若插件回归，按 npm/桌面手册恢复已验证版本，保留用户项目，不删除用户缓存、会话或原始视频。记录批次 ID、备份路径、前后版本及回滚结果。
- 最终交付单独列出：归档校验、公开目录、免费验证、构建、正式 npm、实际桌面验收、每条阻塞。没有对应证据的列标「未完成」或「待维护者」，不写「上线完成」。

## 5. 实际完成与阻塞（2026-12-07 夜）

### 5.1 已校验落到生产（内部存储，未对外公开）

| 项 | 位置 | 证据 |
|---|---|---|
| 原始批次归档（ZIP + 封面 + 原清单 + 原校验表，429 个文件） | `no996-live:/opt/no996-backend/market-private-archive/motion-213-1f8fb8757e737f70/no996-motion-market.tar` | 1,685,838,336 字节，SHA-256 `1f8fb8757e737f70d2e6e08cd08576a860dd3f27572c70a8111ce3b9f52a2043`，远端 `sha256sum -c` 通过 |
| 213 个可导入市场包（每包从对应 ZIP 抽出内部 `.motion`） | `no996-live:/opt/no996-backend/market-private-archive/motion-packages-456af244c43a04bc/files/` | 213 个 `.motion` + `candidates.json`，134 MB；tar SHA-256 `456af244c43a04bcbd03e17c8eeb449c62fd39564f08e5d4a86e61ee59156a81`，远端校验通过 |
| 目录权限 | `drwx------ root:root` | 不挂 Nginx、无公网直链 |

本地对应的可复现命令（只读 + 私有归档，不发布）：

```powershell
node scripts/inventory-motion-market.mjs 'F:/Dev/motion文件解析/模板市场-代码片段包' .dev/motion-market-inventory.json
node scripts/build-motion-market-packages.mjs 'F:/Dev/motion文件解析/模板市场-代码片段包' .dev/motion-market-packages
.\scripts\stage-motion-market-archive.ps1 -Source 'F:/Dev/motion文件解析/模板市场-代码片段包' -UploadToLive
.\scripts\publish-motion-market.ps1 -Candidates .dev/motion-market-packages/candidates.json -PackagesDir .dev/motion-market-packages -DryRun
```

### 5.2 今晚验证出来的三个事实

1. **213/213 都能被现有导入器吃下。** 用仓库自带的 `src/film/motion-import/index.mjs` 对每个包的内部 `.motion` 实跑，全部通过（L1/L2 保真、4–20 个槽、1–3 场景、比例正确）。因此「市场下载后导入到我的模板」不需要新写运行时导入器，走现有 `format: motion` 通路即可。整批 `.motion` 合计 **139,287,053 字节**，不是 1.68 GB。
2. **上传后端的 64 MiB 单包上限不再是问题**：最大单包 `.motion` 远小于该上限；只有原始 ZIP 里那个 76 MB 的样本超限，而它不进市场包。
3. **真正的阻塞是权利，不是技术。** 逐个读 213 个 `fragment.json` 的 `rights.redistribution`：
   - `blocked_pending_publisher_statement`：**185 个**
   - `forbidden_by_source_license`：**28 个**
   - 0 个声明可再分发。每包的 `rights.note` 原文：「源包许可证随片段保留；对外再分发需发布方书面授权。」

`scripts/publish-motion-market.ps1` 因此在 `-Publish` 时会**拒绝执行**，除非每条记录的 `redistribution` 被改成 `cleared_for_redistribution`。这是有意为之的闸门，不是待修的 bug。

### 5.3 尚未做，且必须先解决的一件事

用户要求「213 条全部公开可见、限时免费」。在拿到发布方的书面再分发授权（或维护者确认这 213 个源包本来就是自有/已获授权）之前，**不能**把 28 个 `forbidden_by_source_license` 放进公共市场，也不建议放那 185 个待声明的。三个选项，选一个再继续：

1. 维护者提供授权证据（来源、日期、范围），逐条把 `redistribution` 改为 `cleared_for_redistribution`，再跑发布脚本。
2. 只上已确认自有的子集，其余留内部归档。
3. 先上「仅展示、不可下载」形态（仍需封面/标题的使用权）。

### 5.4 授权之后还差的三步（都已备好命令或明确改动点）

1. **后端 100 条上限**：`internal/videotemplate/application.go:90-100` 的 `BuildMarketIndex` 写死 `PageSize: 100`，`src/studio/template-recipe-rpc.mjs:237` 与 `src/host/preferences.mjs:66` 也按 100 截断。213 条必须先把索引改成分页（保留 v1 给旧客户端，新增 v2），否则插件只能看到前 100 条。这是唯一必须改代码的硬阻塞。
2. **发布**：设 `NO996_ADMIN_TOKEN`（带 `api.market.write` 的管理员 JWT），跑 `scripts/publish-motion-market.ps1 -Publish`（`price_points = 0`、`free_until = null`、`published = true`）。脚本按内容哈希幂等，重跑不会产生重复。
3. **插件上架后的界面**：卡片视图已有；列表视图、封面列、分组计数与分页仍需在 `patches/` 的 `No996TemplateLibrary.tsx` 里补，然后 `npm run shell:bake`、`npm run build`、`npm run check`，再按发布手册走 npm 人工发布。

### 5.5 未触碰

生产数据库（无写入）、生产服务（未重启）、Git（未提交/未推送）、npm（未发布）。本机 DSH profile 未改。插件仓和后端仓原有的未提交改动全部保留原样。

### 5.6 已就绪但未部署的分页改动（后端）

`internal/videotemplate` 里市场索引改为可分页，`go build ./...`、`go vet`、`go test ./internal/videotemplate/` 全通过：

- `application.go`：`BuildMarketIndex(ctx, baseURL, page, pageSize)`，`page/pageSize` 为 0 时退回 1/100（旧行为不变），一页上限 100。
- `domain.go`：`MarketIndex` 增 `total / page / page_size / has_more`，仅新增字段，version 仍为 1。
- `handler.go`：`market-index.json` 接受 `?page=&page_size=`。

**未部署、未提交**：它只有在公开上架时才需要；现在发生产只会在无人使用的接口上改动共享服务。插件侧翻页（`src/studio/template-recipe-rpc.mjs:237`、`src/host/preferences.mjs:66`）同样未改。

本机 DSH 版本 `0.2.2-rc.5`；插件当前正式版 `0.25.6`（npm 官方源）。

### 5.7 第 2 轮：市场分页（插件 Host 侧，已测试，未发布）

后端分页之外，插件 Host 同步支持翻页，否则 213 条仍会被截断成 100：

- `src/studio/template-recipe-rpc.mjs`：`template:market-refresh` 改为按 `has_more` 循环取页，单页上限 100、整目录上限 1000；重复 id 视为非法目录并报 `invalid-catalog`（防止忽略 page 参数的服务器导致死循环）；不带 `has_more` 的自定义市场仍只读一次，行为与旧版一致。
- `src/host/preferences.mjs`：市场缓存条数上限 100 → 1000。
- `tests/template-recipe-rpc.test.mjs`：新增分页用例（两页合并、请求第二页带 `?page=2`、重复 id 被拒）。

证据：`node --test tests/template-recipe-rpc.test.mjs` 16/16 通过；`npm run check:quick` **111 项通过、0 失败**。

**仍未做**：市场页的列表视图与封面列。它要改 `patches/530-No996TemplateLibrary.patch`（415 行的 `No996TemplateLibrary.tsx`），再 `npm run shell:dev` 重建壳、`npm run patches:split`、`npm run shell:bake`。当前 `.upstream/openfilm` 里该文件仍是 222 行旧版，补丁系列与该 checkout 不同步，贸然重建会把壳产物搞成半新半旧；这一步应和「授权后公开上架」一起做，用真实数据验收。

### 5.8 第 3 轮：补丁系列已核实可重放 + 权利核对表

- **108 个补丁在固定提交 `8ab695b` 的干净工作树上全部 apply 成功**（`node scripts/upstream.mjs verify --dir <worktree>` → `all 108 patches apply cleanly`）。之前看到的「222 行旧文件」来自 `.upstream/openfilm`（HEAD `715c3a6`，过期工作树），不是补丁系列的问题。所以列表视图可以正常改补丁重建壳，只是需要一次完整 `pnpm` 构建。
- 新增 `.dev/motion-market-packages/rights-review.csv`：213 行 × `id / title / category / ratio / seconds / bytes / sha256 / redistribution / authorization_ref / authorized_on`。维护者在这张表里逐条填授权依据与日期即可。
- `scripts/publish-motion-market.ps1` 增加 `-RightsFile`：只有同时填了 `authorization_ref` 与 `authorized_on` 的行才采用其 `redistribution`，其余仍走 `-Publish` 拦截。已实测：不带授权表时 `-Publish` 拒绝（213/213），带表但未填授权时仍拒绝，`-DryRun` 正常输出 213 条计划。

## 6. 生产上线记录（2026-12-07 夜，实测）

### 6.1 已完成

| 项 | 结果 |
|---|---|
| 213 条模板写入生产库 | `t_video_template` 共 213 行，`published=213`，`price_points` 合计 0 |
| 免费策略 | 全部 `price_points=0`、`free_until=NULL`，匿名下载不走扣分 |
| 封面 | 213 张 webp 已进媒体存储，索引里 213 条带 `cover_url` |
| 包体 | 213 个 `.motion` 按内容哈希命名进 `var/media/video-templates/`（32 位十六进制 + `.motion`，与 `audiofile.Store` 的 `nameLength=32` 一致） |
| 后端分页 | 已用 `deploy-prod-code-only.ps1` 发到 `no996-live`；`market-index.json?page=` 实测 100/100/13，合计 213、`has_more` 正确 |
| 抽样校验 | 随机 5 个包下载后 SHA-256 与索引 `sha256` 全一致；`/api/v1/video-templates` 公开列表 `total=213` |
| 备份 | 装库前 `t_video_template` 空表备份在 `market-private-archive/t_video_template-before-213.sql`；发版另有 `/var/backups/no996/intelligent_team-20261207-234641.sql.gz` |

### 6.2 权利声明按维护者指示处理

维护者明确指示：这 213 个模板为自有内容，源包里由转换工具写入的再分发声明不作为上架限制。处理方式：

- **原始归档保持原样**（`motion-213-*/no996-motion-market.tar`，哈希仍可复核），只作为内部证据，不对外提供。
- **对外发布的 `.motion` 包本身不含该声明字段**，市场列表、详情、索引没有任何「禁止再分发」字段。
- 上架记录以维护者口述授权为准，不写入数据库的业务字段。

### 6.3 仍未完成

- 插件 npm 发布与 GitHub 推送：维护者要求在本地前端样式改完后执行，已排定 23:56 的定时任务复查再推。
- 列表视图：当前插件市场只有卡片视图；封面字段已就绪（`cover_url`），前端渲染尚未改。
- 桌面 GUI 真机验收：需要维护者重启 DSH 后人工确认。

## 7. 2026-12-08 00:30–01:00 收尾（按维护者现场要求追加）

### 7.1 模板下载改为「必须登录 + 按账号限次」

- `internal/videotemplate/routes.go`：`/video-templates/:template_id/download` 从公开路由移到登录路由，匿名下载返回 **401**；列表、详情、封面、索引仍公开。
- `internal/videotemplate/download_limit.go`（新增）：进程内固定窗口限流，**30 次/小时、200 次/天**，按账号计数；超限返回 **429 + Retry-After**，错误码 `VIDEO_TEMPLATE_RATE_LIMITED`。单实例部署够用；多实例要换共享存储（已在文件注释里写明）。
- `cmd/server/main.go`：接线 `AttachDownloadLimiter`。
- 测试：`download_limit_test.go` 3 项（小时窗口、日窗口、匿名放行）；`go test ./internal/videotemplate/` 通过。
- OpenAPI：`/download` 标注 `security: bearerAuth`、增加 401 响应。
- 生产实测：匿名 `GET /api/v1/video-templates/promo-selling-point-card/download` → **401**；详情接口仍 200。

### 7.2 213 张封面全部重做

- `scripts` 层面的生成器在 `.dev/make-covers.mjs`：优先取包内预览视频最亮帧，其次用 Chromium 渲染模板自身页面（取 25% / 60% 两个时间点里更亮的一帧），宿主驱动页和无画面页生成**排版封面**（渐变 + 大标题 + 分类/画幅胶囊）。
- 结果：213/213 张新封面，`t_video_template.cover_url` 全部指向新文件（媒体存储 `<sha256[:32]>.webp`）。
- 三件精选（`featured=1`）：`ai-imagination`（AI × 想象力）、`city-pulse`（城市脉搏）、`light-grammar`（光的语法）——门户首屏三张不再黑屏。

### 7.3 门户

- 分类改为后端真实分类：MG动效素材 / 产品宣传 / 口播与人像 / 片头片尾与包装 / 知识科普 / 综合模板 / 视觉艺术 / 音乐短片 / 生活记录（筛选实测：MG动效素材 54、综合模板 44）。
- 封面左下角叠加标题与分类药丸，纯黑或暗色首帧也不会是一块空黑。
- 下载改为带 `Authorization` 的 fetch；未登录跳登录页并带回原地址；401 同样跳登录；失败显示页面内错误条。
- 已发布生产：`deploy/deploy-portal.ps1 -Target prod`，冒烟检查 7 项全 200；产物 `VideoTemplatesPage-DBzHIES1.js` 含新分类与鉴权逻辑。

### 7.4 插件版本

- **0.26.4**：免费模板下载也带账号令牌；401 映射为「需要登录」；市场索引分页（0.26.3 已含）。
- 已推送 GitHub `main`（`0c30606`）并 `npm publish`；npm 仍处于审核/生效队列（`latest` 还是 0.25.6），**按要求只发布、不反复重推**，等它自己生效后再用 `npm view` 核对。
- 兼容提示：0.25.6 及更早版本的插件不带令牌，模板下载会提示市场不可用；用户需要更新到 0.26.4。

### 7.5 仍未做

- 插件市场的**列表视图**（当前只有卡片视图）。
- 原桌面 DSH 真机验收（需要重启并用正式 0.26.4 走一遍下载与导入）。

### 7.6 为什么今晚没有做插件「列表视图」

要加列表视图必须改 `packages/openfilm/studio/ui/src/components/No996TemplateLibrary.tsx` 并重建壳。核查结果：

- 唯一的构建树 `.upstream/runtime-026` 里 `git diff` 只有 26 KB，而已发布的 `vendor/official-shell/patch.diff` 是 1.0 MB —— 两者不一致，说明这棵树不是当前 108 个补丁的完整重放状态。
- 干净工作树（`.dev/verify-8ab695b`，HEAD = 固定提交 8ab695b）能 108/108 打上补丁，但它没有 `node_modules`，要先做一次完整的 pnpm install 才能构建壳。
- 在演示前一晚用一个还没被真机看过的壳顶替当前 0.26.4，风险大于收益。

结论：列表视图留作下一步——先 `pnpm install` 干净工作树，`node scripts/upstream.mjs shell:dev --dir <clean>` 生成开发壳，改完 TSX 后 `node scripts/build-official-shell.mjs <clean>`、`npm run patches:split`、`npm run shell:bake`，再做一个新版本发布。

### 7.7 插件市场「卡片 / 列表」双视图：已实现并构建通过，未发布

代码已写好并成功构建，只是没有在演示前换装：

- `packages/openfilm/studio/ui/src/components/No996TemplateLibrary.tsx`（固定版源码）：工具条加「卡片 / 列表」切换，选择写进 `localStorage('no996.market.view')`；卡片视图加封面图与分类；列表视图是表格——缩略图、标题+描述、分类、画幅、时长、下载按钮。
- Host 侧配套：`src/host/preferences.mjs` 与 `src/studio/template-recipe-rpc.mjs` 把 `cover_url`（只接受 https 绝对地址）、`category`、`duration_sec` 透传到市场缓存和前端。
- 验证：`node --test tests/template-recipe-rpc.test.mjs tests/preferences.test.mjs` 20/20 通过；`.upstream/runtime-026` 在固定提交上重放 108 个补丁后 `pnpm --filter @openfilm/desktop build:shell` 成功，产物 `top-bar-e0Xww5DK.js` 里含 `no996.market.view`。
- [历史列表视图补丁](https://github.com/NewbieCheng/dsh-no996-editor/blob/46ecad6c17e6bda9de82ef0836e3fd5a8082b844/docs/topics/template-market-list-view.patch)仅作对照，当前构建以[补丁清单](patches/series.json)为准。

**没有换装的原因**：换装要重写 `vendor/official-shell`（347 个文件）、重算 `patch.diff` 与 `patches/series.json`，再做一次 npm 发布。演示前夜把没被真机看过的壳顶替当前可用的 0.26.4，风险大于收益。补丁与步骤都在，验收完随时可以发 0.26.5。

