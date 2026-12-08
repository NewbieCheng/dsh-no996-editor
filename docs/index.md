<!-- doc
id: index
reader: 使用者与维护者
fact-source: 仓库文档与现行源码入口
checked: 0.26.2
rot-if: 主入口或维护手册变化
-->

# 文档索引

- **使用**：[快速上手](playbooks/quick-start.md)、[模板与 `.motion`](TEMPLATES.md)、[动效](MOTION.md)、[口播转写](TRANSCRIBE.md)。
- **开发**：[协作约定](../AGENTS.md)、[架构](ARCHITECTURE.md)、[开发与测试](DEVELOPMENT.md)、[实时联调](playbooks/dev-live-guide.md)。
- **维护**：[发布、更新与回滚](playbooks/publish.md)、[故障排查](playbooks/incident.md)、[OpenFilm 升级](playbooks/upstream-bump.md)、[拆包与兼容](topics/package-size-plan.md)。
- **查阅**：[接口、模块与数据索引](reference/)、[架构决策](decisions/)、[品牌](BRAND.md)。
- **待实施方案**：[视频创作台升级计划](topics/video-studio-upgrade-plan.md)、[项目打开、诊断日志与 F 盘选目录](topics/studio-opening-runtime-stability-plan.md)，供后续分批接手。
- **0.27.5 内核升级计划**：[OpenFilm 0.5.2 → 0.5.5（UI 不变）+ 设置收尾](topics/0.27.5-kernel-upgrade-plan.md)。
- **0.27.0 升级计划**：[自动批量制片、子对话与按需验收、桌面设置](topics/0.27.0-studio-upgrade-plan.md)；G0 核对记录见[证据页](topics/0.27.0-g0-evidence.md)；第二批（模式化批量、剧本文件面板、任务面板、公告写死、设置重整）见[补充改造计划](topics/0.27.0-script-panels-plan.md)。
- **进度和记录**：[当前状态](STATE.md)、[变更日志](../CHANGELOG.md)。只有状态页写待办、实装及验收；历史细节查 Git 与变更日志。

文档写清读者、事实来源和什么变化需要更新；命令放维护手册，可生成的事实由 `npm run docs:gen` 更新。`npm run docs:check` 校验元信息和引用。
