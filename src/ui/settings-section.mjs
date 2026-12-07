// The workbench's Settings page (`settings.section` list slot), and the same
// component reused in the plugin detail seat (`plugins.bundle.config`, keyed
// by our package) — one surface only, exactly like dsh-agy-link and
// dsh-codex-subscription do on this host.
//
// Same Host data as before (GET /api/no996-openfilm/environment,
// /api/no996-openfilm/models, POST /api/no996-openfilm/auth), now laid out as
// five tabs with an account bar on top and a credits chip docked bottom-right.
//
// Hard rules (each learned from a real outage on this host):
// - never touch the `styles` service: the host throws on undeclared-service
//   access and optional chaining does NOT save it. Styles go in as a plain
//   document <style> tag with an id guard — the only pattern both working
//   references use;
// - no react-dom / createPortal: the modal is a fixed overlay rendered in place;
// - exactly one slot registration (`settings.section`); the row icon comes from
//   the bundle `icon` field.
import { getStudioPresentation, setStudioPresentation, subscribeStudioPresentation } from '../studio/focus-layout.mjs';
import { getStudioBackground, setStudioBackground, subscribeStudioBackground } from '../studio/background-policy.mjs';

import { areaBus } from '../host/area-bus.mjs';
import { createCapabilityControls } from './capability-controls.mjs';
import { createCreationLibraryControls } from './creation-library-controls.mjs';
import { NO996_SETTINGS_CSS } from './settings/css.mjs';
import { createCreditChip, formatCachedAt, formatPoints } from './settings/credits.mjs';
import { createSettingsKit } from './settings/kit.mjs';
import { createLoginDialog } from './settings/login-dialog.mjs';
import { createSelectControls } from './settings/select.mjs';

export { NO996_SETTINGS_CSS };

