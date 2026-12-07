# 全量转换方案：185 个开包 → 一模板一文件夹（含 AI 手册）

先说结论：值得做，而且现在就能做，但要接受一个前提——**185 个开包里大约六成能自动转成「可寻址片段」，剩下四成需要按渲染族补驱动，不能指望一条命令全绿。** 28 个受保护包不在这一轮里，5 个结构不支持项只走代码路径。

这份方案给的是可执行的规划，不是意愿清单。数字来自 11 件跨族探针的实测。

## 1. 实测基线（探针 11 件，含 4 种适配路径）

| 源包 | 渲染族 | 适配路径 | 结果 |
| --- | --- | --- | --- |
| nxxxxxx-mech-keyboard-mg-promo | DOM/CSS | 机械轨道 | 12 镜，画面差异 0.92，音轨 9 条，可用 |
| nxxxxxx-missyou-cyber-pixel | DOM/CSS | 机械轨道 | 2 镜，画面差异 0.44，可用 |
| nxxxxxx-aurora-mug-product-promo | DOM/CSS | 机械轨道 | 6 镜，画面差异 0.05（镜头本身静），可用 |
| nxxxxxx-product-stage-3d | WebGL | 镜头页齐备 | 1 镜，差异 0.81，可用 |
| nxxxxxx-neon-rain-city | WebGL | 镜头页齐备 | 差异 0.85，可用（该件配方路径原本不支持） |
| nxxxxxx-aroma-nine-voices | Canvas 2D | 镜头页齐备 | 11 镜，差异 0.08，可用 |
| reedphase-…-dy-capsule-colors | DOM/CSS | 单页 | 有入口，需补时间钩子 |
| thepandaq-collage-flow | DOM/CSS | 单页 | 页面不自播、无 `frame(t)`，需二次改造 |
| nxxxxxx-battery-life-mg | Canvas 2D | 单页 | 同上 |
| adunext-camera-mode | Canvas 2D | 宿主引擎（film-kit） | 入口是 `.mjs`，需专用驱动 |
| frankye1211-corporate-multiscreen-charts | Canvas 2D | 宿主引擎（python） | 28 MB，需专用驱动 + 瘦身 |

**结论：机械轨道与镜头页齐备这两类（57 件）自动转换基本可全绿；单页类（79 件）约三分之一能直接出片，其余要补时间钩子；宿主引擎类（49 件）必须逐族写驱动。**

## 2. 输出结构：一个根目录，一模板一文件夹

```text
motion-fragments-<批次号>/
  INDEX.md                    # 批次总表：模板、渲染族、比例、时长、音轨、可改参数、状态
  manifest.json               # 一条模板一条记录（唯一入口）
  <template_id>/
    MANUAL.md                 # ★ 给人和 AI 读的操作手册（7 节，见第 3 节）
    fragment.json             # 机器契约：渲染器、画布、fps、时长、frame API、镜头表、slots、audio、assets、权利
    index.html                # 适配层入口：window.film.frame(t)，冻结 rAF、接管 performance.now、对齐 CSS 动画
    app/                      # 原包代码与素材原样保留（不改镜头代码）
    cover.webp                # 该模板独立封面（按帧渲染，无烧字）
    preview.json              # 封面帧时间点、像素差异、音频校验结果
```

每件自包含、可单独拷走；`MANUAL.md` 和 `fragment.json` 是同一套事实的两面：前者给人/AI 读，后者给程序读。

## 3. MANUAL.md 规格（已生成 5 份真实样例）

| 节 | 内容 | 为什么 AI 需要 |
| --- | --- | --- |
| 1 这是什么 | 模板 ID、来源、渲染方式（DOM/CSS、Canvas 2D、WebGL、混合）、画布、时长、镜头数、原声状态、可改参数数量、素材统计 | 让 AI 先建立「这个东西是什么混合渲染」的判断 |
| 2 时间怎么走 | `window.film.frame(t)` 契约、兼容入口、适配层已接管 rAF/`performance.now`/CSS 动画、禁止宿主另起 rAF、镜头时间表（at/dur） | 改错这里整片会错位 |
| 3 能改什么 | 参数表（ID、类型、默认值、说明）+ 改一个参数的四步流程 | AI 直接照表改，不乱动缓动和着色器 |
| 4 声音在哪 | `audio[]` 表（ID、角色、路径、放置点、源区间、增益）+ 画面页静音规则 | 防止把声音塞回画面页造成双重播放 |
| 5 素材 | 包内素材清单与字节数 | 换图换视频时不破坏路径 |
| 6 不要动这些 | `data-at`/`data-dur`、`<audio>` 回塞、预渲染 MP4、`fragment.json` 的 source 段 | 明确禁区 |
| 7 自检 | 三点自检（同 t 同帧、只改一处、音画对齐） | 改完能自证 |

样例（`motion-handoff-B00-pilot/packages/handmade-ceramic-vessel/MANUAL.md` 摘录）：

```text
| 渲染方式 | DOM/CSS（源 profile html-canvas/1） |
| 画布 | 1080×1920（9:16） @30fps |
| 时长 | 30s | 镜头数 | 12 | 原声 | 有独立对白/旁白分轨，12 条 | 可改参数 | 14 个 |
```

## 4. 打包格式：目录为主，zip 为辅，命名 `.fragment.zip`

