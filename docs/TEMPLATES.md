<!-- doc
id: templates
reader: 做模板的人
fact-source: vendor/templates/**、scripts/templates-build.mjs
checked: 0.31.0
rot-if: 模板结构、_kit、构建流程或提示词注入链路变化
-->

# 模板与素材库

内置模板从示例页创建：Vibe 科普剧场、纸纹讲堂、手绘笔记和动效风格样片。仓库还保留两套立体翻页书示例，不随主插件分发。模板由 `scripts/templates-build.mjs` 从镜头数据与场景源生成，随项目复制本地资源。原 `replica-film`（产品名「知识大赏」）已移除。

```
vendor/templates/
├── _kit/                     ← 素材库（源）
│   ├── catalog.json          ← 机器可读目录：每个单元的槽位、说明、样式文件
│   ├── render.mjs            ← 组装器：槽位填充、重复块、单元样式与音轨合并
│   ├── motion/motion.js      ← no996-motion-runtime 生成的静态兼容副本
│   ├── vibe/{vibe-canvas.js,vibe-overlay.js,page.mjs} ← Vibe 原创隐喻画布 + 口播避脸浮层
│   ├── paper/{tokens.css,units/*,page.mjs}
│   └── sketch/page.mjs
├── paper-texture/
│   ├── manifest.json         ← 给 OpenFilm 的元信息（不变）
│   ├── template.json         ← 给构建器的元信息（kit / 尺寸 / 镜头墙标题）
│   ├── shots/shot-01.json    ← 一个镜头 = 一份数据
│   ├── pages/shot-01.html    ← 产物（提交进仓库）
│   └── assets/kit.css        ← 由 _kit 合并出的样式（产物）
```

## 可复用包（源码唯一实现）

- `packages/no996-scene-kit`：`page` / `shotWall`、转义文本层、定时字幕层、安全区与角落实例，以及普通 `<script>` 可用的 `No996Scene` 帧运行时。
- `packages/no996-motion-runtime`：44 个闭式动效函数，提供 ESM 与静态浏览器脚本；各模板的 `vendor/templates/<模板>/assets/motion.js` 是它生成的兼容副本，不再单独维护第二份实现。

改包源码后运行 `npm run packages:build`，再运行 `npm run templates:build`。`npm run check` 会同时检查包产物与模板产物是否过期。两个包随源码仓和主插件发布包携带，**当前尚未作为独立 npm 包发布**；外部 AI 的独立 CLI/Skill 入口仍以公开仓库 README 为准。

## 为什么要有构建步骤

OpenFilm 把页面当**静态 HTML** 渲染：没有打包器、没有模块加载、没有 fetch。
所以"可编辑"只能落在两处：

1. **源**要小、要人能读懂：一个镜头一份 JSON，一个单元一对 `.html`/`.css`；
2. **产物**要能直接跑：生成好的页面提交进仓库，模板安装/播放时不依赖任何工具。

代价是改了源必须重新生成（`npm run templates:build`）。这一点有测试兜底：
`npm run templates:check` 在页面与源不一致时退出码为 1，CI/提交前跑一次即可。

## 各模板的模型不同，不要套用同一套思路

| 模板 | 模型 | 可编辑的东西 |
|---|---|---|
| `vibe-explainer` | **双比例可编辑图解**：竖屏上下分层、横屏图文并排，静态 DOM/SVG + 按时间驱动的动作与独立拟音轨 | `shots/*.json`、`_kit/vibe/scene-copy.mjs`（文案），`_kit/vibe/editable-page.mjs`、`_kit/vibe/scene-visuals.mjs`（布局与图解），`template.json`（拟音） |
| `paper-texture` | **双比例静态讲义**：竖屏上下讲授，横屏课件／人物并排、步骤三栏 | `shots/*.json`、`_kit/paper/page.mjs` 与可复用单元 |
| `sketchnote` | **双比例七幕纸面**：竖屏单页推进，横屏左右摊页；DOM/SVG 可编辑 | `shots/*.json`、`_kit/sketch/content.mjs`、`_kit/sketch/page.mjs`、`vendor/templates/sketchnote/assets/sketch.css` |
| `motion-styles` | **双比例动效样板**：扁平矢量与包豪斯两幕，文字与几何分层 | `shots/*.json`、`_kit/motionstyle/page.mjs`、`vendor/templates/motion-styles/assets/motion-scene.css`；原上游样片仅作风格参考 |
| `popup-book` | **双比例章节卡**：纸页翻转、拉片和独立插图，可重排五个片段 | 章标、标题、正文、拉片文字可逐层编辑；插图是独立本地素材，可改对应页面的图片引用。拟音、配乐是独立时间轴音轨。 |
| `popup-book-original` | **原作完整版**：仅 16:9，完整 38.2 秒的连续 Three.js 纸景，无横转竖裁切 | 原文纸带字幕是独立 DOM 层，原始拟音／配乐分轨；六项原作设置可在项目本地更改。3D 道具仍是一个连续合成，不作为 UI 独立图层。 |

立体书原作的 [来源与第三方许可](../vendor/templates/popup-book-original/ATTRIBUTION.md) 随模板保留。构建时把固定版本原作场景编译成一个本地经典脚本，通过 `window.film.frame(t)` 驱动原作时间轴；运行时不请求 HyperFrames、Three.js CDN 或字体网络。

`sketchnote` 的 `notebook.js` 按**绝对时间**绘制整场戏，页面只声明 `START` /
`DURATION`。窗口写错时画面看着正常、内容却错位，所以有一个测试专门校验七个
窗口首尾相接。

## 素材单元（catalog）

所有单元登记在 `vendor/templates/_kit/catalog.json`：

```json
"paper.head": {
  "file": "paper/units/head.html",
  "css": "paper/units/head.css",
  "kind": "block",
  "slots": ["kicker", "title"],
  "vars": ["--kicker-size", "--title-size", "…"],
  "doc": "顶部双行标题。kicker 是字距拉开的小字，title 可用 <em> 做麦黄衬底高亮。"
}
```

- `file` / `css` 是相对 `_kit/` 的路径；`kind` 为 `block`（独立区块）或 `item`（只被重复块使用）。
- `slots` 是这个单元要求的槽位名；`vars` 是它读的 CSS 变量。
- `doc` 写"它是什么、什么时候用"，这是给下一个人（或下一个模型）唯一的线索，不要省。

现有单元：

| 前缀 | 覆盖 |
|---|---|
| `paper.*` | 纸纹讲堂：标题、课件台、名牌、人物窗、字幕胶囊、步骤 |
| 笔触原语 | 手绘笔记的笔触在 `vendor/templates/sketchnote/assets/drawing-tools.js`（线、圈、箭头、便利贴、荧光笔） |

数量与逐个单元清单见 [`reference/kit.md`](reference/kit.md)（脚本生成）——正文不写数。

## 写一个单元

在 `vendor/templates/_kit/paper/units/` 下新建一对文件（同名的 `.html` 与 `.css`），
例如 `quote.html`：

```html
<div class="pull-quote">{{props.text}}</div>
```

`quote.css` 放它的声明（只用变量，不要写死会用到的字号）。然后在
`catalog.json` 里登记，最后在某个镜头的 `units` 里引用：

```json
{ "unit": "paper.pull-quote", "props": { "text": "{{copy.quote}}" } }
```

槽位规则（`render.mjs` 里就是这几条）：

- `{{props.x}}` —— 转义后插入；
- `{{{props.x}}}` —— 原样插入 HTML（单元作者显式声明"这里要标记"）；
- `{{copy.x}}` —— 直接读镜头的 `copy`，同样有 `{{ }}` / `{{{ }}}` 两种；
- `{{#if props.x}}…{{/if}}` —— 有值才保留这一块（**不支持嵌套**，需要分支就拆成两个单元）；
- `repeat` —— 一个单元渲染 N 次拼进父单元的槽位：

```json
{ "unit": "paper.steps",
  "repeat": { "unit": "paper.step", "as": "items",
              "items": [{ "num": "1", "title": "放素材", "body": "…" }] } }
```

## 加一个镜头

1. 在 `shots/` 里加 `shot-20.json`（`id` 必须与文件名一致）；
2. `npm run templates:build <模板名>`；
3. `npm run test` —— 会校验标记、样式、选择器、时间轴与"目录自包含"。

镜头墙 `film.html` 是**生成**的：`at` 由前面镜头的时长累加得出，`#t=` 来自镜头
自己的 `duration`。手写这两处曾经对不上（影片能播，只是内容错位），现在不会了。

## 模板目录必须自包含

安装模板是把**整个模板目录复制**进项目（`src/official/official-templates.mjs` 的 `copy`）。
所以页面里不能出现指向模板目录之外的相对路径——例如 `../../_kit/…` 在仓库里能
跑、复制进项目后 404。需要共享的样式由构建器合并成 `<模板>/assets/kit.css`，
且有一条测试扫描每个页面的 `href`/`src` 来守这个边界。

## 模板可选：先搜索，需要时只读一款

- **从零开始**：无需查模板。已有片保留画布，新片优先使用用户指定比例，再参考明确选中的模板，最后用产品默认值。
- **找参考**：`no996_library(kind="template", query="口播", ratio="9:16", category="字幕")` 返回最多 5 个摘要；比例和分类是可选筛选，没有匹配不会退回全目录。分类来自 `tags`，没有明确比例的模板不冒充支持该比例。
- **读详情**：`readTemplate="<id>"` 只读取选中的规格和可选说明，外部文本作为参考数据，不触发项目写入。旧的 `take` 对包内模板为只读兼容入口。使用整套模板建片请走「新建项目」；导入配方用 `no996_template(op="get", id=..., scene=..., offset=...)` 分页查场景槽位。

### 新增模板不用改系统提示词

包内完整模板在 `vendor/templates/<id>/`；其 `manifest.json` 包含 `id`、`title`、`entry`、`mode`，目录名要与 ID 一致。建议提供 `description`、`version`、`tags`、`ratios`（如 `["9:16"]`）、`slots` 和 `dependencies`；`prompt.md` 可选，详情只读取有限长度。

内置模板若提供经过验证的多比例布局，在 `manifest.json` 声明 `"layoutVariants": { "defaultRatio": "9:16", "ratios": ["9:16", "16:9"] }`。构建器对每个比例独立调用渲染器，默认版仍为 `film.html` + `pages/`，非默认版使用 `film-landscape.html` + `pages-landscape/` 或对应的 `portrait` 名称。共用素材在 `assets/`，不要让备用布局依赖另一个版式的镜头页面。创建时 Host 只安装被选中的页面和公共素材，将其影片入口落成项目的 `film.html`；指定的比例不存在则拒绝，不根据标签猜测、不裁剪另一版代替。外部参考的 `ratios` 仅是检索元数据，不授予安装或执行能力。

从可信渠道解包的外部模板可放在 `~/.openfilm/Templates/<id>/`，由同一工具以 `external:<id>` 发现。当前外部包**只支持检索、读取参考**，不自动下载、预览或复制 HTML/JS 到项目；这些能力需要独立的校验与隔离。OpenFilm 自带多轨素材模板仍通过 `openfilm/` ID 查阅和复用。

内置模板来源保存在 `.film/templates.json`，新建配方项目记录 `.film/template-reference.json`。后者只带画幅和场景／槽位／素材计数，不带原包说明、脚本、个人 Skill 或提示词；新增、查看和选择模板不写项目 `AGENTS.md`，旧块原样保留。

## 常用命令

```sh
npm run templates:build          # 重新生成所有模板页面与镜头墙
npm run templates:check          # 只校验是否与源一致（不一致退出码 1）
node --test tests/templates-kit.test.mjs   # 模板专项：标记/样式/选择器/时间轴/自包含
```

## 动效风格样片（motion-styles）

与另外三个模板的模型不同：它不做版式拼装，而是把 `vendor/motion/styles/demos/<slug>`
里**上游整片样片**包成 OpenFilm 页面。样片本身就是「给定 t 画一帧」（`window.renderAt`），
所以页面组装器 `_kit/motionstyle/page.mjs` 只做三件事：

1. 把样片要 fetch 的 JSON（`cues.json` 等）内联进页面（`file://` 下 fetch 会被拒绝）；
2. 去掉 `/assets` 字体链接，缺失字体走系统回退（**字形与上游成片不同**，这是已知差异）；
3. 包上 `window.film = { duration, width, height, ready, frame }` 与视口缩放。

两种镜头来源：

1. **直接封装样片**（`style`）：样片能单文件运行时用它，绘制逻辑一行不动；
2. **按 brief 重写**（`scene`）：样片缺素材/要 three.js 时用它，场景文件里用
   `Motion` 的词汇自己画。第二镜（包豪斯）就是这种，见 `shots/shot-02.scene.html`。

```sh
# 封装样片
{ "id": "shot-02", "title": "…", "duration": 10, "style": "01-flat-vector" }
# 自写场景
{ "id": "shot-02", "title": "…", "duration": 8, "scene": "shot-02.scene.html" }
npm run templates:build motion-styles
```

自写场景里 `DURATION` 与 `draw(t)` 是契约：页面外壳会把 `window.film.frame` 转给它。
父层做非整数缩放时记得给文字容器 `will-change: transform`（否则 Chromium 会把字
栅格化成条带再拼接，抽帧能看到横向接缝）。

约束：样片必须能**单文件运行**（内联 module）或只依赖同目录的 JSON。依赖 `js/` 子模块、
`/node_modules`、three.js 的样片（05/07/10/19/22）不能直接搬——先按 `docs/MOTION.md`
的引擎契约决定是内联打包还是重写。

## 另一套：本地模板（配方）与 .motion 导入

上面讲的是随包发行的模板单元（`vendor/templates/`，由 `render.mjs` 组装）。用户自己做的模板走的是另一套更小的格式：**配方**（`recipe.json`），由用户项目或 `.motion` 包提炼而来。

| | 随包模板单元 | 本地配方 |
|---|---|---|
| 来源 | 仓库源码，构建期生成 | 用户项目、用户导入的 `.motion` |
| 可替换 | `catalog.json` 的槽位名 | 配方 v2 的 `slots`：文字/图片/视频/音频 |
| 存放 | `vendor/templates/<id>/` | DSH home 下的模板库，按 id 分目录 |
| 生成项目 | `render.mjs` | `recipeProjectFiles()`，产出自包含静态页 |

要点：

- 配方里的素材按**内容哈希**命名（`assets/<sha256>.<ext>`），包里的文件名永远不当路径用。
- 材质替换走 `template:local-create` 的 `values`（文字）与 `media`（字节），不传磁盘路径。
- `.motion` 包只做静态解构：参数与素材可用，代码与运行时**不执行**，保真度按 L1–L4 如实标注。

### 导入 .motion

「视频创作 → 新建项目 → 我的模板 → 导入 .motion」：可多选文件（每个最大 24 MiB），点「确认导入」后依次入库。建片选「使用默认创建」可保留文案与素材；需要替换时展开「高级设置」，按场景筛选或翻页。配方最多 2048 个槽位、64 个场景、512 项素材；原有 ZIP 安全边界不变。原生 No996 包和 [MotionGit 公开内容包](https://motiongit.com/spec)按清单识别，不靠文件名。

- MotionGit 适配 `0.1.0-draft.1`。它只把可识别的文字字段和有明确复用许可的素材映射成槽位，重新生成 No996 页面；不执行原包代码，不还原原始场景、关键帧、字体或混音。标签不等于原预设；不满足再分发条件的预设文案和素材不会带入，详见 [MotionGit 许可说明](https://motiongit.com/help/license)。
- No996 `.motion` 要保留已有的镜头顺序、不同镜头时长和独立图层，请交付 `motion.json` 中的 `no996.format: "no996-embedded-recipe/1"` 及 `no996.recipe`（配方 v2）。配方 ID 要与外层 ID 一致；使用 No996 规范化场景、明确的槽位目标及包内素材，并在外层 `assets` 登记这些文件。插件会验证场景白名单、槽位、素材类型、字节数及 SHA-256，不执行原包代码。`L3` 表示保留了交付的配方结构，不表示复现了原网站画面。结构或素材校验失败不会悄悄退成骨架。
- 只有参数和素材时，原生包可填写 `params[].defaultText` 和 `params[].assetPath`，为同类型图片或视频明确绑定各自文件；其他未绑定的已声明视觉素材可作为独立素材镜头。`no996.source.rule: "generic"` 的产物仍按占位稿导入，路径占位不算可编辑文案，无图片或视频时给出提示。
- 给转换侧的验收材料：逐镜头的真实时长与顺序、图层或槽位 ID、原画布、独立且获准使用的图片／视频／音频文件、素材绑定，以及一份原版参考预览或关键帧。不能分层导出的动态效果可另交获准使用的扁平视频，并标注为单个视频层，不能冒充可逐层编辑。只交到了 WAV 或路径清单时不要把该批次标为完整转换。
- 交付格式、字幕、背景音乐及跨平台验收，见 [结构化 Motion 转换交付规范](reference/motion-conversion-handoff.md)。
- 个人下载和其他受保护包需要发布方授权导出。没有授权导出时，请取得可转换的内容包再导入；购买或下载本身不等于允许拆包转换或再分发。
- 开发入口为 [公共导入器](../src/film/motion-import/index.mjs)，首个外部适配器为 [MotionGit](../src/film/motion-import/motiongit.mjs)。适配器产出配方与素材字节，Host 校验后交给现有模板库；市场先验索引哈希，再走同一解析，不借用本地用户的授权导出能力。

## 已知未做

- `sketchnote/assets/fonts.css` 有 10.4 MB（内嵌字体），未做子集化：影响首屏体积，不影响画面。
