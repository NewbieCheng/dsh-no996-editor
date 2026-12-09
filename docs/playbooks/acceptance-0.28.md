<!-- doc
id: playbook-acceptance-0-28
reader: 维护者与任何第三方验收人员；不需要读源码
fact-source: 0.27.0 发布物、0.28 计划、`npm run check` 输出、profile 安装结果
checked: 0.28.0
rot-if: 包名/版本变更、内核 pin 变更、设置页签重构
-->

# 0.28 验收手册（0.27.2 → 0.27.0-kernel-0.5.5）

本手册给**任何人**用：只要有一台装有 DSH 的机器和本仓库的发布包，按 §1→§7 逐条打勾即可。每条都写明「怎么做、看到什么算过、看到什么算不过」。

> 版本说明：插件版本号仍是 `0.27.0`（主包体积从 66 MiB 降到 24.4 MiB），内核从 `openfilm@0.5.2` 升到 `@newbiecheng/openfilm-kernel@0.5.5`。

---

## §0 先决条件（缺一不可）
| 项 | 要求 | 怎么确认 |
|---|---|---|
| DSH | ≥ 0.2.2-rc.5 | 设置 → 关于里的版本号 |
| Node | ≥ 22.2 | 终端 `node -v` |
| ffmpeg / ffprobe | 在 PATH | 终端 `ffmpeg -version` |
| 网络 | 能访问 registry.npmjs.org 或 registry.npmmirror.com | `curl -I https://registry.npmjs.org` |

```bash
# 全套装一次（任选一个源）
dsh plugin --profile desktop add @newbiecheng/dsh-no996-editor@0.27.0
# 国内镜像
dsh plugin --profile desktop add @newbiecheng/dsh-no996-editor@0.27.0 --registry=https://registry.npmmirror.com
```

**安装成功的判定**（两条都要）：

```bash
node -e "console.log(require(require.resolve('@newbiecheng/dsh-no996-editor/package.json', {paths:[process.env.USERPROFILE+'/.dsh/profiles/desktop']})).version)"
# → 0.27.0
node -e "console.log(require(require.resolve('openfilm/package.json', {paths:[process.env.USERPROFILE+'/.dsh/profiles/desktop']})).version)"
# → 0.5.5
```

装完**必须重启 DSH**（内核是 Host 侧模块，热重载拿不到新版本）。

### §0.1 本地候选包（维护者自测专用，不是用户通道）

正式用户只从 npmjs 装。维护者要在本机验一个**还没发版**的候选时，用本地 tgz，并先备份 profile：

```powershell
# 1. 备份（出错时整体换回即可；不要只回滚插件目录）
Copy-Item -Recurse "$env:USERPROFILE\.dsh\profiles\desktop" "$env:USERPROFILE\.dsh\profiles\desktop-backup-<日期>"

# 2. 装本地包（必须绝对路径；相对路径 pnpm 会找不到）
dsh plugin --profile desktop add "F:\Dev\Desktop-Projects\dsh-openfilm\.dev\dev-preview-newbiecheng-dsh-no996-editor-0.28.0.tgz"

# 3. 完全退出 DSH（含托盘）再打开——Host 侧模块热重载拿不到

# 4. 核对已装版本
node -e "console.log(require(require.resolve('@newbiecheng/dsh-no996-editor/package.json',{paths:[process.env.USERPROFILE+'/.dsh/profiles/desktop']})).version)"
# → 0.28.0
```

回滚（本地包没有 npm 版本可 `add`，只能换回目录）：

```powershell
dsh plugin --profile desktop remove @newbiecheng/dsh-no996-editor
Remove-Item -Recurse -Force "$env:USERPROFILE\.dsh\profiles\desktop"
Copy-Item -Recurse "$env:USERPROFILE\.dsh\profiles\desktop-backup-<日期>" "$env:USERPROFILE\.dsh\profiles\desktop"
```

`--dev` 包比正式包大（含全部素材与开发脚本），只用于本机验收；可发布形态用 `--slim`（见[发布手册](publish.md)）。

