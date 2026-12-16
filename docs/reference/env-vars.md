<!-- doc
id: reference-env-vars
reader: 部署者、排查问题的人
fact-source: src/*.mjs、index.js 里的 process.env 读取（scripts/gen-docs.mjs 生成）
checked: generated
rot-if: 新增/删除环境变量（重新生成即可）
-->

# 环境变量（自动生成）

> 生成命令：`npm run docs:gen`。共 **39** 个。表格只列"代码读了什么"，用途以 AGENTS.md §6 与各模块注释为准。

| 变量 | 读取次数 | 位置 |
|---|---|---|
| `DSH_HOME` | 18 | `src/audio/builtin-bgm.mjs`、`src/auth/login-remember.mjs`、`src/auth/workbench-auth.mjs`、`src/editing-runtime/smoke-session-isolation.mjs`、`src/host/diagnostic-log.mjs`、`src/host/film-mode-store.mjs`、`src/host/preferences.mjs`、`src/studio/studio-controller.mjs`、`src/studio/studio-controller/routes/assets.mjs`、`src/tools/tool-installer.mjs` |
| `NO996_BRAND_OVERRIDE` | 1 | `src/ui/brand.mjs` |
| `NO996_EDITING_FEDERATED_MODELS` | 1 | `index.js` |
| `NO996_EDITING_MODEL_BROKER_URL` | 2 | `index.js` |
| `NO996_EDITING_MODEL_TOKEN` | 2 | `index.js` |
| `NO996_EDITING_RUNTIME_IDLE_MS` | 1 | `src/editing-runtime/pool.mjs` |
| `NO996_EDITING_RUNTIME_MAX_WORKERS` | 1 | `src/editing-runtime/pool.mjs` |
| `NO996_EDITING_RUNTIME_MODEL` | 1 | `index.js` |
| `NO996_EDITING_RUNTIME_MODEL_PROVIDER` | 1 | `index.js` |
| `NO996_EDITING_RUNTIME_ROOT` | 1 | `src/editing-runtime/pool.mjs` |
| `NO996_EDITING_RUNTIME_WORKER_KEY` | 1 | `index.js` |
| `NO996_EDITING_WORKER` | 2 | `src/studio/studio-controller.mjs` |
| `NO996_EMBEDDED_STUDIO` | 2 | `index.js` |
| `NO996_NO_AUTO_VISION_DOWNLOAD` | 4 | `index.js`、`src/studio/studio-runtime.mjs` |
| `NO996_OPENFILM_ALLOW_GUEST` | 1 | `src/studio/studio-controller.mjs` |
| `NO996_OPENFILM_CLI` | 1 | `src/tools/cli-tool.mjs` |
| `NO996_OPENFILM_DEBUG_EDITOR` | 2 | `src/studio/studio-controller.mjs` |
| `NO996_OPENFILM_DEBUG_PORT` | 5 | `src/dev/dev-browser-portal.mjs`、`src/studio/desktop-loopback.mjs`、`src/studio/studio-controller.mjs`、`src/studio/studio-debug-redirect.mjs`、`src/studio/studio-debug.mjs` |
| `NO996_OPENFILM_DEV` | 5 | `index.js`、`src/auth/workbench-auth.mjs`、`src/studio/studio-controller.mjs` |
| `NO996_OPENFILM_DEV_HMR` | 3 | `src/studio/studio-controller.mjs` |
| `NO996_OPENFILM_DSH_CHAT` | 1 | `index.js` |
| `NO996_OPENFILM_EDITING_RUNTIME` | 1 | `index.js` |
| `NO996_OPENFILM_EDITOR_PORT` | 2 | `src/studio/studio-controller.mjs`、`src/studio/studio-proxy.mjs` |
| `NO996_OPENFILM_LOG_RETENTION_DAYS` | 1 | `src/host/diagnostic-log.mjs` |
| `NO996_OPENFILM_OPEN_BROWSER` | 3 | `src/studio/studio-controller.mjs` |
| `NO996_OPENFILM_STYLE_LAB` | 2 | `src/studio/studio-controller.mjs`、`src/studio/studio-proxy.mjs` |
| `NO996_STUDIO_CLI_GUARD` | 1 | `src/studio/studio-controller.mjs` |
| `NO996_STUDIO_CLI_GUARD_PORT` | 1 | `src/studio/studio-controller.mjs` |
| `NO996_STUDIO_PREFS` | 1 | `src/studio/studio-prefs.mjs` |
| `NO996_VISION_MODELS_DIR` | 2 | `src/studio/studio-runtime.mjs` |
| `NO996_WORKBENCH_BASE_URL` | 1 | `src/auth/workbench-auth.mjs` |
| `NODE_ENV` | 1 | `index.js` |
| `OPENFILM_BUILT_IN_LIBRARY` | 1 | `src/film/library-presets.mjs` |
| `OPENFILM_HOME` | 1 | `src/studio/studio-controller/routes/diag-logs.mjs` |
| `OPENFILM_LIBRARY_URL` | 1 | `src/studio/studio-runtime.mjs` |
| `OPENFILM_NO_BROWSER` | 4 | `index.js`、`src/studio/studio-controller.mjs`、`src/studio/studio-runtime.mjs` |
| `OPENFILM_NO_STATS` | 2 | `src/studio/studio-runtime.mjs` |
| `OPENFILM_NO_UPDATE_CHECK` | 2 | `src/studio/studio-runtime.mjs` |
| `PLAYWRIGHT_BROWSERS_PATH` | 2 | `src/host/chromium-setup.mjs` |

