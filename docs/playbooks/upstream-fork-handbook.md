<!-- doc
id: playbook-upstream-fork-handbook
reader: 改 UI 的人；准备升级上游 OpenFilm 或出内核/壳产物的人
fact-source: 本次偏移事故的现场（`.upstream/openfilm` 109 文件 vs 上游 0.5.5 产物）；`scripts/build-official-shell.mjs`；`vendor/official-shell/manifest.json`
checked: 0.28.0
rot-if: fork 分支模型变更、壳改成从 fork 构建、内核版本号规则变更
-->

# 上游 fork 修改手册（OpenFilm / No996）

这份手册讲三件事：**改哪儿**、**怎么让改动真的出现在用户眼前**、**下次升级怎么不重蹈覆辙**。

## 一、两层结构，先认清你站在哪一层

| 层 | 仓库 | 产物 | 用户在哪看见 |
|---|---|---|---|
| **A 插件层** | `dsh-openfilm`（本仓） | `client.js` + Host 模块 → 插件 tgz | DSH 侧栏、输入框工具行、DSH 设置页 |
| **B 上游层** | `openfilm-no996`（`NewbieCheng/openfilm`） | 壳 dist + 内核 npm 包 | 剪辑台 iframe 里的一切：设置弹窗、模板市场、聊天输入区、社区面板 |

**判定口诀**：在 iframe 里 → B 类；在 DSH 外壳里 → A 类。

## 二、分包（为什么插件 60 MB → 24.5 MB，内核去哪了）

### 2.1 一个包里其实装了两样东西

| 东西 | 在哪 | 谁提供 | 换它要动谁 |
|---|---|---|---|
| **剪辑台外壳产物**（`index.html` + 655 个 chunk 的 JS/CSS） | 插件包内 `vendor/official-shell/ui/` | 上游（我们的 fork）构建出的 Vite 产物 | 重新构建壳 → 替换这个目录 |
| **OpenFilm 内核**（Studio 服务端 + `packages/openfilm` 运行时） | **不在包里**，是 npm 依赖 | 我们发布的 `@newbiecheng/openfilm-kernel` | 发新版本号 → 插件 `package.json` 改别名指向 |

插件 `package.json` 里那一行就是"引用上层依赖"的全部秘密：

```json
"openfilm": "npm:@newbiecheng/openfilm-kernel@0.5.5"
```

`npm:` 别名让代码里继续 `import 'openfilm'`，装的却是我们 fork 出的包。升级内核 = 只改这一行版本号 + `npm install`，壳产物跟着换 `vendor/official-shell/ui`。

### 2.2 体积是怎么降下来的

0.27 之前是"单体包"：内核的 `node_modules`、素材、模板、离线资源全被打进 tgz（≈60 MB）。
现在拆成三件：

| 件 | 内容 | 体积 |
|---|---|---|
| 主包（插件） | `client.js` + Host 模块 + 壳产物 + 内置模板与素材索引 | ≈24.5 MB（`--slim`） |
| 内核包 | `@newbiecheng/openfilm-kernel`（Studio 服务端与 UI 运行时） | npm 依赖，随主包安装 |
| 离线素材包 | 大素材/模板库，按需下载 | 独立工件 |

所以"分包"只是**把大件挪到依赖和独立工件里**，没有改任何 UI。UI 丢失的原因在壳产物是上游构建（见 §3），与分包无关。

### 2.3 一次发布的完整链条（照着做就不会漏）

```
openfilm-no996（fork，分支 no996-ui-0.5.5）
  ├─ pnpm --filter openfilm build:ui              → 内核 UI 产物
  ├─ pnpm --filter @openfilm/desktop build:shell  → apps/desktop/shell/dist（壳产物）
  ├─ 壳产物 → 复制进插件 vendor/official-shell/ui/
  └─ 内核 UI → 发布 @newbiecheng/openfilm-kernel@x.y.z-no996.n

dsh-openfilm（插件仓）
  ├─ 改 package.json：openfilm → npm:@newbiecheng/openfilm-kernel@x.y.z-no996.n
  ├─ npm run build                                → client.js
  └─ node scripts/pack-tgz.mjs --slim             → 发布物（含壳产物）
```