> **看到 `ERR_PNPM_IGNORED_BUILDS` 且命令 exit 1 时不要慌**：那是 pnpm 默认拦下了 `ffmpeg-static` / `protobufjs` 的安装脚本，包本身通常已经装好。用 `dsh plugin --profile desktop list` 或 `dsh --profile desktop --dump-config | grep no996-editor` 复核；确实需要 ffmpeg 那份解压脚本时，在 profile 目录执行 `pnpm approve-builds`。实测：全新 profile 装 0.28.0 候选包时就是“exit 1 但已安装且 bundle 能组合”。

---

## §1 包体系（谁装了什么）

| 检查 | 怎么做 | 通过 | 不通过的样子 |
|---|---|---|---|
| 主包瘦身 | 看下载体积 | ≈24 MiB | 仍是 60+ MiB |
| 内核独立 | 上面的 `openfilm/package.json` | `name` 是 `@newbiecheng/openfilm-kernel`、版本 0.5.5 | 报 MODULE_NOT_FOUND，或版本还是 0.5.2 |
| 内核可独立升级 | `npm view @newbiecheng/openfilm-kernel version` | 能返回版本号 | 404 |
| 国内镜像 | `npm view @newbiecheng/openfilm-kernel version --registry=https://registry.npmmirror.com` | 能返回版本号 | 404（等镜像同步，通常几分钟到几十分钟） |

---

## §2 封面模板（本次修复的核心 bug）

1. 打开工作区 → **新建影片** → 选择模板；
2. 展开「封面」分类。

| 通过 | 不通过 |
|---|---|
| 看到 **9 套**内置封面模板（bold-left、labels、cinema、magazine、news、vlog、versus、knowledge、poster），可直接预览 | 列表为空、或只有社区模板、或转圈不结束 |

**进阶核对**（命令行，任何平台）：

```bash
node -e "const fs=require('fs'),p=require.resolve('openfilm/package.json',{paths:[process.env.USERPROFILE+'/.dsh/profiles/desktop']});const c=require('path').join(p,'..','library','covers');console.log(fs.readdirSync(c).filter(n=>fs.statSync(c+'/'+n).isDirectory()).length)"
# → 9
```

---

## §3 界面保真（我们改过的 UI 必须还在）

逐条对照，任意一条缺失都算不通过：

| # | 位置 | 期望 |
|---|---|---|
| 1 | 输入框上方 | 「批量制片」胶囊（图标 + 文字）在，可点开 |
| 2 | 顶部/输入框附近 | 「制片进度」胶囊在，批量任务时显示进度 |
| 3 | 空对话首屏 | 引导语（StarterPrompts）在，点击能把文字填进输入框 |
| 4 | 新建影片面板 | 模板选择入口在（不是只剩空白） |
| 5 | 编辑台 | 「实时动效舞台」区块在，能预览当前时刻 |
| 6 | 任意页面拖文件 | 出现「松手即可附上」覆盖层，松手后文件进输入框 |
| 7 | 设置 | 账号信息**固定在最顶部**，不随页签滚动 |
| 8 | 设置 → 通用/外观 | 我们的品牌位与文案在 |
| 9 | 设置 → 模型与组件 | 「OpenFilm 模型选项」默认隐藏（需要时才展开） |
| 10 | 设置 → 性能 | 页签存在，能显示采样数据；有「剪辑台驻留策略」三个选项（常驻/按需/自动）与可折叠的高级设置 |

> 这些区块都带 `no996` 标记，仓库里的审计命令可复核：`node .dev/audit-markers.mjs` → `lost=0`。

### 3.1 品牌编辑（在 OpenFilm 上游设置页）

- 位置：剪辑台 iframe 内 → 设置 → **品牌与 Logo**（新增的一节，位于「扩展包」旁边）。

- 保存写的是 **用户目录** `~/.dsh/no996-openfilm/brand-override.json`，**包内 `brand/brand.json` 不动**，升级插件不会丢，也不会把某台机器的改名带进发布物。
- 只有四项文本（名称/英文名/厂牌/口号）与三个颜色（accent/paper/ink）可改；上游署名与 slug 不开放。
- 保存后**重启 DSH 全站生效**（壳的 CSS 是构建期烘焙的）。
- Logo 目前是文字标识，没有图片位。

