# 全量转换 · 项目改造与上线计划

> 这篇是给决策用的：现状是什么、今天已经交了什么、你们插件要改哪些文件、多少工时、怎么分批、市场怎么上。
> 所有数字来自本机实测与仓库代码，不是估算口径。

## 一、一句话结论

185 个开包已经**全部转完**（一模板一文件夹、中文命名、中文手册、双产物：代码片段 + `.motion` 配方），放在 `F:\Dev\motion文件解析\模板市场全量包`，共 3.21 GB。

但**你们插件现在只能导入其中 65 个**——因为现有导入器是「配方通路」，只认文字槽和可复制素材，纯代码模板会被判 `VISUAL_SOURCE_MISSING`。要让 185 个都变成市场产物，插件必须加一条「代码片段」通路，改造量约 **12.5 人日**（可并行压到 8 个工作日）。

## 二、插件现在到底支持导入什么（读代码得到的结论）

| 通路 | 识别方式 | 产出 | 硬限制 |
| --- | --- | --- | --- |
| MotionGit 内容包 | `motion.json` 的 `format: "motiongit-template"` | 归一化配方（文字槽 + 媒体槽） | 文本槽 ≤ 8、媒体槽 ≤ 12；素材只收 `asset-manifest.json` 里 **CC0-1.0 / PDM-1.0** 且未标 `included:false`；比例只认 16:9 / 9:16 / 1:1；时长 ≤ 600s；不执行原代码 |
| 原生 No996 包 | 非 motiongit，走 `fromNo996Motion` | 配方 v2（`no996-embedded-recipe/1`） | 场景 ≤ 32、槽位 ≤ 32、素材 ≤ 512、单包 ≤ 24 MiB |
| 受保护包 | `packageProfile` / `content.protection` / `personal/` | 需要 `authorizeMotionGit` 授权回调 | 没有回调直接 `MOTION_AUTH_REQUIRED`，我们这 28 个正属于此类 |

代码位置：`src/film/motion-import/index.mjs`（入口与 24 MiB 上限）、`motiongit.mjs`（静态解构与授权判定）、`no996.mjs`（原生配方校验）。

**实测（今天这 185 件跑完的配方通路结果）**

| 结果 | 件数 | 含义 |
| --- | --- | --- |
| `ok` | 65 | 能按配方导入，但只保留文字/素材槽，动效不保 |
| `needs-visual: VISUAL_SOURCE_MISSING` | 115 | 纯代码画面、包里没有图片/视频素材 → 配方通路直接拒收 |
| `unsupported: STRUCTURE_UNSUPPORTED` | 5 | 4 件无可映射槽位、1 件比例 `1080:1440` 不在白名单 |

这条数据说明一件事：**配方通路天生不适合「代码转代码」的模板市场。** 要保住动效，只能让插件认「代码片段」。

## 三、两条通路怎么走（图）

```mermaid
flowchart TD
    A[源包 .motion<br/>185 个开包] --> B{内容保护?}
    B -- protected --> Z[待发布方授权导出<br/>28 件，不转换]
    B -- open --> C[通用转换器<br/>一次跑完]
    C --> D[代码片段<br/>index.html + app/ + fragment.json + MANUAL.md]
    C --> E[配方包<br/>*.motion]
    D --> F{接收端支持?}
    F -- 现在: 不支持 --> G[需要改造 P0-1~P0-4]
    F -- 改造后 --> H[模板市场卡片<br/>实时画面 + 独立音轨]
    E --> I[现有导入器]
    I --> J{有可复制素材?}
    J -- 是 65 件 --> K[配方模板：可改文字/换图<br/>动效不保]
    J -- 否 115 件 --> L[VISUAL_SOURCE_MISSING<br/>导入失败]
```

## 四、今天已经交付的东西

### 4.1 目录结构（一个根目录，一模板一文件夹）

```text
模板市场全量包/
  001-个护卖点卡片·白卡滑入/
    MANUAL.md               ← 中文操作手册（7 节，AI 可直接读）
    fragment.json           ← 机器契约：渲染器/画布/fps/时长/镜头表/slots/audio/assets/权利
    index.html              ← 适配层：window.film.frame(t)
    app/                    ← 原包代码与素材原样保留
    *.motion                ← 配方包（配方通路能过的那 65 件才有）
    recipe-report.json      ← 配方通路结果（ok / needs-visual / unsupported）
  002-SuperC 角色登场/
  ...
  185 个文件夹
```

### 4.2 数量分类

```mermaid
pie showData
    title 185 个开包的产物状态
    "有镜头可驱动（132）" : 132
    "入口非网页，需引擎驱动（53）" : 53
```