**缺任何一步的后果**：漏第 3 步 → 用户看到上游原版 UI；漏第 4 步 → 依赖指向旧内核；漏 build → `client.js` 是旧的。

## 三、A 类改动（插件层）

```
改 src/**            → npm run build（生成 client.js）→ 打包
                     → 重载 DSH / 刷新页面
```

- 硬规则：**不要手改 `client.js`**（构建产物），改完必须重新 build。
- 设置页、侧栏、按钮这类东西改完，先跑 `npm run lint` + 相关 `node --test`。
- 涉及界面的，用真浏览器检查跑一遍（Popover、定位、快捷键这些 jsdom 测不出来）。

## 四、B 类改动（上游 fork 层）—— 本次事故就出在这一步

### 3.1 工作区

```
F:\Dev\Desktop-Projects\openfilm-no996       ← fork 工作区（no996-ui-0.5.5 分支 = 当前主线）
  ├── packages/openfilm/studio/ui            ← 剪辑台 UI（设置、品牌、模板市场、社区）
  └── apps/desktop/chat | shell              ← 聊天壳 / 桌面壳
```

### 3.2 改完必须做的三件事（少一件就等于没改）

1. **提交到当前的 `no996-ui-X.Y.Z` 分支**（现在是 `no996-ui-0.5.5`），不要只留在工作区。
   —— 工作区改动在换机器、切分支、重 clone 时会消失，这是这次差点丢掉的直接原因。
2. **构建**：`packages/openfilm` 出内核包，`apps/desktop/shell` 出壳 dist。
3. **让产物进包**：壳 dist → `vendor/official-shell/ui`；内核包 → 插件 `package.json` 的 `openfilm` 别名指向新版本。

### 3.3 验收口径（血的教训）

> **补丁存在 ≠ 产物存在。** 闸门只抽查字符串，抽查不到的改动等于没写。

验收必须做的是：
1. 构建产物里能 grep 到你这次的关键标识（组件名、文案、DOM 属性）。
2. 起 dev 端口亲眼看一遍（交互、排版、返回路径）。
3. 装机后再看一遍——**装机这一步不能省**，因为包里的壳/内核来自产物，不是源码。

### 3.4 恢复“退回上一档”的路径（这次的 bug）

嵌入 ⇄ 沉浸的切换卡片在 DSH 设置里，而沉浸模式把 DSH 导航藏了 → 用户回不去。
**规则：任何会隐藏入口的模式切换，必须在本层提供一个显眼的返回控件**（顶栏按钮/角标/快捷键）。

## 五、改哪一层：决策表

| 你想要的改动 | 层 | 落点 |
|---|---|---|
| 输入框加按钮/菜单、按模式裁剪工具 | A | `src/ui`、`src/studio`、`src/native` |
| DSH 设置页分组、合并、去重 | A | `src/ui/settings-section.mjs` |
| 沉浸/嵌入切换、侧栏入口 | A | `src/studio/focus-layout.mjs`、`src/studio/studio-entry.js` |
| 剪辑台设置弹窗（通用/智能体/服务…） | B | `packages/openfilm/studio/ui/src/components/settings/` |
| 品牌与 Logo | B | `components/No996Brand.tsx`、`packages/shared/src/no996-brand.ts` |
| 模板市场、新建项目选模板 | B | `components/No996Template*.tsx`、`TemplateStartDialog.tsx` |
| 聊天输入区排版、消息气泡 | B | `apps/desktop/chat/src/App.tsx`、`components/*` |
| 社区/浏览器入口 | B | 社区面板 + `workbenches.ts` |

## 六、上游升级流程（下次照这个走）