---

## §4 编辑交接（本次补齐的子系统）

**场景**：在对话里点「继续在剪辑台编辑」。

| 步骤 | 通过 | 不通过 |
|---|---|---|
| 点击后 | 出现「正在接回指定的剪辑会话…」+ 转圈 | 界面直接跳到另一条对话 |
| 等待期间 | 看不到上一条对话的内容，输入框不可用 | 看见旧对话并允许发送 |
| 会话不存在 | 提示「未找到指定的剪辑会话，不会切换到其他对话」+ 「重试读取历史」按钮 | 静默切换、或白屏 |
| 会话已归档 | 提示「该剪辑会话已归档…」 | 同上 |
| 点重试 | 若目标恢复，正常进入该会话 | 无反应 |

---

## §5 会话列表与路由

| 场景 | 通过 | 不通过 |
|---|---|---|
| 两个窗口同时打开同一项目，一个新建对话 | 另一个窗口 10 秒内自动出现该对话（不刷新页面） | 必须手动刷新 |
| 切到别的窗口再切回 | 列表与磁盘一致 | 显示已删除的对话 |
| 删除当前打开的对话 | 回到空对话首屏，**不会**跳到别的对话内容 | 内容错位 |
| 用 `/projects/<id>` 深链接切项目 | 只显示路由指向的项目对话 | 串项目内容 |

---

## §6 提示词与工具（怎么发出去的、怎么核对）

这一节回答「模型到底收到了什么」，第三方也能独立验证。

### 6.1 预设提示词（system prompt 的一段）

- 位置：`src/native/openfilm-prompt.mjs`，注册名 `openfilm-video-editing`，`order: 130`。
- 当前长度：**约 10.2k 字符**（0.27.2 之前是 10.6k）。
- 内容分四块：会话模式与阶段、工具选择与素材、批量制片（已压缩为一句指向 `no996_batch`）、HTML/CSS 编辑规则。

**核对方式**（不需要启动模型）：打开任意一次对话的调试面板里的「系统提示词」，搜索以下锚点，全部应存在：

| 锚点 | 说明 |
|---|---|
| `openfilm-video-editing` | 本预设已注入 |
| `no996_frame` / `no996_export` / `no996_film` | 三个核心动作被点名 |
| `openfilm film look` | 禁止从 shell 跑 CLI 的那条规则的具体动词 |
| `no996_batch` | 批量制片协议已下沉到工具说明 |

### 6.2 工具目录（23 个）

设置 → 高级与诊断 → **工具目录**：显示 23 项（含 `no996_guide`、`no996_frame`、`no996_batch`…）。

**当前状态**：23 个工具仍是常驻注册，但注册时带按模式的可见性谓词，每个回合只发当前模式该发的那些（见 §6.4）。「工具目录」里列的是全部 23 项，不是这一轮实际发送的数量。

### 6.3 工具瘦身的结论（0.27.2 → 0.28 已实施）

> 历史说明：0.28 早期版本这里写过「未实施」，指的是当时还没找到 DSH 的机制；后来确认工具注册支持按轮请求判断可见性（`when` 谓词），已在 `src/studio/tool-exposure.mjs` 实施，见 §6.4。这段话保留是为了让看过旧版的读者不困惑。

| 项 | 状态 |
| --- | --- |
| 预设瘦身 | 已实施：每条固定开销从 10,232 字符降到问答 5,332 / 制作 7,612（§6.5） |
| 工具裁剪 | 已实施：chat 8 / design 14 / produce 23（§6.4），7 条契约测试 |
| 未做的部分 | 真实模型的步数/token 基线需要真机跑，属于验收阶段的人工测量 |
### 6.4 工具按模式暴露（0.28 已实施）

已生效：工具注册时带 `when` 谓词，按当前会话的**工作模式**决定这一轮发哪些工具。

| 模式 | 发送的工具 | 数量 |
| --- | --- | --- |
| 只问问题（chat） | 核心 8 个 | 8 |
| 方案/分镜（design） | 核心 8 + 规划 6 | 14 |
| 制作（produce） | 全部 | 23 |
| 模式未知 | 全部（宁可多发，不能让工具凭空消失） | 23 |

