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
import { RELEASE_MINUTES, getStudioBackground, setStudioBackground, subscribeStudioBackground } from '../studio/background-policy.mjs';

import { createCapabilityControls } from './capability-controls.mjs';
import { createAgentExtensionControls } from './agent-extension-controls.mjs';
import { createCreationLibraryControls } from './creation-library-controls.mjs';
import { NO996_SETTINGS_CSS } from './settings/css.mjs';
import { createCreditChip, formatCachedAt, formatPoints } from './settings/credits.mjs';
import { createSettingsKit } from './settings/kit.mjs';
import { createLoginDialog } from './settings/login-dialog.mjs';
import { createSelectControls } from './settings/select.mjs';

export { NO996_SETTINGS_CSS };

/**
 * 剪辑台驻留曾有两套开关：外观页「后台保留」写 localStorage，性能页「驻留策略」
 * 写 studio-prefs.json，两个执行点各读各的。现在只留一个控件，它同时驱动两者：
 * 这个映射就是那唯一的翻译表，迁移和交互都走它。
 */
export function backgroundForResident(resident, minutes = 5) {
  if (resident === 'off') return { mode: 'leave', minutes };
  if (resident === 'auto' && Number(minutes) > 0) return { mode: 'auto', minutes: Number(minutes) };
  return { mode: 'keep', minutes };
}

const ALIGNED_KEY = 'no996.studio.background-aligned';