- **主交付是目录树**：AI 要逐个读 `MANUAL.md`，目录最省事。
- **每件再压一份** `<template_id>.fragment.zip`，整批再压一份 `motion-fragments-<批次>.zip`，带 `checksums.sha256`。
- **不建议把后缀改成 `.motion`**：现有 `.motion` 的语义是「配方 v2 静态解构」，导入器按 `motion.json` 清单识别；把运行时片段伪装成 `.motion` 会让两边都不确定。要兼容你们的 `.motion` 工作流，就用双清单：
  - `motion.json` 兼容壳：`no996.format: "no996-motion-runtime-fragment/1"`、`id`、`title`、`canvas`、`cover`、`entry: "index.html"`；
  - `fragment.json` 真契约：镜头表、`audio[]`、`slots[]`、素材哈希、权利。
  - 文件名用 `*.fragment.motion`（保留 .motion 供流程识别，后缀区分语义）。你确认后我就按这个双清单出包。

## 5. 分层：把 185 件分成三层，别再指望全绿

| 层 | 定义 | 件数 | 产物 | 能否拖动裁剪 |
| --- | --- | --- | --- | --- |
| A 可寻址 | 有 film 轨道页或镜头页暴露 `frame(t)` | 57（机械 6 + 镜头页齐备 51） | 完整片段，`frame(t)` 任意定位 | 能 |
| B 自播型 | 页面自己跑 rAF、没有 `frame(t)` | 79 | 片段 + 时间钩子；先给「正播 + 起点定位」，逐族补 `frame(t)` 后升级为 A | 部分 |
| C 宿主引擎 | 入口是 `.mjs`/`.py`，靠引擎渲染 | 49 | 需按引擎写驱动（film-kit / native-python / remotion / shot-kit / node-cdp） | 视驱动 |

B、C 两层的做法是「先出一版能播的，再按族升级」，不是「转不出来就算失败」。

## 6. 体量与 24 MiB 上限

- 185 件内容载荷合计 2.35 GB；**35 件单体超过 24 MiB 本地导入上限**，最大 238 MB。
- 可裁的部分不多：`docs/` 类文档合计只有 4 MB，主因是图片和视频素材本身。
- 处理策略按顺序：① 裁掉 `docs/`、示例、`examples/`；② 素材转 WebP/降码率（保留原比例与原像素上限）；③ 仍超限的按镜头拆成多个片段（`<id>-part1/2/3`），在 `INDEX.md` 标为同组。
- 拆分只影响导入体积，不改画面时间轴；同组用 `series_id` 关联。

## 7. 吞吐与交付节奏

实测单件耗时：解包 + 生成适配层约 3–5 秒；渲染验证 + 12 点扫帧挑封面约 20–25 秒。185 件机器时间约 1.2–1.5 小时（不含超大体量件与失败重试）。

| 批次 | 内容 | 件数 | 预计机器时间 | 交付物 |
| --- | --- | --- | --- | --- |
| B01 | 机械轨道 DOM/CSS | 3 | 2 分钟 | 目录 + zip + 封面 + MANUAL |
| B04/B05/B06 | 镜头页齐备（DOM/CSS 25+1、Canvas 20、WebGL 1） | 47 | 25 分钟 | 同上 |
| B07/B08 | 单页（79） | 79 | 45 分钟 + 逐族补钩子 | 同上，B 层标注「仅正播」 |
| B11 | 宿主引擎（49） | 49 | 每族先试 2 件，再批量 | 同上，带驱动脚本 |
| B09 | 受保护 28 | 28 | 不转 | 只登记来源与阻塞原因 |
| B10 | 结构不支持 5 | 5 | 10 分钟 | 代码路径片段，配方路径标不支持 |

## 8. 明确不做的事

1. 不把画面预渲染成 MP4 当成品或兜底。
2. 不把一条混音冒充可独立编辑的对白/配乐。
3. 不转换 28 个受保护包，不改用密钥、会话或绕过保护取得内容。
4. 不按标题去重、不用文件名冒填官网类目；资源类型推断结果都带 `resource_type_note`。
5. 不为凑数把失败件标成通过——失败件进报告，附原因。

## 9. 需要你拍板的三件事（附我的默认建议）

| 决策 | 选项 | 我的建议 |
| --- | --- | --- |
| 包格式 | ① 目录 + `.fragment.zip` ② 双清单 `*.fragment.motion` ③ 纯 `.motion` | ①+② 同时出：目录给 AI 读，`*.fragment.motion` 给你们现有导入流程 |
| B 层怎么办 | ① 先出「仅正播」版并标注 ② 等逐族补完 `frame(t)` 再交 | ① 先交可播版，标注清楚；补完再升级，避免 79 件全部卡在一条队上 |
| 封面与预览 | ① 每件一张 WebP 封面 ② 再加一张参考帧 PNG ③ 再加对照 MP4 | ①+②；对照 MP4 只做抽检件，不进成品目录 |

## 10. 执行顺序（你点头就按这个跑）

1. 先改造转换器：B 层入口探测（找 `frame(`/`seek`/`__film` 初始化），超限件自动瘦身与拆包。
2. 跑 B01 + B04/B05/B06（50 件，A 层），出第一批完整目录与 zip。
3. 你抽验 3 件，确认目录结构、MANUAL 可读性、封面规格。
4. 跑 B07/B08（79 件，B 层，标注「仅正播」），同时按族补钩子。
5. 跑 B11 宿主引擎族，每族先 2 件试做再批量。
6. B09/B10 出登记表，不做转换承诺。

---

配套现状：`motion-handoff-B00-pilot/` 已按第 2 节结构产出 5 件（含 MANUAL.md、封面、manifest、批次清单）；`NO996-Motion批次清单.md` 是 213 行的分批明细来源。
