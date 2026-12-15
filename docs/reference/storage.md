<!-- doc
id: storage
reader: 维护者、要加持久化的人
fact-source: src/native/dsh-session-store.mjs、src/native/session/recovery.mjs、src/studio/studio-controller.mjs
checked: 0.30.1
rot-if: 换存储介质、或 DSH 改 storageDomain 形状
-->

# 数据与存储

> 原则：会话、聊天记录、映射和影片都是不同的数据；不要假定删除任一份后都能无损重建。

## 找回剪辑对话

1. 先检查归档列表。打开剪辑工作台，等待项目库加载完成。
2. 进入插件设置 → 高级与诊断 → 诊断与维护 → **扫描旧绑定**。按项目核对可恢复、已绑定、冲突、缺失和不可用的数量。关闭预览不写入。
3. 确认无误后点「确认恢复」。Host 复核项目、目录和原生身份后原子追加绑定，不复制聊天或取消归档。预览过期或候选变化时重新扫描。

扫描不能重建丢失的原生记录，也不导入旧聊天库。目录移动、归属冲突、子会话或状态不明时，不要手改索引。停用插件后 DSH 仍可展示原生会话。归档不等于删除。

## 1. 存什么、在哪

| 东西 | 位置 | 真相还是提示 |
|---|---|---|
| 当前归属 | `$DSH_HOME/no996-openfilm/session-ownership-v3.json` | 仅归属、目录、模式和子会话地址，不存聊天正文 |
| 旧原生索引 | `$DSH_HOME/no996-openfilm/native-sessions.json` | [手动恢复](#找回剪辑对话)的只读来源，不自动合并 |
| 旧聊天库 | `no996_openfilm_official_chat`、`.film/chat` | 保留原状，不作为原生会话身份证明 |
| 会话历史本体 | DSH 会话持久化目录（内部格式和布局以宿主版本为准） | **由 DSH 管理，插件不直接改写** |
| 附件（抽帧图等） | `$DSH_HOME/attachments/v1/objects/<前2位>/<sha256>` | 内容寻址 |
| 片型引导与市场偏好 | `$DSH_HOME/no996-openfilm/preferences.json` | 本机提示与市场配置 |
| 公告已读 | 工作台 `localStorage` 的 `no996.whats-new.seen` | 仅记录已关闭的插件版本 |
| 用户品牌记忆 | DSH `storageDomain`（`no996_brand_memory`） | profile 级私有设置；影片显式选用后才快照 |
| 影片品牌快照 | 项目 `.film/brand.json` + `assets/brand/<sha256>.png` | 本片事实；不随全局 Logo 替换而变 |
| 本地模板配方 | `$DSH_HOME/no996-openfilm/templates/<id>/recipe.json` + `assets/` | 只含选中结构与直接资源；不是项目副本 |
| 账号会话 | `$DSH_HOME/no996-openfilm/workbench-auth.json` | token 只在 Host |
| 预设激活报告 | `%TEMP%\no996-editor-preset.json` | 诊断 |
| 插件日志 | `%TEMP%\no996-editor\plugin.log`（JSON Lines，脱敏） | 诊断 |
| 帧记录 | `%TEMP%\no996-editor-frames.jsonl`（每轮覆盖） | 诊断 |
| 影片项目 | 用户选择或 Studio 登记的项目目录（含 `film.html`、`assets/` 等） | 用户数据；不纳入源码或发布包 |

## 1.1 本机影片库

仓库内若存在 `films/`，它也是用户数据；不要移动、删除或迁移。项目默认位置和已有项目位置可能不同，操作前以实际配置及项目列表为准。关于仓库内的 `films/`：

- `.gitignore` 有 `/films/`，`package.json` 的 `files` 白名单也没有它，所以既不会被提交，也不会被打进发布包；
- `tests/repo-hygiene.test.mjs` 检查仓库忽略和打包规则；不要通过强制添加来绕过。
- 不要直接改写项目登记或移动用户项目；先检查当前 Studio 配置和诊断证据。

## 2. 永不删除

- 用户 Session（只归档，不删文件）；
- 上游 `.film/`；
- 项目文件（删除项目走回收站 `rename`，并由用户确认彻底删除）。

## 3. 写文件的规矩

1. **原子**：tmp → `rename`；失败回滚（Windows 上目录被占用会 `EPERM`，要有 409 和人话错误）；
2. **有上限**：JSON 读取前先看字节数，损坏就当默认值；
3. **可重建**：提示性数据损坏时，允许"重建而不是报错"；
4. **串行**：同一个文件的读改写排队，避免并发丢更新；
5. **不猜形状**：DSH 返回的字段以真机日志为准，旧扁平/新嵌套都兼容时写测试。

## 4. 诊断要什么

- 先看本次运行，必要时切换「含历史记录」对照过去 24 小时；不要用旧版本错误判定本次启动失败。
- 诊断包含日志位置及指令链等信息；分享前检查并去除用户路径、凭据与其他隐私，不能假设所有字段均已脱敏；
- 原生会话日志入口：`native-session`、`native-prompt-start`、`native-prompt-failed`；旧 ACP 日志仅供历史故障参考。

## 5. 不要做

- 不要解析 `session.v4.jsonl.zstd` 后写回（那是 DSH 的格式）；
- 不要把业务状态塞进 `localStorage` 当真相；
- 不要在注入层读写业务存储。