```
1. 拉上游新 tag，建只读镜像分支：upstream/vX.Y.Z
2. 先看差异面：git diff --shortstat vOLD vNEW       ← 这次是 986 文件，量级决定策略
3. 开工作分支 no996-ui-X.Y.Z，从 no996-ui-baseline 做 rebase 或 cherry-pick
4. 冲突按语义解决；解决不了的列成清单交维护者决定（不要硬合并）
5. 构建 → 产物替换 → 跑「断言 vs 产物」闸门
6. 装机 → 按 ui-diff 对照表逐条打勾
7. 打 tag：vX.Y.Z-no996.n；内核 npm 包版本同步
```

**判断要不要升级的基线**：上游差异 < 200 文件：可以当日完成；200–500：排 1–2 天；> 500（像这次 986）：不要顺手升，单独立项。

### 6.1 具体命令（0.5.5 这次实际跑通的）

```bash
# 1) 只读镜像 + 工作分支
git -C openfilm-no996 fetch --depth 1 https://github.com/openfilm/openfilm.git tag v0.5.5
git -C openfilm-no996 branch upstream/v0.5.5 v0.5.5
git -C openfilm-no996 checkout -b no996-ui-0.5.5 v0.5.5
git -C openfilm-no996 cherry-pick v0.5.2-no996.1      # 冲突按语义解决

# 2) 干净检出（打包脚本要求 HEAD == 上游 tag 的提交）
git -C openfilm-no996 worktree add ../openfilm-shell-build v0.5.5
git -C openfilm-no996 diff --name-only v0.5.5 no996-ui-0.5.5 > /tmp/design-files.txt
# 把 design-files.txt 里列出的文件复制进 worktree

# 3) 在 worktree 里装依赖并构建壳
cd ../openfilm-shell-build && pnpm install --prefer-offline
pnpm --filter @openfilm/desktop build:shell     # → apps/desktop/shell/dist

# 4) 用打包脚本生成 vendor/official-shell（它会校验改动清单、写 manifest 与 patch.diff）
cd dsh-openfilm
node scripts/build-official-shell.mjs ../openfilm-shell-build --output .dev/shell-built
```

脚本的三道校验，撞上时怎么办：

| 报错 | 含义 | 处理 |
|---|---|---|
| `Expected upstream HEAD …` | 检出不在上游 tag 的提交上 | 用 `git worktree add <dir> vX.Y.Z` 新建干净检出 |
| `Upstream has unexpected local changes: <path>` | 复制进来的文件不在脚本的 `PATCHED` 白名单 | 确认该文件属于设计改动后，加进 `PATCHED` |
| `Recorded patch is missing <path>` | 新文件没有进入 diff | 先 `git add -N -- <path>` 再重跑 |

```bash
# 5) 换进插件仓（先备份！）
cp -r vendor/official-shell/ui .dev/shell-backups/ui-$(date +%m%d-%H%M)
rm -rf .dev/shell-built/ui && cp -r .dev/shell-built/. vendor/official-shell/
```

## 七、这次事故的四条教训（写在这里，别再犯）

1. **补丁不等于产物**：`patch.diff` 记了 102 条，产物里 `WorkModePill` 出现 0 次。记录得再全，没编译就是零。
2. **闸门只抽查 = 没有闸门**：只验了几个字符串，缺口（5 对 0）看不见。闸门要覆盖“改了哪些断言”。
3. **别按记忆重做一个已经存在的东西**：品牌页你只要求“从通用挪到左侧导航”，却被重做了一份。**先找到原组件，再移动**。
4. **不要在别人正在写的工作区上做判断**：并发改动会让同一份检查时红时绿，先确认静默再下结论。

## 八、日常自检清单

| 检查 | 命令/动作 |
|---|---|
| 工作区有没有未提交的 UI 改动 | `git -C openfilm-no996 status --short` |
| 壳产物是不是本次构建的 | `git -C openfilm-no996 log --oneline -1` + 产物 mtime |
| 补丁与产物是否一致 | T3 的闸门脚本（待建） |
| 插件层是否构建过 | `npm run build` 后看 `client.js` mtime |
| 装机版本对不对 | `gh api`/`node -e require(...).version`，并核 `sha256` |
