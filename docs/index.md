<!-- doc
id: index
reader: 所有人（第一次进仓库）
fact-source: 本目录下的文件清单
checked: 0.22.0
rot-if: 新增/删除 docs/ 下的顶层文档
-->

# 文档索引

> 文档按**用途**分，不按主题堆。一条原则：**只有一篇写进度，其余只写"怎么用"和"为什么"。**
> 已实现的东西不写进文档（看 `CHANGELOG.md`）；待做的事只写一句结论（看 [`STATE.md`](STATE.md)）。

## 1. 六篇必读

| 文档 | 谁读 | 回答什么问题 |
|---|---|---|
| [`../README.md`](../README.md) | 所有人 | 这是什么、怎么装、能干什么、不干什么 |
| [`../AGENTS.md`](../AGENTS.md) | 智能体 | 红线、改哪一层、对话边界、生效矩阵、证据入口 |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | 开发者 | 进程模型、会话边界、注入链、数据在哪 |
| [`DEVELOPMENT.md`](DEVELOPMENT.md) | 开发者 | 跑起来、构建、改完怎么生效 |
| [`STATE.md`](STATE.md) | 所有人 | **唯一写进度的一篇**：当前版本、能用、待验、不做 |
| [`TEMPLATES.md`](TEMPLATES.md) | 做模板的人 | 模板结构、构建、**模板提示词怎么注入** |

## 2. 按任务找

| 你要 | 读 |
|---|---|
| 开发模式启动/重启 DSH、热更新、调样式、打包；`47821` Origin 分裂同类坑 | [`playbooks/dev-live-guide.md`](playbooks/dev-live-guide.md)（文首「启动 / 重启 DSH」+「开发门户规律」） |
| 升上游 OpenFilm（通用） | [内核升级手册](playbooks/upstream-bump.md) |
| 0.24.0：0.5.2 内核、DSH 绘画、启动与模板 | [0.24.0 实施计划](topics/upgrade-0.24.0-plan.md) |
| 打开「视频创作」或在其他 AI 里接入 | [快速上手](playbooks/quick-start.md) |
| 安装 / 更新 / 发版 | [`playbooks/publish.md`](playbooks/publish.md)（**唯一**正式手册） |
| 排障 | [`playbooks/incident.md`](playbooks/incident.md)（当前流程）；[`playbooks/incident-history.md`](playbooks/incident-history.md)（历史证据，不作现行步骤） |
| 剪辑对话、重连、模型和技能 | [现行架构](ARCHITECTURE.md#23-聊天桥实时模式和显式技能)、[状态与待验](STATE.md) |
| 可编辑成片、素材取用、口播转写、本地模型、存储与搜索 | [工作台统一升级方案与验收用例](topics/local-models-and-native-capabilities-plan.md) |
| 视频创作默认 High、自有影片做模板、绘画与市场 | [模板功能实施与交接计划](topics/video-to-template-plan.md) |
| 开屏常用语、.motion 模板导入与保真度 | [模板扩展计划](topics/template-extensions-plan.md) |
| 模板市场首发：三套内容、授权与上线步骤 | [首发方案](topics/template-market-first-release.md) |
| npm 主包大小、用户升级兼容与后续开发规范 | [包体与升级指南](topics/package-size-plan.md) |
| 发布候选：事实、待定项、发版与回滚 | [发布候选清单](topics/release-candidate-checklist.md) |
| 发布候选：事实、待定项、发版与回滚步骤 | [发布候选清单](topics/release-candidate-checklist.md) |
| 做画面/动效 | [`MOTION.md`](MOTION.md) + skill `openfilm-motion` |
| 剪片语法 | skill `openfilm-editing` |
| 口播转写 | [`TRANSCRIBE.md`](TRANSCRIBE.md) |
| 品牌/法务 | [`BRAND.md`](BRAND.md) |

参考（可以生成、随代码变）：[`reference/`](reference/)（路由、环境变量、模块、注入与补丁清单、[`打包与跨平台分发`](reference/packaging-and-distribution.md)、模板与风格清单、存储、安全、界面层）。

## 3. 每篇的属性块

```html
<!-- doc
id: 唯一 id（等于文件名）
reader: 谁读
fact-source: 这些事实来自哪（源码路径 / 生成脚本 / 上游）
checked: 最后核对时的版本（等于 package.json）；生成文档用 `generated`，明确归档的历史文档用 `historical`
rot-if: 什么变了这篇就该重写
-->
```

`docs:check` 强制这个块、死链、以及"进度措辞只能出现在 `STATE.md`"。

## 4. 新增一篇之前

先问三个问题：它属于**怎么用**（放 playbooks/）、**为什么**（放 decisions/，只追加）、还是**可以生成的事实**（放 reference/，用脚本生成）？
三样都不是，才放 `topics/`。写完在上一节的表里加一行；没有读者的文档不要加。