核心：`no996_guide / mode / film / clip / frame / export / library / fonts`；
规划：`no996_storyboard / get / assets / template / audio / brand`；
其余（batch、vision、rhythm、sfx、transcribe、cli、kit、draft 等）只在制作阶段出现。

**怎么验**：在“只问问题”模式下发一句「这个项目现在什么样」，再看调试面板这一轮的工具列表——应该是 8 个；切到「制作」再发一句，列表变 23 个。

**实测（打包前用脚本核对 23 个真实工具名）**：

- chat：no996_guide / mode / film / clip / frame / export / library / fonts（8）
- design：上面 8 个 + storyboard / get / assets / template / audio / brand（14）
- produce：全部 23 个（增加 batch / cutout / face_analysis / rhythm / sfx / transcribe / cli / kit / draft）

回归测试  会核对「集合里的每个名字都真有工具注册」，防止改名后工具静默消失。


**每轮固定开销实测（按工具描述字符统计，约 3.5 字符/token）**：

| 模式 | 工具数 | 描述字符 | 约合 token |
| --- | --- | --- | --- |
| chat | 8 | 6,870 | ≈1,960 |
| design | 14 | 11,885 | ≈3,400 |
| produce | 23 | 17,099 | ≈4,890 |

也就是说：**一次只问问题的对话，每轮比制作态少发约 10,200 字符（≈2,900 token）**。这是工具按模式暴露带来的直接收益，不依赖模型跑分即可复核。

**依据**：`src/studio/tool-exposure.mjs`（纯函数）+ `tests/tool-exposure.test.mjs`（契约）；模式判定复用 `no996_mode` 的同一份状态。

> 本轮修掉的静默 bug：旧的判定读 `state.phase`，而状态里从来没有这个字段 → 结果永远是「制作态」，裁剪实际没生效（文档先说对了机制，代码没接上）。现在改用 `phaseOfWorkMode()`：auto 用实时 `effective`，手动模式自持阶段；批量制片按规划集（14）发送。

### 6.5 预设的两段式（0.28 上下文工程）

| 段落 | 何时发送 | 字符 | 内容 |
| --- | --- | --- | --- |
| 常驻规则 `openfilm-video-editing` | 每轮 | 5,332 | 会话模式、受众优先、工具选择规则、模板策略、技能加载 |
| 制作手艺 `:craft` | **只有制作态**（这一轮看得到 `no996_batch`） | 2,280 | 动效四标准、HTML/编辑规范、批量协议 |

对比：0.27.2 每轮固定 10,232 字符 → 现在问答/方案 5,332（**−48%**），制作 7,612（−26%）。
手艺段同时写入 `skills/openfilm-editing/SKILL.md`，做片时由技能加载兜底，规则不会因为不在提示词里而丢失。

### 6.6 剪辑台驻留策略（设置 → 性能）

| 选项 | 行为 |
| --- | --- |
| 常驻（切回秒开） | 切走不销毁，切回立即显示 |
| 按需（切回重新加载） | 每次切回重建面板，省内存但慢 |
| 自动（按卡顿/内存重建） | 平常常驻；采样超过阈值时，下一次切回重建一次，并进入冷却 |

高级设置默认折叠：卡顿阈值 8–120ms（默认 24）、内存阈值 200–4096MB（默认 900）、冷却 10–1800s（默认 120）。
保存写入 `~/.dsh/no996-openfilm/studio-prefs.json`，立即生效，重启不丢。

> 本轮合并：外观页原来还有一套「后台保留（始终/自动/离开）」，和这里问的是同一件事，只是存在 `localStorage`、由页面自己执行卸载。现在只剩这一张卡，选择同时驱动两处；升级后第一次打开设置页会把旧值对齐一次（`no996.studio.background-aligned` 记一次）。「空闲释放」在自动方式下可再选 1/5/15 分钟，0 = 只按阈值重建。

### 6.7 制片模式按钮（0.28 本轮，输入框工具行）

