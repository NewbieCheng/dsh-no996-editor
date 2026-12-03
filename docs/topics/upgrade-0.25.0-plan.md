# No996 Studio 0.25.0 升级计划与后端对接文档

> **状态**：规划与接口契约已就绪（后端与门户官网基础服务已落地，插件侧待按本计划实施）  
> **目标版本**：`0.24.0` → `0.25.0`  
> **适用仓库**：`dsh-openfilm`（No996 Studio 剪辑插件）  
> **配套服务**：`不加班智能团后端`（Migration `101`–`102`）· `no996ai-portal`（`/video-templates`）

---

## 一、后端 & 视频模板市场对接契约（前端/插件直连指南）

后端基础服务已完成部署就绪（公开接口无需登录，管理端接口需平台管理员登录）。插件侧可直接按以下契约对接：

### 1.1 视频模板市场接口（公开）

| 能力 | 方法与路径 | 说明 |
|---|---|---|
| 标准市场索引（**插件一键拉取推荐**） | `GET /api/v1/video-templates/market-index.json` | 兼容 `src/studio/template-recipe-rpc.mjs` 既有 `template:market-refresh` / `template:market-install` 协议，返回 `version: 1` 与完整下载 `url` + `sha256` |
| 模板分页列表 | `GET /api/v1/video-templates` | 查询参数：`q`, `category`, `aspect_ratio`(`9:16`\|`16:9`\|`1:1`), `format`(`motion`\|`recipe_zip`), `sort`(`featured`\|`latest`\|`downloads`), `page`, `page_size` |
| 模板详情 | `GET /api/v1/video-templates/:template_id` | 支持 `template_id` 或 `slug` 查询 |
| 模板包下载（带计数） | `GET /api/v1/video-templates/:template_id/download` | 原子递增 `download_count` 并返回附件流（`<slug>.motion` 或 `<slug>.no996-template.zip`） |
| 封面 / 预览视频 | `GET /api/v1/video-templates/media/:file` | 公开读取 PNG/JPG/WebP 封面与 MP4/WebM 预览视频（`Cache-Control: public, max-age=86400`） |

#### `GET /api/v1/video-templates/market-index.json` 响应示例

```json
{
  "version": 1,
  "updated_at": "2026-12-03T11:30:00Z",
  "templates": [
    {
      "id": "vibe-science-intro",
      "title": "科普剧场开场模板",
      "summary": "适合知识科普：竖屏独立构图，标题与字幕均可自由替换",
      "category": "knowledge",
      "tags": ["竖屏", "科普"],
      "format": "motion",
      "aspect_ratio": "9:16",
      "width": 1080,
      "height": 1920,
      "duration_sec": 15,
      "scene_count": 3,
      "cover_url": "https://worker.bujiaban.top/api/v1/video-templates/media/xxxx.webp",
      "preview_video_url": "https://worker.bujiaban.top/api/v1/video-templates/media/yyyy.mp4",
      "url": "https://worker.bujiaban.top/api/v1/video-templates/vtpl_xxx/download",
      "sha256": "64位小写hex校验和",
      "size_bytes": 1843200,
      "min_plugin_version": "0.25.0"
    }
  ]
}
```

#### 双格式兼容说明
后端与门户统一支持插件已原生支持的两种模板格式（上传时服务端已做 ZIP 安全校验与 manifest 校验）：
1. **`.motion`**（`format: "motion"`）：ZIP 容器内含 `motion.json` 或 `manifest.json` + 声明媒体资源；导入插件走 `template:local-import-motion`（由 `src/film/motion-package.mjs` 与 `src/film/motion-recipe.mjs` 安全转换为 recipe v2）。
2. **`.no996-template.zip`**（`format: "recipe_zip"`）：ZIP 容器内含 `recipe.json` + `assets/<sha256>.<ext>`；导入插件走 `template:local-import`（由 `src/film/recipe-zip.mjs` 校验解包）。

> **插件侧对接建议**：
> - 在 `src/studio/template-recipe-rpc.mjs` 中将默认官方市场索引 URL 指向工作台网关基址下的 `/api/v1/video-templates/market-index.json`；
> - `template:market-install` 下载后按 `item.format` 分流：`"motion"` 走 `motion-package` 导入链，`"recipe_zip"` 走 `recipe-zip` 导入链，均校验 `sha256` 一致后落盘到 `$DSH_HOME/no996-openfilm/templates/<id>/`。
> - 在「本地模板与分享」面板中增加外链按钮跳往门户模板市场（`https://bujiaban.top/video-templates`）。