```mermaid
pie showData
    title 渲染族分布
    "DOM/CSS" : 86
    "Canvas 2D 混合" : 77
    "Canvas 2D" : 8
    "WebGL 混合" : 10
    "WebGL" : 1
    "未定" : 3
```

| 维度 | 分布 |
| --- | --- |
| 比例 | 16:9 105 · 9:16 59 · 1:1 2 · 非标准 19（1440:1920 / 1080:1440 / 1440:1080 / 1080:1350） |
| 原声 | 无音频声明 169 · 有配乐分轨 9 · 有对白分轨 6 · 只有音效 1 |
| 单体体积 | 36 件 > 24 MiB（最大 239.7 MB） |
| 适配路径 | 机械轨道 6 · 镜头页齐备 51 · 单页需钩子 79 · 引擎驱动 49 |

### 4.3 每件手册长什么样（节选）

```text
| 渲染方式 | DOM/CSS（HTML 元素 + CSS 变换驱动） |
| 画布     | 1080×1920（9:16） @30fps |
| 时长     | 30s ｜ 镜头数 12 ｜ 音轨 12 条 ｜ 可改参数 14 个 |
## 3. 能改什么
| 参数 ID | 类型 | 默认值 | 说明 |
| `brandName` | 文字 | "手作之器" | — |
## 4. 声音在哪（画面页不出声）
| 音轨 ID | 角色 | 路径 | 放置点 | 源区间 | 增益 |
```

AI 读这一份就知道「这是什么混合渲染、能改哪个字段、声音在哪、别动什么」，不需要读 `app/` 里的几千行代码。

## 五、项目改造清单（文件级）

工时按 1 人 = 1 天，含自测；P0 是市场能否上线的前提。

### P0 必须做（6.5 人日）

| 编号 | 改什么 | 怎么改 | 工时 | 验收 |
| --- | --- | --- | --- | --- |
| P0-1 | `src/film/motion-import/index.mjs` + 新增 `motion-import/fragment.mjs` | 在 `importMotion` 里加分支：zip 内存在 `fragment.json` 且 `schema === "no996.motion-runtime-fragment/1"` 时走片段适配器；校验 assets 的 sha256、画布、时长、镜头表；产出带 `kind: "code-fragment"` 的模板记录 | 1.5 | 导入 B00 五件 → 模板库出现「代码片段」类型，不报 `MOTION_STRUCTURE_UNSUPPORTED` |
| P0-2 | `src/film/template-recipe.mjs`、`template-catalog.mjs`、`motion-package.mjs` | 存储层加片段类型（保留 `app/` 全量文件）；目录层读 `fragment.json` 的 renderer/audio/slots；包校验复用到片段 | 1.5 | 片段入库后可列出、可删除、重开还在 |
| P0-3 | `src/film/runtime-timeline.mjs`、`film-source.mjs`、`film-draft.mjs` | 片段作为「实时画面片段」挂时间线，用 `contentWindow.film.frame(t)` 驱动；`audio[]` 建独立音轨（对白/配乐/音效分角色），画面页静音 | 2 | 播放、暂停、跳转、裁剪、跨镜头不漂移；无双重播放 |
| P0-4 | `src/film/template-recipe.mjs`（参数覆盖）+ 项目持久化 | AI 只改 `slots[]` 声明字段，写覆盖值而不是改源码；保存重开回填 | 1.5 | 改 3 个参数 → 保存重开 → 值仍在，未声明参数不变 |

### P1 市场需要（2.5 人日）

| 编号 | 改什么 | 怎么改 | 工时 | 验收 |
| --- | --- | --- | --- | --- |
| P1-1 | `src/film/template-cover.mjs` | 从片段渲首帧出 WebP 封面（离线脚本已在本机跑通，可移植） | 1 | 每张卡有独立封面，无烧字 |
| P1-2 | `src/film/market-index.mjs` | manifest 增 renderer / audio / slots / rights 字段；上架闸门按权利三档卡 | 1 | 只有「允许再分发」的件进上架候选 |
| P1-3 | 导入校验 | 24 MiB 与场景上限按片段总量判定；超限自动进拆包流程 | 0.5 | 239 MB 那件能路由到拆包而不是硬失败 |

### P2 补完（3.5 人日）

| 编号 | 改什么 | 怎么改 | 工时 |
| --- | --- | --- | --- |
| P2-1 | 音频轨细节 | 增益、源裁切入出点、BGM 单独调音量 | 1 |
| P2-2 | 字幕 | `captions[]` → WebVTT + 字幕轨 | 0.5 |
| P2-3 | 53 件引擎驱动 | 按族写驱动：film-kit、native-python、remotion、shot-kit、node-cdp 各 0.5–1 天 | 3（可并行） |

