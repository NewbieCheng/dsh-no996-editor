<!-- doc
id: playbooks-upstream
reader: 维护上游的人
fact-source: patches/series.json、vendor/official-shell/manifest.json、src/official/official-shell.mjs
checked: 0.25.0
rot-if: 上游目录结构或补丁流程变化
-->

# 上游同步手册

> 目标：**一条命令知道差多少，一条命令重放补丁，冲突落在具体文件上。**
> 上游是 OpenFilm（MIT）。我们不改它的 npm 包，只维护一层可重放的源码补丁 + 一份构建快照。

---

## 1. 三处 pin，必须一起动

| 位置 | 字段 | 作用 |
|---|---|---|
| `package.json` | `dependencies.openfilm` 的 tarball URL | 运行时版本（`studio-runtime.mjs` 从它推导） |
| `vendor/official-shell/manifest.json` | `version` + `commit` | 界面快照的上游身份 |
| `src/official/official-shell.mjs` | `OFFICIAL_COMMIT` | 加载时校验，不一致直接 `OFFICIAL_SHELL_UNAVAILABLE` |

`npm run upstream:status` 对账 tarball 版本、manifest 和补丁系列；它**不读取** `OFFICIAL_COMMIT` 或打包脚本常量，需人工核对；检测到的不一致会返回非零退出码。

---

## 2. 目录

```text
patches/                   # 我们的补丁，放在快照之外：重生成快照不会删掉它们
  series.json              # 顺序、文件、分组、每个 patch 的 sha256
  010-App.patch            # 一个源文件一个补丁
  ...
vendor/official-shell/
  manifest.json            # 版本、commit、逐文件 sha256（含烘焙后的覆盖记录）
  ui/                      # 上游构建产物（Vite dist），不是源码
  source/                  # 上游许可证、package.json、lockfile（可追溯）
  patch.diff               # 生成物：全部改动的合并 diff
```

- **源文件补丁是事实来源**，`patch.diff` 是给人看的合并视图。
- 一个文件一个补丁：升级冲突时能直接说"`ModelPopover.tsx` 这个补丁不适用了"，而不是"第 1200 行冲突"。
- `series.json` 的 `group` 只是粗标签（chat / menus / onboarding / i18n / shared），不要拿它当功能边界。

---

## 3. 命令

| 命令 | 要 checkout | 做什么 |
|---|---|---|
| `npm run upstream:status` | 否 | 对账 tarball、manifest 与补丁系列；`--online` 额外查 npm 最新版；源码常量需另查 |
| `npm run upstream:fetch` | 否 | 把固定 commit clone/checkout 到 `.upstream/openfilm`（可用 `NO996_UPSTREAM_DIR` 改） |
| `npm run upstream:verify` | 是 | 逐个 `git apply --check`，报告哪个文件冲突 |
| `npm run shell:dev` | 是 | 应用补丁 → 构建壳 → 复制到 `.dev/shell`；DSH 带 `NO996_OPENFILM_DEV_SHELL=1` 启动时直接读它（跳过 manifest 校验） |
| `node scripts/build-official-shell.mjs <checkout>` | 是 | 打包已构建的壳 → 重算 manifest → 跑壳相关测试 |
| `npm run shell:bake` | 否 | 把 `assets/theme/{tokens,shell}.css` 烘焙进 `ui/`（加一个 `<link>` + 重算 manifest），发版前跑；`--check` 校验是否最新 |
| `npm run patches:split` | 否 | 从 `patch.diff` 重新生成 `patches/` |
| `npm run patches:check` | 否 | 校验 `patches/` 与 `patch.diff` 一致（CI/提交前） |


---

## 4. 改一处上游源码（A1）

```sh
npm run upstream:fetch
# 在 .upstream/openfilm 里改源码（只改 series.json 允许的文件）
npm run shell:dev                 # 构建到 .dev/shell
# DSH 用 NO996_OPENFILM_DEV_SHELL=1 启动 → 刷新面板 → 真机确认
node scripts/build-official-shell.mjs <openfilm-checkout>   # 确认后生成正式快照
npm run patches:split             # 把新 diff 拆成每文件补丁
npm run patches:check
node --test tests/*.test.mjs
```

`upstream:fetch` 会对 checkout 执行 `git checkout --force`，`shell:dev` 会应用补丁并重建 `.dev/shell`；先确认路径与用户改动，避免覆盖。

`build-official-shell.mjs` 的硬约束：

- 只接受固定 commit；工作树里出现计划外的改动直接失败。
- 只收白名单扩展名的 dist 文件；符号链接、计划外文件直接失败。
- **拒绝覆盖已有目录**：默认写入 `vendor/official-shell`；可用 `--output <新目录>` 生成隔离候选快照。目标必须不存在；更换正式快照前须确认目标、保留备份并经授权，不要直接删除或覆盖。

### 快照掉队（2026-11-20 实证，后续可追溯）

只改 `.upstream` 不重建快照，运行的包纹丝不动：Host 与面板吃的都是 `vendor/official-shell/ui/`，补丁拆好了也没用。当天现象是登录门新太阳没出现，排查法：

