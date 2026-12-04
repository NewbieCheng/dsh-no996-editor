import { createStudioPanel } from './studio-panel.mjs';
import { startDesktopStudio } from './panel-failure.mjs';
import { createNo996SettingsSection, injectSettingsCss } from '../ui/settings-section.mjs';
import appIconSvg from '../../icon.svg';
import { createActivationStore } from './panel-keepalive.mjs';
import { findSidebarFrame, focusSidebar, getStudioPresentation, setStudioPresentation, subscribeStudioPresentation, trackStudioReturn } from './focus-layout.mjs';
import { installWorkspaceSwitch } from '../ui/sidebar-editing.mjs';
import { createWorkspaceEditingAction } from '../ui/workspace-editing-action.mjs';
import { areaBus } from '../host/area-bus.mjs';
import { brandSvgMarkup, installSidebarBrand } from '../ui/sidebar-brand.mjs';
import { installHostPathBridge } from '../host/host-paths.mjs';
import { installDragProbe } from './drag-probe.mjs';
import { installDropCatcher } from './drop-catcher.mjs';

window.__ModuleLoader__.load({
  id: '@newbiecheng/dsh-no996-editor',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'no996Openfilm';
    const PANEL = 'no996-openfilm';
    const en = {
      panel: 'Video studio', returnToDsh: 'Return to DSH', presentation: 'Display mode', focusMode: 'Immersive', embeddedMode: 'Embedded',
      envTitle: 'Editing environment',
      editingTargetOpen: 'Continue in Video studio', editingTargetRetry: 'Retry editing conversation',
      editingTargetOpening: 'Locating conversation…', editingTargetArchived: 'Restore this conversation before editing',
      studioLoading: 'Starting No996 Studio…',
      studioFailed: 'No996 Studio could not start',
      studioFailureHint: 'The editing workspace did not start or could not be reached. Try again first.',
      studioShellMismatch: 'The installed studio interface does not match the runtime. Verify the plugin installation or send the diagnostic to the developer.',
      studioSilentHint: 'The studio did not respond within 20 seconds. Retrying reloads the page and may discard unsaved edits.',
      studioUpdateHint: 'The workbench was updated while DSH was running, so the components in this process no longer match the files on disk and Studio cannot start from them.',
      studioRestartHint: 'The workbench files were replaced while DSH was running. Save your work, then completely quit DSH (including the tray) and open it again.',
      studioCopyDiagnostic: 'Copy diagnostic', studioCopied: 'Diagnostic copied.', studioCopyFallback: 'Clipboard unavailable. Select the text below to copy it.', studioFailureDetails: 'Details', studioContact: 'Contact the developer', studioContactHint: 'Still stuck? Bring the diagnostic above when you reach out.',
      studioRetry: 'Try again', studioStopped: 'Video workspace stopped', studioStoppedHint: 'The editing service is not running. Restart it to continue; projects and media are untouched.', studioRestart: 'Restart workspace',
      studioTitle: 'No996 Studio',
      settingsLabel: 'Video Workbench',
      presetReady: 'Video editing mode: loaded', presetMissing: 'Video editing mode: not loaded —',
      archiveBanner: 'This project conversation is archived; its messages stay hidden until restored.', archiveRestore: 'Restore conversation', archiveRebind: 'Start a new conversation',
      authChecking: 'Checking sign-in…', loginTitle: 'Sign in', loggedIn: 'Signed in', logout: 'Sign out',
    };
    const zh = {
      panel: '视频创作', returnToDsh: '返回 DSH', presentation: '显示模式', focusMode: '沉浸模式', embeddedMode: '嵌入模式',
      envTitle: '剪辑环境',
      editingTargetOpen: '在剪辑区续聊', editingTargetRetry: '重试定位剪辑会话',
      editingTargetOpening: '正在定位会话…', editingTargetArchived: '恢复会话后可在剪辑区续聊',
      studioLoading: '正在启动不加班剪辑台…',
      studioFailed: '不加班剪辑台暂时没能启动',
      studioFailureHint: '剪辑工作台未能启动或连接，请先重试。',
      studioShellMismatch: '安装的剪辑台界面与运行组件不匹配，请检查插件安装，或复制诊断发给开发者。',
      studioSilentHint: '剪辑台在 20 秒内没有回应。重试会重新加载页面，未保存的内容可能丢失。',
      studioUpdateHint: '工作台在 DSH 运行期间被更新，当前进程里的组件与新文件已经不一致，无法从这里启动。',
      studioRestartHint: '工作台文件已更新，但 DSH 还在用更新前的版本。请保存工作，完全退出 DSH（含托盘）后重新打开。',
      studioCopyDiagnostic: '复制诊断', studioCopied: '已复制诊断。', studioCopyFallback: '无法使用剪贴板，请选中下方文本手动复制。', studioFailureDetails: '查看详情', studioContact: '联系开发者', studioContactHint: '还没解决？带上上面的诊断信息，开发者能更快定位。',
      studioRetry: '重试', studioStopped: '工作台已停止运行', studioStoppedHint: '视频编辑服务已断开。重新启动即可继续，项目和素材不受影响。', studioRestart: '重新启动工作台',
      studioTitle: '不加班剪辑台',
      settingsLabel: '不加班工作台',
      presetReady: '视频剪辑模式：已加载', presetMissing: '视频剪辑模式：未加载 —',
      archiveBanner: '这个项目的会话已归档，恢复前不显示历史消息。', archiveRestore: '恢复会话', archiveRebind: '新建会话',
      authChecking: '正在确认登录状态…', loginTitle: '登录', loggedIn: '已登录', logout: '退出',
    };
    const Panel = createStudioPanel(React);
    const SettingsSection = createNo996SettingsSection(React);
    // The real panel is rendered once and then only shown or hidden; `main`
    // receives a placeholder that reports selection (see panel-keepalive.mjs).
    const activation = createActivationStore();
    function PanelSeat() {
      const ref = React.useRef(null);
      React.useEffect(() => {
        activation.enter(ref.current);
        return () => activation.leave();
      }, []);
      return h('div', { ref, style: { width: '100%', height: '100%', minWidth: 0, minHeight: 0 } });
    }
    function PanelKeepAlive(props) {
      const [shown, setShown] = React.useState(activation.isActive());
      const [mounted, setMounted] = React.useState(activation.isActive());
      const box = React.useRef(null);
      React.useEffect(() => activation.subscribe(active => { setShown(active); if (active) setMounted(true); }), []);
      const { layout, navigation, returnLabel, modeLabel, focusLabel, embeddedLabel } = props;
      const mode = React.useSyncExternalStore(subscribeStudioPresentation, getStudioPresentation);
      const focus = mode === 'focus';
      // Keep the entire Windows titlebar outside the plugin overlay. Electron
      // owns its menus, drag region, and caption controls; the iframe starts below it.
      const desktopCaption = focus && (DESKTOP_PROTOCOL || navigator.windowControlsOverlay?.visible === true) && /^Win/i.test(navigator.platform);
      const captionOffset = desktopCaption ? 'max(40px, env(titlebar-area-height, 40px))' : '0px';
      const titleControl = {
        color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 6, minHeight: 27, maxWidth: '100%', padding: '2px 8px', font: 'inherit', fontSize: 12,
        cursor: 'pointer', whiteSpace: 'nowrap', WebkitAppRegion: 'no-drag',
      };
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
      if (!mounted) return null;
      return h('dialog', {
        ref: box, 'data-no996-presentation': focus ? 'focus' : 'embedded', 'data-no996-below-caption': desktopCaption ? '' : undefined,
        'aria-label': returnLabel ? 'No996 Studio' : undefined,
        onCancel: event => event.preventDefault(),
        style: {
          position: 'fixed', boxSizing: 'border-box', ...(focus ? { left: 0, top: captionOffset, bottom: 'auto', width: '100vw', height: `calc(100dvh - ${captionOffset})` } : {}),
          zIndex: focus ? 1000 : 30, pointerEvents: 'auto', display: shown ? 'flex' : 'none', flexDirection: 'column', overflow: 'hidden',
          margin: 0, padding: 0, border: 0, maxWidth: 'none', maxHeight: 'none', color: 'var(--dsw-alias-label-primary)',
          background: 'var(--dsw-alias-bg-base, #fff)', borderLeft: focus ? 0 : '1px solid var(--dsw-alias-separator, #0000)',
        },
      }, navigation && h('header', { 'data-no996-studio-chrome': 'panel-strip', style: {
        boxSizing: 'border-box', flex: '0 0 auto', display: 'flex', alignItems: 'center', background: 'var(--dsw-alias-bg-layer-1)',
        borderBottom: '1px solid var(--dsw-alias-separator)',
        minHeight: 34,
      } }, h('div', { style: {
        boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 6, padding: '0 8px', minWidth: 0,

      } }, h('button', { type: 'button', onClick: navigation.returnToDsh, 'data-no996-return-to-dsh': '', style: titleControl }, h('span', { 'aria-hidden': true }, '← '), returnLabel),
      h('select', { 'aria-label': modeLabel, 'data-no996-presentation-select': '', value: mode, onChange: event => setStudioPresentation(event.target.value), style: titleControl },
        h('option', { value: 'focus' }, focusLabel), h('option', { value: 'embedded' }, embeddedLabel)))), 
      h('div', { style: { flex: '1 1 auto', minHeight: 0, minWidth: 0 } }, h(Panel, props)));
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
        throw Object.assign(new Error(`HTTP ${response.status} (host)`), { code: safeCode, httpStatus: response.status, traceId });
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
    function PanelIcon({ size }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
        h('rect', { x: 3, y: 5, width: 18, height: 14, rx: 3, stroke: 'currentColor', strokeWidth: 1.7 }),
        h('path', { d: 'm10 9 5 3-5 3V9Z', fill: 'currentColor' }));
    }
    // Settings-nav icon: the official app icon verbatim (navy rounded square +
    // white glyph + orange arrow). It carries its own opaque background, so the
    // row mark reads identically in light and dark themes with no theme
    // sniffing — the bare ring glyph it replaces went invisible whenever the
    // theme guess was wrong and was too thin at 16px regardless.
    const NAV_ICON_SVG = appIconSvg
      .replace(/<title>.*?<\/title>|<desc>.*?<\/desc>/g, '')
      .replace('aria-labelledby="title desc"', 'aria-hidden="true"');
    function SettingsNavIcon({ size = 16 }) {
      const sized = NAV_ICON_SVG.replace('<svg ', `<svg width="${size}" height="${size}" `);
      return h('span', {
        style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size, overflow: 'hidden', borderRadius: Math.max(3, Math.round(size / 5)) },
        dangerouslySetInnerHTML: { __html: sized },
      });
    }
    function BrandSlotMark({ size = 22 }) {
      const dark = typeof document !== 'undefined'
        ? document.documentElement?.getAttribute('data-theme') !== 'light'
        : true;
      return h('span', {
        style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size },
        dangerouslySetInnerHTML: { __html: brandSvgMarkup({ dark, size }) },
      });
    }
    function BrandSlotName() {
      return h('span', { style: { fontWeight: 600, letterSpacing: '-0.01em' } }, '今天不加班');
    }
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'openfilm: dictionaries');
        const t = ctx.locale.bind(NS);
        // Panel entry first. Optional brand slots are single-seat and can throw
        // when DSH already owns them — that must never wipe 视频创作.
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL, locale: NS }, PanelSeat));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 21, locale: NS, label: () => t('panel') }, PanelIcon));
        const layout = ctx.get('layout');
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
        // `shell.overlay` is rendered for the whole frame lifetime, so the panel
        // it hosts survives page switches instead of reloading Studio each time.
        ctx.slots.inject('shell.overlay', () => {
          const liveLayout = ctx.get('layout');
          const navigation = typeof liveLayout?.selectPanel === 'function' ? trackStudioReturn(liveLayout, PANEL) : null;
          const unregister = ctx.slots.register({
            name: 'shell.overlay', id: 'no996-openfilm-panel', order: 0, locale: NS,
            inject: () => ({ startStudio, layout: liveLayout, navigation, returnLabel: t('returnToDsh'),
              modeLabel: t('presentation'), focusLabel: t('focusMode'), embeddedLabel: t('embeddedMode') }),
          }, PanelKeepAlive);
          return () => { navigation?.dispose(); unregister(); };
        });
        // Brand seats are optional. Single-seat brand slots throw when DSH
        // already owns them; keep failures local so the panel entry stays up.
        try {
          ctx.slots.inject('sidebar.brand.mark', () => {
            try { return ctx.slots.register({ name: 'sidebar.brand.mark', priority: 10 }, BrandSlotMark); }
            catch { return undefined; }
          });
          ctx.slots.inject('sidebar.brand.name', () => {
            try { return ctx.slots.register({ name: 'sidebar.brand.name', priority: 10 }, BrandSlotName); }
            catch { return undefined; }
          });
        } catch { /* optional seats missing on this DSH build */ }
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
        if (typeof document !== 'undefined' && typeof window !== 'undefined') {
          const install = () => {
            try {
              return installWorkspaceSwitch({
                document,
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
                    return response.json();
                  } finally { clearTimeout(timer); }
                },
              });
            } catch { return undefined; }
          };
          // Disposing the plugin must take the injected header back out; a bare
          // call would leave the switch behind until the page reloads.
          if (typeof ctx.effect === 'function') ctx.effect(install, 'openfilm: sidebar switch');
          else install();

          const installBrand = () => {
            try { return installSidebarBrand({ document }); } catch { return undefined; }
          };
          if (typeof ctx.effect === 'function') ctx.effect(installBrand, 'openfilm: sidebar brand');
          else installBrand();
        }
      },
    };
  },
});
