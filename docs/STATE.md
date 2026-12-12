<!-- doc
id: state
reader: 维护者和桌面验收人员
fact-source: package.json、CHANGELOG.md、最近一次构建与真机验收
checked: 0.30.1
rot-if: 源码版本、实装或发布证据变化
-->
# 当前状态

编辑器 **0.30.1** · 本地测试版 · 未发布。版本依据：[包清单](../package.json)。

| 对象 | 当前实现 | 桌面验收要点 |
|---|---|---|
| 更新公告 | 插件版本与更新记录一致 | 标题为「不加班剪辑 0.30.1 更新内容」，关闭后同版本不重复弹出 |
| 项目库 | Studio 源码与壳固定到同一工作树 | 打开、关闭、切换项目无白屏 |
| 导航 | 嵌入由 DSH 接管，沉浸由 Studio 接管 | 来回切换只出现一套导航 |
| 对话 | DSH 原生历史，插件保存归属 | 预览可取消，恢复后归档状态不变 |
| 诊断 | 默认只看本次运行 | 切换历史记录后可区分旧错误 |

**边界**：插件不创建普通工作区；原生会话仍受 DSH 列表规则管理，停用插件也不删除或隐藏会话。桌面运行效果由维护者重启验收，构建结果不等于验收通过。

[恢复与验收](native-session-v2.md) · [架构](ARCHITECTURE.md) · [更新记录](../CHANGELOG.md)

- 新增 `npm run shell:boot`（`.dev/shell-boot-check.mjs`，开发用不进包）：用 playwright 真实浏览器加载**构建后的壳**，注入最小 `openfilmNative` 桩，断言 `#root` 真的挂载且没有 `ReferenceError / is not a function / Cannot read propert` 这类会白屏的崩溃。
- 当前结果：**壳挂载成功**（首屏为登录门：不加班 AI 剪辑 / 今日考勤 / 登录并继续剪辑），无致命错误。这条补上了「tsc 过了但运行时 undefined 白屏」的缺口——正是 0.5.5 重放期间 `Ee.zoomFactor` 那类问题的检测手段。
- 另加 `tests/app-structure.test.mjs`：断言 App.tsx 的组件与各处定制**各只出现一次**（防脚本重复插入导致 3496 行那种破坏）。
