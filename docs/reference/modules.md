<!-- doc
id: reference-modules
reader: 接手代码的人、reviewer
fact-source: src/*.mjs、index.js 的文件与 export 扫描（scripts/gen-docs.mjs 生成）
checked: generated
rot-if: 新增/删除模块或测试（重新生成即可）
-->

# 模块清单（自动生成）

> 生成命令：`npm run docs:gen`。280 个模块、50669 行。
> 没有测试直接 import 的模块：22 个（待补清单，不是失败项）；另有 1 个已登记排除。
> "测试"列 = 直接 import 该模块的测试文件，来自 `tests/**` 的实际 import 语句，不做名字猜测。
> 排除项写在 `scripts/test-exclusions.json`，每条必须带理由。

| 模块 | 行数 | 导出 | 同名测试 |
|---|---|---|---|
| `src/studio/studio-controller.mjs` | 2450 | createStudioController | 读源码：`declaration-order.test.mjs`、`dictation-wiring.test.mjs`、`film-mode.test.mjs`、`route-registration-order.test.mjs`、`settings-section.test.mjs`、`shell-plugin-api-wiring.test.mjs`、`shell-routes.test.mjs`、`sidebar-untouched.test.mjs`、`system-routes.test.mjs`、`tool-exposure.test.mjs` |
| `src/native/dsh-native-agent-service.mjs` | 1966 | createDshNativeAgentService | `collab-stage1-integration.test.mjs`、`diag-logs-route.test.mjs`、`dsh-native-agent-service.test.mjs`、`native-child-session.test.mjs`、`native-session-v2.test.mjs`、`pinned-tool-mask-integration.test.mjs`、`work-mode.test.mjs` |
| `src/studio/studio-proxy.mjs` | 1716 | startStudioProxy | `collab-m2-canvas-pause.test.mjs`、`dev-hmr-proxy.test.mjs`、`diag-logs-route.test.mjs`、`editing-runtime-upstream.test.mjs`、`editor-fullscreen.test.mjs`、`host-diagnostics.test.mjs`、`proxy-error-sanitize.test.mjs`、`session-renewal.test.mjs`、`studio-proxy-files.test.mjs`、`studio-proxy-film-viewer.test.mjs`、`theme-injection.test.mjs` |
| `src/ui/sidebar-editing.mjs` | 1440 | EDITING_LABEL, installWorkspaceSwitch | `sidebar-editing-rows.test.mjs` |
| `src/official/official-facade.mjs` | 993 | officialFacadeSource | `facade-conversations.test.mjs`、`facade-page.test.mjs`、`native-session-stability.test.mjs`、`official-attachment.test.mjs`、`official-facade-events.test.mjs`、`workbench-handoff-stability.test.mjs` |
| `src/batch/service.mjs` | 853 | MAX_IN_FLIGHT, createBatchService, workConversation | `batch-read-derives-state.test.mjs`、`batch-service.test.mjs`、`collab-m1-ui.test.mjs`、`collab-m2-batch-team.test.mjs`、`collab-p1-batch-fixes.test.mjs`、`collab-s02-s03-integration.test.mjs`、`collab-stage1-integration.test.mjs`、`work-preview.test.mjs` |
| `src/vision/vision-pack.mjs` | 781 | MAX_TARBALL_DOWNLOAD_BYTES, MAX_UNPACKED_BYTES, VISION_CN_MIRROR_TARBALL_URL, VISION_MANIFEST_DIGEST, VISION_OFFICIAL_TARBALL_URL, VISION_PACK_ID… | `model-catalog-ledger.test.mjs`、`pack-split-verify.test.mjs`、`vision-pack.test.mjs` |
| `src/native/no996-llm-provider.mjs` | 658 | createNo996LlmAdapter, registerNo996LlmProvider | `no996-auto-regression.test.mjs`、`no996-llm-provider.test.mjs` |
| `src/editing-runtime/model-broker.mjs` | 654 | anthropicRequestToLlm, createEditingModelBroker, editingModelKey | `editing-runtime-model-broker.test.mjs`、`editing-runtime-workspaces.test.mjs` |
| `src/ui/settings-section.mjs` | 612 | NO996_SETTINGS_CSS, backgroundForResident, createNo996SettingsSection, injectSettingsCss | `settings-section.test.mjs` |
| `src/host/model-catalog-service.mjs` | 587 | createModelCatalogService | `model-catalog-ledger.test.mjs` |
| `src/studio/studio-panel.mjs` | 587 | createStudioPanel, templateProjectUrl | `panel-capture-bridge.test.mjs`、`panel-session-renewal.test.mjs`、`template-bridge.test.mjs`、`template-panel.test.mjs` |
| `src/audio/rhythm-analyzer.mjs` | 576 | DEFAULT_SAMPLE_RATE, MAX_ANALYSIS_SECONDS, analyzeAudioSamples, extractMonoFloat32, fftRadix2, hashFileSha256… | `rhythm-analyzer.test.mjs`、`spoken-bgm.test.mjs` |
| `src/batch/batch-document.mjs` | 498 | BATCH_SCHEMA_VERSION, DELIVERY_POLICIES, WORK_STATES, applyWorkChange, createBatchDocument, findWork… | `batch-document.test.mjs`、`batch-read-derives-state.test.mjs`、`batch-settle-work.test.mjs`、`batch-store.test.mjs`、`collab-m1-ui.test.mjs`、`collab-p1-batch-fixes.test.mjs`、`collab-stage1-integration.test.mjs`、`work-preview.test.mjs` |
| `src/tools/clip-tool.mjs` | 488 | MAX_CLIP_BYTES, MAX_CLIP_OPERATIONS, createClipTool, filmIdentity | `clip-tool.test.mjs`、`editable-deliverable.test.mjs`、`tool-schema.test.mjs` |
| `src/native/mode-service.mjs` | 486 | createModeService | `film-runtime-plan.test.mjs` |
| `src/studio/studio-entry.js` | 485 | — | 读源码：`batch-panel.test.mjs`、`embedded-sidebar.test.mjs`、`panel-keepalive.test.mjs`、`settings-section.test.mjs`、`shell-extras.test.mjs`、`sidebar-brand.test.mjs`、`sidebar-untouched.test.mjs`、`studio-status-views.test.mjs`、`template-panel.test.mjs` |
| `src/auth/workbench-auth.mjs` | 475 | DEFAULT_WORKBENCH_BASE_URL, createWorkbenchAuth, parseAuthActionBody | `dev-mode.test.mjs`、`workbench-auth-jwt-session.test.mjs`、`workbench-auth.test.mjs` |
| `src/studio/studio-controller/routes/editing.mjs` | 474 | createEditingRoutes | `collab-s01-editing-sessions.test.mjs`、`editing-routes.test.mjs` |
| `src/studio/template-recipe-rpc.mjs` | 390 | RECIPE_RPC_CHANNELS, createTemplateRecipeRpc | `template-recipe-rpc.test.mjs` |
| `src/audio/sfx-synth.mjs` | 385 | SFX_CATALOG, SFX_KINDS, SFX_SAMPLE_RATE, encodeWav16Stereo, packCuesToLanes, renderSfxStem… | `sfx-synth.test.mjs` |
| `src/tools/film-tool-catalog.mjs` | 381 | FILM_TOOL_CATALOG, TOOL_GROUPS, catalogEntryOf, catalogNames | `film-runtime-plan.test.mjs` |
| `src/asr/transcribe-service.mjs` | 379 | CACHE_VERSION, RUNNER_VERSION, createTranscribeService, fingerprint | `asr-routing-dictation.test.mjs` |
| `src/media/no996-studio-bridge.mjs` | 378 | VOICE_BRIDGE, createNo996StudioBridge | `no996-studio-bridge.test.mjs` |
| `src/host/preferences.mjs` | 366 | balanceCachePatch, balanceFromPrefs, clearBalanceCachePatch, createPreferencesStore, onboardingCopy, productMeta | `asr-routing-dictation.test.mjs`、`preferences-custom.test.mjs`、`preferences.test.mjs`、`search-routing.test.mjs`、`template-recipe-rpc.test.mjs` |
| `src/editing-runtime/worker.mjs` | 359 | createEditingRuntimeWorker | `editing-runtime-model-broker.test.mjs`、`editing-runtime-pool.test.mjs`、`editing-runtime-upstream.test.mjs`、`editing-runtime-worker.test.mjs`、`editing-runtime-workspaces.test.mjs` |
| `src/dev/dev-browser-portal.mjs` | 356 | startDevBrowserPortal | `dev-browser-portal.test.mjs` |
| `src/film/template-recipe.mjs` | 356 | RECIPE_ASSET_BYTES, RECIPE_FILE, RECIPE_SOURCE_FILES, RECIPE_SOURCE_LIMITS, RECIPE_SOURCE_ROOT, RECIPE_VERSION… | `local-template-store.test.mjs`、`motion-import.test.mjs`、`motion-recipe.test.mjs`、`template-analysis.test.mjs`、`template-recipe.test.mjs` |
| `src/host/diagnostic-log.mjs` | 352 | DEFAULT_MAX_DAY_BYTES, DEFAULT_MAX_TOTAL_BYTES, DEFAULT_RETENTION_DAYS, MAX_RETENTION_DAYS, MIN_RETENTION_DAYS, clampRetentionDays… | `diag-logs-route.test.mjs`、`diagnostic-log.test.mjs` |
| `src/voice/voice-bridge.mjs` | 351 | VOICE_BRIDGE, createVoiceBridge, installVoiceBridgeGlobal | `voice-bridge.test.mjs` |
| `src/editing-runtime/upstream.mjs` | 305 | createEditingWorkerUpstream | `editing-runtime-pool.test.mjs`、`editing-runtime-upstream.test.mjs` |
| `src/tools/tool-installer.mjs` | 296 | TOOL_SOURCES, createToolInstaller, readTarMember | `tool-installer.test.mjs` |
| `src/collaboration/team-port.mjs` | 293 | BUSINESS_WORK_STATUSES, NATIVE_TASK_STATUSES, createTeamPort, mapTaskAndWorkToBusinessStatus | `collab-m2-batch-team.test.mjs`、`collab-m2-team-port.test.mjs` |
| `src/film/editable-check.mjs` | 290 | checkEditableDeliverable, inspectPageEditableLayers, mergeLayerOverride, parseFilmClips | `editable-deliverable.test.mjs`、`motion-style-editable-layouts.test.mjs`、`paper-editable-layouts.test.mjs`、`popup-book-template.test.mjs`、`spoken-project.test.mjs`、`vibe-editable-opening.test.mjs` |
| `src/studio/studio-runtime.mjs` | 282 | OPENFILM_KERNEL_VERSION, OPENFILM_VERSION, createStudioRuntime, installedAfterStart, loadPinnedStudio, studioPackageFiles | `studio-runtime.test.mjs` |
| `src/native/session/history.mjs` | 277 | classifyToolActivity, eventsOf, outcomeOf, projectHistory, requestOutcome, rpcIdOf | `chat-output-replay.test.mjs`、`collab-stage1-integration.test.mjs`、`native-session-stability.test.mjs`、`native-session-v2.test.mjs`、`session-ux-tool-display.test.mjs` |
| `src/host/url-assets.mjs` | 273 | assertSafePublicUrl, fetchWebImageBytes, inspectWebImages, isBlockedIp | `assets-url.test.mjs` |
| `src/native/search-routing.mjs` | 273 | createWorkbenchSearchRouter | `search-routing.test.mjs` |
| `src/official/official-chat-store.mjs` | 272 | OFFICIAL_CHAT_DOMAIN, OFFICIAL_CHAT_MAX_BYTES, openOfficialChatStore | `official-chat-store-delete.test.mjs` |
| `src/film/library-presets.mjs` | 271 | buildGradeFilterCss, configureOfflineLibrary, findLibraryItem, inspectLibraryItem, loadBuiltInLibraryModule, mergeFadeOverride… | `library-inspect.test.mjs` |
| `src/ui/settings/css.mjs` | 264 | NO996_SETTINGS_CSS | **无** |
| `src/native/mode-policy.mjs` | 263 | EFFECTIVE_PHASES, FILM_PRESET, MODE_CHOICES, MODE_CHOICE_META, MODE_ORDER, MODE_PROTOCOL_VERSION… | `collab-m2-batch-team.test.mjs`、`film-runtime-plan.test.mjs`、`session-ux-tool-display.test.mjs` |
| `src/official/official-chat-rpc.mjs` | 259 | createOfficialChatRpc | `collab-m1-ui.test.mjs`、`collab-m2-batch-team.test.mjs`、`collab-m2-team-port.test.mjs`、`collab-p0-contract.test.mjs`、`collab-stage1-integration.test.mjs`、`diag-logs-route.test.mjs`、`native-session-v2.test.mjs`、`official-chat-rpc.test.mjs`、`starter-prompts.test.mjs` |
| `src/tools/library-tool.mjs` | 259 | LIBRARY_KINDS, createLibraryTool | `library-inspect.test.mjs`、`library-transition.test.mjs`、`studio-tools.test.mjs`、`template-discovery.test.mjs`、`template-prompts.test.mjs`、`tool-schema.test.mjs` |
| `src/ui/film-mode-control.mjs` | 258 | createFilmModeControl, installFilmModeStyle | `collab-f01-session-isolation.test.mjs` |
| `src/dev/dev-hmr-proxy.mjs` | 256 | createDevHmrHooks, isViteUiPath, parseLoopbackViteOrigin | `dev-browser-portal.test.mjs`、`dev-hmr-proxy.test.mjs` |
| `src/editing-runtime/smoke-session-isolation.mjs` | 256 | runEditingSessionIsolationSmoke | `editing-runtime-session-isolation.test.mjs` |
| `src/native/skill-catalog.mjs` | 256 | MAX_SELECTED_SKILLS, MAX_SINGLE_SKILL_CHARS, MAX_TOTAL_SKILL_CHARS, createSkillCatalog | `film-runtime-plan.test.mjs` |
| `src/editing-runtime/editing-workspaces.mjs` | 255 | createEditingWorkspaceCatalog, editingWorkspacePathKey | `editing-runtime-workspaces.test.mjs` |
| `src/project/work-preview.mjs` | 254 | resolveWorkPreview | `collab-m1-ui.test.mjs`、`collab-s02-s03-integration.test.mjs`、`collab-stage1-integration.test.mjs`、`work-preview.test.mjs` |
| `src/film/recipe-html.mjs` | 251 | sanitizeRecipeCss, sanitizeRecipeScene, validateRecipeScene | `motion-import.test.mjs`、`template-recipe.test.mjs` |
| `src/audio/audio-ops.mjs` | 247 | buildDuckingVolumeExpr, deriveActiveSegments, extractProjectAudio, mergeSpeechRanges, parseSilenceDetect, parseVolumeDetect… | `audio-tool.test.mjs` |
| `src/studio/studio-controller/routes/diag-logs.mjs` | 246 | createDiagLogsController, formatDiagnosticMarkdown | `diag-logs-route.test.mjs`、`host-diagnostics.test.mjs` |
| `src/film/storyboard.mjs` | 239 | GROWTH_TYPES, KINDS, MOTIONS, STORYBOARD_FILE, VERSION, normalizeStoryboard… | `storyboard.test.mjs` |
| `src/ui/settings/kit.mjs` | 236 | createSettingsKit | **无** |
| `src/audio/builtin-bgm.mjs` | 234 | BUILTIN_BGM_CATALOG, getBuiltinBgmSpec, globalBgmCachePath, installBuiltinBgmToProject, loadBuiltinRhythm, resolveBuiltinBgmFile… | `audio-tool.test.mjs`、`spoken-bgm.test.mjs` |
| `src/editing-runtime/route-bridge.mjs` | 234 | createEditingWorkerStudioBridge | `editing-runtime-model-broker.test.mjs`、`editing-runtime-pool.test.mjs`、`editing-runtime-project-import.test.mjs`、`editing-runtime-route-bridge.test.mjs`、`editing-runtime-upstream.test.mjs`、`editing-runtime-workspaces.test.mjs` |
| `src/editing-runtime/worker-model-provider.mjs` | 231 | EDITING_FEDERATED_PROVIDER, createEditingFederatedAdapter, llmRequestToAnthropic, registerEditingFederatedModelProvider | `editing-runtime-model-broker.test.mjs` |
| `src/official/official-templates.mjs` | 228 | blankFilmHtml, createBlankOfficialProject, finishTemplateCreation, installTemplate, listTemplates | `official-templates.test.mjs`、`popup-book-template.test.mjs`、`project-brand.test.mjs`、`template-discovery.test.mjs`、`template-registration.test.mjs` |
| `src/editing-runtime/pool.mjs` | 225 | createEditingRuntimePool | `editing-runtime-pool.test.mjs`、`editing-runtime-project-import.test.mjs` |
| `src/host/film-trace.mjs` | 225 | CHAT_DIAG_EVENTS, FILM_TRACE_EVENTS, TOOL_MODE_DIAG_EVENTS, WORKBENCH_DIAG_EVENTS, createFilmTrace, newTraceId… | `film-runtime-plan.test.mjs`、`native-session-stability.test.mjs`、`session-ux-tool-display.test.mjs`、`workbench-handoff-stability.test.mjs` |
| `src/tools/export-tool.mjs` | 225 | blockedBy, createExportDeliveryTracker, createExportTool, exportAsk, exportConfirmationTitle | `collab-m2-chat-regression.test.mjs`、`collab-s02-s03-integration.test.mjs`、`export-cli-tool.test.mjs`、`export-tool.test.mjs`、`tool-schema.test.mjs` |
| `src/native/dsh-event-map.mjs` | 224 | convertToolContent, createLiveActivityTracker, mapToolCallForUi, parseToolArgs, planEntriesFromTool, summarizeActivityRun | `collab-p0-contract.test.mjs` |
| `src/tools/kit-tool.mjs` | 220 | RUNTIME_KITS, createKitTool | `kit-tool.test.mjs`、`tool-schema.test.mjs` |
| `src/tools/vision-tool.mjs` | 220 | createVisionTools, extractVisionFrame | `tool-schema.test.mjs`、`vision-auth-intent.test.mjs`、`vision-tool.test.mjs` |
| `src/studio/frame-capture.mjs` | 218 | createFrameCaptureHost | `frame-capture.test.mjs` |
| `src/tools/batch-tool.mjs` | 213 | createBatchTool | `batch-tool.test.mjs`、`collab-m2-batch-team.test.mjs`、`collab-p1-batch-fixes.test.mjs`、`film-runtime-plan.test.mjs` |
| `src/ui/host-diagnostics.mjs` | 213 | createDiagnosticsStore, createHostDiagnostics, fetchHostDiagnostics, installHostDiagnosticsStyle | `host-diagnostics.test.mjs` |
| `src/tools/sfx-tool.mjs` | 212 | createSfxTool | `sfx-synth.test.mjs`、`tool-schema.test.mjs` |
| `src/ui/brand.mjs` | 207 | BRAND_OVERRIDE_PATH, EDITABLE_BRAND_COLORS, EDITABLE_BRAND_FIELDS, brandCssVars, brandEditPatch, brandOverridden… | `brand.test.mjs` |
| `src/tools/audio-tool.mjs` | 206 | createAudioTool | `audio-tool.test.mjs` |
| `src/ui/creation-library-controls.mjs` | 205 | createCreationLibraryControls | 读源码：`settings-section.test.mjs` |
| `src/tools/library-search.mjs` | 200 | AGENT_VERBS, loadBuiltInSearch, searchBuiltInLibrary, searchBuiltInTemplates | `library-search.test.mjs` |
| `src/tools/cli-tool.mjs` | 198 | cliArguments, createCliTool, resolveCli | `export-cli-tool.test.mjs`、`tool-schema.test.mjs` |
| `src/ui/client-entry.js` | 197 | — | 排除：浏览器端打包入口；运行时界面行为需要客户端集成或真机验收 |
| `src/editing-runtime/editing-assets.mjs` | 196 | createEditingAssetIndex, kindOf, renderAssetContext, scanProjectFiles, summarizeAssets | `editing-runtime-workspaces.test.mjs` |
| `src/asr/asr-models.mjs` | 192 | SENSE_VOICE, ensureModels, libraryCacheRoot, modelState, modelsRoot, senseVoiceDir… | `asr-models.test.mjs`、`model-catalog-ledger.test.mjs` |
| `src/tools/transcribe-tool.mjs` | 192 | createTranscribeTool | `transcribe-tool.test.mjs` |
| `src/project/work-tree.mjs` | 190 | buildWorkTree | `work-tree.test.mjs` |
| `src/film/script-doc.mjs` | 189 | SCRIPT_DIR, SCRIPT_MAX_BYTES, SCRIPT_MAX_SHOTS, SCRIPT_SCHEMA_VERSION, isProjectRelativeMedia, isScriptPath… | `script-doc.test.mjs` |
| `src/project/project-files.mjs` | 188 | PROJECT_ID, createProjectFiles, openCommand, projectFileError, projectFilePath, relativeProjectPath | `export-recovery.test.mjs`、`project-files.test.mjs` |
| `src/studio/studio-navigation.mjs` | 187 | installStudioNavigation | `studio-navigation.test.mjs` |
| `src/film/script-plan.mjs` | 186 | planFromTranscript, sentencesFromSegments, shotsFromScript, storyboardFromPlan, subtitlesFromScript, toSrt… | `storyboard.test.mjs` |
| `src/host/fallback-prompt.mjs` | 186 | buildFallbackPayload, createFallbackPrompt | `fallback-prompt.test.mjs` |
| `src/native/step-policy.mjs` | 185 | authorizeAction, decide, summarizeCatalogForMode | `film-intent.test.mjs`、`film-runtime-plan.test.mjs` |
| `src/film/template-analysis.mjs` | 181 | ANALYSIS_LIMITS, checkVideoLimits, normalizeDraft, slotsOfRecipe, suggestFromRecipe, suggestFromVideo | `template-analysis.test.mjs` |
| `src/batch/subagent-dispatch.mjs` | 180 | DISPATCH_CODES, FILM_CHILD_PRESET, FILM_CHILD_PROVIDER, continueFilmChild, describeDispatchSupport, startFilmChild | `subagent-dispatch.test.mjs` |
| `src/film/project-brand.mjs` | 176 | BRAND_DISPLAYS, BRAND_FONTS, BRAND_FONT_IDS, BRAND_LOGO_LIMIT, BRAND_PLACEMENTS, brandFields… | `project-brand.test.mjs` |
| `src/project/editing-prefs.mjs` | 171 | createEditingPrefs | `collab-m1-ui.test.mjs`、`collab-stage1-integration.test.mjs`、`editing-prefs.test.mjs`、`editor-fullscreen.test.mjs`、`work-preview.test.mjs` |
| `src/native/no996-web-provider.mjs` | 169 | createNo996WebProviders, registerNo996WebProvider | `no996-web-provider.test.mjs` |
| `src/ui/batch-panel.mjs` | 169 | BATCH_STATE_LABELS, NO996_BATCH_CSS, createBatchPanel, installBatchPanelStyle, summarizeBatches, workDetail | `batch-panel.test.mjs` |
| `src/studio/studio-debug-redirect.mjs` | 168 | startLocalConsole | `studio-debug-redirect.test.mjs` |
| `src/tools/storyboard-tool.mjs` | 167 | createStoryboardTool | `storyboard.test.mjs` |
| `src/batch/studio-port.mjs` | 166 | createStudioBatchPort | `collab-m1-ui.test.mjs`、`collab-m2-batch-team.test.mjs`、`collab-s02-s03-integration.test.mjs`、`studio-port.test.mjs`、`work-preview.test.mjs` |
| `src/film/motion-package.mjs` | 165 | MOTION_LIMITS, motionFidelity, normalizeManifest, readMotionManifest, readMotionPackage, readMotionPackageEntries… | `motion-package.test.mjs` |
| `src/native/session/gateway.mjs` | 164 | addressOf, createSessionGateway | `collab-m1-ui.test.mjs`、`collab-m2-team-port.test.mjs`、`collab-s01-editing-sessions.test.mjs`、`collab-stage1-integration.test.mjs`、`native-session-v2.test.mjs`、`work-conversation.test.mjs` |
| `src/batch/batch-store.mjs` | 163 | BATCH_DOMAIN, BATCH_MAX_BYTES, openBatchStore | `batch-store.test.mjs`、`collab-m1-ui.test.mjs`、`collab-m2-batch-team.test.mjs`、`collab-s02-s03-integration.test.mjs`、`collab-stage1-integration.test.mjs`、`work-preview.test.mjs` |
| `src/studio/studio-debug.mjs` | 162 | redeemStudioSession, startStudioDebug | `studio-debug-theme.test.mjs` |
| `src/tools/frame-tool.mjs` | 162 | createFrameTool | `studio-tools.test.mjs`、`tool-schema.test.mjs` |
| `src/project/workspace-archive.mjs` | 161 | createArchiveWatcher | `workspace-archive.test.mjs` |
| `src/asr/asr-pipeline.mjs` | 156 | TRANSCRIBE_LIMITS, assembleTranscript, createTranscribePipeline | `asr-pipeline.test.mjs` |
| `src/voice/no996-voice-settings.mjs` | 155 | __testing, createNo996VoiceSettings | `no996-voice-settings.test.mjs` |
| `src/native/dsh-session-store.mjs` | 154 | createDshSessionStore | `collab-m1-ui.test.mjs`、`collab-stage1-integration.test.mjs`、`dsh-native-agent-service.test.mjs`、`dsh-session-store-selection.test.mjs`、`native-child-session.test.mjs`、`native-recovery.test.mjs`、`native-session-v2.test.mjs`、`pinned-tool-mask-integration.test.mjs`、`work-conversation.test.mjs`、`work-mode.test.mjs` |
| `src/studio/register-film-tools.mjs` | 154 | createFilmToolRegistrar | `collab-m2-chat-regression.test.mjs` |
| `src/tools/vision-browser.mjs` | 153 | withVisionBrowser | **无** |
| `src/studio/studio-controller/routes/environment.mjs` | 150 | createEnvironmentRoute | `environment-route.test.mjs` |
| `src/tools/assets-tool.mjs` | 150 | createAssetsTool, flattenFiles | `assets-tool.test.mjs`、`assets-url.test.mjs`、`tool-schema.test.mjs` |
| `index.js` | 149 | apply, inject | `collab-p0-contract.test.mjs` |
| `src/studio/studio-cli-guard.mjs` | 148 | DEFAULT_STUDIO_PORT, createStudioCliGuard, homeDigest, installedVersion, studioHome | `studio-cli-guard.test.mjs` |
| `src/auth/auth-bridge.mjs` | 146 | dispatchAuthAction, registerAuthBridge | `workbench-auth.test.mjs` |
| `src/studio/studio-controller/routes/batch.mjs` | 146 | createBatchRoutes | `batch-routes.test.mjs`、`collab-stage1-integration.test.mjs` |
| `src/studio/studio-controller/routes/film-mode.mjs` | 145 | createFilmModeRoutes | `film-mode-route.test.mjs` |
| `src/tools/film-tool.mjs` | 145 | createFilmTool, exportReadiness, summarizeFilm | `film-tool-studio-note.test.mjs`、`studio-tools.test.mjs`、`tool-schema.test.mjs` |
| `src/film/spoken-blueprint.mjs` | 142 | MAX_SPOKEN_BEATS, MAX_SPOKEN_COPY, MAX_SPOKEN_SENTENCES, addMeasuredAccents, buildSpokenBlueprint, planSpokenCopy… | `spoken-bgm.test.mjs`、`spoken-blueprint.test.mjs`、`spoken-project.test.mjs` |
| `src/film/timeline-operations.mjs` | 142 | TimelineEditError, applyTimelineOperations | `timeline-operations.test.mjs` |
| `src/asr/asr-audio.mjs` | 140 | TARGET, extractPcm, parseProbeOutput, probeMedia, resolveFfmpeg, runFfmpeg | `asr-audio.test.mjs`、`asr-media.test.mjs` |
| `src/official/local-template-store.mjs` | 140 | createLocalTemplateStore | `local-template-store.test.mjs`、`template-recipe-rpc.test.mjs` |
| `src/tools/rhythm-tool.mjs` | 140 | createRhythmTool, formatRhythmSummary | `rhythm-analyzer.test.mjs`、`tool-schema.test.mjs` |
| `src/ui/settings/select.mjs` | 138 | createSelectControls | `settings-section.test.mjs` |
| `src/dev/index.mjs` | 137 | createDevExtensions, devFlags | `dev-browser-portal.test.mjs` |
| `src/host/component-updates.mjs` | 135 | COMPONENT_CHECK_INTERVAL, createComponentUpdates | `component-updates.test.mjs` |
| `src/project/work-tree-loader.mjs` | 132 | createProjectWorkTreeLoader | `collab-m1-ui.test.mjs`、`collab-stage1-integration.test.mjs`、`work-preview.test.mjs` |
| `src/host/film-mode-store.mjs` | 130 | FILM_MODE_FILE, createFilmModeStore, defaultFilmModePath | `film-mode-route.test.mjs`、`film-mode.test.mjs` |
| `src/editing-runtime/project-import.mjs` | 128 | desktopLibrary, importProjects | `editing-runtime-model-broker.test.mjs`、`editing-runtime-project-import.test.mjs`、`editing-runtime-workspaces.test.mjs` |
| `src/studio/studio-controller/routes/diagnose.mjs` | 128 | createDiagnoseRoute | `diagnose-route.test.mjs` |
| `src/studio/studio-proxy/upstream.mjs` | 128 | COMMAND_FAILURE, RESPONSE_HEADERS, SAFE_HEADERS, ancestorsFor, bindStudioListener, fail… | `plugin-surface.test.mjs`、`studio-listener.test.mjs` |
| `src/tools/fonts-tool.mjs` | 127 | buildFontStack, createFontsTool | `fonts-tool.test.mjs`、`tool-schema.test.mjs` |
| `src/auth/login-remember.mjs` | 124 | createLoginRememberStore | `login-remember.test.mjs` |
| `src/ui/editing-footer.mjs` | 124 | createEditingFooter, installEditingFooterStyle | **无** |
| `src/asr/asr-wav.mjs` | 123 | openWav, parseWavHeader | `asr-wav.test.mjs` |
| `src/film/motion-import/motiongit.mjs` | 120 | fromMotionGit, isProtectedMotionGit | **无** |
| `src/official/shell-static.mjs` | 120 | SHELL_PREFIX, mountShellRoutes, resolveShellAsset | `shell-routes.test.mjs`、`shell-static.test.mjs` |
| `src/ui/settings/login-dialog.mjs` | 120 | createLoginDialog | **无** |
| `src/asr/asr-silence.mjs` | 119 | createSilenceSegmenter, findSpeechRuns, percentile, rmsOf | `asr-silence.test.mjs` |
| `src/official/official-approvals.mjs` | 118 | createOfficialApprovals | `export-approval-bridge.test.mjs` |
| `src/studio/studio-status-views.mjs` | 118 | createStudioStatusViews | `studio-status-views.test.mjs` |
| `src/native/asr-choice.mjs` | 117 | createAsrChoiceResolver | `asr-routing-dictation.test.mjs` |
| `src/film/film-draft.mjs` | 116 | draftFilm | `draft-session.test.mjs`、`film-draft.test.mjs` |
| `src/host/download-sources.mjs` | 116 | BGM_SOURCES, MODEL_BASES, MODEL_REPO, TOOL_SOURCES, augmentPath, bgmSourceUrls… | `audio-tool.test.mjs`、`chromium-setup.test.mjs`、`download-sources.test.mjs` |
| `src/host/plugin-log.mjs` | 116 | createPluginLog, redact | `plugin-log.test.mjs` |
| `src/native/film-skill-provider.mjs` | 116 | registerFilmSkillProvider | `film-runtime-plan.test.mjs` |
| `src/studio/studio-http.mjs` | 116 | createStudioHttp | `collab-m1-ui.test.mjs`、`studio-http.test.mjs` |
| `src/batch/film-target.mjs` | 115 | PART_DIR, filmSources, generateOpaqueWorkId, rebaseForPart, rebaseSource, workFilmPath… | `collab-p1-batch-fixes.test.mjs`、`film-target.test.mjs` |
| `src/studio/runtime-preview.mjs` | 115 | LIVE_CHANNELS, createRuntimePreview, createRuntimePreviewTool | `runtime-preview.test.mjs` |
| `src/tools/get-tool.mjs` | 115 | createGetTool | `get-tool.test.mjs`、`studio-tools.test.mjs`、`tool-schema.test.mjs` |
| `src/dev/dev-live-sse.mjs` | 114 | createDevLiveSse | `dev-browser-portal.test.mjs` |
| `src/official/official-event-stream.mjs` | 113 | attachOfficialEventStream | `official-event-stream.test.mjs` |
| `src/voice/install-no996-provider.mjs` | 113 | installNo996Provider, openfilmPresent, preferNo996Defaults, preferNo996ForTts, resolveSharedHome | `no996-studio-bridge.test.mjs`、`voice-bridge.test.mjs` |
| `src/asr/asr-text.mjs` | 112 | countChars, formatTimecode, ribbonTimes, round3, splitSentences, textWeight… | `asr-text.test.mjs` |
| `src/studio/studio-controller/routes/system.mjs` | 112 | createSystemRoutes | 读源码：`system-routes.test.mjs` |
| `src/studio/studio-controller/routes/bootstrap.mjs` | 110 | createBootstrapRoute | `bootstrap-route.test.mjs` |
| `src/studio/drop-catcher.mjs` | 106 | installDropCatcher | `drop-catcher.test.mjs` |
| `src/studio/spoken-creation.mjs` | 104 | SPOKEN_UPLOAD_LIMIT, createSpokenCreation, spokenCreationResult | `spoken-creation.test.mjs` |
| `src/studio/studio-library-mirror.mjs` | 104 | SENSE_VOICE_PATHS, ensureStudioLibraryMirror | `studio-library-mirror.test.mjs` |
| `src/host/download-stall.mjs` | 103 | DEFAULT_CONNECT_MS, DEFAULT_IDLE_MS, createStallWatch, linkSignals, stallReason | `download-stall.test.mjs` |
| `src/film/runtime-timeline.mjs` | 102 | CHARACTER_TITLE_TARGET, DEMO_DURATION, DEMO_PAGE, DEMO_TITLE_TARGET, createCharacterTheaterProject, createTimelineDemoProject… | `character-theater-archive.test.mjs`、`runtime-timeline.test.mjs` |
| `src/host/area-bus.mjs` | 102 | areaBus, createAreaBus | `studio-navigation.test.mjs` |
| `src/studio/desktop-loopback.mjs` | 102 | startDesktopLoopback | **无** |
| `src/host/creation-library.mjs` | 101 | createCreationLibrary | `creation-library.test.mjs` |
| `src/host/vision-auth-store.mjs` | 100 | VISION_OPERATIONS, VISION_SCOPES, computeSourceRevision, createVisionAuthStore | `vision-auth-intent.test.mjs` |
| `src/native/instruction-inventory.mjs` | 100 | headOf, instructionChain, projectRootOf | `agent-overlays.test.mjs` |
| `src/host/bridge-trace.mjs` | 99 | createBridgeTrace | `bridge-trace.test.mjs` |
| `src/host/perf-metrics.mjs` | 99 | createPerfMetrics, createSeries | `perf-metrics.test.mjs`、`perf-routes.test.mjs` |
| `src/project/project-instructions.mjs` | 99 | INSTRUCTIONS, ensureProjectInstructions, upgradeProjectInstructions | `project-instructions.test.mjs` |
| `src/studio/background-policy.mjs` | 99 | BACKGROUND_MODES, BACKGROUND_STORAGE_KEY, DEFAULT_RELEASE_MINUTES, RELEASE_MINUTES, backgroundIdleMs, describeBackground… | `background-policy.test.mjs` |
| `src/dev/dev-badge-client.js` | 98 | — | **无** |
| `src/film/template-catalog.mjs` | 96 | catalogText, scoreTemplate, searchTemplates, templateCatalog, templateDetails | `official-templates.test.mjs`、`storyboard.test.mjs`、`template-discovery.test.mjs` |
| `src/host/host-components.mjs` | 96 | createHostComponentDetector | `host-components.test.mjs` |
| `src/asr/asr-segments.mjs` | 95 | SEGMENT_LIMITS, normalizeSegments, planSegments | `asr-segments.test.mjs` |
| `src/film/character-theater-archive.mjs` | 94 | CHARACTER_EXCERPT_SECONDS, CHARACTER_PAGE, CHARACTER_THEATER_SHA256, CHARACTER_THEATER_TITLE_ID, CHARACTER_TITLE_SELECTOR, adaptLocalCharacterTheater… | `character-theater-archive.test.mjs` |
| `src/collaboration/execution-port.mjs` | 92 | createExecutionPort | `collab-m2-batch-team.test.mjs`、`collab-m2-team-port.test.mjs` |
| `src/dev/dev-routes.mjs` | 92 | registerDevRoutes | **无** |
| `src/film/motion-recipe.mjs` | 92 | motionToRecipe | `motion-recipe.test.mjs` |
| `src/native/film-skill-selection.mjs` | 92 | filmSkillCatalog, selectedSkillContext, skillListing | `creation-library.test.mjs`、`film-skill-selection.test.mjs`、`pinned-skill-isolation.test.mjs` |
| `src/film/recipe-zip.mjs` | 90 | readRecipeZip, writeRecipeZip, writeZip | `local-template-store.test.mjs`、`motion-import.test.mjs`、`motion-package.test.mjs`、`template-recipe-rpc.test.mjs` |
| `src/asr/asr-sensevoice.mjs` | 89 | createSenseVoiceRecognizer, loadSherpa | **无** |
| `src/studio/studio-controller/routes/perf.mjs` | 87 | createPerfRoutes | `perf-routes.test.mjs` |
| `src/film/offline-asset-store.mjs` | 84 | OFFLINE_ASSET_NAME, installVerifiedOfflineAssets, installedOfflineAssetVersion, offlineAssetLibrary | `offline-asset-store.test.mjs` |
| `src/studio/studio-controller/turns.mjs` | 84 | createTurnLog | `turn-log.test.mjs` |
| `src/tools/mode-tool.mjs` | 84 | createModeTool | `pinned-tool-mask-integration.test.mjs`、`tool-schema.test.mjs`、`work-mode.test.mjs` |
| `src/studio/brand-rpc.mjs` | 83 | BRAND_RPC_CHANNELS, BRAND_SETTINGS_CHANNELS, createBrandRpc | `project-brand.test.mjs` |
| `src/host/chromium-setup.mjs` | 82 | configureChromiumCache, createChromiumSetup, managedChromiumDirectory | `chromium-setup.test.mjs` |
| `src/studio/studio-proxy/plugin-surface.mjs` | 82 | createPluginSurfaceProxy | `plugin-surface.test.mjs` |
| `src/ui/theme.mjs` | 82 | THEME_SURFACES, createTheme, theme, themeSurfaceFor | `theme.test.mjs` |
| `src/studio/studio-status-styles.mjs` | 81 | STUDIO_STATUS_CSS, installStudioStatusStyle | **无** |
| `src/host/preset-report.mjs` | 80 | reportPresetStatus | `preset-report.test.mjs` |
| `src/native/agent-tool-mask.mjs` | 80 | createAgentToolMask | `agent-tool-mask.test.mjs`、`pinned-tool-mask-integration.test.mjs` |
| `src/official/official-event-hub.mjs` | 80 | createOfficialEventHub | `export-approval-bridge.test.mjs`、`official-event-stream.test.mjs`、`runtime-preview.test.mjs` |
| `src/studio/studio-controller/routes/diagnostics.mjs` | 80 | createDiagnosticsRoutes | `client-log-route.test.mjs`、`drag-probe-route.test.mjs` |
| `src/project/project-trash.mjs` | 79 | TRASH_DIR, createProjectTrash | `project-trash.test.mjs` |
| `src/ui/workspace-editing-action.mjs` | 79 | createWorkspaceEditingAction, openWorkspaceEditingTarget, readWorkspaceEditingTarget | `collab-f01-session-isolation.test.mjs`、`workspace-editing-action.test.mjs` |
| `src/film/brand-logo-layer.mjs` | 78 | applyBrandLogo, brandLogoOps, hasBrandLogo | `brand-logo-layer.test.mjs` |
| `src/studio/studio-controller/routes/brand.mjs` | 78 | createBrandRoutes | 读源码：`brand-route.test.mjs` |
| `src/editing-runtime/smoke.mjs` | 77 | runEditingRuntimeSmoke | `editing-runtime-worker.test.mjs` |
| `src/host/agent-extension-settings.mjs` | 77 | createAgentExtensionSettings | `agent-extension-settings.test.mjs` |
| `src/film/motion-import/no996.mjs` | 76 | fromNo996Motion | **无** |
| `src/ui/settings/credits.mjs` | 73 | createCreditChip, formatCachedAt, formatPoints | `settings-section.test.mjs` |
| `src/film/timeline-layout.mjs` | 71 | layoutTimeline | `timeline-layout.test.mjs` |
| `src/editing-runtime/integration-smoke.mjs` | 70 | runEditingRuntimeIntegrationSmoke | `editing-runtime-worker.test.mjs` |
| `src/studio/studio-prefs.mjs` | 70 | DEFAULT_STUDIO_PREFS, STUDIO_PREFS_PATH, needsReload, normalizeStudioPrefs, readStudioPrefs, saveStudioPrefs | 读源码：`studio-prefs.test.mjs` |
| `src/collaboration/session-identity.mjs` | 69 | resolveLiveSessionIdentity | `collab-m2-team-port.test.mjs` |
| `src/tools/template-tool.mjs` | 69 | createTemplateTool | `template-tool.test.mjs` |
| `src/host/diagnostic-snapshot.mjs` | 68 | createDiagnosticSnapshot, diagnosticSnapshotEntry | `host-diagnostics.test.mjs`、`native-recovery.test.mjs` |
| `src/native/openfilm-skills.mjs` | 68 | apply, bundledFilmSkills, clearBundledFilmSkillsCache, inject | `openfilm-skills-plugin.test.mjs`、`pinned-skill-isolation.test.mjs` |
| `src/film/template-cover.mjs` | 67 | COVER_LIMITS, attachCover, coverAsset, coverPrompt, drawTemplateCover, withCover | `template-cover.test.mjs` |
| `src/native/session/recovery.mjs` | 67 | createBindingRecovery | `native-recovery.test.mjs` |
| `src/official/offline-pack-templates.mjs` | 66 | createOfflineTemplateProject, listOfflineTemplates | `offline-pack-templates.test.mjs` |
| `src/studio/studio-controller/routes/debug-url.mjs` | 66 | createDebugUrlRoute | `debug-url-route.test.mjs` |
| `src/asr/asr-refine.mjs` | 65 | REFINE_REASONS, buildRefinePrompt, parseRefineReply, refineTranscript | `asr-refine.test.mjs` |
| `src/film/film-summary.mjs` | 65 | summarizeFilm | `film-summary.test.mjs`、`timeline-layout.test.mjs` |
| `src/host/creation-capabilities.mjs` | 64 | GROUPS, capabilityChoices, createCapabilityPolicy | `creation-capabilities.test.mjs` |
| `src/official/official-permission.mjs` | 64 | createSessionPermissions | `official-permission.test.mjs` |
| `src/studio/editor-notice.mjs` | 64 | createEditorNotice | `export-recovery.test.mjs`、`official-facade-events.test.mjs` |
| `src/studio/studio-library-patch.mjs` | 64 | SENSE_VOICE_ABOUT, SENSE_VOICE_ID, SENSE_VOICE_MODEL, applyStudioLibraryPatch | `studio-library-patch.test.mjs` |
| `src/editing-runtime/worker-runtime.mjs` | 63 | createEditingWorkerRuntime | `editing-runtime-pool.test.mjs` |
| `src/host/chat-trace.mjs` | 63 | createChatTrace, describeEvent | `chat-trace.test.mjs` |
| `src/audio/spoken-bgm.mjs` | 62 | MAX_SPOKEN_BGM_BYTES, prepareSpokenBgm | `spoken-bgm.test.mjs` |
| `src/film/library-transition.mjs` | 62 | planLibraryTransition | `library-transition.test.mjs` |
| `src/studio/kernel-vision-patch.mjs` | 62 | applyKernelVisionPatch | **无** |
| `src/project/archive-bridge.mjs` | 60 | registerArchiveBridge | **无** |
| `src/project/editing-archive-batch.mjs` | 60 | createEditingArchiveBatch | `editing-archive-batch.test.mjs` |
| `src/project/editing-filter.mjs` | 60 | SESSION_FALLBACK, filterEditing, matchRange, normalizeQuery, projectDisplayTitle, sessionDisplayTitle | `editing-filter.test.mjs` |
| `src/studio/studio-proxy/websocket.mjs` | 58 | MAX_FRAME, WS_GUID, frames, wsFrame | **无** |
| `src/film/motion-import/index.mjs` | 56 | LOCAL_MOTION_BYTES, MOTION_UPLOAD_TYPE, importMotion | `motion-import.test.mjs` |
| `src/studio/focus-layout.mjs` | 55 | findSidebarFrame, focusSidebar, getStudioPresentation, setStudioPresentation, subscribeStudioPresentation | `focus-layout.test.mjs` |
| `src/studio/drag-probe.mjs` | 54 | installDragProbe | `drag-probe.test.mjs` |
| `src/editing-runtime/session-trash.mjs` | 53 | createSessionTrash | `editing-native-actions.test.mjs` |
| `src/film/template-reference.mjs` | 53 | TEMPLATE_REFERENCE_FILE, projectTemplateContext, templateReferenceForRecipe | `template-reference.test.mjs` |
| `src/studio/panel-failure.mjs` | 52 | isStudioBootstrapFailure, isStudioDependencyFailure, parseStudioBootstrapFailure, safeStudioFailureCode, startDesktopStudio, studioDependencyMessages… | `bootstrap-route.test.mjs`、`editing-archive-batch.test.mjs`、`panel-bootstrap-fallback.test.mjs`、`studio-status-views.test.mjs` |
| `src/ui/shell-extras.mjs` | 52 | shellUiInjection, shellUiVersion | `shell-extras.test.mjs`、`shell-ui-asi.test.mjs` |
| `src/film/template-bridge.mjs` | 51 | registerTemplateBridge | `template-bridge.test.mjs` |
| `src/studio/restart-backend.mjs` | 51 | STUDIO_WAIT_MS, STUDIO_WAIT_SECONDS, createBackendRestart, requestBackendRestart | `bootstrap-route.test.mjs`、`restart-backend.test.mjs` |
| `src/native/film-mode.mjs` | 50 | FILM_MODE_ORDER, FILM_PRESET, defaultFilmMode, filmModeOptions, filmModeView, isFilmAgent… | `film-mode-route.test.mjs`、`film-mode.test.mjs` |
| `src/host/brand-memory.mjs` | 49 | openBrandMemory | `project-brand.test.mjs` |
| `src/studio/studio-controller/router.mjs` | 47 | createRouter | `route-registration-order.test.mjs` |
| `src/ui/capability-controls.mjs` | 45 | createCapabilityControls | 读源码：`settings-section.test.mjs` |
| `src/tools/brand-tool.mjs` | 44 | createBrandTool | `brand-tool.test.mjs`、`tool-schema.test.mjs` |
| `src/official/official-shell.mjs` | 43 | resolveOfficialShell | `kernel-shell-match.test.mjs` |
| `src/studio/tool-exposure.mjs` | 43 | CORE_TOOL_NAMES, PLANNING_TOOL_NAMES, toolVisibleForWorkMode, toolVisibleInMode, visibleToolNames | `film-mode.test.mjs`、`pinned-tool-mask-integration.test.mjs`、`tool-exposure.test.mjs` |
| `src/tools/export-policy.mjs` | 43 | createExportPolicy | **无** |
| `src/native/openfilm-prompt.mjs` | 42 | apply, inject | `film-prompt-guardrails.test.mjs`、`film-runtime-plan.test.mjs`、`pinned-scope-integration.test.mjs`、`pinned-tool-mask-integration.test.mjs`、`template-discovery.test.mjs` |
| `src/native/work-mode.mjs` | 42 | EFFECTIVE_PHASES, WORK_MODES, WORK_MODE_META, normalizeWorkModeState, phaseOfWorkMode, promptPrefixForWorkMode | `film-mode.test.mjs`、`work-mode.test.mjs` |
| `src/project/canvas-policy.mjs` | 41 | CANVAS_PAUSED, CANVAS_PAUSE_COPY, canvasPausedPayload, isCanvasWriteRequest | `collab-m2-canvas-pause.test.mjs` |
| `src/native/starter-prompts.mjs` | 40 | MAX_STARTERS, STARTER_IDS, createProjectStarters, starterPromptsFor | `starter-prompts.test.mjs` |
| `src/film/market-index.mjs` | 38 | buildMarketIndex, marketEntry, readMarketIndex | `market-index.test.mjs` |
| `src/film/template-layouts.mjs` | 38 | installedTemplatePath, readBundledTemplateLayouts, selectBundledTemplateLayout | `official-templates.test.mjs` |
| `src/studio/studio-controller/routes/assets.mjs` | 38 | createAssetRoutes | **无** |
| `src/tools/draft-tool.mjs` | 38 | createDraftTool | `draft-tool.test.mjs`、`tool-schema.test.mjs` |
| `src/film/spoken-project.mjs` | 37 | spokenProjectFiles | `spoken-bgm.test.mjs`、`spoken-project.test.mjs` |
| `src/official/official-model-catalog.mjs` | 37 | officialModelOptions | `editing-native-actions.test.mjs` |
| `src/studio/panel-keepalive.mjs` | 36 | createActivationStore | `panel-keepalive.test.mjs` |
| `src/studio/studio-controller/routes/creation-library.mjs` | 36 | registerCreationLibraryRoute | **无** |
| `src/ui/agent-extension-controls.mjs` | 36 | createAgentExtensionControls | `agent-extension-controls.test.mjs` |
| `src/ui/style-lab.mjs` | 36 | styleLabInjection, styleLabVersion | `style-lab.test.mjs` |
| `src/asr/asr-media.mjs` | 34 | createMediaEdge | `asr-media.test.mjs` |
| `src/tools/guide-tool.mjs` | 34 | createGuideTool | `tool-schema.test.mjs` |
| `src/host/capability-settings.mjs` | 33 | createCapabilitySettings | `creation-capabilities.test.mjs` |
| `src/project/editing-session-target.mjs` | 33 | NATIVE_EDITING_SESSION_ID, resolveEditingSessionTarget | **无** |
| `src/project/editing-project-delete.mjs` | 31 | createEditingProjectDelete | `editing-project-delete.test.mjs` |
| `src/studio/studio-controller/routes/capabilities.mjs` | 31 | registerCapabilityRoute | **无** |
| `src/host/dsh-ai.mjs` | 29 | createDshAskAgent | `spoken-creation.test.mjs` |
| `src/project/editing-sessions.mjs` | 29 | buildEditingProjects | `editing-sessions.test.mjs` |
| `src/host/distribution.mjs` | 28 | isReleasePackage | `dev-browser-portal.test.mjs` |
| `src/studio/studio-upstream-contract.mjs` | 28 | adaptStudioInstance, matchesStudioHealth, studioContract | `studio-upstream-contract.test.mjs` |
| `src/film/template-prompts.mjs` | 27 | TEMPLATES_FILE, readActiveTemplates, writeActiveTemplates | `template-prompts.test.mjs` |
| `src/host/elevation.mjs` | 26 | createElevationProbe | `elevation.test.mjs` |
| `src/studio/studio-controller/browser-admission.mjs` | 26 | admitBrowser, isBrowserPeer | **无** |
| `src/host/host-paths.mjs` | 25 | installHostPathBridge | `host-paths.test.mjs` |
| `src/native/film-intent.mjs` | 25 | inferAutoFilmPhase, isSimpleFilmQuestion | `film-intent.test.mjs` |
| `src/studio/mic-delegation.mjs` | 25 | STUDIO_FRAME_ALLOW, micDelegation | `mic-delegation.test.mjs` |
| `src/film/draft-session.mjs` | 24 | MAX_DRAFT_OPERATIONS, appendDraft, startDraft, undoDraft | `draft-session.test.mjs` |
| `src/studio/studio-controller/routes/agent-extensions.mjs` | 23 | registerAgentExtensionsRoute | `agent-extensions-route.test.mjs` |
| `src/official/official-attachment.mjs` | 20 | officialUploadSource | `official-attachment.test.mjs` |
| `src/native/mic-failure.mjs` | 16 | MIC_FAILURES, micFailureCode | `mic-failure.test.mjs` |
| `src/official/work-conversation.mjs` | 15 | WORK_CONVERSATION_PREFIX, isWorkConversation, workConversationId | `work-conversation.test.mjs` |
| `src/studio/studio-controller/http-body.mjs` | 15 | readJsonBody | **无** |
| `src/native/openfilm-persona.mjs` | 13 | PERSONA, ROOT_MARKERS | `agent-overlays.test.mjs` |
| `src/native/film-prompt-context.mjs` | 12 | hasCurrentSimpleQuestion, setSimpleQuestionHint | `film-prompt-context.test.mjs`、`pinned-tool-mask-integration.test.mjs` |
| `src/film/film-source.mjs` | 11 | MAX_SOURCE_BYTES, decodeFilmSource | `film-draft.test.mjs`、`film-source.test.mjs` |
| `src/studio/sidebar-handoff.mjs` | 8 | createSidebarHandoff | `sidebar-handoff.test.mjs` |

## 没有测试直接 import 的模块

- `src/ui/settings/css.mjs`（264 行）
- `src/ui/settings/kit.mjs`（236 行）
- `src/tools/vision-browser.mjs`（153 行）
- `src/ui/editing-footer.mjs`（124 行）
- `src/film/motion-import/motiongit.mjs`（120 行）
- `src/ui/settings/login-dialog.mjs`（120 行）
- `src/studio/desktop-loopback.mjs`（102 行）
- `src/dev/dev-badge-client.js`（98 行）
- `src/dev/dev-routes.mjs`（92 行）
- `src/asr/asr-sensevoice.mjs`（89 行）
- `src/studio/studio-status-styles.mjs`（81 行）
- `src/film/motion-import/no996.mjs`（76 行）
- `src/studio/kernel-vision-patch.mjs`（62 行）
- `src/project/archive-bridge.mjs`（60 行）
- `src/studio/studio-proxy/websocket.mjs`（58 行）
- `src/tools/export-policy.mjs`（43 行）
- `src/studio/studio-controller/routes/assets.mjs`（38 行）
- `src/studio/studio-controller/routes/creation-library.mjs`（36 行）
- `src/project/editing-session-target.mjs`（33 行）
- `src/studio/studio-controller/routes/capabilities.mjs`（31 行）
- `src/studio/studio-controller/browser-admission.mjs`（26 行）
- `src/studio/studio-controller/http-body.mjs`（15 行）

## 已登记排除

- `src/ui/client-entry.js`：浏览器端打包入口；运行时界面行为需要客户端集成或真机验收

