/** The two Studio status surfaces: starting and failed.
 *
 * These are render helpers, not stateful components: the panel owns the
 * copy/log state and passes it in, while the markup and interaction contract
 * stay here. Styles live in studio-status-styles.mjs and every user-facing
 * string comes from the panel's locale dictionary through `t`.
 */
import { isStudioDependencyFailure, safeStudioFailureCode, studioFailureSummary } from './panel-failure.mjs';

const LOG_ID = 'no996-failure-log';
const TITLE_ID = 'no996-failure-title';

export function createStudioStatusViews(React) {
  const h = React.createElement;
  const svg = (props, ...children) => h('svg', {
    width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, ...props,
  }, ...children);
  const icons = {
    alert: () => svg({ strokeWidth: 1.9 },
      h('circle', { cx: 12, cy: 12, r: 9 }),
      h('path', { d: 'M12 7.5v5' }),
      h('path', { d: 'M12 16h.01' })),
    retry: () => svg(null,
      h('path', { d: 'M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }),
      h('path', { d: 'M3 3v5h5' }),
      h('path', { d: 'M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16' }),
      h('path', { d: 'M16 21v-5h5' })),
    copy: () => svg(null, h('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }), h('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })),
    check: () => svg(null, h('polyline', { points: '20 6 9 17 4 12' })),
    send: () => svg(null, h('line', { x1: 22, y1: 2, x2: 11, y2: 13 }), h('polygon', { points: '22 2 15 22 11 13 2 9 22 2' })),
    log: () => svg(null,
      h('path', { d: 'M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z' }),
      h('path', { d: 'M14 3v5h4' }),
      h('path', { d: 'M9 12h6' }),
      h('path', { d: 'M9 16h4' })),
    chevronDown: () => svg({ width: 12, height: 12 }, h('polyline', { points: '6 9 12 15 18 9' })),
    mark: () => svg({ width: 44, height: 44 }, h('rect', { x: 2, y: 4, width: 20, height: 16, rx: 4 }), h('path', { d: 'M10 9l5 3-5 3V9z', fill: 'currentColor', stroke: 'none' })),
  };
  // Each character gets its own span so the connection line can ripple.
  const wave = text => Array.from(text).map((character, index) => h('span', {
    key: index, className: 'n996s-wave-char',
    style: { animationDelay: `${(index * 0.08).toFixed(2)}s` },
  }, character === ' ' ? '\u00a0' : character));

  function renderLoading({ t, brandIcon, recover, recoverLabel, preset }) {
    const hint = t('studioLoadingHint');
    return h('div', { className: 'n996s-stage', role: 'status', 'data-no996-status': 'loading' },
      h('div', { className: 'n996s-loading' },
        h('h1', { className: 'n996s-sr-only' }, t('studioLoading')),
        h('p', { className: 'n996s-sr-only' }, t('studioLoadingDesc')),
        h('div', { className: 'n996s-loader-wrap', 'aria-hidden': true },
          h('div', { className: 'n996s-loader-box' }, brandIcon ?? icons.mark())),
        h('div', { className: 'n996s-progress', 'aria-hidden': true }, h('span', null)),
        h('p', { className: 'n996s-loading-status' },
          h('span', { className: 'n996s-sr-only' }, hint),
          h('span', { className: 'n996s-wave', 'aria-hidden': true }, wave(hint))),
        typeof recover === 'function' ? h('button', { type: 'button', className: 'n996s-recover', onClick: recover }, recoverLabel) : null,
        preset && !preset.ok
          ? h('p', { className: 'n996s-preset' }, `${t('presetMissing')} ${String(preset.detail || '').slice(0, 120)}`)
          : null));
  }

  function renderFailure({
    t, code = 'PANEL_BOOTSTRAP_FAILED', httpStatus, traceId, attempt = 0,
    onRetry, recover, recoverLabel, copyStatus = '', showLog = false,
    onCopySummary, onToggleLog,
  }) {
    const safeCode = safeStudioFailureCode(code);
    const summary = studioFailureSummary({ code: safeCode, httpStatus, traceId, attempt });
    const dependency = isStudioDependencyFailure(safeCode);
    const descKey = dependency ? safeCode : safeCode === 'IFRAME_SILENT_TIMEOUT' ? 'studioSilentHint'
      : safeCode === 'OFFICIAL_SHELL_UNAVAILABLE' ? 'studioShellMismatch'
        : safeCode === 'RESTART_REQUIRED' ? 'studioRestartHint' : 'studioErrorDesc';
    const copied = copyStatus === 'studioCopied';
    const codeLine = `${t('studioErrorCode')}: ${Number.isInteger(httpStatus) ? `HTTP ${httpStatus}` : safeCode}`;
    const logToggle = h('button', {
      type: 'button', className: 'n996s-btn n996s-btn--glass',
      'aria-expanded': showLog, 'aria-controls': LOG_ID, onClick: onToggleLog,
    }, icons.log(), t(showLog ? 'studioFailureDetailsHide' : 'studioFailureDetails'),
    h('span', { className: 'n996s-chev', 'data-open': showLog ? '' : undefined, 'aria-hidden': true }, icons.chevronDown()));
    const logContent = h('div', {
      id: LOG_ID, className: 'n996s-log',
      'data-open': showLog ? '' : undefined, 'aria-hidden': !showLog,
    },
    h('div', { className: 'n996s-log-clip' },
      h('div', { className: 'n996s-log-body' },
        h('p', { className: 'n996s-log-desc' }, t(descKey)),
        h('pre', { className: 'n996s-pre', role: 'region', 'aria-label': t('studioDiagnosticLog') }, summary),
        h('div', { className: 'n996s-log-actions' },
          h('button', {
            type: 'button', className: 'n996s-text-btn',
            'data-copied': copied ? '' : undefined,
            onClick: () => onCopySummary?.(summary),
          }, copied ? icons.check() : icons.copy(), copied ? t('studioCopied') : t('studioCopyDiagnostic')),
          h('a', { className: 'n996s-text-btn', href: 'https://github.com/NewbieCheng/dsh-no996-editor/issues', target: '_blank', rel: 'noreferrer' },
            icons.send(), t('studioContact'))),
        copyStatus === 'studioCopyFallback'
          ? h('p', { className: 'n996s-copied', role: 'status' }, t('studioCopyFallback'))
          : null,
        h('div', { className: 'n996s-log-meta' },
          h('span', null, codeLine),
          h('span', { className: 'n996s-brand' }, t('studioFooter'))))));
    return h('div', { className: 'n996s-stage', 'data-no996-status': 'failure' },
      h('section', { className: 'n996s-card', 'aria-labelledby': TITLE_ID },
        h('div', { className: 'n996s-cute-icon', 'aria-hidden': true }, icons.alert()),
        h('h2', { id: TITLE_ID, className: 'n996s-title', role: 'alert' }, t(dependency ? 'studioFailed' : 'studioFailedTitle')),
        h('p', { className: 'n996s-restart' }, h('strong', null, t(dependency || safeCode === 'OFFICIAL_SHELL_UNAVAILABLE' ? descKey : 'studioRestartDsh'))),
        h('div', { className: 'n996s-actions' },
          h('button', { type: 'button', className: 'n996s-btn n996s-btn--glass n996s-btn--accent', onClick: onRetry },
            icons.retry(), t(dependency ? 'studioRecheck' : 'studioRetry')),
          logToggle),
        typeof recover === 'function' ? h('button', { type: 'button', className: 'n996s-recover', onClick: recover }, recoverLabel) : null,
        logContent));
  }

  return { renderLoading, renderFailure };
}