---

### 1.2 账号有效期（时限）鉴权对接

后端已为 `t_user` 引入 `expires_at`（存量用户默认 `NULL` 永久有效；管理员可在后台创建带有效天数的测试账号并随时延期或设为永久）。

- **登录 / 刷新 / 验证码接口**：当账号到期时，后端自动将状态置为 `Disabled`、吊销所有刷新令牌，并返回：
  - HTTP `403 Forbidden`
  - 错误码：`AUTH_ACCOUNT_EXPIRED`
  - 文案：`"账号已过期或无效，请联系管理员"`
- **已在线会话（Access Token）**：到期后下一次受保护请求在 `VerifyAccessToken` 回库/缓存校验时即时拦截，返回 HTTP `401 UNAUTHORIZED`。
- **插件侧处理建议**（`src/auth/workbench-auth.mjs` & `LoginGate.tsx`）：
  - 当登录或刷新收到 `code === 'AUTH_ACCOUNT_EXPIRED'` 时，清除本地保存的 refresh token、退出登录态，并在登录框内直接展示后端返回的提示文案（`"账号已过期或无效，请联系管理员"`）。

---

## 二、0.25.0 剪辑插件改造清单

> **红线提醒**：所有官方壳 UI 改动必须在固定 commit 的 `.upstream/openfilm` 源码树中修改，通过 `npm run shell:dev` 验证后，执行 `node scripts/build-official-shell.mjs <checkout>` → `npm run patches:split` → `npm run patches:check` → `npm run shell:bake` → `npm run check`，**严禁手改 `vendor/official-shell/ui/`**。

### 2.1 移除 OpenFilm「示例」Tab 并接入官方模板市场
- **修改目标**：
  - `.upstream/openfilm/packages/openfilm/studio/ui/src/components/ProjectsLibrary.tsx`（对应 `patches/520-ProjectsLibrary.patch`）
  - `.upstream/openfilm/packages/openfilm/studio/ui/src/components/ExamplesGallery.tsx`（对应 `patches/420-ExamplesGallery.patch`）
  - `.upstream/openfilm/packages/openfilm/studio/ui/src/components/No996TemplateLibrary.tsx`（对应 `patches/450-No996TemplateLibrary.patch`）
  - `patches/720-zh-CN.patch` / `patches/680-en.patch`
- **具体改动**：
  1. 在 `ProjectsLibrary.tsx` 中移除顶部 `['examples', '示例']` Tab，仅保留「No996 模板」单视图，不再发起 `GET /api/examples` 请求。
  2. 左侧栏 `projects.sideExamples` 文案从「示例」改为「模板」（英文改为 `Templates`）。
  3. 在 `No996TemplateLibrary.tsx`（「本地模板与分享」）中保留 `.zip` / `.motion` 手动导入按钮，并新增「前往模板市场下载」外链及一键拉取 `market-index.json` 安装官方模板。

### 2.2 全量清理用户可见 `OpenFilm` 品牌字样
- **需要替换的用户可见文案**（统一替换为「不加班剪辑 / No996 Studio」）：
  - `patches/620-LocalModels.patch`：`'OpenFilm 缓存'` → `'不加班剪辑缓存'`
  - `patches/410-DiagnosticLogsDrawer.patch`：诊断提示词中的 `OpenFilm`
  - `patches/650-SettingsModal.patch` + 5 语言 i18n 补丁：设置页、导出说明、断开重连提示、服务商介绍中残留的 `OpenFilm`
  - `src/host/model-catalog-service.mjs`：`(OpenFilm 缓存)`、`OpenFilm 精精细主体抠像`（同时修正错别字）、`sourceLabel`、`deleteBlockedReason`
  - `src/ui/sidebar-editing.mjs:704`、 `src/ui/client-entry.js`、`src/studio/studio-proxy.mjs`、`src/tools/sfx-tool.mjs`
- **严禁改名的内部协议/路径**（保留兼容）：
  - `/api/no996-openfilm/*`、`openfilm_*` 工具名、`mcp__openfilm__*`、`window.openfilmHost`、`$DSH_HOME/no996-openfilm/`、`.film/` 目录标记与内部错误码。

### 2.3 发布版彻底取消游客模式（本地开发版通过专用指令启用）
仓库已具备 fail-closed 的发布判定机制：`scripts/pack-tgz.mjs` 正式打包时在 staging `package.json` 写入 `dsh.releaseBuild = true` 且剔除 `src/dev/**`，`src/host/distribution.mjs` 的 `isReleasePackage()` 据此返回 `true`。

