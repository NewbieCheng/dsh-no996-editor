/** The two Studio status surfaces: starting and failed.
 *
 * These are render helpers, not stateful components: the panel owns the
 * copy/log state and passes it in, while the markup and interaction contract
 * stay here. Styles live in studio-status-styles.mjs and every user-facing
 * string comes from the panel's locale dictionary through `t`.
 */
import { safeStudioFailureCode, studioFailureSummary } from './panel-failure.mjs';

const LOG_ID = 'no996-failure-log';

export function createStudioStatusViews(React) {
  const h = React.createElement;
  const svg = (props, ...children) => h('svg', {
    width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, ...props,
  }, ...children);
  const icons = {
    warn: () => svg(null, h('circle', { cx: 12, cy: 12, r: 10 }), h('line', { x1: 12, y1: 8, x2: 12, y2: 12 }), h('line', { x1: 12, y1: 16, x2: 12.01, y2: 16 })),
    retry: () => svg(null, h('path', { d: 'M21.5 2v6h-6' }), h('path', { d: 'M21.34 15.57a10 10 0 1 1-.92-10.39l5.42-5.42' })),
    contact: () => svg(null, h('path', { d: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z' })),
    copy: () => svg(null, h('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }), h('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })),
    chevron: () => svg({ width: 12, height: 12 }, h('polyline', { points: '9 18 15 12 9 6' })),
    mark: () => svg({ width: 44, height: 44 }, h('rect', { x: 2, y: 4, width: 20, height: 16, rx: 4 }), h('path', { d: 'M10 9l5 3-5 3V9z', fill: 'currentColor', stroke: 'none' })),
  };

  function renderLoading({ t, brandIcon, recover, recoverLabel, preset }) {
    return h('div', { className: 'n996s-stage', role: 'status', 'data-no996-status': 'loading' },
      h('div', { className: 'n996s-loading' },
        h('div', { className: 'n996s-loader-wrap', 'aria-hidden': true },
          h('div', { className: 'n996s-loader-box' }, brandIcon ?? icons.mark())),
        h('h1', { className: 'n996s-loading-title' }, t('studioLoading')),
        h('p', { className: 'n996s-loading-sub' }, t('studioLoadingDesc')),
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
    return h('div', { className: 'n996s-stage', 'data-no996-status': 'failure' },
      h('section', { className: 'n996s-card', 'aria-labelledby': `${LOG_ID}-title` },
        h('span', { className: 'n996s-badge' },
          icons.warn(),
          `${t('studioStatusFailed')}${Number.isInteger(httpStatus) ? ` · HTTP ${httpStatus}` : ''}`),
        h('h2', { id: `${LOG_ID}-title`, className: 'n996s-title', role: 'alert' }, t('studioErrorTitle')),
        h('p', { className: 'n996s-sub' }, t(descKey)),
        h('ol', { className: 'n996s-steps' },
          [t('studioStep1'), t('studioStep2'), t('studioStep3')].map((line, index) => h('li', { key: index, className: 'n996s-step' },
            h('span', { className: 'n996s-step-num', 'aria-hidden': true }, String(index + 1)),
            h('span', null, line)))),
        h('div', { className: 'n996s-actions' },
          h('button', { type: 'button', className: 'n996s-btn n996s-btn--primary', onClick: onRetry },
            icons.retry(), t('studioRetry')),
          h('button', { type: 'button', className: 'n996s-btn n996s-btn--secondary', onClick: () => onCopySummary?.(summary) },
            icons.copy(), t('studioCopyDiagnostic')),
          h('a', { className: 'n996s-btn n996s-btn--tertiary', href: 'https://github.com/NewbieCheng/dsh-no996-editor/issues', target: '_blank', rel: 'noreferrer' },
            icons.contact(), t('studioContact'))),
        typeof recover === 'function' ? h('button', { type: 'button', className: 'n996s-recover', onClick: recover }, recoverLabel) : null,
        h('div', { className: 'n996s-copied', role: 'status', 'aria-live': 'polite' }, copyStatus ? t(copyStatus) : ''),
        h('div', { className: 'n996s-disclosure' },
          h('button', {
            type: 'button', className: 'n996s-toggle', 'aria-expanded': showLog, 'aria-controls': LOG_ID,
            onClick: onToggleLog,
          },
          icons.chevron(),
          t(showLog ? 'studioFailureDetailsHide' : 'studioFailureDetails')),
          h('div', { id: LOG_ID, className: 'n996s-log', 'data-open': showLog ? '' : undefined, 'aria-hidden': !showLog },
            h('div', { className: 'n996s-log-clip' },
              h('div', { className: 'n996s-log-card' },
                h('div', { className: 'n996s-log-head' },
                  h('span', null, t('studioDiagnosticLog')),
                  h('button', { type: 'button', className: 'n996s-log-copy', onClick: () => onCopySummary?.(summary) },
                    icons.copy(), t('studioCopyDiagnostic'))),
                h('pre', { className: 'n996s-pre' }, summary),
                h('div', { className: 'n996s-log-foot' }, t('studioContactHint')))))),
        h('footer', { className: 'n996s-card-footer' },
          h('span', null, `${t('studioErrorCode')}: ${Number.isInteger(httpStatus) ? `HTTP ${httpStatus}` : safeCode}`),
          h('span', { className: 'n996s-brand' }, t('studioFooter')))));
  }

  return { renderLoading, renderFailure };
}