export function createNo996SettingsSection(React, BrandMark) {
  const h = React.createElement;
  const S = 'data-no996-settings';
  const kit = createSettingsKit(React);
  const {
    Card, Row, Badge, Btn, Switch, Tabs, Disclosure, Progress, EmptyState,
    Field, Input, Textarea, Icon, Notice, Segmented,
  } = kit;
  const { Select } = createSelectControls(React, { Icon });
  const CreditChip = createCreditChip(React, { Icon });
  const LoginDialog = createLoginDialog(React, kit);
  const CapabilityControls = createCapabilityControls(React);
  const CreationLibraryControls = createCreationLibraryControls(React);

  async function postAuth(payload) {
    const surface = `${window.location.protocol}//${window.location.host}`;
    const response = await fetch('/api/no996-openfilm/auth', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-no996-surface': surface },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.ok === false) {
      throw new Error(data?.message || data?.error || `HTTP ${response.status}`);
    }
    return data;
  }

  const TABS = [
    { id: 'overview', label: '概览' },
    { id: 'appearance', label: '外观' },
    { id: 'tools', label: '技能与提示词' },
    { id: 'models', label: '模型与组件' },
    { id: 'advanced', label: '高级与诊断' },
  ];

  return function No996SettingsSection() {
    const presentation = React.useSyncExternalStore(subscribeStudioPresentation, getStudioPresentation);
    const background = React.useSyncExternalStore(subscribeStudioBackground, getStudioBackground);
    const [confirmRelease, setConfirmRelease] = React.useState(false);
    // Keep `data` as the first useState call: the node test harness feeds the
    // environment fixture through the first state slot.
    const [data, setData] = React.useState(null);
    const [tab, setTab] = React.useState('overview');
    const [error, setError] = React.useState('');
    const [loading, setLoading] = React.useState(true);
    const [busy, setBusy] = React.useState(false);
    const [message, setMessage] = React.useState('');
    const [catalog, setCatalog] = React.useState(null);
    const [loginOpen, setLoginOpen] = React.useState(false);
    const [confirmRemove, setConfirmRemove] = React.useState(false);
    const [showImport, setShowImport] = React.useState(false);
    const [tarPath, setTarPath] = React.useState('');

    const load = React.useCallback(async () => {
      setLoading(true);
      setError('');
      try {
        const response = await fetch('/api/no996-openfilm/environment', { credentials: 'same-origin', headers: { accept: 'application/json' } });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        setData(await response.json());
      } catch (fail) {
        setError(String(fail?.message ?? fail));
        setData(null);
      } finally {
        setLoading(false);
      }
    }, []);

    const loadCatalog = React.useCallback(async () => {
      try {
        const res = await fetch('/api/no996-openfilm/models', { credentials: 'same-origin', headers: { accept: 'application/json' } });
        if (res.ok) setCatalog(await res.json());
      } catch { /* ignore */ }
    }, []);

    React.useEffect(() => {
      void load();
      void loadCatalog();
    }, [load, loadCatalog]);

    const postModels = React.useCallback(async payload => {
      setBusy(true);
      setMessage('');
      try {
        const res = await fetch('/api/no996-openfilm/models', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || body?.ok === false) throw new Error(body?.message || body?.error || `HTTP ${res.status}`);
        if (body?.catalog) setCatalog(body.catalog);
        else await loadCatalog();
      } catch (fail) {
        setMessage(String(fail?.message ?? fail));
      } finally {
        setBusy(false);
      }
    }, [loadCatalog]);

    const login = React.useCallback(async ({ account, password, captchaId, captchaCode }) => {
      setBusy(true);
      setMessage('');
      try {
        await postAuth({ action: 'login', account: String(account).trim(), password: String(password), captchaId, captchaCode });
        window.dispatchEvent(new Event('no996:host-auth-changed'));
        await load();
        return true;
      } catch (fail) {
        setMessage(String(fail?.message ?? fail));
        return false;
      } finally {
        setBusy(false);
      }
    }, [load]);

    const logout = React.useCallback(async () => {
      setBusy(true);
      setMessage('');
      try {
        await postAuth({ action: 'logout' });
        window.dispatchEvent(new Event('no996:host-auth-changed'));
        await load();
      } catch (fail) {
        setMessage(String(fail?.message ?? fail));
      } finally {
        setBusy(false);
      }
    }, [load]);

    const fmtMb = n => `${(Math.max(0, Number(n) || 0) / (1024 * 1024)).toFixed(1)} MB`;
    const auth = data?.workbenchAuth;
    const wallet = data?.wallet || null;
    const formal = Boolean(auth?.loggedIn && !auth?.guest && !auth?.dev);
    const preset = data?.preset;
    const skills = Array.isArray(data?.skills?.isolated) ? data.skills.isolated : [];
    const tools = Array.isArray(data?.tools) ? data.tools : [];
    const vision = catalog?.vision || null;
    // Display aliases only: Host IDs remain unchanged for existing sessions and calls.
    const skillLabels = {
      'openfilm-director': '不加班 · 剪辑导演',
      'openfilm-editing': '不加班 · 剪辑技法',
      'openfilm-motion': '不加班 · 动效制作',
      'openfilm-vibe-craft': '不加班 · Vibe 创作',
    };
    const brandedCopy = (value = '') => String(value).replace(/\bOpenFilm\b/gi, '视频创作台');
    const accountName = formal ? (auth.displayName || auth.account || '正式账号') : auth?.guest ? '游客模式' : '未登录';
    const accountDetail = formal ? (auth.account || '不加班 Auto 与平台能力已就绪') : '登录后使用不加班 Auto、生图、配音与联网';
    const visionReady = Boolean(vision?.managed && vision?.runtime?.ready);
    const panel = (id, children) => h('section', {
      [S]: 'panel', role: 'tabpanel', 'aria-label': TABS.find(item => item.id === id)?.label,
      ...(tab === id ? {} : { hidden: true }),
    }, children);

    const modeCard = (value, title, desc, icon) => h('button', {
      key: value, [S]: 'mode-card', type: 'button',
      'aria-pressed': presentation === value ? 'true' : 'false',
      ...(presentation === value ? { [`${S}-active`]: '1' } : {}),
      onClick: () => setStudioPresentation(value),
    },
      h('span', { [S]: 'mode-title' }, h(Icon, { name: icon, size: 14 }), title),
      h('span', { [S]: 'mode-desc' }, desc),
    );

    return h('div', { [S]: 'root' },
      h('header', { [S]: 'account-bar' },
        BrandMark ? h('span', { [S]: 'account-logo', 'data-no996-account-logo': formal ? 'signed-in' : 'signed-out', 'aria-hidden': true }, h(BrandMark, { size: 26 })) : null,
        h('div', { [S]: 'account-main' },
          h('div', { [S]: 'account-name' }, accountName,
            h(Badge, { tone: formal ? 'success' : 'idle' }, formal ? '已登录' : auth?.guest ? '游客' : '未登录')),
          h('div', { [S]: 'account-sub' }, accountDetail),
        ),
        h('div', { [S]: 'account-actions' },
          auth ? (formal
            ? h(Btn, { icon: 'logout', onClick: () => void logout(), disabled: busy }, busy ? '退出中…' : '退出登录')
            : h(Btn, { variant: 'primary', icon: 'login', onClick: () => setLoginOpen(true) }, '登录')) : null,
        ),
      ),

      h(Tabs, { items: TABS, value: tab, onChange: setTab }),

      panel('overview', h(React.Fragment, null,
        h(Card, {
          title: '创作账号', hint: '不加班 Auto · 生图 · 配音 · 联网',
          action: auth ? (formal
            ? h(Btn, { onClick: () => void logout(), disabled: busy }, busy ? '退出中…' : '退出登录')
            : h(Btn, { variant: 'primary', onClick: () => setLoginOpen(true) }, '登录')) : null,
        },
          !auth ? h('p', { [S]: 'notice' }, loading ? '正在读取账号状态…' : `读取失败：${error || '未知错误'}`) : null,
          auth ? h(Row, {
            label: formal ? accountName : auth.guest ? '游客模式' : '未登录',
            badge: h(Badge, { tone: formal ? 'success' : 'idle' }, formal ? '已登录' : auth.guest ? '游客' : '未登录'),
            detail: formal ? '不加班 Auto 与平台能力已就绪' : '模型列表显示「不加班 Auto (需先登录)」，登录后自动启用',
          }) : null,
        ),
        h(Card, {
          title: '积分钱包', hint: '来自本机缓存的最近一次余额，不主动联网',
          action: h(Btn, { icon: 'refresh', onClick: () => void load(), disabled: loading }, loading ? '读取中…' : '刷新'),
        },
          h('div', { [S]: 'wallet-hero' },
            h('span', { [S]: 'wallet-label' }, '可用积分'),
            h('strong', { [S]: 'wallet-value' }, formatPoints(wallet?.available_points)),
          ),
          h('div', { [S]: 'wallet-grid' },
            [['永久积分', wallet?.points_balance], ['本周期积分', wallet?.period_points_balance], ['专家积分', wallet?.expert_points_balance]]
              .map(([label, value]) => h('div', { key: label, [S]: 'wallet-cell' },
                h('div', { [S]: 'wallet-cell-label' }, label),
                h('div', { [S]: 'wallet-cell-value' }, formatPoints(value)),
              )),
          ),
          h('div', { [S]: 'wallet-meta' }, wallet?.cached_at
            ? `缓存于 ${formatCachedAt(wallet.cached_at)}${wallet?.period_expires_at ? ` · 周期积分到期 ${String(wallet.period_expires_at).slice(0, 10)}` : ''}`
            : formal ? '还没有余额缓存；在视频创作台里使用一次账号能力后会写入。' : '登录后显示积分。'),
        ),
        h(Card, { title: '运行状态', hint: '剪辑预设、模型组件与工具目录' },
          h(Row, {
            label: '不加班剪辑预设',
            badge: h(Badge, { tone: preset?.ok ? 'success' : 'error' }, preset?.ok ? '已加载' : '未加载'),
            detail: !preset ? '读取中…' : preset.ok ? '剪辑对话使用此预设' : '剪辑预设未就绪，请检查插件状态',
          }),
          h(Row, {
            label: '本地视觉组件',
            badge: h(Badge, { tone: visionReady ? 'success' : 'idle' }, vision?.managed ? '已安装' : '未安装'),
            detail: vision ? `${vision.managed ? '已安装' : '未安装'} · 运行时 ${vision.runtime?.ready ? '已就绪' : '缺失'}` : '组件状态读取中…',
          }),
          h(Row, { label: '剪辑工具', detail: `${tools.length} 个已注册工具 · ${skills.length} 个内置技能` }),
          h('div', { [S]: 'toolbar' },
            h(Btn, { onClick: () => setTab('tools') }, '管理技能'),
            h(Btn, { onClick: () => setTab('models') }, '管理模型组件'),
            h(Btn, { onClick: () => setTab('advanced') }, '诊断信息'),
          ),
        ),
      )),

      panel('appearance', h(Card, {
        title: '显示模式', hint: '嵌入模式保留 DSH 导航；沉浸模式铺满创作区，不改变窗口大小。',
      },
        h('div', { [S]: 'mode-grid' },
          modeCard('focus', '沉浸模式', '铺满创作区，适合专注剪辑', 'screen'),
          modeCard('embedded', '嵌入模式', '保留 DSH 左侧导航与工作区', 'layers'),
        ),
        h(Row, {
          label: '当前模式',
          badge: h(Badge, { tone: 'brand' }, presentation === 'focus' ? '沉浸模式' : '嵌入模式'),
          detail: '切换后立即生效，可在工作时随时改回。',
        }),
        h(Row, {
          label: '切出剪辑台后保留页面',
          detail: background === 'keep' ? '保留剪辑页面和草稿，在后台停止状态轮询；返回时重新检查服务。' : '离开时关闭剪辑页面，返回重新连接。离开前请保存编辑和聊天草稿。',
        }, h(Switch, { checked: background === 'keep', label: '切出剪辑台后保留页面', onChange: value => { if (value) { setConfirmRelease(false); setStudioBackground('keep'); } else setConfirmRelease(true); } })),
        confirmRelease && background === 'keep' ? h(Row, { label: '关闭后台保留？', detail: '若剪辑台已在后台，确认后立即关闭它。请先保存未保存的编辑和聊天草稿。' },
          h(Btn, { onClick: () => setConfirmRelease(false) }, '取消'),
          h(Btn, { variant: 'primary', onClick: () => { setConfirmRelease(false); setStudioBackground('release'); } }, '确认关闭')) : null,
      )),

      panel('tools', h(React.Fragment, null,
        h(Card, { title: '创作能力', hint: '管理剪辑对话的技能和能力' },
          h(CapabilityControls, { Row, Badge, Switch }),
        ),
        h(Card, { title: '技能与创作提示词', hint: '本地导入、按轮引用或设为项目默认' },
          h(CreationLibraryControls, {
            Row, Badge, Btn, Input, Textarea, Select, Field, Switch, Icon, EmptyState, Segmented,
          }),
        ),
        h(Card, { title: '剪辑预设' },
          h(Row, {
            label: '不加班剪辑预设',
            badge: h(Badge, { tone: preset?.ok ? 'success' : 'error' }, preset?.ok ? '已加载' : '未加载'),
            detail: !preset ? '读取中…' : preset.ok ? '剪辑对话使用此预设' : '剪辑预设未就绪，请检查插件状态',
          }),
        ),
      )),

      panel('models', h(Card, { title: '模型与本地组件', hint: '按需安装，不后台静默下载' },
        vision ? h(Row, {
          label: '不加班本地视觉组件',
          badge: h(Badge, { tone: vision.managed ? 'success' : 'idle' }, vision.managed ? '已安装' : '未安装'),
          detail: `压缩包约 ${fmtMb(vision.downloadBytes || 15449643)} / 解压 ${fmtMb(vision.declaredBytes)} · 运行时 ${vision.runtime?.ready ? '已就绪' : '缺失'}`,
        },
          h('div', { [S]: 'toolbar' },
            !vision.managed && !vision.installing ? h(Btn, { variant: 'primary', onClick: () => void postModels({ action: 'install', id: 'no996-models-vision' }), disabled: busy }, '安装') : null,
            vision.managed && !confirmRemove ? h(Btn, { onClick: () => setConfirmRemove(true), disabled: busy }, `卸载（释放 ${fmtMb(vision.reclaimableBytes)}）`) : null,
            vision.managed && confirmRemove ? h(Btn, { variant: 'danger', onClick: () => { setConfirmRemove(false); void postModels({ action: 'remove', id: 'no996-models-vision' }); }, disabled: busy }, '确认卸载') : null,
            confirmRemove ? h(Btn, { onClick: () => setConfirmRemove(false) }, '取消') : null,
          ),
        ) : h('p', { [S]: 'notice' }, '组件状态读取中…'),
        vision?.installing ? h(Progress, {
          label: '视觉组件安装进度',
          value: Math.min(100, Math.round(((Number(vision.install?.seen) || 0) / (Number(vision.install?.total) || 1)) * 100)),
        }) : null,
        h(Row, { label: '离线导入视觉组件', detail: '离线机器可用；导入会校验 SHA-256' },
          h(Btn, { icon: showImport ? 'close' : 'upload', onClick: () => setShowImport(value => !value) }, showImport ? '收起' : '选择压缩包'),
        ),
        showImport ? h('div', { [S]: 'import' },
          h(Input, {
            type: 'text', value: tarPath, placeholder: '本地 .tgz 的绝对路径',
            'aria-label': '本地压缩包路径',
            onChange: event => setTarPath(event.target.value),
          }),
          h(Btn, { variant: 'primary', disabled: busy || !tarPath.trim(), onClick: () => void postModels({ action: 'import-local', id: 'no996-models-vision', path: tarPath.trim() }) }, '导入'),
        ) : null,
        message ? h(Notice, { tone: 'error' }, message) : null,
      )),

      panel('advanced', h(React.Fragment, null,
        h(Card, {
          title: '技能与工具目录',
          hint: '仅列出剪辑台内置技能，不包含 DSH 全局技能',
        },
          h(Disclosure, {
            title: `内置技能（${skills.length}）`,
            summary: '只读；由剪辑预设同源提供',
          }, skills.length ? skills.map((skill, index) => h('div', { key: index, [S]: 'skill' },
            h('div', { [S]: 'skill-name' }, (Object.hasOwn(skillLabels, skill.id) && skillLabels[skill.id]) || (Object.hasOwn(skillLabels, skill.name) && skillLabels[skill.name]) || brandedCopy(skill.name || skill.id || '未命名')),
            h('div', { [S]: 'skill-desc' }, brandedCopy(skill.description)),
          )) : h('p', { [S]: 'notice' }, '暂无内置技能。')),
          h(Disclosure, {
            title: `工具目录（${tools.length}）`,
            summary: '是否可调用以上方能力开关和当前会话为准',
          }, tools.length ? tools.map((tool, index) => h('div', { key: index, [S]: 'skill' },
            h('div', { [S]: 'skill-name' }, brandedCopy(tool.name?.replace(/^openfilm_/i, 'no996_'))),
            h('div', { [S]: 'skill-desc' }, brandedCopy(tool.description)),
          )) : h('p', { [S]: 'notice' }, '暂无剪辑工具。')),
        ),
        h(Card, { title: '诊断与维护' },
          h(Row, { label: '项目导航', detail: 'DSH 左侧剪辑区不可用时，可恢复创作台内建的项目导航。' },
            h('div', { [S]: 'toolbar' },
              h(Btn, { onClick: () => areaBus.setStudioSidebar(true) }, '恢复 Studio 导航'),
              h(Btn, { onClick: () => areaBus.setStudioSidebar(false) }, '使用 DSH 左侧导航'),
            )),
          h(Row, { label: '环境信息', detail: `Web 服务：${data?.web?.available ? '可用' : '不可用'} · 剪辑预设：${preset ? (preset.ok ? '已加载' : '异常') : '未知'}` },
            h(Btn, { icon: 'refresh', onClick: () => void load(), disabled: loading }, loading ? '读取中…' : '重新读取')),
          error ? h(Notice, { tone: 'error' }, `环境读取失败：${error}`) : null,
        ),
      )),

      h('div', { [S]: 'dock' },
        h(CreditChip, { wallet, loggedIn: formal, onReload: () => void load(), busy: loading }),
      ),

      loginOpen ? h(LoginDialog, {
        busy, message, postAuth, onLogin: login,
        onClose: () => { setLoginOpen(false); setMessage(''); },
      }) : null,
    );
  };
}

/**
 * Inject the settings stylesheet as a plain document <style> tag (id-guarded).
 * Never go through `ctx.styles`: the host throws on undeclared-service access.
 */
export function injectSettingsCss() {
  if (typeof document === 'undefined') return () => {};
  const id = 'no996-settings-css';
  if (!document.getElementById(id)) {
    const st = document.createElement('style');
    st.id = id;
    st.textContent = NO996_SETTINGS_CSS;
    const host = document.head ?? document.documentElement;
    if (host) host.appendChild(st);
  }
  return () => {};
}
