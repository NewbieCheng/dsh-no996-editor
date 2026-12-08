/** The two Studio status surfaces: starting and failed.
 *
 * These are render helpers, not stateful components: the panel owns the
 * copy/log state and passes it in, while the markup and interaction contract
 * stay here. Styles live in studio-status-styles.mjs and every user-facing
 * string comes from the panel's locale dictionary through `t`.
 */
import { safeStudioFailureCode, studioFailureSummary } from './panel-failure.mjs';

const LOG_ID = 'no996-failure-log';
const TITLE_ID = 'no996-failure-title';

export function createStudioStatusViews(React) {
  const h = React.createElement;
  const svg = (props, ...children) => h('svg', {
    width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, ...props,
  }, ...children);
  const icons = {
    sadWarn: () => svg(null,
      h('circle', { cx: 12, cy: 12, r: 10 }),
      h('path', { d: 'M8 16c1.5-1.5 6.5-1.5 8 0' }),
      h('path', { d: 'M17 8v2' }),
      h('path', { d: 'M12 7v6' }),
      h('path', { d: 'M12 16h.01' })),
    retry: () => svg(null,
      h('path', { d: 'M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }),
      h('path', { d: 'M3 3v5h5' }),
      h('path', { d: 'M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16' }),
      h('path', { d: 'M16 21v-5h5' })),
    copy: () => svg(null, h('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }), h('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })),
    check: () => svg(null, h('polyline', { points: '20 6 9 17 4 12' })),
    send: () => svg(null, h('line', { x1: 22, y1: 2, x2: 11, y2: 13 }), h('polygon', { points: '22 2 15 22 11 13 2 9 22 2' })),
    bulb: () => svg(null,
      h('path', { d: 'M9 18h6' }),
      h('path', { d: 'M10 22h4' }),
      h('path', { d: 'M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1.02.37 1.95 1.5 3.5.76.76 1.23 1.52 1.41 2.5' })),
    chevron: () => svg({ width: 14, height: 14 }, h('polyline', { points: '9 18 15 12 9 6' })),
    mark: () => svg({ width: 44, height: 44 }, h('rect', { x: 2, y: 4, width: 20, height: 16, rx: 4 }), h('path', { d: 'M10 9l5 3-5 3V9z', fill: 'currentColor', stroke: 'none' })),
  };

  function renderLoading({ t, brandIcon, recover, recoverLabel, preset }) {
    return h('div', { className: 'n996s-stage', role: 'status', 'data-no996-status': 'loading' },
      h('div', { className: 'n996s-loading' },
        h('h1', { className: 'n996s-sr-only' }, t('studioLoading')),
        h('p', { className: 'n996s-sr-only' }, t('studioLoadingDesc')),
        h('div', { className: 'n996s-loader-wrap', 'aria-hidden': true },
          h('div', { className: 'n996s-loader-box' }, brandIcon ?? icons.mark())),
        h('div', { className: 'n996s-progress', 'aria-hidden': true }, h('span', null)),
        h('p', { className: 'n996s-loading-status' }, t('studioLoadingHint')),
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
    const descKey = safeCode === 'IFRAME_SILENT_TIMEOUT' ? 'studioSilentHint'
      : safeCode === 'OFFICIAL_SHELL_UNAVAILABLE' ? 'studioShellMismatch'
        : safeCode === 'RESTART_REQUIRED' ? 'studioRestartHint' : 'studioErrorDesc';
    const copied = copyStatus === 'studioCopied';
    return h('div', { className: 'n996s-stage', 'data-no996-status': 'failure' },
      h('section', { className: 'n996s-card', 'aria-labelledby': TITLE_ID },
        h('div', { className: 'n996s-cute-icon', 'aria-hidden': true }, icons.sadWarn()),
        h('h2', { id: TITLE_ID, className: 'n996s-title', role: 'alert' }, t('studioErrorTitle')),
        h('p', { className: 'n996s-sub' }, t(descKey)),
        h('div', { className: 'n996s-advice' },
          h('span', { className: 'n996s-advice-icon', 'aria-hidden': true }, icons.bulb()),
          h('div', { className: 'n996s-advice-text' },
            h('p', null, t('studioStep1')),
            h('p', null, h('strong', null, t('studioStep2'))),
            h('p', null, t('studioStep3')))),
        h('div', { className: 'n996s-actions' },
          h('button', { type: 'button', className: 'n996s-btn n996s-btn--primary', onClick: onRetry },
            icons.retry(), t('studioRetry')),
          h('div', { className: 'n996s-secondary' },
            h('button', {
              type: 'button', className: 'n996s-text-btn',
              'data-copied': copied ? '' : undefined,
              onClick: () => onCopySummary?.(summary),
            },
            copied ? icons.check() : icons.copy(),
            copied ? t('studioCopied') : t('studioCopyDiagnostic')),
            h('a', { className: 'n996s-text-btn', href: 'https://github.com/NewbieCheng/dsh-no996-editor/issues', target: '_blank', rel: 'noreferrer' },
              icons.send(), t('studioContact')))),
        copyStatus === 'studioCopyFallback'
          ? h('p', { className: 'n996s-copied', role: 'status' }, t('studioCopyFallback'))
          : null,
        typeof recover === 'function' ? h('button', { type: 'button', className: 'n996s-recover', onClick: recover }, recoverLabel) : null,
        h('div', { className: 'n996s-log-panel' },
          h('button', {
            type: 'button', className: 'n996s-log-toggle',
            'aria-expanded': showLog, 'aria-controls': LOG_ID, onClick: onToggleLog,
          },
          icons.chevron(),
          t(showLog ? 'studioFailureDetailsHide' : 'studioFailureDetails')),
          h('div', { id: LOG_ID, className: 'n996s-log', 'data-open': showLog ? '' : undefined, 'aria-hidden': !showLog },
            h('div', { className: 'n996s-log-clip' },
              h('pre', { className: 'n996s-pre', role: 'region', 'aria-label': t('studioDiagnosticLog') }, summary)))),
        h('div', { className: 'n996s-footer-code' },
          h('span', null, `${t('studioErrorCode')}: ${Number.isInteger(httpStatus) ? `HTTP ${httpStatus}` : safeCode}`),
          h('span', { className: 'n996s-brand' }, t('studioFooter')))));
  }

  return { renderLoading, renderFailure };
}
