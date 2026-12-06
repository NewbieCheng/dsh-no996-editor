// The sign-in dialog: account + password + click captcha, in one scrollable
// modal. No portal: the modal is a fixed overlay rendered in place.
export function createLoginDialog(React, kit) {
  const h = React.createElement;
  const S = 'data-no996-settings';
  const { Modal, Field, Input, Btn, IconButton, Notice } = kit;

  const ICON_LABEL = {
    fish: '鱼', cake: '蛋糕', egg: '蛋', milk: '牛奶', chili: '辣椒', potato: '土豆',
    chocolate: '巧克力', garlic: '蒜', scallion: '葱', mint: '薄荷', snow_lotus: '雪莲',
    sweet_potato: '红薯', bean: '豆子',
  };

  function captchaHint(prompt, iconTarget) {
    const icon = ICON_LABEL[iconTarget] || '图标';
    if (prompt === 'click_largest') return `请点击最大的${icon}`;
    if (prompt === 'click_smallest') return `请点击最小的${icon}`;
    if (prompt === 'click_second_smallest') return `请点击第二小的${icon}`;
    if (prompt === 'click_icon') return `请点击图中的${icon}`;
    if (prompt === 'click_sequence') return '请按提示顺序点击';
    if (prompt === 'click_size_asc') return `请按从小到大点击${icon}`;
    if (prompt === 'click_size_desc') return `请按从大到小点击${icon}`;
    return '请完成人机验证';
  }

  return function LoginDialog({ busy, message, postAuth, onLogin, onClose }) {
    const [account, setAccount] = React.useState('');
    const [password, setPassword] = React.useState('');
    const [showPassword, setShowPassword] = React.useState(false);
    const [cap, setCap] = React.useState(null);
    const [clicks, setClicks] = React.useState([]);
    const [localMsg, setLocalMsg] = React.useState('');

    const openCaptcha = React.useCallback(async () => {
      setLocalMsg('');
      setClicks([]);
      try {
        setCap(await postAuth({ action: 'captcha', type: 'click' }));
      } catch (fail) {
        setCap(null);
        setLocalMsg(String(fail?.message ?? fail));
      }
    }, [postAuth]);

    const submit = React.useCallback(async (captchaId, captchaCode) => {
      const ok = await onLogin({ account, password, captchaId, captchaCode });
      if (ok) onClose();
      else { setClicks([]); if (captchaId) void openCaptcha(); }
    }, [account, password, onLogin, onClose, openCaptcha]);

    const clickCaptcha = React.useCallback(event => {
      if (!cap?.id || busy) return;
      const target = event.target?.closest?.('[data-captcha-id]');
      const id = target?.getAttribute?.('data-captcha-id');
      if (!id) return;
      const prompt = cap.prompt || '';
      const isSeq = prompt === 'click_sequence' || prompt === 'click_size_asc' || prompt === 'click_size_desc';
      if (!isSeq) { void submit(cap.id, id); return; }
      if (clicks.includes(id)) return;
      const next = [...clicks, id];
      setClicks(next);
      const needed = prompt === 'click_sequence' ? (cap.sequence?.length || 1) : 4;
      if (next.length >= needed) void submit(cap.id, next.join(','));
    }, [cap, clicks, busy, submit]);

    const canSubmit = !busy && account.trim() && password.length >= 6 && cap?.id;

    return h(Modal, {
      title: '登录不加班账号', icon: 'user',
      subtitle: '登录后可用不加班 Auto、生图、配音与联网；账号只保存在本机会话。',
      onClose,
      footer: h(React.Fragment, null,
        h(Btn, { onClick: onClose }, '取消'),
        h(Btn, {
          variant: 'primary', disabled: !canSubmit,
          onClick: () => void submit(cap?.id, ''),
        }, busy ? '登录中…' : '登录'),
      ),
    },
      h(Field, { label: '邮箱或手机号' },
        h(Input, {
          type: 'text', value: account, placeholder: '请输入账号',
          autoComplete: 'username', onChange: event => setAccount(event.target.value),
        }),
      ),
      h(Field, { label: '密码' },
        h('div', { [S]: 'field-row' },
          h(Input, {
            type: showPassword ? 'text' : 'password', value: password, placeholder: '至少 6 位',
            autoComplete: 'current-password', onChange: event => setPassword(event.target.value),
          }),
          h(IconButton, {
            icon: 'eye', label: showPassword ? '隐藏密码' : '显示密码',
            onClick: () => setShowPassword(current => !current),
          }),
        ),
      ),
      h('section', { [S]: 'captcha-card' },
        h('div', { [S]: 'captcha-head' },
          h('div', { [S]: 'captcha-titles' },
            h('div', { [S]: 'captcha-title' }, '人机验证'),
            h('div', { [S]: 'captcha-sub' }, cap
              ? `${captchaHint(cap.prompt, cap.icon_target)}${clicks.length ? `（已点 ${clicks.length}）` : ''}`
              : '登录前需要完成一次点击验证'),
          ),
          h(Btn, { onClick: () => void openCaptcha(), disabled: busy, icon: cap ? 'refresh' : 'shield' },
            cap ? '刷新' : '获取验证'),
        ),
        cap?.svg
          ? h('div', {
            [S]: 'captcha', role: 'button', tabIndex: 0,
            onClick: clickCaptcha, onKeyDown: event => { if (event.key === 'Enter' || event.key === ' ') clickCaptcha(event); },
            dangerouslySetInnerHTML: { __html: cap.svg },
          })
          : h('div', { [S]: 'captcha-empty' }, '点击「获取验证」加载验证码'),
      ),
      (message || localMsg) ? h(Notice, { tone: 'error' }, message || localMsg) : null,
    );
  };
}
