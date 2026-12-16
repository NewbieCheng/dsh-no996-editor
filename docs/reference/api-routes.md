<!-- doc
id: reference-api-routes
reader: 写/审路由的人
fact-source: src/*.mjs、index.js 里的 path 注册（scripts/gen-docs.mjs 生成）
checked: generated
rot-if: 新增或删除任何 /api 路由（重新生成即可）
-->

# HTTP 路由（自动生成）

> 生成命令：`npm run docs:gen`。共 **33** 条。**不要手改**——改了也会被 `--check` 判为过期。
> 方法列来自 handler 里的 `request.method` 判断，可能不完整；镜像路由（如代理）不在此表。

## /api/no996-openfilm/

| 方法 | 路径 | 类型 | 处理位置 |
|---|---|---|---|
| GET | `/api/no996-openfilm/agent-extensions` | exact | `src/studio/studio-controller/routes/agent-extensions.mjs:6` |
| POST | `/api/no996-openfilm/archive` | exact | `src/project/archive-bridge.mjs:17` |
| POST | `/api/no996-openfilm/asr` | exact | `src/studio/studio-controller/routes/system.mjs:10` |
| GET/HEAD | `/api/no996-openfilm/attachment` | exact | `src/studio/studio-controller/routes/assets.mjs:17` |
| POST | `/api/no996-openfilm/auth` | exact | `src/auth/auth-bridge.mjs:104` |
| POST | `/api/no996-openfilm/bootstrap` | exact | `src/studio/studio-controller/routes/bootstrap.mjs:23` |
| POST | `/api/no996-openfilm/brand` | exact | `src/studio/studio-controller/routes/brand.mjs:36` |
| POST | `/api/no996-openfilm/client-diag` | exact | `src/studio/studio-controller/routes/diag-logs.mjs:213` |
| POST | `/api/no996-openfilm/client-log` | exact | `src/studio/studio-controller/routes/diagnostics.mjs:12` |
| GET/POST | `/api/no996-openfilm/creation-capabilities` | exact | `src/studio/studio-controller/routes/capabilities.mjs:6` |
| GET/POST | `/api/no996-openfilm/creation-library` | exact | `src/studio/studio-controller/routes/creation-library.mjs:7` |
| POST | `/api/no996-openfilm/debug-url` | exact | `src/studio/studio-controller/routes/debug-url.mjs:24` |
| POST | `/api/no996-openfilm/diagnose` | exact | `src/studio/studio-controller/routes/diagnose.mjs:43` |
| POST | `/api/no996-openfilm/drag-probe` | exact | `src/studio/studio-controller/routes/diagnostics.mjs:48` |
| POST | `/api/no996-openfilm/editing-archive` | exact | `src/studio/studio-controller/routes/editing.mjs:342` |
| POST | `/api/no996-openfilm/editing-archive-all` | exact | `src/studio/studio-controller/routes/editing.mjs:448` |
| POST | `/api/no996-openfilm/editing-archive-batch` | exact | `src/studio/studio-controller/routes/editing.mjs:322` |
| POST | `/api/no996-openfilm/editing-delete-project` | exact | `src/studio/studio-controller/routes/editing.mjs:373` |
| POST | `/api/no996-openfilm/editing-prefs` | exact | `src/studio/studio-controller/routes/editing.mjs:229` |
| POST | `/api/no996-openfilm/editing-recovery` | exact | `src/studio/studio-controller/routes/editing.mjs:304` |
| POST | `/api/no996-openfilm/editing-session-action` | exact | `src/studio/studio-controller/routes/editing.mjs:415` |
| POST | `/api/no996-openfilm/editing-session-target` | exact | `src/studio/studio-controller/routes/editing.mjs:184` |
| GET | `/api/no996-openfilm/editing-sessions` | exact | `src/studio/studio-controller/routes/editing.mjs:46` |
| GET | `/api/no996-openfilm/environment` | exact | `src/studio/studio-controller/routes/environment.mjs:49` |
| POST | `/api/no996-openfilm/film-mode` | exact | `src/studio/studio-controller/routes/film-mode.mjs:59` |
| POST | `/api/no996-openfilm/logs` | exact | `src/studio/studio-controller/routes/diag-logs.mjs:186` |
| GET/POST | `/api/no996-openfilm/models` | exact | `src/studio/studio-controller.mjs:1935` |
| POST | `/api/no996-openfilm/perf` | exact | `src/studio/studio-controller/routes/perf.mjs:19` |
| POST | `/api/no996-openfilm/renew-session` | exact | `src/studio/studio-controller/routes/bootstrap.mjs:80` |
| GET/POST | `/api/no996-openfilm/restart-backend` | exact | `src/studio/studio-controller.mjs:1906` |
| POST | `/api/no996-openfilm/system/check` | exact | `src/studio/studio-controller/routes/system.mjs:76` |
| POST | `/api/no996-openfilm/system/install` | exact | `src/studio/studio-controller/routes/system.mjs:88` |
| POST | `/api/no996-openfilm/templates` | exact | `src/film/template-bridge.mjs:9` |