**怎么做**：在 DSH 里新建 / 打开一个 **运行「视频创作台 剪辑与动效」预设**的会话，看输入框工具行「工作区内修改」右边。

| 步骤 | 看到什么算过 |
| --- | --- |
| 1. 该预设的会话 | 出现一个带场记板图标的紧凑按钮，显示当前模式（默认「自动」） |
| 2. 点开 | 五个选项（自动 / 导演设计 / 批量制片 / 制片执行 / 快速对话）+「完成后自动导出」开关；底部一行「本轮发送 N / 共 23 个剪辑工具」 |
| 3. 选「批量制片」 | 标签立即变「批量」，工具数变成 14（核心 8 + 规划 6）；再刷新页面，标签还是「批量」 |
| 4. 换成别的预设（或默认预设）开一个会话 | 那个位置**什么都不出现**，也不留空白块 |
| 5. 同一会话里问一句普通问题 | 模型状态行/日志里能看到「会话模式：批量制片（batch）」——预设的工作流规则真的读得到 |
| 6. 输入 `/film-mode`（不带参数） | 回一行「制片模式：批量制片（batch）｜阶段 chat｜自动导出 关」；`/film-mode design` 直接切换。**在非剪辑预设的会话里，斜杠菜单不出现这条命令** |
| 7. 自动模式下让模型自己推进 | 模型调用 `no996_mode 阶段=design` 成功，按钮标签跟着变（`no996_mode` 在剪辑预设有会话里可用，不再要求项目绑定） |
| 8. 键盘 | Tab 能聚焦按钮，回车打开，Esc 关闭，方向键/回车选中 |
| 9. 窄窗口（< 560px） | 只留图标，按钮不换行、不挤压发送键 |

**判定不过的典型**：按钮出现但切换后刷新回到「自动」（状态没落盘）；换了别的预设按钮还在（预设闸门失效）；点开菜单位置跑到屏幕外（portal 定位问题）；`/film-mode` 在默认预设里也出现（命令注册没用 agent 作用域）。

**边界（必须知道）**：原生会话里，**模式、`/film-mode`、`no996_mode` 都可用**；另外 22 个剪辑工具仍要求会话绑定 OpenFilm 项目（`isProjectAgent`）。剪辑区面板里的会话绑了项目，那边切模式会同时改变发送的工具集；在 DSH 纯原生会话里，模式改变的是模型的工作流判断与阶段推进。把「工作区=影片项目」自动绑定是下一轮独立改动。

### 6.8 哪条不过，先看哪个文件

| 现象 | 先看 | 常见原因 |
| --- | --- | --- |
| 剪辑预设会话里**没有按钮** | `src/native/film-mode.mjs` 的 `presetOfAgent()`；`src/studio/studio-controller.mjs` 的 `isFilmPresetAgent` | 预设读的是会话头而不是实时投影（中途换预设时头是旧的）；或 `cordis.patch.yml` 里预设 id 与 `FILM_PRESET` 不一致 |
| 按钮**到处都有** | 同上；路由 `src/studio/studio-controller/routes/film-mode.mjs` 的 `visible` | 预设闸门没生效（服务端也要拒，不能只靠前端隐藏） |
| 点了没反应 / 报错 | 路由 `film-mode.mjs` 的 `handler`；`src/host/film-mode-store.mjs` | 非 POST（405）、会话缺失（400）、跨窗口（403）；或 `~/.dsh/no996-openfilm/film-modes.json` 写不进去 |
| 切完刷新又回「自动」 | `src/host/film-mode-store.mjs`（tmp+rename、LRU）；`readFilmMode`/`writeFilmMode` 的分支 | 面板会话与原生会话各写一处，分支写错了就一边灵一边不灵 |
| 底部那行字数不对 | 路由的 `scope` 字段 + `src/ui/film-mode-control.mjs` 的 note | 面板会话才按模式裁 23 个工具；原生会话应显示「剪辑工具随剪辑区项目启用」 |
| `/film-mode` 在别的预设也出现 | `src/native/dsh-native-agent-service.mjs` 的 `registerWorkModeContext` | 命令注册没用 agent 作用域（`agent.ctx.get('commands')`），而是注册到了全局 |
| 提示词里没有「会话模式」行 | 同上；`src/native/work-mode.mjs` 的 `promptPrefixForWorkMode` | 非项目会话的上下文没注册，或模式状态为空（空就不发，这是故意的） |
| 工具数不随模式变 | `src/studio/tool-exposure.mjs` + 控制器里的 `toolStateOf` | 读了一个不存在的字段（0.28 修过一次：`state.phase` 从来不存在，导致永远「制作态」） |
| 设置页还有两套驻留开关 | `src/ui/settings-section.mjs` 的 `backgroundForResident` / `alignBackgroundOnce` | 合并后只剩性能页一张卡；旧值对齐只跑一次（`no996.studio.background-aligned`） |