**合计 12.5 人日**；P0 与 P2-3 可并行，实际 8 个工作日可跑完。

## 六、时间线

```mermaid
gantt
    title 改造与上线（按工作日）
    dateFormat  YYYY-MM-DD
    axisFormat  %m-%d
    section P0 通路
    P0-1 导入器认片段        :a1, 2026-12-08, 2d
    P0-2 存储与目录          :a2, after a1, 2d
    P0-3 时间线对接          :a3, after a1, 2d
    P0-4 AI 改参与持久化     :a4, after a2, 2d
    section P1 市场
    P1-1 封面管线            :b1, after a3, 1d
    P1-2 市场索引与闸门      :b2, after b1, 1d
    P1-3 超限拆包            :b3, after b2, 1d
    section P2 补完
    P2-3 五个引擎驱动        :c1, 2026-12-08, 3d
    P2-1 音频细节            :c2, after a4, 1d
    section 交付
    抽验 132 件片段          :d1, after b2, 3d
```

## 七、分类与市场映射

一级按成片用途（沿用官网类目），二级按资源类型，三级按比例与渲染族；标签只做检索，不当栏目。

| 层级 | 取值 | 来源 |
| --- | --- | --- |
| 一级 用途 | 产品宣传 / 口播视频 / 动画解说 / 行业广告 / 音乐短片 / 视觉艺术 / 生活记录 / 待分类 | 官网类目；未标的不冒填 |
| 二级 资源类型 | 完整模板 / 动效片段 | 镜头数 >1 推断，带 `resource_type_note` |
| 三级 形态 | 16:9 / 9:16 / 1:1 / 非标准；DOM/CSS · Canvas 2D · WebGL · 混合 | `fragment.json` 实测 |
| 标签 | 深色 / 纸感 / 科技 / 拟物 / 竖版 / 有声 | 从渲染证据与音轨推断 |

市场卡片要展示的事实：封面、中文标题、时长、镜头数、可改参数数、音轨数、**「代码实时渲染」标记**（区别于配方模板）。这一列是这次转型的核心卖点：能改、能拖、不糊。

## 八、风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| 115 件配方通路拒收 | 只能走片段通路 | 已按片段产出，等 P0-1 落地即可导入 |
| 36 件 > 24 MiB | 导入直接失败 | P1-3 拆包；先按镜头拆 part，不改时间轴 |
| 53 件入口是 `.mjs`/`.py` | 片段不可驱动 | P2-3 逐族驱动，先各挑 2 件试做 |
| 19 件非标准比例 | 配方通路拒绝 | 片段通路不受此限，标注真实尺寸 |
| 全部只有「个人使用」许可 | 不能上架 | 上架闸门按权利三档；拿不到授权只登记不上架 |
| AI 改参只覆盖声明槽位 | 期望落差 | 手册里写明「只改 slots[]」，未声明效果不动 |

## 九、验收标准（每阶段 DoD）

1. **P0 完成**：任取 5 件片段 → 导入 → 时间线上出现实时画面片段 + 独立音轨 → 拖动播放头画面跟上 → 保存重开一致。
2. **P1 完成**：185 件里 132 件有独立封面；市场索引能按渲染族/比例/用途筛；上架候选只含允许再分发的件。
3. **P2 完成**：53 件引擎驱动件全部可播；音频轨增益与字幕可用。

## 十、现在就能做的下一步

1. 你在插件侧确认 P0-1 的字段口径（`fragment.json` 我已定版，字段见附录）。
2. 我先跑封面（正在后台渲 132 件）并出 `INDEX.md` 总表，你们可直接当验收清单用。
3. 你们开工 P0-1/P0-3 的同时，我这边把 36 件超限件按镜头拆包，出 part 版本。

## 附录：`fragment.json` 字段（接收端只需读这些）

| 字段 | 含义 |
| --- | --- |
| `schema` | 固定 `no996.motion-runtime-fragment/1` |
| `template_id` / `slot_group` | 模板 ID / 源包 slug |
| `source` | 来源 URL、源包 sha256、profile、入口、轨道页 |
| `renderer.kind` | DOM/CSS、Canvas 2D、WebGL、混合 |
| `renderer.canvas` | 宽、高、比例、fps |
| `renderer.duration_seconds` | 总时长（秒） |
| `renderer.frame_api` | `window.film.frame(t)` |
| `renderer.shots[]` | 镜头：id、源页面、起点、时长 |
| `slots[]` | 可改参数：id、类型、默认值 |
| `audio[]` | 音轨：id、角色、路径、放置点、源区间、增益、sha256 |
| `assets[]` | 素材：路径、字节、sha256 |
| `rights` | 本地使用 / 转换 / 再分发三档 |