- **具体改动**：
  1. `src/studio/studio-controller.mjs`：
     ```js
     const guestAllowed = !releaseBuild && process.env.NO996_OPENFILM_ALLOW_GUEST === '1';
     ```
     传给 `createWorkbenchAuth({ ..., allowGuest: guestAllowed })`，并在 `auth:status` RPC 中下发 `guestAllowed: boolean`。
  2. `src/auth/workbench-auth.mjs`：
     `enterGuest()` 在 `!allowGuest` 时直接抛错拒绝（HTTP 403 / `GUEST_DISABLED`），防止正式包下通过环境变量或手动 RPC 绕过。
  3. `.upstream/openfilm/apps/desktop/shell/LoginGate.tsx`（`patches/300-LoginGate.patch`）：
     仅当 `authStatus.guestAllowed === true` 时渲染 `lg-go-guest`（「游客进入」）按钮；正式 npm 包完全隐藏。
  4. **本地开发启用指令**：
     - PowerShell：`$env:NO996_OPENFILM_ALLOW_GUEST='1'` 后启动 DSH / dev server；
     - 在 `scripts/run-release-check.mjs` 增加断言：正式 `.tgz` 包（`dsh.releaseBuild === true`）下 `guestAllowed` 必须恒为 `false`。

### 2.4 新增分步新手引导（Onboarding Tour）+ 设置中随时重看
- **引导组件**：在 `.upstream/openfilm` 新增 `No996OnboardingTour.tsx`（同步加入 `scripts/build-official-shell.mjs` 的 `PATCHED` 白名单与 `patches/series.json`），挂载于 Studio 顶层壳：
  - **自动触发**：登录后读取 `prefs:get` 中的 `onboardingCompleted`（已内置在 `src/host/preferences.mjs`），为 `false` 时自动弹出非阻塞高亮引导：
    - **第 1 步 · 选模板或新建草稿**：高亮左侧「模板 / 项目」入口，说明如何选用官方模板、从模板市场导入 `.motion` / `.no996-template.zip`，或新建竖屏/横屏空白草稿。
    - **第 2 步 · 对话剪辑与画布预览**：高亮对话输入框与画布/时间轴，介绍如何一句话生成与修改镜头。
    - **第 3 步 · 保存工程与导出成片**：高亮顶部保存/导出按钮，说明成片导出流程。
  - **状态持久化**：支持「上一步 / 下一步 / 跳过 / 完成」，结束时通过 `prefs:set` 写入 `onboardingCompleted: true`。
- **设置页重看入口**：
  - 在 `SettingsModal.tsx`（`patches/650-SettingsModal.patch`）的 `GeneralSection`（「创作偏好」）新增一行 `SettingsItem`：「新手引导」+「重新查看引导」按钮；
  - 点击后先 `onClose()` 关闭设置弹窗，再派发 `window.dispatchEvent(new Event('no996-openfilm:reopen-onboarding'))` 立即从第 1 步重新播放引导。

### 2.5 版本升级清单（`0.24.0` → `0.25.0`）
按 `scripts/release-check.mjs` 强制校验项，发版前需同步更新 4 个文件：
1. `package.json` → `"version": "0.25.0"`
2. `package-lock.json` → 顶层与 `packages[""]` 同步 `"0.25.0"`
3. `CHANGELOG.md` → 顶部新增 `## 0.25.0`
4. `docs/STATE.md` → 更新版本状态为 `**0.25.0**`

---

## 三、验收检查清单

- [ ] 正式打包产物（`dsh.releaseBuild === true`）登录页无「游客进入」按钮，且强制设置 `NO996_OPENFILM_ALLOW_GUEST=1` 也无法进入游客态
- [ ] 本地开发设置 `NO996_OPENFILM_ALLOW_GUEST=1` 后可正常进入游客模式测试
- [ ] 首次登录自动弹出 3 步新手引导，完成后不再自动弹出；在「设置 → 创作偏好」可随时点击「重新查看引导」
- [ ] 弹窗无 OpenFilm「示例」Tab，用户可见界面无多余 `OpenFilm` 文案
- [ ] 从门户 `/video-templates` 下载的 `.motion` 与 `.no996-template.zip` 均可导入「本地模板与分享」并成功创建项目；`market-index.json` 可一键刷新与安装
- [ ] 过期测试账号在插件登录时提示「账号已过期或无效，请联系管理员」
- [ ] `npm run patches:check`、`npm run shell:bake`、`npm run check` 全绿
