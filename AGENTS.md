# 不加班剪辑 · 开发规则

只适用于插件仓库。先看 `git status`，按任务读相关源码和测试，不必通读文档。优先复用 DSH 和 OpenFilm 已有能力，不改 DSH 本体，不覆盖他人改动。

主线以 `main` 现有的 DSH 插件与 OpenFilm Studio 集成方案为准。未经用户明确授权，不启用、合并或安装实验版本。

## 从哪里改

- **DSH 侧栏、面板**：`src/studio/studio-entry.js` → `npm run build` → 重载、刷新。
- **Studio、聊天组件、公告**：改固定版 OpenFilm 源码，按[上游手册](docs/playbooks/upstream-bump.md)重建壳、重放补丁、核验清单。不手改产物，不用 DOM/CSS 掩盖状态问题。
- **Host、会话、工具**：`src/studio/`、`src/official/`、`src/native/`、`src/tools/`。按需查[开发指南](docs/DEVELOPMENT.md)和[存储与恢复](docs/reference/storage.md)。
- **影片与模板**：`src/film/`、`vendor/templates/`。改 `_kit` 或 `shots` 后跑 `npm run templates:build`。查[模板](docs/TEMPLATES.md)或[动效](docs/MOTION.md)。

## 不可破坏的约束

- 不迁移、删除或改写用户项目、指令和会话。清理只碰确认归属的目标，不碰备份、活跃工作树或依赖链接。测试用临时项目和 mock，不调用真实模型。
- 普通会话 ID 等于 `sessionId`，子会话独立寻址。Host 复核项目、目录和归属；只在明确首发时创建，不传 `workspaceId`。恢复先预览再确认，断线不重发，终态以 Host 为准。
- 用户正文、运行上下文和技能引用分开。技能不授予权限。代理不是沙箱，凭据留在 Host；`no996_draft` 只生成内存草稿。

## 验证与交付

- 补相关测试，集中跑 `npm run check:quick`；只改文档另跑 `npm run docs:check`，源码影响索引时跑 `npm run docs:gen`。提交前跑 `npm run check`。界面交维护者在原桌面一次验收，构建通过不等于已加载或已发布。
- 改版本、安装、提交、推送或发布须当轮分别明确授权。仅推 `NewbieCheng/dsh-no996-editor` 的 `main`。装前备份 profile，正式分发只走 npmjs.org，见[发布手册](docs/playbooks/publish.md)。
- 一件事只维护一处：状态写[状态页](docs/STATE.md)，本版变更写[更新记录](CHANGELOG.md)。默认不新增索引、阶段总结或交接文档。
