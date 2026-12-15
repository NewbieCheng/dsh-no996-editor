// Select and Combobox: the settings page never uses a native <select>.
//
// The project scope list can hold dozens of entries, so the combobox adds a
// search field, grouped options and full keyboard navigation. Both controls are
// plain divs/buttons inside a relative wrapper (no portal, no react-dom), which
// is what the host settings seat can render.
export function createSelectControls(React, { Icon }) {
  const h = React.createElement;
  const S = 'data-no996-settings';

  const normalize = option => (typeof option === 'string' ? { value: option, label: option } : option);

  function useDismiss(open, close) {
    React.useEffect(() => {
      if (!open || typeof document === 'undefined') return undefined;
      const onPointer = event => {
        const target = event.target;
        if (typeof target?.closest === 'function' && !target.closest(`[${S}="select"]`)) close();
      };
      document.addEventListener('mousedown', onPointer);
      return () => document.removeEventListener('mousedown', onPointer);
    }, [open]);
    return undefined;
  }

  function Select({
    value, options, onChange, ariaLabel, placeholder = '请选择',
    searchable = false, disabled = false, emptyText = '没有可选项',
  }) {
    const items = (options || []).map(normalize);
    const selected = items.find(option => option.value === value) || null;
    const [open, setOpen] = React.useState(false);
    const [query, setQuery] = React.useState('');
    const [active, setActive] = React.useState(0);

    useDismiss(open, () => setOpen(false));

    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? items.filter(option => `${option.label} ${option.hint || ''} ${option.group || ''}`.toLowerCase().includes(needle))
      : items;

    const openMenu = () => {
      setOpen(true);
      setQuery('');
      const index = items.findIndex(option => option.value === value);
      setActive(index >= 0 ? index : 0);
    };
    const choose = option => {
      if (!option) return;
      onChange(option.value);
      setOpen(false);
      setQuery('');
    };

    const onKeyDown = event => {
      if (event.key === 'Escape') { setOpen(false); return; }
      if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault();
        openMenu();
        return;
      }
      if (!open) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActive(index => Math.min(filtered.length - 1, index + 1));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActive(index => Math.max(0, index - 1));
      } else if (event.key === 'Home') {
        event.preventDefault();
        setActive(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        setActive(Math.max(0, filtered.length - 1));
      } else if (event.key === 'Enter') {
        event.preventDefault();
        choose(filtered[active]);
      }
    };

    let lastGroup = null;
    const optionNodes = [];
    filtered.forEach((option, index) => {
      if (option.group && option.group !== lastGroup) {
        optionNodes.push(h('div', { key: `group-${option.group}`, [S]: 'select-group' }, option.group));
        lastGroup = option.group;
      }
      optionNodes.push(h('div', {
        key: `${option.value}-${index}`, role: 'option',
        'aria-selected': option.value === value ? 'true' : 'false',
        [S]: 'select-option',
        ...(index === active ? { [`${S}-active`]: '1' } : {}),
        ...(option.value === value ? { [`${S}-selected`]: '1' } : {}),
        onMouseDown: event => event.preventDefault(),
        onMouseEnter: () => setActive(index),
        onClick: () => choose(option),
      },
        h('span', { [S]: 'select-option-label' }, option.label),
        option.hint ? h('span', { [S]: 'select-option-hint' }, option.hint) : null,
        option.value === value ? h(Icon, { name: 'check', size: 12 }) : null,
      ));
    });

    return h('div', {
      [S]: 'select',
      ...(open ? { [`${S}-open`]: '1' } : {}),
      ...(disabled ? { [`${S}-disabled`]: '1' } : {}),
    },
      h('button', {
        [S]: 'select-trigger', type: 'button', 'aria-label': ariaLabel,
        'aria-haspopup': 'listbox', 'aria-expanded': open ? 'true' : 'false',
        disabled, onClick: () => (open ? setOpen(false) : openMenu()), onKeyDown,
      },
        h('span', {
          [S]: 'select-value',
          ...(selected ? {} : { [`${S}-placeholder`]: '1' }),
        }, selected ? selected.label : placeholder),
        h(Icon, { name: 'chevron', size: 12 }),
      ),
      open ? h('div', { [S]: 'select-pop', role: 'listbox', 'aria-label': ariaLabel },
        searchable ? h('div', { [S]: 'select-search' },
          h(Icon, { name: 'search', size: 12 }),
          h('input', {
            [S]: 'select-search-input', type: 'text', value: query,
            placeholder: '搜索…', 'aria-label': `${ariaLabel}搜索`,
            autoFocus: true, onKeyDown,
            onChange: event => { setQuery(event.target.value); setActive(0); },
          }),
        ) : null,
        filtered.length ? h('div', { [S]: 'select-list' }, optionNodes)
          : h('div', { [S]: 'select-empty' }, emptyText),
      ) : null,
    );
  }

  return { Select };
}
