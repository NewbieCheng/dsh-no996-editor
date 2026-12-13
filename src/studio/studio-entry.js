import { STUDIO_WAIT_SECONDS } from './restart-backend.mjs';
import { createStudioPanel } from './studio-panel.mjs';
import { startDesktopStudio } from './panel-failure.mjs';
import { createNo996SettingsSection, injectSettingsCss } from '../ui/settings-section.mjs';
import appIconSvg from '../../icon.svg';
import { createActivationStore } from './panel-keepalive.mjs';
import { findSidebarFrame, focusSidebar, getStudioPresentation, setStudioPresentation, subscribeStudioPresentation } from './focus-layout.mjs';
import { installWorkspaceSwitch } from '../ui/sidebar-editing.mjs';
import { createEditingFooter, installEditingFooterStyle } from '../ui/editing-footer.mjs';
import { createBatchPanel, installBatchPanelStyle } from '../ui/batch-panel.mjs';
import { getStudioBackground, keepStudioMounted, subscribeStudioBackground, backgroundIdleMs } from './background-policy.mjs';
import { createWorkspaceEditingAction } from '../ui/workspace-editing-action.mjs';
import { createFilmModeControl, installFilmModeStyle } from '../ui/film-mode-control.mjs';
import { areaBus } from '../host/area-bus.mjs';
import { installHostPathBridge } from '../host/host-paths.mjs';
import { installDragProbe } from './drag-probe.mjs';
import { installDropCatcher } from './drop-catcher.mjs';
import { createDiagnosticsStore, createHostDiagnostics, installHostDiagnosticsStyle } from '../ui/host-diagnostics.mjs';
import { installStudioStatusStyle } from './studio-status-styles.mjs';
import { createNativeWorkbench } from '../client/workbench/NativeWorkbench.mjs';