- 新代码标记在补丁里能搜到（`grep -c <标记> patches/<对应补丁>` 非零），在 `vendor/official-shell/ui/assets/main-*.js` 里零命中；
- `vendor/…/ui` 产物的构建时间早于补丁文件的更新时间。

修法就是把 §4 链条走完（split → 上游构建 → 隔离快照 → 换正式快照 → bake → 校验 → 打包重装），缺一步都会复现。另两条配套教训：`build-official-shell.mjs` 的 `PATCHED` 白名单必须与 `series.json` 的 source 保持同步（否则正式快照打不出来）；`split` 之后又改了上游文件，`split` 必须重跑一次，以工作区最终状态为准。

---

## 5. 升级到新上游（bump）

适用于 0.5.x、0.6.x 及以后。**内核升级不是换 UI、换 Agent 或发 npm。** 动手前依次完成：

1. 固定当前、目标 tag/commit/npm 版本与 tarball integrity，记录锁和 Node、DSH、Chromium 要求；从现有 pin 到目标之间各版发行说明和代码差异都要看。保留可回退旧包，在独立工作树和临时项目中测试，不覆盖用户工作区。缺官方 tag、包不可验证或来源不一致就停。
2. 给每条变更记录「官方证据 → 合入核心/保留本地体验/隐藏或延期 → 对应文件和测试」。稳定性、安全、媒体、导出默认纳入适用部分；社区、收费服务、独立账号和上游 Agent 默认不启用。用户可见布局跟现有壳，模型和会话由 DSH 当前项目/对话负责。不自动升级其他插件或视觉权重。
3. 先比 startStudio、editorDir、health、鉴权/代理、项目/媒体 Range、预览和导出，以及旧工程回退；再同步依赖、锁、manifest、Host 校验和构建脚本固定版本。新旧项目读写不兼容或要求迁移真实用户数据时停，不放宽校验。上游壳优先重放现有定制，在旧壳兼容路线下要如实记录壳和内核两个来源。
4. 每个冲突按「旧补丁意图 → 新位置 → 测试」处理。上游实现等价要有用例才删补丁，不把原厂 UI 直接装给用户。不手改产物；建壳后按流程更新补丁、manifest 并重新烘焙，Windows 注意工作目录盘符大小写。现有依赖写精确 npm 版本时沿用精确版本，不改成桌面下载地址或宽松范围。
5. 跑干净 checkout 补丁重放、upstream:status、patches:check、docs:gen、check、build；实际 tarball 安装后验证原桌面 DSH 冷启、旧会话、模板、模型、媒体/导出。只测运行时 health 不算原桌面通过。任一关键回归停合并，成对回退内核/壳，不删用户数据；没样机的功能记未验。
6. 交接固定写：版本/来源、逐条上游取舍表、冲突与测试、原桌面证据、包哈希及回滚。源码、构建、真机、正式发布分开汇报；改主插件发版号、推送、安装和发布分别遵守授权及[发布手册](publish.md)。0.5.2 实例见[0.24.0 实施计划](../topics/upgrade-0.24.0-plan.md)。

### 命令骨架（执行前先完成人工判断）

```sh
# 1. 读上游 release notes，确认 startStudio 契约、鉴权/Origin、Node/Chromium 要求
# 2. 更新 package.json 的 tarball URL
npm install
# 3. 准备新 commit 的 checkout；检查并更新相关脚本中固定的版本/commit
# 4. verify 要求 checkout HEAD 与当前 manifest commit 一致；
#    新版本先在隔离副本完成 pin 更新，再 npm run upstream:verify -- --dir <new-checkout>
# 5. 先构建上游，再打包；脚本只接受一个 checkout 参数
node scripts/build-official-shell.mjs <new-checkout>
# 6. 更新 src/official/official-shell.mjs 的 OFFICIAL_COMMIT
npm run upstream:status           # 必须 problems none
node --test tests/*.test.mjs
```

`scripts/build-official-shell.mjs` 自身也固定 `COMMIT` 和 `VERSION`，升级时必须同步检查；不要假定只改上述三处就能打包。涉及上游 checkout 的覆盖或替换前先确认路径并保护未保存改动。

**冲突处理原则：**

- 优先把我们的改动**重写**成上游的新结构，而不是硬贴旧 hunk。
- 上游已经实现的能力（例如错误边界、引导页）→ 删掉我们的补丁，不要双份。

---

## 6. 发布前检查

```sh
npm run upstream:status           # 三处 pin 一致
npm run patches:check             # 补丁系列与 diff 一致
node --test tests/*.test.mjs      # 全绿（跳过项除外）
npm run brand:check               # 品牌字段合法、主题文件在位
```

然后按 `AGENTS.md` §4 重载 + 刷新，在真实 GUI 里确认：面板能开、壳能渲染、登录/引导不回归。

---

## 7. 不能自动化的部分

- 上游构建产物的**来源可信性**：manifest 只证明"文件没坏"，不证明"这个 dist 是从这个 commit 构建的"。发布前要人工确认构建机与 lockfile。
- 第三方许可：上游通知很短，React / Inter / Lexical 的完整文本需要单独补齐。
- 上游的商标与品牌：见 `BRAND.md`。
- 真正的"自动更新"：我们发的是 DSH 插件，没有上游 electron-updater 通道。能做的只是"一条命令同步 + 冲突报告"。
