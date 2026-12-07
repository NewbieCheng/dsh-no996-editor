# 213 套模板上线：验收与回滚

> 生产：`no996-live`（115.191.68.41 / worker.bujiaban.top）。本页所有数字都是 2026-12-08 01:30–01:40 在生产上跑出来的，不是计划值。

## 1. 交付了什么

| 层 | 内容 | 状态 |
|---|---|---|
| 数据 | `t_video_template` 213 行，全部 `published=1`、`price_points=0`、`free_until=NULL`，213 条有 `cover_url`、213 条有 `summary`，6 条 `featured=1` | 已上生产 |
| 封面 | 213 张重做：预览视频最亮帧 48、页面渲染帧 69、排版封面 96 | 已替换并入库 |
| 后端 | 市场索引分页（`total/page/page_size/has_more`）；模板包下载要求登录（匿名 401）；同账号 30 次/小时、200 次/天（429 + Retry-After） | 已部署 |
| 门户 | `/video-templates` 瀑布流比例卡片、分类筛选、场景文案、登录后下载 | 已发布 |
| 插件 | 0.26.4（下载带令牌、401 提示登录）已发布 npm；0.26.5（卡片/列表双视图、新壳）已推 GitHub，**未发 npm** | 部分 |

## 2. 验收步骤与证据

### 2.1 市场目录

```bash
for i in 1 2 3; do curl -s "https://worker.bujiaban.top/api/v1/video-templates/market-index.json?page=$i&page_size=100"; done
```

- 213 条、去重后 213 个 id；`page=1/2/3` 分别是 100/100/13，`total=213`，`has_more` 前两页 true、第三页 false
- 全部 `free=true`、全部 `format=motion`、全部有 `cover_url`
- 抽查 5 条下载，`sha256` 与索引里的 `package_sha256` 一致

### 2.2 下载鉴权（关键）

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://worker.bujiaban.top/api/v1/video-templates/ai-imagination/download
# → 401
curl -s -o /dev/null -w '%{http_code}\n' https://worker.bujiaban.top/api/v1/video-templates/ai-imagination
# → 200（详情、列表、封面仍然公开）
```

- 限流：同账号第 31 次/小时返回 429，响应头带 `Retry-After`，错误码 `VIDEO_TEMPLATE_RATE_LIMITED`。**这条由单测覆盖，没有在生产把配额打满**（打满会给账号留一整小时的冷却）。
- 单测覆盖：`internal/videotemplate/download_limit_test.go`（小时窗、日窗、匿名放行）

### 2.3 门户

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://bujiaban.top/video-templates   # 200
```

- 线上产物 `VideoTemplatesPage-*.js` 含 `columns-1`、`aspect-[9/16]`，说明瀑布流已生效
- 分类计数实测：MG动效素材 54、综合模板 44（与后端一致，不是前端猜的）
- 未登录点下载 → 跳登录页并带回原地址；登录后带 `Authorization` 取包

### 2.4 私有归档校验

```bash
cd /opt/no996-backend/market-private-archive
sha256sum motion-213-1f8fb8757e737f70/no996-motion-market.tar
sha256sum motion-packages-456af244c43a04bc/packages.tar
sha256sum covers-8531f6ec8387a331/covers.tar
```

| 归档 | 大小 | sha256 前缀 |
|---|---|---|
| `no996-motion-market.tar` | 1,685,838,336 | `1f8fb8757e737f70…a8111ce3b9f52a2043` |
| `packages.tar`（213 个 `.motion`） | 139,577,344 | `456af244c43a04bc…` |
| `covers.tar`（213 张 webp） | 4,109,824 | `8531f6ec8387a331…` |

## 3. 回滚

| 回滚什么 | 怎么做 |
|---|---|
| 模板行 | `mysql … < /opt/no996-backend/market-private-archive/t_video_template-before-213.sql`（213 行插入前的快照） |
| 数据库整体 | `/var/backups/no996/intelligent_team-20261208-004824.sql.gz` |
| 后端二进制 | `/var/backups/no996/bin-before-release.hnydsX3B`（覆盖 `/opt/no996-backend/bin` 后重启） |
| 门户 | `/opt/no996ai-portal/dist.prev`（上一版静态文件） |
| 封面 | 旧图仍在存储里（content-addressed，不覆盖），把 `cover_url` 改回旧 sha 即可 |
| 插件 npm | `npm dist-tag add @newbiecheng/dsh-no996-editor@<旧版本> latest` |

回滚顺序建议：先回滚二进制（恢复下载不要求登录），再回滚数据，最后回滚门户；每一步都先跑 `/health/ready`。

## 4. 需要人工确认的两件事

1. **npm 生效**：0.26.4 / 0.26.5 提交后进入 npm 审核队列，`npm view @newbiecheng/dsh-no996-editor version` 仍是 0.25.6。按维护者要求只发布不重推，需等它自己生效后核对 `dist-tags.latest`。
2. **桌面 GUI 验收**：市场卡片/列表、下载入队、导入时间轴这些只能在原桌面 GUI 用临时项目验。今晚完成的是源码、构建、生产部署与接口级验证；界面真机验收未做，如实标注为**未验收**。

## 5. 已知不足

- 96 条模板的封面是排版封面（渐变 + 标题），不是真实画面；这些模板需要宿主喂数据才渲染，无法重截，只能生成。生成规则与清单见门户仓库 `docs/模板市场展示优化方案.md`。
- 插件市场列表视图已构建通过但未发 npm（等 0.26.4 生效后随 0.26.5 一起发）。
- 下载限流是进程内固定窗口，单实例有效；多实例部署要换共享存储。
