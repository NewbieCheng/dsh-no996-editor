<!-- doc
id: topic-upstream-fork-baseline
reader: 接手上游 fork 与 UI 找回工作的开发；维护者
fact-source: 本机 `.upstream/openfilm` 检出、`openfilm-no996` fork 工作区、GitHub `NewbieCheng/openfilm` 分支与 tag、`vendor/official-shell` 与旧壳备份产物
checked: 0.28.0
rot-if: fork 分支改名、上游换版本、壳重新构建
-->

# 任务书 v2：以 fork 为基线，把 0.5.2 时代的 UI 找回来

## 0. 结论（一句话）

**你的 UI 改动一直在 `.upstream/openfilm`（基于 v0.5.2 的 109 个文件），只是从来没被编译进产物**；而发给用户的壳是上游 0.5.5 的构建产物。两者之间隔着上游 986 个文件的差异。

## 1. T1 已完成：fork 仓库与基线分支

| 项 | 值 |
|---|---|
| 仓库 | `NewbieCheng/openfilm`（public，已有 fork） |
| 本地工作区 | `F:\Dev\Desktop-Projects\openfilm-no996` |
| 基线提交 | `97c7696` —— 109 files changed, **+10,568 / −1,078** |
| 工作分支 | `no996-ui-baseline`（已 push，跟踪 `fork/no996-ui-baseline`） |
| 上游镜像分支 | `upstream/v0.5.2`（= 上游 `8ab695b`，一个字符没动） |
| tag | `v0.5.2-no996.1` |
| 与旧 `main` 的关系 | `main` 是 11-06 那次 fork 的快照；基线分支在它前面 82 个提交、后面 0 个 |

> `main` **没有**被改写。基线是独立分支，随时可以比对、回滚。

## 2. 分支模型（你说的“上游支线 + 我的主线”）

```
upstream/v0.5.2        ← 上游镜像，只读。永不提交，只用来 diff
upstream/v0.5.5        ← 将来加：上游 0.5.5 镜像（T4 用）
no996-ui-baseline      ← 你的改造主线（默认工作分支）：v0.5.2 + 109 文件
no996-ui-0.5.5         ← 将来：把 109 文件 rebase 到 0.5.5（路线 B）
```

规则：
1. **上游镜像分支只读**，任何改动都进 `no996-ui-*`。
2. 每次上游升级，先加一条 `upstream/vX.Y.Z`，再开一条 `no996-ui-X.Y.Z` 试 rebase。
3. 打包产物（内核 npm 包 + 壳 dist）从 `no996-ui-*` 出，版本号带 commit 或 tag。

## 3. 改动分两类（以后你一说要求，我先判定是哪一类）

| | A 类：插件层（DSH 侧） | B 类：上游 fork 层（OpenFilm） |
|---|---|---|
| 仓库 | `dsh-openfilm` | `openfilm-no996`（`NewbieCheng/openfilm`） |
| 典型改动 | 制片模式按钮、设置页合并、路由、工具可见性、侧栏入口、嵌入/沉浸切换 | 设置弹窗、品牌页、模板市场、聊天输入区排版、社区面板、i18n |
| 生效方式 | `npm run build` → `client.js` → 打包插件 → 重启 DSH | 起 Vite dev 端口看效果 → 构建壳/内核 → 插件引用新产物 |
| 谁验证 | `npm run check` + 真浏览器检查 | 本地 dev 端口 + 装机对照 |
| 教训 | A 类改动**不能**假设 B 类产物是新的 | B 类改动**必须**编译进 dist，否则等于没改 |

判定方法：**这个按钮/文案在 iframe 里，还是在 DSH 外壳里？**
- iframe 里（剪辑台、设置弹窗、模板市场）→ B 类。
- DSH 侧栏、输入框工具行、DSH 设置页 → A 类。

## 4. 交付模型（你说的“上游 + 打包好的东西直接运过来”）

```
openfilm-no996 (no996-ui-*)
   ├── packages/openfilm  ──构建──▶ @newbiecheng/openfilm-kernel@x.y.z-no996.n  (npm)
   └── apps/desktop/shell ──构建──▶ shell dist ──打包──▶ vendor/official-shell/ui
                                                        │
dsh-no996-editor (A 类) ──依赖──▶ openfilm: npm:@newbiecheng/openfilm-kernel@…
                        └─内置──▶ vendor/official-shell/ui（随插件包发布）
```

安装端**不做任何 patch**：插件包内自带壳产物，依赖指向已发布的 fork 内核包。这就是“直接运过来”的形状。

## 5. 剩余任务

### T2 逐文件差异清单（验收的唯一依据）
对 109 个文件逐个读 diff，输出「功能 / 原版行为 / 我们版行为 / 关键文件 / 行数」对照表，含你点名的六个区域：
设置页（12 文件）、品牌与 Logo、模板市场与新建项目、右侧浏览器/社区、左下角导航、聊天输入区排版。
**交付物**：`ui-diff` 对照表（放 `docs/topics/`）。**你过一遍并批注“这不是我要的”**，我再改。

### T3 打包链改造（当前最大的窟窿）
1. `scripts/build-official-shell.mjs` 现在**只打包不构建**（脚本头注释明写）。改成：接受 `openfilm-no996` 检出 → 构建 → 打包。
2. 新增闸门：把 `.upstream/openfilm` 的改动断言逐条与产物比对，**缺一即红**（现在 `WorkModePill` 5 处补丁 / 0 处产物，没人发现）。
3. 替换 `vendor/official-shell/ui` → 复跑 `patches:check` + 壳测试。

### T4 内核对齐
`@newbiecheng/openfilm-kernel` 从 `no996-ui-*` 的 `packages/openfilm` 出包，版本与 tag 绑定；插件 `package.json` 的 `openfilm` 别名指向新版本。

### T5 三条缺陷（并入 `no996-ui-baseline` 主线）
1. **沉浸模式退不回嵌入模式**：切换卡片在 DSH 设置里（`settings-section.mjs` 的「显示模式」），但沉浸模式下设置不可达 → 假设入口被藏。修法：把切换也放到剪辑台顶栏/角标。**先复现再改。**
2. **品牌页**：恢复“原组件 + 只挪导航项”，撤掉我重建的那一版。
3. **右侧浏览器/社区入口**：无社区时默认不显示。

### T6 出包与验收
按 T2 对照表逐条打勾 → `npm run check` → `--slim` → 装机。

## 6. 偏移量备忘（回答“我只是分包了”）

- 分包只动打包/裁剪（60 → 24.5 MiB），**不改 UI**。
- 真分水岭是换内核到 0.5.5：壳产物换成上游 dist，109 文件改动停在 0.5.2。
- 叠加我上一轮的插件层改造（制片模式、设置页合并、品牌页重建），其中品牌页**误解了你的意图**（该“挪”不该“重做”）。

## 7. 本任务书不做的事

不改 `.upstream/openfilm`（只读它）、不改 `vendor/official-shell` 产物、不动 `patches/`。T5 的动手顺序见[上游 fork 修改手册](../playbooks/upstream-fork-handbook.md)。