命令行侧的自证（不需要装模型）：`npm run test -- tests/film-mode.test.mjs tests/film-mode-route.test.mjs tests/work-mode.test.mjs tests/tool-exposure.test.mjs tests/settings-section.test.mjs tests/film-prompt-guardrails.test.mjs`。

---

## §7 内核能力（0.5.5 相对 0.5.2 的可见变化）

| 场景 | 通过 |
|---|---|
| 切对话 | 不出现整屏重载/闪烁；回到原对话，撤销栈还在 |
| 删除项目后 | 工作区不再出现 “Folder not found” 鬼影 |
| 小文件（<1KB） | 存储统计显示真实大小，不显示 0 |
| 慢网安装素材 | 安装进度不重置、不从头再来 |

---

## §8 判分表（把结果贴回来即可）

```
环境：DSH ____ / Node ____ / 源：npmjs | npmmirror
§0 安装        [ ] 主包 0.28.0   [ ] 内核 0.5.5
§1 包体系      [ ] 24 MiB 左右   [ ] 内核独立   [ ] 镜像可见
§2 封面模板    [ ] 9 套可见      [ ] 可预览
§3 UI 保真     [ ] 1–10 全在
§4 编辑交接    [ ] 加载态  [ ] 失败提示  [ ] 重试可用
§5 会话/路由   [ ] 自动出现  [ ] 删除后回首屏  [ ] 不串项目
§6 提示词/工具 [ ] 4 个锚点在   [ ] 按模式发 8/14/23
§6.7 制片模式  [ ] 1–9 全过       [ ] 刷新后仍记得
§7 内核能力    [ ] 切对话不闪  [ ] 无鬼影  [ ] 小文件正确
结论：全部通过 / 不通过项编号 ____（附截图或日志）
```

---

## §9 出问题怎么办

| 现象 | 先查 |
|---|---|
| 面板 503、无法打开项目对话 | 内核版本与壳不匹配：核对 §0 的两条版本命令 |
| 启动即报 “OpenFilm dependency must be …” | 依赖写法不被识别：反馈时附上 `package.json` 的 `dependencies.openfilm` |
| Studio 转圈起不来 | 版本契约表：0.5.5 必须存在（0.28 已补）；核对 `src/studio/studio-upstream-contract.mjs` |
| 启动诊断 `IFRAME_SILENT_TIMEOUT`、`#root` 空白 | 宿主壳启动时就调用 `openfilmNative.zoomFactor()`；0.28 已补。若重现，先确认 `src/official/official-facade.mjs` 含 `zoomFactor` |
| 设置页报 **Minified React error #185**（Maximum update depth exceeded） | `src/studio/background-policy.mjs` 的 `getStudioBackground()`：`useSyncExternalStore` 用 `Object.is` 比较快照，快照每次返回新对象就会无限重渲染。0.28 已改成按存储原值缓存，同一个值永远返回同一个对象；回归测试在 `tests/background-policy.test.mjs` |
| 设置页「性能」空白 | 曾因 `live` 变量在声明前被引用（TDZ）导致整页渲染失败；0.28 已修，并有 `settings-section` 测试守着 |
| 工具少了一半 | 不要慌：先看设置→工具目录的实际条数，再回报条数与缺失名字 |

**回滚**：`dsh plugin --profile desktop add @newbiecheng/dsh-no996-editor@0.27.2`（旧版仍可从 registry 安装），重启即可；内核会随之回落到 0.5.2。
