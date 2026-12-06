// Wallet display: one formatter and one compact chip.
//
// The numbers come from the Host's cached workbench balance (see
// `balanceFromPrefs`); nothing here calls the network. The chip is deliberately
// explicit about being a cache instead of pretending to be a live balance.
export function formatPoints(value) {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return number.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
}

export function formatCachedAt(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function createCreditChip(React, { Icon }) {
  const h = React.createElement;
  const S = 'data-no996-settings';

  function Line({ label, value, hint }) {
    return h('div', { [S]: 'credit-line' },
      h('span', { [S]: 'credit-line-label' }, label),
      h('span', { [S]: 'credit-line-value' }, hint || formatPoints(value)),
    );
  }

  return function CreditChip({ wallet, loggedIn, onReload, busy }) {
    const [open, setOpen] = React.useState(false);
    const available = wallet?.available_points;
    const cachedAt = formatCachedAt(wallet?.cached_at);
    return h('div', { [S]: 'credit' },
      h('button', {
        [S]: 'credit-chip', type: 'button',
        'aria-expanded': open ? 'true' : 'false', 'aria-label': '积分明细',
        onClick: () => setOpen(current => !current),
      },
        h(Icon, { name: 'wallet', size: 14 }),
        h('span', { [S]: 'credit-label' }, '积分'),
        h('strong', { [S]: 'credit-value' }, formatPoints(available)),
        h(Icon, { name: 'chevron', size: 12 }),
      ),
      open ? h('div', { [S]: 'credit-pop', role: 'dialog', 'aria-label': '积分明细' },
        h('div', { [S]: 'credit-pop-head' },
          h('div', null,
            h('div', { [S]: 'credit-pop-title' }, loggedIn ? '可用积分' : '尚未登录'),
            h('div', { [S]: 'credit-pop-sub' }, loggedIn ? (cachedAt ? `本地缓存 · ${cachedAt}` : '本地缓存') : '登录不加班账号后显示积分'),
          ),
          onReload ? h('button', {
            [S]: 'icon-btn', type: 'button', 'aria-label': '刷新积分缓存', title: '重新读取本地缓存',
            disabled: busy, onClick: onReload,
          }, h(Icon, { name: 'refresh', size: 13 })) : null,
        ),
        h('div', { [S]: 'credit-lines' },
          h(Line, { label: '可用积分', value: available }),
          h(Line, { label: '永久积分', value: wallet?.points_balance }),
          h(Line, { label: '本周期积分', value: wallet?.period_points_balance }),
          h(Line, { label: '专家积分', value: wallet?.expert_points_balance }),
        ),
        wallet?.period_expires_at
          ? h('div', { [S]: 'credit-foot' }, `周期积分到期：${String(wallet.period_expires_at).slice(0, 10)}`)
          : null,
      ) : null,
    );
  };
}