/** 升级后第一次打开设置页时，把旧的「后台保留」对齐到驻留策略，然后不再介入。 */
function alignBackgroundOnce(prefs) {
  try {
    if (window.localStorage.getItem(ALIGNED_KEY) === '1') return;
    const current = getStudioBackground();
    const wanted = backgroundForResident(prefs?.resident, current.minutes);
    setStudioBackground(wanted);
    window.localStorage.setItem(ALIGNED_KEY, '1');
  } catch { /* 隐私模式或测试环境：对齐失败不影响任何控件 */ }
}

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
  const AgentExtensionControls = createAgentExtensionControls(React);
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
    { id: 'overview', label: '通用' },
    { id: 'appearance', label: '外观' },
    { id: 'performance', label: '性能' },
    { id: 'tools', label: '技能与提示词' },
    { id: 'models', label: '模型与组件' },
    { id: 'advanced', label: '高级与诊断' },
  ];

  const No996SettingsSection = function No996SettingsSection() {
    const presentation = React.useSyncExternalStore(subscribeStudioPresentation, getStudioPresentation);
    const background = React.useSyncExternalStore(subscribeStudioBackground, getStudioBackground);
    // Keep `data` as the first useState call: the node test harness feeds the
    // environment fixture through the first state slot.
    const [data, setData] = React.useState(null);
    const [recovery, setRecovery] = React.useState({});
    const recover = async token => {
      setRecovery({ busy: true });
      try {
        const response = await fetch('/api/no996-openfilm/editing-recovery', {
          method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
          body: JSON.stringify(token ? { action: 'restore', confirmed: true, token } : { action: 'preview' }),
        });
        if (!response.ok) throw new Error(response.status === 409 ? '预览已过期或绑定变化，请重新扫描。' : '请先打开剪辑工作台，确认项目库和 DSH 已就绪后重新扫描。');
        setRecovery(await response.json());
      } catch (error) { setRecovery({ error: error.message }); }
    };
    const [tab, setTab] = React.useState('overview');
    const [focusExtensions, setFocusExtensions] = React.useState(false);
    const extensionsAnchor = React.useRef(null);
    React.useEffect(() => {
      if (tab !== 'tools' || !focusExtensions) return;
      extensionsAnchor.current?.focus();
      setFocusExtensions(false);
    }, [tab, focusExtensions]);
    const openExtensions = () => { setFocusExtensions(true); setTab('tools'); };
    // 性能页只读快照：打开这一页才取一次，不轮询、不常驻。
    const [perf, setPerf] = React.useState(null);
    const [perfPrefs, setPerfPrefs] = React.useState(null);
    const [perfNotice, setPerfNotice] = React.useState('');
    const [perfBusy, setPerfBusy] = React.useState(false);
    React.useEffect(() => {
      if (tab !== 'performance') return undefined;
      let live = true;
      (() => {
        void fetch('/api/no996-openfilm/perf', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ action: 'preferences' }),
        })
          .then(response => (response.ok ? response.json() : null))
          .then(value => {
            if (!live || !value?.prefs) return;
            setPerfPrefs(value.prefs);
            alignBackgroundOnce(value.prefs);
          })
          .catch(() => { /* 读不到就用默认值显示 */ });
      })();
      void fetch('/api/no996-openfilm/perf', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ action: 'snapshot' }),
      })
        .then(response => (response.ok ? response.json() : null))
        .then(value => { if (live) setPerf(value); })
        .catch(() => { if (live) setPerf(null); /* 读不到就空着，不弹错 */ });
      return () => { live = false; };
    }, [tab]); /* no996: perf snapshot */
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

    // 性能页的驻留策略：保存会写 Host 的用户目录配置，读回后用返回值刷新界面。
    // （上一版只在测试脚本里定义了这个函数，页面里直接引用 → 真机渲染 ReferenceError，
    //  设置页整页被错误边界接住。这次它就在这里，并由 settings-section 测试守着。）
    const savePrefs = () => {
      if (perfBusy || !perfPrefs) return;
      setPerfBusy(true);
      setPerfNotice('');
      void fetch('/api/no996-openfilm/perf', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ action: 'preferences-save', prefs: perfPrefs }),
      })
        .then(async (response) => {
          const payload = await response.json().catch(() => null);
          if (!response.ok) throw new Error(payload?.code || '保存失败');
          setPerfPrefs(payload.prefs);
          setPerfNotice('已保存，立即生效。');
        })
        .catch((error) => setPerfNotice(String(error?.message || error)))
        .finally(() => setPerfBusy(false));
    };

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
    const accountDetail = formal
      ? (auth.account || '不加班 Auto 与平台能力已就绪')
      : '登录后使用不加班 Auto、生图、配音与联网（模型列表显示「不加班 Auto (需先登录)」）';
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
          // A catalogue is not a model request: conditional tools and other
          // plugins can make the actual step differ from this static directory.
          h(Row, { label: '工具与技能', detail: '剪辑能力按会话和制片模式提供；工具目录见高级与诊断' },
            h(Btn, { onClick: openExtensions }, '管理第三方')),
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
      )),

      panel('performance', h(React.Fragment, null,
          /* perf-prefs-card */
          h(Card, { title: '剪辑台驻留策略', hint: '决定切走剪辑台时是否保留它：常驻更快，按需更省内存。' },
            !perfPrefs
              ? h(Row, { label: '正在读取当前策略…' })
              : h(React.Fragment, null,
                  h('div', { 'data-perf-resident-group': '1' },
                    h(Segmented, {
                      label: '驻留方式',
                      value: perfPrefs.resident,
                      options: [
                        { value: 'on', label: '常驻（切回秒开）' },
                        { value: 'off', label: '按需（切回重新加载）' },
                        { value: 'auto', label: '自动（按卡顿/内存重建）' },
                      ],
                      onChange: (mode) => {
                        setPerfPrefs({ ...perfPrefs, resident: mode });
                        // One control, two consumers: the panel's own unmount policy
                        // follows the same choice, so nobody has to set it twice.
                        setStudioBackground(backgroundForResident(mode, background.minutes));
                      },
                    }),
                    ['on', 'off', 'auto'].map((mode) => h('span', { key: mode, 'data-perf-resident': mode, hidden: true })),
                  ),
                  h(Row, {
                    label: '当前方式',
                    detail: perfPrefs.resident === 'on'
                      ? '切走不销毁，切回立即显示。'
                      : perfPrefs.resident === 'off'
                        ? '切走即释放，切回整页重新加载（省内存，慢一点）。'
                        : '平常常驻；采样超过阈值时，下一次切回重建一次并进入冷却。',
                  }),
                  perfPrefs.resident === 'auto' ? h(Row, {
                    label: '空闲释放',
                    detail: '自动方式下，切走超过这个时间也释放页面；不释放表示只按阈值重建。',
                  }, h(Segmented, {
                    value: String(background.mode === 'auto' ? background.minutes : 0), label: '空闲释放时间',
                    options: [{ value: '0', label: '不释放' }, ...RELEASE_MINUTES.map(minutes => ({ value: String(minutes), label: `${minutes} 分钟` }))],
                    onChange: value => setStudioBackground(Number(value) === 0 ? { mode: 'keep' } : { mode: 'auto', minutes: Number(value) }),
                  })) : null,
                  h(Disclosure, { title: '高级设置（阈值与冷却）', summary: '自动方式下才生效' },
                    h(Field, { label: '卡顿阈值 (ms)', hint: '8–120，默认 24' },
                      h(Input, {
                        type: 'number', min: 8, max: 120, value: perfPrefs.advanced.jankMs,
                        'data-perf-advanced': 'jankMs',
                        onChange: (event) => setPerfPrefs({ ...perfPrefs, advanced: { ...perfPrefs.advanced, jankMs: Number(event.target.value) } }),
                      })),
                    h(Field, { label: '内存阈值 (MB)', hint: '200–4096，默认 900' },
                      h(Input, {
                        type: 'number', min: 200, max: 4096, value: perfPrefs.advanced.memoryMb,
                        'data-perf-advanced': 'memoryMb',
                        onChange: (event) => setPerfPrefs({ ...perfPrefs, advanced: { ...perfPrefs.advanced, memoryMb: Number(event.target.value) } }),
                      })),
                    h(Field, { label: '冷却 (秒)', hint: '10–1800，默认 120' },
                      h(Input, {
                        type: 'number', min: 10, max: 1800, value: perfPrefs.advanced.cooldownSec,
                        'data-perf-advanced': 'cooldownSec',
                        onChange: (event) => setPerfPrefs({ ...perfPrefs, advanced: { ...perfPrefs.advanced, cooldownSec: Number(event.target.value) } }),
                      })),
                  ),
                  h(Row, {
                    label: '保存',
                    detail: perfNotice || '写到 ~/.dsh/no996-openfilm/studio-prefs.json，立即生效。',
                    action: h(Btn, { onClick: savePrefs, disabled: perfBusy }, perfBusy ? '保存中…' : '保存策略'),
                  }),
                ),
          ),

        h(Card, { title: '剪辑台性能', hint: '自动记录，不需要手动开启；只有打开这一页时才读取。' },
          perf ? h(React.Fragment, null,
            h(Row, {
              label: '进入剪辑台',
              badge: perf.slow?.enter ? h(Badge, { tone: 'error' }, '偏慢') : h(Badge, { tone: 'success' }, '正常'),
              detail: `最近 ${perf.enter?.last ?? 0} ms · 中位数 ${perf.enter?.median ?? 0} ms · 最慢 ${perf.enter?.worst ?? 0} ms（样本 ${perf.enter?.count ?? 0}）`,
            }),
            h(Row, {
              label: '页面重建',
              detail: `${perf.rebuild?.count ?? 0} 次${(perf.rebuild?.reasons ?? []).length ? ` · 原因：${perf.rebuild.reasons.map(item => `${item.reason} ${item.count}`).join('，')}` : ''}`,
            }),
            h(Row, {
              label: '导出耗时',
              badge: perf.slow?.export ? h(Badge, { tone: 'warn' }, '偏慢') : undefined,
              detail: `最近 ${perf.export?.last ?? 0} ms · 中位数 ${perf.export?.median ?? 0} ms（样本 ${perf.export?.count ?? 0}）`,
            }),
            h(Row, {
              label: '常驻成本',
              badge: perf.slow?.resident ? h(Badge, { tone: 'warn' }, '偏高') : undefined,
              detail: `内存约 ${perf.resident?.memoryMb ?? 0} MB · 每秒回调 ${perf.resident?.callbacksPerSecond ?? 0}`,
            }),
          ) : h(Row, { label: '读取中…', detail: '打开这一页才会取一次快照。' }),
        ),
      )),

      panel('tools', h(React.Fragment, null,
        h(Card, { title: '创作能力', hint: '管理剪辑对话的技能和能力' },
          h(CapabilityControls, { Row, Badge, Switch }),
        ),
        h('div', { ref: extensionsAnchor, tabIndex: -1, 'data-no996-extension-anchor': '1' },
          h(Card, { title: '第三方工具与技能', hint: '只影响剪辑对话；不会修改 DSH 的全局插件配置。' },
            h(AgentExtensionControls, { Row, Badge }),
          ),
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
          hint: '列出插件内置能力；不代表模型某一步实际收到的工具或技能。',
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
          h(Row, { label: '恢复旧版剪辑会话', detail: '仅恢复目录一致且归属唯一的原生会话绑定。不会复制聊天、取消归档或修改项目。' },
            h(Btn, { onClick: () => void recover(), disabled: recovery.busy }, recovery.busy ? '处理中…' : '扫描旧绑定')),
          recovery.error && h(Notice, { tone: 'error' }, recovery.error),
          recovery.restored != null && h('p', { role: 'status' }, `已恢复 ${recovery.restored} 条绑定。已归档会话仍在归档列表。`),
          recovery.groups && h('div', null,
            h('p', null, recovery.missingFile ? '未找到旧版原生会话索引。' : `可恢复 ${recovery.count} 条。冲突、缺失、子会话及状态未知的记录将跳过。`),
            h('div', { style: { maxHeight: 230, overflowY: 'auto' } }, recovery.groups.map((g, i) => h('p', { key: i },
              `${g.name} · 可恢复 ${g.ready}（含归档 ${g.archived}） · 已绑定 ${g.bound} · 缺失 ${g.missing} · 冲突 ${g.conflict} · 不可用 ${g.unavailable}`))),
            recovery.count > 0 && h(Btn, { onClick: () => void recover(recovery.token) }, `确认恢复 ${recovery.count} 条绑定`),
            h(Btn, { onClick: () => setRecovery({}) }, '关闭预览')),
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

  // 测试用的精简 React 没有 Component；真实 React 才挂错误边界。
  if (typeof React.Component !== 'function') return No996SettingsSection;

  const report = (error, info) => {
    try {
      void fetch('/api/no996-openfilm/client-diag', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          level: 'error', layer: 'ui', code: 'SETTINGS_RENDER_FAILED',
          location: 'src/ui/settings-section.mjs',
          summary: String(error?.message || error).slice(0, 300),
          detail: { stack: String(error?.stack || '').slice(0, 2000), componentStack: String(info?.componentStack || '').slice(0, 2000) },
        }),
      }).catch(() => {});
    } catch { /* 诊断失败不能再引发新的错误 */ }
  };

  class SettingsBoundary extends React.Component {
    constructor(props) {
      super(props);
      this.state = { error: null };
      this.reset = () => this.setState({ error: null });
    }

    static getDerivedStateFromError(error) { return { error }; }

    componentDidCatch(error, info) { report(error, info); }

    render() {
      if (!this.state.error) return this.props.children;
      const message = String(this.state.error?.message || this.state.error);
      return h('div', { [S]: 'root', className: 'flex min-h-[240px] flex-col items-start gap-3 p-6' },
        h('p', { className: 'text-[14px] font-medium' }, '设置页渲染失败，已记录诊断'),
        h('pre', { className: 'max-w-full overflow-auto rounded bg-[var(--bg-field)] p-3 text-[11px] leading-relaxed' }, message),
        h('button', {
          type: 'button',
          className: 'rounded-md border border-[var(--border)] px-3 py-1.5 text-[13px]',
          onClick: this.reset,
        }, '重试'),
      );
    }
  }

  return function SettingsWithBoundary() {
    return h(SettingsBoundary, null, h(No996SettingsSection));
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