window.__ModuleLoader__.load({
  id: '@newbiecheng/dsh-no996-editor',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'no996Openfilm';
    const PANEL = 'no996-openfilm';
    const en = {
      panel: 'Video Workbench', recoverEmbedded: 'Switch to embedded mode to regain DSH controls',
      envTitle: 'Editing environment',
      editingTargetOpen: 'Continue in Video studio', editingTargetEditor: 'Editor', editingTargetRetry: 'Retry editing conversation',
      editingTargetOpening: 'Locating conversation…', editingTargetArchived: 'Restore this conversation before editing',
      studioLoading: 'Starting No996 Studio…',
      studioLoadingDesc: 'Preparing your creative workspace. Please wait…',
      studioLoadingHint: 'Connecting to your workspace',
      studioErrorTitle: 'The creative engine is not responding',
      studioErrorDesc: 'The creative engine is not responding, or the running process no longer matches the installed files.',
      studioStep1: 'Save your current work.',
      studioStep2: 'Fully quit the app (including the tray icon).',
      studioStep3: 'Open it again; if it still fails, copy the diagnostic and contact the developer.',
      studioStatusFailed: 'Startup failed',
      studioFailedTitle: 'Oops, the connection failed',
      studioRestartDsh: 'Fully quit DSH (including the tray icon), then open it again.',
      studioFooter: 'NO996 STUDIO',
      studioFailed: 'No996 Studio could not start',
      studioFailureHint: 'The editing workspace did not start or could not be reached. Try again; if it still fails, fully quit and restart DeepSeek Harness, then contact the developer.',
      studioServiceHint: 'Please fully quit and restart DeepSeek Harness (including the tray), then open it again. If it still fails, copy the diagnostic below and contact the developer.',
      studioShellMismatch: 'The installed studio interface does not match the runtime. Verify the plugin installation or send the diagnostic to the developer.',
      studioSilentHint: `The studio did not respond within ${STUDIO_WAIT_SECONDS} seconds. Retrying reloads the page and may discard unsaved edits.`,
      studioUpdateHint: 'The workbench was updated while DSH was running, so the components in this process no longer match the files on disk and Studio cannot start from them.',
      studioRestartHint: 'The workbench files were updated, but DSH is still running the previous version;\nfully quit DSH (including the tray) and open it again.',
      studioCopyDiagnostic: 'Copy diagnostic log', studioDiagnosticLog: 'Diagnostic log', studioCopied: 'Diagnostic copied.', studioCopyFallback: 'Clipboard unavailable. Select the text below to copy it.', studioFailureDetails: 'View diagnostic log', studioFailureDetailsHide: 'Hide diagnostic log', studioErrorCode: 'Error code', studioContact: 'Contact the developer', studioContactHint: 'Still stuck? Bring the diagnostic above when you reach out.',
      studioRetry: 'Reconnect', studioStopped: 'Video workspace stopped', studioStoppedHint: 'The editing service is not running. Restart it to continue; projects and media are untouched.', studioRestart: 'Restart workspace',
      studioTitle: 'No996 Studio',
      settingsLabel: 'Video Workbench',
      presetReady: 'Video editing mode: loaded', presetMissing: 'Video editing mode: not loaded —',
      archiveBanner: 'This project conversation is archived; its messages stay hidden until restored.', archiveRestore: 'Restore conversation', archiveRebind: 'Start a new conversation',
      authChecking: 'Checking sign-in…', loginTitle: 'Sign in', loggedIn: 'Signed in', logout: 'Sign out',
    };
    const zh = {
      panel: '视频创作台', recoverEmbedded: '切到嵌入模式以恢复 DSH 操作',
      envTitle: '剪辑环境',
      editingTargetOpen: '在剪辑区续聊', editingTargetEditor: '编辑器', editingTargetRetry: '重试定位剪辑会话',
      editingTargetOpening: '正在定位会话…', editingTargetArchived: '恢复会话后可在剪辑区续聊',
      studioLoading: '正在启动视频创作台…',
      studioLoadingDesc: '正在准备创作环境，请稍候…',
      studioLoadingHint: '正在连接工作空间',
      studioErrorTitle: '创作引擎暂时没有响应',
      studioErrorDesc: '创作引擎没有响应，或当前运行的进程与已安装的组件不一致，无法继续加载。',
      studioStep1: '保存当前工作内容。',
      studioStep2: '完全退出应用（包括系统托盘图标）。',
      studioStep3: '重新打开；仍然失败就复制诊断信息联系开发者。',
      studioStatusFailed: '启动失败',
      studioFailedTitle: '哎呀，连接失败了',
      studioRestartDsh: '完全退出 DSH（含托盘图标），然后重新打开。',
      studioFooter: 'NO996 STUDIO',
      studioFailed: '视频创作台暂时没能启动',
      studioFailureHint: '剪辑工作台未能启动或连接。请先重试；仍然失败时完全退出并重启 DeepSeek Harness，再联系开发者。',
      studioServiceHint: '请完全退出 DeepSeek Harness（含托盘）后重新打开，再次进入视频创作台。如果仍然无效，请复制下面的诊断信息联系开发者。',
      studioShellMismatch: '安装的剪辑台界面与运行组件不匹配，请检查插件安装，或复制诊断发给开发者。',
      studioSilentHint: `剪辑台在 ${STUDIO_WAIT_SECONDS} 秒内没有回应。重试会重新加载页面，未保存的内容可能丢失。`,
      studioUpdateHint: '工作台在 DSH 运行期间被更新，当前进程里的组件与新文件已经不一致，无法从这里启动。',
      studioRestartHint: '工作台文件已更新，但 DSH 还在用更新前的版本；\n完全退出 DSH（含托盘）后重新打开即可。',
      studioCopyDiagnostic: '复制诊断日志', studioDiagnosticLog: '诊断信息', studioCopied: '已复制诊断。', studioCopyFallback: '无法使用剪贴板，请选中下方文本手动复制。', studioFailureDetails: '查看诊断日志', studioFailureDetailsHide: '收起诊断日志', studioErrorCode: '错误码', studioContact: '联系开发者', studioContactHint: '还没解决？带上上面的诊断信息，开发者能更快定位。',
      studioRetry: '重新连接', studioStopped: '工作台已停止运行', studioStoppedHint: '视频编辑服务已断开。重新启动即可继续，项目和素材不受影响。', studioRestart: '重新启动工作台',
      studioTitle: '视频创作台',
      settingsLabel: '视频创作台',
      presetReady: '视频剪辑模式：已加载', presetMissing: '视频剪辑模式：未加载 —',
      archiveBanner: '这个项目的会话已归档，恢复前不显示历史消息。', archiveRestore: '恢复会话', archiveRebind: '新建会话',
      authChecking: '正在确认登录状态…', loginTitle: '登录', loggedIn: '已登录', logout: '退出',
    };
    const Panel = createStudioPanel(React);
    // One batch surface, rendered inside the editing dialog so it follows that
    // surface's stacking and visibility in both presentations.
    const BatchPanel = createBatchPanel(React);
    const SettingsSection = createNo996SettingsSection(React, IconMark);
    // The real panel is rendered once and then only shown or hidden; `main`
    // receives a placeholder that reports selection (see panel-keepalive.mjs).
    const activation = createActivationStore();
    const nativeBridge = { layout: null, openDiagnostics: null };
    function PanelSeat() {
      const ref = React.useRef(null);
      const NativeWorkbench = React.useMemo(
        () => createNativeWorkbench(React, { layoutService: nativeBridge.layout, openDiagnostics: nativeBridge.openDiagnostics }),
        [],
      );
      React.useEffect(() => {
        activation.enter(ref.current);
        return () => activation.leave();
      }, []);
      return h('div', { ref, style: { width: '100%', height: '100%', minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' } },
        h(NativeWorkbench),
      );
    }
    function PanelKeepAlive(props) {
      const [shown, setShown] = React.useState(activation.isActive());
      const [mounted, setMounted] = React.useState(activation.isActive());
      React.useEffect(() => areaBus.subscribe(event => {
        if (event.type === 'show-editing' && activation.isActive() && getStudioPresentation() === 'embedded') {
          const frame = findSidebarFrame(activation.seat());
          if (frame?.hasAttribute('data-sidebar-collapsed')) props.layout?.toggleSidebar?.();
        }
      }), [props.layout]);
      const box = React.useRef(null);
      // 进入剪辑台的耗时：请求显示 → iframe 真正加载完成。
      const shownAt = React.useRef(0);
      React.useEffect(() => { if (shown) shownAt.current = performance.now(); }, [shown]);
      // 重建计数以 iframe 的 load 次数为准：第一次不算重建。
      const rebuildCount = React.useRef(0);
      const rebuildReason = React.useRef('unknown');
      const noteReason = reason => { rebuildReason.current = reason; };
      const reportLoaded = () => {
        const start = shownAt.current;
        if (!start) return;
        shownAt.current = 0;
        const ms = Math.round(performance.now() - start);
        try {
          void fetch('/api/no996-openfilm/perf', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'sample', kind: 'enter', ms }),
          });
        } catch { /* 打点失败不影响面板 */ }
        rebuildCount.current += 1;
        if (rebuildCount.current > 1) {
          const reason = rebuildReason.current;
          rebuildReason.current = 'unknown';
          try {
            void fetch('/api/no996-openfilm/perf', {
              method: 'POST', credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ action: 'sample', kind: 'rebuild', ms, reason }),
            });
          } catch { /* 打点失败不影响面板 */ }
        }
      };
      // 驻留策略（设置 → 性能）：on 常驻、off 每次切回重新加载、auto 超阈值时重建一次。
      const reloadPanel = () => {
        noteReason('resident-prefs');
        setMounted(false);
        setTimeout(() => setMounted(true), 0);
      };
      React.useEffect(() => activation.subscribe(active => {
        setShown(active);
        if (!active) return;
        setMounted(true);
        try {
          void fetch('/api/no996-openfilm/perf', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'preferences' }),
          })
            .then(response => (response.ok ? response.json() : null))
            .then(payload => {
              if (!payload?.prefs) return;
              if (payload.prefs.resident === 'off') { reloadPanel(); return; }
              if (payload.prefs.resident === 'auto' && payload.decide?.reload) {
                reloadPanel();
                void fetch('/api/no996-openfilm/perf', {
                  method: 'POST', credentials: 'same-origin',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ action: 'consumed' }),
                });
              }
            })
            .catch(() => { /* 读不到策略就按常驻处理 */ });
        } catch { /* 同上 */ }
      }), []);
      /* resident-prefs */
      // 常驻成本：可见期间每 30 秒报一次「每秒动画回调数」——这是能真实测到的刷新压力。
      // 内存无法可靠取得，就宁可不报，不用估算值充数。
      React.useEffect(() => {
        if (!shown || typeof requestAnimationFrame !== 'function') return undefined;
        let frames = 0;
        let handle = 0;
        const tick = (now) => { frames += 1; tickWithGap(now); handle = requestAnimationFrame(tick); };
        handle = requestAnimationFrame(tick);
        let last = 0;
        let worstGap = 0;
        const gap = (now) => { if (last) worstGap = Math.max(worstGap, now - last); last = now; };
        const tickWithGap = (now) => { gap(now); };
        const timer = setInterval(() => {
          const perSecond = Math.round(frames / 30);
          frames = 0;
          const heap = globalThis.performance?.memory;
          const memoryMb = heap && Number.isFinite(heap.usedJSHeapSize) ? Math.round(heap.usedJSHeapSize / 1048576) : undefined;
          const jankMs = worstGap ? Math.round(worstGap) : undefined;
          worstGap = 0;
          try {
            void fetch('/api/no996-openfilm/perf', {
              method: 'POST', credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ action: 'sample', kind: 'resident', callbacksPerSecond: perSecond, memoryMb, jankMs }),
            });
          } catch { /* 打点失败不影响面板 */ }
        }, 30000);
        return () => { if (handle) cancelAnimationFrame(handle); clearInterval(timer); };
      }, [shown]);
      const { layout } = props;
      const mode = React.useSyncExternalStore(subscribeStudioPresentation, getStudioPresentation);
      const background = React.useSyncExternalStore(subscribeStudioBackground, getStudioBackground);
      // Auto release: the page leaves the document only after the chosen quiet
      // time. It never stops a Host job, an export or a draft; returning to the
      // panel mounts it again and re-checked Studio, as before.
      React.useEffect(() => {
        if (shown) return undefined;
        const idle = backgroundIdleMs(background);
        if (!idle) return undefined;
        const timer = setTimeout(() => setMounted(false), idle);
        return () => clearTimeout(timer);
      }, [shown, background.mode, background.minutes]);
      const focus = mode === 'focus';
      // Keep the entire Windows titlebar outside the plugin overlay. Electron
      // owns its menus, drag region, and caption controls; the iframe starts below it.
      const desktopCaption = focus && (DESKTOP_PROTOCOL || navigator.windowControlsOverlay?.visible === true) && /^Win/i.test(navigator.platform);
      const captionOffset = desktopCaption ? 'max(40px, env(titlebar-area-height, 40px))' : '0px';
      const recover = () => { noteReason('mode-switch'); setStudioPresentation('embedded'); };
      React.useLayoutEffect(() => {
        if (!shown || !focus || typeof layout?.toggleSidebar !== 'function') return;
        return focusSidebar({ frame: findSidebarFrame(activation.seat()), toggle: () => layout.toggleSidebar() });
      }, [shown, focus, layout]);
      React.useLayoutEffect(() => {
        const element = box.current;
        if (!shown || typeof element?.showModal !== 'function') return;
        if (desktopCaption && typeof element.showPopover === 'function') {
          element.setAttribute('popover', 'manual');
          element.showPopover();
          return () => { element.hidePopover(); element.removeAttribute('popover'); };
        }
        if (focus && !desktopCaption) element.showModal(); else element.show();
        return () => element.close();
      }, [shown, focus, desktopCaption]);
      React.useLayoutEffect(() => {
        if (!shown || focus) return;
        // Follow the placeholder's rectangle so the panel tracks the sidebar and
        // zoom changes without knowing the shell's layout internals.
        const place = () => {
          const element = box.current;
          if (!element) return;
          const rect = activation.seat()?.getBoundingClientRect();
          element.style.left = `${Math.max(0, rect?.left ?? 0)}px`;
          element.style.top = `${Math.max(0, rect?.top ?? 0)}px`;
          element.style.width = `${rect?.width || window.innerWidth}px`;
          element.style.height = `${rect?.height || window.innerHeight}px`;
        };
        place();
        window.addEventListener('resize', place);
        const seat = activation.seat();
        const resize = seat && typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
        resize?.observe(seat);
        const timer = setInterval(place, 500);
        return () => { window.removeEventListener('resize', place); resize?.disconnect(); clearInterval(timer); };
      }, [shown, focus]);
      if (!keepStudioMounted(shown, mounted, background)) return null;
      return h('dialog', {
        ref: box, 'data-no996-presentation': focus ? 'focus' : 'embedded', 'data-no996-below-caption': desktopCaption ? '' : undefined,
        'aria-label': props.panelLabel,
        onCancel: event => event.preventDefault(),
        style: {
          position: 'fixed', boxSizing: 'border-box', ...(focus ? { left: 0, top: captionOffset, bottom: 'auto', width: '100vw', height: `calc(100dvh - ${captionOffset})` } : {}),
          zIndex: focus ? 1000 : 30, pointerEvents: 'auto', display: shown ? 'flex' : 'none', flexDirection: 'column', overflow: 'hidden',
          margin: 0, padding: 0, border: 0, maxWidth: 'none', maxHeight: 'none', color: 'var(--dsw-alias-label-primary)',
          background: 'var(--dsw-alias-bg-base, #fff)', borderLeft: focus ? 0 : '1px solid var(--dsw-alias-separator, #0000)',
        },
      }, h('div', { style: { flex: '1 1 auto', minHeight: 0, minWidth: 0 } }, h(Panel, { ...props, visible: shown, onPanelLoaded: reportLoaded, recover: focus ? recover : undefined, brandIcon: h(SettingsNavIcon, { size: 54 }) })));
    }
    // The desktop window loads the UI from `dsh-app://app`, where a relative
    // `/api/...` goes to the app protocol handler (which answers 404) instead of
    // to the Host. Ask the loopback console for a ticketed editor address there.
    const DESKTOP_PROTOCOL = ['dsh-app:', 'app:'].includes(window.location.protocol);
    const CONSOLE_URL = 'http://127.0.0.1:47821/api/studio-url';
    const bootstrapStudio = async signal => {
      // The Host answers with the editor origin, a desktop ticket and the mode.
      const surface = `${window.location.protocol}//${window.location.host}`;
      const response = await fetch('/api/no996-openfilm/bootstrap', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'x-no996-surface': surface }, signal,
      });
      if (!response.ok) {
        const code = await response.text();
        const known = ['DSH_ORIGIN_REJECTED', 'DSH_SESSION_REQUIRED', 'DSH_BROWSER_REQUIRED', 'STUDIO_DISPOSED'];
        const safeCode = known.includes(code) ? code : /^Studio is unavailable \((STUDIO_START|STUDIO_CLOSE|STUDIO_DEPENDENCY|OFFICIAL_SHELL_UNAVAILABLE|STUDIO_PROXY_LISTEN_FAILED|RESTART_REQUIRED)\)$/.exec(code)?.[1];
        const trace = response.headers.get('x-no996-trace-id');
        const traceId = safeCode === 'STUDIO_PROXY_LISTEN_FAILED' && /^bind-[0-9a-f]{8}$/.test(trace || '') ? trace : undefined;
        throw Object.assign(new Error(`HTTP ${response.status} (host)`), { code: safeCode, httpStatus: response.status, traceId, emptyResponse: code.trim() === '' });
      }
      const data = await response.json();
      if (typeof data?.editorOrigin !== 'string') throw new Error('Invalid Studio response');
      return data;
    };
    // The debug console only knows a Studio that a debug window already opened,
    // so it answers 503 "not ready" until then. The desktop app scheme forwards
    // /api/* to the Host with its own cookie, so the bootstrap route above is the
    // one that can start Studio on demand; the console stays as a last resort.
    const consoleStudio = async signal => {
      const response = await fetch(CONSOLE_URL, { method: 'GET', credentials: 'omit', cache: 'no-store', signal });
      if (!response.ok) throw new Error(`HTTP ${response.status} @ ${window.location.origin} (console)`);
      const data = await response.json();
      if (typeof data?.origin !== 'string' || typeof data?.ticket !== 'string') throw new Error('Invalid console response');
      return { editorOrigin: data.origin, ticket: data.ticket, webOrigin: '' };
    };
    const startStudio = signal => DESKTOP_PROTOCOL
      ? startDesktopStudio(bootstrapStudio, consoleStudio, signal)
      : bootstrapStudio(signal);
    // The 今天不加班 video mark: one orange glyph shared by the sidebar row,
    // the settings row and the plugin detail header. Orange on transparent is
    // theme-neutral, so there is no per-theme variant to guess.
    const NAV_ICON_SVG = appIconSvg
      .replace(/<title>.*?<\/title>|<desc>.*?<\/desc>/g, '')
      .replace(/\srole="img"/, '')
      .replace(/\saria-label="[^"]*"/, '')
      .replace('aria-labelledby="title desc"', '')
      .trim();
    function IconMark({ size = 16 }) {
      const sized = NAV_ICON_SVG.replace('<svg ', `<svg width="${size}" height="${size}" `);
      return h('span', {
        style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size, overflow: 'hidden', lineHeight: 0 },
        dangerouslySetInnerHTML: { __html: sized },
      });
    }
    function PanelIcon({ size }) { return h(IconMark, { size: size || 16 }); }
    function SettingsNavIcon({ size = 16 }) { return h(IconMark, { size }); }
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'openfilm: dictionaries');
        const t = ctx.locale.bind(NS);
        const diagnostics = createDiagnosticsStore();
        const { FooterAction, Overlay } = createHostDiagnostics(React, diagnostics);
        ctx.effect(() => installHostDiagnosticsStyle(document), 'openfilm: diagnostics styles');
        ctx.effect(() => installStudioStatusStyle(document), 'openfilm: status views styles');
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'no996-host-diagnostics', order: 90 }, Overlay));
    // The batch chip lives inside the editing surface (see PanelKeepAlive), not in
    // a shell corner: it is this plugin's chrome and never injected into the
    // OpenFilm page. Only its styles are installed here.
    if (typeof document !== 'undefined') ctx.effect(() => installBatchPanelStyle(document), 'openfilm: batch styles');
        const layout = ctx.get('layout');
        nativeBridge.layout = layout;
        nativeBridge.openDiagnostics = diagnostics.open;
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL, locale: NS }, PanelSeat));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 21, locale: NS, label: () => t('panel') }, PanelIcon));
        if (layout) {
          function NativeSessionContextSection() {
            return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, padding: '4px 0', fontSize: 12 } },
              h('div', { style: { opacity: 0.8 } }, '视频创作台'),
              h('button', {
                type: 'button',
                onClick: () => layout.selectPanel?.(PANEL),
                style: { padding: '4px 8px', borderRadius: 6, border: '1px solid currentColor', background: 'transparent', color: 'inherit', cursor: 'pointer', alignSelf: 'flex-start' },
              }, '返回视频创作台'),
            );
          }
          ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register({
            name: 'conversation.session.panel.section',
            id: 'no996-native-context',
            order: 45,
            locale: NS,
            label: () => t('panel'),
          }, NativeSessionContextSection));
        }
        // 制片模式：输入框工具行里的一块紧凑控件，紧贴权限位右侧，只在该预设的
        // 会话出现（判定在 Host，页面自己不做预设判断）。追加列表槽，不替换任何
        // 官方控件；没有这个槽的宿主什么都不渲染。
        if (typeof document !== 'undefined') ctx.effect(() => installFilmModeStyle(document), 'openfilm: film mode styles');
        const FilmModeControl = createFilmModeControl(React);
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left', id: 'no996-film-mode', order: 40, locale: NS,
          label: () => '制片模式',
          inject: sessionId => ({ sessionId }),
        }, FilmModeControl));
        if (layout) {
          const WorkspaceEditingAction = createWorkspaceEditingAction(React, { t, layout, navigate: areaBus.navigate });
          ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
            name: 'conversation.session.header.actions', id: 'no996-editing-resume', order: 0, locale: NS,
            label: () => t('editingTargetOpen'),
          }, WorkspaceEditingAction));
        }
        // One surface in two seats (same as dsh-agy-link / dsh-codex-subscription):
        // a real Settings section (one additive list slot — no shipped UI is
        // replaced; the row icon comes from the bundle `icon` field), and the
        // same component reused on our own bundle detail page (keyed by our
        // package, so it never leaks into other bundles). The old EnvSection
        // wall is deleted; there is only the new settings UI.
        ctx.slots.inject('settings.section', () => ctx.slots.register(
          { name: 'settings.section', id: 'no996-openfilm', order: 80, locale: NS, label: () => t('settingsLabel') },
          SettingsSection,
        ));
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register(
          { name: 'settings.section.icon', id: 'no996-openfilm' },
          SettingsNavIcon,
        ));
        if (typeof window !== 'undefined') ctx.effect(() => injectSettingsCss(), 'openfilm: settings styles');
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({ name: 'plugins.bundle.config', key: '@newbiecheng/dsh-no996-editor', locale: NS, label: () => t('settingsLabel') }, SettingsSection));
        const legacyStudioEnabled = typeof window !== 'undefined' && window.localStorage?.getItem('no996.legacyStudio') === '1';
        // Legacy iframe PanelKeepAlive is bypassed in Native Studio mode unless explicitly requested.
        if (legacyStudioEnabled) {
          ctx.slots.inject('shell.overlay', () => {
            const liveLayout = ctx.get('layout');
            return ctx.slots.register({
              name: 'shell.overlay', id: 'no996-openfilm-panel', order: 0, locale: NS,
              inject: () => ({ startStudio, layout: liveLayout, panelLabel: t('studioTitle'), recoverLabel: t('recoverEmbedded'), openDiagnostics: diagnostics.open }),
            }, PanelKeepAlive);
          });
        }
        // Only the legacy embedded editing area borrows the account seat.
        if (legacyStudioEnabled && typeof document !== 'undefined') {
          ctx.effect(() => installEditingFooterStyle(document), 'openfilm: editing footer styles');
          const openStudio = () => ctx.get('layout')?.selectPanel?.(PANEL);
          ctx.slots.inject('settings.launcher', () => {
            const Footer = createEditingFooter(React, { openStudio, DiagnosticsButton: FooterAction });
            let unregister;
            const sync = () => {
              const { area, mounted } = areaBus.sidebar();
              /* 剪辑区自己带侧栏时（useStudioSidebar）同样需要这条底部条：
                 以前把它排除掉，结果「创作账号 / 齿轮 / 诊断」整条消失。
                 占的是 settings.launcher 座位，与侧栏由谁绘制无关。 */
              /* 剪辑区就该有这条：不再要求"嵌入呈现"——用户默认是焦点呈现，
                 那个条件让整条在剪辑区里永远不出现（只能看到 DSH 原生的「已登录」）。 */
              const enabled = mounted && area === 'editing';
              if (enabled && !unregister) {
                try { unregister = ctx.slots.register({ name: 'settings.launcher', priority: -10 }, Footer); }
                catch (error) {
                  /* 原生 launcher 仍会显示（于是底部是「已登录 DeepSeek」）：
                     把原因留在控制台，别再静默。 */
                  try { console.warn('[no996] footer register failed:', error?.message ?? error); } catch { /* ignore */ }
                }
              } else if (!enabled && unregister) { unregister(); unregister = undefined; }
            };
            const stopArea = areaBus.subscribe(event => { if (event.type === 'sidebar') sync(); });
            const stopPresentation = subscribeStudioPresentation(sync);
            sync();
            return () => { stopArea(); stopPresentation(); unregister?.(); };
          });
        }
        // The Workspace header becomes a two-way switch (工作区 / 剪辑区).
        // It is installed outside React on purpose: the sidebar belongs to DSH,
        // and this is a narrow, reversible append that only hides one label.
        // Evidence for the drop that never arrives: report this layer, once per drag.
        if (typeof window !== 'undefined') ctx.effect(() => installDragProbe({ window, layer: 'host' }), 'openfilm: drag probe');
        // A drag over the panel belongs to the panel even if its frame never hears it.
        if (typeof window !== 'undefined') {
          ctx.effect(() => installDropCatcher({
            window, document, isActive: () => activation.isActive(), frame: () => window.__no996ShellFrame ?? null,
            elementOf: () => window.__no996ShellFrameElement ?? null,
          }), 'openfilm: drop catcher');
        }
        // A drop inside the shell iframe cannot name its own path; this frame can.
        if (typeof window !== 'undefined') ctx.effect(() => installHostPathBridge({ window }), 'openfilm: host paths');
        // Legacy sidebar workspace-switch injection is disabled in Native Studio mode.
        if (legacyStudioEnabled && typeof document !== 'undefined' && typeof window !== 'undefined') {
          const install = () => {
            try {
              return installWorkspaceSwitch({
                document,
                openStudio: () => ctx.get('layout')?.selectPanel?.(PANEL),
                fetchSessions: async () => {
                  // A refresh can land while the Host is still starting; without
                  // a deadline the row stayed on "正在读取" forever.
                  const controller = new AbortController();
                  const timer = setTimeout(() => controller.abort(), 8000);
                  try {
                    const response = await fetch('/api/no996-openfilm/editing-sessions', {
                      method: 'GET', credentials: 'same-origin', headers: { accept: 'application/json' }, signal: controller.signal,
                    });
                    if (response.status === 404) {
                      const error = new Error('ROUTE_MISSING');
                      error.code = 'ROUTE_MISSING';
                      throw error;
                    }
                    if (!response.ok) throw new Error(`HTTP ${response.status}`);
                    return await response.json();
                  } finally { clearTimeout(timer); }
                },
              });
            } catch { return undefined; }
          };
          // Disposing the plugin must take the injected header back out; a bare
          // call would leave the switch behind until the page reloads.
          if (typeof ctx.effect === 'function') ctx.effect(install, 'openfilm: sidebar switch');
          else install();

        }
      },
    };
  },
});
