// Shared settings primitives for the workbench settings page.
//
// Hard constraints carried over from the old single-file section:
// - plain React.createElement only (no JSX, no react-dom, no portal);
// - every component marks itself with `data-no996-settings` attributes so the
//   stylesheet stays scoped and tests can pin semantics;
// - no hooks beyond useState/useEffect/useCallback/useSyncExternalStore, so the
//   node test harness can render the tree with a tiny React stub.
export function createSettingsKit(React) {
  const h = React.createElement;
  const S = 'data-no996-settings';

  // One path per glyph, drawn with the same 24x24 stroke grid.
  const ICONS = {
    dot: 'M12 12h.01',
    chevron: 'm9 18 6-6-6-6',
    close: 'M18 6 6 18 M6 6l12 12',
    check: 'm5 12 5 5L20 7',
    user: 'M20 21a8 8 0 0 0-16 0 M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
    wallet: 'M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2 M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3 M21 11h-5a2 2 0 0 0 0 4h5z',
    home: 'M3 10.5 12 3l9 7.5 M5 9.5V21h14V9.5',
    palette: 'M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7 2 2 0 0 1 1-3.8h2A5 5 0 0 0 22 8c0-2.8-4.5-5-10-5Z M7 10h.01 M9 6h.01 M14 6h.01 M17 10h.01',
    sparkles: 'm12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8Z M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9Z',
    box: 'm12 3 8 4.5v9L12 21l-8-4.5v-9Z M12 12l8-4.5 M12 12v9 M12 12 4 7.5',
    sliders: 'M4 6h10 M18 6h2 M4 12h4 M12 12h8 M4 18h12 M20 18h0 M14 4v4 M8 10v4 M16 16v4',
    image: 'M4 4h16v16H4z M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3 M4 16l5-5 4 4 3-3 4 4',
    mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z M5 11a7 7 0 0 0 14 0 M12 18v3',
    layers: 'm12 3 9 5-9 5-9-5Z M3 13l9 5 9-5 M3 17l9 5 9-5',
    download: 'M12 3v12 M7 10l5 5 5-5 M4 21h16',
    upload: 'M12 16V4 M7 9l5-5 5 5 M4 21h16',
    refresh: 'M20 11a8 8 0 1 0-2 6 M20 4v7h-7',
    trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14 M10 11v6 M14 11v6',
    edit: 'M4 20h4L20 8l-4-4L4 16Z M14 6l4 4',
    plus: 'M12 5v14 M5 12h14',
    search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z M21 21l-4.3-4.3',
    logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9',
    login: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4 M10 17l5-5-5-5 M15 12H3',
    info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 11v5 M12 8h.01',
    folder: 'M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
    shield: 'M12 3 20 6v6c0 5-4 8-8 9-4-1-8-4-8-9V6Z M9 12l2 2 4-4',
    globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M3 12h18 M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18Z',
    screen: 'M3 4h18v12H3z M8 20h8 M12 16v4',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  };

  function Icon({ name, size = 14, strokeWidth = 1.8 }) {
    return h('svg', {
      [S]: 'icon', width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
      stroke: 'currentColor', strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round',
      'aria-hidden': true, focusable: 'false',
    }, h('path', { d: ICONS[name] || ICONS.dot }));
  }

  function Card({ title, hint, action, children, tone }) {
    return h('section', { [S]: 'card', ...(tone ? { [`${S}-tone`]: tone } : {}) },
      (title || action) ? h('header', { [S]: 'card-head' },
        h('div', { [S]: 'card-titles' },
          title ? h('h3', { [S]: 'card-title' }, title) : null,
          hint ? h('p', { [S]: 'card-hint' }, hint) : null,
        ),
        action ? h('div', { [S]: 'card-action' }, action) : null,
      ) : null,
      h('div', { [S]: 'card-body' }, children),
    );
  }

  function Row({ label, detail, badge, children, leading }) {
    return h('div', { [S]: 'row' },
      leading ? h('div', { [S]: 'row-leading' }, leading) : null,
      h('div', { [S]: 'row-main' },
        h('div', { [S]: 'row-label' }, label, badge || null),
        detail ? h('div', { [S]: 'row-detail' }, detail) : null,
      ),
      children ? h('div', { [S]: 'row-action' }, children) : null,
    );
  }

  function Badge({ tone = 'idle', children }) {
    return h('span', { [S]: 'badge', [`${S}-tone`]: tone }, children);
  }

  function Btn({ variant = 'ghost', size = 'md', icon, children, ...rest }) {
    return h('button', {
      [S]: 'btn', [`${S}-variant`]: variant, [`${S}-size`]: size, type: 'button', ...rest,
    },
      icon ? h(Icon, { name: icon }) : null,
      children ? h('span', { [S]: 'btn-label' }, children) : null,
    );
  }

  function IconButton({ icon, label, ...rest }) {
    return h('button', {
      [S]: 'icon-btn', type: 'button', 'aria-label': label, title: label, ...rest,
    }, h(Icon, { name: icon }));
  }

  function Switch({ checked, onChange, label, disabled }) {
    return h('button', {
      [S]: 'switch', type: 'button', role: 'switch', 'aria-label': label,
      'aria-checked': checked ? 'true' : 'false',
      ...(checked ? { [`${S}-on`]: '1' } : {}),
      disabled,
      onClick: () => onChange(!checked),
    }, h('span', { [S]: 'switch-knob' }));
  }

  function Tabs({ items, value, onChange, label = '设置分页' }) {
    const onKeyDown = event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index = items.findIndex(item => item.id === value);
      const next = event.key === 'Home' ? 0
        : event.key === 'End' ? items.length - 1
          : event.key === 'ArrowRight' ? (index + 1) % items.length
            : (index - 1 + items.length) % items.length;
      onChange(items[next].id);
      const tabs = event.currentTarget?.parentElement?.querySelectorAll?.('[role="tab"]');
      tabs?.[next]?.focus?.();
    };
    return h('div', { [S]: 'tabs', role: 'tablist', 'aria-label': label },
      items.map(item => h('button', {
        key: item.id, [S]: 'tab', type: 'button', role: 'tab',
        'aria-selected': item.id === value ? 'true' : 'false',
        ...(item.id === value ? { [`${S}-active`]: '1' } : {}),
        onClick: () => onChange(item.id),
        onKeyDown,
      }, item.label)),
    );
  }

  function Segmented({ value, options, onChange, label }) {
    return h('div', { [S]: 'segmented', role: 'radiogroup', 'aria-label': label },
      options.map(option => h('button', {
        key: option.value, [S]: 'segment', type: 'button', role: 'radio',
        'aria-checked': option.value === value ? 'true' : 'false',
        ...(option.value === value ? { [`${S}-active`]: '1' } : {}),
        onClick: () => onChange(option.value),
      }, option.label)),
    );
  }

  function Disclosure({ title, summary, count, children, defaultOpen = false }) {
    const [open, setOpen] = React.useState(defaultOpen);
    return h('div', { [S]: 'disclosure' },
      h('button', {
        [S]: 'disclosure-head', type: 'button', 'aria-expanded': open ? 'true' : 'false',
        ...(open ? { [`${S}-open`]: '1' } : {}),
        onClick: () => setOpen(current => !current),
      },
        h('span', { [S]: 'disclosure-title' }, title,
          typeof count === 'number' ? h('span', { [S]: 'count' }, count) : null),
        summary ? h('span', { [S]: 'disclosure-summary' }, summary) : null,
        h(Icon, { name: 'chevron', size: 12 }),
      ),
      open ? h('div', { [S]: 'disclosure-body' }, children) : null,
    );
  }

  function Progress({ value, label }) {
    const percent = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
    return h('div', {
      [S]: 'progress', role: 'progressbar', 'aria-label': label || '进度',
      'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent,
    }, h('div', { [S]: 'progress-fill', style: { width: `${percent}%` } }));
  }

  function EmptyState({ icon = 'info', title, hint, action }) {
    return h('div', { [S]: 'empty' },
      h('span', { [S]: 'empty-icon' }, h(Icon, { name: icon, size: 18 })),
      h('div', { [S]: 'empty-title' }, title),
      hint ? h('p', { [S]: 'empty-hint' }, hint) : null,
      action ? h('div', { [S]: 'empty-action' }, action) : null,
    );
  }

  function Avatar({ name }) {
    const initial = String(name || '不').trim().slice(0, 1).toUpperCase() || '不';
    return h('span', { [S]: 'avatar', 'aria-hidden': true }, initial);
  }

  function Modal({ title, subtitle, icon, onClose, children, footer }) {
    return h('div', {
      [S]: 'modal-backdrop',
      onClick: event => { if (event.target === event.currentTarget) onClose(); },
    },
      h('div', { [S]: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('header', { [S]: 'modal-head' },
          icon ? h('span', { [S]: 'modal-icon' }, h(Icon, { name: icon, size: 18 })) : null,
          h('div', { [S]: 'modal-titles' },
            h('h2', { [S]: 'modal-title' }, title),
            subtitle ? h('p', { [S]: 'modal-subtitle' }, subtitle) : null,
          ),
          h(IconButton, { icon: 'close', label: '关闭', onClick: onClose }),
        ),
        h('div', { [S]: 'modal-body' }, children),
        footer ? h('footer', { [S]: 'modal-actions' }, footer) : null,
      ),
    );
  }

  function Field({ label, hint, error, children }) {
    return h('div', { [S]: 'field' },
      h('span', { [S]: 'field-label' }, label),
      children,
      hint ? h('span', { [S]: 'field-hint' }, hint) : null,
      error ? h('span', { [S]: 'field-error' }, error) : null,
    );
  }

  function Input(props) {
    return h('input', { [S]: 'input', ...props });
  }

  function Textarea(props) {
    return h('textarea', { [S]: 'input', ...props });
  }

  function Skeleton({ rows = 3 }) {
    return h('div', { [S]: 'skeleton', 'aria-hidden': true },
      Array.from({ length: rows }, (_, index) => h('span', {
        key: index, [S]: 'skeleton-line',
        style: { width: `${[92, 78, 60][index % 3]}%` },
      })),
    );
  }

  function Notice({ tone = 'info', children }) {
    return h('p', { [S]: 'notice', [`${S}-tone`]: tone }, children);
  }

  return {
    S, Icon, Card, Row, Badge, Btn, IconButton, Switch, Tabs, Segmented,
    Disclosure, Progress, EmptyState, Avatar, Modal, Field, Input, Textarea,
    Skeleton, Notice,
  };
}
