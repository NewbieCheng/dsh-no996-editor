# 不加班剪辑 · No996 Editor

不加班剪辑是 DeepSeek Harness（DSH）的影片工作台：在同一个界面里用自然语言做分镜、剪辑、字幕和动效，也可以直接操作时间轴、预览和导出。影片对话使用 DSH 原生会话。

## 安装与开工

1. 在 DSH 打开「插件 → 添加插件」，输入 `@newbiecheng/dsh-no996-editor`。安装源优先选 **npm 官方源（npmjs.org）**；中国大陆访问官方源较慢时，可以在「安装源」下拉中选择可信的 **npm 镜像**。如果镜像搜不到插件、版本未同步或提示「没有声明组合包」，切回官方源。
2. 安装后重启 DSH，打开侧栏「视频创作」，登录工作台账号。
3. 点「新建项目」，从空白画幅、内置模板、「我的模板」或已有项目开工。导入 `.motion` 请到「我的模板 → 选择 .motion → 确认导入」；支持范围见[模板手册](docs/TEMPLATES.md#导入-motion)。

需要兼容的 DSH、Node.js 22.2+；处理视频需 FFmpeg / FFprobe。更多用法见[快速上手](docs/playbooks/quick-start.md)，安装、更新及回滚见[发布手册](docs/playbooks/publish.md)。

## 项目与对话

```mermaid
flowchart LR
    A[视频创作] --> B[选择或新建影片]
    B --> C[剪辑与预览]
    C --> D[导出]
    B --> E[打开原生对话]
    E --> C
```

嵌入模式用 DSH 左侧栏，沉浸模式用工作台侧栏。新对话在首次发送时创建。旧对话没有显示？先打开工作台，再按[恢复指南](docs/native-session-v2.md)扫描旧绑定，不要复制对话。

## 开发

```sh
npm ci
npm run check:quick
npm run check
```

- 想知道改哪一层、测试放哪：看[开发指南](docs/DEVELOPMENT.md)和[协作约定](AGENTS.md)。
- 想了解 Host、OpenFilm 与原生会话的关系：看[架构](docs/ARCHITECTURE.md)。
- 想查当前源码、构建和真机验收：看[状态](docs/STATE.md)；版本记录见[变更日志](CHANGELOG.md)。其他入口见[文档索引](docs/index.md)。

源码：[GitHub · NewbieCheng/dsh-no996-editor](https://github.com/NewbieCheng/dsh-no996-editor)。正式安装：[npm · @newbiecheng/dsh-no996-editor](https://www.npmjs.com/package/@newbiecheng/dsh-no996-editor)。依赖及固定的 OpenFilm 版本见[包清单](package.json)。

## 许可

No996 Editor 使用 [GPL-3.0-or-later](LICENSE)。捆绑的 OpenFilm 与其他第三方组件保留各自许可证，见[第三方声明](vendor/official-shell/source/THIRD_PARTY_NOTICES.md)及 [OpenFilm 快照](vendor/official-shell)。
